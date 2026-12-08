import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from 'aos';
import 'aos/dist/aos.css';
import { apiFetch, HouseholdAPI } from "../api.js";
import Hero from "../components/Hero.jsx";
import NoHouseholdPanel from "../components/NoHouseholdPanel.jsx";
import { formatCents } from "../utils/expenseSplit.js";
import "./SuggestedPayments.css";

const HERO = {
    phrases: ["Household balances", "Who pays whom"],
    eyebrow: "Suggested Payments",
    fixedLine: "Suggested Payments",
    label: "Suggested Payments",
    subtext: "Your suggested payments appear first.",
    sectionLabel: "Suggested Payments",
};

// Suggested Payments page ( #221 )
export default function SuggestedPayments() {
    const [myUserId, setMyUserId] = useState("");
    const [eligibleRecipients, setEligibleRecipients] = useState([]);
    const [rows, setRows] = useState([]);
    const [loadMessage, setLoadMessage] = useState("");
    const [status, setStatus] = useState("loading");

    const loadError = (error) => (
        error?.message === "Failed to fetch"
            ? "Could not reach the API. Start the backend, then refresh."
            : error?.message || "Could not load suggested payments."
    );


    // AOS Animations
    useEffect(() => {
        AOS.init();
    }, []);

    useEffect(() => {
        let ignore = false;

        // load the suggested payments for current household & user
        async function load() {
            try {
                // get current household and user
                const current = await HouseholdAPI.current();
                if (ignore) return;
                if (current?.household === null) {
                    setStatus("no-household");
                    return;
                }

                // get householdId and userId from current user session
                const householdId = current?.household?.id;
                const userId = current?.user?.uid;
                if (!householdId || !userId) {
                    throw new Error("Could not identify the current user or household.");
                }

                // #219: Read the household's suggested payments.
                  const result = await apiFetch(
                    `/api/households/${encodeURIComponent(householdId)}/suggested-payments`,
                ); 
                if (ignore) return;

                if (!Array.isArray(result?.payments)) {
                    throw new Error("Could not read the suggested payments list.");
                }

                // separate payments into those owed by the current user and those owed by others, so we can display the current user's payments first
                const mine = result.payments.filter((row) => row.payerId === userId);
                const others = result.payments.filter((row) => row.payerId !== userId);

                // #83: Settle Up can prefill recipients listed in iOwe
                const owed = mine.length > 0
                    ? await HouseholdAPI.amountsOwed(householdId).catch(() => {
                        if (!ignore) {
                            setLoadMessage("Could not check which payments can open Settle Up. Refresh to try again.");
                        }
                        return null;
                    })
                    : null;
                if (ignore) return;

                // set state variables for table
                setEligibleRecipients((owed?.iOwe ?? [])
                    .filter((row) => row.amountCents > 0)
                    .map((row) => row.userId));
                setMyUserId(userId);
                setRows([...mine, ...others]);
                setStatus("ready");

            } catch (error) {
                if (ignore) return;
                setLoadMessage(loadError(error));
                setStatus("error");
            }
        }

        load();
        return () => {
            ignore = true;
        };
    }, []);

    // check status of page to determine what to show to the user if page conditions not met (loading, error, no household)
    if (status === "loading") {
        return <p className="household-note">Loading suggested payments…</p>;
    }
    if (status === "error") {
        return <p className="info-box error">{loadMessage}</p>;
    }
    if (status === "no-household") {
        return (
            <div>
                <div className="App-body">
                    <div className="dotted-bg" aria-hidden="true" />
                    <div className="container" data-aos="zoom-in-up">
                        <Hero {...HERO} />
                    </div>
                    <div className="container container-2" data-aos="zoom-in-up">
                        <NoHouseholdPanel />
                    </div>
                </div>
            </div>
        );
    }

    // render the suggested payments table
    return (
        <div>
            <div className="App-body">
                <div className="dotted-bg" aria-hidden="true" />
                <div className='container' data-aos="zoom-in-up">
                    <Hero {...HERO} />
                </div>

                <div className="container container-2" data-aos="zoom-in-up">
                    <section className="suggested-payments-panel" aria-label="Household payment suggestions">
                        {loadMessage && <p className="info-box error" role="alert">{loadMessage}</p>}
                        {rows.length === 0 ? (
                            <p className="household-note">Everyone is settled up. No payments are needed.</p>
                        ) : (
                            <table className="suggested-payments-table">
                                {/* table that displays suggested payments: */}
                                <thead>
                                    <tr>
                                        <th scope="col">Payer</th>
                                        <th scope="col">Receiver</th>
                                        <th scope="col">Amount</th>
                                        <th scope="col" aria-label="Actions"/>
                                    </tr>
                                </thead>
                                <tbody>
                                    {/* iterate through the suggested payments and display them in the table */}
                                    {rows.map((row) => {
                                        const receiver = row.receiverUsername || row.receiverId;
                                        const amount = formatCents(row.amountCents);
                                        const isMyPayment = row.payerId === myUserId;
                                        const canPrefill = isMyPayment &&
                                            eligibleRecipients.includes(row.receiverId);
                                        const settlePath = `/settle?memberId=${encodeURIComponent(row.receiverId)}&amountCents=${row.amountCents}`;

                                        return (
                                            <tr key={`${row.payerId}:${row.receiverId}`}>
                                                <th scope="row">{row.payerUsername || row.payerId}</th>
                                                <td>{receiver}</td>
                                                <td> {amount}</td>
                                                <td>
                                                    {canPrefill && (
                                                        <Link className="frontend-button" to={settlePath}>
                                                            Settle Up
                                                        </Link>
                                                    )}
                                                    {/* #221: Explain the missing action on an indirect payment. */}
                                                    {isMyPayment && !canPrefill && !loadMessage && (
                                                        <span>Settle Up is unavailable for this payment.</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
