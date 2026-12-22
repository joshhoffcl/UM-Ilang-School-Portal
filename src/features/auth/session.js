// session.js: who is signed in (currentRole, currentUserId, currentProfile), opening the portal, restoring a session and signing out.

// Who is signed in. selectedRole is the portal picked on the welcome screen (student or teacher).
let selectedRole = "";
let currentRole = "";
let currentUserId = "";
let currentProfile = null;

// Opens the portal for a signed-in user: stores who they are, shows teacher-only menu items, opens the dashboard
// (or, after a refresh, the page that was open).
function enterPortal(userId, profile, page) {
    delete document.documentElement.dataset.boot;
    document.getElementById("welcome").hidden = true;
    document.getElementById("portal").hidden = false;

    currentRole = profile.role;
    currentUserId = userId;
    currentProfile = profile;

    document.querySelectorAll('[data-role="teacher"]').forEach(function (button) {
        button.hidden = currentRole !== "teacher";
    });
    document.querySelectorAll('[data-role="admin"]').forEach(function (button) {
        button.hidden = !profile.is_admin;
    });
    // Menu entries behind a permission (data-perm) hide when the account lacks it; the database refuses the work anyway.
    document.querySelectorAll("[data-perm]").forEach(function (button) {
        // Set both ways: another account may have signed in on this tab before.
        button.hidden = !hasPermission(profile, button.dataset.perm) || (button.dataset.role === "teacher" && currentRole !== "teacher");
    });

    // Teachers manage classes; students open their own class.
    PAGE_TITLES.classes = currentRole === "teacher" ? "Class Management" : "Classes";
    document.querySelectorAll(".side-nav [data-page=classes] .nav-label").forEach(function (label) {
        label.textContent = PAGE_TITLES.classes;
    });

    fillUserChip(profile);
    showPage(PAGE_RENDERERS[page] && canOpenPage(page) ? page : "dashboard");
    startNotifications();

    if (profile.must_change_password) {
        askNewPassword();
    }
}

// The welcome screen: the agreement comes first, unless this browser already accepted the current version.
function showWelcome() {
    document.getElementById("welcome").hidden = false;
    if (guidelinesAccepted()) {
        document.getElementById("guidelines").hidden = true;
    } else {
        showGuidelines();
    }
}

// Resets everything and shows the welcome screen (used on sign-out).
function showLogin() {
    stopNotifications();
    if (typeof clearReportMemory === "function") clearReportMemory();
    currentRole = "";
    currentProfile = null;
    currentUserId = "";
    selectedRole = "";
    currentPage = "";
    rememberPage("dashboard");
    clearPendingAcceptance();

    document.getElementById("portal").hidden = true;
    document.getElementById("login-screen").hidden = true;
    document.getElementById("role-screen").hidden = false;

    resetLoginForm();
    document.getElementById("login-message").textContent = "";
    document.title = "EduCentral";

    document.getElementById("main-content").innerHTML = "";
    showWelcome();
}

// Supabase keeps the session in localStorage; restore it so a refresh does not log the user out.
async function restoreSession() {
    const { data, error } = await supabaseClient.auth.getSession();
    const user = data.session && data.session.user;
    // A lost connection is not a sign-out: keep the session and offer to try again.
    let offline = Boolean(error && error.name === "AuthRetryableFetchError");

    if (user) {
        const agreement = loadAcceptance(user.id); // alongside the profile, so a refresh is not slower
        const { data: profile, status } = await supabaseClient
            .from("profiles")
            .select("*") // * rather than a column list: can_moderate exists only after the 20261211 migration
            .eq("id", user.id)
            .single();

        if (profile && await openPortal(user.id, profile, rememberedPage(), agreement)) {
            return;
        }
        offline = Boolean(profile) || status === 0 || status >= 500;
    }

    if (offline) {
        document.getElementById("main-content").innerHTML = classState("error", "refresh", "Could not connect",
            "You are still signed in. Check your connection and try again.", `<button type="button" id="boot-retry">Try again</button>`);
        document.getElementById("boot-retry").addEventListener("click", function () {
            this.disabled = true;
            restoreSession();
        });
        return;
    }

    delete document.documentElement.dataset.boot;
    showWelcome();
}

// Fires when the session expires (refresh token rejected) or the user logs out in another tab.
supabaseClient.auth.onAuthStateChange(function (event) {
    if (event === "SIGNED_OUT" && currentRole) {
        showLogin();
    }
});

// Wait for the other page scripts (todo-list.js, class-list.js...) that the dashboard needs.
document.addEventListener("DOMContentLoaded", restoreSession);

// Sign-out button.
document.getElementById("logout-button").addEventListener("click", async function () {
    try {
        // "local": the default (global) revokes this account's sessions in every tab and browser,
        // which then fail on reload with "Invalid Refresh Token".
        await supabaseClient.auth.signOut({ scope: "local" });
    } catch (error) {
        console.error(error);
    }

    showLogin();
});
