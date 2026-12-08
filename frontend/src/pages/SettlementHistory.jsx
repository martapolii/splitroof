import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api";
import Hero from "../components/Hero.jsx";

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

function formatCents(cents) {
  const safe = typeof cents === "number" && Number.isFinite(cents) ? cents : 0;
  return money.format(safe / 100);
}

export default function SettlementHistory() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [household, setHousehold] = useState(null);
  const [settlements, setSettlements] = useState([]);

  useEffect(() => {
    AOS.init();
  }, []);

  useEffect(() => {
    let active = true;

    async function loadSettlementHistory() {
      setLoading(true);
      setError("");

      try {
        const currentData = await HouseholdAPI.current();
        if (!active) return;

        if (!currentData?.household?.id) {
          setHousehold(null);
          setSettlements([]);
          return;
        }

        const hh = currentData.household;
        setHousehold(hh);

        const rows = await HouseholdAPI.settlements(hh.id);
        if (!active) return;

        setSettlements(Array.isArray(rows) ? rows : []);
      } catch (err) {
        if (!active) return;
        setError(err?.message || "Failed to load settlement history.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadSettlementHistory();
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
            phrases={["Recorded payments", "Who paid whom", "Settled up"]}
            eyebrow="Settle Up"
            fixedLine="Settlement History"
            label="Settlement History"
            subtext="Every payment recorded between members of your household."
            sectionLabel="Settlement History"
          />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          {loading && (
            <section className="panel">
              <p className="panel-note">Loading settlement history...</p>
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

              <section className="panel" aria-labelledby="settlement-history-heading">
                <h2 id="settlement-history-heading">Payments</h2>
                {settlements.length === 0 ? (
                  <p className="panel-note">No settlements recorded yet.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Paid By</th>
                          <th scope="col">Received By</th>
                          <th scope="col" className="num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {settlements.map((payment, index) => {
                          const key = payment.id || `${payment.date}-${payment.payerId}-${payment.receiverId}-${index}`;
                          const payer = payment.payerUsername || payment.payerId;
                          const receiver = payment.receiverUsername || payment.receiverId;

                          return (
                            <tr key={key}>
                              <td>{payment.date}</td>
                              <td>{payer}</td>
                              <td>{receiver}</td>
                              <td className="num">{formatCents(payment.amountCents)}</td>
                            </tr>
                          );
                        })}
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
