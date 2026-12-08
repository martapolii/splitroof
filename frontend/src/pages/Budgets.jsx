import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from "aos";
import "aos/dist/aos.css";
import { BudgetAPI, HouseholdAPI } from "../api";
import { DEFAULT_CATEGORIES } from "../categories";
import Hero from "../components/Hero.jsx";
import "./Budgets.css";

function torontoMonthString(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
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

function effectiveBudgetForMonth(rows, category, month) {
  let latest = null;
  for (const b of Array.isArray(rows) ? rows : []) {
    if (!b || b.category !== category) continue;
    if (typeof b.month !== "string" || b.month > month) continue;
    if (!latest || b.month >= latest.month) {
      latest = b;
    }
  }
  if (!latest || typeof latest.limitCents !== "number" || latest.limitCents <= 0) {
    return { limitCents: null, carriedOver: false };
  }
  return {
    limitCents: latest.limitCents,
    carriedOver: latest.month < month,
  };
}

function formatSavedLimit(entry) {
  const limitCents = entry?.limitCents ?? null;
  if (typeof limitCents !== "number" || !Number.isFinite(limitCents) || limitCents <= 0) {
    return "No limit set";
  }
  const base = `$${(limitCents / 100).toFixed(2)} / month`;
  return entry.carriedOver ? `${base} (carried over)` : base;
}

export default function Budgets() {
  const [month, setMonth] = useState(torontoMonthString);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [household, setHousehold] = useState(null);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [savedLimits, setSavedLimits] = useState({});
  const [inputs, setInputs] = useState({});
  const [savingCategory, setSavingCategory] = useState("");
  const [rowMessages, setRowMessages] = useState({});

  useEffect(() => {
    AOS.init();
  }, []);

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
          setSavedLimits({});
          setInputs({});
          return;
        }

        const hh = currentData.household;
        setHousehold(hh);

        const custom = Array.isArray(hh.customCategories) ? hh.customCategories : [];
        const allCategories = [...DEFAULT_CATEGORIES, ...custom.filter((c) => !DEFAULT_CATEGORIES.includes(c))];
        setCategories(allCategories);

        const rows = await BudgetAPI.list(hh.id);
        if (!active) return;

        const nextSaved = {};
        const nextInputs = {};

        for (const cat of allCategories) {
          const effective = effectiveBudgetForMonth(rows, cat, month);
          nextSaved[cat] = effective;
          nextInputs[cat] = centsToInputDollars(effective.limitCents);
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
    const currentCents = savedLimits[category]?.limitCents ?? null;

    if (limitCents === 0) {
      if (!currentCents) {
        setRowMessages((prev) => ({
          ...prev,
          [category]: { type: "error", text: "Enter a monthly limit greater than $0.00." },
        }));
        return;
      }
      const confirmed = window.confirm(
        `Clear the monthly budget limit for ${category} in ${month}?`
      );
      if (!confirmed) return;
    }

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

      setSavedLimits((prev) => ({
        ...prev,
        [category]: { limitCents: effectiveCents, carriedOver: false },
      }));
      setInputs((prev) => ({ ...prev, [category]: centsToInputDollars(effectiveCents) }));
      setRowMessages((prev) => ({
        ...prev,
        [category]: {
          type: "success",
          text: effectiveCents ? "Saved" : "Limit cleared",
        },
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
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />

        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Monthly limits", "Plan your spending", "Stay on budget"]}
            eyebrow="Budgets"
            fixedLine="Monthly Budgets"
            label="Monthly Budgets"
            subtext="Set a monthly spending limit for each category in your household."
            sectionLabel="Monthly Budgets"
            action={
              <Link className="frontend-button button-secondary" to="/budget-progress">
                View Budget Progress
              </Link>
            }
          />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          <div className="budget-month form-group">
            <label htmlFor="budget-month">Month</label>
            <input
              id="budget-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>

          {loading && (
            <section className="panel">
              <p className="panel-note">Loading budgets...</p>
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

              <section className="panel" aria-labelledby="budget-categories-heading">
                <h2 id="budget-categories-heading">Category limits</h2>
                <ul className="budget-list">
                  {categories.map((category) => {
                    const savedEntry = savedLimits[category] ?? { limitCents: null, carriedOver: false };
                    const isSaving = savingCategory === category;
                    const msg = rowMessages[category];

                    return (
                      <li key={category} className="budget-row">
                        <div className="budget-row-info">
                          <strong className="budget-category">{category}</strong>
                          <span className="budget-current" data-testid={`saved-limit-${category}`}>
                            {formatSavedLimit(savedEntry)}
                          </span>
                        </div>

                        <div className="budget-row-edit">
                          <label htmlFor={`limit-${category}`}>Monthly limit ($)</label>
                          <div className="budget-row-controls">
                            <div className="money-input">
                              <span aria-hidden="true">$</span>
                              <input
                                id={`limit-${category}`}
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="0.00"
                                value={inputs[category] ?? ""}
                                onChange={(e) =>
                                  setInputs((prev) => ({ ...prev, [category]: e.target.value }))
                                }
                              />
                            </div>
                            <button
                              type="button"
                              className="frontend-button button-primary"
                              disabled={isSaving}
                              onClick={() => handleSaveCategory(category)}
                            >
                              {isSaving ? "Saving..." : "Save"}
                            </button>
                          </div>
                        </div>

                        {msg && (
                          <p
                            className={`budget-row-message ${msg.type === "error" ? "is-error" : "is-success"}`}
                            role={msg.type === "error" ? "alert" : "status"}
                          >
                            {msg.text}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
