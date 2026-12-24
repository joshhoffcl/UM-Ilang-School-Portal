// post-dialog.js: the "Make a post" dialog, used by the Announcements and Classes pages.

// ======================================================================
// Make a post dialog
// ======================================================================
// options: type (preselected), classIds and subjectId (preselected), task or announcement (edit that one),
// done (called after saving).
async function openPostDialog(options) {
    const opts = options || {};
    const teacher = currentRole === "teacher";
    const editing = opts.task || opts.announcement || null;
    const types = allowedPostTypes();
    let type = opts.task ? "assignment"
        : opts.announcement ? (opts.announcement.class_id ? "class" : "school")
            : opts.type || (types[0] && types[0].key);
    if (!canPost(type)) {
        toast("Your account is not allowed to post this. Ask the administrator.");
        return;
    }

    // The type comes from the button that opened the dialog (one per type on the Announcements page).
    const typeLabel = (POST_TYPES.find(function (t) { return t.key === type; }) || {}).label || "post";
    const dialog = openAppDialog((editing ? "Edit " : "New ") + typeLabel.toLowerCase(), `
        <form class="app-dialog-form post-form" novalidate>
            <div class="post-fields"></div>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">${editing ? "Save changes" : "Publish"}</button>
            </div>
        </form>`, "lg");
    const form = dialog.querySelector("form");
    const fields = form.querySelector(".post-fields");
    const error = form.querySelector(".field-error");
    const submit = form.querySelector('button[type="submit"]');
    const value = function (name) {
        const input = form.elements.namedItem(name);
        return input ? input.value.trim() : "";
    };
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });

    // Sections and their subjects, loaded once; existing = the sections an edited post is already in.
    let existing = [];
    let links = null;
    let loadedClasses = null;
    let files = null;  // the images and files part (post-files.js)

    const fail = function (text, name) {
        error.textContent = text;
        const input = name && form.elements.namedItem(name);
        if (input && input.focus) {
            input.focus();
        }
    };
    const picked = function () {
        return Array.from(form.querySelectorAll('input[name="section"]:checked')).map(function (i) { return i.value; });
    };

    // A subject can be used only when every ticked section takes it (the database refuses others).
    const drawSubjects = function (selected) {
        const select = form.elements.namedItem("subject");
        const ids = picked();
        const subjects = {};
        (links || []).forEach(function (l) {
            if (l.subjects && ids.every(function (id) {
                return links.some(function (x) { return x.class_id === id && x.subjects && x.subjects.id === l.subjects.id; });
            })) {
                subjects[l.subjects.id] = l.subjects.name;
            }
        });
        const list = ids.length ? Object.keys(subjects).sort(function (a, b) { return subjects[a].localeCompare(subjects[b]); }) : [];
        const keep = selected !== undefined ? selected : select.value;
        const needed = list.length > 0 && !(editing && !editing.subject_id);
        select.innerHTML = (needed ? `<option value="">Choose a subject</option>` : `<option value="">${ids.length ? "No subject" : "Choose a section first"}</option>`) +
            (type === "class" && needed ? `<option value="general">General (no specific subject)</option>` : "") +
            list.map(function (id) { return `<option value="${safeAttr(id)}">${safe(subjects[id])}</option>`; }).join("");
        select.value = keep && (subjects[keep] || keep === "general") ? keep : "";
        select.dataset.needed = needed ? "1" : "";
    };

    const loadSections = async function () {
        const box = fields.querySelector("[data-sections]");
        if (!loadedClasses) {
            loadedClasses = await getPostableClasses();
            const ids = loadedClasses.map(function (c) { return c.id; });
            const [linked, copies] = await Promise.all([
                ids.length ? supabaseClient.from("subject_classes").select("class_id, subjects(id, name)").in("class_id", ids) : { data: [] },
                editing && editing.class_id ? postSections(opts.task ? "assignments" : "announcements", editing.post_group) : []
            ]);
            links = linked.data || [];
            // Only the copies this user can manage, so saving never offers to remove it from someone else's section.
            existing = editing ? (copies || [editing.class_id]).filter(function (id) { return ids.indexOf(id) !== -1; }) : [];
        }
        if (!box.isConnected) {
            return;
        }
        box.setAttribute("aria-busy", "false");
        if (!loadedClasses.length) {
            box.innerHTML = `<p class="hint">You have no sections to post to yet.</p>`;
            return;
        }
        box.innerHTML = classPicks("section", loadedClasses, false);
        const ticked = editing ? existing : opts.classIds || (loadedClasses.length === 1 ? [loadedClasses[0].id] : []);
        box.querySelectorAll("input").forEach(function (i) { i.checked = ticked.indexOf(i.value) !== -1; });
        drawSubjects(editing ? editing.subject_id || "" : opts.subjectId || "");
    };

    const draw = function () {
        const old = { title: value("title"), body: value("body") };
        const p = editing || {};
        const v = function (text) { return safeAttr(text == null ? "" : text); };
        const forClass = type === "class" || type === "assignment";
        error.textContent = "";
        fields.innerHTML = type === "change" ? changeFieldsHtml() : `
            ${forClass ? `
            <fieldset class="check-list">
                <legend>Section</legend>
                <div data-sections aria-busy="true"><p class="hint">Loading sections...</p></div>
            </fieldset>
            <label>Subject <select name="subject"><option value="">Choose a section first</option></select></label>` : ""}
            <label>Title <input type="text" name="title" maxlength="120" required value="${v(editing ? p.title : old.title)}"></label>
            ${type === "assignment" ? `
            <div class="post-row">
                <label>Type <select name="task_type">${taskTypeOptions()}</select></label>
                <label>Due date <input type="date" name="due_date" value="${v(p.due_date)}"></label>
                <label>Due time <input type="time" name="due_time" value="${p.due_time ? v(shortTime(String(p.due_time))) : ""}"></label>
                ${teacher ? `<label>Total score <input type="number" name="points" min="0.01" step="any" inputmode="decimal" value="${v(p.points)}"></label>` : ""}
            </div>` : ""}
            <label>${type === "assignment" ? "Details" : "Message"} <textarea name="body" rows="4"${type === "assignment" ? "" : " required"}>${safe(editing ? (type === "assignment" ? p.details : p.body) : old.body)}</textarea></label>
            ${type === "assignment" ? `
            <label>Instructions <textarea name="instructions" rows="4">${safe(p.instructions)}</textarea></label>
            <label><span>Rubric or grading criteria <span class="hint">(optional)</span></span> <textarea name="criteria" rows="3">${safe(p.criteria)}</textarea></label>` : ""}
            ${type === "school" ? audienceFieldHtml(p.audience) : ""}
            ${teacher && type !== "assignment" ? `<label class="check"><input type="checkbox" name="pinned"${p.pinned ? " checked" : ""}> Pin to top</label>` : ""}
        `;
        const fileBox = document.createElement("div");
        fields.appendChild(fileBox);
        files = postFilePicker(fileBox, p.attachments);
        if (type === "change") {
            startChangeForm();
            return;
        }
        if (type === "assignment" && p.task_type) {
            form.elements.namedItem("task_type").value = p.task_type;
        }
        if (forClass) {
            loadSections();
        }
    };

    form.addEventListener("change", function (event) {
        if (event.target.name === "section") {
            drawSubjects();
        }
    });

    // Returns an error message, "" when saved, or null when the user cancelled a confirmation.
    const save = async function () {
        if (type === "change") {
            return saveChange(files);
        }
        const title = value("title");
        if (!title) {
            fail("Enter a title.", "title");
            return null;
        }
        if (type !== "assignment" && !value("body")) {
            fail("Write the message.", "body");
            return null;
        }
        const pin = form.elements.namedItem("pinned");
        const post = {
            title: title, body: value("body"), pinned: pin ? pin.checked : false,
            author_name: editing ? editing.author_name : currentProfile.full_name
        };

        if (type === "school") {
            post.audience = audienceValue(form);
            post.attachments = await files.upload();
            // .select() so an update blocked by RLS (zero rows, no error) is reported as a failure.
            const { data, error: problem } = editing
                ? await supabaseClient.from("announcements").update(post).eq("id", editing.id).select("id")
                : await supabaseClient.from("announcements").insert(Object.assign(post, { class_id: null, created_by: currentUserId })).select("id");
            return postProblem(problem, data, "Could not save the announcement. Please try again.");
        }

        const sections = picked();
        const subject = form.elements.namedItem("subject");
        if (!sections.length) {
            fail("Choose at least one section.");
            return null;
        }
        if (subject.dataset.needed && !subject.value) {
            fail("Choose a subject.", "subject");
            return null;
        }
        const subjectId = subject.value && subject.value !== "general" ? subject.value : null;
        const group = editing ? editing.post_group : crypto.randomUUID();

        if (type === "class") {
            post.attachments = await files.upload();
            return savePostToSections("announcements", Object.assign(post, { subject_id: subjectId }), sections, group, existing);
        }
        const task = {
            title: title, details: value("body"), instructions: value("instructions"), criteria: value("criteria") || null,
            task_type: value("task_type"), due_date: value("due_date") || null, due_time: value("due_time") || null, subject_id: subjectId
        };
        if (teacher) {
            const points = value("points");
            if (points && !(Number(points) > 0)) {
                fail("The total score must be a number above 0.", "points");
                return null;
            }
            task.points = points ? Number(points) : null;
        }
        task.attachments = await files.upload();
        return savePostToSections("assignments", task, sections, group, existing);
    };

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        error.textContent = "";
        setBusy(submit, true, editing ? "Saving..." : "Publishing...");
        let problem;
        try {
            problem = await save();
        } catch (failure) {
            problem = failure.message;  // a file could not be read or uploaded
        } finally {
            setBusy(submit, false);
        }
        if (problem === null) {
            return;
        }
        if (problem) {
            error.textContent = problem;
            return;
        }
        dialog.close();
        toast(editing ? "Changes saved." : "Posted.", "success");
        if (opts.done) {
            opts.done();
        } else if (currentPage === "announcements") {
            loadFeed();
        }
    });

    draw();
}
