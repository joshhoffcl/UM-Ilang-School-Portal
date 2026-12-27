// privacy-settings.js: Settings > Privacy: who sees what, what EduCentral keeps and why, the user's rights and who to ask.
// Each line under "Who sees what" describes a rule the database enforces (supabase/migrations). Change the two together.

// Who can see something: the icon and text of its label. The key also picks the colour (.privacy-who in settings.css).
const PRIVACY_WHO = {
    everyone: ["eye", "Visible to others"],
    self: ["lock", "Private"],
    admins: ["shield", "Administrators only"],
    teachers: ["users", "Class teachers"],
    chosen: ["student", "You choose"]
};

// Who sees what, as [icon, title, text, who]. byUsername: the account signs in with a username, not an email.
function privacyRows(byUsername) {
    return [
        ["student", "Name and profile picture", "Visible to other users signed in to EduCentral.", "everyone"],
        ["mail", "Email address", "Accessible only to authorized administrators and used for account identification."
            + (byUsername ? " You sign in with a username, so EduCentral has no email address for you." : ""), "admins"],
        ["pin", "To-do list and cork board notes", "Private to your account and not visible to other students or teachers.", "self"],
        ["cards", "Flashcards and study materials", "Private to your account unless you choose to share them. People you share a set with can read it, not change it.", "self"],
        ["book", "Class activities", currentRole === "student"
            ? "Information related to class participation may be accessible to your assigned teachers: your assignments, attendance and scores, and the class's activity log. A classmate your teacher lets take attendance also sees the class list and attendance."
            : "Information related to class participation may be accessible to the teachers assigned to that class: assignments, attendance and scores, and the class's activity log. Students see their own assignments and scores.", "teachers"],
        ["clock", "Activity logs", "Certain activities, such as posting, reviewing, and scheduling, may be recorded and accessed by authorized administrators.", "admins"],
        ["flag", "Reports and suggestions", "You can send them without your name. A report sent to one person is read only by that person; one sent to all administrators, only by administrators.", "chosen"]
    ];
}

// One part of the second card: its heading and sentence, then its content (beside them when there is room).
function privacyPart(icon, title, text, content) {
    return `<div class="privacy-part"><div><h4>${classIcon(icon)}${title}</h4><p>${text}</p></div><div>${content}</div></div>`;
}

function privacyPoints(items) {
    return `<ul class="privacy-points">${items.map(function (item) { return `<li>${item}</li>`; }).join("")}</ul>`;
}

// The whole section, placed by renderSettings.
function privacyHtml(byUsername) {
    const student = currentRole === "student";
    // The same rule as the report form (report-form.js): without it there is nothing to open.
    const canWrite = !student || hasPermission(currentProfile, "reports.submit");
    const go = function (target, icon, label) {
        return `<button type="button" class="ghost" data-privacy-go="${target}">${classIcon(icon)}${label}</button>`;
    };

    return `
        <p>Manage your personal information, control your privacy, and understand how EduCentral handles your data.</p>
        <div class="settings-card">
            <h4>${classIcon("eye")}Who sees what</h4>
            <p>Understand what information is visible to other users and administrators.</p>
            <ul class="privacy-list">${privacyRows(byUsername).map(function (row) {
                const who = PRIVACY_WHO[row[3]];
                return `<li>${classIcon(row[0])}<div><strong>${row[1]}</strong><p>${row[2]}</p></div><span class="badge privacy-who" data-who="${row[3]}">${classIcon(who[0])}${who[1]}</span></li>`;
            }).join("")}</ul>
        </div>
        <div class="settings-card">
            ${privacyPart("student", "Personal information", "EduCentral collects and stores information needed to provide its school-related services.", privacyPoints([
                "Full name",
                "Email address, or a username if that is how you sign in",
                "Account type (Student or Teacher)",
                "Profile picture, if you add one",
                "Class and academic information, such as " + (student ? "your section, student ID, assignments, attendance and scores" : "your title, classes, subjects and schedule")
            ]) + `<p>What you post or send, and a record of your actions, are also kept. <a href="privacy.html" target="_blank" rel="noopener">Read the full privacy notice</a></p>`)}
            ${privacyPart("gear", "How we use your information", "Your information is used to:", privacyPoints([
                "Manage your EduCentral account.",
                "Provide access to school-related features.",
                "Organize classes, schedules, and academic activities.",
                "Send important announcements and notifications.",
                "Maintain the security and proper operation of the portal."
            ]))}
            ${privacyPart("shield", "Data protection and security", "EduCentral aims to protect user information through appropriate security measures.", privacyPoints([
                "Account authentication helps prevent unauthorized access.",
                "Access to personal information is limited according to user roles.",
                "Personal information should not be shared with unauthorized individuals.",
                "Security practices are reviewed to help protect stored information."
            ]))}
            ${privacyPart("check", "Your privacy rights", "You have the right to:", privacyPoints([
                "Review your personal account information.",
                "Update incorrect profile information.",
                "Manage your account password.",
                "Request assistance regarding your personal information.",
                "Report suspected unauthorized access or privacy concerns."
            ]) + `<div class="row">${go("profile", "student", "Edit profile")}${go("password", "key", "Change password")}${canWrite ? go("support", "mail", "Contact support") : ""}</div>`)}
            ${privacyPart("users", "Privacy contact", "If you have questions, concerns, or requests regarding your personal information, contact your school's authorized administrator or the EduCentral support team.", `
                <dl class="ws-facts">
                    <div><dt>School administrators</dt><dd id="privacy-admins"></dd></div>
                    <div><dt>How to reach them</dt><dd>${canWrite
                        ? "Contact support, above, sends your message to every administrator. Only they can read it, and you can hide your name."
                        : "Your account cannot send messages here. Talk to an administrator at school."}</dd></div>
                </dl>`)}
        </div>`;
}

// Fills in the administrators' names the first time the section is shown. They come from the list the report form
// offers, which leaves out the person asking.
async function loadPrivacyAdmins() {
    const box = document.getElementById("privacy-admins");
    if (box.dataset.asked) {
        return;
    }
    box.dataset.asked = "yes";
    box.innerHTML = '<span class="sk sk-line w40"></span>';
    const { data, error } = await supabaseClient.rpc("report_recipients");
    if (!box.isConnected) {
        return;  // left the page while loading
    }
    if (error) {
        delete box.dataset.asked;
        box.setAttribute("aria-live", "polite");  // a screen reader then says what "Try again" brings
        box.innerHTML = `<span>Could not load their names.</span> <button type="button" class="ghost" data-privacy-go="names">Try again</button>`;
        return;
    }
    const names = data.filter(function (t) { return t.is_admin; }).map(function (t) { return t.full_name + (t.title ? " · " + t.title : ""); });
    if (currentProfile.is_admin) {
        names.unshift("You");
    }
    box.innerHTML = names.map(function (name) { return `<span>${safe(name)}</span>`; }).join("") || "No administrator is listed. Ask a teacher.";
}

document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-privacy-go]");
    if (!button) {
        return;
    }
    const target = button.dataset.privacyGo;
    if (target === "support") {
        writeToAdmins();
    } else if (target === "names") {
        loadPrivacyAdmins();
    } else if (target === "password") {
        showSettingsSection("account");
        const box = document.getElementById("set-current");
        box.focus({ preventScroll: true });
        box.scrollIntoView({ block: "center" });  // clear of the page header and, on phones, the menu at the bottom
    } else {
        window.scrollTo(0, 0);  // first, so the page header does not cover the heading that takes the focus
        showSettingsSection("profile", true);
    }
});
