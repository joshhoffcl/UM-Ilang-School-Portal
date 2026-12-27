// html.js: building HTML. All user text must go through safe or safeAttr. Also tables, icons, message boxes and placeholders.

// Escapes text for HTML so user input is shown as text, never run as code.
function safe(value) {
    const element = document.createElement("span");
    element.textContent = value == null ? "" : value;
    return element.innerHTML;
}

// Gives each <td> of a built <tr> its column heading, which phones show beside the value (phones.css).
function labelCells(headers, row) {
    let column = 0;
    return row.replace(/<td\b/g, function (td) { return `${td} data-label="${headers[column++] || ""}"`; });
}

// Builds an HTML table from column headings and already-built <tr> rows.
function buildTable(headers, rows) {
    if (rows.length === 0) {
        return `<p class="empty">Nothing to show yet.</p>`;
    }
    return `
        <div class="table-wrap">
            <table>
                <thead><tr>${headers.map(function (h) { return `<th>${h}</th>`; }).join("")}</tr></thead>
                <tbody>${rows.map(function (row) { return labelCells(headers, row); }).join("")}</tbody>
            </table>
        </div>
    `;
}

// Escapes text for use inside an HTML attribute value. Used across the app.
function safeAttr(value) {
    return safe(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Returns an SVG icon from the sprite in index.html, e.g. classIcon("trash").
function classIcon(name) {
    return `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

// A centred message box for empty and error states, with an optional button.
function classState(kind, icon, title, text, action) {
    return `
        <div class="class-state ${kind}">
            ${classIcon(icon)}
            <strong>${title}</strong>
            <p>${text}</p>
            ${action || ""}
        </div>
    `;
}

// Grey placeholder shapes shown while data loads: "cards" for the class grid, "rows" for lists.
function classSkeleton(kind, count) {
    const items = [];
    for (let i = 0; i < count; i++) {
        items.push(kind === "cards"
            ? `<div class="class-card is-skeleton"><span class="sk sk-band"></span><span class="sk sk-line w70"></span><span class="sk sk-line w40"></span></div>`
            : `<span class="sk sk-row"></span>`);
    }
    return kind === "cards"
        ? `<div class="class-grid" aria-hidden="true">${items.join("")}</div>`
        : `<div class="sk-rows" aria-hidden="true">${items.join("")}</div>`;
}

// Two-letter initials for avatars: first letters of the first two words, or the first two letters of one word.
function classInitials(name) {
    const words = String(name || "?").trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
    return letters.toUpperCase();
}

// "1 task", "3 tasks", "2 classes": a number with its word, plural when needed.
function classPlural(count, word) {
    return count + " " + word + (count === 1 ? "" : /s$/.test(word) ? "es" : "s");
}
