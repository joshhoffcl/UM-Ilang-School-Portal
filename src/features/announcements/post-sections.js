// post-sections.js: saves one post (announcement or assignment) to several classes.

// Class ids of every copy of a post (rows sharing post_group), as far as this user may see.
async function postSections(table, group) {
    const { data, error } = await supabaseClient.from(table).select("class_id").eq("post_group", group);
    return error ? null : data.map(function (row) { return row.class_id; });
}

// "" when a post was saved. The database words a problem with its files itself (code 22023).
function postProblem(error, rows, fallback) {
    return error ? (error.code === "22023" ? error.message : fallback) : rows && !rows.length ? fallback : "";
}

// Creates a post in the ticked sections, or makes an existing post's copies match them:
// updates every copy, adds copies for new sections, removes copies for unticked ones (after asking).
// Returns an error message, "" on success, or null when the user cancelled.
// shortcut: three requests, not one transaction; a failure part-way leaves some sections updated — move into an RPC if that matters.
async function savePostToSections(table, values, pickedIds, group, existingIds) {
    const added = pickedIds.filter(function (id) { return existingIds.indexOf(id) === -1; });
    const removed = existingIds.filter(function (id) { return pickedIds.indexOf(id) === -1; });

    if (removed.length && !await askConfirm("Remove this from " + classPlural(removed.length, "section") + "? " +
        (table === "assignments" ? "Their scores and completions go too." : "Students there will no longer see it."))) {
        return null;
    }

    // Remove first: a changed subject must not be checked against sections that are going away.
    if (removed.length) {
        const { error } = await supabaseClient.from(table).delete().eq("post_group", group).in("class_id", removed);
        if (error) {
            return "Could not remove it from the unticked sections. Please try again.";
        }
    }

    if (existingIds.length > removed.length) {
        const { data, error } = await supabaseClient.from(table).update(values).eq("post_group", group).select("id");
        const problem = postProblem(error, data, "Could not save the changes. Please try again.");
        if (problem) {
            return problem;
        }
    }

    if (added.length) {
        const { error } = await supabaseClient.from(table).insert(added.map(function (classId) {
            return Object.assign({}, values, { class_id: classId, post_group: group, created_by: currentUserId });
        }));
        if (error) {
            return postProblem(error, null, "Could not post to the new sections. Please try again.");
        }
    }

    return "";
}
