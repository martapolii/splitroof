import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api.js";
import Hero from "../components/Hero.jsx";
import { dollarsToCents, formatCents, sanitizeMoney } from "../utils/expenseSplit.js";
import "./SettleUp.css";

// Suggested Payments (#221) can open /settle?member=<userId>&amount=20
// or /settle?memberId=<userId>&amountCents=2000 and the form starts filled in.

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

// People the signed-in user can pay. The settlement route records that user as
// the payer, so members who owe them stay off this form. The amount is the
// direct debt on the balance summary.
function peopleYouOwe(data) {
  return (Array.isArray(data?.directDebts) ? data.directDebts : [])
    .filter((row) => row?.direction === "iOwe" && row?.userId && row.amountCents > 0)
    .sort((left, right) => (left.username || left.userId).localeCompare(right.username || right.userId));
}

const memberName = (row) => row?.username || row?.userId || "this member";

// A payment larger than the debt flips it the other way. Settled means no
// direct debt is left in either direction.
function directDebtCents(data, userId) {
  const rows = (Array.isArray(data?.directDebts) ? data.directDebts : [])
    .filter((row) => row?.userId === userId && Number(row.amountCents) > 0);
  const debt = rows.find((row) => row.direction === "iOwe")
    || rows.find((row) => row.direction === "owedToMe");
  return debt?.amountCents ?? 0;
}

// The reloaded summary can drop a debt that just flipped. Paying more than the
// direct debt on the form leaves that difference, so it is not settled.
function directDebtAfterPayment(summary, member, paidCents) {
  const recorded = directDebtCents(summary, member?.userId);
  if (recorded > 0) return recorded;
  const owed = Number(member?.amountCents) || 0;
  const paid = Number(paidCents) || 0;
  if (paid > owed) return paid - owed;
  return 0;
}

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
  const [formMessage, setFormMessage] = useState("");
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);

  const selected = options.find((row) => row.userId === memberId) || null;

  const applyDebts = (data, prefer) => {
    const next = peopleYouOwe(data);
    const requested = next.find((row) => row.userId === prefer.memberId);
    const chosen = requested || next.find((row) => row.userId === memberId) || next[0] || null;
    setOptions(next);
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
        applyDebts(summary, prefer);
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
    setAmount(row ? centsToInput(row.amountCents) : "");
    setFormMessage("");
  };

  const savePayment = async (paidMember, amountCents) => {
    setResult(null);
    setFormMessage("");

    if (!paidMember) {
      setFormMessage("Choose a member.");
      return;
    }

    if (!date || date > torontoToday()) {
      setFormMessage("Choose today or a past date.");
      return;
    }

    // The route stores the signed-in user as payerId and only needs the receiver.
    setSaving(true);
    try {
      await HouseholdAPI.createSettlement(householdId, {
        receiverId: paidMember.userId,
        amountCents,
        date,
      });
      const summary = await HouseholdAPI.balanceSummary(householdId);
      applyDebts(summary, { memberId: "", amount: "" });
      setResult({
        username: memberName(paidMember),
        directDebtCents: directDebtAfterPayment(summary, paidMember, amountCents),
        netBalanceCents: summary?.netBalanceCents ?? 0,
      });
    } catch (error) {
      setFormMessage(error?.message || "Could not record payment.");
    } finally {
      setSaving(false);
    }
  };

  const payWholeBalance = () => {
    if (!selected || saving) return;
    const whole = centsToInput(selected.amountCents);
    setAmount(whole);
    savePayment(selected, dollarsToCents(whole));
  };

  const recordPayment = (event) => {
    event.preventDefault();
    if (saving) return;
    savePayment(selected, dollarsToCents(amount));
  };

  if (status === "loading") {
    return <p className="household-note">Loading what you owe…</p>;
  }

  if (status === "error") {
    return <p className="info-box error">{loadMessage}</p>;
  }

  if (status === "no-household") {
    return (
      <section className="container" aria-labelledby="settle-setup-heading">
        <h1 id="settle-setup-heading">Set up your household</h1>
        <p>Create a household or join an existing one using an invite code.</p>
        <Link className="frontend-button" to="/household">
          Create or Join a Household
        </Link>
      </section>
    );
  }

  const direction = selected
    ? `You owe ${memberName(selected)} ${formatCents(selected.amountCents)}.`
    : "";

  return (
    <div className="App">
      <div className="App-body settle">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Settle up", "Full or partial", "Record a payment"]}
            eyebrow="Settle Up"
            fixedLine="Settle Up"
            label="Settle Up"
            subtext="Record a payment to someone you owe. A partial amount is fine."
            sectionLabel="Settle Up"
          />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          <form className="form-container settle-form" onSubmit={recordPayment}>
            {result ? (
              <div className="settle-result" role="status">
                <p>Payment recorded.</p>
                <p>
                  <span className="settle-result-label">direct debt</span>
                  {` ${result.username} ${formatCents(result.directDebtCents)}`}
                  {result.directDebtCents === 0 ? " settled" : ""}
                </p>
                <p>
                  <span className="settle-result-label">net balance</span>
                  {` ${formatCents(result.netBalanceCents)}`}
                </p>
              </div>
            ) : null}
            {formMessage ? <p className="info-box error" role="alert">{formMessage}</p> : null}
            {options.length === 0 ? (
              <p className="household-note">You don't owe anyone right now.</p>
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
                        {`${memberName(row)} — you owe ${formatCents(row.amountCents)}`}
                      </option>
                    ))}
                  </select>
                </div>

                {direction ? <p className="household-note settle-note">{direction}</p> : null}

                <div className="form-group">
                  <label htmlFor="settle-amount">Amount</label>
                  <input
                    id="settle-amount"
                    type="text"
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(sanitizeMoney(event.target.value))}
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
                      setFormMessage(next && next > torontoToday() ? "Choose today or a past date." : "");
                    }}
                  />
                </div>

                <button className="frontend-button settle-whole" type="button" onClick={payWholeBalance} disabled={saving}>
                  Pay the whole balance
                </button>
                <button className="frontend-button" type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Record payment"}
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
