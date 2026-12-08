import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { HouseholdAPI } from "../api.js";

export default function CreateHouseholdForm({ onCreated }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);
  const navigate = useNavigate();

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

      const result = { id: householdId, name: householdName };
      setCreated(result);
      onCreated?.(result);
    } catch (err) {
      setError(err.message || "Could not create household.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoToDashboard = () => {
    navigate("/dashboard", {
      state: {
        createdHousehold: created,
      },
    });
  };

  return (
    <section className="panel household-form" aria-label="Create household">
      <h2>Create a Household</h2>

      {!created ? (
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
      ) : (
        <div className="household-created">
          <p>
            <strong>{created.name}</strong> has been created.
          </p>
          <p>
            Role: <strong>Household Admin</strong>
          </p>
          <p>Your invite code is below.</p>
          <button className="frontend-button button-primary" type="button" onClick={handleGoToDashboard}>
            Go to Dashboard
          </button>
        </div>
      )}
    </section>
  );
}