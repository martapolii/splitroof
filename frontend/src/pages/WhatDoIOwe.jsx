import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { apiFetch, HouseholdAPI } from "../api.js";
import { formatCents } from "../utils/expenseSplit.js";
import "./WhatDoIOwe.css";

// TEMP: sample data in the shape proposed for the #216 route.
// When #216 is merged and the shape is confirmed, set USE_SAMPLE_DATA to false.
const USE_SAMPLE_DATA = true;

// TODO: replace with the real route from #216
const OWE_PATH = (householdId) => `/api/households/${householdId}/balance-summary`;

// TODO: confirm route path with Marta (#221)
const SUGGESTED_PAYMENTS_PATH = "/suggested-payments";

const SAMPLE_DATA = {
  netBalanceCents: -4500,
  // Parts add up to netBalanceCents: 6000 - 11500 + 2000 - 1000 = -4500 (-$45.00) (#215)
  paidCents: 6000,
  shareCents: 11500,
  paymentsMadeCents: 2000,
  paymentsReceivedCents: 1000,
  directDebts: [
    { userId: "u2", username: "Sean", direction: "iOwe", amountCents: 3000 },
    { userId: "u3", username: "Brianna", direction: "iOwe", amountCents: 1500 },
  ],
};

function netText(cents) {
  if (cents < 0) return `You owe ${formatCents(-cents)}`;
  if (cents > 0) return `You are owed ${formatCents(cents)}`;
  return formatCents(0);
}

function signedPartText(cents) {
  if (cents > 0) return `+${formatCents(cents)}`;
  if (cents < 0) return `-${formatCents(-cents)}`;
  return formatCents(0);
}

function debtText(debt) {
  return debt.direction === "iOwe"
    ? `You owe ${debt.username}`
    : `${debt.username} owes you`;
}

function Shell({ children }) {
  return (
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          {children}
        </div>
      </div>
    </div>
  );
}

export default function WhatDoIOwe() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    AOS.init();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        if (USE_SAMPLE_DATA) {
          if (!cancelled) setData(SAMPLE_DATA);
          return;
        }
        const current = await HouseholdAPI.current();
        const householdId = current?.household?.id;
        if (!householdId) throw new Error("You are not in a household");
        const result = await apiFetch(OWE_PATH(householdId));
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load your balance.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <Shell>
        <p>Loading your balance...</p>
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <p role="alert" className="owe-error">{error}</p>
      </Shell>
    );
  }

  if (!data) return null;

  const debts = (data.directDebts ?? []).filter((d) => d.amountCents !== 0);
  // Settled only when the net balance AND every direct debt are $0.
  const settled = data.netBalanceCents === 0 && debts.length === 0;
  const tone = data.netBalanceCents < 0 ? "owe" : data.netBalanceCents > 0 ? "owed" : "";

  const paidCents = data.paidCents ?? 0;
  const shareCents = data.shareCents ?? 0;
  const paymentsMadeCents = data.paymentsMadeCents ?? 0;
  const paymentsReceivedCents = data.paymentsReceivedCents ?? 0;
  const breakdownTotalCents = paidCents - shareCents + paymentsMadeCents - paymentsReceivedCents;

  const breakdownRows = [
    { key: "paid", label: "What I paid", effectCents: paidCents },
    { key: "shares", label: "My shares", effectCents: -shareCents },
    { key: "made", label: "Payments I made", effectCents: paymentsMadeCents },
    { key: "received", label: "Payments I received", effectCents: -paymentsReceivedCents },
  ];

  return (
    <Shell>
      <h1>What Do I Owe</h1>

      {settled && (
        <p role="status" className="owe-settled">
          You are settled. You owe nothing and nobody owes you.
        </p>
      )}

      <section className="owe-card" aria-label="Net balance">
        <p className="owe-label">Net balance</p>
        <p className={`owe-amount ${tone}`}>{netText(data.netBalanceCents)}</p>
      </section>

      <section className="owe-card" aria-label="How the balance was worked out">
        <p className="owe-label">How the balance was worked out</p>
        <ul className="owe-debts">
          {breakdownRows.map((row) => (
            <li key={row.key} className="owe-debt-row">
              <span>{row.label}</span>
              <strong>{signedPartText(row.effectCents)}</strong>
            </li>
          ))}
          <li className="owe-debt-row owe-breakdown-total">
            <span>Net balance total</span>
            <strong>{netText(breakdownTotalCents)}</strong>
          </li>
        </ul>
      </section>

      <section className="owe-card" aria-label="Direct debts">
        <p className="owe-label">Direct debts</p>
        {debts.length === 0 ? (
          <p>No direct debts.</p>
        ) : (
          <ul className="owe-debts">
            {debts.map((debt) => (
              <li key={`${debt.userId}-${debt.direction}`} className="owe-debt-row">
                <span>{debtText(debt)}</span>
                <strong>{formatCents(debt.amountCents)}</strong>
              </li>
            ))}
          </ul>
        )}
        <div className="owe-actions">
          <Link className="frontend-button" to={SUGGESTED_PAYMENTS_PATH}>
            Suggested Payments
          </Link>
        </div>
      </section>
    </Shell>
  );
}