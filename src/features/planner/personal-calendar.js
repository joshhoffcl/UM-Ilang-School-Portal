// personal-calendar.js: the personal calendar and its events, shown on My Schedule and kept in this browser.

// ======================================================================
// Calendar
// ======================================================================
// The user's own saved calendar events.
function loadPlannerEvents() {
    return plannerLoad("planner-events");
}

// Draws the calendar panel: mini calendar, the selected day's events and the event form.
function renderCalendarPanel() {
    const panel = document.getElementById("dashboard-calendar");
    if (!panel) {
        return;
    }

    panel.innerHTML = `
        <div class="panel-head">
            <h3>Personal Calendar</h3>
            <button type="button" class="ghost" data-cal-today>Today</button>
        </div>
        <div class="planner-cal">
            <div>
                <div class="mini-cal" id="mini-cal"></div>
                <ul class="legend legend-sm" aria-label="Calendar key">
                    <li><span class="legend-dot dot mine" aria-hidden="true"></span>My events</li>
                    <li><span class="legend-dot dot school" aria-hidden="true"></span>School events</li>
                </ul>
            </div>
            <div class="cal-side">
                <div id="cal-day"></div>
                <form id="cal-event-form" class="cal-form">
                    <h4 id="cal-form-title">Add an event</h4>
                    <input type="text" id="cal-title" placeholder="Event or meeting title" aria-label="Event title" maxlength="120" required>
                    <div class="cal-form-row">
                        <input type="date" id="cal-date" aria-label="Date" required>
                        <input type="time" id="cal-time" aria-label="Time (optional)">
                    </div>
                    <textarea id="cal-description" rows="2" placeholder="Description (optional)" aria-label="Description (optional)" maxlength="500"></textarea>
                    <div class="cal-form-row">
                        <button type="submit" id="cal-submit">Add event</button>
                        <button type="button" class="ghost" id="cal-cancel" hidden>Cancel</button>
                    </div>
                </form>
            </div>
        </div>
    `;

    document.getElementById("cal-date").value = plannerSelectedDate;

    if (!panel.dataset.ready) {
        panel.dataset.ready = "1";
        panel.addEventListener("click", function (event) {
            const day = event.target.closest("[data-cal-date]");
            const nav = event.target.closest("[data-cal-nav]");

            if (day) {
                selectPlannerDate(day.dataset.calDate);
            } else if (nav) {
                plannerMonth = new Date(plannerMonth.getFullYear(), plannerMonth.getMonth() + Number(nav.dataset.calNav), 1);
                drawMiniCalendar();
            } else if (event.target.closest("[data-cal-today]")) {
                plannerMonth = firstOfMonth(new Date());
                selectPlannerDate(plannerDateString(new Date()));
            } else if (event.target.closest("#cal-cancel")) {
                stopEditingEvent();
            }
        });
    }

    document.getElementById("cal-event-form").addEventListener("submit", function (event) {
        event.preventDefault();
        saveCalendarEvent();
    });

    drawMiniCalendar();
}

// Selects a day on the mini calendar.
function selectPlannerDate(date) {
    plannerSelectedDate = date;
    const parts = date.split("-").map(Number);
    plannerMonth = new Date(parts[0], parts[1] - 1, 1);
    if (!plannerEditingEvent) {
        const field = document.getElementById("cal-date");
        if (field) {
            field.value = date;
        }
    }
    drawMiniCalendar();
}

// Loads school events for the month on screen once, so they show beside personal events.
async function loadSchoolEventsForMonth() {
    const key = plannerDateString(plannerMonth).slice(0, 7);
    if (key === plannerSchoolMonth) {
        return;
    }

    const first = key + "-01";
    const last = plannerDateString(new Date(plannerMonth.getFullYear(), plannerMonth.getMonth() + 1, 0));
    const { data, error } = await supabaseClient
        .from("events")
        .select("id, title, event_date, start_time, kind")
        .gte("event_date", first)
        .lte("event_date", last);

    plannerSchoolMonth = key;
    plannerSchoolEvents = error ? [] : (data || []);
}

// Draws the mini calendar right away, then again once school events have loaded.
async function drawMiniCalendar() {
    const box = document.getElementById("mini-cal");
    if (!box) {
        return;
    }

    paintMiniCalendar(box);
    await loadSchoolEventsForMonth();

    const still = document.getElementById("mini-cal");
    if (still) {
        paintMiniCalendar(still);
    }
}

