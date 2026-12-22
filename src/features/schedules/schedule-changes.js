// schedule-changes.js: schedule changes (suspensions, room changes, time changes) and today's adjusted timetable.

// The kinds of change that can be posted.
const CHANGE_KINDS = ["Suspension", "Room change", "Time change"];

// Classes shown in the change form for the chosen date.
let changeSchedules = [];

// Finds the change that applies to a scheduled class: a suspension wins, otherwise the newest room or time change.
function activeChange(row, changes) {
    const latest = changes.slice().sort(function (a, b) {
        return b.created_at.localeCompare(a.created_at);
    });

    const suspension = latest.find(function (c) {
        return c.kind === "Suspension" && (c.schedule_id === row.id || (!c.schedule_id && (!c.section || c.section === row.section)));
    });

    const edit = latest.find(function (c) {
        return c.schedule_id === row.id && c.kind !== "Suspension";
    });

    return {
        suspension: suspension || null,
        edit: edit || null,
        start: edit && edit.new_start ? edit.new_start : row.start_time,
        end: edit && edit.new_end ? edit.new_end : row.end_time,
        room: edit && edit.rooms ? edit.rooms : row.rooms
    };
}

// True for the classes a user has: teachers can read every class, so only their own count (by account; older rows only have the name).
function isOwnClass(row) {
    return currentRole !== "teacher" || (row.teacher_id ? row.teacher_id === currentUserId : row.teacher_name === currentProfile.full_name);
}

// One line about today's change to a class, for the dashboard's sentence. "" when nothing changed.
function changeNote(row, state) {
    if (state.suspension) {
        return row.subject + " is suspended today";
    }
    if (!state.edit) {
        return "";
    }
    return state.edit.kind === "Time change" ? row.subject + " now starts at " + time12(state.start)
        : state.edit.rooms ? row.subject + " is now in " + state.edit.rooms.name
        : row.subject + " has a new room, to be announced";
}

// The user's own classes today, with any changes applied, for the dashboard. classes is null when they could not be
// loaded; closed is the reason ("" if none was given) when the whole school is suspended, otherwise null.
async function loadTodaySchedule() {
    const { date: today, day } = schoolNow();

    const results = await Promise.all([
        supabaseClient.from("schedules").select("*, rooms(name, building)").eq("day", day),
        supabaseClient.from("schedule_changes").select("*, rooms(name, building)").eq("change_date", today)
    ]);

    if (results[0].error) {
        return { classes: null, closed: null, closures: [], changesFailed: false };
    }

    const changes = results[1].data || [];
    const closures = changes.filter(function (c) { return c.kind === "Suspension" && !c.schedule_id && !c.section; })
        .map(function (c) { return c.reason || ""; });

    return {
        closures: closures,
        closed: closures.length ? closures[0] : null,
        changesFailed: Boolean(results[1].error),
        classes: results[0].data.filter(isOwnClass).map(function (row) {
            const state = activeChange(row, changes);
            return {
                id: row.id, subject: row.subject, section: row.section, room: state.room,
                start_time: state.start, end_time: state.end,
                suspended: Boolean(state.suspension), reason: state.suspension ? state.suspension.reason || "" : "",
                changed: Boolean(state.edit), note: changeNote(row, state)
            };
        }).sort(function (a, b) { return a.start_time.localeCompare(b.start_time); })
    };
}

// What a change applies to, when it happens and what it does, as plain text.
function changeTarget(row) {
    return row.schedules ? row.schedules.subject + " (" + row.schedules.section + ")"
        : row.section ? "All of " + row.section : "Whole school";
}

function changeWhen(row) {
    return classNiceDate(row.change_date);
}

function changeDetail(row) {
    if (row.kind === "Room change") {
        return "Moved to " + (row.rooms ? row.rooms.name + (row.rooms.building ? " (" + row.rooms.building + ")" : "") : "a room to be announced");
    }
    return row.kind === "Time change" ? "New time " + time12(row.new_start) + " to " + time12(row.new_end) : "No class";
}

// The schedule change fields of the Make a post dialog (post-dialog.js); startChangeForm brings them to life.
function changeFieldsHtml() {
    return `
        <div class="post-row">
            <label>Date <input type="date" id="chg-date" value="${schoolNow().date}" min="${schoolNow().date}" required></label>
            <label>Change <select id="chg-kind">${CHANGE_KINDS.map(function (k) { return `<option>${k}</option>`; }).join("")}</select></label>
        </div>
        <label>Applies to <select id="chg-target"></select></label>
        <label id="chg-room-wrap" hidden>New room <select id="chg-room"></select></label>
        <div class="post-row" id="chg-time-wrap" hidden>
            <label>New start <input type="time" id="chg-start"></label>
            <label>New end <input type="time" id="chg-end"></label>
        </div>
        <label>Linked event <select id="chg-event"></select></label>
        <label>Reason <input type="text" id="chg-reason" maxlength="200"></label>`;
}

async function startChangeForm() {
    document.getElementById("chg-date").addEventListener("change", refreshChangeForm);
    document.getElementById("chg-kind").addEventListener("change", refreshChangeForm);
    refreshChangeForm();
    const rooms = await getRooms();
    const box = document.getElementById("chg-room");
    if (box) {
        box.innerHTML = roomOptions(rooms.filter(function (r) { return currentRole === "teacher" || r.student_visible; }));
    }
}

