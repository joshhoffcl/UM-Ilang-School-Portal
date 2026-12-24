// class-overview.js: the Overview section of a class.

// Overview section: summary tiles and panels for deadlines, completion, task progress, attendance, officers and class times.
async function tabOverview() {
    const box = document.getElementById("class-tab");
    const cls = openClass;
    const access = classAccess;

    box.innerHTML = `
        ${sectionHead("Class overview", "",
            access.teacher ? `<button type="button" class="ghost" data-class-report="progress">${classIcon("sheet")}Export progress</button>
                <button type="button" class="ghost" data-class-report="overview">${classIcon("download")}Download</button>` : "")}

        <ul class="facts cw-facts">
            <li>${access.teacher || access.attendance
                ? `<button type="button" class="fact" data-tab="${access.teacher ? "officers" : "attendance"}"><strong id="cw-stat-students">–</strong> <span data-one="student" data-many="students">students</span></button>`
                : `<span class="fact"><span>Your role</span> <strong>${safe(classRoleLabel(cls))}</strong></span>`}</li>
            <li><button type="button" class="fact" data-tab="assignments"><strong id="cw-stat-tasks">–</strong> ${access.teacher
                ? `<span data-one="pending assignment" data-many="pending assignments">pending assignments</span>`
                : `<span data-one="assignment to do" data-many="assignments to do">assignments to do</span>`}</button></li>
            <li><button type="button" class="fact" data-tab="assignments" data-task-preset="not-started"><strong id="cw-stat-week">–</strong> <span data-one="due in 7 days" data-many="due in 7 days">due in 7 days</span></button></li>
            <li><button type="button" class="fact" data-tab="assignments" data-task-preset="overdue"><strong id="cw-stat-overdue">–</strong> <span data-one="past due" data-many="past due">past due</span></button></li>
        </ul>

        <div class="cw-grid">
            <section class="panel">
                <div class="panel-head">
                    <h3>Upcoming deadlines</h3>
                    <button type="button" class="ghost" data-tab="assignments">All assignments</button>
                </div>
                <div id="cw-deadlines" aria-busy="true">${classSkeleton("rows", 3)}</div>
            </section>

            <section class="panel">
                <div class="panel-head"><h3>${access.teacher ? "Class completion" : "My progress"}</h3></div>
                <div id="cw-completion" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>

            <section class="panel">
                <div class="panel-head"><h3>Assignment progress</h3></div>
                <div id="cw-progress" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>

            ${access.attendance ? `
            <section class="panel">
                <div class="panel-head">
                    <h3>Today's attendance</h3>
                    <button type="button" class="ghost" data-tab="attendance">Take attendance</button>
                </div>
                <div id="cw-attendance" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>` : ""}

            ${access.teacher ? `
            <section class="panel">
                <div class="panel-head">
                    <h3>Class officers</h3>
                    <button type="button" class="ghost" data-tab="officers">Manage</button>
                </div>
                <div id="cw-officers" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>` : ""}

            <section class="panel">
                <div class="panel-head">
                    <h3>Class times</h3>
                    <button type="button" class="ghost" data-goto="schedules">Full schedule</button>
                </div>
                <div id="cw-times" aria-busy="true">${classSkeleton("rows", 2)}</div>
            </section>
        </div>
    `;

    const needRoster = access.teacher || access.attendance;

    const results = await Promise.all([
        loadClassTasks(true),
        needRoster ? supabaseClient.rpc("class_roster", { p_class: cls.id }) : Promise.resolve(null),
        access.attendance
            ? supabaseClient.from("attendance").select("student_id, status").eq("class_id", cls.id).eq("att_date", classTodayString())
            : Promise.resolve(null),
        supabaseClient.from("active_schedules").select("*, rooms(name, building)")
    ]);

    if (openClass !== cls || classSection !== "overview" || !document.getElementById("cw-deadlines")) {
        return;
    }

    drawOverviewTasks(results[0]);

    const roster = results[1];
    if (roster) {
        drawOverviewRoster(roster, results[2]);
    }

    drawOverviewTimes(results[3], cls);
}

// Assignments still open: for a student, the ones they have not submitted; for a teacher, the ones not yet
// submitted by every student of the class (all of them while the class has no students). null = unknown.
function pendingTaskCount(tasks) {
    if (!classAccess.teacher) {
        return classDone ? tasks.filter(function (t) { return !classDone.has(t.id); }).length : null;
    }
    if (!classDoneCounts) {
        return null;
    }
    return tasks.filter(function (t) { return !classStudentCount || (classDoneCounts[t.id] || 0) < classStudentCount; }).length;
}

