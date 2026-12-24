// events.js: the event calendar. Accounts with the events.manage permission, and students given access, can add events.

// Kinds of event, month names and weekday codes (WEEKDAYS is also used by other pages).
const EVENT_KINDS = ["Event", "Club Day", "Holiday"];
const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The month on screen, and whether this user may add events.
let calYear = 0;
let calMonth = 0;
let canManageEvents = false;
// The event a notification wants opened, by id.
let pendingEventOpen = "";

// Two-digit number, e.g. 7 becomes "07".
function pad(number) {
    return String(number).padStart(2, "0");
}

// CSS class for an event kind (sets its colour).
function kindClass(kind) {
    if (kind === "Club Day") {
        return "club";
    }
    return kind === "Holiday" ? "holiday" : "";
}

// Time text for an event, or "All day".
function eventTime(item) {
    if (!item.start_time) {
        return "All day";
    }
    return time12(item.start_time) + (item.end_time ? " to " + time12(item.end_time) : "");
}

// Draws the calendar page: the month on the left; the add-event form (when allowed) and the month's list on the right.
async function renderCalendar() {
    const content = document.getElementById("main-content");
    const teacher = currentRole === "teacher";
    const now = new Date();

    calYear = now.getFullYear();
    calMonth = now.getMonth();

    // The same rule the database applies: the permission, or access given by a teacher.
    const { data: allowed } = await supabaseClient.rpc("can_manage_events");
    canManageEvents = Boolean(allowed);
    const wanted = pendingEventOpen;
    pendingEventOpen = "";
    if (wanted) {
        const { data } = await supabaseClient.from("events").select("event_date").eq("id", wanted).maybeSingle();
        if (data) {
            calYear = Number(data.event_date.slice(0, 4));
            calMonth = Number(data.event_date.slice(5, 7)) - 1;
        } else {
            toast("That event is no longer on the calendar.", "info");
        }
    }
    if (currentPage !== "calendar") {
        return;
    }

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>Event Calendar</h2>
                <p>${canManageEvents
                    ? "Add events, club days and holidays. Booking a room marks it as occupied on the campus map."
                    : "See upcoming school events, club days and holidays."}</p>
            </div>
            ${teacher && canManageEvents ? `<button type="button" class="ghost" id="cal-access"><svg class="ico" aria-hidden="true"><use href="#i-users"/></svg>Student access</button>` : ""}
        </div>

        <div class="split split-cal">
        <section class="panel split-pane" aria-labelledby="cal-title">
        <div class="cal-head">
            <button type="button" class="ghost" id="cal-prev">Previous</button>
            <h3 id="cal-title"></h3>
            <button type="button" class="ghost" id="cal-next">Next</button>
        </div>
        <div id="cal-grid" class="cal-fit"></div>
        <ul class="legend" aria-label="Event types">
            ${EVENT_KINDS.map(function (k) {
                return `<li><span class="legend-dot cal-tone ${kindClass(k)}" aria-hidden="true"></span>${safe(k)}</li>`;
            }).join("")}
        </ul>

        </section>
        <section class="panel split-pane">
        <div class="split-scroll" tabindex="0" role="region" aria-label="Add an event and this month's events">
        ${canManageEvents ? `
        <h3>Add an Event</h3>
        <form id="event-form" class="grid-form">
            <input type="text" id="ev-title" placeholder="Title or club name" required>
            <label>Type <select id="ev-kind">${EVENT_KINDS.map(function (k) { return `<option>${k}</option>`; }).join("")}</select></label>
            <label>Date <input type="date" id="ev-date" required></label>
            <label>Start <input type="time" id="ev-start"></label>
            <label>End <input type="time" id="ev-end"></label>
            <label>Room <select id="ev-room"></select></label>
            <input type="text" id="ev-location" placeholder="Location or venue (optional)" maxlength="120">
            <label>Student audience
                <select id="ev-audience">${AUDIENCES.map(function (a) { return `<option value="${a[0]}">${a[1]}</option>`; }).join("")}</select>
            </label>
            <textarea id="ev-details" placeholder="Description"></textarea>
            <button type="submit">Add event</button>
        </form>
        <p id="event-status" class="status"></p>
        ` : ""}

        <div class="panel-head">
            <h3>This month</h3>
            <select id="ev-filter" aria-label="Filter by type">
                <option value="">All types</option>
                ${EVENT_KINDS.map(function (k) { return `<option>${k}</option>`; }).join("")}
            </select>
        </div>
        <div id="event-list" aria-busy="true">${classSkeleton("rows", 4)}</div>
        </div>
        </section>
        </div>
    `;

    document.getElementById("cal-prev").addEventListener("click", function () { moveMonth(-1); });
    document.getElementById("cal-next").addEventListener("click", function () { moveMonth(1); });
    document.getElementById("ev-filter").addEventListener("change", loadMonthEvents);

    const access = document.getElementById("cal-access");
    if (access) {
        access.addEventListener("click", openEventAccess);
    }

    loadMonthEvents().then(function () { openEvent(wanted); });

    if (canManageEvents) {
        document.getElementById("event-form").addEventListener("submit", addEvent);
        const rooms = await getRooms();
        const pick = document.getElementById("ev-room");
        if (pick) {
            pick.innerHTML = `<option value="">No room needed</option>` + roomOptions(rooms);
        }
    }
}

// Teacher: the dialog for letting a student add events.
function openEventAccess() {
    const dialog = openAppDialog("Student access to events", `
        <p class="hint">Give a student, such as a class officer, permission to add events. They can only remove events they added.</p>
        <form id="delegate-form" class="grid-form">
            <input type="email" id="delegate-email" placeholder="Account email" required>
            <button type="submit">Grant access</button>
        </form>
        <p id="delegate-status" class="status"></p>
        <div id="delegate-list"></div>`, "lg");
    dialog.querySelector("#delegate-form").addEventListener("submit", grantAccess);
    loadDelegates();
}

// Goes to the previous (-1) or next (+1) month.
function moveMonth(step) {
    calMonth += step;

    if (calMonth < 0) {
        calMonth = 11;
        calYear -= 1;
    } else if (calMonth > 11) {
        calMonth = 0;
        calYear += 1;
    }

    loadMonthEvents();
}

// Loads the events of the month on screen and draws them.
async function loadMonthEvents() {
    const lastDay = new Date(calYear, calMonth + 1, 0).getDate();
    const first = calYear + "-" + pad(calMonth + 1) + "-01";
    const last = calYear + "-" + pad(calMonth + 1) + "-" + pad(lastDay);

    const shownMonth = MONTH_NAMES[calMonth] + " " + calYear;
    document.getElementById("cal-title").textContent = shownMonth;

    const { data, error } = await supabaseClient
        .from("events")
        .select("*, rooms(name, building)")
        .gte("event_date", first)
        .lte("event_date", last)
        .order("event_date", { ascending: true })
        .order("start_time", { ascending: true });

    // Another page or month was opened while loading.
    const title = document.getElementById("cal-title");
    if (!title || title.textContent !== shownMonth) {
        return;
    }

    if (error) {
        const list = document.getElementById("event-list");
        list.setAttribute("aria-busy", "false");
        list.innerHTML = classState("error", "calendar", "Could not load events", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="loadMonthEvents()">Try again</button>`);
        return;
    }

    const labels = await personLabels(data.map(function (row) { return row.created_by; }));
    data.forEach(function (row) { row.postedBy = labels[row.created_by] || ""; });
    if (!title.isConnected || title.textContent !== shownMonth) {
        return;
    }

    calEvents = data;
    drawGrid(data, lastDay);
    drawEventList(data);
}