// Draws the month grid, marking days that have personal or school events.
function paintMiniCalendar(box) {
    const year = plannerMonth.getFullYear();
    const month = plannerMonth.getMonth();
    const monthKey = plannerDateString(plannerMonth).slice(0, 7);
    const totalDays = new Date(year, month + 1, 0).getDate();
    const startOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    const today = plannerDateString(new Date());
    const mine = loadPlannerEvents();
    const school = plannerSchoolMonth === monthKey ? plannerSchoolEvents : [];

    let cells = "";
    for (let i = 0; i < startOffset; i++) {
        cells += `<span class="mini-day blank" aria-hidden="true"></span>`;
    }
    for (let day = 1; day <= totalDays; day++) {
        const date = plannerDateString(new Date(year, month, day));
        const hasMine = mine.some(function (e) { return e.date === date; });
        const hasSchool = school.some(function (e) { return e.event_date === date; });
        const classes = ["mini-day", date === today ? "today" : "", date === plannerSelectedDate ? "selected" : ""].join(" ");
        cells += `
            <button type="button" class="${classes}" data-cal-date="${date}" aria-label="${plannerNiceDate(date)}" aria-pressed="${date === plannerSelectedDate}">
                ${day}
                <span class="dots">${hasMine ? `<span class="dot mine"></span>` : ""}${hasSchool ? `<span class="dot school"></span>` : ""}</span>
            </button>
        `;
    }

    box.innerHTML = `
        <div class="mini-cal-head">
            <button type="button" class="ghost icon-btn" data-cal-nav="-1" aria-label="Previous month">${classIcon("prev")}</button>
            <strong>${plannerMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</strong>
            <button type="button" class="ghost icon-btn" data-cal-nav="1" aria-label="Next month">${classIcon("next")}</button>
        </div>
        <div class="mini-cal-grid">
            ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (d) { return `<span class="mini-dow">${d}</span>`; }).join("")}
            ${cells}
        </div>
    `;

    renderSelectedDay();
}

// Lists personal and school events on the selected day.
function renderSelectedDay() {
    const box = document.getElementById("cal-day");
    if (!box) {
        return;
    }

    const mine = loadPlannerEvents()
        .filter(function (e) { return e.date === plannerSelectedDate; })
        .sort(function (a, b) { return (a.time || "").localeCompare(b.time || ""); });
    const school = plannerSchoolEvents.filter(function (e) { return e.event_date === plannerSelectedDate; });

    const items = mine.map(function (e) {
        return `<li class="${e.completed ? "done" : ""}"><span class="dot mine"></span><span>${e.time ? safe(time12(e.time)) + " · " : ""}${safe(e.title)}</span></li>`;
    }).concat(school.map(function (e) {
        return `<li><span class="dot school"></span><span>${e.start_time ? time12(e.start_time) + " · " : ""}${safe(e.title)} <em>${safe(e.kind)}</em></span></li>`;
    }));

    box.innerHTML = `
        <h4>${plannerNiceDate(plannerSelectedDate)}</h4>
        ${items.length ? `<ul class="day-list">${items.join("")}</ul>` : `<p class="hint">Nothing planned for this day.</p>`}
    `;
}

// Adds or updates a personal event from the form.
function saveCalendarEvent() {
    const title = document.getElementById("cal-title").value.trim();
    const date = document.getElementById("cal-date").value;
    const time = document.getElementById("cal-time").value;
    const description = document.getElementById("cal-description").value.trim();

    if (!title || !isValidDateString(date)) {
        toast("Please enter an event title and a valid date.", "warning");
        return;
    }

    const events = loadPlannerEvents();

    if (plannerEditingEvent) {
        const existing = events.find(function (e) { return e.id === plannerEditingEvent; });
        if (existing) {
            Object.assign(existing, { title: title, date: date, time: time, description: description });
        }
    } else {
        events.push({ id: plannerId(), title: title, date: date, time: time, description: description, completed: false });
    }

    if (!plannerSave("planner-events", events)) {
        return;
    }

    const wasEditing = Boolean(plannerEditingEvent);
    stopEditingEvent();
    toast(wasEditing ? "Event updated." : "Event added.", false);
    selectPlannerDate(date);
    renderActivitiesPanel();
    if (currentPage === "my-schedule") {
        drawMySchedule();
    }
}

