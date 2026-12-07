import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BudgetAPI, HouseholdAPI } from "../api";

function currentMonthString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function dollarsToCents(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return NaN;
  return Math.round(parsed * 100);
}

function centsToInputDollars(limitCents) {
  if (typeof limitCents !== "number" || !Number.isFinite(limitCents) || limitCents <= 0) {
    return "";
  }
  return (limitCents / 100).toFixed(2);
}

function formatSavedLimit(limitCents) {
  if (typeof limitCents !== "number" || !Number.isFinite(limitCents) || limitCents <= 0) {
    return "No limit set";
  }
  return `$${(limitCents / 100).toFixed(2)} / month`;
}

export default function Budgets() {
  const [month, setMonth] = useState(currentMonthString);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [household, setHousehold] = useState(null);
  const [categories, setCategories] = useState([]);
  const [savedLimits, setSavedLimits] = useState({});
  const [inputs, setInputs] = useState({});
  const [savingCategory, setSavingCategory] = useState("");
  const [rowMessages, setRowMessages] = useState({});

  useEffect(() => {
    let active = true;

    async function loadBudgetsForMonth() {
      setLoading(true);
      setError("");
      setRowMessages({});

      try {
        const currentData = await HouseholdAPI.current();
        if (!active) return;

        if (!currentData?.household?.id) {
          setHousehold(null);
          setCategories([]);
          setSavedLimits({});
          setInputs({});
          return;
        }

        const hh = currentData.household;
        setHousehold(hh);

        // #248: Use the household's full category list, including categories with no limit (HA5,#248)
        const [{ categories: allCategories }, rows] = await Promise.all([
          HouseholdAPI.categories(hh.id),
          BudgetAPI.list(hh.id, month),
        ]);
        if (!active) return;
        setCategories(allCategories);

        // Custom category names can match built-in object properties
        const nextSaved = Object.create(null);
        const nextInputs = Object.create(null);

        for (const cat of allCategories) {
          const match = (Array.isArray(rows) ? rows : []).find(
            (b) => b.category === cat && b.month === month
          );
          const cents = match && typeof match.limitCents === "number" && match.limitCents > 0
            ? match.limitCents
            : null;
          nextSaved[cat] = cents;
          nextInputs[cat] = centsToInputDollars(cents);
        }

        setSavedLimits(nextSaved);
        setInputs(nextInputs);
      } catch (err) {
        if (!active) return;
        setError(err?.message || "Failed to load budgets.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadBudgetsForMonth();
    return () => {
      active = false;
    };
  }, [month]);

  async function handleSaveCategory(category) {
    if (!household?.id) return;

    const rawCents = dollarsToCents(inputs[category]);
    if (Number.isNaN(rawCents)) {
      setRowMessages((prev) => ({
        ...prev,
        [category]: { type: "error", text: "Enter a valid non-negative dollar amount." },
      }));
      return;
    }

    const limitCents = rawCents ?? 0;
    setSavingCategory(category);
    setRowMessages((prev) => ({ ...prev, [category]: null }));

    try {
      const saved = await BudgetAPI.save(household.id, {
        category,
        month,
        limitCents,
      });
      const effectiveCents =
        saved && typeof saved.limitCents === "number" && saved.limitCents > 0
          ? saved.limitCents
          : null;

      setSavedLimits((prev) => ({ ...prev, [category]: effectiveCents }));
      setInputs((prev) => ({ ...prev, [category]: centsToInputDollars(effectiveCents) }));
      setRowMessages((prev) => ({
        ...prev,
        [category]: { type: "success", text: "Saved" },
      }));
    } catch (err) {
      setRowMessages((prev) => ({
        ...prev,
        [category]: {
          type: "error",
          text: err?.message || "Could not save budget limit.",
        },
      }));
    } finally {
      setSavingCategory("");
    }
  }

  return (
    <section className="container">
      <h1>Monthly Category Budgets</h1>

      <div className="field">
        <label htmlFor="budget-month">Month</label>
        <input
          id="budget-month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        />
      </div>

      {loading && <p className="muted">Loading budgets...</p>}

      {!loading && error && (
        <p className="error" role="alert">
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

          <ul>
            {categories.map((category) => {
              const savedCents = savedLimits[category] ?? null;
              const isSaving = savingCategory === category;
              const msg = Object.hasOwn(rowMessages, category) ? rowMessages[category] : null;
              const inputId = `limit-${encodeURIComponent(category)}`;

              return (
                <li key={category}>
                  <div>
                    <strong>{category}</strong> —{" "}
                    <span data-testid={`saved-limit-${category}`}>
                      {formatSavedLimit(savedCents)}
                    </span>
                  </div>

                  <div>
                    <label htmlFor={inputId}>Monthly limit ($)</label>
                    <input
                      id={inputId}
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={inputs[category] ?? ""}
                      onChange={(e) =>
                        setInputs((prev) => ({ ...prev, [category]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSaveCategory(category)}
                    >
                      {isSaving ? "Saving..." : "Save"}
                    </button>
                  </div>

                  {msg && (
                    <span role={msg.type === "error" ? "alert" : "status"}>
                      {msg.text}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}