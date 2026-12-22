// side-menu.js: the side menu. One menu button (top bar) works on every screen size:
// - desktop: slides the sidebar away and back; it stays open by default and remembers the user's last choice;
// - phones (760px and narrower): opens the menu as a slide-out drawer (the More tab does the same).

// Elements the menu uses.
const portalBox = document.getElementById("portal");
const sideMenu = document.getElementById("side-menu");
const menuButton = document.getElementById("menu-toggle");
const menuOverlay = document.getElementById("menu-overlay");
const moreButton = document.getElementById("tab-more");
const phoneScreen = window.matchMedia("(max-width: 760px)");

// Where the desktop sidebar's shown/hidden choice is saved. localStorage can be blocked, hence the try/catch.
const SIDEBAR_KEY = "sidebar";
function sidebarSavedHidden() {
    try {
        return localStorage.getItem(SIDEBAR_KEY) === "hidden";
    } catch (error) {
        return false;
    }
}

// True when the menu is currently showing (drawer open on phones, sidebar shown on desktop).
function menuShown() {
    return phoneScreen.matches
        ? portalBox.classList.contains("menu-open")
        : !portalBox.classList.contains("side-collapsed");
}

// Keeps the menu button's label and state in step with what is on screen.
function syncMenuButton() {
    const shown = menuShown();
    menuButton.setAttribute("aria-expanded", String(shown));
    menuButton.setAttribute("aria-label", shown ? "Hide menu" : "Show menu");
}

// Phones: opens or closes the drawer. Opening moves focus into it; closing returns focus to the button used.
function setMenu(open) {
    const wasOpen = portalBox.classList.contains("menu-open");
    portalBox.classList.toggle("menu-open", open);
    moreButton.classList.toggle("active", open);
    moreButton.setAttribute("aria-expanded", String(open));
    syncMenuButton();

    if (open && !wasOpen) {
        const current = sideMenu.querySelector("button.active") || sideMenu.querySelector("button");
        if (current) {
            current.focus({ preventScroll: true });
        }
    } else if (!open && wasOpen && sideMenu.contains(document.activeElement)) {
        (moreButton.offsetParent ? moreButton : menuButton).focus({ preventScroll: true });
    }
}

// Desktop: shows or hides the sidebar (the page content widens to fill the space).
function setSidebar(shown) {
    portalBox.classList.toggle("side-collapsed", !shown);
    syncMenuButton();
}

// Menu button: drawer on phones, sidebar on desktop. The More tab only exists on phones.
menuButton.addEventListener("click", function () {
    if (phoneScreen.matches) {
        setMenu(!portalBox.classList.contains("menu-open"));
    } else {
        const show = portalBox.classList.contains("side-collapsed");
        setSidebar(show);
        try {
            localStorage.setItem(SIDEBAR_KEY, show ? "shown" : "hidden");
        } catch (error) {
            // Not saved; the choice still applies until the page is reloaded.
        }
    }
});

moreButton.addEventListener("click", function () {
    setMenu(!portalBox.classList.contains("menu-open"));
});

// Close the drawer by tapping the dimmed background, choosing a page, or pressing Escape.
menuOverlay.addEventListener("click", function () {
    setMenu(false);
});

sideMenu.addEventListener("click", function (event) {
    if (phoneScreen.matches && event.target.closest("button")) {
        setMenu(false);
    }
});

document.querySelector(".tabbar").addEventListener("click", function (event) {
    if (event.target.closest("[data-page]")) {
        setMenu(false);
    }
});

document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && portalBox.classList.contains("menu-open")) {
        setMenu(false);
    }
});

// Moving between phone and desktop widths: the drawer only exists on phones, so drop its open state.
phoneScreen.addEventListener("change", function () {
    if (!phoneScreen.matches) {
        setMenu(false);
    }
    syncMenuButton();
});

// After sign-in (or a restored session) the desktop sidebar opens as the user last left it (open by default).
function onPortalVisibility() {
    if (portalBox.hidden) {
        setMenu(false);
        return;
    }
    portalBox.classList.toggle("side-collapsed", sidebarSavedHidden());
    syncMenuButton();
}

new MutationObserver(onPortalVisibility).observe(portalBox, { attributes: true, attributeFilter: ["hidden"] });
onPortalVisibility();
