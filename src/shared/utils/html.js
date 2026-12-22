// html.js: escaping text for HTML (safe, safeAttr) and building tables. All user text must go through these.

// ======================================================================
// Shared helpers
// ======================================================================
// Escapes text for HTML so user input is shown as text, never run as code.
function safe(value) {
    const element = document.createElement("span");
    element.textContent = value == null ? "" : value;
    return element.innerHTML;
}

// Gives each <td> of a built <tr> its column heading, which phones show beside the value (style.css).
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

// ======================================================================
// Helpers
// ======================================================================
// Escapes text for use inside an HTML attribute value. Used across the app.
function safeAttr(value) {
    return safe(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
