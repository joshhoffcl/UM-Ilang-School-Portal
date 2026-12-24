// class-schedules.js: the Class Schedules page (staff): add, list and remove class schedules.

// School days offered when adding a class schedule.
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

function bySchoolDay(a, b) {
    return DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start_time.localeCompare(b.start_time);
}

// ======================================================================
// Class schedules
// ======================================================================
// Class Schedules (staff): 60/40. Left, scrolling on its own: the class schedule form, then the exam room form
// (both need the schedules.manage permission, which the database checks too). Right: schedule tables, one row per
// class: a teacher sees only their own; an administrator sees every teacher's, grouped by teacher.
async function renderSchedules() {
    const content = document.getElementById("main-content");
    const manage = hasPermission(currentProfile, "schedules.manage");
    const admin = Boolean(currentProfile && currentProfile.is_admin);

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>Class Schedules</h2>
                <p>${manage ? "Add class schedules and exam rooms. Rooms, teachers and sections that are already busy are blocked." : "Your classes and exam rooms. Ask the administrator if you need to add or change schedules."}</p>
            </div>
            <div class="page-actions">
                <button type="button" class="ghost" id="sched-download">${classIcon("download")}Download</button>
                ${admin ? `<button type="button" id="sched-categories">${classIcon("folder")}Manage Schedule Categories</button>` : ""}
            </div>
        </div>
        <div class="split split-60">
            <section class="panel split-pane" aria-label="Schedule forms">
                <div class="split-scroll">
                ${manage ? `
                <h3>Class schedule</h3>
                <form id="schedule-form" class="grid-form sched-form">
                    <label>Category <select id="sch-category" required></select></label>
                    <label>Teacher <select id="sch-teacher"><option value="${currentUserId}">${safe(currentProfile.full_name)}</option></select></label>
                    <label>Section <input type="text" id="sch-section" list="sch-sections" maxlength="60" required></label>
                    <label>Subject <input type="text" id="sch-subject" maxlength="80" required></label>
                    <label>Day <select id="sch-day">${DAYS.map(function (d) { return `<option>${d}</option>`; }).join("")}</select></label>
                    <label>Start <input type="time" id="sch-start" required></label>
                    <label>End <input type="time" id="sch-end" required></label>
                    <label>Classroom <select id="sch-room" required></select></label>
                    <button type="submit">Add schedule</button>
                </form>
                <p id="schedule-status" class="status"></p>

                <h3 class="sub">Exam room schedule</h3>
                <form id="exam-form" class="grid-form sched-form">
                    <label>Section <input type="text" id="exam-section" list="sch-sections" maxlength="60" required></label>
                    <label>Subject <input type="text" id="exam-subject" maxlength="80" required></label>
                    <label>Exam room <select id="exam-room" required></select></label>
                    <label>Proctor <input type="text" id="exam-proctor" maxlength="80"></label>
                    <label>Date <input type="date" id="exam-date" required></label>
                    <label>Start <input type="time" id="exam-start" required></label>
                    <label>End <input type="time" id="exam-end" required></label>
                    <button type="submit">Assign exam room</button>
                </form>
                <p id="exam-status" class="status"></p>
                <datalist id="sch-sections"></datalist>` : `
                <p class="empty">Your account can view schedules but not add them.</p>`}
                <h3 class="sub">Exam rooms</h3>
                <div id="exam-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
                </div>
            </section>
            <section class="panel split-pane" aria-labelledby="sched-table-h">
                <div class="panel-head">
                    <h3 id="sched-table-h">${admin ? "All teachers' schedules" : "My teaching schedule"}</h3>
                    <div class="panel-filters">
                        <select id="sched-category" aria-label="Show category"></select>
                        ${admin ? `<select id="sched-teacher-filter" aria-label="Show teacher"><option value="">All teachers</option></select>` : ""}
                    </div>
                </div>
                <div id="schedule-list" class="split-scroll" aria-busy="true">${classSkeleton("rows", 5)}</div>
            </section>
        </div>
    `;

    document.getElementById("sched-download").addEventListener("click", openScheduleDownload);
    document.getElementById("sched-category").addEventListener("change", loadSchedules);
    if (admin) {
        document.getElementById("sched-categories").addEventListener("click", openCategoryManager);
    }
    await loadScheduleCategories();
    if (!document.getElementById("sched-category")) {
        return;  // another page was opened meanwhile
    }

    if (manage) {
        const results = await Promise.all([getRooms(), supabaseClient.rpc("section_options")]);
        const options = results[0].length ? roomOptions(results[0]) : `<option value="">Add rooms first</option>`;
        if (!document.getElementById("sch-room")) {
            return;
        }
        document.getElementById("sch-room").innerHTML = options;
        document.getElementById("exam-room").innerHTML = options;
        document.getElementById("sch-sections").innerHTML = (results[1].data || []).map(function (s) {
            return `<option value="${safeAttr(s.name)}">${s.grade_level ? "Grade " + s.grade_level : ""}${s.strand ? " " + safe(s.strand) : ""}</option>`;
        }).join("");
        document.getElementById("schedule-form").addEventListener("submit", addSchedule);
        document.getElementById("exam-form").addEventListener("submit", addExam);
    }
    if (admin) {
        // Only administrators schedule other teachers; the database refuses it for everyone else.
        if (manage) {
            fillTeacherPicker();
        }
        document.getElementById("sched-teacher-filter").addEventListener("change", loadSchedules);
    }

    loadSchedules();
    loadExams("exam-list", manage);
}

// Fills the Teacher picker (teacher_directory database function), defaulting to the signed-in teacher.
// If the function is unavailable the picker keeps only the signed-in teacher.
async function fillTeacherPicker() {
    const picker = document.getElementById("sch-teacher");
    const { data, error } = await supabaseClient.rpc("teacher_directory");

    if (error || !data || !data.length || !picker) {
        return;
    }

    picker.innerHTML = data.map(function (t) {
        return `<option value="${t.id}"${t.id === currentUserId ? " selected" : ""}>${safe(t.full_name)}</option>`;
    }).join("");
}

// Adds a class to the timetable after checking the room and the teacher are both free at that time.
async function addSchedule(event) {
    event.preventDefault();

    const picker = document.getElementById("sch-teacher");
    const choice = picker && picker.value ? picker.selectedOptions[0] : null;

    const entry = {
        category_id: field("sch-category"),
        subject: field("sch-subject"),
        section: field("sch-section"),
        day: field("sch-day"),
        room_id: field("sch-room"),
        start_time: field("sch-start"),
        end_time: field("sch-end"),
        teacher_name: choice ? choice.textContent : currentProfile.full_name
    };
    if (choice) {
        entry.teacher_id = choice.value;
    }

    if (entry.end_time <= entry.start_time) {
        showStatus("schedule-status", "The end time must be after the start time.", true);
        return;
    }

    // One read of the day's timetable serves both checks. Categories are never in use together, so only this one counts.
    const { data: existing } = await supabaseClient
        .from("schedules")
        .select("*")
        .eq("category_id", entry.category_id)
        .eq("day", entry.day);

    const overlapping = (existing || []).filter(function (item) {
        return overlaps(entry.start_time, entry.end_time, shortTime(item.start_time), shortTime(item.end_time));
    });

    const roomClash = overlapping.find(function (item) { return item.room_id === entry.room_id; });
    // Compare teacher accounts when both rows have one; older rows only have the name, so compare names then.
    const teacherClash = overlapping.find(function (item) {
        return entry.teacher_id && item.teacher_id
            ? item.teacher_id === entry.teacher_id
            : Boolean(item.teacher_name) && item.teacher_name === entry.teacher_name;
    });
    const sectionKey = function (value) { return String(value || "").trim().toLowerCase(); };
    const sectionClash = overlapping.find(function (item) {
        return sectionKey(entry.section) && sectionKey(item.section) === sectionKey(entry.section);
    });

    const problems = [];
    if (roomClash) {
        problems.push("That room is already used by " + roomClash.subject + " (" + roomClash.section + ") from " +
            time12(roomClash.start_time) + " to " + time12(roomClash.end_time) + ".");
    }
    if (sectionClash) {
        problems.push(entry.section + " already has " + sectionClash.subject + " from " +
            time12(sectionClash.start_time) + " to " + time12(sectionClash.end_time) + ".");
    }
    if (teacherClash) {
        problems.push("The teacher already has an assigned class during this time: " + entry.teacher_name + " teaches " + teacherClash.subject + " (" + teacherClash.section + ") from " +
            time12(teacherClash.start_time) + " to " + time12(teacherClash.end_time) + ".");
    }

    if (problems.length) {
        showStatus("schedule-status", problems.join(" ") + " Please select another available time slot.", true);
        return;
    }

    const { error } = await supabaseClient.from("schedules").insert(entry);

    if (error) {
        // The database checks teacher, room and section overlaps too (it is the authority, e.g. two people saving
        // at once) and says which; its message is written for people. 42501 = no schedules permission.
        showStatus("schedule-status", error.code === "23P01"
            ? error.message
            : error.code === "42501"
                ? "You do not have permission to change schedules. Ask an administrator."
                : "Could not add the schedule. Please try again.", true);
        return;
    }

    // Keep the teacher picked, so several classes for one teacher are quick to add.
    ["sch-subject", "sch-section", "sch-start", "sch-end"].forEach(function (id) { document.getElementById(id).value = ""; });
    showStatus("schedule-status", "Schedule added.", false);
    document.getElementById("sched-category").value = entry.category_id;
    loadSchedules();
}

// Loads and draws the chosen category's schedule tables: Time, Room, Section, Other details; one row per class, no empty rows.
// Teachers see their own classes (by account, or by name on older rows); administrators see every teacher's.
async function loadSchedules() {
    const list = document.getElementById("schedule-list");
    const admin = Boolean(currentProfile && currentProfile.is_admin);
    const manage = hasPermission(currentProfile, "schedules.manage");

    const category = field("sched-category");
    const { data, error } = await supabaseClient.from("schedules").select("*, rooms(name, building)").eq("category_id", category);
    if (!document.getElementById("schedule-list") || field("sched-category") !== category) {
        return;
    }
    list.setAttribute("aria-busy", "false");
    const add = manage ? `<button type="button" class="ghost" onclick="document.getElementById('sch-section').focus()">Add a schedule</button>` : "";
    if (error) {
        list.innerHTML = classState("error", "clock", "Could not load schedules", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="loadSchedules()">Try again</button>`);
        return;
    }

    data.sort(bySchoolDay);

    const table = function (rows, removable) {
        return buildTable(["Time", "Room", "Section", "Other details"].concat(removable ? [""] : []), rows.map(function (row) {
            return `<tr>
                <td class="sched-time"><strong>${row.day}</strong><br>${time12(row.start_time)} to<br>${time12(row.end_time)}</td>
                <td>${roomLabel(row.rooms)}</td>
                <td>${safe(row.section)}</td>
                <td>${safe(row.subject)}</td>
                ${removable ? `<td><button type="button" class="icon-btn remove" data-delete="schedules" data-id="${row.id}" aria-label="Remove ${safeAttr(row.subject + ", " + row.section + ", " + row.day)}" title="Remove">${classIcon("trash")}</button></td>` : ""}
            </tr>`;
        }));
    };

    if (!admin) {
        const own = data.filter(isOwnClass);
        list.innerHTML = own.length ? table(own, manage) : classState("empty", "clock", "No classes in this category", "Your classes for this kind of schedule will appear here.", add);
        return;
    }

    // Administrators: one table per teacher, with the filter above.
    const filter = document.getElementById("sched-teacher-filter");
    const byTeacher = {};
    data.forEach(function (row) {
        const name = row.teacher_name || "No teacher set";
        (byTeacher[name] = byTeacher[name] || []).push(row);
    });
    const names = Object.keys(byTeacher).sort();
    const keep = filter.value;
    filter.innerHTML = `<option value="">All teachers (${names.length})</option>` + names.map(function (n) {
        return `<option value="${safeAttr(n)}">${safe(n)} (${byTeacher[n].length})</option>`;
    }).join("");
    filter.value = byTeacher[keep] ? keep : "";
    const shown = filter.value ? [filter.value] : names;
    const rooms = new Set(data.map(function (r) { return r.room_id; }).filter(Boolean)).size;

    list.innerHTML = names.length ? `
        <p class="hint">${data.length} classes · ${names.length} teachers · ${rooms} rooms in use</p>
        ${shown.map(function (n) {
            return `<section class="sched-teacher"><h4>${safe(n)} <span class="hint">${byTeacher[n].length} ${byTeacher[n].length === 1 ? "class" : "classes"}</span></h4>${table(byTeacher[n], manage)}</section>`;
        }).join("")}` : classState("empty", "clock", "No schedules in this category", "Schedules for every teacher will appear here.", add);
}

// Clicks on this page: show/hide a room for students (data-toggle-room) and remove rows (data-delete).
document.addEventListener("click", async function (event) {
    const toggle = event.target.closest("[data-toggle-room]");

    if (toggle) {
        const { error } = await supabaseClient
            .from("rooms")
            .update({ student_visible: toggle.dataset.visible !== "true" })
            .eq("id", toggle.dataset.toggleRoom);

        if (error) {
            toast("Could not update the room. Please try again.");
            return;
        }

        loadRoomManager();
        return;
    }

    const remove = event.target.closest("[data-delete]");

    if (!remove) {
        return;
    }

    if (!await askConfirm("Remove this entry?")) {
        return;
    }

    const table = remove.dataset.delete;
    const { error } = await supabaseClient.from(table).delete().eq("id", remove.dataset.id);

    if (error) {
        toast("Could not remove it. It may still be used by a schedule or exam.");
        return;
    }

    if (table === "schedules") {
        loadSchedules();
    } else if (table === "exam_assignments") {
        loadExams("exam-list", true);
    } else {
        loadRoomManager();
    }
});
