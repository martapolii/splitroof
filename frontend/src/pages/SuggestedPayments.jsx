import { useEffect, useState } from "react";
import AOS from 'aos';
import 'aos/dist/aos.css';
import Hero from "../components/Hero.jsx";
import "./WhoOwesMe.css";

// main business logic for the page
export default function SuggestedPayments() {

    // AOS Animations
    useEffect(() => {
        AOS.init();
    }, []);

    // check status of page to determine what to show to the user if page conditions not met (loading, error, no household)
    const [status, setStatus] = useState("loading");
    const [message, setMessage] = useState("");

    if (status === "loading") {
        return <p className="household-note">Loading suggested payments…</p>;
    }

    if (status === "error") {
        return <p className="info-box error">{message}</p>;
    }

    if (status === "no-household") {
        return (
                <section className="container" aria-labelledby="suggested-setup-heading">
                    <h1 id="suggested-setup-heading">Set up your household</h1>
                <p>Create a household or join an existing one using an invite code.</p>
                <Link className="frontend-button" to="/household">
                    Create or Join a Household
                </Link>
            </section>
        );
    }

    return (
        <div className="App">
            <div className="App-body">
                <div className="dotted-bg" aria-hidden="true" />
                <div className='container' data-aos="zoom-in-up">
                    <Hero
                        phrases={["Househould balances", "Who pays whom"]}
                        eyebrow="Suggested Payments"
                        fixedLine="Suggested Payments"
                        label="Suggested Payments"
                        subtext={`Suggested payments.`}
                        sectionLabel="Suggested Payments"
                    />
                </div>

                <div className="container container-2" data-asos="zoom-in-up">
                    <section className="owed-panel" aria-labelledby="owed-balance-label">
                        <div className="owed-toolbar">
                            <dl className="owed-balance">
                                <dt>Suggested Payments</dt>


                                {/* show my own payments first */}
                                {/* show who owes who & how much - each payment opens up settle up */}
                                {/* show a clear message when there is nothing to pay */}


                            </dl>

                        </div>

                    </section>
                </div>

            </div>
        </div>
    );
}