// Refreshes the change form's class list for the chosen date and kind of change.
async function refreshChangeForm() {
    const date = field("chg-date");
    const kind = field("chg-kind");
    const teacher = currentRole === "teacher";
    const kindFields = function () {
        document.getElementById("chg-room-wrap").hidden = kind !== "Room change";
        document.getElementById("chg-time-wrap").hidden = kind !== "Time change";
    };
    kindFields();
    if (!date) {
        return;
    }

    // Row level security gives a student their own section's classes only.
    const [{ data }, { data: events }] = await Promise.all([
        supabaseClient
            .from("schedules")
            .select("id, subject, section, start_time, end_time")
            .eq("day", WEEKDAYS[new Date(date + "T00:00:00").getDay()])
            .order("start_time"),
        supabaseClient.from("events").select("id, title").eq("event_date", date)
    ]);

    // The dialog was closed, or the date or kind was changed again while loading.
    if (!document.getElementById("chg-target") || field("chg-date") !== date || field("chg-kind") !== kind) {
        return;
    }

    changeSchedules = data || [];

    let options = "";

    if (kind === "Suspension") {
        options += teacher ? `<option value="all">Whole school</option>` : "";

        const sections = changeSchedules.map(function (s) { return s.section; }).filter(function (value, index, list) {
            return list.indexOf(value) === index;
        });

        sections.forEach(function (section) {
            options += `<option value="section:${safeAttr(section)}">All of ${safe(section)}</option>`;
        });
    }

    options += changeSchedules.map(function (s) {
        return `<option value="class:${s.id}">${safe(s.subject)} (${safe(s.section)}) ${time12(s.start_time)}</option>`;
    }).join("");

    document.getElementById("chg-target").innerHTML = options || `<option value="">No classes on that day</option>`;

    document.getElementById("chg-event").innerHTML =
        `<option value="">No linked event</option>` +
        (events || []).map(function (e) { return `<option value="${e.id}">${safe(e.title)}</option>`; }).join("");
}

// Saves a schedule change from the form. Returns an error message, or "" when it was saved.
async function saveChange() {
    const kind = field("chg-kind");
    const target = field("chg-target");

    if (!field("chg-date")) {
        return "Choose a date.";
    }
    if (!target) {
        return "There is nothing to change on that day.";
    }

    const entry = {
        change_date: field("chg-date"),
        kind: kind,
        section: null,
        schedule_id: null,
        new_room_id: null,
        new_start: null,
        new_end: null,
        reason: field("chg-reason"),
        event_id: field("chg-event") || null,
        created_by: currentUserId,
        author_name: currentProfile.full_name
    };

    if (target.indexOf("section:") === 0) {
        entry.section = target.slice(8);
    } else if (target.indexOf("class:") === 0) {
        entry.schedule_id = target.slice(6);
    }

    if (kind === "Room change") {
        entry.new_room_id = field("chg-room");
        const scheduled = changeSchedules.find(function (s) { return s.id === entry.schedule_id; });

        const { data: rooms, error: checkError } = await supabaseClient.rpc("room_availability", {
            p_date: entry.change_date,
            p_start: shortTime(scheduled.start_time),
            p_end: shortTime(scheduled.end_time)
        });

        if (checkError) {
            return "Could not check the room. Please try again.";
        }

        const chosen = rooms.find(function (room) { return room.room_id === entry.new_room_id; });

        if (!chosen || !chosen.is_free) {
            return "That room is occupied at the class time. Pick another room.";
        }
    }

    if (kind === "Time change") {
        entry.new_start = field("chg-start");
        entry.new_end = field("chg-end");

        if (!entry.new_start || !entry.new_end || entry.new_end <= entry.new_start) {
            return "Set a new start time and an end time after it.";
        }
    }

    const { error } = await supabaseClient.from("schedule_changes").insert(entry);

    return error ? "Could not save the change. Please try again." : "";
}

// Loads and draws the list of upcoming schedule changes.
async function loadChangeList(targetId) {
    const box = document.getElementById(targetId);

    if (!box) {
        return;
    }

    const today = new Date().toLocaleDateString("en-CA");

    const { data, error } = await supabaseClient
        .from("schedule_changes")
        .select("*, schedules(subject, section), rooms(name, building), events(title)")
        .gte("change_date", today)
        .order("change_date", { ascending: true })
        .order("created_at", { ascending: false });

    if (error) {
        box.innerHTML = `<p class="empty">Could not load schedule changes.</p>`;
        return;
    }

    box.innerHTML = changeTable(data);
}

// The table of schedule changes (also on My Schedule, for the user's own classes).
function changeTable(data) {
    if (data.length === 0) {
        return `<p class="empty">No upcoming schedule changes.</p>`;
    }

    const rows = data.map(function (row) {
        return `
            <tr>
                <td>${changeWhen(row)}</td>
                <td><span class="badge ${row.kind === "Suspension" ? "rejected" : "new"}">${row.kind}</span></td>
                <td>${safe(changeTarget(row))}</td>
                <td>${safe(changeDetail(row))}</td>
                <td>${safe(row.reason)}</td>
                <td>${row.events ? safe(row.events.title) : ""}</td>
            </tr>
        `;
    });

    return buildTable(["Date", "Type", "Applies to", "Details", "Reason", "Event"], rows);
}
