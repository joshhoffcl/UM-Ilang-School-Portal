// users.js: the User Management page, for administrators only. The database refuses anyone who is not an administrator
// (admin_user_list, admin_update_user); hiding the page is a nicety. A title is a label and never grants a permission.

let adminUsers = null;     // rows from admin_user_list, null until loaded
let adminQuery = "";
let adminPhotos = {};       // profile picture links by user id

async function renderUsers() {
    const content = document.getElementById("main-content");

    if (!currentProfile || !currentProfile.is_admin) {
        content.innerHTML = `<h2>User Management</h2><p class="empty">Only administrators can open this page.</p>`;
        return;
    }

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>User Management</h2>
                <p>Teacher and student accounts, their titles and what each may do.</p>
            </div>
            <div class="page-actions">
                <button type="button" class="ghost" data-admin-act="broadcast"><svg class="ico" aria-hidden="true"><use href="#i-bell"/></svg>Send system notice</button>
                <button type="button" class="ghost" data-admin-act="generate"><svg class="ico" aria-hidden="true"><use href="#i-student"/></svg>Generate student accounts</button>
                <button type="button" data-admin-act="teacher"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg>Add teacher</button>
            </div>
        </div>
        <label class="search-field um-search">
            <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
            <input type="search" id="um-search" placeholder="Search accounts" aria-label="Search accounts" autocomplete="off" value="${safeAttr(adminQuery)}">
        </label>
        <div class="um-grid">
            <section class="panel" aria-labelledby="um-teachers-h">
                <div class="panel-head"><h3 id="um-teachers-h">Teachers</h3><span class="hint" id="um-teachers-n"></span></div>
                <ul class="um-list" id="um-teachers" aria-busy="true"><li>${classSkeleton("rows", 5)}</li></ul>
            </section>
            <section class="panel" aria-labelledby="um-students-h">
                <div class="panel-head"><h3 id="um-students-h">Students</h3><span class="hint" id="um-students-n"></span></div>
                <ul class="um-list" id="um-students" aria-busy="true"><li>${classSkeleton("rows", 5)}</li></ul>
            </section>
        </div>
    `;

    document.getElementById("um-search").addEventListener("input", function (event) {
        adminQuery = event.target.value;
        drawUsers();
    });
    loadUsers();
}

async function loadUsers() {
    const { data, error } = await supabaseClient.rpc("admin_user_list");
    if (currentPage !== "users") {
        return;
    }
    if (error) {
        adminUsers = null;
        ["um-teachers", "um-students"].forEach(function (id) {
            const list = document.getElementById(id);
            list.setAttribute("aria-busy", "false");
            list.innerHTML = "<li>" + classState("error", "users", "Could not load accounts", "Check your connection and try again.",
            `<button type="button" class="ghost" data-admin-act="reload">Try again</button>`) + "</li>";
        });
        return;
    }
    adminUsers = data;
    drawUsers();
    // Pictures arrive after the list so a slow storage call never hides it.
    adminPhotos = await idPhotoUrls(data.map(function (u) { return u.id; }));
    if (currentPage === "users" && Object.keys(adminPhotos).length) {
        drawUsers();
    }
}

function drawUsers() {
    if (!adminUsers) {
        return;
    }
    const q = adminQuery.trim().toLowerCase();
    const match = function (u) {
        return !q || [u.full_name, u.username, u.email, u.title, u.section, u.student_id].join(" ").toLowerCase().indexOf(q) !== -1;
    };
    [["teacher", "um-teachers"], ["student", "um-students"]].forEach(function (pair) {
        const all = adminUsers.filter(function (u) { return u.role === pair[0]; });
        const shown = all.filter(match);
        const list = document.getElementById(pair[1]);
        list.setAttribute("aria-busy", "false");
        document.getElementById(pair[1] + "-n").textContent = shown.length === all.length ? String(all.length) : shown.length + " of " + all.length;
        list.innerHTML = shown.length ? shown.map(userRow).join("")
            : all.length ? `<li class="empty">No ${pair[0]}s match your search.</li>`
            : "<li>" + classState("empty", "users", "No " + pair[0] + " accounts yet", "Accounts you create appear here.", pair[0] === "teacher"
                ? `<button type="button" class="ghost" data-admin-act="teacher">Add teacher</button>`
                : `<button type="button" class="ghost" data-admin-act="generate">Generate student accounts</button>`) + "</li>";
    });
}

// What signs this account in: the username for generated accounts, otherwise the email.
function userLogin(u) {
    return u.email && u.email.endsWith("@" + LOGIN_DOMAIN) ? (u.username || "") : (u.email || "");
}

function userRow(u) {
    const extra = [u.title, u.role === "student" ? u.section : "", u.role === "student" && u.student_id ? "ID " + u.student_id : ""].filter(Boolean);
    return `
        <li class="um-row">
            ${adminPhotos[u.id]
                ? `<img class="st-avatar" src="${safeAttr(adminPhotos[u.id])}" alt="">`
                : `<span class="st-avatar st-initials" aria-hidden="true">${safe(studentInitials(u.full_name))}</span>`}
            <div class="um-who">
                <strong>${safe(u.full_name)}</strong>
                <span class="hint">${safe(extra.join(" · ") || (u.role === "teacher" ? "No title" : "No position"))}</span>
                <span class="hint um-login">${safe(userLogin(u))}</span>
            </div>
            <div class="um-tags">
                ${u.is_admin ? `<span class="badge new">Administrator</span>` : ""}
                ${u.can_moderate ? `<span class="badge approved">Moderator</span>` : ""}
                ${u.must_change_password ? `<span class="badge pending">Temporary password</span>` : ""}
                ${Object.keys(u.permissions || {}).length ? `<span class="badge">Custom permissions</span>` : ""}
            </div>
            <div class="um-menu">
                <button type="button" class="icon-btn" data-um-menu="${safeAttr(u.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions for ${safeAttr(u.full_name)}">
                    <svg class="ico" aria-hidden="true"><use href="#i-dots-v"/></svg>
                </button>
                <div class="um-popover" role="menu" hidden>
                    <button type="button" role="menuitem" data-um-edit="${safeAttr(u.id)}">Edit</button>
                    ${u.id !== currentUserId ? `<button type="button" role="menuitem" data-um-reset="${safeAttr(u.id)}">Reset password</button>` : ""}
                    ${u.id !== currentUserId ? `<button type="button" role="menuitem" class="is-danger" data-um-delete="${safeAttr(u.id)}">Delete account</button>` : ""}
                </div>
            </div>
        </li>`;
}

function closeUserMenus(except) {
    document.querySelectorAll(".um-popover").forEach(function (menu) {
        if (menu !== except) {
            menu.hidden = true;
            menu.previousElementSibling.setAttribute("aria-expanded", "false");
        }
    });
}

// ------------------------------------------------------------------ Edit dialog

async function openUserEditor(u) {
    const teacher = u.role === "teacher";
    const sections = teacher ? [] : (await supabaseClient.rpc("section_options")).data || [];
    const own = u.id === currentUserId;
    const perms = u.permissions || {};
    const modules = [];
    PERMISSIONS.forEach(function (p) {
        if (teacher ? p.studentOnly : p.teacherOnly) {
            return;
        }
        let group = modules.find(function (m) { return m.name === p.module; });
        if (!group) {
            group = { name: p.module, items: [] };
            modules.push(group);
        }
        group.items.push(p);
    });

    const dialog = openAppDialog("Edit " + u.full_name, `
        <form class="app-dialog-form um-edit" novalidate>
            <fieldset>
                <legend>Account</legend>
                <div class="um-fields">
                    <label>Full name <input type="text" name="full_name" maxlength="120" required value="${safeAttr(u.full_name)}"></label>
                    <label><span>${teacher ? "Title" : "Position"} <span class="hint">(optional)</span></span>
                        <input type="text" name="title" maxlength="80" value="${safeAttr(u.title || "")}" placeholder="${teacher ? "For example: Principal, Class Adviser" : "For example: Class President"}" aria-describedby="um-title-help">
                    </label>
                    ${teacher ? "" : `
                    <label>Section <select name="section">${sectionChoices(sections, u.section)}</select></label>
                    <label>Student ID <input type="text" name="student_id" maxlength="40" value="${safeAttr(u.student_id || "")}"></label>`}
                </div>
                <p class="hint" id="um-title-help">Shown next to their name, for example on announcements and events. A title does not give any permission.</p>
                <p class="hint">Signs in with: <strong>${safe(userLogin(u))}</strong>. Passwords are never shown; use Reset password to issue a new one.</p>
            </fieldset>

            <fieldset>
                <legend>Permissions</legend>
                <p class="hint">Ticked boxes are allowed. A permission left as the ${teacher ? "teacher" : "student"} default follows the default if it changes later.</p>
                <div class="um-perms">
                    ${modules.map(function (m) {
                        return `
                        <div class="um-perm-group">
                            <h4>${safe(m.name)}</h4>
                            ${m.items.map(function (p) {
                                const def = Boolean(p[u.role]);
                                const set = Object.prototype.hasOwnProperty.call(perms, p.key);
                                const note = teacher ? p.note : p.studentNote;
                                const on = u.is_admin || (set ? perms[p.key] === true : def);
                                return `
                                <label class="um-perm">
                                    <input type="checkbox" name="perm" value="${p.key}" data-default="${def}" ${on ? "checked" : ""} ${u.is_admin ? "disabled" : ""}>
                                    <span>${safe(teacher ? p.label : p.studentLabel || p.label)}
                                        <small class="hint">${set && perms[p.key] !== def ? "Changed from the default" : "Default: " + (def ? "allowed" : "not allowed")}${note ? " · " + safe(note) : ""}</small>
                                    </span>
                                </label>`;
                            }).join("")}
                        </div>`;
                    }).join("")}
                </div>
                ${u.is_admin ? `<p class="hint">Administrators can do everything, whatever is ticked here.</p>` : ""}
            </fieldset>

            ${teacher ? `
            <fieldset>
                <legend>Special access</legend>
                <label class="um-perm"><input type="checkbox" name="can_moderate" ${u.can_moderate ? "checked" : ""}>
                    <span>Moderator<small class="hint">Handles escalated reports. Cannot read reports sent to one person or to the administrators only.</small></span></label>
                <label class="um-perm"><input type="checkbox" name="is_admin" ${u.is_admin ? "checked" : ""} ${own ? "disabled" : ""}>
                    <span>Administrator<small class="hint">${own ? "You cannot remove your own administrator access. Another administrator can." : "Full access, including this page."}</small></span></label>
            </fieldset>` : ""}

            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Save changes</button>
            </div>
        </form>`, "lg");

    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });

    // Ticking Administrator shows all permissions as allowed (they are, while it stays ticked).
    if (form.is_admin) {
        form.is_admin.addEventListener("change", function () {
            form.querySelectorAll('input[name="perm"]').forEach(function (box) {
                box.disabled = form.is_admin.checked;
                if (form.is_admin.checked) {
                    box.checked = true;
                }
            });
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        error.textContent = "";
        const name = form.full_name.value.trim();
        if (!name) {
            error.textContent = "Enter the person's full name.";
            form.full_name.focus();
            return;
        }
        const makeAdmin = form.is_admin ? form.is_admin.checked : false;
        // Store only what differs from the role default, so defaults keep applying elsewhere. An administrator's
        // boxes are all ticked for display, so their stored permissions stay as they were.
        const permissions = {};
        if (u.is_admin || makeAdmin) {
            Object.assign(permissions, perms);
        } else {
            form.querySelectorAll('input[name="perm"]').forEach(function (box) {
                if (box.checked !== (box.dataset.default === "true")) {
                    permissions[box.value] = box.checked;
                }
            });
        }
        if (u.is_admin && !makeAdmin && !await askConfirm("Remove administrator access from " + u.full_name + "? They will lose this page and all extra permissions.")) {
            return;
        }

        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        const { error: saveError } = await supabaseClient.rpc("admin_update_user", {
            p_id: u.id,
            p_full_name: name,
            p_title: form.title.value.trim(),
            p_section: teacher ? null : u.section || "",
            p_student_id: form.student_id ? form.student_id.value.trim() : null,
            p_permissions: permissions,
            p_is_admin: makeAdmin,
            p_can_moderate: form.can_moderate ? form.can_moderate.checked : false
        });
        // A new section also moves the class membership, so it has its own database function.
        const target = sections.find(function (s) { return s.class_id === form.section.value && s.name !== u.section; });
        const moved = !saveError && target
            ? await supabaseClient.rpc("move_student", { p_user: u.id, p_class: target.class_id }) : { error: null };
        submit.disabled = false;
        if (moved.error) {
            error.textContent = "The other changes were saved, but the section could not be changed. Please try again.";
            return;
        }
        if (saveError) {
            // The database's own wording for rule failures (last administrator, own access, lengths).
            error.textContent = saveError.code === "23505" ? "That student ID is already used by another account."
                : /^(22023|42501|P0001)$/.test(saveError.code) ? saveError.message : "Could not save the changes. Please try again.";
            return;
        }
        dialog.close();
        delete personLabelCache[u.id];  // posts show the new name and title
        toast("Saved changes for " + name + ".", "success");
        if (u.id === currentUserId) {
            Object.assign(currentProfile, { full_name: name, title: form.title.value.trim() || null });
            fillUserChip(currentProfile);
        }
        loadUsers();
    });
}

// ------------------------------------------------------------------ Credentials shown once

// Shows new sign-in details once, with a CSV download. They are not stored anywhere by the portal.
function showCredentials(title, rows) {
    const ok = rows.filter(function (r) { return r.ok; });
    const failed = rows.filter(function (r) { return !r.ok; });
    const dialog = openAppDialog(title, `
        <p class="hint">${ok.length ? "Copy or download these now: passwords are shown only this once. Each person must choose a new password the first time they sign in." : ""}</p>
        ${ok.length ? `
        <div class="table-wrap"><table>
            <thead><tr><th scope="col">Name</th><th scope="col">Sign in with</th><th scope="col">Temporary password</th></tr></thead>
            <tbody>${ok.map(function (r) {
                return labelCells(["Name", "Sign in with", "Password"], `<tr><td>${safe(r.full_name)}</td><td><code>${safe(r.login)}</code></td><td>${secretHtml(r.password)}</td></tr>`);
            }).join("")}</tbody>
        </table></div>` : ""}
        ${failed.length ? `
        <h4>Not created (${failed.length})</h4>
        <ul class="um-failed">${failed.map(function (r) { return `<li><strong>${safe(r.full_name || "(no name)")}</strong>: ${safe(r.error)}</li>`; }).join("")}</ul>` : ""}
        <div class="app-dialog-actions">
            ${ok.length ? `<button type="button" class="ghost" data-cred-csv>Download CSV</button>` : ""}
            <button type="button" data-dialog-cancel>Done</button>
        </div>`, "lg");
    dialog.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    const csv = dialog.querySelector("[data-cred-csv]");
    if (csv) {
        csv.addEventListener("click", function () {
            const lines = [csvLine(["Full name", "Student ID", "Section", "Sign in with", "Temporary password"])]
                .concat(ok.map(function (r) { return csvLine([r.full_name, r.student_id || "", r.section || "", r.login, r.password]); }));
            downloadText("educentral-accounts-" + schoolNow().date + ".csv", lines.join("\r\n"), "text/csv");
        });
    }
}

// The server refuses administrators and teachers who still have classes or subjects (manage-students "remove").
async function deleteUserAccount(u) {
    if (u.is_admin) {
        toast("Remove administrator access from " + u.full_name + " first (Edit, then untick Administrator).", "warning");
        return;
    }
    if (!await askConfirm("Delete the account of " + u.full_name + " (" + userLogin(u) + ")? They can no longer sign in, and " +
        (u.role === "student" ? "their scores, attendance and class memberships are deleted" : "their access to classes is removed") + ". This cannot be undone.")) {
        return;
    }
    try {
        await callStudentService({ action: "remove", user_id: u.id });
        toast("Deleted the account of " + u.full_name + ".", "success");
    } catch (problem) {
        toast(problem.message);
    }
    loadUsers();
}

async function resetUserPassword(u) {
    if (!await askConfirm("Reset the password for " + u.full_name + "? Their current password stops working, and they must choose a new one when they sign in.")) {
        return;
    }
    try {
        const r = await callStudentService({ action: "reset", user_id: u.id });
        showCredentials("New temporary password", [{ ok: true, full_name: u.full_name, login: userLogin(u), password: r.password }]);
        loadUsers();
    } catch (problem) {
        toast(problem.message);
    }
}

// ------------------------------------------------------------------ Clicks

document.addEventListener("click", function (event) {
    if (currentPage !== "users") {
        return;
    }
    const target = event.target;
    const find = function (id) { return (adminUsers || []).find(function (u) { return u.id === id; }); };

    const act = target.closest("[data-admin-act]");
    if (act) {
        ({ teacher: openTeacherDialog, generate: function () { openAccountGenerator(loadUsers); }, broadcast: openBroadcastDialog, reload: loadUsers })[act.dataset.adminAct]();
        return;
    }

    const menuButton = target.closest("[data-um-menu]");
    if (menuButton) {
        const menu = menuButton.nextElementSibling;
        closeUserMenus(menu);
        menu.hidden = !menu.hidden;
        menuButton.setAttribute("aria-expanded", String(!menu.hidden));
        if (!menu.hidden) {
            menu.querySelector("button").focus();
        }
        return;
    }

    const edit = target.closest("[data-um-edit]");
    const reset = target.closest("[data-um-reset]");
    const remove = target.closest("[data-um-delete]");
    closeUserMenus(null);
    // The menu item disappears with its menu, so dialogs return focus to the account's menu button instead.
    const owner = (edit || reset || remove) && (edit || reset || remove).closest(".um-menu");
    if (owner) {
        owner.querySelector("[data-um-menu]").focus();
    }
    if (edit && find(edit.dataset.umEdit)) {
        openUserEditor(find(edit.dataset.umEdit));
    } else if (reset && find(reset.dataset.umReset)) {
        resetUserPassword(find(reset.dataset.umReset));
    } else if (remove && find(remove.dataset.umDelete)) {
        deleteUserAccount(find(remove.dataset.umDelete));
    }
});

// Menus: Escape closes and returns focus; Up/Down move between items.
document.addEventListener("keydown", function (event) {
    const menu = event.target.closest && event.target.closest(".um-popover");
    if (!menu) {
        return;
    }
    const items = Array.from(menu.querySelectorAll("[role=menuitem]"));
    if (event.key === "Escape") {
        closeUserMenus(null);
        menu.previousElementSibling.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const at = items.indexOf(event.target);
        items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    }
});
