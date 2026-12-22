// new-password.js: asks accounts with a temporary password to choose their own.

// Accounts made with a temporary password (generated, reset, or created by an administrator) choose their own
// before using the portal. The dialog cannot be dismissed until it is saved; signing out is the other way out.
function askNewPassword() {
    const dialog = openAppDialog("Choose a new password", `
        <p class="hint">You signed in with a temporary password. Choose your own to keep your account safe.</p>
        <form id="first-pass-form" class="app-dialog-form" novalidate>
            <input type="text" name="username" autocomplete="username" value="${safeAttr(currentProfile.Username || "")}" hidden>
            <label>New password
                <input type="password" id="first-pass" autocomplete="new-password" minlength="8" required aria-describedby="first-pass-help">
            </label>
            <span class="hint" id="first-pass-help">At least 8 characters, with a letter and a number.</span>
            <label>Confirm new password
                <input type="password" id="first-pass2" autocomplete="new-password" minlength="8" required>
            </label>
            <p class="field-error" id="first-pass-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" id="first-pass-logout">Log out</button>
                <button type="submit">Save password</button>
            </div>
        </form>`);
    dialog.querySelector(".app-dialog-close").hidden = true;
    dialog.addEventListener("cancel", function (event) { event.preventDefault(); });
    // Chrome closes a dialog on the second Escape even when cancel is prevented, so stop the key itself.
    dialog.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            event.preventDefault();
        }
    });
    // Not closable from the backdrop either (only backdrop clicks are stopped; buttons inside still work).
    dialog.addEventListener("click", function (event) {
        if (event.target === dialog) {
            event.stopImmediatePropagation();
        }
    }, true);

    const error = dialog.querySelector("#first-pass-error");
    dialog.querySelector("#first-pass-logout").addEventListener("click", function () {
        dialog.close();
        document.getElementById("logout-button").click();
    });
    dialog.querySelector("#first-pass-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const first = dialog.querySelector("#first-pass").value;
        const second = dialog.querySelector("#first-pass2").value;
        if (first.length < 8 || !/[A-Za-z]/.test(first) || !/\d/.test(first)) {
            error.textContent = "Use at least 8 characters, with a letter and a number.";
            return;
        }
        if (first !== second) {
            error.textContent = "The two passwords do not match.";
            return;
        }
        const button = event.target.querySelector('button[type="submit"]');
        button.disabled = true;
        const { error: authError } = await supabaseClient.auth.updateUser({ password: first });
        if (authError) {
            button.disabled = false;
            error.textContent = /different|same/i.test(authError.message)
                ? "Choose a password different from the temporary one."
                : "Could not save the password. Please try again.";
            return;
        }
        await supabaseClient.from("profiles").update({ must_change_password: false }).eq("id", currentUserId);
        currentProfile.must_change_password = false;
        dialog.close();
        toast("Password saved. Use it the next time you sign in.", "success");
    });
    dialog.querySelector("#first-pass").focus();
}
