import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api.js";
import Hero from "../components/Hero.jsx";
import NoHouseholdPanel from "../components/NoHouseholdPanel.jsx";
import { dollarsToCents, formatCents, sanitizeMoney } from "../utils/expenseSplit.js";
import "./SettleUp.css";

// Suggested Payments (#221) can open /settle?member=<userId>&amount=20
// or /settle?memberId=<userId>&amountCents=2000 and the form starts filled in.

const HERO = {
  phrases: ["Settle up", "Full or partial", "Record a payment"],
  eyebrow: "Settle Up",
  fixedLine: "Settle Up",
  label: "Settle Up",
  subtext: "Record a payment you made, or one someone paid you. A partial amount is fine.",
  sectionLabel: "Settle Up",
};

const centsToInput = (cents) => {
  const amount = Math.max(0, Number(cents) || 0);
  return `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, "0")}`;
};

const memberFromSearch = (params) => params.get("member") || params.get("memberId") || "";

const amountFromSearch = (params) => {
  const dollars = params.get("amount");
  if (dollars) return sanitizeMoney(dollars);
  const cents = Number(params.get("amountCents"));
  if (Number.isSafeInteger(cents) && cents > 0) return centsToInput(cents);
  return "";
};

// Today's date in Toronto. The browser's own zone would already be tomorrow
// on an evening payment, and the settlement route uses this same zone.
function torontoToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Members the signed-in user can settle with (#212): people they owe, where they
// are the payer, and people who owe them, where they record a payment they
// received. The route lets either side of a payment record it. The amount is
// the direct debt on the balance summary, and the suggested amount is the one
// for the same payer and receiver. People you owe come first, so a page opened
// with no member picks someone you owe and not a payment you never got.
function settleOptions(data, me) {
  const suggested = Array.isArray(data?.suggestedPayments) ? data.suggestedPayments : [];
  return (Array.isArray(data?.directDebts) ? data.directDebts : [])
    .filter((row) => (row?.direction === "iOwe" || row?.direction === "owedToMe")
      && row?.userId && row.amountCents > 0)
    .map((row) => {
      const match = suggested.find((payment) => (row.direction === "iOwe"
        ? payment.receiverId === row.userId && (!me || payment.payerId === me)
        : payment.payerId === row.userId && (!me || payment.receiverId === me)));
      return { ...row, suggestedCents: match?.amountCents || 0 };
    })
    .sort((left, right) => ((left.direction === "iOwe" ? 0 : 1) - (right.direction === "iOwe" ? 0 : 1))
      || (left.username || left.userId).localeCompare(right.username || right.userId));
}

// Who pays whom. "owedToMe" means the member owes the signed-in user, so the
// member is the payer and the signed-in user records the payment they received.
const partiesFor = (member, me) => (member.direction === "owedToMe"
  ? { payerId: member.userId, receiverId: me }
  : { payerId: me, receiverId: member.userId });

const memberName = (row) => row?.username || row?.userId || "this member";

// The direct debt with one member, straight from the server. A payment larger
// than the debt flips it, and the backend already does that. No debt in either
// direction means settled, even when circular debts cancel out.
function directDebtWith(data, userId) {
  const rows = (Array.isArray(data?.directDebts) ? data.directDebts : [])
    .filter((row) => row?.userId === userId && Number(row.amountCents) > 0);
  return rows.find((row) => row.direction === "iOwe")
    || rows.find((row) => row.direction === "owedToMe")
    || null;
}

// Same payer, receiver, amount, and date as a payment already saved (#209).
function alreadyRecorded(payments, payment) {
  return (Array.isArray(payments) ? payments : []).some((saved) =>
    saved?.payerId === payment.payerId
    && saved?.receiverId === payment.receiverId
    && saved?.amountCents === payment.amountCents
    && saved?.date === payment.date
  );
}

// The balance summary returns the signed-in user's payments too.
const paymentsFrom = (summary) => (Array.isArray(summary?.payments) ? summary.payments : []);

const loadError = (error) => (
  error?.message === "Failed to fetch"
    ? "Could not reach the API. Start the backend, then refresh."
    : error?.message || "Could not load what is owed."
);

export default function SettleUp() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState("loading");
  const [loadMessage, setLoadMessage] = useState("");
  const [householdId, setHouseholdId] = useState("");
  const [options, setOptions] = useState([]);
  const [memberId, setMemberId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(torontoToday);
  const [payments, setPayments] = useState([]);
  // The signed-in user's ID.
  const [myId, setMyId] = useState("");
  const [formMessage, setFormMessage] = useState("");
  // null, or { username, debt, netBalanceCents }. netBalanceCents is null when
  // the payment saved but the refresh after it failed.
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  // The request ID is kept while the same payment is retried, so a save that
  // went through but lost its answer isn't saved twice (#208).
  const pending = useRef(null);
  // The payment waiting for a "Pay" or "Record" answer after the duplicate check.
  const [confirming, setConfirming] = useState(null);
  // The member the link asked for, when they have nothing left to settle.
  const [missingMember, setMissingMember] = useState("");

  const selected = options.find((row) => row.userId === memberId) || null;

  const applyDebts = (data, prefer, me = myId) => {
    const next = settleOptions(data, me);
    const requested = next.find((row) => row.userId === prefer.memberId);
    const chosen = requested || next.find((row) => row.userId === memberId) || next[0] || null;
    setOptions(next);
    setMissingMember(prefer.fromLink && prefer.memberId && !requested ? prefer.memberId : "");
    setMemberId(chosen?.userId || "");
    if (chosen && prefer.amount && chosen.userId === prefer.memberId) {
      setAmount(prefer.amount);
    } else if (chosen) {
      setAmount(centsToInput(chosen.amountCents));
    } else {
      setAmount("");
    }
  };

  useEffect(() => {
    AOS.init();
  }, []);

  useEffect(() => {
    let ignore = false;
    const prefer = {
      memberId: memberFromSearch(params),
      fromLink: true,
      amount: amountFromSearch(params),
    };

    async function load() {
      try {
        const current = await HouseholdAPI.current();
        if (ignore) return;
        if (current?.household === null || !current?.household?.id) {
          setStatus("no-household");
          return;
        }
        const summary = await HouseholdAPI.balanceSummary(current.household.id);
        if (ignore) return;
        setHouseholdId(current.household.id);
        setMyId(current.user?.uid || "");
        setPayments(paymentsFrom(summary));
        applyDebts(summary, prefer, current.user?.uid || "");
        setStatus("ready");
      } catch (error) {
        if (ignore) return;
        setLoadMessage(loadError(error));
        setStatus("error");
      }
    }

    load();
    return () => {
      ignore = true;
    };
    // The prefill is read once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseMember = (userId) => {
    const row = options.find((item) => item.userId === userId);
    setMemberId(userId);
    setMissingMember("");
    setAmount(row ? centsToInput(row.amountCents) : "");
    setFormMessage("");
    setResult(null);
    setConfirming(null);
  };

  // The server refused the payment because the amounts changed after this page
  // loaded (#211). Nothing was saved. Show its message and load the new amounts
  // so the form can be reviewed, and the next submit uses a new request ID.
  const reloadAfterStale = async (payment, message) => {
    pending.current = null;
    const text = message || "Amounts changed. Refresh Settle Up and review the new amounts before saving.";
    try {
      const summary = await HouseholdAPI.balanceSummary(householdId);
      setPayments(paymentsFrom(summary));
      applyDebts(summary, { memberId: payment.member.userId, amount: "" });
      setFormMessage(text);
    } catch {
      setFormMessage(`${text} Refresh the page to see the new amounts.`);
    }
  };

  // The payment is already saved once createSettlement succeeds. A failed
  // refresh after that must not look like a failed save, or people might pay twice.
  const savePayment = async (payment) => {
    // Clear the old result and error so they don't sit next to a new one.
    setResult(null);
    setFormMessage("");
    setSaving(true);
    setConfirming(null);
    try {
      // The amounts this page showed, so the server can refuse a stale screen (#208).
      // A payment someone made to the signed-in user names that member as the payer.
      const parties = partiesFor(payment.member, myId);
      const body = {
        ...(payment.member.direction === "owedToMe" ? { payerId: parties.payerId } : {}),
        receiverId: parties.receiverId,
        amountCents: payment.amountCents,
        date: payment.date,
        expectedDirectCents: payment.member.amountCents,
        expectedSuggestedCents: payment.member.suggestedCents || 0,
      };
      const intent = JSON.stringify(body);
      if (pending.current?.intent !== intent) {
        pending.current = { intent, requestId: crypto.randomUUID() };
      }
      await HouseholdAPI.createSettlement(householdId, { ...body, requestId: pending.current.requestId });
      pending.current = null;
    } catch (error) {
      if (error?.code === "STALE_SETTLEMENT") {
        await reloadAfterStale(payment, error.message);
      } else {
        setFormMessage(error?.message || "Could not record payment.");
      }
      setSaving(false);
      return;
    }

    const name = memberName(payment.member);
    try {
      const summary = await HouseholdAPI.balanceSummary(householdId);
      setPayments(paymentsFrom(summary));
      applyDebts(summary, { memberId: "", amount: "" });
      setResult({
        username: name,
        debt: directDebtWith(summary, payment.member.userId),
        netBalanceCents: summary?.netBalanceCents ?? 0,
      });
    } catch {
      // Remember the payment so the duplicate check still sees it.
      setPayments((current) => [...current, {
        ...partiesFor(payment.member, myId),
        amountCents: payment.amountCents,
        date: payment.date,
      }]);
      setResult({ username: name, debt: null, netBalanceCents: null });
    }
    setSaving(false);
  };

  // Every save goes through here: Record payment and Pay the whole balance.
  const submitPayment = async (member, amountCents) => {
    setResult(null);
    setFormMessage("");
    setConfirming(null);

    if (!member) {
      setFormMessage("Choose a member.");
      return;
    }

    if (!date || date > torontoToday()) {
      setFormMessage("Choose today or a past date.");
      return;
    }

    const payment = { member, amountCents, date };
    const duplicate = alreadyRecorded(payments, {
      ...partiesFor(member, myId),
      amountCents,
      date,
    });
    if (duplicate) {
      setConfirming(payment);
      return;
    }

    await savePayment(payment);
  };

  const payWholeBalance = () => {
    if (!selected || saving) return;
    const whole = centsToInput(selected.amountCents);
    setAmount(whole);
    submitPayment(selected, dollarsToCents(whole));
  };

  const recordPayment = (event) => {
    event.preventDefault();
    if (saving) return;
    submitPayment(selected, dollarsToCents(amount));
  };

  if (status === "loading") {
    return <p className="household-note">Loading Settle Up…</p>;
  }

  if (status === "error") {
    return <p className="info-box error">{loadMessage}</p>;
  }

  if (status === "no-household") {
    return (
      <div>
        <div className="App-body">
          <div className="dotted-bg" aria-hidden="true" />
          <div className="container" data-aos="zoom-in-up">
            <Hero {...HERO} />
          </div>
          <div className="container container-2" data-aos="zoom-in-up">
            <NoHouseholdPanel />
          </div>
        </div>
      </div>
    );
  }

  const receiving = selected?.direction === "owedToMe";
  const direction = selected
    ? (receiving
      ? `${memberName(selected)} owes you ${formatCents(selected.amountCents)}. Record it here when they pay you.`
      : `You owe ${memberName(selected)} ${formatCents(selected.amountCents)}.`)
    : "";

  return (
    <div>
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          <Hero {...HERO} />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          <form className="form-container settle-form" onSubmit={recordPayment}>
            {result ? (
              <div className="settle-result" role="status">
                <p>Payment recorded.</p>
                <p>
                  <Link to="/settlement-history">View Settlement History</Link>{" "}
                  · <Link to="/suggested-payments">View Suggested Payments</Link>
                </p>
                {result.netBalanceCents !== null ? (
                  <>
                    <p>
                      <span className="settle-result-label">direct debt</span>
                      {result.debt?.direction === "owedToMe"
                        ? ` ${result.username} owes you ${formatCents(result.debt.amountCents)}`
                        : result.debt?.direction === "iOwe"
                        ? ` You owe ${result.username} ${formatCents(result.debt.amountCents)}`
                        : ` ${result.username} ${formatCents(result.debt?.amountCents ?? 0)}${result.debt ? "" : " settled"}`}
                    </p>
                    <p>
                      <span className="settle-result-label">net balance</span>
                      {` ${formatCents(result.netBalanceCents)}`}
                    </p>
                  </>
                ) : null}
              </div>
            ) : null}
            {formMessage ? <p className="info-box error" role="alert">{formMessage}</p> : null}
            {confirming ? (
              <div className="settle-confirm" role="alert">
                <p>
                  {`A payment from ${confirming.member.direction === "owedToMe"
                    ? `${memberName(confirming.member)} to you`
                    : `you to ${memberName(confirming.member)}`} for ${formatCents(confirming.amountCents)} on ${confirming.date} is already recorded. You can check Settlement History first.`}
                </p>
                <div className="settle-confirm-actions">
                  <button
                    type="button"
                    className="frontend-button"
                    disabled={saving}
                    onClick={() => savePayment(confirming)}
                  >
                    {saving ? "Saving..." : (confirming.member.direction === "owedToMe" ? "Record" : "Pay")}
                  </button>
                  <button type="button" className="frontend-button" onClick={() => setConfirming(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
            {options.length === 0 ? (
              <p className="household-note">
                <span>You don't owe anyone right now.</span> Nobody owes you right now.
              </p>
            ) : (
              <>
                <div className="form-group">
                  <label htmlFor="settle-member">Member</label>
                  <select
                    id="settle-member"
                    value={memberId}
                    onChange={(event) => chooseMember(event.target.value)}
                  >
                    {options.map((row) => (
                      <option key={row.userId} value={row.userId}>
                        {row.direction === "owedToMe"
                          ? `${memberName(row)}: owes you ${formatCents(row.amountCents)}`
                          : `${memberName(row)}: you owe ${formatCents(row.amountCents)}`}
                      </option>
                    ))}
                  </select>
                </div>

                {missingMember ? (
                  <p className="household-note">The member in the link has nothing left to settle, so another member is picked.</p>
                ) : null}
                {direction ? <p className="household-note settle-note">{direction}</p> : null}
                {selected && selected.suggestedCents !== selected.amountCents ? (
                  <p className="household-note">Suggested payment: {formatCents(selected.suggestedCents)}.</p>
                ) : null}

                <div className="form-group">
                  <label htmlFor="settle-amount">Amount</label>
                  <input
                    id="settle-amount"
                    type="text"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => {
                      setAmount(sanitizeMoney(event.target.value));
                      setConfirming(null);
                    }}
                    autoComplete="off"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="settle-date">Date</label>
                  <input
                    id="settle-date"
                    type="date"
                    value={date}
                    max={torontoToday()}
                    onChange={(event) => {
                      const next = event.target.value;
                      setDate(next);
                      setConfirming(null);
                      setFormMessage(next && next > torontoToday() ? "Choose today or a past date." : "");
                    }}
                  />
                </div>

                <button className="frontend-button settle-whole" type="button" onClick={payWholeBalance} disabled={saving}>
                  {receiving ? "Record the whole balance" : "Pay the whole balance"}
                </button>
                <button className="frontend-button" type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Record payment"}
                </button>
              </>
            )}
          </form>
          {/* #236: Settlement History is always one click away, not only after a save */}
          <nav className="settle-links" aria-label="Settle Up links">
            <Link className="frontend-button" to="/settlement-history">Settlement History</Link>
          </nav>
        </div>
      </div>
    </div>
  );
}