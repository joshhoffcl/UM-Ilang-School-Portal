// guidelines.js: the Disclaimer, Rules and Regulations, and User Agreement, and who has accepted them.
//
// Everyone sees the agreement before the sign-in steps, and nobody enters the portal until the database holds their
// acceptance of the current version (openPortal). Accepting before sign-in is remembered for this tab and saved to
// the account right after sign-in.
//
// TO UPDATE THE WORDING: edit GUIDELINES below. Only this object holds the text; the page layout reads it.
//   - "Privacy and Data Protection" is also on the public page privacy.html: change both (a test compares them).
//   - Each item is { heading, text, points, after }: text may hold several paragraphs, separated by a blank line;
//     points (optional) is a list shown as bullets under the text; after (optional) is more text under the bullets.
//   - To ask everyone to accept again, change version here AND in the database, with a new migration that repeats
//     current_agreement_version() (see supabase/migrations/20261224000000_agreement_acceptances.sql).
//   - Set draft to false when the wording is final.
// The text is shown as plain text (never as HTML), so it is safe to paste in.

const GUIDELINES = {
    version: "2026-12-22",
    draft: false,
    updated: "December 22, 2026",
    intro: "Welcome to EduCentral. Please read the Disclaimer, the Rules and Regulations, and the User Agreement before you sign in. You need to agree to them to use the portal.",
    disclaimer: [
        {
            heading: "About This Portal",
            text: "EduCentral is a web portal for the students, teachers and administrators of UM Ilang High School. It brings together class schedules, announcements, assignments, attendance, the event calendar, the campus map, study tools, tutoring, lost and found, and reports and suggestions.\n\nThe portal supports school communication. It does not replace official school documents, notices or instructions from teachers and school staff."
        },
        {
            heading: "Accuracy of Information",
            text: "Teachers, administrators and other authorized users post and update the information in EduCentral. We aim to keep it correct and current, but mistakes and delays can happen.\n\nConfirm important details, such as exam dates, deadlines and room changes, with your teacher or the school. If you find an error, tell your teacher or the administrator."
        },
        {
            heading: "Privacy and Data Protection",
            text: "EduCentral stores the information it needs to work. Depending on your account, this includes:",
            points: [
                "Your name, username, school email or student ID, section and profile picture.",
                "Your class work, such as assignments, scores and attendance.",
                "What you post or send, such as announcements, lost and found items, tutoring listings and reports.",
                "A record of actions such as posting, reviewing and scheduling, kept in the activity logs.",
                "Your acceptance of this agreement, with its version, date and time."
            ],
            after: "Other signed-in users can see some of this information, such as your name and what you post. Teachers and administrators can see what they need for their work. For questions about your information, contact the administrator."
        },
        {
            heading: "Website Availability",
            text: "EduCentral may be slow or unavailable at times because of maintenance, updates, internet problems or services outside the school's control. Features may also change.\n\nKeep your own copy of important work. If the portal is unavailable, follow the instructions given by your teacher or the school."
        }
    ],
    rules: [
        {
            heading: "Account Use",
            points: [
                "Use only the account given to you.",
                "Keep your password private, and do not let anyone else use your account.",
                "Change a temporary password when the portal asks you to.",
                "Log out when you use a shared or public device.",
                "Tell your teacher or the administrator right away if you think someone else has used your account."
            ]
        },
        {
            heading: "Respectful Conduct",
            points: [
                "Be polite and respectful in everything you post or send.",
                "Do not bully, harass, threaten, insult or discriminate against anyone.",
                "Do not post offensive, violent, sexual or misleading content.",
                "Do not pretend to be another person."
            ]
        },
        {
            heading: "Proper Use of Website Features",
            points: [
                "Use EduCentral for legitimate school-related purposes.",
                "Post accurate information, and only in the right place and class.",
                "Send reports and suggestions honestly. Do not send false reports.",
                "Use Lost and Found and Tutoring only for real items and real sessions.",
                "Do not post spam, advertisements or repeated messages."
            ]
        },
        {
            heading: "Privacy and Security",
            points: [
                "Do not share another person's personal information, pictures or school records without permission.",
                "Do not try to open accounts, pages or data that you are not allowed to use.",
                "Do not try to damage, overload or get around the security of the portal.",
                "Report security problems to the administrator, and do not use them or share them with others."
            ]
        },
        {
            heading: "Intellectual Property",
            points: [
                "The school's name, seal, pictures and learning materials belong to the school or their owners.",
                "Do not copy, share or publish materials from the portal outside school work without permission.",
                "Post only work that is yours or that you have permission to use, and credit your sources."
            ]
        },
        {
            heading: "Consequences of Violations",
            text: "Breaking these rules may lead to one or more of the following, depending on how serious it is:",
            points: [
                "Removal of the content you posted.",
                "Limits on what your account can do, or removal of your account.",
                "Referral to your teacher, adviser, parent or guardian, or the school administration.",
                "Other action allowed by school rules and the law."
            ]
        }
    ],
    agreement: [
        "I have read and understood the Disclaimer and Rules and Regulations of EduCentral.",
        "I agree to use the website responsibly and for legitimate school-related purposes.",
        "I agree to respect the privacy, security, and rights of other users.",
        "I understand that violations may result in appropriate consequences."
    ],
    contact: "For questions, contact the UM Ilang High School EduCentral administrator."
};

