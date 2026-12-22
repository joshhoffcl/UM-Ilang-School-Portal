// activity-table.js: the activity log as a table (class log and the Activity Logs page).

// The activity log as a table (class log and the admin Logs page). withStatus adds the Status column.
function activityTable(rows, withStatus) {
    if (!rows.length) {
        return `<p class="empty">No activity recorded yet.</p>`;
    }
    const roleName = { admin: "Administrator", teacher: "Teacher", student: "Student" };
    return `<div class="table-wrap"><table class="log-table">
        <thead><tr><th scope="col">User</th><th scope="col">Activity</th><th scope="col">Description</th><th scope="col">Date</th><th scope="col">Time</th>${withStatus ? `<th scope="col">Status</th>` : ""}</tr></thead>
        <tbody>${rows.map(function (r) {
            const at = new Date(r.created_at);
            return labelCells(["User", "Activity", "Description", "Date", "Time", "Status"], `<tr>
                <td><strong>${safe(r.actor_name || "System")}</strong>${r.actor_role ? `<span class="hint log-role">${roleName[r.actor_role] || ""}</span>` : ""}</td>
                <td>${safe(r.action)}</td>
                <td>${safe(r.description || "")}</td>
                <td><time datetime="${safeAttr(r.created_at)}">${at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</time></td>
                <td>${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</td>
                ${withStatus ? `<td>${r.status ? `<span class="badge log-status" data-status="${safeAttr(String(r.status).toLowerCase())}">${safe(r.status)}</span>` : ""}</td>` : ""}
            </tr>`);
        }).join("")}</tbody>
    </table></div>`;
}
