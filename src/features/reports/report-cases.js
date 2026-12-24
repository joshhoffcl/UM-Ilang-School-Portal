// report-cases.js: staff: the list of reports beside the open one, with a reply and the next step.

// ======================================================================
// Staff: cases
// ======================================================================
// Who a report was sent to.
function sentToLabel(row) {
    return row.to_admins ? "All administrators" : !row.assigned_to ? "Any staff who review reports" : row.assigned_to === currentUserId ? "You" : row.assigned_name || "A teacher who has left";
}

function reporterLabel(row) {
    return row.is_anonymous ? "Anonymous" : (row.reporter_name || "Unknown");
}

function isClosed(row) {
    return row.status === "Resolved" || row.status === "Dismissed";
}

// A status in words. Suggestions are "done" rather than "resolved".
function caseStatus(row) {
    return row.status === "Resolved" && row.kind === "Suggestion" ? "Done" : row.status;
}

function findCase(id) {
    return reportCache.find(function (row) { return String(row.id) === id; });
}

// True when a reply was typed for this report and not sent.
function hasDraft(row) {
    const id = String(row.id);
    return reportDrafts.has(id) && reportDrafts.get(id).trim() !== (row.response || "").trim();
}

// Loads every submission this account can read (report_list) and signs its photo links. Returns the error, if any.
async function loadReportCache() {
    const { data, error } = await supabaseClient.rpc("report_list");
    if (error) {
        return error;
    }
    reportCache = data;
    reportUrls = await signedPhotoUrls("report-evidence", data.map(function (row) { return row.evidence_path; }));
    return null;
}

// The reports on the open tab.
function casesInTab(tab) {
    return reportCache.filter(function (row) { return (row.kind === "Suggestion") === (tab === "suggestions"); });
}

// Staff page: the list with its search on the left, the open report on the right.
async function renderCases() {
    const incidents = reportTab() === "incidents";

    document.getElementById("main-content").innerHTML = `
        <div class="case-top" id="case-top">${reportTopHtml()}</div>
        <div class="cases" id="cases">
            <section class="case-list" aria-label="${incidents ? "Incident reports" : "Suggestions"}">
                <div class="case-tools">
                    <label class="search-field">
                        <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
                        <input type="search" id="rp-q" placeholder="Search open and closed" aria-label="Search open and closed reports">
                    </label>
                    <div class="case-filter">
                        <div id="case-switch" role="group" aria-label="Show"></div>
                        ${incidents ? `
                        <select id="rp-kind-filter" aria-label="Type">
                            <option value="">All types</option>
                            <option value="Bullying">Bullying</option>
                            <option value="Report">Other incidents</option>
                        </select>` : ""}
                    </div>
                </div>
                <div id="case-rows" class="case-rows" aria-busy="true">${classSkeleton("rows", 4)}</div>
            </section>
            <section class="case-open" id="case-open" aria-label="Open report"></section>
        </div>
    `;

    const search = document.getElementById("rp-q");
    search.value = reportView.q;
    search.addEventListener("input", function () { reportView.q = search.value; drawCaseList(); });
    const kind = document.getElementById("rp-kind-filter");
    if (kind) {
        kind.value = reportView.kind;
        kind.addEventListener("change", function () { reportView.kind = kind.value; drawCaseList(); });
    }

    const rows = document.getElementById("case-rows");
    const loadError = await loadReportCache();
    if (!rows.isConnected) {
        return;  // left the page while loading
    }
    rows.setAttribute("aria-busy", "false");
    if (loadError) {
        rows.innerHTML = classState("error", "flag", "Could not load reports", "Check your connection and try again.",
            `<button type="button" class="ghost" data-report-tab="${reportTab()}">Try again</button>`);
        return;
    }
    openFirstCase();
}

// The groups of reports the list shows now. A search looks through open and closed ones together.
function shownCases() {
    const q = reportView.q.trim().toLowerCase();
    const rows = casesInTab(reportTab()).filter(function (row) {
        const text = [row.subject, row.details, row.location, row.people_involved, kindLabel(row.kind),
            row.is_anonymous ? "" : row.reporter_name].join(" ").toLowerCase();
        return (!reportView.kind || row.kind === reportView.kind) && (q ? text.includes(q) : isClosed(row) === reportView.closed);
    });
    return groupReports(rows, reportModerator());
}

// Draws the list, with the first report open beside it when there is room for both.
function openFirstCase() {
    const first = shownCases()[0];
    if (!findCase(reportView.id)) {
        reportView.id = first && matchMedia(WORKSPACE_WIDE).matches ? String(first.rows[0].id) : null;
    }
    drawCaseList();
    drawCase();
}

