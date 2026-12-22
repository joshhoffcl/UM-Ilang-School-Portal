// my-schedule.js: the My Schedule page. One day at a time: the user's classes (from schedules) merged with their own
// calendar events (from the personal calendar, personal-calendar.js), in time order, plus what is on right now.
// Students see their section's classes (row level security limits schedules to my_section()); teachers see only
// the classes assigned to them. Personal events are read where they are kept, never copied, so nothing duplicates.
// Times are the school's clock (logic.js schoolNow, Asia/Manila), whatever time zone the device is set to.

const MS_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
let msDate = "";
let msRows = null;   // this user's class rows (all days), null until loaded
let msChanges = [];  // suspensions, room changes and time changes (schedule-changes.js), all dates
let msError = "";    // what could not be loaded, shown above the day
let msFailed = false; // true when the classes themselves could not be loaded
let msTimer = 0;

// "2026-12-18" plus n days, as a date string (in UTC, so no device time zone shifts the day).
function msAddDays(date, n) {
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

function msWeekday(date) {
    return MS_DAYS[new Date(date + "T00:00:00Z").getUTCDay()];
}

function msLongDate(date) {
    return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

async function renderMySchedule() {
    const content = document.getElementById("main-content");
    msDate = schoolNow().date;
    msRows = null;

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>My Schedule</h2>
                <p id="ms-summary">Loading your schedule...</p>
            </div>
        </div>
        <div class="dash-grid">
        <div class="dash-col">
        <section class="panel">
            <div class="ms-bar">
                <div class="ms-nav" role="group" aria-label="Change day">
                    <button type="button" class="icon-btn" data-ms-step="-1" aria-label="Previous day"><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg></button>
                    <button type="button" class="ghost" data-ms-today>Today</button>
                    <button type="button" class="icon-btn" data-ms-step="1" aria-label="Next day"><svg class="ico" aria-hidden="true"><use href="#i-arrow"/></svg></button>
                </div>
                <h3 id="ms-title" tabindex="-1"></h3>
                <label class="ms-pick">Go to date <input type="date" id="ms-date"></label>
            </div>
            <div class="ms-week" id="ms-week" role="group" aria-label="This week"></div>
            <div id="ms-list" aria-busy="true">${classSkeleton("rows", 3)}</div>
        </section>
        <section class="panel class-week-panel">
            <div class="panel-head"><h3>Weekly schedule</h3></div>
            <div id="week-classes">${classSkeleton("rows", 3)}</div>
        </section>
        </div>
        <div class="dash-col">
            <section class="panel">
                <div class="panel-head"><h3>Right now</h3></div>
                <div class="schedule-now">
                    <div class="schedule-highlight">
                        <span class="crumb">Current class</span>
                        <div id="current-class"><p class="hint">Checking your schedule...</p></div>
                    </div>
                    <div class="schedule-highlight next">
                        <span class="crumb">Next class</span>
                        <div id="next-class"><p class="hint">Checking your schedule...</p></div>
                    </div>
                </div>
            </section>
            <section class="panel">
                <div class="panel-head"><h3>Today's classes</h3></div>
                <div id="today-classes">${classSkeleton("rows", 2)}</div>
            </section>
            <section class="panel">
                <div class="panel-head"><h3>Schedule changes</h3></div>
                <div id="ms-changes">${classSkeleton("rows", 2)}</div>
            </section>
            <section class="panel">
                <div class="panel-head"><h3>Exam rooms</h3></div>
                <div id="exam-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>
            <section class="panel" id="dashboard-calendar"></section>
        </div>
        </div>
    `;

    document.getElementById("ms-date").addEventListener("change", function (event) {
        if (isValidDateString(event.target.value)) {
            msGo(event.target.value);
        }
    });

    // Viewing only here; schedules are added on Class Schedules by staff with the schedules permission.
    loadExams("exam-list", false);
    renderCalendarPanel();

    const [{ data, error }, changes] = await Promise.all([
        supabaseClient.from("schedules").select("*, rooms(name, building)"),
        supabaseClient.from("schedule_changes").select("*, schedules(subject, section), rooms(name, building), events(title)")
    ]);
    if (currentPage !== "my-schedule") {
        return;
    }
    msChanges = changes.data || [];
    msFailed = Boolean(error);
    msError = error ? "Could not load your classes. Showing your own events only."
        : changes.error ? "Could not load schedule changes. Suspensions and room or time changes may be missing." : "";
    msRows = error ? [] : data.filter(isOwnClass);
    drawMySchedule();

    // Keep "Now" and the timeline's current-time marker fresh while the page is open.
    clearInterval(msTimer);
    msTimer = setInterval(function () {
        if (currentPage !== "my-schedule") {
            clearInterval(msTimer);
            return;
        }
        drawMySchedule(true);
    }, 60000);
}

function msGo(date) {
    msDate = date;
    drawMySchedule();
    document.getElementById("ms-title").focus({ preventScroll: true });
}

// The classes on a date with that date's changes applied (activeChange in schedule-changes.js).
function msClassesFor(date) {
    const day = msWeekday(date);
    const changes = msChanges.filter(function (c) { return c.change_date === date; });
    return (msRows || []).filter(function (row) { return row.day === day; }).map(function (row) {
        const state = activeChange(row, changes);
        return Object.assign({}, row, {
            start_time: state.start, end_time: state.end, rooms: state.room, suspension: state.suspension, changed: Boolean(state.edit)
        });
    });
}

// The day's items, classes and personal events together, in time order (all-day events first).
function msItemsFor(date) {
    const classes = msClassesFor(date).map(function (row) {
        return { kind: "class", start: shortTime(row.start_time), end: shortTime(row.end_time), row: row };
    });
    const events = loadPlannerEvents().filter(function (e) { return e.date === date; }).map(function (e) {
        return { kind: "event", start: e.time || "", end: "", row: e };
    });
    return classes.concat(events).sort(function (a, b) {
        return (a.start || "").localeCompare(b.start || "") || (a.kind === "class" ? -1 : 1);
    });
}

function drawMySchedule(quiet) {
    if (!document.getElementById("ms-list") || msRows === null) {
        return;
    }
    const now = schoolNow();
    const isToday = msDate === now.date;

    document.getElementById("ms-title").textContent = (isToday ? "Today, " : "") + msLongDate(msDate);
    // The minute-by-minute refresh leaves the date box and week buttons alone while they have the focus.
    const busy = function (id) { return quiet && document.getElementById(id).contains(document.activeElement); };
    if (!busy("ms-date")) {
        document.getElementById("ms-date").value = msDate;
    }

    // Week strip (Monday to Sunday of the chosen week), with the day's item count.
    const weekdayIndex = (new Date(msDate + "T00:00:00Z").getUTCDay() + 6) % 7;
    const monday = msAddDays(msDate, -weekdayIndex);
    const week = Array.from({ length: 7 }, function (_, i) {
        const date = msAddDays(monday, i);
        const count = msItemsFor(date).length;
        const on = date === msDate;
        return `
            <button type="button" class="ms-day${on ? " active" : ""}${date === now.date ? " is-today" : ""}" data-ms-go="${date}" aria-pressed="${on}"
                aria-label="${safeAttr(msLongDate(date) + (date === now.date ? ", today" : "") + ", " + count + (count === 1 ? " item" : " items"))}">
                <span>${MS_DAYS[(i + 1) % 7]}</span>
                <strong>${Number(date.slice(8))}</strong>
                <i aria-hidden="true">${count ? "•".repeat(Math.min(count, 3)) : ""}</i>
            </button>`;
    }).join("");
    if (!busy("ms-week")) {
        document.getElementById("ms-week").innerHTML = week;
    }

    drawMsBoxes(now);

    const list = document.getElementById("ms-list");
    list.setAttribute("aria-busy", "false");
    const items = msItemsFor(msDate);
    const notice = msError ? `<p class="status bad">${msError}</p>` : "";

    if (!items.length) {
        list.innerHTML = notice + `
            <div class="empty-state">
                <svg class="ico" aria-hidden="true"><use href="#i-cal-clock"/></svg>
                <strong>Nothing scheduled</strong>
                <span>${msWeekday(msDate) === "Sun" ? "No classes on Sundays." : "No classes or events on this day."} Add your own events from the calendar on the Dashboard.</span>
            </div>`;
        return;
    }

    list.innerHTML = notice + `<ol class="ms-timeline">${items.map(function (item) {
        const startMin = item.start ? timeMinutes(item.start) : null;
        const endMin = item.end ? timeMinutes(item.end) : null;
        const live = isToday && item.kind === "class" && !item.row.suspension && startMin <= now.minutes && now.minutes < endMin;
        const past = isToday && (endMin !== null ? endMin <= now.minutes : startMin !== null && startMin < now.minutes);
        const when = item.kind === "class"
            ? time12(item.start) + " to " + time12(item.end)
            : item.start ? time12(item.start) : "All day";
        const r = item.row;
        return `
            <li class="ms-item is-${item.kind}${live ? " is-live" : ""}${past && !live ? " is-past" : ""}">
                <time class="ms-when">${safe(when)}</time>
                <div class="ms-card">
                    ${item.kind === "class" ? `
                        <strong${r.suspension ? ` class="strike"` : ""}>${safe(r.subject)}</strong>
                        ${r.suspension ? `<span class="badge rejected">Suspended</span>${r.suspension.reason ? `<span class="hint">${safe(r.suspension.reason)}</span>` : ""}`
                            : r.changed ? `<span class="badge new">Changed</span>` : ""}
                        <span class="hint">${safe([currentRole === "teacher" ? r.section : r.teacher_name, r.rooms ? roomLabel(r.rooms) : ""].filter(Boolean).join(" · "))}</span>
                        ${live ? `<span class="badge new">Now</span>` : ""}`
                    : `
                        <strong>${safe(r.title)}</strong>
                        <span class="hint">Personal event${r.completed ? " · done" : ""}${r.description ? " · " + safe(r.description) : ""}</span>`}
                </div>
            </li>`;
    }).join("")}</ol>`;
}

// The boxes beside the day: right now, today, this week and the changes that affect this user's classes.
// All of them include room and time changes; suspended classes do not count as classes.
function drawMsBoxes(now) {
    const box = function (id) { return document.getElementById(id); };
    const running = function (date) {
        return msClassesFor(date).filter(function (row) { return !row.suspension; })
            .sort(function (a, b) { return a.start_time.localeCompare(b.start_time); });
    };

    if (msFailed) {
        ["current-class", "next-class", "today-classes", "week-classes", "ms-changes"].forEach(function (id) {
            box(id).innerHTML = `<p class="empty">Could not load the schedule.</p>`;
        });
        box("week-classes").innerHTML = classState("error", "clock", "Could not load your classes", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="renderMySchedule()">Try again</button>`);
        box("ms-summary").textContent = "Your classes could not be loaded.";
        return;
    }

    const today = running(now.date);
    const current = currentClass(today, now.minutes);
    box("current-class").innerHTML = current
        ? `<strong>${safe(current.subject)}</strong>${scheduleDetails(current)}<span class="schedule-pill now">In progress</span>`
        : `<p class="hint">You don't have a class right now.</p>`;

    let next = null;
    let away = 0;
    for (let i = 0; i < 7 && !next; i++) {
        next = running(msAddDays(now.date, i)).find(function (row) { return i > 0 || timeMinutes(row.start_time) > now.minutes; }) || null;
        away = i;
    }
    box("next-class").innerHTML = next
        ? `<strong>${safe(next.subject)}</strong>${scheduleDetails(next, SCHEDULE_DAY_NAMES[next.day])}
            <span class="schedule-pill">${away === 0 ? "Later today" : away === 1 ? "Tomorrow" : "In " + away + " days"}</span>`
        : `<p class="hint">No upcoming classes in the next 7 days.</p>`;

    const item = function (row, status, label) {
        return `
            <div class="schedule-item ${status}">
                <div>
                    <strong${row.suspension ? ` class="strike"` : ""}>${safe(row.subject)}</strong>
                    ${scheduleDetails(row)}
                </div>
                ${label ? `<span class="schedule-pill ${status === "current" ? "now" : ""}">${label}</span>` : ""}
            </div>`;
    };
    const changeLabel = function (row) { return row.suspension ? "Suspended" : row.changed ? "Changed" : ""; };

    const all = msClassesFor(now.date).sort(function (a, b) { return a.start_time.localeCompare(b.start_time); });
    box("today-classes").innerHTML = all.map(function (row) {
        if (row.suspension) {
            return item(row, "finished", "Suspended");
        }
        const status = row === current || (current && row.id === current.id) ? "current"
            : timeMinutes(row.start_time) > now.minutes ? "upcoming" : "finished";
        return item(row, status, { current: "Now", upcoming: "Upcoming", finished: "Finished" }[status]);
    }).join("") || `<p class="empty">No classes scheduled for today.</p>`;

    // This calendar week, Monday to Sunday.
    const monday = msAddDays(now.date, -((new Date(now.date + "T00:00:00Z").getUTCDay() + 6) % 7));
    let weekCount = 0;
    box("week-classes").innerHTML = SCHEDULE_WEEK.map(function (day, i) {
        const date = msAddDays(monday, i);
        const rows = msClassesFor(date).sort(function (a, b) { return a.start_time.localeCompare(b.start_time); });
        weekCount += rows.filter(function (row) { return !row.suspension; }).length;
        return rows.length ? `
            <div class="schedule-day ${date === now.date ? "today" : ""}">
                <h5>${SCHEDULE_DAY_NAMES[day]}</h5>
                ${rows.map(function (row) { return item(row, row.suspension ? "finished" : "", changeLabel(row)); }).join("")}
            </div>` : "";
    }).join("") || classState("empty", "clock", "No classes this week", "Your weekly schedule will appear here.");

    const changes = msChanges.filter(function (c) {
        return c.change_date >= now.date && (c.schedule_id
            ? msRows.some(function (row) { return row.id === c.schedule_id; })
            : !c.section || c.section === currentProfile.section || msRows.some(function (row) { return row.section === c.section; }));
    }).sort(function (a, b) { return a.change_date.localeCompare(b.change_date); });
    box("ms-changes").innerHTML = changes.map(function (c) {
        return `
            <div class="schedule-item">
                <div>
                    <strong>${safe(changeTarget(c))}</strong>
                    <p>${safe(changeWhen(c) + " · " + changeDetail(c))}</p>
                    ${c.reason ? `<p class="hint">${safe(c.reason)}</p>` : ""}
                </div>
                <span class="badge ${c.kind === "Suspension" ? "rejected" : "new"}">${safe(c.kind)}</span>
            </div>`;
    }).join("") || classState("empty", "swap", "No upcoming changes", "Suspensions and room or time changes for your classes will appear here.");

    box("ms-summary").textContent = weekSummary(today.length,
        today.filter(function (row) { return timeMinutes(row.end_time) > now.minutes; }).length, weekCount, changes.length);
}

document.addEventListener("click", function (event) {
    if (currentPage !== "my-schedule") {
        return;
    }
    const step = event.target.closest("[data-ms-step]");
    if (step) {
        msGo(msAddDays(msDate, Number(step.dataset.msStep)));
        return;
    }
    if (event.target.closest("[data-ms-today]")) {
        msGo(schoolNow().date);
        return;
    }
    const go = event.target.closest("[data-ms-go]");
    if (go) {
        msDate = go.dataset.msGo;
        drawMySchedule();
        const again = document.querySelector('[data-ms-go="' + msDate + '"]');
        if (again) {
            again.focus();
        }
    }
});
