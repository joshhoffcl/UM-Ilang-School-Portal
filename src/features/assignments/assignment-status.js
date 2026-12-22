// assignment-status.js: task types, due dates and the status shown for an assignment.

// Display name for a stored task type, e.g. "Quiz" becomes "Practice quiz".
function taskTypeLabel(value) {
    const type = TASK_TYPES.find(function (t) { return t[0] === value; });
    return type ? type[1] : value || "Assignment";
}

// The <option> list for the task type menu.
function taskTypeOptions() {
    return TASK_TYPES.map(function (t) {
        return `<option value="${safeAttr(t[0])}">${safe(t[1])}</option>`;
    }).join("");
}

// The due badge text, with the due time when one is set.
function taskDueText(task, due) {
    return due.label + (task.due_date && task.due_time ? " at " + time12(String(task.due_time)) : "");
}

// Student: this assignment's status (logic.js assignmentStatus), from what they started and submitted.
function myTaskStatus(task) {
    const row = classDone && classDone.has(task.id) ? { completed_at: true }
        : classStarted && classStarted.has(task.id) ? { completed_at: null } : null;
    return assignmentStatus(task, row, schoolNow().stamp);
}

// The status an assignment is shown with: the student's own, or for a teacher whether it is past due.
// "" when the student's progress could not be loaded, rather than a wrong status.
function taskState(task) {
    if (classAccess && classAccess.teacher) {
        return assignmentStatus(task, null, schoolNow().stamp);
    }
    return classDone && classStarted ? myTaskStatus(task) : "";
}

// A coloured status label: blue Upcoming, amber In progress, green Completed, red Past due.
function taskStatusTag(status) {
    const item = TASK_STATUSES.find(function (s) { return s.key === status; });
    return `<span class="task-status" data-status="${status}">${safe(item.label)}</span>`;
}