// Draws the Open and Closed switch and the list. Never touches the open report, so a reply being typed is safe.
function drawCaseList() {
    const box = document.getElementById("case-rows");
    if (!box) {
        return;
    }
    const top = document.getElementById("case-top");
    const topHtml = reportTopHtml();
    if (top.dataset.html !== topHtml) {
        top.innerHTML = top.dataset.html = topHtml;
    }

    const inTab = casesInTab(reportTab());
    const searching = Boolean(reportView.q.trim());
    document.getElementById("case-switch").innerHTML = [[false, "Open"], [true, "Closed"]].map(function (s) {
        const count = inTab.filter(function (row) { return isClosed(row) === s[0]; }).length;
        return `<button type="button" data-case-closed="${s[0]}" aria-pressed="${!searching && reportView.closed === s[0]}">${s[1]} ${count}</button>`;
    }).join("");

    const groups = shownCases();
    if (!groups.length) {
        const filtered = searching || reportView.kind;
        box.innerHTML = filtered
            ? `<p class="case-note">Nothing matches. <button type="button" class="study-link" data-case-clear>Clear search and filter</button></p>`
            : reportView.closed ? classState("empty", "check", "Nothing closed yet", "Resolved and dismissed items will be kept here.")
            : classState("empty", "check", "Nothing is waiting", "New ones will appear here.");
        return;
    }

    const headings = { "Escalated": reportModerator() ? "Escalated" : "With guidance staff" };
    box.innerHTML = groups.map(function (group) {
        return `
            ${!searching && (group.status === "Open" || group.status === "Closed") ? "" : `<h3 class="case-group${group.status === "Escalated" && reportModerator() ? " is-urgent" : ""}">${headings[group.status] || group.status}</h3>`}
            <ul>${group.rows.map(function (row) {
                const id = String(row.id);
                const closed = isClosed(row);
                return `<li><button type="button" class="case-row${row.status === "New" ? " is-new" : ""}" data-case="${id}" aria-current="${id === reportView.id}">
                    <span class="case-row-title">${safe(row.subject)}</span>
                    <time datetime="${row.created_at}">${closed || row.kind === "Suggestion" ? reportDate(row.created_at) : daysWaiting(row.created_at)}</time>
                    <span class="case-row-meta">${row.kind === "Bullying" ? `<b>Bullying</b> · ` : ""}${safe(reporterLabel(row))}${row.assigned_to === currentUserId ? " · to you" : ""}${closed || row.kind === "Suggestion" && row.status !== "New" ? " · " + caseStatus(row) : ""}</span>
                    ${hasDraft(row) ? `<span class="case-row-draft">Draft</span>` : ""}
                </button></li>`;
            }).join("")}</ul>`;
    }).join("");
}

// The steps staff can take from a report's status: [label, new status]. The first is the main one.
function caseSteps(row) {
    const done = [row.kind === "Suggestion" ? "Mark as done" : "Resolve", "Resolved"];
    return row.status === "New" ? [["Start review", "In review"], done]
        : isClosed(row) ? [["Reopen", "In review"]]
        : [done];
}

