// study-folders.js: the user's own folders for study sets. A folder can hold their sets and sets shared with them.
// Folders live in the account (study_folders); filing a shared set never changes it for anyone else.

let studyFolders = null;      // null until loaded
let studyFiled = {};          // set id -> folder id
let studyFolderId = "";       // the folder open on the Folders tab
const FOLDER_COLOR = "#2f6fde";

// Returns false when the folders could not be loaded.
async function loadStudyFolders() {
    const [folders, filed] = await Promise.all([
        supabaseClient.from("study_folders").select("id, name, color").order("name"),
        supabaseClient.from("study_folder_sets").select("set_id, folder_id")
    ]);
    if (folders.error || filed.error) {
        return false;
    }
    studyFolders = folders.data;
    studyFiled = Object.fromEntries(filed.data.map(function (row) { return [row.set_id, row.folder_id]; }));
    return true;
}

// The sets in a folder: the user's own and shared ones they can still see.
function setsInFolder(id) {
    return studySets.concat(studyShared || []).filter(function (set) { return studyFiled[set.id] === id; });
}

// The Folders tab: every folder, or the open one with its sets.
async function renderStudyFolders() {
    const box = document.getElementById("study-tab");
    box.innerHTML = classSkeleton("rows", 3);
    const [loaded] = await Promise.all([loadStudyFolders(), studyShared ? null : loadSharedSets()]);
    if (!box.isConnected) {
        return;
    }
    if (!loaded) {
        box.innerHTML = classState("error", "folder", "Could not load your folders", "Check your connection and try again.",
            `<button type="button" class="ghost" data-study="tab" data-id="folders">Try again</button>`);
        return;
    }
    const folder = studyFolders.find(function (f) { return f.id === studyFolderId; });
    if (!folder) {
        box.innerHTML = studyFolders.length ? `
            <div class="study-toolbar"><p class="hint">Group your sets, and sets shared with you.</p>
                <button type="button" data-study="new-folder">${classIcon("plus")}New folder</button></div>
            <ul class="folder-grid">${studyFolders.map(function (f) {
                return `<li><button type="button" class="folder-card" style="--folder:${safeAttr(f.color)}" data-study="folder" data-id="${f.id}">
                    ${classIcon("folder")}<strong>${safe(f.name)}</strong><span>${plural(setsInFolder(f.id).length, "set")}</span></button></li>`;
            }).join("")}</ul>`
            : classState("empty", "folder", "No folders yet", "Make a folder to group your sets, and sets shared with you.",
                `<button type="button" data-study="new-folder">New folder</button>`);
        return;
    }
    const sets = setsInFolder(folder.id);
    box.innerHTML = `
        <button type="button" class="study-link study-back" data-study="tab" data-id="folders">${classIcon("back")}All folders</button>
        <div class="study-list-head">
            <h3 class="folder-title" style="--folder:${safeAttr(folder.color)}">${classIcon("folder")}${safe(folder.name)}</h3>
            <div class="page-actions">
                <button type="button" class="ghost" data-study="edit-folder" data-id="${folder.id}">Edit folder and sets</button>
                <button type="button" class="danger" data-study="delete-folder" data-id="${folder.id}">Delete folder</button>
            </div>
        </div>
        ${sets.length ? `<ul class="stack-grid">${sets.map(function (set) {
            return studyStack(set, ownsSet(set) ? "" : personLabelCache[set.ownerId] || "someone at school");
        }).join("")}</ul>` : `<p class="empty">This folder is empty. Choose Edit folder and sets to add some.</p>`}`;
}