// Fills the overview's task numbers, the upcoming deadlines list and the task progress bar.
function drawOverviewTasks(result) {
    const deadlines = document.getElementById("cw-deadlines");
    const progress = document.getElementById("cw-progress");
    deadlines.setAttribute("aria-busy", "false");
    progress.setAttribute("aria-busy", "false");

    if (result.stale) {
        return;
    }

    if (result.error) {
        const retry = `<button type="button" class="ghost" data-tab="overview">Try again</button>`;
        deadlines.innerHTML = classState("error", "check", "Could not load assignments", "Check your connection and try again.", retry);
        progress.innerHTML = "";
        document.getElementById("cw-completion").innerHTML = "";
        return;
    }

    const tasks = result.data.map(function (task) {
        return Object.assign({}, task, { due: classDue(task.due_date) });
    });

    const week = tasks.filter(function (t) { return t.due.days !== null && t.due.days >= 0 && t.due.days <= 7; });
    const overdue = tasks.filter(function (t) { return t.due.key === "overdue"; });
    const late = tasks.filter(function (t) { return taskState(t) === "overdue"; });
    const later = tasks.filter(function (t) { return t.due.key === "later"; });
    const undated = tasks.filter(function (t) { return t.due.key === "none"; });

    setClassStat("cw-stat-tasks", pendingTaskCount(tasks));
    setClassStat("cw-stat-week", week.length);
    setClassStat("cw-stat-overdue", late.length);

    drawOverviewCompletion(tasks);

    deadlines.innerHTML = week.length
        ? `<ul class="deadline-list">${week.map(function (t) {
            const done = classDone && classDone.has(t.id);
            return `
                <li class="deadline-row ${t.due.key}">
                    ${classDateBlock(t.due_date)}
                    <div>
                        <strong>${safe(t.title)}</strong>
                        <span class="badge ${t.due.badge}">${safe(taskDueText(t, t.due))}</span>
                        ${done ? taskStatusTag("submitted") : ""}
                    </div>
                </li>
            `;
        }).join("")}</ul>`
        : classState("empty", "calendar", "No deadlines this week", "Nothing is due in the next 7 days.",
            classAccess.assign ? `<button type="button" class="ghost" data-tab="assignments" data-task-new>Post an assignment</button>` : "");

    const passed = overdue.length;
    const dated = tasks.length - undated.length;
    const percent = dated ? Math.round((passed / dated) * 100) : 0;

    progress.innerHTML = tasks.length
        ? `
            <div class="cw-progress-top">
                <strong>${percent}%</strong>
                <span class="hint">of dated assignments are past their due date (${passed} of ${dated})</span>
            </div>
            ${classBar("Assignment status", [
                { key: "overdue", label: "Past due", value: overdue.length },
                { key: "soon", label: "Due in 7 days", value: week.length },
                { key: "later", label: "Later", value: later.length },
                { key: "none", label: "No due date", value: undated.length }
            ])}
        `
        : classState("empty", "check", "No assignments posted yet",
            classAccess.assign ? "Post the first assignment to start tracking progress." : "Assignments from your teacher will show here.",
            classAccess.assign ? `<button type="button" class="ghost" data-tab="assignments" data-task-new>Post an assignment</button>` : "");
}

// Students see their own done / to do; teachers see how much of the class has finished, overall and per subject.
function drawOverviewCompletion(tasks) {
    const box = document.getElementById("cw-completion");
    box.setAttribute("aria-busy", "false");

    if (!tasks.length) {
        box.innerHTML = `<p class="empty">No assignments posted yet.</p>`;
        return;
    }

    if (!classAccess.teacher) {
        if (!classDone) {
            box.innerHTML = `<p class="empty">Could not load your progress.</p>`;
            return;
        }
        const done = tasks.filter(function (t) { return classDone.has(t.id); }).length;
        const late = tasks.filter(function (t) { return !classDone.has(t.id) && t.due.key === "overdue"; }).length;
        box.innerHTML = `
            <div class="cw-progress-top">
                <strong>${Math.round((done / tasks.length) * 100)}%</strong>
                <span class="hint">of assignments done (${done} of ${tasks.length})</span>
            </div>
            ${classBar("My progress", [
                { key: "present", label: "Done", value: done },
                { key: "overdue", label: "Past due", value: late },
                { key: "none", label: "To do", value: tasks.length - done - late }
            ])}
        `;
        return;
    }

    if (!classDoneCounts) {
        box.innerHTML = `<p class="empty">Could not load assignment completion.</p>`;
        return;
    }
    if (!classStudentCount) {
        box.innerHTML = `<p class="empty">Completion shows once students join.</p>`;
        return;
    }

    const doneOf = function (list) {
        return list.reduce(function (sum, t) { return sum + Math.min(classDoneCounts[t.id] || 0, classStudentCount); }, 0);
    };
    const percentOf = function (list) {
        return Math.round((doneOf(list) / (list.length * classStudentCount)) * 100);
    };
    const total = doneOf(tasks);
    const possible = tasks.length * classStudentCount;
    const bySubject = classSubjects
        .map(function (s) { return { name: s.name, tasks: tasks.filter(function (t) { return t.subject_id === s.id; }) }; })
        .filter(function (s) { return s.tasks.length; });

    box.innerHTML = `
        <div class="cw-progress-top">
            <strong>${percentOf(tasks)}%</strong>
            <span class="hint">of assignments marked done by students (${total} of ${possible})</span>
        </div>
        ${classBar("Class completion", [
            { key: "present", label: "Done", value: total },
            { key: "none", label: "Not done", value: possible - total }
        ])}
        ${bySubject.length ? `
        <ul class="deadline-list">${bySubject.map(function (s) {
            return `<li class="deadline-row"><div><strong>${safe(s.name)}</strong><span class="hint">${percentOf(s.tasks)}% done · ${classPlural(s.tasks.length, "assignment")}</span></div></li>`;
        }).join("")}</ul>` : ""}
    `;
}

