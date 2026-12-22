// people.js: names and roles of people by account id, cached for the session.

// "Name · Title" for the people in ids (title only when the administrator set one), from profile_labels.
// Returns { id: label }. Results are cached for the session; failures return what is known (callers fall back).
const personLabelCache = {};
const personRoleCache = {};  // "teacher" or "student", filled together with the labels
async function personLabels(ids) {
    const missing = Array.from(new Set(ids.filter(Boolean))).filter(function (id) { return !(id in personLabelCache); });
    if (missing.length) {
        const { data, error } = await supabaseClient.rpc("profile_labels", { p_ids: missing });
        if (!error) {
            data.forEach(function (row) {
                personRoleCache[row.id] = row.role;
                personLabelCache[row.id] = row.full_name + (row.title ? " · " + row.title : "");
            });
        }
    }
    return personLabelCache;
}
