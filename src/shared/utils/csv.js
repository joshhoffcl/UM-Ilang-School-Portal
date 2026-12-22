// csv.js: CSV lines and file downloads.

// Downloads text as a file (CSV exports).
function downloadText(filename, text, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
}

// One CSV line from a list of values (quotes doubled; leading = + - @ neutralised so spreadsheets don't run them).
function csvLine(values) {
    return values.map(function (value) {
        let text = String(value == null ? "" : value);
        if (/^[=+\-@]/.test(text)) {
            text = "'" + text;
        }
        return '"' + text.replace(/"/g, '""') + '"';
    }).join(",");
}
