import { Link } from "react-router-dom";

// #187: the same panel on every page when the user isn't in a household yet.
// alert puts role="alert" on the message (some tests look for it)
export default function NoHouseholdPanel({
  message = "You are not in a household yet.",
  linkText = "Go to Household",
  alert = false,
}) {
  return (
    <section className="panel">
      <p className="panel-note" role={alert ? "alert" : undefined}>
        {message}
      </p>
      <p>
        <Link className="frontend-button button-primary" to="/household">
          {linkText}
        </Link>
      </p>
    </section>
  );
}
