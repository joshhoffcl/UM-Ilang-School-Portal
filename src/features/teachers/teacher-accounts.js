// teacher-accounts.js: creating a teacher account (administrators; the manage-students function does the work).

// ------------------------------------------------------------------ Add teacher, reset password, system notice

function openTeacherDialog() {
    const dialog = openAppDialog("Add a teacher account", `
        <form class="app-dialog-form" novalidate>
            <label>Full name <input type="text" name="full_name" maxlength="120" required autocomplete="off"></label>
            <label>Email <input type="email" name="email" required autocomplete="off"></label>
            <label><span>Title <span class="hint">(optional)</span></span> <input type="text" name="title" maxlength="80" placeholder="For example: Class Adviser"></label>
            <p class="hint">A temporary password is created and shown once. The teacher chooses their own at first sign-in.</p>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Create account</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!form.full_name.value.trim() || !form.email.checkValidity()) {
            error.textContent = "Enter the teacher's name and a valid email.";
            return;
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
            const r = await callStudentService({ action: "create_teacher", full_name: form.full_name.value, email: form.email.value, title: form.title.value });
            dialog.close();
            showCredentials("New teacher account", [{ ok: true, full_name: form.full_name.value.trim(), login: r.email, password: r.password }]);
            loadUsers();
        } catch (problem) {
            error.textContent = problem.message;
            submit.disabled = false;
        }
    });
}
