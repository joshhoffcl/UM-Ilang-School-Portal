// report-form.js: sending a report or suggestion, optionally anonymous and with a photo.

// Set by writeToAdmins: the next form opens addressed to all administrators, and not as a bullying report.
let reportToAdmins = false;

// Opens the form to write to the administrators about anything (Settings > Privacy).
function writeToAdmins() {
    reportToAdmins = true;
    setReportTab(currentRole === "teacher" ? "send" : "incidents");
    showPage("reports");
}

// ======================================================================
// Sending
// ======================================================================
// The form, in the order that is easiest to answer: what happened first, who receives it and the sender's name last.
function renderReportForm() {
    const suggestion = reportTab() === "suggestions";
    const staff = currentRole === "teacher";
    const maySend = staff || hasPermission(currentProfile, "reports.submit");
    const kind = function (value, label, checked) {
        return `<label class="check"><input type="radio" name="rp-kind" value="${value}"${checked ? " checked" : ""}> ${label}</label>`;
    };

    document.getElementById("main-content").innerHTML = `
        <div class="case-top">${reportTopHtml()}</div>
        ${maySend ? `
        <form id="report-form" class="send-form">
            ${suggestion ? "" : `<p class="send-danger"><strong>Is someone in danger right now?</strong> Tell a teacher or another adult in person first.</p>`}
            <div class="send-col">
            <section class="send-story">
                <h3>${suggestion ? "Your idea" : "What happened"}</h3>
                <div>
                    ${suggestion ? `<input type="hidden" name="rp-kind" value="Suggestion">` : `
                    <div class="send-kinds" role="radiogroup" aria-label="Type of report">
                        ${kind("Bullying", "Bullying", !reportToAdmins)}${kind("Report", "Something else", reportToAdmins)}${staff ? kind("Suggestion", "A suggestion") : ""}
                    </div>`}
                    <label>${suggestion ? "What should the school improve or try?" : "Tell us in your own words"}
                        <textarea id="rp-details" rows="6" required></textarea>
                    </label>
                    <label>Short title
                        <input type="text" id="rp-subject" required>
                    </label>
                </div>
            </section>
            ${suggestion ? "" : `
            <section>
                <h3>Where and who <small>Optional</small></h3>
                <div class="send-pair">
                    <label>Where it happened
                        <input type="text" id="rp-location">
                    </label>
                    <label>People involved
                        <input type="text" id="rp-people">
                    </label>
                </div>
            </section>`}
            </div>
            <div class="send-col">
            ${suggestion ? "" : `
            <section>
                <h3>Photo <small>Optional</small></h3>
                <div><input type="file" id="rp-photo" accept="image/jpeg,image/png,image/webp" aria-label="Photo"></div>
            </section>`}
            <section>
                <h3>Who receives it</h3>
                <div>
                    <select id="rp-to" required aria-label="Who receives it" aria-describedby="rp-to-help"><option value="">Loading staff...</option></select>
                    <p class="hint" id="rp-to-help">One person: only they can read it, not even other administrators. All administrators: every administrator and no one else. Any staff who review reports: the teachers, moderators and administrators who handle reports.</p>
                </div>
            </section>
            <section>
                <h3>Your name</h3>
                <div role="radiogroup" aria-label="Your name">
                    <label class="check"><input type="radio" name="rp-name" value="show" checked> <span>Show my name to the staff who read this</span></label>
                    <label class="check"><input type="radio" name="rp-name" value="hide" id="rp-anon"> <span>Hide my name<small>Staff will see "Anonymous". They can still reply, and you can share your name later.</small></span></label>
                </div>
            </section>
            </div>
            <div class="send-foot">
                <button type="submit">${suggestion ? "Send suggestion" : "Send report"}</button>
                <p id="report-status" class="status" role="status"></p>
            </div>
        </form>` : `<p class="empty">Your account cannot send reports here. Please talk to a teacher in person, or ask the administrator.</p>`}
    `;

    if (maySend) {
        document.getElementById("report-form").addEventListener("submit", sendReport);
        fillReportRecipients();
    }
}

// Fills "Who receives it": the student's class adviser first, then administrators and other staff by name, then groups.
async function fillReportRecipients() {
    const chosen = reportToAdmins ? "admins" : "";
    reportToAdmins = false;
    const { data, error } = await supabaseClient.rpc("report_recipients");
    const pick = document.getElementById("rp-to");
    if (!pick) {
        return;
    }
    const option = function (t) {
        return `<option value="${safeAttr(t.id)}">${safe(t.full_name + (t.title ? " · " + t.title : ""))}</option>`;
    };
    const group = function (label, list) {
        return list.length ? `<optgroup label="${label}">${list.map(option).join("")}</optgroup>` : "";
    };
    const people = data || [];
    pick.innerHTML = `<option value="">${error ? "Could not load the staff list" : "Choose who receives it"}</option>` +
        group("Your class adviser", people.filter(function (t) { return t.is_adviser; })) +
        group("One administrator", people.filter(function (t) { return !t.is_adviser && t.is_admin; })) +
        group("One teacher", people.filter(function (t) { return !t.is_adviser && !t.is_admin; })) +
        `<optgroup label="Everyone who handles reports"><option value="admins">All administrators</option>
        <option value="any">Any staff who review reports</option></optgroup>`;
    pick.value = chosen;
}

// Sends a report, uploading the photo first when there is one, then shows it in My submissions.
async function sendReport(event) {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button[type="submit"]');
    const optional = function (id) { return document.getElementById(id) ? field(id) : ""; };
    const sendTo = field("rp-to");
    const row = {
        assigned_to: sendTo === "any" || sendTo === "admins" ? null : sendTo,
        to_admins: sendTo === "admins",
        kind: form.elements["rp-kind"].value,
        subject: field("rp-subject"),
        details: field("rp-details"),
        location: optional("rp-location"),
        people_involved: optional("rp-people"),
        is_anonymous: document.getElementById("rp-anon").checked,
        submitted_by: currentUserId,
        evidence_path: null
    };
    if (!row.subject || !row.details) {
        showStatus("report-status", "Please fill in what you want to say and a short title.", true);
        return;
    }
    const photoInput = document.getElementById("rp-photo");
    const photo = photoInput && photoInput.files[0];

    setBusy(button, true, "Sending...");
    if (photo) {
        try {
            row.evidence_path = await uploadPhoto("report-evidence", photo);
        } catch (uploadError) {
            setBusy(button, false);
            showStatus("report-status", uploadError.message, true);
            return;
        }
    }
    const { error } = await supabaseClient.from("reports").insert(row);
    setBusy(button, false);

    if (error) {
        // 22023: the chosen teacher can no longer receive reports (reports_guard says so).
        showStatus("report-status", error.code === "22023" ? error.message : "Could not send it. Please try again.", true);
        return;
    }
    if (!form.isConnected) {
        return;  // left the page while sending
    }
    reportJustSent = true;
    setReportTab("mine");
    renderReports();
    window.scrollTo(0, 0);
}