// The version accepted on this browser (localStorage: go straight to sign-in next time), and in this tab since the
// last sign-in (sessionStorage: may be saved to the account that signs in). They are separate because a browser can be
// shared: one student's acceptance must never be recorded for the next student.
const GUIDELINES_KEY = "guidelines-accepted";

// True when this browser already accepted the current version (so it is not asked before every sign-in).
function guidelinesAccepted() {
    try {
        return localStorage.getItem(GUIDELINES_KEY) === GUIDELINES.version;
    } catch (error) {
        return false;
    }
}

// True when the agreement was accepted in this tab and is not saved to an account yet.
let acceptedThisVisit = false; // also covers blocked storage
function hasPendingAcceptance() {
    try {
        return acceptedThisVisit || sessionStorage.getItem(GUIDELINES_KEY) === GUIDELINES.version;
    } catch (error) {
        return acceptedThisVisit;
    }
}

// Remembers an acceptance made before sign-in.
function rememberAcceptance() {
    acceptedThisVisit = true;
    try {
        localStorage.setItem(GUIDELINES_KEY, GUIDELINES.version);
        sessionStorage.setItem(GUIDELINES_KEY, GUIDELINES.version);
    } catch (error) {
        // Storage blocked: it still counts until the page is closed.
    }
}

// Forgets it, once saved to an account or on sign-out.
function clearPendingAcceptance() {
    acceptedThisVisit = false;
    try {
        sessionStorage.removeItem(GUIDELINES_KEY);
    } catch (error) {
        // Storage blocked: nothing was kept.
    }
}

// ======================================================================
// Acceptance saved to the account
// ======================================================================
// Saves the signed-in user's acceptance; the database sets the account and the time. Returns the error, or null.
async function saveAcceptance() {
    const { error } = await supabaseClient.rpc("accept_agreement", { p_version: GUIDELINES.version });
    if (!error) {
        clearPendingAcceptance();
    }
    return error;
}

// Whether the database holds this account's acceptance of the current version: { accepted } or { error }.
async function loadAcceptance(userId) {
    const { data, error } = await supabaseClient.from("agreement_acceptances").select("version")
        .eq("user_id", userId).eq("version", GUIDELINES.version).maybeSingle();
    return error ? { error: error } : { accepted: Boolean(data) };
}

// The only way into the portal, after sign-in and after a refresh: opens it when the account has accepted the current
// version, and shows the agreement first when it has not. Returns false when that could not be checked.
// check: a loadAcceptance() already under way (optional).
async function openPortal(userId, profile, page, check) {
    const result = await (check || loadAcceptance(userId));
    if (result.error) {
        return false;
    }
    if (result.accepted) {
        clearPendingAcceptance();
    } else if (!hasPendingAcceptance()) {
        showGuidelines(function () { enterPortal(userId, profile, page); });
        return true;
    } else if (await saveAcceptance()) {
        return false;
    }
    enterPortal(userId, profile, page);
    return true;
}

// ======================================================================
// The page
// ======================================================================
// One section's items as numbered headings, paragraphs and bullets (text, never HTML).
function guidelineItems(items) {
    const paragraphs = function (text) {
        return String(text || "").split(/\n\s*\n/).filter(Boolean).map(function (p) { return `<p>${safe(p.trim())}</p>`; }).join("");
    };
    return items.map(function (item, index) {
        return `
            <h3>${index + 1}. ${safe(item.heading)}</h3>
            ${paragraphs(item.text)}
            ${item.points ? `<ul>${item.points.map(function (point) { return `<li>${safe(point)}</li>`; }).join("")}</ul>` : ""}
            ${paragraphs(item.after)}`;
    }).join("");
}

