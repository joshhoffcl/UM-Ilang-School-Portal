// reports.js: the Reports and Suggestions page: its tabs and shared state.

// Signed photo links for reports on screen, by storage path.
let reportUrls = {};

// Staff: all reports this account can read, filtered on screen without reloading.
let reportCache = [];

// The sender's own submissions, as last loaded.
let myReports = [];

// Set right after sending, so My submissions can confirm it.
let reportJustSent = false;

// Staff: replies being typed, by report id. Kept in memory only (never saved on the device), so they survive moving
// between reports but not a refresh or signing out.
const reportDrafts = new Map();

// Staff: the open report and what the list shows.
const reportView = { id: null, closed: false, kind: "", q: "" };

// ======================================================================
// Tabs and labels
// ======================================================================
// Tabs for this account. Teachers read reports only with the review permission; all of them may send one.
function reportTabs() {
    if (currentRole !== "teacher") {
        return [["incidents", "Report"], ["suggestions", "Suggestion"], ["mine", "My submissions"]];
    }
    return (hasPermission(currentProfile, "reports.review") ? [["incidents", "Incidents"], ["suggestions", "Suggestions"]] : [])
        .concat([["send", "Send a report"], ["mine", "My submissions"]]);
}

// The open tab, kept for the browser session so a refresh returns to it.
function reportTab() {
    const tabs = reportTabs().map(function (t) { return t[0]; });
    try {
        const saved = sessionStorage.getItem("reportTab");
        return tabs.indexOf(saved) === -1 ? tabs[0] : saved;
    } catch (error) {
        return tabs[0];
    }
}

function setReportTab(tab) {
    try {
        sessionStorage.setItem("reportTab", tab);
    } catch (error) {
        // Not saved; the tab still changes for this visit.
    }
}

// Page title and tabs, with the number of new reports (once loaded) after the staff tabs.
function reportTopHtml() {
    const open = reportTab();
    const staff = currentRole === "teacher" && hasPermission(currentProfile, "reports.review");
    return `
        <h2>${staff ? "Report Management" : "Reports and Suggestions"}</h2>
        <div class="tabs" role="group" aria-label="Sections">${reportTabs().map(function (t) {
            const on = t[0] === open;
            const fresh = staff && t[0] !== "send" && t[0] !== "mine"
                ? casesInTab(t[0]).filter(function (row) { return row.status === "New"; }).length : 0;
            const count = fresh ? ` (${fresh} new)` : "";
            return `<button type="button" class="tab${on ? " active" : ""}" data-report-tab="${t[0]}" aria-pressed="${on}">${t[1]}${count}</button>`;
        }).join("")}</div>`;
}

// True when the signed-in teacher may handle escalated reports (the database enforces this too).
function reportModerator() {
    return currentRole === "teacher" && Boolean(currentProfile && (currentProfile.can_moderate || currentProfile.is_admin));
}

function kindLabel(kind) {
    return kind === "Report" ? "Incident" : kind;
}

// "Dec 17", with the year when it is not this year; long form adds the time.
function reportDate(value, long) {
    const date = new Date(value);
    const options = { month: "short", day: "numeric" };
    if (long || date.getFullYear() !== new Date().getFullYear()) {
        options.year = "numeric";
    }
    if (long) {
        options.hour = "numeric";
        options.minute = "2-digit";
    }
    return date.toLocaleString(undefined, options);
}

// Facts as a definition list; facts without a value are left out.
function reportFactsHtml(facts) {
    return `<dl class="case-facts">${facts.filter(function (f) { return f[1]; }).map(function (f) {
        return `<div><dt>${f[0]}</dt><dd>${safe(f[1])}</dd></div>`;
    }).join("")}</dl>`;
}

function renderReports() {
    const tab = reportTab();
    if (tab === "mine") {
        renderMyReports();
    } else if (tab === "send" || currentRole !== "teacher") {
        renderReportForm();
    } else {
        renderCases();
    }
}

// Forgets everything read or typed here (called when signing out).
function clearReportMemory() {
    reportCache = [];
    myReports = [];
    reportUrls = {};
    reportJustSent = false;
    reportDrafts.clear();
    Object.assign(reportView, { id: null, closed: false, kind: "", q: "" });
}

document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-report-tab]");
    if (!button || currentPage !== "reports") {
        return;
    }
    setReportTab(button.dataset.reportTab);
    Object.assign(reportView, { id: null, closed: false, kind: "", q: "" });
    renderReports();
    document.querySelector(`[data-report-tab="${button.dataset.reportTab}"]`).focus({ preventScroll: true });
});
