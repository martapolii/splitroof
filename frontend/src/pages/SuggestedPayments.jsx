import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AOS from 'aos';
import 'aos/dist/aos.css';
import { apiFetch, HouseholdAPI } from "../api.js";
import Hero from "../components/Hero.jsx";
import { formatCents } from "../utils/expenseSplit.js";
import "./SuggestedPayments.css";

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

                // **TO-DO**:Confirm this URL and the payments wrapper with Mitchel for #219
                /*  const result = await apiFetch(
                    `/api/households/${encodeURIComponent(householdId)}/suggested-payments`,
                ); */
                // test for when no payments available:
                   //const result = { payments: [] };

                   // Temporary sample using someone the signed-in user already owes.
                    const owed = await HouseholdAPI.amountsOwed(householdId);
                    if (ignore) return;

                    const debt = owed.iOwe.find((row) => row.amountCents > 0);
                    if (!debt) {
                    throw new Error("For this test, sign in as a member who owes someone.");
                    }

                    const mine = [
                    {
                        payerId: userId,
                        payerUsername: current.user.username || "You",
                        receiverId: debt.userId,
                        receiverUsername: debt.username,
                        amountCents: debt.amountCents,
                    },
                    ];
                    const others = [];

/*                 // separate payments into those owed by the current user and those owed by others, so we can display the current user's payments first
                const mine = result.payments.filter((row) => row.payerId === userId);
                const others = result.payments.filter((row) => row.payerId !== userId);

                // Settle Up currently prefills only recipients it finds in iOwe - *flag this to Alex/Sean*
                const owed = mine.length > 0
                    ? await HouseholdAPI.amountsOwed(householdId).catch(() => null)
                    : null;
                if (ignore) return; */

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
            <section className="container" aria-labelledby="suggested-setup-heading">
                <h1 id="suggested-setup-heading">Set up your household</h1>
                <p>Create a household or join an existing one using an invite code.</p>
                <Link className="frontend-button" to="/household">
                    Create or Join a Household
                </Link>
            </section>
        );
    }

    // render the suggested payments table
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

                <div className="container container-2" data-aos="zoom-in-up">
                    <section className="suggested-payments-panel" aria-labelledby="household-payment-suggestions">
                        {rows.length === 0 ? (
                            <p className="household-note">No suggested payments.</p>
                        ) : (
                            <table className="suggested-payments-table">
                                {/* table that displays suggested payments: */}
                                <thead>
                                    <tr>
                                        <th scope="col">Payer</th>
                                        <th scope="col">Receiver</th>
                                        <th scope="col">Amount</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {/* iterate through the suggested payments and display them in the table */}
                                    {rows.map((row) => {
                                        const receiver = row.receiverUsername || row.receiverId;
                                        const amount = formatCents(row.amountCents);
                                        const canPrefill = row.payerId === myUserId &&
                                            eligibleRecipients.includes(row.receiverId);
                                        const settlePath = `/settle?memberId=${encodeURIComponent(row.receiverId)}&amountCents=${row.amountCents}`;

                                        return (
                                            <tr key={`${row.payerId}:${row.receiverId}`}>
                                                <td scope="row">{row.payerUsername || row.payerId}</td>
                                                <td>{receiver}</td>
                                                <td>
                                                    {canPrefill ? (
                                                        // show settlement link if the current user is the payer and the receiver is eligible for prefill
                                                        <Link className="frontend-button" to={settlePath}>
                                                            Settle Up {amount}
                                                        </Link>
                                                    ) : amount}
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
