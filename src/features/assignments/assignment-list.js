// assignment-list.js: loads a class's assignments and draws the Assignments section.

// Loads the open class's tasks with everything that goes with them: this student's scores, the class's subjects,
// and completion data (counts per task for teachers, the student's own done tasks for students).
// Uses the cached tasks unless force is true. Returns { data }, { error } or { stale } (the user switched class meanwhile).
async function loadClassTasks(force) {
    if (classTasks && !force) {
        return { data: classTasks };
    }

    const cls = openClass;
    const results = await Promise.all([
        supabaseClient
            .from("assignments")
            .select("*")
            .eq("class_id", cls.id)
            .order("due_date", { ascending: true }),
        classAccess.teacher
            ? { data: [] }
            : supabaseClient.from("assignment_scores").select("assignment_id, score").eq("student_id", currentUserId),
        supabaseClient.from("subject_classes").select("subjects(id, name, teacher_id)").eq("class_id", cls.id),
        classAccess.teacher
            ? supabaseClient.rpc("class_completion_counts", { p_class: cls.id })
            : supabaseClient.from("assignment_completions").select("assignment_id, completed_at").eq("student_id", currentUserId),
        classAccess.teacher
            ? supabaseClient.from("class_members").select("student_id", { count: "exact", head: true }).eq("class_id", cls.id)
            : { count: 0 }
    ]);
    const { data, error } = results[0];

    if (openClass !== cls) {
        return { stale: true };
    }
    if (error) {
        return { error: error };
    }

    // Subjects are optional extras: if they fail to load, tasks still show, just without subject tags.
    classSubjects = (results[2].data || [])
        .map(function (row) { return row.subjects; })
        .filter(Boolean)
        .sort(function (a, b) { return a.name.localeCompare(b.name); });

    // null = scores could not be loaded, so show none rather than a wrong "Not graded yet".
    classScores = results[1].error ? null : {};
    (results[1].data || []).forEach(function (row) { classScores[row.assignment_id] = row.score; });

    // Same rule for completions: null hides progress instead of showing a wrong 0%.
    const done = results[3];
    if (classAccess.teacher) {
        classDone = null;
        classDoneCounts = done.error || results[4].error ? null : {};
        if (classDoneCounts) {
            done.data.forEach(function (row) { classDoneCounts[row.assignment_id] = Number(row.done); });
        }
        classStudentCount = results[4].count || 0;
    } else {
        classDoneCounts = null;
        // A row with completed_at = Completed; a row without = In progress; no row = Upcoming (or Past due).
        classDone = done.error ? null : new Set(done.data.filter(function (row) { return row.completed_at; }).map(function (row) { return row.assignment_id; }));
        classStarted = done.error ? null : new Set(done.data.filter(function (row) { return !row.completed_at; }).map(function (row) { return row.assignment_id; }));
    }

    classTasks = data;
    return { data: data };
}

// Assignments section: search, filters and the assignment cards. Posting and editing use the Make a post dialog.
function tabAssignments() {
    const box = document.getElementById("class-tab");
    const access = classAccess;
    // Students filter by their own progress; teachers by due date (their view spans every student).
    const filters = access.teacher
        ? [["all", "All"], ["upcoming", "Upcoming"], ["overdue", "Past due"], ["none", "No due date"]]
        : [["all", "All"]].concat(TASK_STATUSES.map(function (s) { return [s.key, s.label]; }));
    if (!filters.some(function (f) { return f[0] === classTaskFilter; })) {
        classTaskFilter = classTaskFilter === "upcoming" ? "not-started" : "all";
    }

    box.innerHTML = `
        ${sectionHead("Assignments", "Loading tasks...",
            access.assign ? `<button type="button" data-cw-post="assignment">${classIcon("plus")}New assignment</button>` : "")}

        <div class="class-toolbar">
            <label class="search-field">
                ${classIcon("search")}
                <input type="search" id="task-search" placeholder="Search tasks" aria-label="Search tasks" autocomplete="off" value="${safeAttr(classTaskQuery)}">
            </label>
            <select id="task-subject" aria-label="Filter by subject" hidden></select>
        </div>
        <div class="chip-filters" role="group" aria-label="Filter tasks">
            ${filters.map(function (f) {
                const on = f[0] === classTaskFilter;
                return `<button type="button" class="chip${on ? " active" : ""}" data-ctask-filter="${f[0]}" aria-pressed="${on}">${f[1]}</button>`;
            }).join("")}
        </div>
        <div id="assign-list" aria-busy="true">${classSkeleton("rows", 3)}</div>
    `;

    document.getElementById("task-search").addEventListener("input", function (event) {
        classTaskQuery = event.target.value;
        drawAssignments();
    });

    document.getElementById("task-subject").addEventListener("change", function (event) {
        classTaskSubject = event.target.value;
        drawAssignments();
    });

    loadAssignments(false);
}

// The subject filter is filled once classSubjects has loaded for this class.
function fillSubjectControls() {
    const options = classSubjects.map(function (s) {
        return `<option value="${safeAttr(s.id)}">${safe(s.name)}</option>`;
    }).join("");

    const filter = document.getElementById("task-subject");
    if (filter) {
        if (classTaskSubject !== "all" && !subjectName(classTaskSubject)) {
            classTaskSubject = "all";
        }
        filter.innerHTML = `<option value="all">All subjects</option>` + options;
        filter.value = classTaskSubject;
        filter.hidden = !classSubjects.length;
    }
}

