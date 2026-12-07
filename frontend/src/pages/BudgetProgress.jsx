import { useEffect, useState } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import { apiFetch, HouseholdAPI } from "../api.js";
import CategoryProgress from "../components/CategoryProgress";
import "./BudgetProgress.css";

const BUDGET_PATH = (householdId) => `/api/households/${householdId}/budget-progress`;

function PageShell({ children }) {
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

export default function BudgetProgress() {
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
        const current = await HouseholdAPI.current();
        const householdId = current?.household?.id;
        if (!householdId) throw new Error("You are not in a household");
        const result = await apiFetch(BUDGET_PATH(householdId));
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(err.message || "Could not load the budget progress.");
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
      <PageShell>
        <p>Loading budget progress...</p>
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell>
        <p role="alert" className="budget-error">{error}</p>
      </PageShell>
    );
  }

  if (!data) return null;

  // The progress API includes every household category, even without a limit (HA5,#248)
  const rows = data.categories ?? [];

  return (
    <PageShell>
      <div className="budget-progress-page">
        <h1>Budget Progress</h1>
        <p>Month: {data.month}</p>

        <div className="progress-grid">
          {rows.map((row) => (
            <CategoryProgress key={row.category} {...row} />
          ))}
        </div>
      </div>
    </PageShell>
  );
}