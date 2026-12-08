import { formatCents } from "../utils/expenseSplit.js";
import { budgetStatus } from "../utils/budgetStatus.js";
import "./CategoryProgress.css";

export default function CategoryProgress({ category, limitCents = 0, spentCents = 0 }) {
  // No budget saved for this category yet.
  if (!limitCents) {
    return (
      <div className="progress-card">
        <h3>{category}</h3>
        <p>No budget set. Spent so far: {formatCents(spentCents)}</p>
      </div>
    );
  }

  const status = budgetStatus(spentCents, limitCents);
  const percent = Math.floor((spentCents * 100) / limitCents);
  const barWidth = Math.min(percent, 100);
  const leftCents = limitCents - spentCents;

  return (
    <div className={`progress-card ${status}`}>
      <h3>{category}</h3>

      <div
        className="progress-track"
        role="progressbar"
        aria-valuenow={barWidth}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`progress-fill ${status}`} style={{ width: `${barWidth}%` }} />
      </div>

      <p>
        {formatCents(spentCents)} spent of {formatCents(limitCents)},{" "}
        {leftCents >= 0 ? `${formatCents(leftCents)} left` : `${formatCents(-leftCents)} over`} ({percent}%)
      </p>

      {status === "warning" && (
        <p role="alert" className="warn-text">
          Warning: you have used {percent}% of the {category} budget.
        </p>
      )}
      {status === "over" && (
        <p role="alert" className="over-text">
          Budget reached: you have used {percent}% of the {category} budget.
        </p>
      )}
    </div>
  );
}