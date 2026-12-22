// planner-data.js: the planner's saved items. To-dos and notes are in the database (planner_items, readable only by their
// owner); items left in this browser by the older version are uploaded once. The personal calendar stays in localStorage.

// Planner state: the calendar event being edited, the calendar month and selected day,
// and school events cached for the month on screen.
let plannerEditingEvent = null;
let plannerTasks = [];      // the user's to-do items (planner_items kind 'todo'), as last loaded
let plannerNotes = [];      // cork board notes (kind 'note')
let plannerItemsState = ""; // "", "loading", "ready" or "error"
let plannerMonth = firstOfMonth(new Date());
let plannerSelectedDate = plannerDateString(new Date());
let plannerSchoolEvents = [];
let plannerSchoolMonth = "";


// ======================================================================
// Saving in this browser
// ======================================================================
// localStorage key for one list, made unique per signed-in user.
function plannerKey(name) {
    return name + "-" + currentUserId;
}

// Reads a saved list; returns [] when nothing is saved or the data is damaged.
function plannerLoad(name) {
    try {
        const value = JSON.parse(localStorage.getItem(plannerKey(name)));
        return Array.isArray(value) ? value : [];
    } catch (error) {
        return [];
    }
}

// Saves a list. Returns false (and tells the user) when browser storage is full or blocked.
function plannerSave(name, list) {
    try {
        localStorage.setItem(plannerKey(name), JSON.stringify(list));
        return true;
    } catch (error) {
        toast("This could not be saved. Your browser storage may be full.");
        return false;
    }
}

// A unique id for a new task, event or note.
function plannerId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// The first day of the month a date falls in.
function firstOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

// A date as YYYY-MM-DD in local time.
function plannerDateString(date) {
    return date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0") + "-" +
        String(date.getDate()).padStart(2, "0");
}

// YYYY-MM-DD as a readable date.
function plannerNiceDate(value) {
    const parts = value.split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2])
        .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// True only for a real calendar date in YYYY-MM-DD form (rejects e.g. 2026-02-30).
function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const parts = value.split("-").map(Number);
    const check = new Date(parts[0], parts[1] - 1, parts[2]);
    return check.getFullYear() === parts[0] && check.getMonth() === parts[1] - 1 && check.getDate() === parts[2];
}


// ======================================================================
// To-do list
// ======================================================================
// Loads the to-do items and notes. The first time on a device, items the older version kept in this browser
// are uploaded, and removed from the browser only once they are saved.
async function loadPlannerItems() {
    plannerItemsState = "loading";
    educentralUi.refresh();
    await uploadLocalPlannerItems();
    const { data, error } = await supabaseClient.from("planner_items")
        .select("id, kind, title, body, due_date, done, created_at")
        .eq("user_id", currentUserId).order("created_at");
    plannerItemsState = error ? "error" : "ready";
    if (!error) {
        plannerTasks = data.filter(function (i) { return i.kind === "todo"; });
        plannerNotes = data.filter(function (i) { return i.kind === "note"; });
    }
    educentralUi.refresh();
}

async function uploadLocalPlannerItems() {
    const rows = [];
    const todos = plannerLoad("todo");
    const notes = plannerLoad("cork");
    todos.forEach(function (t) {
        const title = String((t && (t.name || t.text)) || "").trim().slice(0, 200);
        if (title) {
            rows.push({ kind: "todo", title: title, due_date: isValidDateString(t.deadline || "") ? t.deadline : null, done: Boolean(t.completed || t.done) });
        }
    });
    notes.forEach(function (n) {
        const title = String((n && n.title) || "").trim().slice(0, 200);
        if (title || (n && n.content)) {
            rows.push({ kind: "note", title: title || "Note", body: String(n.content || "").slice(0, 1000) || null });
        }
    });
    if (!todos.length && !notes.length) {
        return;
    }
    const { error } = rows.length ? await supabaseClient.from("planner_items").insert(rows) : { error: null };
    if (!error) {
        try {
            localStorage.removeItem(plannerKey("todo"));
            localStorage.removeItem(plannerKey("cork"));
        } catch (problem) {
            console.error(problem);
        }
    }
}
