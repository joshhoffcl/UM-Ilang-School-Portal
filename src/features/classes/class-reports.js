// class-reports.js: the Class Overview and Attendance PDF reports (src/shared/services/pdf.js builds the file).

// ------------------------------------------------------------------ PDF reports (teachers; pdf.js builds the file)

const OVERVIEW_PARTS = [
    ["progress", "Student progress", "Each student's completed, in progress, upcoming and past due assignments"],
    ["uncompleted", "Uncompleted tasks", "For each student, the assignments they have not completed"],
    ["assignments", "Assignment progress", "For each assignment, how many students reached each status"],
    ["attendance", "Attendance summary", "Present, late, absent and excused totals per student"],
    ["officers", "Class officers", "Officers and their titles"],
    ["times", "Class times", "Schedule entries for this class"]
];

// Name, section and teachers for a report's header block.
async function classReportMeta(cls) {
    const { data } = await supabaseClient.rpc("class_teacher_list", { p_class: cls.id });
    const teachers = (data || []).map(function (t) { return t.full_name + (t.is_owner ? " (adviser)" : ""); }).join(", ");
    return [["Class", cls.name], ["Subject", cls.subject || ""], ["Class code", cls.code || ""], ["Teacher", teachers || (currentProfile && currentProfile.full_name)]];
}

