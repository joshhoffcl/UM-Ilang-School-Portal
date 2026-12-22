// guidelines.js: the Disclaimer and Rules and Regulations page shown before sign-in.
//
// TO UPDATE THE WORDING: edit GUIDELINES below. Only this object holds the text; the page layout reads it.
//   - disclaimer and rules are separate lists; each item is { heading, text } (text may hold several paragraphs,
//     separated by a blank line).
//   - When the wording changes, raise version (for example "2027-06-01"): everyone is asked to read and accept
//     the new version once. Set draft to false when the researchers' final text is in.
// The text is shown as plain text (never as HTML), so it is safe to paste in.

const GUIDELINES = {
    version: "draft-2026-12-18",
    draft: true,
    updated: "December 18, 2026",
    intro: "Please read the disclaimer and the rules for using EduCentral before you sign in.",
    disclaimer: [
        {
            heading: "About this portal",
            text: "[Placeholder: the researchers' statement of what EduCentral is, who provides it, and its purpose.]"
        },
        {
            heading: "Accuracy of information",
            text: "[Placeholder: the researchers' wording on schedules, announcements and records shown in the portal, and whom to contact about errors.]"
        },
        {
            heading: "Privacy and data",
            text: "[Placeholder: the researchers' wording on what personal data is collected, how it is used and stored, and who can see it.]"
        }
    ],
    rules: [
        {
            heading: "Account use",
            text: "[Placeholder: the researchers' rules on keeping login details private and using only your own account.]"
        },
        {
            heading: "Respectful conduct",
            text: "[Placeholder: the researchers' rules on posts, reports, Lost and Found entries and messages.]"
        },
        {
            heading: "Consequences",
            text: "[Placeholder: the researchers' wording on what happens when the rules are broken.]"
        }
    ]
};

// localStorage key holding the version this browser accepted.
const GUIDELINES_KEY = "guidelines-accepted";

// True when this browser already accepted the current version (so it is not asked again on every visit).
function guidelinesAccepted() {
    try {
        return localStorage.getItem(GUIDELINES_KEY) === GUIDELINES.version;
    } catch (error) {
        return false;
    }
}

// One section's items as headings and paragraphs (text, never HTML).
function guidelineItems(items) {
    return items.map(function (item) {
        const paragraphs = String(item.text).split(/\n\s*\n/).map(function (p) {
            return `<p>${safe(p.trim())}</p>`;
        }).join("");
        return `<h3>${safe(item.heading)}</h3>${paragraphs}`;
    }).join("");
}

// Shows the guidelines on the welcome screen, in place of the sign-in steps (style.css hides those).
// reread: opened from the sign-in screen, so the box starts ticked when already accepted.
function showGuidelines(reread) {
    const page = document.getElementById("guidelines");
    document.getElementById("welcome").hidden = false;

    page.innerHTML = `
        <article class="gl-doc" aria-labelledby="gl-title">
            <header class="gl-head">
                <div>
                    <h1 id="gl-title" tabindex="-1">Disclaimer and Rules and Regulations</h1>
                    <p class="hint">Last updated ${safe(GUIDELINES.updated)}${GUIDELINES.draft ? ` · <span class="badge pending">Draft wording</span>` : ""}</p>
                </div>
            </header>
            <p class="gl-intro">${safe(GUIDELINES.intro)}</p>

            <section class="gl-section" aria-labelledby="gl-disclaimer">
                <h2 id="gl-disclaimer">Disclaimer</h2>
                ${guidelineItems(GUIDELINES.disclaimer)}
            </section>

            <section class="gl-section" aria-labelledby="gl-rules">
                <h2 id="gl-rules">Rules and Regulations</h2>
                ${guidelineItems(GUIDELINES.rules)}
            </section>

            <form id="gl-form" class="gl-accept">
                <label class="gl-check">
                    <input type="checkbox" id="gl-agree" ${reread && guidelinesAccepted() ? "checked" : ""}>
                    <span>I have read and understood the Disclaimer and the Rules and Regulations, and I agree to follow them.</span>
                </label>
                <button type="submit" class="btn-primary" id="gl-continue">Continue to login</button>
                <p class="field-error" id="gl-error" role="alert"></p>
            </form>
        </article>
    `;
    page.hidden = false;
    window.scrollTo(0, 0);
    document.title = "Disclaimer and Rules · EduCentral";

    const agree = document.getElementById("gl-agree");
    const button = document.getElementById("gl-continue");
    const syncButton = function () {
        button.setAttribute("aria-disabled", String(!agree.checked));
        if (agree.checked) {
            document.getElementById("gl-error").textContent = "";
        }
    };
    agree.addEventListener("change", syncButton);
    syncButton();

    document.getElementById("gl-form").addEventListener("submit", function (event) {
        event.preventDefault();
        if (!agree.checked) {
            document.getElementById("gl-error").textContent = "Tick the box to confirm you have read the guidelines.";
            agree.focus();
            return;
        }
        try {
            localStorage.setItem(GUIDELINES_KEY, GUIDELINES.version);
        } catch (error) {
            // Storage blocked: let them in for this visit; they will be asked again next time.
        }
        page.hidden = true;
        page.innerHTML = "";
        document.title = "EduCentral";
        const first = document.querySelector("#role-screen:not([hidden]) .role-row, #email");
        if (first) {
            first.focus();
        }
    });

    document.getElementById("gl-title").focus({ preventScroll: true });
}
