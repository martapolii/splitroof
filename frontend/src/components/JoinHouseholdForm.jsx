import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../api.js";

// onJoined (optional) gets the household the user joined. Without it the form
// goes to the dashboard after joining.
export default function JoinHouseholdForm({ onJoined }) {
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const code = inviteCode.trim();
    if (!code) {
      setError("Invite code is required");
      return;
    }

    setIsLoading(true);
    try {
      const joined = await apiFetch("/api/households/join", {
        method: "POST",
        body: { inviteCode: code },
      });
      if (onJoined && joined?.id) {
        onJoined(joined);
        return;
      }
      navigate("/dashboard");
    } catch (err) {
      setError(err.message || "Could not join this household.");
      setIsLoading(false);
    }
  }

  return (
    <form className="panel household-form" aria-label="Join household" onSubmit={handleSubmit}>
      <h2>Join with a code</h2>

      {error && (
        <p className="info-box error" role="alert">
          {error}
        </p>
      )}

      <div className="form-group">
        <label htmlFor="invite-code">Invite code</label>
        <input
          id="invite-code"
          type="text"
          value={inviteCode}
          onChange={(event) => setInviteCode(event.target.value)}
          placeholder="Enter invite code"
          autoComplete="off"
          spellCheck={false}
          required
        />
      </div>

      <button className="frontend-button button-primary" type="submit" disabled={isLoading}>
        {isLoading ? "Joining..." : "Join household"}
      </button>
    </form>
  );
}