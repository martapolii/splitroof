import { useEffect, useState } from "react";
import AOS from 'aos';
import 'aos/dist/aos.css';

// main business logic for the page
export default function SuggestedPayments() {

    // AOS Animations
    useEffect(() => {
        AOS.init();
    }, []);


    return (
        <div className="App">
            <div className="App-body">
                <div className="dotted-bg" aria-hidden="true" />
                <div className='container' data-aos="zoom-in-up">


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