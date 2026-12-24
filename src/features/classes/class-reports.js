// class-reports.js: what teachers can take out of a class: the Class Overview PDF, attendance (PDF, CSV or Google Sheets),
// student progress and assignment scores (CSV or Google Sheets). pdf.js and export.js in src/shared/services make the files.

const OVERVIEW_PARTS = [
    ["progress", "Student progress", "Each student's completed, not started and past due assignments"],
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

// Name in the format list, submit button and busy text of each format.
const EXPORT_FORMATS = {
    pdf: ["PDF", "Download PDF", "Preparing PDF..."],
    csv: ["CSV file", "Download CSV", "Preparing file..."],
    sheets: ["Google Sheets", "Create Google Sheet", "Creating sheet..."]
};

// Shared download dialog: what to include, the format when there is a choice, a status line and the download button.
// onSubmit: { validate(form) returns a problem or "", run(form, format), formats }. run saves a PDF itself, and for the
// other formats returns the table to export (export.js).
function reportDialog(title, fields, onSubmit) {
    const formats = onSubmit.formats || ["pdf"];
    const connected = Boolean(GOOGLE_CLIENT_ID);
    const dialog = openAppDialog(title, `
        <form class="app-dialog-form" novalidate>
            ${fields}
            ${formats.length > 1 ? `
            <fieldset class="check-list">
                <legend>Format</legend>
                ${formats.map(function (f, i) {
                    const off = f === "sheets" && !connected;
                    return `<label><input type="radio" name="format" value="${f}"${i ? "" : " checked"}${off ? " disabled" : ""}> <span>${EXPORT_FORMATS[f][0]}${off
                        ? `<small class="hint">Not connected yet. The administrator needs to add the school's Google client ID first.</small>` : ""}</span></label>`;
                }).join("")}
            </fieldset>` : ""}
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">${classIcon("download")}${EXPORT_FORMATS[formats[0]][1]}</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    const submit = form.querySelector('button[type="submit"]');
    const format = function () { return formats.length > 1 ? form.elements.format.value : formats[0]; };
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("change", function (event) {
        if (event.target.name === "format") {
            submit.lastChild.textContent = EXPORT_FORMATS[format()][1];
            if (format() === "sheets") {
                loadGoogle().catch(function () { /* said when it is used */ });  // ready before the click, or the browser blocks its window
            }
        }
    });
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
        const kind = format();
        submit.lastChild.textContent = EXPORT_FORMATS[kind][2];
        try {
            const access = kind === "sheets" ? await googleAccess() : "";
            const table = await onSubmit.run(form, kind);
            if (table && !table.rows.length) {
                throw new ExportError("There is nothing to export for these choices.");
            }
            if (kind === "sheets") {
                const url = await createGoogleSheet(table, access);
                form.innerHTML = `<p role="status">Your Google Sheet "${safe(table.title)}" is ready, in your own Google Drive.</p>
                    <p><a href="${safeAttr(url)}" target="_blank" rel="noopener">Open it in Google Sheets</a></p>`;
                form.querySelector("a").focus();
                return;
            }
            if (kind === "csv") {
                downloadCsv(table);
            }
            dialog.close();
            toast("Your " + EXPORT_FORMATS[kind][0] + " has downloaded.", "success");
        } catch (problemWhileBuilding) {
            error.textContent = problemWhileBuilding instanceof ExportError ? problemWhileBuilding.message
                : /load/i.test(String(problemWhileBuilding && problemWhileBuilding.message))
                    ? "The PDF tool could not load. Check your internet connection and try again."
                    : "Could not prepare the file. Please try again.";
            submit.disabled = false;
            submit.removeAttribute("aria-busy");
            submit.lastChild.textContent = EXPORT_FORMATS[kind][1];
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
            ${selectAllHtml()}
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
    startSelectAll(dialog);
}

function selectAllHtml() {
    return `<label class="report-all"><input type="checkbox" data-report-all checked> <span><strong>Select all</strong></span></label>`;
}

// Select all: ticks or clears every "part" box, and shows a mixed state when only some are ticked.
function startSelectAll(dialog) {
    const all = dialog.querySelector("[data-report-all]");
    const boxes = Array.from(dialog.querySelectorAll('input[name="part"]'));
    all.addEventListener("change", function () {
        boxes.forEach(function (b) { b.checked = all.checked; });
    });
    const sync = function () {
        const on = boxes.filter(function (x) { return x.checked; }).length;
        all.checked = on === boxes.length;
        all.indeterminate = on > 0 && on < boxes.length;
    };
    boxes.forEach(function (b) { b.addEventListener("change", sync); });
    sync();
}

function byStudentName(a, b) {
    return String(a.full_name).localeCompare(String(b.full_name));
}

// The open class's assignments in a date range, its students, and statusOf(task, student) for each pair.
async function loadClassProgress(cls, range) {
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
    const completions = taskIds.length
        ? await fetchAllRows(function (from, to) {
            return supabaseClient.from("assignment_completions").select("assignment_id, student_id, completed_at").in("assignment_id", taskIds).order("assignment_id").order("student_id").range(from, to);
        })
        : [];
    const byPair = {};
    completions.forEach(function (c) { byPair[c.assignment_id + ":" + c.student_id] = c; });

    const now = schoolNow().stamp;
    return {
        tasks: tasks,
        students: roster.data.slice().sort(byStudentName),
        statusOf: function (task, student) { return assignmentStatus(task, byPair[task.id + ":" + student.student_id], now); }
    };
}

// How many of each status, in the order of PROGRESS_KEYS.
const PROGRESS_KEYS = ["submitted", "not-started", "overdue"];
function progressCounts(statuses) {
    return PROGRESS_KEYS.map(function (key) { return statuses.filter(function (s) { return s === key; }).length; });
}

// One row per student: their section, how many assignments reached each status, and the share completed.
function progressTable(progress) {
    return {
        columns: ["Student", "Section"].concat(PROGRESS_KEYS.map(function (key) {
            return TASK_STATUSES.find(function (s) { return s.key === key; }).label;
        }), ["Completion"]),
        rows: progress.students.map(function (s) {
            const n = progressCounts(progress.tasks.map(function (t) { return progress.statusOf(t, s); }));
            return [s.full_name, s.section || ""].concat(n, [progress.tasks.length ? Math.round(n[0] / progress.tasks.length * 100) + "%" : "n/a"]);
        })
    };
}

async function buildOverviewPdf(cls, parts, range) {
    const want = function (key) { return parts.indexOf(key) !== -1; };
    const progress = await loadClassProgress(cls, range);
    const { tasks, students, statusOf } = progress;
    const label = function (key) { return TASK_STATUSES.find(function (s) { return s.key === key; }).label; };
    const dueText = function (t) { return t.due_date ? classNiceDate(t.due_date) + (t.due_time ? " " + time12(t.due_time) : "") : "No due date"; };
    const statusColumns = PROGRESS_KEYS.map(label);
    const sections = [];

    if (want("progress")) {
        sections.push(Object.assign(progressTable(progress), {
            heading: "Student progress",
            summary: tasks.length + " assignments, " + students.length + " students.",
            empty: "No students have joined this class yet."
        }));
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
                return [t.title, taskTypeLabel(t.task_type), dueText(t)].concat(progressCounts(students.map(function (s) { return statusOf(t, s); })));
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
        const { data, error } = await supabaseClient.from("active_schedules").select("*, rooms(name, building)");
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

// Student progress as a table, for the assignments in a date range.
function openProgressExport() {
    const cls = openClass;
    startReportRange(reportDialog("Export student progress", reportRangeFields() +
        `<p class="hint">Assignments count by due date, or by the day they were posted when they have none.</p>`, {
        formats: ["csv", "sheets"],
        validate: reportRangeProblem,
        run: async function (form) {
            const range = reportRange(form);
            return Object.assign(progressTable(await loadClassProgress(cls, range)), {
                title: "Student progress: " + cls.name + " (" + reportRangeText(range) + ")",
                name: "student-progress-" + pdfSlug(cls.name) + "-" + classTodayString()
            });
        }
    }));
}

// Scores of one or more assignments, one column each. taskId: the only one ticked at first (otherwise all are).
async function openScoresExport(taskId) {
    if (!classTasks) {
        await loadClassTasks(false);
    }
    const tasks = (classTasks || []).filter(function (t) { return t.points != null; });
    if (!tasks.length) {
        toast("No assignment here has a total score yet, so there are no scores to export.", "info");
        return;
    }
    const several = new Set(tasks.map(function (t) { return t.class_id; })).size > 1;
    startSelectAll(reportDialog("Export assignment scores", `
        <fieldset class="check-list report-parts">
            <legend>Assignments</legend>
            ${selectAllHtml()}
            ${tasks.map(function (t) {
                return `<label><input type="checkbox" name="part" value="${safeAttr(t.id)}"${!taskId || t.id === taskId ? " checked" : ""}>
                    <span>${safe(t.title)}<small class="hint">${several ? safe(className(t.class_id)) + " · " : ""}Out of ${scoreText(t.points)}</small></span></label>`;
            }).join("")}
        </fieldset>`, {
        formats: ["csv", "sheets"],
        validate: function (form) {
            return form.querySelector('input[name="part"]:checked') ? "" : "Choose at least one assignment.";
        },
        run: async function (form) {
            const chosen = tasks.filter(function (t) { return form.querySelector(`input[name="part"][value="${t.id}"]`).checked; });
            const classIds = Array.from(new Set(chosen.map(function (t) { return t.class_id; })));
            const rosters = await Promise.all(classIds.map(function (id) { return supabaseClient.rpc("class_roster", { p_class: id }); }));
            const failed = rosters.find(function (r) { return r.error; });
            if (failed) {
                throw failed.error;
            }
            const scores = {};
            (await fetchAllRows(function (from, to) {
                return supabaseClient.from("assignment_scores").select("assignment_id, student_id, score")
                    .in("assignment_id", chosen.map(function (t) { return t.id; })).order("assignment_id").order("student_id").range(from, to);
            })).forEach(function (row) { scores[row.assignment_id + ":" + row.student_id] = Number(row.score); });
            const name = chosen.length === 1 ? chosen[0].title : classIds.map(className).join(", ");
            return {
                title: "Assignment scores: " + name,
                name: "scores-" + pdfSlug(name) + "-" + classTodayString(),
                columns: ["Student", "Class"].concat(chosen.map(function (t) { return t.title + " (out of " + scoreText(t.points) + ")"; })),
                rows: rosters.flatMap(function (roster, i) {
                    return roster.data.slice().sort(byStudentName).map(function (s) {
                        return [s.full_name, className(classIds[i])].concat(chosen.map(function (t) {
                            const score = t.class_id === classIds[i] ? scores[t.id + ":" + s.student_id] : undefined;
                            return score === undefined ? "" : score;
                        }));
                    });
                })
            };
        }
    }));
}

// Attendance: every record, or an inclusive date range.
function openAttendanceReport() {
    const cls = openClass;
    const dialog = reportDialog("Download attendance", reportRangeFields(), {
        formats: ["pdf", "csv", "sheets"],
        validate: reportRangeProblem,
        run: async function (form, format) {
            const range = reportRange(form);
            if (format === "pdf") {
                return buildAttendancePdf(cls, range);
            }
            const { byId, records } = await loadAttendanceRecords(cls, range);
            return {
                title: "Attendance: " + cls.name + " (" + reportRangeText(range) + ")",
                name: "attendance-" + pdfSlug(cls.name) + (range ? "-" + range.from + "-to-" + range.to : "-all"),
                columns: ["Date", "Student", "Section", "Status"],
                rows: records.map(function (r) {
                    const student = byId[r.student_id] || { full_name: "Former student" };
                    return [r.att_date, student.full_name, student.section || "", r.status];
                })
            };
        }
    });
    startReportRange(dialog);
}

// The students of a class and its saved attendance in a date range, oldest first.
async function loadAttendanceRecords(cls, range) {
    const roster = await supabaseClient.rpc("class_roster", { p_class: cls.id });
    if (roster.error) {
        throw roster.error;
    }
    const records = await fetchAllRows(function (from, to) {
        let query = supabaseClient.from("attendance").select("student_id, att_date, status").eq("class_id", cls.id);
        if (range) {
            query = query.gte("att_date", range.from).lte("att_date", range.to);  // inclusive on both ends
        }
        return query.order("att_date").order("student_id").range(from, to);
    });
    return {
        students: roster.data.slice().sort(byStudentName),
        byId: Object.fromEntries(roster.data.map(function (s) { return [s.student_id, s]; })),
        records: records
    };
}

async function buildAttendancePdf(cls, range) {
    const { students, byId, records } = await loadAttendanceRecords(cls, range);
    const rangeText = reportRangeText(range);
    const days = Array.from(new Set(records.map(function (r) { return r.att_date; })));
    const sections = [attendanceSummarySection(students, records, rangeText + " · " + classPlural(days.length, "day") + " recorded.")];
    sections.push({
        heading: "Attendance records",
        columns: ["Date", "Student", "Status"],
        rows: records.map(function (r) { return [classNiceDate(r.att_date), (byId[r.student_id] || {}).full_name || "Former student", r.status]; }),
        empty: range ? "No attendance was saved in this date range." : "No attendance has been saved for this class yet."
    });

    await downloadReportPdf({
        title: "Class Attendance",
        filename: "attendance-" + pdfSlug(cls.name) + (range ? "-" + range.from + "-to-" + range.to : "-all") + ".pdf",
        meta: (await classReportMeta(cls)).concat([["Date range", rangeText]]),
        sections: sections
    });
}
