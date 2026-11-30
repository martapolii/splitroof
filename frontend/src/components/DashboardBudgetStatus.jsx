import CategoryProgress from "./CategoryProgress";
import "./DashboardBudgetStatus.css";

// budgets: [{ category, limitCents, spentCents }]
// Same cards and the same 90% / 100% warnings as the Budget Progress page (#89).
export default function DashboardBudgetStatus({ budgets = [] }) {
  // Only show categories that have a budget this month.
  const withLimit = budgets.filter((b) => b.limitCents > 0);

  return (
    <section className="dashboard-budget" aria-label="Budget status">
      <h2>Budget status</h2>
      {withLimit.length === 0 ? (
        <p>No budgets set for this month.</p>
      ) : (
        <div className="dashboard-budget-grid">
          {withLimit.map((b) => (
            <CategoryProgress
              key={b.category}
              category={b.category}
              limitCents={b.limitCents}
              spentCents={b.spentCents}
            />
          ))}
        </div>
      )}
    </section>
  );
}