// Shared dialog body: a list of checkboxes or radios, a status line and the download button.
function reportDialog(title, fields, onSubmit) {
    const dialog = openAppDialog(title, `
        <form class="app-dialog-form" novalidate>
            ${fields}
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">${classIcon("download")}Download PDF</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    const submit = form.querySelector('button[type="submit"]');
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        error.textContent = "";
        const problem = onSubmit.validate(form);
        if (problem) {
            error.textContent = problem;
            return;
        }
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
        submit.lastChild.textContent = "Preparing PDF...";
        try {
            await onSubmit.run(form);
            dialog.close();
            toast("Your PDF has downloaded.", "success");
        } catch (problemWhileBuilding) {
            error.textContent = /load/i.test(String(problemWhileBuilding && problemWhileBuilding.message))
                ? "The PDF tool could not load. Check your internet connection and try again."
                : "Could not build the PDF. Please try again.";
            submit.disabled = false;
            submit.removeAttribute("aria-busy");
            submit.lastChild.textContent = "Download PDF";
        }
    });
    return dialog;
}

// "All dates" or an inclusive date range; used by both downloads.
function reportRangeFields() {
    return `
        <fieldset class="check-list">
            <legend>Dates to include</legend>
            <label><input type="radio" name="range" value="all" checked> <span>All dates</span></label>
            <label><input type="radio" name="range" value="dates"> <span>Choose a date range</span></label>
        </fieldset>
        <div class="report-dates" hidden>
            <label>Start date <input type="date" name="from"></label>
            <label>End date <input type="date" name="to" value="${classTodayString()}"></label>
        </div>`;
}

// Shows the two date boxes only while the range choice is on.
function startReportRange(dialog) {
    const dates = dialog.querySelector(".report-dates");
    dialog.querySelectorAll('input[name="range"]').forEach(function (radio) {
        radio.addEventListener("change", function () {
            dates.hidden = radio.form.range.value !== "dates";
            if (!dates.hidden) {
                radio.form.from.focus();
            }
        });
    });
}

// What is wrong with the chosen range, or "".
function reportRangeProblem(form) {
    if (form.range.value !== "dates") {
        return "";
    }
    if (!form.from.value || !form.to.value) {
        return "Choose a start date and an end date.";
    }
    return form.from.value > form.to.value ? "The start date must be on or before the end date." : "";
}

function reportRange(form) {
    return form.range.value === "dates" ? { from: form.from.value, to: form.to.value } : null;
}

function reportRangeText(range) {
    return range ? classNiceDate(range.from) + " to " + classNiceDate(range.to) : "All dates";
}

// Class Overview: choose sections (Select all first) and dates, then one PDF with each chosen section.
function openOverviewReport() {
    const cls = openClass;
    const dialog = reportDialog("Download class overview", `
        <fieldset class="check-list report-parts">
            <legend>Include in the PDF</legend>
            <label class="report-all"><input type="checkbox" name="report-all" data-report-all checked> <span><strong>Select all</strong></span></label>
            ${OVERVIEW_PARTS.map(function (p) {
                return `<label><input type="checkbox" name="part" value="${p[0]}" checked> <span>${safe(p[1])}<small class="hint">${safe(p[2])}</small></span></label>`;
            }).join("")}
        </fieldset>
        ${reportRangeFields()}
        <p class="hint">Assignments count by due date, or by the day they were posted when they have none. Attendance counts by its date. Class officers and class times have no dates, so they show as they are now.</p>`, {
        validate: function (form) {
            return form.querySelectorAll('input[name="part"]:checked').length ? reportRangeProblem(form) : "Choose at least one section to include.";
        },
        run: async function (form) {
            const parts = Array.from(form.querySelectorAll('input[name="part"]:checked')).map(function (i) { return i.value; });
            await buildOverviewPdf(cls, parts, reportRange(form));
        }
    });
    startReportRange(dialog);

    // Select all: ticks or clears every section, and shows a mixed state when only some are ticked.
    const all = dialog.querySelector("[data-report-all]");
    const boxes = Array.from(dialog.querySelectorAll('input[name="part"]'));
    all.addEventListener("change", function () {
        boxes.forEach(function (b) { b.checked = all.checked; });
    });
    boxes.forEach(function (b) {
        b.addEventListener("change", function () {
            const on = boxes.filter(function (x) { return x.checked; }).length;
            all.checked = on === boxes.length;
            all.indeterminate = on > 0 && on < boxes.length;
        });
    });
}

async function buildOverviewPdf(cls, parts, range) {
    const want = function (key) { return parts.indexOf(key) !== -1; };
    const loaded = await loadClassTasks(true);
    if (loaded.error) {
        throw loaded.error;
    }
    const tasks = (classTasks || []).filter(function (t) { return inDateRange(taskReportDate(t), range); }).sort(function (a, b) { return String(a.due_date || "9").localeCompare(String(b.due_date || "9")); });
    const taskIds = tasks.map(function (t) { return t.id; });

    const roster = await supabaseClient.rpc("class_roster", { p_class: cls.id });
    if (roster.error) {
        throw roster.error;
    }
    const students = roster.data.slice().sort(function (a, b) { return String(a.full_name).localeCompare(String(b.full_name)); });

    const completions = taskIds.length && (want("progress") || want("uncompleted") || want("assignments"))
        ? await fetchAllRows(function (from, to) {
            return supabaseClient.from("assignment_completions").select("assignment_id, student_id, completed_at").in("assignment_id", taskIds).order("assignment_id").order("student_id").range(from, to);
        })
        : [];
    const byPair = {};
    completions.forEach(function (c) { byPair[c.assignment_id + ":" + c.student_id] = c; });

    const now = schoolNow().stamp;
    const statusOf = function (task, student) { return assignmentStatus(task, byPair[task.id + ":" + student.student_id], now); };
    const label = function (key) { return TASK_STATUSES.find(function (s) { return s.key === key; }).label; };
    const dueText = function (t) { return t.due_date ? classNiceDate(t.due_date) + (t.due_time ? " " + time12(t.due_time) : "") : "No due date"; };
    const statusColumns = ["submitted", "in-progress", "not-started", "overdue"].map(label);
    const sections = [];

    if (want("progress")) {
        sections.push({
            heading: "Student progress",
            summary: tasks.length + " assignments, " + students.length + " students.",
            columns: ["Student", "Section"].concat(statusColumns, ["Completion"]),
            rows: students.map(function (s) {
                const n = { "submitted": 0, "in-progress": 0, "not-started": 0, "overdue": 0 };
                tasks.forEach(function (t) { n[statusOf(t, s)]++; });
                return [s.full_name, s.section || "", n.submitted, n["in-progress"], n["not-started"], n.overdue,
                    tasks.length ? Math.round(n.submitted / tasks.length * 100) + "%" : "-"];
            }),
            empty: "No students have joined this class yet."
        });
    }
    if (want("uncompleted")) {
        const rows = [];
        students.forEach(function (s) {
            tasks.forEach(function (t) {
                const st = statusOf(t, s);
                if (st !== "submitted") {
                    rows.push([s.full_name, t.title, dueText(t), label(st)]);
                }
            });
        });
        sections.push({ heading: "Uncompleted tasks", columns: ["Student", "Assignment", "Due", "Status"], rows: rows, empty: tasks.length ? "Every student has completed every assignment." : "No assignments in these dates." });
    }
    if (want("assignments")) {
        sections.push({
            heading: "Assignment progress",
            columns: ["Assignment", "Type", "Due"].concat(statusColumns),
            rows: tasks.map(function (t) {
                const n = { "submitted": 0, "in-progress": 0, "not-started": 0, "overdue": 0 };
                students.forEach(function (s) { n[statusOf(t, s)]++; });
                return [t.title, taskTypeLabel(t.task_type), dueText(t), n.submitted, n["in-progress"], n["not-started"], n.overdue];
            }),
            empty: range ? "No assignments in these dates." : "No assignments have been posted yet."
        });
    }
    if (want("attendance")) {
        const records = await fetchAllRows(function (from, to) {
            let query = supabaseClient.from("attendance").select("student_id, status").eq("class_id", cls.id);
            if (range) {
                query = query.gte("att_date", range.from).lte("att_date", range.to);  // inclusive on both ends
            }
            return query.order("att_date").order("student_id").range(from, to);
        });
        sections.push(attendanceSummarySection(students, records, reportRangeText(range) + "."));
    }
    if (want("officers")) {
        sections.push({
            heading: "Class officers (current)",
            columns: ["Student", "Title", "Takes attendance"],
            rows: students.filter(function (s) { return s.is_officer; }).map(function (s) {
                return [s.full_name, s.officer_title || "Officer", s.can_attendance ? "Yes" : "No"];
            }),
            empty: "No class officers yet."
        });
    }
    if (want("times")) {
        const { data, error } = await supabaseClient.from("schedules").select("*, rooms(name, building)");
        if (error) {
            throw error;
        }
        const names = [cls.subject, cls.name].filter(Boolean).map(function (v) { return String(v).trim().toLowerCase(); });
        sections.push({
            heading: "Class times (current)",
            columns: ["Day", "Time", "Subject", "Section", "Teacher", "Room"],
            rows: data.filter(function (r) { return names.indexOf(String(r.subject || "").trim().toLowerCase()) !== -1; })
                .sort(function (a, b) { return SCHEDULE_WEEK.indexOf(a.day) - SCHEDULE_WEEK.indexOf(b.day) || a.start_time.localeCompare(b.start_time); })
                .map(function (r) {
                    return [SCHEDULE_DAY_NAMES[r.day] || r.day, time12(r.start_time) + " to " + time12(r.end_time), r.subject, r.section || "", r.teacher_name || "", r.rooms ? r.rooms.name : ""];
                }),
            empty: "No schedule entries match this class."
        });
    }

    await downloadReportPdf({
        title: "Class Overview",
        filename: "class-overview-" + pdfSlug(cls.name) + "-" + (range ? range.from + "-to-" + range.to : classTodayString()) + ".pdf",
        meta: (await classReportMeta(cls)).concat([["Date range", reportRangeText(range)]]),
        sections: sections
    });
}

// Present / Late / Absent / Excused counts per student.
function attendanceSummarySection(students, records, summary) {
    const counts = {};
    records.forEach(function (r) {
        counts[r.student_id] = counts[r.student_id] || { Present: 0, Late: 0, Absent: 0, Excused: 0 };
        if (counts[r.student_id][r.status] !== undefined) {
            counts[r.student_id][r.status]++;
        }
    });
    return {
        heading: "Attendance summary",
        summary: summary,
        columns: ["Student"].concat(ATTENDANCE_STATUS).concat(["Days recorded"]),
        rows: students.map(function (s) {
            const c = counts[s.student_id] || { Present: 0, Late: 0, Absent: 0, Excused: 0 };
            return [s.full_name].concat(ATTENDANCE_STATUS.map(function (k) { return c[k]; })).concat([ATTENDANCE_STATUS.reduce(function (sum, k) { return sum + c[k]; }, 0)]);
        }),
        empty: "No students have joined this class yet."
    };
}

// Attendance: every record, or an inclusive date range.
function openAttendanceReport() {
    const cls = openClass;
    const dialog = reportDialog("Download attendance", reportRangeFields(), {
        validate: reportRangeProblem,
        run: async function (form) {
            await buildAttendancePdf(cls, reportRange(form));
        }
    });
    startReportRange(dialog);
}

async function buildAttendancePdf(cls, range) {
    const roster = await supabaseClient.rpc("class_roster", { p_class: cls.id });
    if (roster.error) {
        throw roster.error;
    }
    const students = roster.data.slice().sort(function (a, b) { return String(a.full_name).localeCompare(String(b.full_name)); });
    const names = {};
    students.forEach(function (s) { names[s.student_id] = s.full_name; });

    const records = await fetchAllRows(function (from, to) {
        let query = supabaseClient.from("attendance").select("student_id, att_date, status").eq("class_id", cls.id);
        if (range) {
            query = query.gte("att_date", range.from).lte("att_date", range.to);  // inclusive on both ends
        }
        return query.order("att_date").order("student_id").range(from, to);
    });

    const rangeText = reportRangeText(range);
    const days = Array.from(new Set(records.map(function (r) { return r.att_date; })));
    const sections = [attendanceSummarySection(students, records, rangeText + " · " + classPlural(days.length, "day") + " recorded.")];
    sections.push({
        heading: "Attendance records",
        columns: ["Date", "Student", "Status"],
        rows: records.map(function (r) { return [classNiceDate(r.att_date), names[r.student_id] || "Former student", r.status]; }),
        empty: range ? "No attendance was saved in this date range." : "No attendance has been saved for this class yet."
    });

    await downloadReportPdf({
        title: "Class Attendance",
        filename: "attendance-" + pdfSlug(cls.name) + (range ? "-" + range.from + "-to-" + range.to : "-all") + ".pdf",
        meta: (await classReportMeta(cls)).concat([["Date range", rangeText]]),
        sections: sections
    });
}
