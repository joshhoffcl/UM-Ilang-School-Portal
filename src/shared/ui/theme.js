// theme.js: light and dark theme.

// ======================================================================
// Light and dark theme
// ======================================================================
const themeToggle = document.getElementById("theme-toggle");

// Switches between light and dark: sets data-theme on <html>, updates the toggle button and the browser's theme colour.
// Returns a promise while the 3D campus map is still being recoloured.
function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.querySelector(".theme-text").textContent = dark ? "Light mode" : "Dark mode";
    themeToggle.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute("content", dark ? "#131316" : "#f6f6f8");
    }
    // Here, not in the click handlers: a view transition applies the theme after the click has finished.
    if (typeof markThemeChoices === "function") {
        markThemeChoices();
    }
    return typeof map3dTheme === "function" ? map3dTheme() : undefined;
}

// index.html already chose the theme (saved choice, or the device's setting); this brings the button in step.
applyTheme(document.documentElement.dataset.theme);

// Switches theme with a short cross-fade where the browser supports it (skipped for reduced motion). The page fades as one
// picture, the campus map with it, so nothing has to be drawn again and again while it does.
function switchTheme(theme) {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        applyTheme(theme);
        return;
    }
    document.startViewTransition(function () { return applyTheme(theme); })
        .ready.catch(function () { /* in a hidden tab, or when switched again at once, the theme changes without the fade */ });
}

// Theme button: flips the theme and remembers the choice.
themeToggle.addEventListener("click", function () {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    switchTheme(next);
    try {
        localStorage.setItem("theme", next);
    } catch (error) {
        return;
    }
});

// Until someone chooses a theme, EduCentral follows the device, also when the device changes by itself in the evening.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (event) {
    let chosen = null;
    try { chosen = localStorage.getItem("theme"); } catch (error) { /* this browser remembers nothing */ }
    if (!chosen) {
        switchTheme(event.matches ? "dark" : "light");
    }
});
