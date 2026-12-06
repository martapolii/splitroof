import { useState } from "react";
import { HouseholdAPI } from "../api.js";

// Save a custom category for the current household ( #245 )
export default function AddCategoryForm({ householdId }) {
  const [name, setName] = useState("");
  const [savedName, setSavedName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSavedName("");

    // Trim whitespace and check for empty name
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a category name.");
      return;
    }

    // Call the API to create the category
    setSubmitting(true);
    try {
      const { customCategories } = await HouseholdAPI.createCategory(householdId, trimmed); // disable submission while saving
      setSavedName(customCategories.at(-1)); 
      setName("");
    } catch (err) {
      setError(err.message || "Could not add category.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form-container" onSubmit={handleSubmit}>
      <h2>Add Category</h2>

      <div className="form-group">
        <label htmlFor="category-name">Category name</label>
        <input
          id="category-name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={submitting}
          required
        />
      </div>

        {/* display API error by the field*/}
      {error && <p className="info-box error" role="alert">{error}</p>}
      {savedName && <p role="status">{savedName} was added.</p>}

      <button className="frontend-button" type="submit" disabled={submitting}>
        {submitting ? "Adding..." : "Add Category"}
      </button>
    </form>
  );
}