// Loads tasks for the Assignments section, then fills the subject menus and draws the list.
async function loadAssignments(force) {
    if (!document.getElementById("assign-list")) {
        return;
    }

    const result = await loadClassTasks(force);
    const list = document.getElementById("assign-list");

    if (result.stale || !list) {
        return;
    }

    list.setAttribute("aria-busy", "false");

    if (result.error) {
        document.getElementById("cw-section-note").textContent = "";
        list.innerHTML = classState("error", "check", "Could not load tasks", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="assignments">Try again</button>`);
        return;
    }

    fillSubjectControls();
    drawAssignments();

    // Teacher names on the cards; the list shows without them until they arrive.
    await personLabels(result.data.map(function (t) { return t.created_by; }));
    drawAssignments();

    if (classOpenTask) {
        const wanted = classOpenTask;
        classOpenTask = "";
        openTaskDialog(wanted);
    }
}

// Draws the task list using the current search and filters, with badges, scores, completion and actions.
function drawAssignments() {
    const list = document.getElementById("assign-list");
    const note = document.getElementById("cw-section-note");

    if (!list || !classTasks) {
        return;
    }

    const access = classAccess;
    const query = classTaskQuery.trim().toLowerCase();

    const tasks = classTasks.map(function (task) {
        return Object.assign({}, task, { due: classDue(task.due_date) });
    }).sort(function (a, b) {
        if (!a.due_date || !b.due_date) {
            return a.due_date ? -1 : b.due_date ? 1 : 0;
        }
        return a.due_date.localeCompare(b.due_date);
    });

    const studentView = !access.teacher && classDone && classStarted;
    tasks.forEach(function (task) { task.status = taskState(task); });

    const shown = tasks.filter(function (task) {
        if (studentView && classTaskFilter !== "all" && task.status !== classTaskFilter) {
            return false;
        }
        if (classTaskFilter === "upcoming" && (task.due.days === null || task.status === "overdue")) {
            return false;
        }
        if (classTaskFilter === "overdue" && task.status !== "overdue") {
            return false;
        }
        if (classTaskFilter === "none" && task.due.key !== "none") {
            return false;
        }
        if (classTaskSubject !== "all" && task.subject_id !== classTaskSubject) {
            return false;
        }
        return !query || [task.title, task.details, task.instructions, task.criteria, taskTypeLabel(task.task_type)].join(" ").toLowerCase().indexOf(query) !== -1;
    });

    note.textContent = tasks.length
        ? (shown.length === tasks.length ? classPlural(tasks.length, "assignment") : "Showing " + shown.length + " of " + classPlural(tasks.length, "assignment"))
        : "No assignments yet";

    if (!tasks.length) {
        list.innerHTML = access.assign
            ? classState("empty", "check", "No assignments yet", "Post the first assignment for this class.",
                `<button type="button" data-cw-post="assignment">${classIcon("plus")}New assignment</button>`)
            : classState("empty", "check", "No assignments yet", "Your teacher hasn't posted any assignments for this class.", "");
        return;
    }

    if (!shown.length) {
        list.innerHTML = classState("empty", "search", "No assignments match", "Try another word, or show all assignments.",
            `<button type="button" class="ghost" data-ctask-clear>Clear search and filters</button>`);
        return;
    }

    // Students: grouped by status, past due first (one group when a status filter is on).
    const groups = studentView
        ? TASK_STATUSES.map(function (s) {
            return { key: s.key, label: s.label, tasks: shown.filter(function (t) { return t.status === s.key; }) };
        }).filter(function (g) { return g.tasks.length; }).sort(function (a, b) { return (b.key === "overdue") - (a.key === "overdue"); })
        : [{ key: "", label: "", tasks: shown }];

    list.innerHTML = groups.map(function (group) {
        return `
        ${group.label && groups.length > 1 ? `<h4 class="ctask-group">${safe(group.label)} <span class="hint">${group.tasks.length}</span></h4>` : ""}
        <ul class="task-cards">${group.tasks.map(taskCard).join("")}</ul>`;
    }).join("");
}

// One assignment as a card: title, teacher, due date and status. Opens the full details (openTaskDialog).
function taskCard(task) {
    const status = taskState(task);
    const by = personLabelCache[task.created_by];
    return `
        <li>
            <button type="button" class="task-card" data-status="${status}" data-task-open="${safeAttr(task.id)}">
                <span class="task-card-top">
                    <span class="task-card-type">${safe([openSubject ? className(task.class_id) : subjectName(task.subject_id), taskTypeLabel(task.task_type)].filter(Boolean).join(" · "))}</span>
                    ${isNewPost(task.created_at) && status !== "submitted" ? `<span class="badge-new">New</span>` : ""}
                </span>
                <strong>${safe(task.title)}</strong>
                <span class="task-card-by">${by ? safe(by) : "&nbsp;"}</span>
                <span class="task-card-foot">
                    <span>${task.due_date ? "Due " + safe(classNiceDate(task.due_date) + (task.due_time ? ", " + time12(String(task.due_time)) : "")) : "No due date"}</span>
                    ${status ? taskStatusTag(status) : ""}
                </span>
            </button>
        </li>`;
}
