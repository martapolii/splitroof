import { useEffect, useState } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import { AssistantAPI, HouseholdAPI } from "../api.js";
import "./Assistant.css";

// #228 assistant chat box
const errorText = (err) =>
  err?.message === "Failed to fetch"
    ? "Could not reach the API. Start the backend, then try again."
    : err?.message || "The assistant could not answer. Try again.";

export default function Assistant() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    AOS.init();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setAnswer("");
    setError("");

    if (!question.trim()) {
      setError("Type a question first.");
      return;
    }

    setLoading(true);
    try {
      const current = await HouseholdAPI.current();
      const householdId = current?.household?.id;
      if (!householdId) throw new Error("You are not in a household");
      const result = await AssistantAPI.ask(householdId, question.trim());
      if (!result?.answer) throw new Error("The assistant could not answer. Try again.");
      setAnswer(result.answer);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className="container" data-aos="zoom-in-up">
          <div className="assistant-page">
            <h1>Assistant</h1>
            <p className="muted">Ask a question about your household's expenses and balances.</p>

            <form className="assistant-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="assistant-question">Your question</label>
                <input
                  id="assistant-question"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="How much did we spend on groceries this month?"
                />
              </div>
              <button className="frontend-button" type="submit" disabled={loading}>
                Ask
              </button>
            </form>

            {loading && <p className="assistant-loading">Thinking...</p>}
            {error && <p role="alert" className="info-box error">{error}</p>}
            {answer && (
              <div className="assistant-answer" aria-live="polite">
                <p>{answer}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