// Draws the month grid, with each day's events as small coloured chips and today highlighted.
function drawGrid(events, lastDay) {
    const offset = new Date(calYear, calMonth, 1).getDay();
    const today = new Date().toLocaleDateString("en-CA");
    let cells = WEEKDAYS.map(function (d) { return `<div class="cal-dow">${d}</div>`; }).join("");

    for (let i = 0; i < offset; i++) {
        cells += `<div class="cal-cell blank"></div>`;
    }

    for (let day = 1; day <= lastDay; day++) {
        const date = calYear + "-" + pad(calMonth + 1) + "-" + pad(day);
        // Two per day so the whole month fits the screen; the list beside it has every event.
        const onDay = events.filter(function (e) { return e.event_date === date; });
        const chips = onDay.slice(0, 2).map(function (e) {
            return `<span class="cal-chip ${kindClass(e.kind)}" title="${safeAttr(e.title)}">${safe(e.title)}</span>`;
        }).join("") + (onDay.length > 2 ? `<span class="cal-more">+${onDay.length - 2} more</span>` : "");

        // Each day is a button that opens its event, or the list to choose from when there are several. The count of new
        // events on it clears one event at a time, as each is opened.
        const badge = onDay.length ? noticeBadge(onDay.map(function (e) { return "event:" + e.id; }).join(" ")) : "";
        const label = classNiceDate(date) + (onDay.length ? ", " + onDay.length + (onDay.length === 1 ? " event" : " events") : ", no events");
        cells += `<button type="button" class="cal-cell${date === today ? " today" : ""}${onDay.length ? " has-events" : ""}" data-cal-day="${date}" aria-label="${safeAttr(label)}"><span class="cal-day">${day}</span>${badge}${chips}</button>`;
    }

    document.getElementById("cal-grid").innerHTML = `<div class="cal-grid">${cells}</div>`;
}

