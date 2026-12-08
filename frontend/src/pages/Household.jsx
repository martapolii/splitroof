import { useEffect, useState } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api";
import Hero from "../components/Hero.jsx";
import CreateHouseholdForm from "../components/CreateHouseholdForm";
import JoinHouseholdForm from "../components/JoinHouseholdForm";
import InviteCodeSection from "../components/InviteCodeSection";
import "./Household.css";

const loadError = (err) =>
  err?.message === "Failed to fetch"
    ? "Could not reach the API. Start the backend, then refresh."
    : err?.message || "Could not load your household.";

export default function Household() {
  // loading, member (in a household), none (not in one yet) or error
  const [status, setStatus] = useState("loading");
  const [household, setHousehold] = useState(null);
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [myUid, setMyUid] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    AOS.init();
  }, []);

  // The page asks the API which household the user is in now, so the invite code
  // still shows after logging out and back in (HA2 test 2).
  useEffect(() => {
    let cancelled = false;

    async function loadHousehold() {
      try {
        const data = await HouseholdAPI.current();
        if (cancelled) return;
        setMyUid(data?.user?.uid || "");
        if (data?.household?.id) {
          setHousehold(data.household);
          setMembers(Array.isArray(data.members) ? data.members : []);
          setStatus("member");
        } else {
          setStatus("none");
        }
      } catch (err) {
        console.error("Could not load the current household:", err);
        if (cancelled) return;
        setError(loadError(err));
        setStatus("error");
      }
    }

    loadHousehold();
    return () => {
      cancelled = true;
    };
  }, []);

  // After creating or joining, show the member view right away, then ask the API
  // again for the member list.
  async function showHousehold(joined, message) {
    if (!joined?.id) return;
    setHousehold({ id: joined.id, name: joined.name });
    setMembers([]);
    setMembersLoading(true);
    setNotice(message);
    setError("");
    setStatus("member");

    try {
      const data = await HouseholdAPI.current();
      if (data?.household?.id === joined.id) {
        setMyUid(data?.user?.uid || "");
        setHousehold(data.household);
        setMembers(Array.isArray(data.members) ? data.members : []);
      }
    } catch (err) {
      console.error("Could not load the household members:", err);
    } finally {
      setMembersLoading(false);
    }
  }

  const handleCreated = (result) => {
    showHousehold(result, `${result?.name || "Your household"} has been created. You are the household admin.`);
  };

  const handleJoined = (result) => {
    showHousehold(result, `You joined ${result?.name || "the household"}.`);
  };

  const subtext =
    status === "member"
      ? "Your household, its members and the invite code for new housemates."
      : "Create a household or join one with an invite code.";

  return (
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />

        <div className="container" data-aos="zoom-in-up">
          <Hero
            phrases={["Your household", "Invite housemates", "Share the costs"]}
            eyebrow="Household"
            fixedLine="Household"
            label="Household"
            subtext={subtext}
            sectionLabel="Household"
          />
        </div>

        <div className="container container-2" data-aos="zoom-in-up">
          {status === "loading" && (
            <section className="panel">
              <p className="panel-note">Loading your household...</p>
            </section>
          )}

          {status === "member" && household && (
            <>
              {notice && (
                <p role="status" className="household-notice">
                  {notice}
                </p>
              )}

              <section className="panel" aria-labelledby="household-name-heading">
                <p className="household-label">Your household</p>
                <h2 id="household-name-heading" className="household-name">
                  {household.name || "Your household"}
                </h2>

                <h3 className="household-members-heading">Members</h3>
                {membersLoading && <p className="panel-note">Loading members...</p>}
                {!membersLoading && members.length === 0 && (
                  <p className="panel-note">No members to show.</p>
                )}
                {!membersLoading && members.length > 0 && (
                  <ul className="household-members">
                    {members.map((member) => (
                      <li key={member.uid}>
                        <span>{member.username || member.uid}</span>
                        {member.uid === myUid && <span className="household-tag">You</span>}
                        {member.uid === household.adminId && <span className="household-tag">Admin</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <InviteCodeSection householdId={household.id} />
            </>
          )}

          {(status === "none" || status === "error") && (
            <>
              {status === "error" && (
                <section className="panel">
                  <p className="info-box error" role="alert">
                    {error}
                  </p>
                </section>
              )}
              <CreateHouseholdForm onCreated={handleCreated} />
              <JoinHouseholdForm onJoined={handleJoined} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
