// settings.js: the Settings page: one category at a time beside a vertical menu.

// Shows one settings category and marks it in the menu. focus moves to its heading (keyboard and screen readers).
function showSettingsSection(name, focus) {
    settingsSection = SETTINGS_SECTIONS.some(function (sec) { return sec[0] === name; }) ? name : "profile";
    document.querySelectorAll("[data-settings]").forEach(function (section) {
        section.hidden = section.dataset.settings !== settingsSection;
    });
    document.querySelectorAll("[data-settings-tab]").forEach(function (button) {
        const on = button.dataset.settingsTab === settingsSection;
        button.classList.toggle("active", on);
        if (on) {
            button.setAttribute("aria-current", "true");
            centerInRow(button);
        } else {
            button.removeAttribute("aria-current");
        }
    });
    if (focus) {
        const heading = document.getElementById("set-h-" + settingsSection);
        heading.tabIndex = -1;
        heading.focus();
    }
}

// Applies light or dark from the Settings page and remembers it.
function chooseTheme(theme) {
    switchTheme(theme);

    try {
        localStorage.setItem("theme", theme);
    } catch (error) {
        return;
    }
}

// Marks the theme card that is currently in use.
function markThemeChoices() {
    const theme = document.documentElement.getAttribute("data-theme");

    document.querySelectorAll("[data-theme-set]").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.themeSet === theme));
    });
}

// Settings categories, in menu order. Each one is a section of the page; the menu shows one at a time.
const SETTINGS_SECTIONS = [
    ["profile", "Personal information", "student"],
    ["account", "Account", "key"],
    ["privacy", "Privacy", "shield"],
    ["appearance", "Appearance", "sun"],
    ["notifications", "Notifications", "bell"],
    ["access", "Access", "check"]
];
let settingsSection = "profile";