// Draws the open report, with the reply and next steps under it.
function drawCase() {
    const pane = document.getElementById("case-open");
    const row = findCase(reportView.id);
    document.getElementById("cases").classList.toggle("showing", Boolean(row));
    if (!row) {
        pane.innerHTML = `<p class="case-note">${reportCache.length ? "Choose a report to read it." : ""}</p>`;
        return;
    }

    const id = String(row.id);
    const suggestion = row.kind === "Suggestion";
    const closed = isClosed(row);
    const locked = row.status === "Escalated" && !reportModerator() && !row.assigned_to;
    const writing = !locked && (reportDrafts.has(id) || !row.response);
    // The next one this account can act on.
    const next = closed && !reportView.closed && !reportView.q.trim() &&
        shownCases().find(function (group) { return group.status !== "Escalated" || reportModerator(); });
    const more = locked ? [] : [
        // Escalating never shows a report to more people, so it is only offered where guidance staff can already read it.
        !suggestion && !closed && row.status !== "Escalated" && !row.assigned_to && !row.to_admins ? ["Escalate to guidance staff", "Escalated"] : null,
        row.status === "Escalated" ? ["Hand back to teachers", "In review"] : null,
        !closed ? ["Dismiss", "Dismissed"] : null
    ].filter(Boolean);

    pane.innerHTML = `
        <div class="case-scroll">
            <button type="button" class="study-link study-back case-back" data-case-back><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg>All reports</button>
            <article class="case-doc">
                <header>
                    <p class="case-meta">${row.kind === "Bullying" ? "<b>Bullying</b>" : kindLabel(row.kind)} · ${row.status === "Escalated" ? "<b>Escalated</b>" : caseStatus(row)}</p>
                    <h3 id="case-title" tabindex="-1">${safe(row.subject)}</h3>
                </header>
                ${reportFactsHtml([
                    ["From", reporterLabel(row)],
                    ["Name shared", row.name_shared_at && reportDate(row.name_shared_at)],
                    ["Sent", reportDate(row.created_at, true)],
                    ["Sent to", sentToLabel(row)],
                    ["Where", row.location],
                    ["People involved", row.people_involved]
                ])}
                <div class="case-body">
                    <p class="case-statement">${safe(row.details)}</p>
                    ${row.evidence_path ? photoThumb(reportUrls[row.evidence_path], true) || `<p class="hint">The photo could not be loaded.</p>` : ""}
                    ${row.response ? `<div class="case-reply">
                        <h4>Reply the sender sees</h4>
                        <p>${safe(row.response)}</p>
                        ${writing || locked ? "" : `<button type="button" class="study-link" data-case-edit>Edit reply</button>`}
                    </div>` : ""}
                </div>
            </article>
        </div>
        <form class="case-act" id="case-act" data-id="${id}">
            ${locked ? `<p>This was escalated. Only guidance and administrative staff can change it.</p>` : ""}
            ${writing ? `
            <label for="case-reply">${row.response ? "Edit the reply. It replaces the one above." : "Reply to the sender"}</label>
            <textarea id="case-reply" rows="3">${safe(reportDrafts.has(id) ? reportDrafts.get(id) : "")}</textarea>` : ""}
            <div class="case-steps">
                ${next ? `<button type="button" data-case="${next.rows[0].id}">Next report</button>` : ""}
                ${locked ? "" : caseSteps(row).map(function (step, i) {
                    return `<button type="submit" value="${step[1]}" data-label="${step[0]}" class="${i || next ? "study-second" : ""}">${step[0]}</button>`;
                }).join("")}
                ${writing ? `<button type="submit" value="" id="case-send" class="study-second">${row.response ? "Save reply" : "Send reply"}</button>` : ""}
                ${writing && row.response ? `<button type="button" class="study-link" data-case-cancel>Cancel</button>` : ""}
                ${more.length || closed ? `<details class="case-more">
                    <summary>More</summary>
                    <div>
                        ${more.map(function (step) { return `<button type="submit" value="${step[1]}" data-label="${step[0]}">${step[0]}</button>`; }).join("")}
                        ${closed ? `<button type="button" class="is-danger" data-remove-report="${id}">Delete report</button>` : ""}
                    </div>
                </details>` : ""}
            </div>
        </form>
    `;

    const reply = document.getElementById("case-reply");
    if (reply) {
        reply.addEventListener("input", function () {
            reportDrafts.set(id, reply.value);
            if (!reply.value.trim() && !row.response) {
                reportDrafts.delete(id);
            }
            labelSteps();
            drawCaseList();
        });
    }
    labelSteps();
}

// Says on the buttons that a typed reply goes out with the step: "Resolve" becomes "Reply and resolve".
function labelSteps() {
    const row = findCase(reportView.id);
    const draft = row && hasDraft(row);
    const typed = draft && reportDrafts.get(String(row.id)).trim();
    document.querySelectorAll(".case-steps [data-label]").forEach(function (button) {
        const label = button.dataset.label;
        button.textContent = typed ? "Reply and " + label.toLowerCase() : label;
    });
    const send = document.getElementById("case-send");
    if (send) {
        send.disabled = !draft;
    }
}

// Opens a report from the list or from Next report.
function openCase(id) {
    reportView.id = id;
    document.querySelectorAll(".case-row").forEach(function (row) {
        row.setAttribute("aria-current", row.dataset.case === id);
    });
    drawCase();
    if (!matchMedia(WORKSPACE_WIDE).matches) {
        window.scrollTo(0, 0);
    }
    document.getElementById("case-title").focus({ preventScroll: true });
}

