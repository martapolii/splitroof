import { useState } from "react";
import { HouseholdAPI } from "../api.js";

export default function CreateHouseholdForm({ onCreated }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a household name.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await HouseholdAPI.create(trimmed);
      const householdObj = data?.household || data;
      const householdId =
        householdObj?.id || householdObj?._id || data?.householdId || "";
      const householdName = householdObj?.name || trimmed;

      if (householdId) {
        localStorage.setItem("householdId", householdId);
      }

      onCreated?.({ id: householdId, name: householdName });
    } catch (err) {
      setError(err.message || "Could not create household.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="panel household-form" aria-label="Create household">
      <h2>Create a Household</h2>

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="household-name">Household name</label>
          <input
            id="household-name"
            name="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Apartment 4B"
            disabled={submitting}
            required
          />
        </div>

        {error && (
          <p className="info-box error" role="alert">
            {error}
          </p>
        )}

        <button className="frontend-button button-primary" type="submit" disabled={submitting}>
          {submitting ? "Creating..." : "Create Household"}
        </button>
      </form>
    </section>
  );
}