// export.js: saves a table as a CSV file or as a new Google Sheet.
// A table is { title, name (file name without its ending), columns: [text], rows: [[text or number]] }.

// Words ready to show the user, unlike an error from the browser or the database.
class ExportError extends Error {}

function downloadCsv(table) {
    // The first character tells Excel the file is UTF-8, so names keep their accents.
    downloadText(table.name + ".csv", "\ufeff" + [table.columns].concat(table.rows).map(csvLine).join("\r\n"), "text/csv;charset=utf-8");
}

// Only files this portal creates: it can never see anything else in the person's Drive.
const GOOGLE_SCOPE = "https://www.googleapis.com/auth/drive.file";
let googleReady = null;

function loadGoogle() {
    googleReady = googleReady || loadScriptOnce("https://accounts.google.com/gsi/client").catch(function () {
        googleReady = null;
        throw new ExportError("Google could not be reached. Check your internet connection and try again.");
    });
    return googleReady;
}

// Google's own sign-in window. The access it gives is used for one export and never stored.
async function googleAccess() {
    await loadGoogle();
    return new Promise(function (resolve, reject) {
        google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: GOOGLE_SCOPE,
            callback: function (answer) {
                if (answer.access_token && google.accounts.oauth2.hasGrantedAllScopes(answer, GOOGLE_SCOPE)) {
                    resolve(answer.access_token);
                } else {
                    reject(new ExportError("Google did not give permission to create the sheet, so nothing was exported."));
                }
            },
            error_callback: function (problem) {
                reject(new ExportError(problem.type === "popup_failed_to_open"
                    ? "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again."
                    : "The Google sign-in window closed before it finished, so nothing was exported."));
            }
        }).requestAccessToken();
    });
}

// Creates the sheet in the signed-in Google account and returns its address. Values are sent as plain text or numbers,
// never as formulas.
async function createGoogleSheet(table, access) {
    const line = function (values, bold) {
        return { values: values.map(function (value) {
            return {
                userEnteredValue: typeof value === "number" ? { numberValue: value } : { stringValue: String(value == null ? "" : value) },
                userEnteredFormat: { textFormat: { bold: bold } }
            };
        }) };
    };
    const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
        method: "POST",
        headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
        body: JSON.stringify({
            properties: { title: table.title },
            sheets: [{
                properties: { title: "Export", gridProperties: { rowCount: table.rows.length + 1, columnCount: table.columns.length, frozenRowCount: 1 } },
                data: [{ rowData: [line(table.columns, true)].concat(table.rows.map(function (row) { return line(row, false); })) }]
            }]
        })
    });
    if (!response.ok) {
        throw new ExportError("Google Sheets did not create the file (error " + response.status + "). Please try again.");
    }
    return (await response.json()).spreadsheetUrl;
}
