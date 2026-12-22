// dialogs.js: yes/no questions (askConfirm) and form dialogs (openAppDialog).

// Asks a yes/no question in a dialog and resolves to true or false. The confirm button is named after the action (Delete, Remove...).
function askConfirm(message) {
    const verb = (message.match(/\b(delete|remove|clear)\b/i) || [])[1];
    const label = verb ? verb[0].toUpperCase() + verb.slice(1).toLowerCase() : "Continue";

    return new Promise(function (resolve) {
        const dialog = document.createElement("dialog");
        dialog.className = "confirm-dialog";
        dialog.setAttribute("aria-labelledby", "confirm-text");
        dialog.innerHTML = `
            <form method="dialog">
                <p id="confirm-text"></p>
                <div class="confirm-actions">
                    <button type="submit" value="cancel" class="btn-quiet" autofocus>Cancel</button>
                    <button type="submit" value="ok" class="btn-solid${verb ? " is-danger" : ""}"></button>
                </div>
            </form>`;
        dialog.querySelector("#confirm-text").textContent = message;
        dialog.querySelector('[value="ok"]').textContent = label;
        dialog.addEventListener("close", function () {
            dialog.remove();
            resolve(dialog.returnValue === "ok");
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

// Opens a modal dialog (native <dialog>: focus moves in, Tab stays inside, Escape closes) holding html.
// It sits inside <main> so it uses the page's form and button styles, and is removed when closed; focus
// goes back to the control that opened it. size: "md" (default) or "lg". Returns the dialog element.
function openAppDialog(title, html, size) {
    const opener = document.activeElement;
    const dialog = document.createElement("dialog");
    const titleId = "dlg-" + Math.random().toString(36).slice(2, 8);
    dialog.className = "app-dialog" + (size === "lg" ? " is-lg" : "");
    dialog.setAttribute("aria-labelledby", titleId);
    dialog.innerHTML = `
        <header class="app-dialog-head">
            <h3 id="${titleId}"></h3>
            <button type="button" class="icon-btn app-dialog-close" aria-label="Close"><svg class="ico" aria-hidden="true"><use href="#i-x"/></svg></button>
        </header>
        <div class="app-dialog-body">${html}</div>`;
    dialog.querySelector("h3").textContent = title;
    dialog.querySelector(".app-dialog-close").addEventListener("click", function () { dialog.close(); });
    // A click on the backdrop (outside the dialog box) closes it too.
    dialog.addEventListener("click", function (event) {
        if (event.target === dialog) {
            dialog.close();
        }
    });
    dialog.addEventListener("close", function () {
        dialog.remove();
        if (opener && opener.isConnected && typeof opener.focus === "function") {
            opener.focus();
        }
    });
    (document.getElementById("main-content") || document.body).appendChild(dialog);
    dialog.showModal();
    return dialog;
}