// Fills the event form with an existing event to edit it.
function startEditingEvent(id) {
    const event = loadPlannerEvents().find(function (e) { return e.id === id; });
    if (!event || !document.getElementById("cal-event-form")) {
        return;
    }

    plannerEditingEvent = id;
    document.getElementById("cal-title").value = event.title;
    document.getElementById("cal-date").value = event.date;
    document.getElementById("cal-time").value = event.time || "";
    document.getElementById("cal-description").value = event.description || "";
    document.getElementById("cal-form-title").textContent = "Edit event";
    document.getElementById("cal-submit").textContent = "Save changes";
    document.getElementById("cal-cancel").hidden = false;

    const form = document.getElementById("cal-event-form");
    form.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("cal-title").focus({ preventScroll: true });
}

// Leaves edit mode and clears the event form.
function stopEditingEvent() {
    plannerEditingEvent = null;
    const form = document.getElementById("cal-event-form");
    if (!form) {
        return;
    }
    form.reset();
    document.getElementById("cal-date").value = plannerSelectedDate;
    document.getElementById("cal-form-title").textContent = "Add an event";
    document.getElementById("cal-submit").textContent = "Add event";
    document.getElementById("cal-cancel").hidden = true;
}


// ======================================================================
// Activities and cork board
// ======================================================================
// Upcoming personal events with a box to mark each one done.
function renderActivitiesPanel() {
    const panel = document.getElementById("dashboard-activities");
    if (!panel) {
        return;
    }

    if (!panel.dataset.ready) {
        panel.dataset.ready = "1";
        panel.addEventListener("change", function (event) {
            const toggle = event.target.closest("[data-act-toggle]");
            if (!toggle) {
                return;
            }
            const events = loadPlannerEvents();
            const item = events.find(function (e) { return e.id === toggle.dataset.actToggle; });
            if (item) {
                item.completed = toggle.checked;
                if (plannerSave("planner-events", events)) {
                    renderActivitiesPanel();
                    renderSelectedDay();
                }
            }
        });
        panel.addEventListener("click", async function (event) {
            const edit = event.target.closest("[data-act-edit]");
            const remove = event.target.closest("[data-act-delete]");

            if (edit) {
                startEditingEvent(edit.dataset.actEdit);
            } else if (remove) {
                if (!await askConfirm("Delete this event?")) {
                    return;
                }
                if (plannerEditingEvent === remove.dataset.actDelete) {
                    stopEditingEvent();
                }
                const events = loadPlannerEvents().filter(function (e) { return e.id !== remove.dataset.actDelete; });
                if (plannerSave("planner-events", events)) {
                    renderActivitiesPanel();
                    drawMiniCalendar();
                }
            }
        });
    }

    const today = plannerDateString(new Date());
    const events = loadPlannerEvents().sort(function (a, b) {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.time || "").localeCompare(b.time || "");
    });

    const list = events.length
        ? `<ul class="activity-list">${events.map(function (e) {
            const overdue = !e.completed && e.date < today;
            return `
                <li class="activity ${e.completed ? "done" : ""} ${overdue ? "overdue" : ""}">
                    <input type="checkbox" name="activity-done" class="task-check" data-act-toggle="${e.id}" ${e.completed ? "checked" : ""} aria-label="Mark &quot;${safeAttr(e.title)}&quot; as done">
                    <div class="task-body">
                        <span class="task-name">${safe(e.title)}</span>
                        <span class="task-due">${plannerNiceDate(e.date)}${e.time ? " · " + safe(time12(e.time)) : ""}${overdue ? " · Overdue" : ""}</span>
                        ${e.description ? `<span class="activity-note">${safe(e.description)}</span>` : ""}
                    </div>
                    <div class="task-actions">
                        <button type="button" class="icon-btn" data-act-edit="${e.id}" aria-label="Edit event">Edit</button>
                        <button type="button" class="icon-btn remove" data-act-delete="${e.id}" aria-label="Delete event">${classIcon("x")}</button>
                    </div>
                </li>
            `;
        }).join("")}</ul>`
        : `<p class="empty">No activities yet. Add an event to your calendar.</p>`;

    panel.innerHTML = `
        <div class="panel-head">
            <h3>Upcoming activities</h3>
        </div>
        <p class="hint">Your meetings, events and deadlines.</p>
        ${list}
    `;
}
