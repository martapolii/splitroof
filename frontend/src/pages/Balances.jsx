import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api";
import Hero from "../components/Hero.jsx";

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

function formatAmount(cents) {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  return money.format(Math.abs(safeCents) / 100);
}

// The sign is part of the text (+$60.00, -$30.00), so the amount classes get no-sign
function formatSigned(cents) {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  if (safeCents > 0) return `+${formatAmount(safeCents)}`;
  if (safeCents < 0) return `-${formatAmount(safeCents)}`;
  return formatAmount(0);
}

function amountClass(cents) {
  if (cents > 0) return "amount-positive";
  if (cents < 0) return "amount-negative";
  return "";
}

export default function Balances() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [household, setHousehold] = useState(null);
  const [balances, setBalances] = useState([]);
  const [debts, setDebts] = useState([]);

  useEffect(() => {
    AOS.init();
  }, []);

  useEffect(() => {
    let active = true;

    async function loadBalances() {
      setLoading(true);
      setError("");
      try {
        const currentData = await HouseholdAPI.current();
        if (!active) return;

        if (!currentData?.household?.id) {
          setHousehold(null);
          setBalances([]);
          setDebts([]);
          return;
        }

        const householdId = currentData.household.id;
        setHousehold(currentData.household);

        const [balanceRows, debtData] = await Promise.all([
          HouseholdAPI.balances(householdId),
          HouseholdAPI.debts(householdId),
        ]);
        if (!active) return;

        const nameById = new Map(
          (currentData.members || []).map((member) => [
            member.uid,
            member.username || member.uid,
          ])
        );

        const enrichedBalances = (Array.isArray(balanceRows) ? balanceRows : []).map(
          (row) => ({
            userId: row.userId,
            username: nameById.get(row.userId) || row.userId,
            balanceCents: row.balanceCents ?? 0,
          })
        );

        setBalances(enrichedBalances);
        setDebts(Array.isArray(debtData?.debts) ? debtData.debts : []);
      } catch (err) {
        if (!active) return;
        setError(err?.message || "Failed to load household balances.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadBalances();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />

        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Running balances", "Who owes whom", "Fair shares"]}
            eyebrow="Balances"
            fixedLine="Household Balances"
            label="Household Balances"
            subtext="Each member's running balance and who owes whom in your household."
            sectionLabel="Household Balances"
          />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          {loading && (
            <section className="panel">
              <p className="panel-note">Loading balances...</p>
            </section>
          )}

          {!loading && error && (
            <section className="panel">
              <p className="info-box error" role="alert">
                {error}
              </p>
            </section>
          )}

          {!loading && !error && !household && (
            <section className="panel">
              <p className="panel-note">You are not in a household yet.</p>
              <p>
                <Link className="frontend-button button-primary" to="/household">
                  Go to Household
                </Link>
              </p>
            </section>
          )}

          {!loading && !error && household && (
            <>
              <p className="household-label">{household.name}</p>

              <section className="panel" aria-labelledby="member-balances-heading">
                <h2 id="member-balances-heading">Member Running Balances</h2>
                {balances.length === 0 ? (
                  <p className="panel-note">No member balances available yet.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Member</th>
                          <th scope="col" className="num">Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {balances.map((member) => (
                          <tr key={member.userId}>
                            <th scope="row">{member.username}</th>
                            <td className={`num no-sign ${amountClass(member.balanceCents)}`}>
                              {formatSigned(member.balanceCents)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="panel" aria-labelledby="who-owes-whom-heading">
                <h2 id="who-owes-whom-heading">Who Owes Whom</h2>
                {debts.length === 0 ? (
                  <p className="panel-note">All settled up. No outstanding balances between members.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Debt</th>
                          <th scope="col" className="num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {debts.map((debt, index) => (
                          <tr key={`${debt.fromUserId}-${debt.toUserId}-${index}`}>
                            <th scope="row">
                              {`${debt.fromUsername || debt.fromUserId} owes ${debt.toUsername || debt.toUserId}`}
                            </th>
                            <td className="num">{formatAmount(debt.amountCents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