// Makes a folder (id null) or edits one: its name, colour and sets. first: a set to tick in a new folder.
async function openFolderDialog(id, first) {
    if (!studyShared) {
        await loadSharedSets();
    }
    const folder = id ? studyFolders.find(function (f) { return f.id === id; }) : null;
    const sets = studySets.concat(studyShared || []);
    const dialog = openAppDialog(folder ? "Edit folder" : "New folder", `
        <form class="app-dialog-form" novalidate>
            <div class="folder-fields">
                <label>Name <input type="text" name="name" maxlength="60" required value="${folder ? safeAttr(folder.name) : ""}"></label>
                <label>Color <input type="color" name="color" value="${folder ? safeAttr(folder.color) : FOLDER_COLOR}"></label>
            </div>
            ${sets.length ? `<fieldset class="check-list"><legend>Sets in this folder</legend><div class="pick-list">${sets.map(function (set) {
                const at = studyFiled[set.id];
                const other = at && at !== id && studyFolders.find(function (f) { return f.id === at; });
                const note = [ownsSet(set) ? "" : "Shared with you", other ? "Now in " + other.name : ""].filter(Boolean).join(" · ");
                return `<label><input type="checkbox" name="set" value="${safeAttr(set.id)}"${id && at === id || set.id === first ? " checked" : ""}>
                    <span>${safe(set.title)}${note ? `<small class="hint">${safe(note)}</small>` : ""}</span></label>`;
            }).join("")}</div></fieldset>` : ""}
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Save folder</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) {
            error.textContent = "Give the folder a name.";
            form.elements.name.focus();
            return;
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        const table = supabaseClient.from("study_folders");
        const values = { name: name, color: form.elements.color.value };
        const saved = await (folder ? table.update(values).eq("id", folder.id) : table.insert(values)).select("id").single();
        if (saved.error) {
            submit.disabled = false;
            error.textContent = "Could not save the folder. Check your connection and try again.";
            return;
        }
        const filed = await fileSets(saved.data.id, Array.from(form.querySelectorAll('[name="set"]')));
        dialog.close();
        toast(filed ? "Folder saved." : "The folder was saved, but its sets could not be changed. Open it and try again.", filed ? "success" : "error");
        await loadStudyFolders();
        redrawFolders();
    });
}

// Puts the ticked sets in a folder and takes the unticked ones out. Returns false when that failed.
async function fileSets(folderId, boxes) {
    const chosen = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    const taken = boxes.filter(function (b) { return !b.checked && studyFiled[b.value] === folderId; }).map(function (b) { return b.value; });
    // A set made offline must reach the account before it can be filed.
    for (const set of studySets.filter(function (s) { return !s.synced && chosen.includes(s.id); })) {
        await cloudSaveSet(set);
    }
    const results = await Promise.all([
        chosen.length ? supabaseClient.from("study_folder_sets")
            .upsert(chosen.map(function (id) { return { user_id: currentUserId, set_id: id, folder_id: folderId }; })) : {},
        taken.length ? supabaseClient.from("study_folder_sets").delete().in("set_id", taken).eq("folder_id", folderId) : {}
    ]);
    return !results.some(function (r) { return r.error; });
}

async function deleteFolder(id) {
    const folder = studyFolders.find(function (f) { return f.id === id; });
    if (!folder || !await askConfirm("Delete the folder \"" + folder.name + "\"? The sets in it are kept.")) {
        return;
    }
    const { error } = await supabaseClient.from("study_folders").delete().eq("id", id);
    if (error) {
        toast("Could not delete the folder. Please try again.");
        return;
    }
    toast("Folder deleted.", "success");
    studyFolderId = "";
    studyHome("folders");
}

// After a change: the Folders tab or the folder choice on an open set, whichever is on screen.
function redrawFolders() {
    if (document.getElementById("study-folder-pick")) {
        drawFolderPick(studyActiveSetId);
    } else if (document.getElementById("study-tab")) {
        studyHome("folders");
    }
}

// On a set's page: which folder it is in.
async function drawFolderPick(id) {
    if (!studyFolders && !await loadStudyFolders()) {
        return;
    }
    const box = document.getElementById("study-folder-pick");
    if (!box || studyActiveSetId !== id) {
        return;
    }
    box.innerHTML = studyFolders.length ? `
        <label>${classIcon("folder")}Folder <select data-folder-for="${safeAttr(id)}"><option value="">None</option>${studyFolders.map(function (f) {
            return `<option value="${f.id}"${studyFiled[id] === f.id ? " selected" : ""}>${safe(f.name)}</option>`;
        }).join("")}</select></label>`
        : `<button type="button" class="study-link" data-study="new-folder" data-id="${safeAttr(id)}">Put in a folder</button>`;
}

document.addEventListener("change", async function (event) {
    const pick = event.target.closest("[data-folder-for]");
    if (!pick) {
        return;
    }
    const id = pick.dataset.folderFor;
    const set = findSet(id);
    const filed = supabaseClient.from("study_folder_sets");
    pick.disabled = true;
    if (ownsSet(set) && !set.synced) {
        await cloudSaveSet(set);
    }
    const { error } = pick.value
        ? await filed.upsert({ user_id: currentUserId, set_id: id, folder_id: pick.value })
        : await filed.delete().eq("set_id", id);
    toast(error ? "Could not move the set. Check your connection and try again." : pick.value ? "Moved to " + pick.selectedOptions[0].textContent + "." : "Taken out of its folder.",
        error ? "error" : "success");
    await loadStudyFolders();
    drawFolderPick(id);
});
