// student-accounts.js: Student Accounts (teachers). Generate student accounts for a section, download their logins,
// and edit, reset or remove accounts. Account changes go through the manage-students server function, because
// creating users needs admin rights the browser must not have. The generator dialog is shared with User Management.

// Accounts shown in the directory.
let studentList = [];
let studentPhotos = {};

// The student open in the right-hand pane (id = their user_id), and the sections to move them to.
const studentView = { mode: "student", id: null };
let studentSections = [];

// Options for a section picker, from the sections in Class Management; the value is the class id.
function sectionChoices(sections, current) {
    const same = function (name) { return name.trim().toLowerCase() === String(current || "").trim().toLowerCase(); };
    return (sections.some(function (s) { return same(s.name); }) ? "" : `<option value="">${safe(current) || "No section yet"}</option>`)
        + sections.map(function (s) {
            return `<option value="${safeAttr(s.class_id)}"${same(s.name) ? " selected" : ""}>${safe(s.name)}${s.grade_level ? " · Grade " + s.grade_level : ""}${s.strand ? " " + safe(s.strand) : ""}</option>`;
        }).join("");
}

// A temporary password that stays hidden until its eye button is pressed.
const SECRET_DOTS = "•".repeat(10);
function secretHtml(password) {
    return `<span class="secret"><code>${SECRET_DOTS}</code><button type="button" class="icon-btn" data-secret="${safeAttr(password)}" aria-pressed="false" aria-label="Show password" title="Show password">${classIcon("eye")}</button></span>`;
}
document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-secret]");
    if (!button) {
        return;
    }
    const show = button.getAttribute("aria-pressed") !== "true";
    button.previousElementSibling.textContent = show ? button.dataset.secret : SECRET_DOTS;
    button.setAttribute("aria-pressed", String(show));
    button.title = show ? "Hide password" : "Show password";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = classIcon(show ? "eye-off" : "eye");
});

// Random 10-character temporary password without look-alike characters.
function makePassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(10));

    return Array.from(bytes).map(function (b) {
        return chars[b % chars.length];
    }).join("");
}

// Calls the manage-students server function and turns its errors into readable messages.
async function callStudentService(body) {
    const { data, error } = await supabaseClient.functions.invoke("manage-students", { body: body });

    if (error) {
        let message = "Could not reach the account service. Check that the function is deployed.";

        try {
            const detail = await error.context.json();
            if (detail && detail.error) {
                message = detail.error;
            }
        } catch (parseError) {
            console.error(parseError);
        }

        throw new Error(message);
    }

    return data;
}

