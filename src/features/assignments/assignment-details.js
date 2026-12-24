// assignment-details.js: an assignment's full details, and each student's progress on it.

// Opens an assignment's full details, with the actions this user has.
function openTaskDialog(id) {
    const task = (classTasks || []).find(function (t) { return t.id === id; });
    if (task) {
        openAppDialog(task.title, `<div id="task-detail"></div>`, "lg").classList.add("is-xl");
        drawTaskDetail(id);
    }
}

// Draws the open details dialog (again after a student submits or unsubmits the task).
function drawTaskDetail(id) {
    const box = document.getElementById("task-detail");
    const task = (classTasks || []).find(function (t) { return t.id === id; });
    if (!box || !task) {
        return;
    }
    const access = classAccess;
    const status = taskState(task);
    const total = task.points == null ? null : scoreText(task.points);
    const earned = !access.teacher && classScores ? classScores[id] : null;
    const facts = [
        ["Teacher", personLabelCache[task.created_by] || ""],
        ["Section", className(task.class_id)],
        ["Subject", openSubject ? openSubject.name : subjectName(task.subject_id)],
        ["Type", taskTypeLabel(task.task_type)],
        ["Due", task.due_date ? classNiceDate(task.due_date) + (task.due_time ? " at " + time12(String(task.due_time)) : "") : "No due date"],
        ["Posted", postedAt(task.created_at)],
        ["Total score", total || ""],
        ["Your score", access.teacher || !total || !classScores ? "" : earned == null ? "Not graded yet" : scoreText(earned) + "/" + total],
        ["Completed by", access.teacher && classDoneCounts && classStudentCount ? Math.min(classDoneCounts[id] || 0, classStudentCount) + " of " + classPlural(classStudentCount, "student") : ""]
    ].filter(function (f) { return f[1]; });
    const part = function (title, text) {
        return text ? `<section class="ws-section"><h4>${title}</h4><p class="ws-body">${safe(text)}</p></section>` : "";
    };
    const mayChange = access.teacher || (task.created_by === currentUserId && access.assign);

    // 70/30: instructions then rubric on the left, the assignment's information on the right.
    box.innerHTML = `
        <div class="task-split">
        <div class="task-split-main">
        ${part("Instructions", task.instructions) || part("Instructions", task.details) || `<section class="ws-section"><h4>Instructions</h4><p class="hint">No instructions were added.</p></section>`}
        ${task.instructions ? part("Details", task.details) : ""}
        ${(task.attachments || []).length ? `<section class="ws-section"><h4>Images and files</h4>${postFilesHtml(task.attachments)}</section>` : ""}
        ${part("Rubric", task.criteria) || `<section class="ws-section"><h4>Rubric</h4><p class="hint">No rubric for this assignment.</p></section>`}
        ${!access.teacher && status ? `
        <div class="ctask-actions">
            ${status === "submitted"
                ? `<button type="button" class="ghost" data-task-step="undo" data-id="${safeAttr(id)}">Unsubmit</button>`
                : `<button type="button" data-task-step="done" data-id="${safeAttr(id)}">${classIcon("check")}Mark as done</button>`}
        </div>` : ""}
        ${mayChange ? `
        <div class="ctask-actions">
            <button type="button" class="ghost" data-task-edit="${safeAttr(id)}">Edit</button>
            ${access.teacher ? `
            <button type="button" class="ghost" data-task-progress="${safeAttr(id)}" aria-expanded="false" aria-controls="progress-${safeAttr(id)}">Student progress</button>
            ${total
                ? `<button type="button" class="ghost" data-task-scores="${safeAttr(id)}" aria-expanded="false" aria-controls="scores-${safeAttr(id)}">Scores</button>
                <button type="button" class="ghost" data-class-report="scores" data-id="${safeAttr(id)}">Export scores</button>`
                : `<span class="hint">Set a total score to enter student scores.</span>`}` : ""}
            <button type="button" class="danger" data-cdel="assignments" data-id="${safeAttr(id)}" data-group="${safeAttr(task.post_group)}">Remove</button>
        </div>
        <div class="ctask-scores" id="scores-${safeAttr(id)}" hidden></div>
        <div class="ctask-scores" id="progress-${safeAttr(id)}" hidden></div>` : ""}
        </div>
        <section class="task-split-side" aria-label="Assignment information">
            <h4>Assignment information</h4>
            <p class="task-detail-status">${status ? taskStatusTag(status) : ""}${newTag(task)}</p>
            <dl class="ws-facts">${facts.map(function (f) { return `<div><dt>${f[0]}</dt><dd>${safe(f[1])}</dd></div>`; }).join("")}</dl>
        </section>
        </div>
    `;
    loadPostFiles(box);
}

// Opens the Make a post dialog (post-dialog.js) for the open class or subject. editing: { task } or { announcement }.
function openWorkspacePost(type, editing) {
    openPostDialog(Object.assign({
        type: type,
        classIds: openSubject ? openSubject.classes.map(function (c) { return c.id; }) : [openClass.id],
        subjectId: openSubject ? openSubject.id : classTaskSubject === "all" ? "" : classTaskSubject,
        done: type === "assignment" ? reloadTasks : reloadAnnouncements
    }, editing));
}

// Reloads whichever assignment list is on screen: the subject's or the class's.
function reloadTasks() {
    if (openSubject) {
        loadSubjectTasks();
    } else {
        loadAssignments(true);
    }
}

// Teacher: opens or closes each student's status for one assignment (the same rule students see).
async function toggleTaskProgress(taskId) {
    const box = document.getElementById("progress-" + taskId);
    const button = document.querySelector('[data-task-progress="' + taskId + '"]');
    const task = (classTasks || []).find(function (t) { return t.id === taskId; });
    if (!box || !task) {
        return;
    }
    box.hidden = !box.hidden;
    button.setAttribute("aria-expanded", String(!box.hidden));
    if (box.hidden) {
        return;
    }
    box.innerHTML = classSkeleton("rows", 2);

    const results = await Promise.all([
        supabaseClient.rpc("class_roster", { p_class: task.class_id }),
        supabaseClient.from("assignment_completions").select("student_id, completed_at").eq("assignment_id", taskId)
    ]);
    if (results[0].error || results[1].error) {
        box.innerHTML = `<p class="status bad">Could not load student progress. Please try again.</p>`;
        return;
    }
    if (!results[0].data.length) {
        box.innerHTML = `<p class="hint">No students have joined this class yet.</p>`;
        return;
    }

    const rows = {};
    results[1].data.forEach(function (row) { rows[row.student_id] = row; });
    const now = schoolNow().stamp;
    const students = results[0].data.map(function (s) {
        return { name: s.full_name || "Student", status: assignmentStatus(task, rows[s.student_id], now) };
    }).sort(function (a, b) {
        const order = TASK_STATUSES.map(function (x) { return x.key; });
        return order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name);
    });
    const counts = TASK_STATUSES.map(function (s) {
        return classPlural(students.filter(function (x) { return x.status === s.key; }).length, "student") + " " + s.label.toLowerCase();
    });

    box.innerHTML = `
        <p class="hint">${safe(counts.join(" · "))}</p>
        <ul class="score-rows">
            ${students.map(function (s) {
                return `<li><span>${safe(s.name)}</span>${taskStatusTag(s.status)}</li>`;
            }).join("")}
        </ul>`;
}
