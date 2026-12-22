// cork-board.js: the dialog that writes, edits and removes the dashboard's cork board notes.

// ======================================================================
// Digital cork board
// ======================================================================
// The board is drawn by ui/src/pages/dashboard.tsx; this is the dialog it opens.

// Small dialog to write a note, or edit or remove a pinned one.
function openNoteEditor(note) {
    const dialog = openAppDialog(note ? "Edit note" : "New note", `
        <form class="app-dialog-form" novalidate>
            <label>Title <input type="text" name="title" maxlength="80" required value="${note ? safeAttr(note.title) : ""}"></label>
            <label>Note <textarea name="body" rows="5" maxlength="600">${note ? safe(note.body || "") : ""}</textarea></label>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                ${note ? `<button type="button" class="danger" data-note-delete>Remove</button>` : ""}
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">${note ? "Save" : "Pin note"}</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.elements.title.focus();

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const title = form.elements.title.value.trim();
        const body = form.elements.body.value.trim() || null;
        if (!title) {
            form.querySelector(".field-error").textContent = "Give the note a title.";
            form.elements.title.focus();
            return;
        }
        const query = note
            ? supabaseClient.from("planner_items").update({ title: title, body: body }).eq("id", note.id)
            : supabaseClient.from("planner_items").insert({ kind: "note", title: title, body: body });
        const { data, error } = await query.select("id, kind, title, body, due_date, done, created_at").single();
        if (error) {
            form.querySelector(".field-error").textContent = "Could not save the note. Please try again.";
            return;
        }
        plannerNotes = note ? plannerNotes.map(function (n) { return n.id === data.id ? data : n; }) : plannerNotes.concat([data]);
        dialog.close();
        educentralUi.refresh();
    });

    const remove = form.querySelector("[data-note-delete]");
    if (remove) {
        remove.addEventListener("click", async function () {
            const { error } = await supabaseClient.from("planner_items").delete().eq("id", note.id);
            if (error) {
                form.querySelector(".field-error").textContent = "Could not remove the note. Please try again.";
                return;
            }
            plannerNotes = plannerNotes.filter(function (n) { return n.id !== note.id; });
            dialog.close();
            educentralUi.refresh();
        });
    }
}
