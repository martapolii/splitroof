import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { apiFetch, HouseholdAPI } from "../api.js";
import { formatCents } from "../utils/expenseSplit.js";
import { formatMoney } from "../utils/formatMoney.js";
import Hero from "../components/Hero.jsx";
import NoHouseholdPanel from "../components/NoHouseholdPanel.jsx";
import "./WhatDoIOwe.css";

const OWE_PATH = (householdId) => `/api/households/${householdId}/balance-summary`;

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
    <div>
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Your net balance", "Who you owe", "Your shares"]}
            eyebrow="Balances"
            fixedLine="What Do I Owe"
            label="What Do I Owe"
            subtext="Your net balance, how it was worked out, and who you owe or who owes you."
            sectionLabel="What Do I Owe"
          />
        </div>
        <div className="container container-2" data-aos="zoom-in-up">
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
  const [noHousehold, setNoHousehold] = useState(false);

  useEffect(() => {
    AOS.init();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const current = await HouseholdAPI.current();
        const householdId = current?.household?.id;
        if (!householdId) {
          if (!cancelled) setNoHousehold(true);
          return;
        }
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
        <section className="panel">
          <p className="panel-note">Loading your balance...</p>
        </section>
      </Shell>
    );
  }

  if (noHousehold) {
    return (
      <Shell>
        <NoHouseholdPanel alert />
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <section className="panel">
          <p role="alert" className="owe-error">{error}</p>
        </section>
      </Shell>
    );
  }

  if (!data) return null;
  const expenses = data.expenses ?? [];

  const debts = (data.directDebts ?? []).filter((d) => d.amountCents !== 0);
  // Settled only when the net balance AND every direct debt are $0.
  const settled = data.netBalanceCents === 0 && debts.length === 0;
  const tone = data.netBalanceCents < 0 ? "owe" : data.netBalanceCents > 0 ? "owed" : "";

  const breakdown = data.breakdown ?? {};
  const paidCents = breakdown.expensesPaidCents ?? 0;
  const shareCents = breakdown.mySharesCents ?? 0;
  const paymentsMadeCents = breakdown.paymentsMadeCents ?? 0;
  const paymentsReceivedCents = breakdown.paymentsReceivedCents ?? 0;
  const breakdownTotalCents = paidCents - shareCents + paymentsMadeCents - paymentsReceivedCents;

  const breakdownRows = [
    { key: "paid", label: "What I paid", effectCents: paidCents },
    { key: "shares", label: "My shares", effectCents: -shareCents },
    { key: "made", label: "Payments I made", effectCents: paymentsMadeCents },
    { key: "received", label: "Payments I received", effectCents: -paymentsReceivedCents },
  ];

  return (
    <Shell>
      {settled && (
        <p role="status" className="owe-settled">
          You are settled. You owe nothing and nobody owes you.
        </p>
      )}

      <section className="panel owe-card" aria-label="Net balance">
        <p className="owe-label">Net balance</p>
        <p className={`owe-amount ${tone}`}>{netText(data.netBalanceCents)}</p>
      </section>

      <section className="panel owe-card" aria-label="How the balance was worked out">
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

      <section className="panel owe-card" aria-label="Direct debts">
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
        {/* add link to suggested payments page ( #221 ) */}
        <div className="owe-actions">
          <Link className="frontend-button" to="/suggested-payments">
            Suggested Payments
          </Link>
        </div>
      </section>

      {/* #214: Show every expense returned by the balance summary. */}
      <section className="panel owe-card" aria-labelledby="owe-expenses-heading">
        <h2 id="owe-expenses-heading" className="owe-label">Expenses</h2>
        {expenses.length === 0 ? (
          <p>No expenses to show.</p>
        ) : (
          <ul className="owe-debts">
            {expenses.map((expense) => (
              <li key={expense.id} className="owe-debt-row">
                <div>
                  <strong>{expense.description}</strong>
                  <div>{expense.date}</div>
                  {expense.paidByMe && <div>Paid by you</div>}
                </div>
                <div>
                  <div>Total {formatMoney(expense.amountCents)}</div>
                  <div>My share {formatMoney(expense.myShareCents)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Shell>
  );
}