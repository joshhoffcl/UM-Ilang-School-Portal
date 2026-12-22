// attendance.js: the attendance sheet of a class.

// Attendance section: date picker, one row per student with four status choices, and saved sheets.
function tabAttendance() {
    const box = document.getElementById("class-tab");
    const today = classTodayString();

    box.innerHTML = `
        ${sectionHead("Attendance", "Only teachers and officers allowed to take attendance can see these records.",
            classAccess.teacher ? `<button type="button" class="ghost" data-class-report="attendance">${classIcon("download")}Download</button>` : "")}
        <section class="panel">
            <form id="att-form" class="att-toolbar">
                <label class="att-date">Date <input type="date" id="att-date" value="${today}" required></label>
                <label class="search-field">
                    ${classIcon("search")}
                    <input type="search" id="att-search" placeholder="Find a student" aria-label="Find a student" autocomplete="off">
                </label>
                <button type="button" class="ghost" data-att-all>Mark all present</button>
                <button type="submit" id="att-save">Save attendance</button>
            </form>
            <div id="att-summary" class="att-summary" aria-live="polite"></div>
            <p id="att-status" class="status" role="status"></p>
            <div id="att-list" aria-busy="true">${classSkeleton("rows", 4)}</div>
        </section>
        <section class="panel">
            <div class="panel-head"><h3>Saved sheets</h3></div>
            <p class="hint">Pick a day to open its attendance.</p>
            <div id="att-saved" class="att-saved" aria-busy="true">${classSkeleton("rows", 1)}</div>
        </section>
    `;

    document.getElementById("att-date").addEventListener("change", loadAttendance);
    document.getElementById("att-form").addEventListener("submit", saveAttendance);
    document.getElementById("att-search").addEventListener("input", function (event) {
        filterRows("#att-list .att-row", event.target.value);
    });
    document.getElementById("att-list").addEventListener("change", updateAttendanceSummary);
    loadAttendance();
    loadAttendanceDates();
}

// Lists the days that already have saved attendance (class_attendance_dates database function).
async function loadAttendanceDates() {
    const cls = openClass;
    const { data, error } = await supabaseClient.rpc("class_attendance_dates", { p_class: cls.id });
    const box = document.getElementById("att-saved");

    if (openClass !== cls || !box) {
        return;
    }
    box.setAttribute("aria-busy", "false");

    if (error) {
        box.innerHTML = classState("error", "calendar", "Could not load saved sheets", "Check your connection and try again.",
            `<button type="button" class="ghost" data-att-dates-retry>Try again</button>`);
        return;
    }

    box.innerHTML = data.length
        ? `<div class="chip-filters" role="group" aria-label="Saved attendance days">${data.map(function (row) {
            return `<button type="button" class="chip" data-att-day="${safeAttr(row.att_date)}" aria-pressed="false">${safe(classNiceDate(row.att_date))} · ${classPlural(Number(row.marked), "student")}</button>`;
        }).join("")}</div>`
        : `<p class="empty">No attendance has been saved yet.</p>`;

    markAttendanceDay();
}

// Highlights the saved-sheet chip that matches the date being viewed.
function markAttendanceDay() {
    const date = document.getElementById("att-date");
    document.querySelectorAll("[data-att-day]").forEach(function (chip) {
        const on = Boolean(date) && chip.dataset.attDay === date.value;
        chip.classList.toggle("active", on);
        chip.setAttribute("aria-pressed", String(on));
    });
}

// Hides list rows whose data-name does not contain the search text.
function filterRows(selector, value) {
    const query = value.trim().toLowerCase();
    document.querySelectorAll(selector).forEach(function (row) {
        row.hidden = Boolean(query) && row.dataset.name.indexOf(query) === -1;
    });
}

