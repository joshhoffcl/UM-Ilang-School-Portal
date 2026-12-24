// schedule-changes.js: schedule changes (suspensions and time changes) and today's adjusted timetable.

// The kinds of change that can be posted. A time change is a notice with a title ("Shortened Class Schedule").
// Older rows can also be a "Room change", or a time change of one class with its new times; those keep working.
const CHANGE_KINDS = ["Suspension", "Time change"];

// Each section's level ("JHS" or "SHS"), so staff views apply a suspension for one level to the right classes.
let sectionLevels = null;
async function loadSectionLevels() {
    if (!sectionLevels && currentRole === "teacher") {
        const { data } = await supabaseClient.rpc("section_options");
        sectionLevels = data && Object.fromEntries(data.map(function (c) { return [c.name, c.school_level]; }));
    }
}

// Whether a suspension covers a scheduled class. Students are only ever sent the ones for their own level.
function suspends(change, row) {
    return change.kind === "Suspension" &&
        suspensionCovers(change, row, currentRole === "teacher" ? (sectionLevels || {})[row.section] : change.audience);
}

// Finds the change that applies to a scheduled class: a suspension wins, otherwise the newest room or time change.
// Call loadSectionLevels first.
function activeChange(row, changes) {
    const latest = changes.slice().sort(function (a, b) {
        return b.created_at.localeCompare(a.created_at);
    });

    const suspension = latest.find(function (c) { return suspends(c, row); });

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
        supabaseClient.from("active_schedules").select("*, rooms(name, building)").eq("day", day),
        supabaseClient.from("schedule_changes").select("*, rooms(name, building)").eq("change_date", today),
        loadSectionLevels()
    ]);

    if (results[0].error) {
        return { classes: null, closed: null, closures: [], changesFailed: false };
    }

    const changes = results[1].data || [];
    // To staff, a suspension for one level is not the whole school.
    const closures = changes.filter(function (c) {
        return c.kind === "Suspension" && !c.schedule_id && !c.section && (currentRole !== "teacher" || c.audience === "all");
    })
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
        : row.section ? "All of " + row.section
        : row.audience && row.audience !== "all" ? audienceLabel(row.audience) : "Whole school";
}

function changeWhen(row) {
    return classNiceDate(row.change_date);
}

function changeDetail(row) {
    if (row.kind === "Room change") {
        return "Moved to " + (row.rooms ? row.rooms.name + (row.rooms.building ? " (" + row.rooms.building + ")" : "") : "a room to be announced");
    }
    if (row.title) {
        return row.title;
    }
    return row.kind === "Time change" ? "New time " + time12(row.new_start) + " to " + time12(row.new_end) : "No class";
}

// The schedule change fields of the Make a post dialog (post-dialog.js); startChangeForm brings them to life.
// Students post only for their own section, so recipients are a choice for staff.
function changeFieldsHtml() {
    return `
        <label>Change <select id="chg-kind">${CHANGE_KINDS.map(function (k) { return `<option>${k}</option>`; }).join("")}</select></label>
        <div class="post-row" data-chg="Suspension">
            <label>Date <input type="date" id="chg-date" value="${schoolNow().date}" min="${schoolNow().date}" required></label>
            <label>Applies to <select id="chg-target"></select></label>
        </div>
        <label>Linked event <select id="chg-event"></select></label>
        <p class="hint" data-chg="Time change">The change is dated on the linked event's day, or today when there is no event.</p>
        <label data-chg="Time change">Title <input type="text" id="chg-title" maxlength="140" placeholder="Shortened Class Schedule"></label>
        <label>Reason <input type="text" id="chg-reason" maxlength="200"></label>
        ${currentRole === "teacher" ? `
        <label id="chg-audience-wrap">Recipients
            <select id="chg-audience">
                <option value="all">Everyone</option>
                <option value="JHS">Junior High School</option>
                <option value="SHS">Senior High School</option>
            </select>
        </label>` : ""}`;
}

