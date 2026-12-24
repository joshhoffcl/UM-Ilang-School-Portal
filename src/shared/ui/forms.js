// forms.js: form helpers: labels, field values, status messages and busy buttons.

// Accessibility: gives inputs that only have a placeholder a proper label, so screen readers can name them.
function labelFields(root) {
    root.querySelectorAll("input[placeholder], textarea[placeholder]").forEach(function (field) {
        if (field.closest("label") || field.getAttribute("aria-label") || (field.id && document.querySelector('label[for="' + field.id + '"]'))) {
            return;
        }

        const text = field.getAttribute("placeholder");

        if (!field.closest("form.grid-form") || field.type === "search" || /^search/i.test(text)) {
            field.setAttribute("aria-label", text);
            return;
        }

        const label = document.createElement("label");
        field.replaceWith(label);
        label.append(text, field);
        field.removeAttribute("placeholder");
    });
}

new MutationObserver(function () {
    labelFields(document.getElementById("main-content"));
}).observe(document.getElementById("main-content"), { childList: true, subtree: true });

// Trimmed value of the input with this id.
function field(id) {
    return document.getElementById(id).value.trim();
}

// Status lines that show search results rather than the outcome of an action; they stay under their form.
const RESULT_STATUS_IDS = ["pass-status", "map-status"];

// Reports the outcome of a form action in the centre-screen notification (toast() in notices.js).
// Progress text ("Uploading...") and empty text (clearing) stay in the line under the form.
function showStatus(id, text, isError) {
    const element = document.getElementById(id);
    const inline = !text || /\.\.\.$/.test(text) || RESULT_STATUS_IDS.includes(id);

    if (element) {
        element.textContent = inline ? text : "";
        element.className = "status " + (isError ? "bad" : "good");
    }
    if (!inline) {
        toast(text, isError ? "error" : "success");
    }
}

// Disables a button and shows a busy label (e.g. "Saving...") during a request, then restores it.
function setBusy(button, busy, busyText) {
    if (!button) {
        return;
    }
    if (busy) {
        button.dataset.label = button.innerHTML;
        button.disabled = true;
        button.textContent = busyText;
    } else {
        button.disabled = false;
        if (button.dataset.label) {
            button.innerHTML = button.dataset.label;
        }
    }
}
