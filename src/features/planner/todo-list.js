// todo-list.js: saves changes to the dashboard's to-do list (drawn by ui/src/pages/dashboard.tsx).

// Saves a new task. Returns true when it was saved.
async function addTask(title, due) {
    const { data, error } = await supabaseClient.from("planner_items")
        .insert({ kind: "todo", title: title, due_date: due })
        .select("id, kind, title, body, due_date, done, created_at").single();
    if (error) {
        toast("Could not save the task. Please try again.");
        return false;
    }
    plannerTasks.push(data);
    educentralUi.refresh();
    return true;
}

// Changes one task (ticks it, or saves an edit) at once on screen, then in the database; undone if that fails.
async function setTask(id, change) {
    const task = plannerTasks.find(function (t) { return t.id === id; });
    if (!task) {
        return;
    }
    const before = Object.assign({}, task);
    Object.assign(task, change);
    educentralUi.refresh();
    const { error } = await supabaseClient.from("planner_items").update(change).eq("id", id);
    if (error) {
        Object.assign(task, before);
        educentralUi.refresh();
        toast("Could not save the change. Please try again.");
    }
}

// Deletes one task at once on screen, then in the database; put back if that fails.
async function deleteTask(id) {
    const before = plannerTasks;
    plannerTasks = plannerTasks.filter(function (t) { return t.id !== id; });
    educentralUi.refresh();
    const { error } = await supabaseClient.from("planner_items").delete().eq("id", id);
    if (error) {
        plannerTasks = before;
        educentralUi.refresh();
        toast("Could not delete the task. Please try again.");
    }
}
