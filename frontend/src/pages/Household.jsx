import { useEffect, useState } from "react";
import AOS from "aos";
import "aos/dist/aos.css";
import { HouseholdAPI } from "../api";
import CreateHouseholdForm from "../components/CreateHouseholdForm";
import JoinHouseholdForm from "../components/JoinHouseholdForm";
import InviteCodeSection from "../components/InviteCodeSection";
import AddCategoryForm from "../components/AddCategoryForm";

export default function Household() {
  const [household, setHousehold] = useState(null);

  const handleCreated = (result) => {
    if (result?.id) {
      setHousehold({ id: result.id, canAddCategory: true });
    }
  };

  useEffect(() => {
    AOS.init();
  }, []);

  // The invite code is for the household the user is in now. Ask the API for it,
  // so the code still shows after logging out and back in (HA2 test 2).
  useEffect(() => {
    let cancelled = false;

    async function loadHousehold() {
      try {
        const data = await HouseholdAPI.current();
        // Keep a household that was just created on this page while this was loading
        if (!cancelled && data?.household?.id) {
          const { id, adminId } = data.household;
          const uid = data.user?.uid;

          // Keep the admin check tied to the displayed household and keep any just-created household ( #245 )
          setHousehold((existing) => existing ?? {
            id,
            canAddCategory: Boolean(uid && uid === adminId),
          });
        }
      } catch (err) {
        console.error("Could not load the current household:", err);
      }
    }

    loadHousehold();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="App">
      <div className="App-body">
        <div className="dotted-bg" aria-hidden="true" />
        <div className='container container-2' data-aos="zoom-in-up">
          <h1>Household</h1>
          <CreateHouseholdForm onCreated={handleCreated} />
          <JoinHouseholdForm />
          {household && <InviteCodeSection householdId={household.id} />}
          {household?.canAddCategory && (
            <AddCategoryForm key={household.id} householdId={household.id} />  
          )}       
        </div>
      </div>
    </div>
  );
}
