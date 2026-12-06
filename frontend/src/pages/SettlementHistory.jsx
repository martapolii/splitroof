import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HouseholdAPI } from "../api";

function formatCents(cents) {
  const safe = typeof cents === "number" && Number.isFinite(cents) ? cents : 0;
  return `$${(safe / 100).toFixed(2)}`;
}

export default function SettlementHistory() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [household, setHousehold] = useState(null);
  const [settlements, setSettlements] = useState([]);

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
    <section className="container">
      <h1>Settlement History</h1>

      {loading && <p className="muted">Loading settlement history...</p>}

      {!loading && error && (
        <p className="info-box error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && !household && (
        <div>
          <p className="muted">You are not in a household yet.</p>
          <Link to="/household">Go to Household</Link>
        </div>
      )}

      {!loading && !error && household && (
        <>
          <p className="muted">{household.name}</p>

          {settlements.length === 0 ? (
            <p className="muted">No settlements recorded yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Paid By</th>
                  <th>Received By</th>
                  <th>Amount</th>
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
                      <td>{formatCents(payment.amountCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}