// Shows the agreement on the welcome screen, in place of the sign-in steps (style.css hides those).
// onAccepted: given when somebody is signed in but has not accepted yet; runs once the database has saved it.
function showGuidelines(onAccepted) {
    const page = document.getElementById("guidelines");
    const reading = !onAccepted && guidelinesAccepted(); // reopened from the sign-in screen
    delete document.documentElement.dataset.boot;
    document.getElementById("welcome").hidden = false;

    page.innerHTML = `
        <article class="gl-doc" aria-labelledby="gl-title">
            <header class="gl-head">
                <img src="assets/images/logo-web.png" alt="UM Ilang High School seal" width="56" height="56">
                <div>
                    <h1 id="gl-title" tabindex="-1">EduCentral | UM Ilang High School</h1>
                    <p>Disclaimer, Rules and Regulations, and User Agreement</p>
                    <p class="hint">Last updated: ${safe(GUIDELINES.updated)}${GUIDELINES.draft ? ` · <span class="badge pending">Draft wording</span>` : ""}</p>
                </div>
            </header>
            <p class="gl-intro">${safe(GUIDELINES.intro)}</p>

            <section class="gl-section" aria-labelledby="gl-disclaimer">
                <h2 id="gl-disclaimer">${classIcon("info")}Disclaimer</h2>
                ${guidelineItems(GUIDELINES.disclaimer)}
            </section>

            <section class="gl-section" aria-labelledby="gl-rules">
                <h2 id="gl-rules">${classIcon("shield")}Rules and Regulations</h2>
                ${guidelineItems(GUIDELINES.rules)}
            </section>

            <section class="gl-section" aria-labelledby="gl-agreement">
                <h2 id="gl-agreement">${classIcon("check")}User Agreement</h2>
                <ul class="gl-statements">
                    ${GUIDELINES.agreement.map(function (line) { return `<li>${classIcon("tick")}<span>${safe(line)}</span></li>`; }).join("")}
                </ul>
            </section>

            ${reading ? `
            <div class="gl-accept"><button type="button" class="btn-primary" id="gl-back">Back to sign-in</button></div>` : `
            <form id="gl-form" class="gl-accept">
                <label class="gl-check">
                    <input type="checkbox" id="gl-agree" autocomplete="off">
                    <span>I have read and agree to the Disclaimer, Rules and Regulations, and User Agreement.</span>
                </label>
                <div class="gl-buttons">
                    <button type="submit" class="btn-primary" id="gl-continue" disabled>${onAccepted ? "Continue" : "Continue to Login"}</button>
                    ${onAccepted ? `<button type="button" class="btn-quiet" id="gl-logout">Log out</button>` : ""}
                </div>
                <p class="field-error" id="gl-error" role="alert"></p>
            </form>`}

            <footer class="gl-foot">
                <strong>EduCentral · UM Ilang High School</strong>
                <span>${safe(GUIDELINES.contact)}</span>
            </footer>
        </article>
    `;
    page.hidden = false;
    window.scrollTo(0, 0);
    document.title = "EduCentral | UM Ilang High School";
    document.getElementById("gl-title").focus({ preventScroll: true });

    if (reading) {
        document.getElementById("gl-back").addEventListener("click", hideGuidelines);
        return;
    }

    const agree = document.getElementById("gl-agree");
    const button = document.getElementById("gl-continue");
    const problem = document.getElementById("gl-error");
    agree.addEventListener("change", function () {
        button.disabled = !agree.checked;
        problem.textContent = "";
    });

    document.getElementById("gl-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!agree.checked) {
            return;
        }
        if (!onAccepted) {
            rememberAcceptance();
            hideGuidelines();
            return;
        }
        button.disabled = agree.disabled = true;
        const error = await saveAcceptance();
        if (!page.contains(button)) {
            return; // logged out meanwhile
        }
        if (error) {
            button.disabled = agree.disabled = false;
            problem.textContent = error.code === "22023"
                ? "The agreement was updated. Refresh the page to read the new version."
                : "Could not save your agreement. Check your connection and try again.";
            return;
        }
        rememberAcceptance();
        clearPendingAcceptance(); // already on the account; only this browser needs to remember it
        hideGuidelines();
        onAccepted();
    });

    if (onAccepted) {
        document.getElementById("gl-logout").addEventListener("click", function () {
            document.getElementById("logout-button").click();
        });
    }
}

// Closes the agreement; the sign-in steps show again.
function hideGuidelines() {
    const page = document.getElementById("guidelines");
    page.hidden = true;
    page.innerHTML = "";
    document.title = "EduCentral";
    const first = document.querySelector("#role-screen:not([hidden]) .role-row, #email");
    if (first) {
        first.focus();
    }
}