// Draws the page: the bulk create form and the student directory.
async function renderStudents() {
    const content = document.getElementById("main-content");
    Object.assign(studentView, { mode: "student", id: null });

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>Student Accounts</h2>
                <p>Generate student accounts for a section and give students their login. Passwords are shown only once.</p>
            </div>
            <button type="button" data-st-new><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg>Generate student accounts</button>
        </div>
        <div class="ws-toolbar">
            <label class="search-field">
                <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
                <input type="search" id="student-search" placeholder="Search by name, ID or section" aria-label="Search students">
            </label>
            <p class="hint" id="student-count" aria-live="polite"></p>
        </div>
        <div class="ws" id="st-ws">
            <section class="ws-list-pane" aria-label="Students">
                <ul class="ws-list" id="student-directory" aria-busy="true"><li>${classSkeleton("rows", 6)}</li></ul>
            </section>
            <section class="ws-detail" id="st-pane" aria-label="Student details"></section>
        </div>
    `;

    document.getElementById("student-search").addEventListener("input", drawStudentDirectory);
    drawStudentDetail();
    loadStudentDirectory();
}

// Fills the right-hand pane: the chosen student, or a prompt.
function drawStudentDetail() {
    const pane = document.getElementById("st-pane");
    const ws = document.getElementById("st-ws");
    if (!pane) {
        return;
    }

    const row = studentList.find(function (r) { return r.user_id === studentView.id; });
    ws.classList.toggle("showing-detail", Boolean(row));
    pane.scrollTop = 0;

    if (!row) {
        pane.innerHTML = `<p class="ws-detail-empty">${studentList.length ? "Select a student to see their account." : "The student you choose appears here."}</p>`;
        return;
    }

    const photo = studentPhotos[row.user_id];
    pane.innerHTML = `
        <button type="button" class="ghost ws-back" data-st-back><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg>All students</button>
        <article class="ws-doc">
            <header class="ws-doc-head st-head">
                ${photo
                    ? `<img class="st-photo" src="${safe(photo)}" alt="Profile picture of ${safe(row.full_name)}">`
                    : `<span class="st-photo st-initials" aria-hidden="true">${safe(studentInitials(row.full_name))}</span>`}
                <div>
                    <h3 id="st-heading" tabindex="-1">${safe(row.full_name)}</h3>
                    <p class="hint">${photo ? "Profile picture added" : "No profile picture yet"}</p>
                </div>
            </header>
            <dl class="ws-facts">
                <div><dt>Student ID</dt><dd>${safe(row.student_id)}</dd></div>
                <div><dt>Section</dt><dd>${safe(row.section) || "None"}</dd></div>
                <div><dt>Signs in with</dt><dd>${safe(row.username || row.email) || "Their email, which only administrators can see"}</dd></div>
            </dl>
        </article>
        <div class="ws-form">
            <h4>Section</h4>
            <div class="ws-field">
                <label for="st-section">Move this student to another section</label>
                <div class="st-inline">
                    <select id="st-section">${sectionChoices(studentSections, row.section)}</select>
                    <button type="button" data-student-save="${row.user_id}">Move student</button>
                </div>
                <p class="hint">They move to that section in Class Management too. Attendance and scores stay with the old section.</p>
            </div>
        </div>
        <div class="ws-form">
            <h4>Account</h4>
            <p class="hint">A new temporary password replaces the old one, which stops working right away. Removing deletes the account and cannot be undone.</p>
            <div id="student-reset-note"></div>
            <div class="ws-actions">
                <button type="button" class="ghost" data-student-reset="${row.user_id}"><svg class="ico" aria-hidden="true"><use href="#i-key"/></svg>Reset password</button>
                <button type="button" class="ghost danger" data-student-remove="${row.user_id}"><svg class="ico" aria-hidden="true"><use href="#i-trash"/></svg>Remove account</button>
            </div>
        </div>
    `;
}

function studentInitials(name) {
    return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join("");
}

// Opening a student, adding one, and going back to the list on narrow screens.
document.addEventListener("click", function (event) {
    if (currentPage !== "students") {
        return;
    }
    const open = event.target.closest("[data-st-open]");
    if (open) {
        Object.assign(studentView, { mode: "student", id: open.dataset.stOpen });
        document.querySelectorAll("#student-directory .ws-row").forEach(function (row) {
            const on = row === open;
            row.classList.toggle("is-active", on);
            row.setAttribute("aria-current", on);
        });
        drawStudentDetail();
        focusStudentPane();
        return;
    }
    if (event.target.closest("[data-st-new]")) {
        openAccountGenerator(loadStudentDirectory);
        return;
    }
    if (event.target.closest("[data-st-back]")) {
        const id = studentView.id;
        Object.assign(studentView, { mode: "student", id: null });
        drawStudentDetail();
        const row = id && document.querySelector(`[data-st-open="${id}"]`);
        if (row) {
            row.focus();
        }
    }
});

// On narrow screens the pane replaces the list: bring it into view and move focus to its heading.
function focusStudentPane(keepFocus) {
    if (matchMedia(WORKSPACE_WIDE).matches) {
        return;
    }
    document.getElementById("st-pane").scrollIntoView({ block: "start" });
    if (!keepFocus) {
        document.getElementById("st-heading").focus({ preventScroll: true });
    }
}

// ======================================================================
// Generate student accounts (Student Accounts and User Management)
// ======================================================================
// Asks how many accounts, the school level and a section of that level; the server makes a unique random
// username, a login email and a temporary password for each, and enrols them in the section's class.
async function openAccountGenerator(done) {
    const dialog = openAppDialog("Generate student accounts", `
        <form class="app-dialog-form" novalidate>
            <label>Number of accounts
                <input type="number" name="count" min="1" max="100" step="1" value="10" inputmode="numeric" required>
            </label>
            <label>School level
                <select name="level" required>
                    <option value="">Choose...</option>
                    <option value="JHS">Junior High School</option>
                    <option value="SHS">Senior High School</option>
                </select>
            </label>
            <label>Section
                <select name="section" required disabled><option value="">Choose a school level first</option></select>
            </label>
            <p class="hint">Each student gets a unique username, a login email and a temporary password, and must choose a new password the first time they sign in. Sections come from Class Management.</p>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Generate accounts</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    const submit = form.querySelector('button[type="submit"]');
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });

    const { data: sections, error: loadError } = await supabaseClient.rpc("section_options");
    if (loadError) {
        error.textContent = "Could not load the sections. Close this and try again.";
    }
    form.elements.level.addEventListener("change", function () {
        const level = form.elements.level.value;
        const list = (sections || []).filter(function (s) { return s.school_level === level; });
        const select = form.elements.section;
        select.disabled = !level;
        select.innerHTML = !level ? `<option value="">Choose a school level first</option>`
            : list.length ? `<option value="">Choose...</option>` + list.map(function (s) {
                return `<option value="${safeAttr(s.class_id)}">${safe(s.name)} · Grade ${s.grade_level}${s.strand ? " " + safe(s.strand) : ""}</option>`;
            }).join("")
            : `<option value="">No ${level === "JHS" ? "Junior" : "Senior"} High sections yet. Create one in Class Management.</option>`;
    });

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const count = Number(form.elements.count.value);
        if (!Number.isInteger(count) || count < 1 || count > 100) {
            error.textContent = "Enter a number from 1 to 100.";
            form.elements.count.focus();
            return;
        }
        if (!form.elements.level.value) {
            error.textContent = "Choose a school level.";
            form.elements.level.focus();
            return;
        }
        if (!form.elements.section.value) {
            error.textContent = "Choose a section.";
            form.elements.section.focus();
            return;
        }
        error.textContent = "";
        submit.disabled = true;
        submit.textContent = "Generating " + count + "...";
        try {
            const result = await callStudentService({
                action: "generate", count: count, school_level: form.elements.level.value, class_id: form.elements.section.value
            });
            dialog.close();
            showGeneratedAccounts(result);
            if (done) {
                done();
            }
        } catch (problem) {
            error.textContent = problem.message;
            submit.disabled = false;
            submit.textContent = "Generate accounts";
        }
    });
}