function startChangeForm() {
    document.getElementById("chg-date").addEventListener("change", refreshChangeForm);
    document.getElementById("chg-kind").addEventListener("change", refreshChangeForm);
    document.getElementById("chg-target").addEventListener("change", showChangeRecipients);
    refreshChangeForm();
}

// Recipients are chosen for a time change or a whole-school suspension; one section or class already says who.
function showChangeRecipients() {
    const wrap = document.getElementById("chg-audience-wrap");
    if (wrap) {
        wrap.hidden = field("chg-kind") === "Suspension" && field("chg-target") !== "all";
    }
}

// Refreshes the change form for the chosen kind and date: what it can apply to, and the events it can be linked to.
async function refreshChangeForm() {
    const kind = field("chg-kind");
    const date = field("chg-date");
    const suspension = kind === "Suspension";
    document.querySelectorAll("[data-chg]").forEach(function (part) { part.hidden = part.dataset.chg !== kind; });
    showChangeRecipients();
    if (suspension && !date) {
        return;
    }

    // Row level security gives a student their own section's classes only.
    const events = supabaseClient.from("events").select("id, title, event_date").order("event_date").limit(100);
    const [{ data }, { data: eventRows }] = await Promise.all([
        suspension
            ? supabaseClient.from("active_schedules").select("id, subject, section, start_time")
                .eq("day", WEEKDAYS[new Date(date + "T00:00:00").getDay()]).order("start_time")
            : { data: [] },
        suspension ? events.eq("event_date", date) : events.gte("event_date", schoolNow().date)
    ]);

    // The dialog was closed, or the date or kind was changed again while loading.
    if (!document.getElementById("chg-target") || field("chg-date") !== date || field("chg-kind") !== kind) {
        return;
    }

    if (suspension) {
        const sections = Array.from(new Set((data || []).map(function (s) { return s.section; })));
        document.getElementById("chg-target").innerHTML =
            (currentRole === "teacher" ? `<option value="all">Whole school or one level</option>` : "") +
            sections.map(function (s) { return `<option value="section:${safeAttr(s)}">All of ${safe(s)}</option>`; }).join("") +
            (data || []).map(function (s) {
                return `<option value="class:${s.id}">${safe(s.subject)} (${safe(s.section)}) ${time12(s.start_time)}</option>`;
            }).join("") || `<option value="">No classes on that day</option>`;
        showChangeRecipients();
    }

    document.getElementById("chg-event").innerHTML = `<option value="">No linked event</option>` +
        (eventRows || []).map(function (e) {
            return `<option value="${e.id}" data-date="${e.event_date}">${safe(e.title)}${suspension ? "" : " (" + classNiceDate(e.event_date) + ")"}</option>`;
        }).join("");
}

// Saves a schedule change from the form, with the images and files chosen in it (files: a postFilePicker).
// Returns an error message, or "" when it was saved.
async function saveChange(files) {
    const suspension = field("chg-kind") === "Suspension";
    const target = suspension ? field("chg-target") : "";
    const linked = document.getElementById("chg-event").selectedOptions[0];
    const entry = {
        kind: field("chg-kind"),
        title: suspension ? null : field("chg-title"),
        change_date: suspension ? field("chg-date") : (linked && linked.dataset.date) || schoolNow().date,
        section: null,
        schedule_id: null,
        audience: "all",
        reason: field("chg-reason"),
        event_id: field("chg-event") || null,
        created_by: currentUserId,
        author_name: currentProfile.full_name
    };

    if (!entry.change_date) {
        return "Choose a date.";
    }
    if (suspension && !target) {
        return "There is nothing to change on that day.";
    }
    if (!suspension && !entry.title) {
        return "Enter a title, for example Shortened Class Schedule.";
    }

    if (target.indexOf("section:") === 0) {
        entry.section = target.slice(8);
    } else if (target.indexOf("class:") === 0) {
        entry.schedule_id = target.slice(6);
    } else if (currentRole === "teacher") {
        entry.audience = field("chg-audience");
    } else {
        entry.section = currentProfile.section;
    }

    entry.attachments = await files.upload();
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
