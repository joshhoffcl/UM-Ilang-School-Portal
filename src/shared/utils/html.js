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

// Builds an HTML table from column headings and already-built <tr> rows.
function buildTable(headers, rows) {
    if (rows.length === 0) {
        return `<p class="empty">Nothing to show yet.</p>`;
    }
    return `
        <div class="table-wrap">
            <table>
                <thead><tr>${headers.map(function (h) { return `<th>${h}</th>`; }).join("")}</tr></thead>
                <tbody>${rows.join("")}</tbody>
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