// Shows the new logins once (username, login email, password) with a CSV download. Nothing is stored by the portal.
function showGeneratedAccounts(result) {
    const ok = result.results.filter(function (r) { return r.ok; });
    const failed = result.results.length - ok.length;
    const where = result.section + " · Grade " + result.grade_level + (result.strand ? " " + result.strand : "");
    const dialog = openAppDialog(ok.length + " student account" + (ok.length === 1 ? "" : "s") + " created", `
        <p class="hint">${safe(where)}. Passwords are shown only now: download or copy them before closing.${failed ? " " + failed + " could not be created; try again for those." : ""}</p>
        ${ok.length ? `<div class="table-wrap"><table>
            <thead><tr><th scope="col">#</th><th scope="col">Username</th><th scope="col">Login email</th><th scope="col">Password</th></tr></thead>
            <tbody>${ok.map(function (r, i) {
                return labelCells(["#", "Username", "Login email", "Password"], `<tr><td>${i + 1}</td><td><code>${safe(r.username)}</code></td><td><code>${safe(r.email)}</code></td><td>${secretHtml(r.password)}</td></tr>`);
            }).join("")}</tbody>
        </table></div>` : ""}
        <div class="app-dialog-actions">
            ${ok.length ? `<button type="button" class="ghost" data-gen-csv><svg class="ico" aria-hidden="true"><use href="#i-download"/></svg>Download CSV</button>` : ""}
            <button type="button" data-dialog-cancel>Done</button>
        </div>`, "lg");
    dialog.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    const csv = dialog.querySelector("[data-gen-csv]");
    if (csv) {
        csv.addEventListener("click", function () {
            const lines = [csvLine(["Username", "Login email", "Password", "Section", "Grade level", "Strand", "School level"])]
                .concat(ok.map(function (r) {
                    return csvLine([r.username, r.email, r.password, result.section, result.grade_level, result.strand || "",
                        result.school_level === "SHS" ? "Senior High School" : "Junior High School"]);
                }));
            downloadText("student-accounts-" + result.section.replace(/[^a-z0-9]+/gi, "-") + "-" + schoolNow().date + ".csv", lines.join("\r\n"), "text/csv");
        });
    }
}

