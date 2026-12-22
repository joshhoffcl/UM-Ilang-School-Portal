// system-notice.js: sending a system notice to everyone, teachers or students (administrators).

function openBroadcastDialog() {
    const dialog = openAppDialog("Send a system notice", `
        <form class="app-dialog-form" novalidate>
            <label>Send to
                <select name="audience">
                    <option value="all">Everyone</option>
                    <option value="teacher">Teachers only</option>
                    <option value="student">Students only</option>
                </select>
            </label>
            <label>Title <input type="text" name="title" maxlength="120" required></label>
            <label>Message <textarea name="message" rows="4" maxlength="1000" required></textarea></label>
            <p class="hint">Appears in each person's notifications. Never include passwords or other private details.</p>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Send notice</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!form.title.value.trim() || !form.message.value.trim()) {
            error.textContent = "Enter a title and a message.";
            return;
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        const { data, error: sendError } = await supabaseClient.rpc("admin_broadcast", {
            p_title: form.title.value, p_message: form.message.value, p_audience: form.audience.value
        });
        submit.disabled = false;
        if (sendError) {
            error.textContent = sendError.code === "22023" ? sendError.message : "Could not send the notice. Please try again.";
            return;
        }
        dialog.close();
        toast("Notice sent to " + data + (data === 1 ? " person." : " people."), "success");
    });
}
