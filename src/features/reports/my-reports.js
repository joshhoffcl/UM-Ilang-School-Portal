// my-reports.js: the sender's own reports, and sharing their name later (this cannot be undone).

// ======================================================================
// My submissions
// ======================================================================
// What each status means to the person who sent it.
function senderStatus(row) {
    return {
        "New": "Received. Staff have not started on it yet.",
        "In review": "Being looked into.",
        "Escalated": "With guidance and administrative staff.",
        "Resolved": row.kind === "Suggestion" ? "Done." : "Resolved.",
        "Dismissed": "Closed without further action."
    }[row.status] || row.status;
}

// Who each of the sender's submissions went to, by account id.
let myReportNames = {};

// The sender's own reports and suggestions: the list on the left, the open one on the right.
async function renderMyReports() {
    document.getElementById("main-content").innerHTML = `
        <div class="case-top">${reportTopHtml()}</div>
        ${reportJustSent ? `<p class="sent-note" role="status"><strong>Sent. Thank you for speaking up.</strong> You will find any reply here.</p>` : ""}
        <div class="cases" id="mine">
            <section class="case-list" aria-label="My submissions">
                <div id="my-reports" class="case-rows" aria-busy="true">${classSkeleton("rows", 4)}</div>
            </section>
            <section class="case-open" id="mine-open" aria-label="Open submission"></section>
        </div>
    `;
    reportJustSent = false;
    const box = document.getElementById("my-reports");

    const { data, error } = await supabaseClient
        .from("reports")
        .select("*")
        .eq("submitted_by", currentUserId)
        .order("created_at", { ascending: false });

    if (!box.isConnected) {
        return;
    }
    if (error) {
        box.setAttribute("aria-busy", "false");
        box.innerHTML = classState("error", "flag", "Could not load your submissions", "Check your connection and try again.",
            `<button type="button" class="ghost" data-report-tab="mine">Try again</button>`);
        return;
    }
    myReports = data;
    reportUrls = await signedPhotoUrls("report-evidence", data.map(function (row) { return row.evidence_path; }));
    myReportNames = await personLabels(data.map(function (row) { return row.assigned_to; }));
    if (!box.isConnected) {
        return;
    }
    if (!findMine()) {
        reportView.id = data.length && matchMedia(WORKSPACE_WIDE).matches ? String(data[0].id) : null;
    }
    drawMyReports();
}

function findMine() {
    return myReports.find(function (row) { return String(row.id) === reportView.id; });
}

// Draws the list, and the open submission in full: what was sent, where it stands and the staff's reply.
function drawMyReports() {
    const list = document.getElementById("my-reports");
    list.setAttribute("aria-busy", "false");
    list.innerHTML = myReports.length ? `<ul>${myReports.map(function (row) {
        const id = String(row.id);
        return `<li><button type="button" class="case-row" data-my-report="${id}" aria-current="${id === reportView.id}">
            <span class="case-row-title">${safe(row.subject)}</span>
            <time datetime="${row.created_at}">${reportDate(row.created_at)}</time>
            <span class="case-row-meta">${kindLabel(row.kind)} · ${senderStatus(row).split(".")[0]}</span>
            ${row.response ? `<span class="case-row-reply">Staff replied</span>` : ""}
        </button></li>`;
    }).join("")}</ul>` : classState("empty", "flag", "You have not sent anything yet", "Reports and suggestions you send are listed here.",
        currentRole === "teacher" || hasPermission(currentProfile, "reports.submit")
            ? `<button type="button" class="ghost" data-report-tab="${currentRole === "teacher" ? "send" : "incidents"}">Send a report</button>` : "");

    const row = findMine();
    const pane = document.getElementById("mine-open");
    document.getElementById("mine").classList.toggle("showing", Boolean(row));
    if (!row) {
        pane.innerHTML = `<p class="case-note">${myReports.length ? "Choose one to read it." : "What you send appears here, with any reply from staff."}</p>`;
        return;
    }
    const name = row.is_anonymous ? "Your name is hidden from staff."
        : row.name_shared_at ? "You shared your name on " + reportDate(row.name_shared_at) + "."
        : "Staff can see your name.";
    pane.innerHTML = `
        <div class="case-scroll">
            <button type="button" class="study-link study-back case-back" data-mine-back><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg>All submissions</button>
            <article class="case-doc">
                <header>
                    <p class="case-meta">${kindLabel(row.kind)} · ${senderStatus(row)}</p>
                    <h3 id="case-title" tabindex="-1">${safe(row.subject)}</h3>
                </header>
                ${reportFactsHtml([
                    ["Sent", reportDate(row.created_at, true)],
                    ["Sent to", row.assigned_to ? myReportNames[row.assigned_to] || "A teacher who has left" : row.to_admins ? "All administrators" : "Any staff who review reports"],
                    ["Where", row.location],
                    ["People involved", row.people_involved]
                ])}
                <div class="case-body">
                    <p class="case-statement">${safe(row.details)}</p>
                    ${row.evidence_path ? photoThumb(reportUrls[row.evidence_path], true) || `<p class="hint">The photo could not be loaded.</p>` : ""}
                    <div class="case-reply">
                        <h4>Reply from staff</h4>
                        <p>${row.response ? safe(row.response) : "No reply yet."}</p>
                    </div>
                </div>
            </article>
        </div>
        <div class="case-act">
            <div class="case-steps">
                <span>${name}</span>
                ${row.is_anonymous ? `<button type="button" class="study-second" data-share-name="${row.id}">Share my name</button>` : ""}
                <button type="button" class="study-link mine-remove" data-remove-report="${row.id}">Remove</button>
            </div>
        </div>`;
}

document.addEventListener("click", async function (event) {
    const mine = currentPage === "reports" && document.getElementById("mine");
    const open = mine && event.target.closest("[data-my-report]");
    if (open) {
        reportView.id = open.dataset.myReport;
        drawMyReports();
        if (!matchMedia(WORKSPACE_WIDE).matches) {
            window.scrollTo(0, 0);
        }
        document.getElementById("case-title").focus({ preventScroll: true });
        return;
    }
    if (mine && event.target.closest("[data-mine-back]")) {
        const id = reportView.id;
        reportView.id = null;
        drawMyReports();
        document.querySelector(`[data-my-report="${id}"]`).focus();
        return;
    }

    // Share the sender's name on an anonymous report, after confirming.
    const share = event.target.closest("[data-share-name]");
    if (!share || !await askConfirm("The staff who can read this report will see your name on it. This cannot be undone. Continue?")) {
        return;
    }
    const { error } = await supabaseClient.rpc("share_report_name", { p_id: share.dataset.shareName });
    if (error) {
        toast("Could not share your name. Please try again.");
        return;
    }
    renderMyReports();
});