// Loads all student accounts (student_directory database function).
async function loadStudentDirectory() {
    const [{ data, error }, sections] = await Promise.all([
        supabaseClient.rpc("student_directory"),
        supabaseClient.rpc("section_options")
    ]);

    const list = document.getElementById("student-directory");
    if (!list) {
        return;  // left the page while loading
    }
    list.setAttribute("aria-busy", "false");
    if (error) {
        list.innerHTML = "<li>" + classState("error", "student", "Could not load students", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="loadStudentDirectory()">Try again</button>`) + "</li>";
        return;
    }

    studentList = data;
    studentSections = sections.data || [];
    drawStudentDirectory();
    // Profile pictures arrive after the table so a slow storage call never hides the directory.
    studentPhotos = await idPhotoUrls(data.map(function (row) { return row.user_id; }));
    if (document.getElementById("student-directory")) {
        drawStudentDirectory();
    }
}

// Draws the directory list, filtered by the search box.
function drawStudentDirectory() {
    const list = document.getElementById("student-directory");
    if (!list) {
        return;
    }
    const term = field("student-search").toLowerCase();

    const shown = studentList.filter(function (row) {
        return [row.full_name, row.student_id, row.section].join(" ").toLowerCase().indexOf(term) !== -1;
    });

    document.getElementById("student-count").textContent = term
        ? shown.length + " of " + studentList.length + " students"
        : studentList.length + (studentList.length === 1 ? " student" : " students");

    // On wide screens keep a student open: the current one if still listed, else the first.
    if (studentView.mode === "student" && !shown.some(function (r) { return r.user_id === studentView.id; })) {
        studentView.id = shown.length && matchMedia(WORKSPACE_WIDE).matches ? shown[0].user_id : null;
    }

    list.innerHTML = shown.length ? shown.map(function (row) {
        const active = studentView.mode === "student" && row.user_id === studentView.id;
        const photo = studentPhotos[row.user_id];
        return `<li><button type="button" class="ws-row st-row${active ? " is-active" : ""}" data-st-open="${row.user_id}" aria-current="${active}">
            ${photo
                ? `<img class="st-avatar" src="${safe(photo)}" alt="">`
                : `<span class="st-avatar st-initials" aria-hidden="true">${safe(studentInitials(row.full_name))}</span>`}
            <span class="st-row-text">
                <span class="ws-row-title">${safe(row.full_name)}</span>
                <span class="ws-row-meta">${safe(row.student_id)}${row.section ? " · Section " + safe(row.section) : ""}</span>
            </span>
        </button></li>`;
    }).join("") : studentList.length ? `<li class="ws-note">No students match your search.</li>`
        : "<li>" + classState("empty", "student", "No student accounts yet", "Generate accounts for a section to get started.",
            `<button type="button" class="ghost" data-st-new>Generate student accounts</button>`) + "</li>";

    if (studentView.mode === "student") {
        drawStudentDetail();
    }
}

// Directory buttons: save changes (data-student-save), reset password (data-student-reset), remove (data-student-remove).
document.addEventListener("click", async function (event) {
    const save = event.target.closest("[data-student-save]");

    if (save) {
        const pick = document.getElementById("st-section");
        const student = studentList.find(function (row) { return row.user_id === save.dataset.studentSave; });
        const target = studentSections.find(function (s) { return s.class_id === pick.value; });
        if (!student || !target || target.name === student.section) {
            toast("Choose another section first.", "info");
            return;
        }

        save.disabled = true;
        const { error } = await supabaseClient.rpc("move_student", { p_user: student.user_id, p_class: target.class_id });
        save.disabled = false;

        if (error) {
            toast(/^(42501|P0002)$/.test(error.code) ? error.message : "Could not move the student. Please try again.");
            return;
        }

        toast(student.full_name + " is now in " + target.name + ".", "success");
        loadStudentDirectory();
        return;
    }

    const remove = event.target.closest("[data-student-remove]");

    if (remove) {
        const student = studentList.find(function (row) { return row.user_id === remove.dataset.studentRemove; });

        if (!student || !await askConfirm("Remove " + student.full_name + "? This will delete their account and cannot be undone.")) {
            return;
        }

        try {
            await callStudentService({ action: "remove", user_id: student.user_id });
        } catch (error) {
            toast(error.message);
            return;
        }

        toast(student.full_name + " was removed.", false);
        studentView.id = null;
        loadStudentDirectory();
        return;
    }

    const reset = event.target.closest("[data-student-reset]");

    if (reset) {
        const student = studentList.find(function (row) { return row.user_id === reset.dataset.studentReset; });

        if (!student || !await askConfirm("Make a new temporary password for " + student.full_name + "? The old password will stop working.")) {
            return;
        }

        const password = makePassword();

        try {
            await callStudentService({ action: "reset", user_id: student.user_id, password: password });
        } catch (error) {
            toast(error.message);
            return;
        }

        document.getElementById("student-reset-note").innerHTML = `
            <p class="status good">New password for ${safe(student.full_name)}: ${secretHtml(password)} (available only until you leave this student)</p>
        `;
    }
});
