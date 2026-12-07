import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api.js";
import Hero from "../components/Hero.jsx";
import { dollarsToCents, formatCents, sanitizeMoney, todayDateInput } from "../utils/expenseSplit.js";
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

// People the signed-in user can pay. The settlement route records that user as
// the payer, so members who owe them stay off this form.
function peopleYouOwe(data) {
  return (Array.isArray(data?.iOwe) ? data.iOwe : [])
    .filter((row) => row?.userId && row.amountCents > 0)
    .map(row => ({
      ...row,
      suggestedCents: (data.suggestedPayments || []).find(payment => payment.receiverId === row.userId)?.amountCents || 0,
    }))
    .sort((left, right) => (left.username || left.userId).localeCompare(right.username || right.userId));
}

const memberName = (row) => row?.username || row?.userId || "this member";

// Same payer, receiver, amount, and date as a payment already saved (#209).
function alreadyRecorded(payments, payment) {
  return (Array.isArray(payments) ? payments : []).some((saved) =>
    saved?.payerId === payment.payerId
    && saved?.receiverId === payment.receiverId
    && saved?.amountCents === payment.amountCents
    && saved?.date === payment.date
  );
}

const paymentsFrom = (owed) => (Array.isArray(owed?.payments) ? owed.payments : []);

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
  const [date, setDate] = useState(todayDateInput);
  const [payments, setPayments] = useState([]);
  const [payerId, setPayerId] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [saved, setSaved] = useState("");
  const pending = useRef(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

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
        const owed = await HouseholdAPI.amountsOwed(current.household.id);
        if (ignore) return;
        setHouseholdId(current.household.id);
        setPayerId(current.user?.uid || "");
        setPayments(paymentsFrom(owed));
        applyDebts(owed, prefer);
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
    setSaved("");
    setConfirming(false);
  };

  const savePayment = async (amountCents) => {
    setSaving(true);
    setConfirming(false);
    try {
      const payment = {
        receiverId: selected.userId,
        amountCents,
        date,
        expectedDirectCents: selected.amountCents,
        expectedSuggestedCents: selected.suggestedCents,
      };
      const intent = JSON.stringify(payment);
      if (pending.current?.intent !== intent) {
        pending.current = { intent, requestId: crypto.randomUUID() };
      }
      await HouseholdAPI.createSettlement(householdId, { ...payment, requestId: pending.current.requestId });
      pending.current = null;
      // The payment is already saved. A failed refresh must not look like a failed save.
      const recorded = { payerId, receiverId: selected.userId, amountCents, date };
      try {
        const owed = await HouseholdAPI.amountsOwed(householdId);
        setPayments(paymentsFrom(owed));
        applyDebts(owed, { memberId: "", amount: "" });
      } catch {
        setPayments((current) => [...current, recorded]);
      }
      setSaved("Payment recorded.");
    } catch (error) {
      setFormMessage(error?.message || "Could not record payment.");
    } finally {
      setSaving(false);
    }
  };

  const recordPayment = async (event) => {
    event.preventDefault();
    setFormMessage("");
    setSaved("");

    if (!selected) {
      setFormMessage("Choose a member.");
      return;
    }

    // The route stores the signed-in user as payerId and only needs the receiver.
    const amountCents = dollarsToCents(amount);
    const duplicate = alreadyRecorded(payments, {
      payerId,
      receiverId: selected.userId,
      amountCents,
      date,
    });
    if (duplicate) {
      setConfirming(true);
      return;
    }

    await savePayment(amountCents);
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
                {selected && selected.suggestedCents !== selected.amountCents && (
                  <p className="household-note">Suggested payment: {formatCents(selected.suggestedCents)}.</p>
                )}
                {saved ? <p className="info-box" role="status">{saved}</p> : null}
                {formMessage ? <p className="info-box error" role="alert">{formMessage}</p> : null}
                {confirming ? (
                  <div className="settle-confirm" role="alert">
                    <p>
                      {`A payment from you to ${memberName(selected)} for ${formatCents(dollarsToCents(amount))} on ${date} is already recorded. You can check Settlement History first.`}
                    </p>
                    <div className="settle-confirm-actions">
                      <button
                        type="button"
                        className="frontend-button"
                        disabled={saving}
                        onClick={() => savePayment(dollarsToCents(amount))}
                      >
                        {saving ? "Saving..." : "Pay"}
                      </button>
                      <button type="button" className="frontend-button" onClick={() => setConfirming(false)}>
                        Cancel
                      </button>
                    </div>
                  </div>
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
                      setConfirming(false);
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
                    onChange={(event) => {
                      setDate(event.target.value);
                      setConfirming(false);
                    }}
                  />
                </div>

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
