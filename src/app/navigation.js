// navigation.js: page titles, the function that draws each page, and switching between pages (showPage).

// ======================================================================
// Page switching
// ======================================================================
// Title shown in the browser tab for each page.
const PAGE_TITLES = {
    dashboard: "Dashboard",
    announcements: "Announcements",
    classes: "Classes",
    students: "Student Accounts",
    calendar: "Event Calendar",
    "my-schedule": "My Schedule",
    schedules: "Class Schedules",
    map: "Campus Map",
    study: "Flashcards & Quiz",
tutoring: "Tutoring",
    "lost-and-found": "Lost and Found",
    reports: "Reports and Suggestions",
    users: "User Management",
    logs: "Activity Logs",
    settings: "Settings"
};

// The function that draws each page. Each one lives in its page's own script file.
const PAGE_RENDERERS = {
    dashboard: function () { renderDashboard(); },
    announcements: function () { renderAnnouncements(); },
    classes: function () { renderClasses(); },
    students: function () { renderStudents(); },
    calendar: function () { renderCalendar(); },
    "my-schedule": function () { renderMySchedule(); },
    schedules: function () { renderSchedules(); },
    map: function () { renderMap(); },
    study: function () { renderStudy(); },
tutoring: function () { renderTutoring(); },
    "lost-and-found": function () { renderLostFound(); },
    reports: function () { renderReports(); },
    users: function () { renderUsers(); },
    logs: function () { renderLogs(); },
    settings: function () { renderSettings(); }
};

// The page on screen now. Page scripts check it so their click handlers only act on their own page.
let currentPage = "";

// Shows a page: highlights its menu button, sets the tab title, clears the main area and calls its renderer.
function showPage(page) {
    if (!PAGE_RENDERERS[page]) {
        return;
    }
    // Notifications and quick links can point at a page this account may not open.
    const gated = document.querySelector('.side-nav [data-page="' + page + '"]');
    const roleOk = !gated || !gated.dataset.role || (gated.dataset.role === "admin" ? currentProfile && currentProfile.is_admin : currentRole === gated.dataset.role);
    if (gated && (!roleOk || (gated.dataset.perm && !hasPermission(currentProfile, gated.dataset.perm)))) {
        toast("Your account does not have access to " + PAGE_TITLES[page] + ". Ask the administrator.");
        return;
    }

    currentPage = page;
    if (typeof map3dDispose === "function") map3dDispose();
    educentralUi.unmount();
    document.querySelectorAll("[data-page]").forEach(function (button) {
        const on = button.dataset.page === page;
        button.classList.toggle("active", on);
        if (on) {
            button.setAttribute("aria-current", "page");
        } else {
            button.removeAttribute("aria-current");
        }
    });

    document.getElementById("topbar-page").textContent = PAGE_TITLES[page];
    document.title = PAGE_TITLES[page] + " · EduCentral";
    window.scrollTo(0, 0);

    PAGE_RENDERERS[page]();
    ackPageNotifications(page);

    const heading = document.querySelector("#main-content h2");
    if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
    }
}