// The events of the month on screen, for the day dialog.
let calEvents = [];

// Opens a day: its event, or the list to choose from when there are several.
function openCalendarDay(date) {
    const onDay = calEvents.filter(function (e) { return e.event_date === date; });
    if (onDay.length === 1) {
        openEvent(onDay[0].id);
        return;
    }
    openAppDialog(new Date(date + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
        onDay.length ? `<ul class="event-picks">${onDay.map(function (e) {
            return `<li><button type="button" class="ghost" data-event-open="${safeAttr(e.id)}"><span class="legend-dot cal-tone ${kindClass(e.kind)}" aria-hidden="true"></span>
                <span><strong>${safe(e.title)}</strong><small>${safe(e.kind)} · ${eventTime(e)}</small></span>${noticeBadge("event:" + e.id)}</button></li>`;
        }).join("")}</ul>` : `<p class="empty">No events on this date.</p>`);
}

// Opens one event of the month on screen with everything about it, which marks its notice as read.
function openEvent(id) {
    const e = calEvents.find(function (row) { return row.id === id; });
    if (!e) {
        return;
    }
    const when = function (iso) {
        return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    };
    const place = [e.rooms ? roomLabel(e.rooms) : "", e.location ? safe(e.location) : ""].filter(Boolean).join(" · ");
    const text = [e.description, e.details].filter(Boolean).join("\n\n");
    openAppDialog(e.title, `
        <span class="badge cal-tone ${kindClass(e.kind)}">${safe(e.kind)}</span>
        ${text ? `<p class="feed-full">${safe(text)}</p>` : `<p class="hint">No description.</p>`}
        <dl class="ws-facts">
            <div><dt>Date</dt><dd>${classNiceDate(e.event_date)}</dd></div>
            <div><dt>Time</dt><dd>${eventTime(e)}</dd></div>
            ${place ? `<div><dt>Location</dt><dd>${place}</dd></div>` : ""}
            <div><dt>Audience</dt><dd>${safe(audienceLabel(e.audience))}</dd></div>
            <div><dt>Posted by</dt><dd>${safe(e.postedBy || "School staff")}</dd></div>
            <div><dt>Uploaded</dt><dd>${when(e.created_at)}</dd></div>
            ${e.updated_at && e.updated_at !== e.created_at ? `<div><dt>Last changed</dt><dd>${when(e.updated_at)}</dd></div>` : ""}
        </dl>`, "lg");
    ackNotices("event:" + id);
}

document.addEventListener("click", function (event) {
    if (currentPage !== "calendar") {
        return;
    }
    const day = event.target.closest("[data-cal-day]");
    const open = event.target.closest("[data-event-open]");
    if (day) {
        openCalendarDay(day.dataset.calDay);
    } else if (open) {
        openEvent(open.dataset.eventOpen);
    }
});

// Lists the month's events beside the grid.
function drawEventList(events) {
    const filter = document.getElementById("ev-filter").value;
    const shown = filter ? events.filter(function (e) { return e.kind === filter; }) : events;

    const rows = shown.map(function (row) {
        const canRemove = currentRole === "teacher" || row.created_by === currentUserId;
        return `
            <li class="event-item">
                <div>
                    <button type="button" class="feed-open" data-event-open="${safeAttr(row.id)}">${safe(row.title)}</button> ${noticeBadge("event:" + row.id)}
                    <p class="feed-meta">${classNiceDate(row.event_date)} · ${eventTime(row)}${row.rooms ? " · " + roomLabel(row.rooms) : ""}</p>
                    ${row.details ? `<p class="event-details">${safe(row.details)}</p>` : ""}
                    <p class="hint"><span class="legend-dot cal-tone ${kindClass(row.kind)}" aria-hidden="true"></span>${safe(row.kind)}${row.audience && row.audience !== "all" ? " · " + safe(audienceLabel(row.audience)) : ""}${row.postedBy ? " · " + safe(row.postedBy) : ""}</p>
                </div>
                ${canManageEvents && canRemove ? `<button type="button" class="icon-btn remove" data-evdel="${row.id}" aria-label="Remove ${safeAttr(row.title)}" title="Remove">${classIcon("trash")}</button>` : ""}
            </li>`;
    });

    const list = document.getElementById("event-list");
    list.setAttribute("aria-busy", "false");
    list.innerHTML = rows.length
        ? `<ul class="event-items">${rows.join("")}</ul>`
        : filter ? `<p class="empty">No events of this type this month.</p>`
        : classState("empty", "calendar", "No events this month", "Events for this month will be listed here.",
            canManageEvents ? `<button type="button" class="ghost" onclick="document.getElementById('ev-title').focus()">Add an event</button>` : "");
}

// Adds an event from the form.
async function addEvent(event) {
    event.preventDefault();

    const entry = {
        title: field("ev-title"),
        kind: field("ev-kind"),
        event_date: field("ev-date"),
        start_time: field("ev-start") || null,
        end_time: field("ev-end") || null,
        room_id: field("ev-room") || null,
        details: field("ev-details"),
        location: field("ev-location") || null,
        audience: AUDIENCES.some(function (a) { return a[0] === field("ev-audience"); }) ? field("ev-audience") : "all",
        created_by: currentUserId
    };

    if (entry.start_time && entry.end_time && entry.end_time <= entry.start_time) {
        showStatus("event-status", "The end time must be after the start time.", true);
        return;
    }

    if (entry.room_id) {
        if (!entry.start_time || !entry.end_time) {
            showStatus("event-status", "Set a start and end time to book a room.", true);
            return;
        }

        const { data: rooms, error: checkError } = await supabaseClient.rpc("room_availability", {
            p_date: entry.event_date,
            p_start: entry.start_time,
            p_end: entry.end_time
        });

        if (checkError) {
            showStatus("event-status", "Could not check the room. Please try again.", true);
            return;
        }

        const chosen = rooms.find(function (room) {
            return room.room_id === entry.room_id;
        });

        if (!chosen) {
            showStatus("event-status", "That room is not open for booking.", true);
            return;
        }

        if (!chosen.is_free) {
            showStatus("event-status", chosen.name + " is already occupied at that time.", true);
            return;
        }
    }

    const { error } = await supabaseClient.from("events").insert(entry);

    if (error) {
        showStatus("event-status", "Could not add the event. Please try again.", true);
        return;
    }

    document.getElementById("event-form").reset();
    showStatus("event-status", "Event added.", false);
    loadMonthEvents();
}

// Teacher: lets a student add events (grant_event_access database function).
async function grantAccess(event) {
    event.preventDefault();

    const { data, error } = await supabaseClient.rpc("grant_event_access", {
        p_email: field("delegate-email")
    });

    if (error) {
        showStatus("delegate-status", error.message, true);
        return;
    }

    document.getElementById("delegate-form").reset();
    showStatus("delegate-status", data + " can now add events.", false);
    loadDelegates();
}

// Teacher: lists students who may add events.
async function loadDelegates() {
    const list = document.getElementById("delegate-list");
    const { data, error } = await supabaseClient.rpc("event_manager_list");

    if (error) {
        list.innerHTML = `<p class="empty">Could not load the list. <button type="button" class="ghost" onclick="loadDelegates()">Try again</button></p>`;
        return;
    }

    const rows = data.map(function (row) {
        return `
            <tr>
                <td>${safe(row.full_name)}</td>
                <td>${safe(row.role)}</td>
                <td><button class="danger" data-evrevoke="${row.user_id}">Remove access</button></td>
            </tr>
        `;
    });

    list.innerHTML = buildTable(["Name", "Role", ""], rows);
}

// Draws the next few events into an element (used by the dashboard).
async function loadUpcomingEvents(targetId) {
    const box = document.getElementById(targetId);
    const today = new Date().toLocaleDateString("en-CA");

    const { data, error } = await supabaseClient
        .from("events")
        .select("*, rooms(name, building)")
        .gte("event_date", today)
        .order("event_date", { ascending: true })
        .order("start_time", { ascending: true })
        .limit(8);

    if (error) {
        box.innerHTML = `<p class="empty">Could not load events.</p>`;
        return;
    }

    const rows = data.map(function (row) {
        return `
            <tr>
                <td>${row.event_date}</td>
                <td>${eventTime(row)}</td>
                <td>${safe(row.title)}</td>
                <td>${row.kind}</td>
                <td>${row.rooms ? roomLabel(row.rooms) : ""}</td>
            </tr>
        `;
    });

    box.innerHTML = buildTable(["Date", "Time", "Event", "Type", "Room"], rows);
}

// Remove an event (data-evdel) or take back a student's access (data-evrevoke).
document.addEventListener("click", async function (event) {
    const remove = event.target.closest("[data-evdel]");

    if (remove) {
        if (!await askConfirm("Remove this event?")) {
            return;
        }

        const { error } = await supabaseClient.from("events").delete().eq("id", remove.dataset.evdel);

        if (error) {
            toast("Could not remove the event. Please try again.");
            return;
        }

        loadMonthEvents();
        return;
    }

    const revoke = event.target.closest("[data-evrevoke]");

    if (revoke) {
        if (!await askConfirm("Remove this person's access to add events?")) {
            return;
        }

        const { error } = await supabaseClient
            .from("event_managers")
            .delete()
            .eq("user_id", revoke.dataset.evrevoke);

        if (error) {
            toast("Could not remove access. Please try again.");
            return;
        }

        loadDelegates();
    }
});