// Loads the student list and any attendance already saved for the chosen date. Unsaved students default to Present.
async function loadAttendance() {
    const list = document.getElementById("att-list");
    const cls = openClass;
    const date = field("att-date");

    list.setAttribute("aria-busy", "true");
    list.innerHTML = classSkeleton("rows", 4);
    document.getElementById("att-summary").innerHTML = "";
    markAttendanceDay();

    const results = await Promise.all([
        supabaseClient.rpc("class_roster", { p_class: cls.id }),
        supabaseClient.from("attendance").select("student_id, status").eq("class_id", cls.id).eq("att_date", date)
    ]);

    if (openClass !== cls || !document.getElementById("att-list")) {
        return;
    }

    list.setAttribute("aria-busy", "false");
    const roster = results[0];

    if (roster.error) {
        list.innerHTML = classState("error", "users", "Could not load the class list", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="attendance">Try again</button>`);
        return;
    }

    if (!roster.data.length) {
        list.innerHTML = classState("empty", "users", "No students yet", "Students appear here after they join with the class code.",
            classAccess.teacher ? `<button type="button" class="ghost" data-copy-code="${safeAttr(cls.code)}">${classIcon("copy")}Copy class code</button>` : "");
        return;
    }

    const saved = {};
    (results[1].data || []).forEach(function (r) {
        saved[r.student_id] = r.status;
    });
    list.dataset.saved = String(Object.keys(saved).length);

    list.innerHTML = roster.data.map(function (student) {
        const current = saved[student.student_id] || "Present";
        const name = String(student.full_name || "Student");
        return `
            <div class="att-row" data-student="${safeAttr(student.student_id)}" data-name="${safeAttr(name.toLowerCase())}">
                <div class="att-who">
                    <span class="mini-avatar" aria-hidden="true">${safe(classInitials(name))}</span>
                    <div>
                        <strong>${safe(name)}</strong>
                        <span class="hint">${student.section ? safe(student.section) : "No section"}${saved[student.student_id] ? "" : " · not saved yet"}</span>
                    </div>
                </div>
                <div class="seg-control" role="radiogroup" aria-label="Attendance for ${safeAttr(name)}">
                    ${ATTENDANCE_STATUS.map(function (status) {
                        return `<label class="seg-opt ${status.toLowerCase()}"><input type="radio" name="att-${safeAttr(student.student_id)}" value="${status}"${status === current ? " checked" : ""}><span>${status}</span></label>`;
                    }).join("")}
                </div>
            </div>
        `;
    }).join("");

    updateAttendanceSummary();
}

// Counts the chosen statuses and shows whether the sheet has been saved.
function updateAttendanceSummary() {
    const summary = document.getElementById("att-summary");
    const list = document.getElementById("att-list");
    const rows = document.querySelectorAll("#att-list .att-row");

    if (!summary || !rows.length) {
        return;
    }

    const counts = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
    rows.forEach(function (row) {
        const picked = row.querySelector("input:checked");
        if (picked) {
            counts[picked.value]++;
        }
    });

    const saved = Number(list.dataset.saved || 0);

    summary.innerHTML = `
        ${ATTENDANCE_STATUS.map(function (status) {
            return `<span class="att-count ${status.toLowerCase()}"><i class="seg-dot k-${status.toLowerCase()}"></i>${status}<b>${counts[status]}</b></span>`;
        }).join("")}
        <span class="hint">${saved === rows.length ? "Saved for this date" : saved ? saved + " of " + rows.length + " saved" : "Not saved yet"}</span>
    `;
}

// Saves the whole sheet for the chosen date. Saving again for the same date replaces it (upsert).
async function saveAttendance(event) {
    event.preventDefault();

    const date = field("att-date");
    const rows = document.querySelectorAll("#att-list .att-row");

    if (!date) {
        showStatus("att-status", "Please choose a date.", true);
        return;
    }

    if (rows.length === 0) {
        showStatus("att-status", "No students have joined this class yet.", true);
        return;
    }

    const records = Array.from(rows).map(function (row) {
        const picked = row.querySelector("input:checked");
        return {
            class_id: openClass.id,
            student_id: row.dataset.student,
            att_date: date,
            status: picked ? picked.value : "Present",
            marked_by: currentUserId
        };
    });

    const button = document.getElementById("att-save");
    setBusy(button, true, "Saving...");

    const { error } = await supabaseClient
        .from("attendance")
        .upsert(records, { onConflict: "class_id,student_id,att_date" });

    setBusy(button, false);

    if (error) {
        showStatus("att-status", "Could not save attendance. Please try again.", true);
        return;
    }

    showStatus("att-status", "", false);
    toast("Attendance saved for " + classNiceDate(date) + ".", false);
    loadAttendance();
    loadAttendanceDates();
}
