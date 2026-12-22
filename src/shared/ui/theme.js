// theme.js: light and dark theme.

// ======================================================================
// Light and dark theme
// ======================================================================
const themeToggle = document.getElementById("theme-toggle");

// Switches between light and dark: sets data-theme on <html>, updates the toggle button and the browser's theme colour.
function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.querySelector(".theme-text").textContent = dark ? "Light mode" : "Dark mode";
    themeToggle.setAttribute("aria-pressed", String(dark));
    themeToggle.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute("content", dark ? "#131316" : "#f6f6f8");
    }
    // Here, not in the click handlers: a view transition applies the theme after the click has finished.
    if (typeof markThemeChoices === "function") {
        markThemeChoices();
    }
}

// Start with the saved choice, or the device's setting. localStorage can be blocked, hence the try/catch.
let savedTheme = null;
try {
    savedTheme = localStorage.getItem("theme");
} catch (error) {
    savedTheme = null;
}

applyTheme(
    savedTheme ||
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
);

// Switches theme with a short cross-fade where the browser supports it (skipped for reduced motion).
function switchTheme(theme) {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        applyTheme(theme);
        return;
    }
    document.startViewTransition(function () { applyTheme(theme); });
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
