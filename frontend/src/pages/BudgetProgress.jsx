import { useEffect, useState } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import { apiFetch, HouseholdAPI } from "../api.js";
import { DEFAULT_CATEGORIES } from "../categories.js";
import CategoryProgress from "../components/CategoryProgress";
import Hero from "../components/Hero.jsx";
import NoHouseholdPanel from "../components/NoHouseholdPanel.jsx";
import "./BudgetProgress.css";

const BUDGET_PATH = (householdId) => `/api/households/${householdId}/budget-progress`;

// "2026-12" -> "December 2026"
function monthName(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (!match) return month ?? "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat("en-CA", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function PageShell({ children }) {
  return (
    <div>
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Spent so far", "Money left", "Stay on budget"]}
            eyebrow="Budgets"
            fixedLine="Budget Progress"
            label="Budget Progress"
            subtext="How much of each category's monthly budget your household has used."
            sectionLabel="Budget Progress"
          />
        </div>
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
        <section className="panel">
          <p className="panel-note">Loading budget progress...</p>
        </section>
      </PageShell>
    );
  }

  if (noHousehold) {
    return (
      <PageShell>
        <NoHouseholdPanel alert />
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell>
        <section className="panel">
          <p role="alert" className="budget-error">{error}</p>
        </section>
      </PageShell>
    );
  }

  if (!data) return null;

  // One card for every default category, even ones with no budget yet.
  const rows = DEFAULT_CATEGORIES.map((name) => {
    const found = (data.categories ?? []).find((c) => c.category === name);
    return {
      category: name,
      limitCents: found?.limitCents ?? 0,
      spentCents: found?.spentCents ?? 0,
    };
  });

  return (
    <PageShell>
      <section className="panel budget-progress-page" aria-labelledby="budget-progress-month">
        <div className="budget-progress-head">
          <h2 id="budget-progress-month">{monthName(data.month)}</h2>
          <p className="budget-month-code">Month: {data.month}</p>
        </div>

        <div className="progress-grid">
          {rows.map((row) => (
            <CategoryProgress key={row.category} {...row} />
          ))}
        </div>
      </section>
    </PageShell>
  );
}