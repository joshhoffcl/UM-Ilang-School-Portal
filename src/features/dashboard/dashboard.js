// dashboard.js: the dashboard's data and entry point. The page itself is drawn with shadcn/ui: ui/src/pages/dashboard.tsx.

// ======================================================================
// Dashboard
// ======================================================================
// "Good morning", "Good afternoon" or "Good evening" for the current time.
function greetingWord() {
    const hour = new Date().getHours();
    if (hour < 12) {
        return "Good morning";
    }
    if (hour < 18) {
        return "Good afternoon";
    }
    return "Good evening";
}

// First word of a full name, for the greeting.
function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "there";
}

// The next school event that is not over yet.
async function loadNextEvent() {
    const now = schoolNow();
    const { data, error } = await supabaseClient.from("events").select("title, event_date, start_time, end_time")
        .gte("event_date", now.date).order("event_date").order("start_time").limit(20);
    if (error) {
        return false;
    }
    return data.find(function (event) {
        return event.event_date > now.date || !event.end_time || timeMinutes(event.end_time) > now.minutes;
    }) || null;
}

// Opens the dashboard and loads the planner's items; each other panel loads its own.
function renderDashboard() {
    const content = document.getElementById("main-content");
    content.innerHTML = `<div class="ui dash-first"></div>`;
    const loading = loadPlannerItems();
    educentralUi.showDashboard(content.firstElementChild);
    return loading;
}

// Any button with data-goto="<page>" opens that page.
document.addEventListener("click", function (event) {
    const target = event.target.closest("[data-goto]");
    if (target) {
        showPage(target.dataset.goto);
    }
});
