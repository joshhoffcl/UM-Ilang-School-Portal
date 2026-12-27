// workspace.js: arrow-key movement in list-and-detail pages (.ws in src/styles/components.css).

// List-and-detail workspaces (.ws in components.css): two panes side by side from this width; below it the list
// and the open record take turns.
const WORKSPACE_WIDE = "(min-width: 901px)";

// Up and Down arrows move through a workspace list (.ws-row), opening each record on wide screens.
document.addEventListener("keydown", function (event) {
    const row = event.target.closest && event.target.closest(".ws-row");
    if (!row || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) {
        return;
    }
    event.preventDefault();
    const rows = Array.from(row.closest(".ws-list").querySelectorAll(".ws-row"));
    const next = rows[rows.indexOf(row) + (event.key === "ArrowDown" ? 1 : -1)];
    if (next) {
        next.focus();
        if (matchMedia(WORKSPACE_WIDE).matches) {
            next.click();
        }
    }
});

// Phones: tabs and filters sit in one row that scrolls sideways. Brings the chosen one to the middle of its row.
function centerInRow(button) {
    const row = button.parentElement.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    button.parentElement.scrollLeft += box.left - row.left - (row.width - box.width) / 2;
}

document.addEventListener("click", function (event) {
    const button = event.target.closest && event.target.closest(".tab, .chip, .cw-link");
    if (button && button.isConnected) {
        centerInRow(button);
    }
});