// Draws the Settings page: a vertical menu of categories on the left, the chosen category on the right.
async function renderSettings() {
    const content = document.getElementById("main-content");
    const { data } = await supabaseClient.auth.getUser();
    if (currentPage !== "settings") {
        return;  // left the page while loading
    }
    const email = data && data.user ? data.user.email : "";
    const byUsername = email.endsWith("@" + LOGIN_DOMAIN);
    const role = currentProfile.is_admin ? "admin" : currentRole;
    const roleName = { admin: "Administrator", teacher: "Teacher", student: "Student" }[role];
    // What this account may do: the same rule the database applies (hasPermission mirrors has_perm).
    const perms = PERMISSIONS.filter(function (p) {
        return !(p.teacherOnly && currentRole !== "teacher") && !(p.studentOnly && currentRole !== "student");
    });

    content.innerHTML = `
        <h2>Settings</h2>
        <p>Manage your account and how the portal looks.</p>

        <div class="settings-layout">
            <nav class="settings-nav" aria-label="Settings categories">
                ${SETTINGS_SECTIONS.map(function (sec) {
                    return `<button type="button" class="cw-link" data-settings-tab="${sec[0]}"><svg class="ico" aria-hidden="true"><use href="#i-${sec[2]}"/></svg><span>${sec[1]}</span></button>`;
                }).join("")}
            </nav>

            <div class="settings-body">
            <section class="settings-section" data-settings="profile" aria-labelledby="set-h-profile">
                <h3 id="set-h-profile">Personal information</h3>
                <div class="settings-card">
                    <h4>Name</h4>
                    <form id="name-form">
                        <label>Full name <input type="text" id="set-name" value="${safeAttr(currentProfile.full_name)}" maxlength="120" required></label>
                        <button type="submit">Save name</button>
                    </form>
                    <p id="name-status" class="status"></p>
                </div>
                <div class="settings-card">
                    <h4>Profile picture</h4>
                    <div class="id-photo">
                        <div class="id-photo-frame" id="id-photo-preview">${ID_PHOTO_PLACEHOLDER}</div>
                        <div class="id-photo-side">
                            <p class="hint">A clear photo of your face. JPG, PNG or WebP, up to 10 MB. Visible to everyone signed in.</p>
                            <div class="row">
                                <button type="button" id="id-photo-choose">Upload</button>
                                <button type="button" class="ghost" id="id-photo-remove" hidden>Remove</button>
                            </div>
                            <input type="file" id="id-photo-file" accept="image/jpeg,image/png,image/webp" hidden>
                            <p id="id-photo-status" class="status" role="status"></p>
                        </div>
                    </div>
                </div>
                <div class="settings-card">
                    <h4>School details</h4>
                    <dl class="ws-facts">
                        <div><dt>Role</dt><dd>${safe(roleName)}</dd></div>
                        ${currentProfile.title ? `<div><dt>Title</dt><dd>${safe(currentProfile.title)}</dd></div>` : ""}
                        ${currentRole === "student" ? `
                        <div><dt>Section</dt><dd>${safe(currentProfile.section) || "Not set"}</dd></div>
                        <div><dt>Student ID</dt><dd>${safe(currentProfile.student_id) || "Not set"}</dd></div>` : ""}
                    </dl>
                    ${currentRole === "student" ? `<p class="hint">Your section and student ID are set by your teacher or the administrator.</p>` : ""}
                </div>
            </section>

            <section class="settings-section" data-settings="account" aria-labelledby="set-h-account" hidden>
                <h3 id="set-h-account">Account</h3>
                <div class="settings-card">
                    <h4>Sign-in</h4>
                    ${byUsername ? "" : `<label>Email <input type="text" name="account-email" value="${safeAttr(email)}" disabled></label>`}
                    <form id="username-form" novalidate>
                        <label>Username
                            <input type="text" id="set-username" value="${safeAttr(currentProfile.Username || "")}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" required aria-describedby="username-help">
                        </label>
                        <span class="hint" id="username-help">3 to 30 characters: lowercase letters, numbers, dots and underscores.${byUsername ? " You sign in with this username." : ""}</span>
                        <button type="submit">Save username</button>
                    </form>
                    <p id="username-status" class="status" role="status"></p>
                </div>
                <div class="settings-card">
                    <h4>Password</h4>
                    <form id="password-form" class="is-stacked" novalidate>
                        <input type="text" name="username" autocomplete="username" value="${safeAttr(currentProfile.Username || email)}" hidden>
                        <label>Current password <input type="password" id="set-current" autocomplete="current-password" required></label>
                        <label>New password <input type="password" id="set-pass" minlength="8" autocomplete="new-password" required aria-describedby="set-pass-help"></label>
                        <label>Confirm new password <input type="password" id="set-pass2" minlength="8" autocomplete="new-password" required></label>
                        <span class="hint" id="set-pass-help">At least 8 characters, with a letter and a number.</span>
                        <button type="submit">Change password</button>
                    </form>
                    <p id="pass-status" class="status" role="status"></p>
                </div>
                <div class="settings-card">
                    <h4>Session</h4>
                    <p class="hint">Signs you out of EduCentral on this device.</p>
                    <button type="button" id="settings-logout">Log out</button>
                </div>
            </section>

            <section class="settings-section" data-settings="privacy" aria-labelledby="set-h-privacy" hidden>
                <h3 id="set-h-privacy">Privacy</h3>
                <div class="settings-card">
                    <h4>Who sees what</h4>
                    <ul class="settings-facts">
                        <li><strong>Your name and profile picture</strong> are visible to everyone signed in to EduCentral.</li>
                        <li><strong>Your to-do list and cork board notes</strong> are private to your account.</li>
                        ${currentRole === "student" ? `
                        <li><strong>Flashcard sets</strong> are private unless you share one. The people, sections or classmates you choose can read a shared set, not change it.</li>
                        <li><strong>Reports and suggestions</strong> can be sent anonymously. A report sent to one person is read only by that person; one sent to all administrators, only by administrators.</li>
                        <li><strong>Your class work</strong> (assignments done, attendance, scores) is visible to your class's teachers.</li>` : `
                        <li><strong>Activity you perform</strong> (posting, reviewing, scheduling) is recorded in the activity logs, which administrators and, for class activity, the class's teachers can read.</li>`}
                    </ul>
                </div>
            </section>

            <section class="settings-section" data-settings="appearance" aria-labelledby="set-h-appearance" hidden>
                <h3 id="set-h-appearance">Appearance</h3>
                <div class="settings-card">
                    <h4>Theme</h4>
                    <div class="theme-cards">
                        ${[["light", "Light"], ["dark", "Dark"]].map(function (t) {
                            return `<button type="button" class="theme-card" data-theme-set="${t[0]}">
                                <span class="theme-preview ${t[0]}" aria-hidden="true"><span class="tp-side"><i></i><i></i><i></i></span><span class="tp-main"><b></b><span class="tp-panel"><i></i><i></i><em></em></span></span></span>
                                ${t[1]}
                            </button>`;
                        }).join("")}
                    </div>
                    <p class="hint">Saved on this device.</p>
                </div>
            </section>

            <section class="settings-section" data-settings="notifications" aria-labelledby="set-h-notifications" hidden>
                <h3 id="set-h-notifications">Notifications</h3>
                <div class="settings-card">
                    <h4>In-app notifications</h4>
                    <p class="hint">You are notified about new announcements for you, ${currentRole === "student" ? "new assignments in your class, the review of your reports and Lost and Found items, and schedule changes for your section" : "assignments posted in your classes, reports sent to you, Lost and Found items to review, and schedule changes"}. Red counts show how many are new; each one clears when you open what it is about.</p>
                    <p><strong id="set-unread">${notifState.unread}</strong> unread</p>
                    <button type="button" id="set-read-all"${notifState.unread ? "" : " disabled"}>Mark all as read</button>
                </div>
            </section>

            <section class="settings-section" data-settings="access" aria-labelledby="set-h-access" hidden>
                <h3 id="set-h-access">Access</h3>
                <div class="settings-card">
                    <h4>What your account can do</h4>
                    <p class="hint">${currentProfile.is_admin ? "Administrators can do everything below." : "Set by the administrator. Ask them if you need something else."}</p>
                    <ul class="settings-perms">${perms.map(function (p) {
                        const on = hasPermission(currentProfile, p.key);
                        return `<li class="${on ? "is-on" : ""}"><span class="badge ${on ? "approved" : ""}">${on ? "Allowed" : "Not allowed"}</span> ${safe(currentRole === "student" && p.studentLabel ? p.studentLabel : p.label)}</li>`;
                    }).join("")}</ul>
                </div>
            </section>
            </div>
        </div>
    `;

    content.querySelectorAll("[data-settings-tab]").forEach(function (button) {
        button.addEventListener("click", function () { showSettingsSection(button.dataset.settingsTab, true); });
    });
    showSettingsSection(settingsSection, false);
    document.getElementById("set-read-all").addEventListener("click", async function () {
        document.getElementById("notif-read-all").click();
        this.disabled = true;
        document.getElementById("set-unread").textContent = "0";
    });

    document.getElementById("name-form").addEventListener("submit", saveName);
    document.getElementById("username-form").addEventListener("submit", saveUsername);

    document.getElementById("id-photo-choose").addEventListener("click", function () {
        document.getElementById("id-photo-file").click();
    });
    document.getElementById("id-photo-file").addEventListener("change", uploadIdPhoto);
    document.getElementById("id-photo-remove").addEventListener("click", removeIdPhoto);
    drawIdPhoto();
    document.getElementById("password-form").addEventListener("submit", savePassword);

    document.getElementById("settings-logout").addEventListener("click", function () {
        document.getElementById("logout-button").click();
    });

    document.querySelectorAll("[data-theme-set]").forEach(function (button) {
        button.addEventListener("click", function () {
            chooseTheme(button.dataset.themeSet);
        });
    });

    markThemeChoices();
}