document.addEventListener("click", function (event) {
    if (currentPage !== "reports" || !document.getElementById("cases")) {
        return;
    }
    // A click anywhere else closes the More menu.
    document.querySelectorAll(".case-more[open]").forEach(function (menu) {
        if (!menu.contains(event.target)) {
            menu.open = false;
        }
    });

    const open = event.target.closest("[data-case]");
    if (open) {
        openCase(open.dataset.case);
        return;
    }
    const side = event.target.closest("[data-case-closed]");
    if (side) {
        const closed = side.dataset.caseClosed === "true";
        Object.assign(reportView, { id: null, closed: closed, q: "" });
        document.getElementById("rp-q").value = "";
        openFirstCase();
        document.querySelector(`[data-case-closed="${closed}"]`).focus();
        return;
    }
    if (event.target.closest("[data-case-clear]")) {
        Object.assign(reportView, { kind: "", q: "" });
        const kind = document.getElementById("rp-kind-filter");
        if (kind) {
            kind.value = "";
        }
        document.getElementById("rp-q").value = "";
        drawCaseList();
        document.getElementById("rp-q").focus();
        return;
    }
    if (event.target.closest("[data-case-back]")) {
        const id = reportView.id;
        reportView.id = null;
        drawCaseList();
        drawCase();
        const row = document.querySelector(`.case-row[data-case="${id}"]`);
        if (row) {
            row.focus();
        }
        return;
    }
    if (event.target.closest("[data-case-edit]")) {
        reportDrafts.set(reportView.id, findCase(reportView.id).response);
        drawCase();
        document.getElementById("case-reply").focus();
        return;
    }
    if (event.target.closest("[data-case-cancel]")) {
        reportDrafts.delete(reportView.id);
        drawCaseList();
        drawCase();
        document.querySelector("[data-case-edit]").focus();
    }
});

document.addEventListener("keydown", function (event) {
    const menu = event.key === "Escape" && document.querySelector(".case-more[open]");
    if (menu) {
        menu.open = false;
        menu.querySelector("summary").focus();
    }
});

// What to ask before a step, or "" when it needs no question.
function caseQuestion(row, status, reply) {
    if (status === "Escalated") {
        return "Escalate this to guidance and administrative staff?" + (reportModerator() ? "" : " After that, only they can change it.");
    }
    if (status !== row.status && (status === "Resolved" || status === "Dismissed") && !reply) {
        return "The sender won't get an explanation, because there is no reply. Close it anyway?";
    }
    if (row.response && !reply) {
        return "Remove the reply? The sender will no longer see one.";
    }
    return "";
}

// Staff: take a step. A typed reply is saved with it; Send reply (no value) keeps the status.
document.addEventListener("submit", async function (event) {
    if (event.target.id !== "case-act") {
        return;
    }
    event.preventDefault();
    const id = event.target.dataset.id;
    const row = findCase(id);
    const button = event.submitter;
    const status = button && button.value || row.status;
    const reply = (reportDrafts.has(id) ? reportDrafts.get(id) : row.response || "").trim();
    const question = caseQuestion(row, status, reply);
    if (question && !await askConfirm(question)) {
        return;
    }

    setBusy(button, true, "Saving...");
    // Someone else may have changed this report since it was opened; saving now would overwrite their reply.
    const stale = await loadReportCache();
    const latest = findCase(id);
    let error = stale;
    if (!stale && latest && latest.status === row.status && (latest.response || "") === (row.response || "")) {
        error = (await supabaseClient.rpc("update_report", { p_id: id, p_status: status, p_response: reply })).error;
        if (!error) {
            reportDrafts.delete(id);
            Object.assign(latest, { status: status, response: reply || null });
        }
    } else if (!stale) {
        toast("Someone else has just changed this report. Here is the latest version; nothing of yours was saved yet.", "warning");
    }
    setBusy(button, false);

    if (error) {
        toast(error.code === "42501"
            ? error.message + "."  // the database says which: escalated, or no permission to review
            : "Could not save. Please try again.");
        return;
    }
    if (!document.getElementById("cases")) {
        return;  // left the page while saving
    }
    drawCaseList();
    if (reportView.id === id) {
        drawCase();
        const title = document.getElementById("case-title");
        if (title) {
            title.focus({ preventScroll: true });
        }
    }
});

// Remove a submission for good, after confirming. Used by its sender and by staff.
document.addEventListener("click", async function (event) {
    const button = event.target.closest("[data-remove-report]");
    if (!button) {
        return;
    }
    const cases = document.getElementById("cases");
    if (!await askConfirm(cases
        ? "Delete this closed report for good? The sender loses it too, along with any reply. The activity log keeps a note that it was deleted, without what it said."
        : "Remove this for good? School staff will no longer see it either. This cannot be undone.")) {
        return;
    }
    const id = button.dataset.removeReport;
    const { error } = await supabaseClient.rpc("delete_report", { p_id: id });
    if (error) {
        toast(error.code === "42501" ? error.message + "." : "Could not delete it. Please try again.");
        return;
    }
    reportDrafts.delete(id);
    reportCache = reportCache.filter(function (row) { return String(row.id) !== id; });
    toast("Deleted.", "success");
    if (document.getElementById("cases")) {
        openFirstCase();
    } else if (document.getElementById("my-reports")) {
        renderMyReports();
    }
});
