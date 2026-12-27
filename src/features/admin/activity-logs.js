// activity-logs.js: the Activity Logs page (administrators).

// ------------------------------------------------------------------ Activity Logs (administrators)
// What happened across EduCentral, recorded by the database as it happens (activity_log, written by triggers
// and the manage-students function). The newest 500 rows load; search and the filters work on those.
const LOG_KINDS = [
    ["all", "All activity", null],
    ["announcements", "Announcements", "announcements"],
    // Everything done inside a class, class announcements included (they carry a class_id).
    ["classes", "Class Management", ["classes", "class_members", "class_teachers", "subject_classes", "attendance",
        "assignments", "assignment_completions", "assignment_scores"]],
    ["reports", "Reports and suggestions", "reports"],
    ["lost_found", "Lost and Found", "lost_found"],
    ["events", "Events", "events"],
    ["schedules", "Schedules and exams", ["schedules", "schedule_categories", "schedule_changes", "exam_assignments"]],
    ["offices", "Offices", "offices"],
    ["notices", "System notices", "notifications"]
];
let logRows = null;

async function renderLogs() {
    const content = document.getElementById("main-content");
    if (!currentProfile || !currentProfile.is_admin) {
        content.innerHTML = `<h2>Activity Logs</h2><p class="empty">Only administrators can open this page.</p>`;
        return;
    }
    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>Activity Logs</h2>
                <p>Who did what in EduCentral, and when: announcements, class management, reports, Lost and Found, events, schedules, offices, system notices and accounts.</p>
            </div>
            <div class="page-actions">
                <button type="button" class="ghost" data-log-csv><svg class="ico" aria-hidden="true"><use href="#i-download"/></svg>Download CSV</button>
                <button type="button" class="ghost" data-log-reload><svg class="ico" aria-hidden="true"><use href="#i-refresh"/></svg>Refresh</button>
                <button type="button" class="danger" data-log-clear><svg class="ico" aria-hidden="true"><use href="#i-trash"/></svg>Clear logs</button>
            </div>
        </div>
        <div class="log-toolbar">
            <label class="search-field">
                <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
                <input type="search" id="log-search" placeholder="Search by user, activity or description" aria-label="Search logs" autocomplete="off">
            </label>
            <select id="log-kind" aria-label="Activity type">${LOG_KINDS.map(function (k) { return `<option value="${k[0]}">${k[1]}</option>`; }).join("")}</select>
            <label class="log-date">From <input type="date" id="log-from"></label>
            <label class="log-date">To <input type="date" id="log-to"></label>
        </div>
        <p class="hint" id="log-count" aria-live="polite"></p>
        <section class="panel log-panel" id="log-list" aria-busy="true">${classSkeleton("rows", 6)}</section>
    `;
    ["log-search", "log-kind", "log-from", "log-to"].forEach(function (id) {
        document.getElementById(id).addEventListener("input", drawLogs);
    });
    loadLogs();
}

async function loadLogs() {
    const { data, error } = await supabaseClient.from("activity_log")
        .select("actor_name, actor_role, action, description, status, ref_table, class_id, created_at")
        .order("created_at", { ascending: false }).limit(500);
    const box = document.getElementById("log-list");
    if (!box) {
        return;
    }
    box.setAttribute("aria-busy", "false");
    if (error) {
        logRows = null;
        box.innerHTML = classState("error", "clock", "Could not load the activity logs", "Check your connection and try again.",
            `<button type="button" class="ghost" data-log-reload>Try again</button>`);
        return;
    }
    logRows = data;
    drawLogs();
}

// The loaded rows that match the search, type and date filters.
function filteredLogs() {
    const term = field("log-search").toLowerCase();
    const kind = LOG_KINDS.find(function (k) { return k[0] === field("log-kind"); }) || LOG_KINDS[0];
    const tables = kind[2] && [].concat(kind[2]);
    const from = field("log-from");
    const to = field("log-to");
    return (logRows || []).filter(function (r) {
        const day = schoolNow(new Date(r.created_at)).date;
        return (!tables || tables.indexOf(r.ref_table) !== -1 || (kind[0] === "classes" && r.class_id))
            && (!from || day >= from) && (!to || day <= to)
            && (!term || [r.actor_name, r.action, r.description, r.status].join(" ").toLowerCase().indexOf(term) !== -1);
    });
}

function drawLogs() {
    const box = document.getElementById("log-list");
    if (!box || !logRows) {
        return;
    }
    const rows = filteredLogs();
    document.getElementById("log-count").textContent = rows.length === logRows.length
        ? logRows.length + " recent " + (logRows.length === 1 ? "activity" : "activities")
        : "Showing " + rows.length + " of " + logRows.length;
    box.innerHTML = !logRows.length
        ? classState("empty", "clock", "No activity yet", "What people do in EduCentral will be listed here.")
        : rows.length ? activityTable(rows, true) : `<p class="empty">No activity matches your search and filters.</p>`;
}

document.addEventListener("click", async function (event) {
    if (currentPage !== "logs") {
        return;
    }
    if (event.target.closest("[data-log-reload]")) {
        loadLogs();
    } else if (event.target.closest("[data-log-clear]")) {
        if (!await askConfirm("Clear every activity log, including older ones not shown here and the logs teachers see inside their classes? This cannot be undone. Download a CSV first if you need a copy.")) {
            return;
        }
        const { data, error } = await supabaseClient.rpc("clear_activity_log");
        toast(error ? "Could not clear the logs. Please try again." : data + (data === 1 ? " log entry" : " log entries") + " cleared.", error ? "error" : "success");
        loadLogs();
    } else if (event.target.closest("[data-log-csv]") && logRows) {
        const lines = [csvLine(["User", "Role", "Activity", "Description", "Date", "Time", "Status"])].concat(filteredLogs().map(function (r) {
            const at = new Date(r.created_at);
            return csvLine([r.actor_name, r.actor_role, r.action, r.description, schoolNow(at).date,
                at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }), r.status]);
        }));
        downloadText("educentral-activity-" + schoolNow().date + ".csv", lines.join("\r\n"), "text/csv");
    }
});