// Fills the overview's student count, class officers panel and today's attendance bar.
function drawOverviewRoster(roster, attendance) {
    const officersBox = document.getElementById("cw-officers");
    const attendanceBox = document.getElementById("cw-attendance");

    if (roster.error) {
        setClassStat("cw-stat-students", null);
        const failed = classState("error", "users", "Could not load the class list", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="overview">Try again</button>`);
        if (officersBox) { officersBox.innerHTML = failed; officersBox.setAttribute("aria-busy", "false"); }
        if (attendanceBox) { attendanceBox.innerHTML = failed; attendanceBox.setAttribute("aria-busy", "false"); }
        return;
    }

    const students = roster.data || [];
    setClassStat("cw-stat-students", students.length);

    const noStudents = classState("empty", "users", "No students yet",
        "Students appear here after they join with the class code.",
        openClass && classAccess.teacher ? `<button type="button" class="ghost" data-copy-code="${safeAttr(openClass.code)}">${classIcon("copy")}Copy class code</button>` : "");

    if (officersBox) {
        officersBox.setAttribute("aria-busy", "false");
        const officers = students.filter(function (s) { return s.is_officer; });

        officersBox.innerHTML = !students.length
            ? noStudents
            : officers.length
                ? `<ul class="officer-chips">${officers.map(function (s) {
                    return `<li><span class="mini-avatar" aria-hidden="true">${safe(classInitials(s.full_name))}</span><div><strong>${safe(s.full_name)}</strong><span class="hint">${safe(s.officer_title || "Officer")}</span></div></li>`;
                }).join("")}</ul>`
                : classState("empty", "users", "No officers yet", "Choose class officers and what they may do.",
                    `<button type="button" class="ghost" data-tab="officers">Choose officers</button>`);
    }

    if (attendanceBox) {
        attendanceBox.setAttribute("aria-busy", "false");

        if (!students.length) {
            attendanceBox.innerHTML = noStudents;
            return;
        }

        const counts = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
        const records = attendance && !attendance.error ? attendance.data : [];
        records.forEach(function (r) {
            if (counts[r.status] !== undefined) {
                counts[r.status]++;
            }
        });
        const marked = records.length;

        attendanceBox.innerHTML = `
            <div class="cw-progress-top">
                <strong>${marked ? Math.round(((counts.Present + counts.Late) / students.length) * 100) + "%" : "–"}</strong>
                <span class="hint">${marked ? "of students are in class today (present or late)" : "Attendance has not been taken today."}</span>
            </div>
            ${classBar("Today's attendance", [
                { key: "present", label: "Present", value: counts.Present },
                { key: "late", label: "Late", value: counts.Late },
                { key: "absent", label: "Absent", value: counts.Absent },
                { key: "excused", label: "Excused", value: counts.Excused },
                { key: "none", label: "Not marked", value: Math.max(students.length - marked, 0) }
            ])}
        `;
    }
}

// Shows this class's times by matching schedule entries to the class name or subject.
function drawOverviewTimes(result, cls) {
    const box = document.getElementById("cw-times");
    box.setAttribute("aria-busy", "false");

    if (result.error) {
        box.innerHTML = classState("error", "clock", "Could not load the schedule", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="overview">Try again</button>`);
        return;
    }

    const names = [cls.subject, cls.name]
        .filter(Boolean)
        .map(function (value) { return String(value).trim().toLowerCase(); });

    const rows = result.data
        .filter(function (row) { return names.indexOf(String(row.subject || "").trim().toLowerCase()) !== -1; })
        .sort(function (a, b) {
            return SCHEDULE_WEEK.indexOf(a.day) - SCHEDULE_WEEK.indexOf(b.day) || a.start_time.localeCompare(b.start_time);
        });

    box.innerHTML = rows.length
        ? rows.map(function (row) {
            return `
                <div class="schedule-item">
                    <div>
                        <strong>${safe(SCHEDULE_DAY_NAMES[row.day] || row.day)}</strong>
                        ${scheduleDetails(row)}
                    </div>
                </div>
            `;
        }).join("")
        : classState("empty", "clock", "No class times found",
            "No schedule entries match \"" + safe(cls.subject || cls.name) + "\" yet.", "");
}
