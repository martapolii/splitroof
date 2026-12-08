import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import "./InviteCodeSection.css";

export default function InviteCodeSection({ householdId, initialCode = "" }) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(!initialCode);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // The back end creates the code with the household, so we only read it.
  useEffect(() => {
    if (!householdId || initialCode) return;

    let cancelled = false;

    async function loadCode() {
      try {
        const data = await apiFetch(`/api/households/${householdId}`);
        const found = data.inviteCode ?? data.household?.inviteCode ?? "";
        if (!cancelled) setCode(found);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadCode();
    return () => {
      cancelled = true;
    };
  }, [householdId, initialCode]);

  async function handleCopy() {
    setMessage("");
    setError("");
    try {
      await navigator.clipboard.writeText(code);
      setMessage("Code copied to clipboard!");
    } catch {
      setError("Could not copy. Please select the code and copy it manually.");
    }
  }

  if (loading) {
    return (
      <section className="panel invite-section">
        <p className="panel-note">Loading invite code...</p>
      </section>
    );
  }

  return (
    <section className="panel invite-section" aria-labelledby="invite-code-heading">
      <h2 id="invite-code-heading">Invite Code</h2>
      <p className="invite-help">Share this code with your housemates so they can join.</p>

      {code ? (
        <div className="invite-code-row">
          <span className="invite-code">{code}</span>
          <button type="button" className="frontend-button button-secondary button-small" onClick={handleCopy}>
            Copy
          </button>
        </div>
      ) : (
        <p className="panel-note">No invite code found for this household.</p>
      )}

      {message && <p role="status" className="success-text">{message}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
    </section>
  );
}