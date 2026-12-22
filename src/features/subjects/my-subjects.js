// my-subjects.js: a teacher's own subjects on the Classes page.

// Teacher: loads their subjects with the classes each is linked to, and draws the "Your subjects" list.
async function loadMySubjects() {
    const grid = document.getElementById("subject-grid");
    if (!grid) {
        return;
    }

    // Class names come from classCache, so this runs after loadClassList.
    document.getElementById("subject-class-picks").innerHTML = classPicks("subject-class", classCache, false);

    const { data, error } = await supabaseClient
        .from("subjects")
        .select("id, name, subject_classes(class_id)")
        .eq("teacher_id", currentUserId)
        .order("name");

    if (grid !== document.getElementById("subject-grid")) {
        return;
    }
    grid.setAttribute("aria-busy", "false");

    if (error) {
        grid.innerHTML = classState("error", "book", "Could not load your subjects", "Check your connection and try again.",
            `<button type="button" class="ghost" data-subject-retry>Try again</button>`);
        return;
    }

    mySubjects = data.map(function (row) {
        return { id: row.id, name: row.name, classIds: row.subject_classes.map(function (l) { return l.class_id; }) };
    });

    if (!mySubjects.length) {
        grid.innerHTML = classState("empty", "book", "No subjects yet",
            "Create a subject, choose the classes that take it, then post assignments and announcements to all of them at once.", "");
        return;
    }

    grid.innerHTML = `<ul class="teacher-list">${mySubjects.map(function (subject) {
        const names = subject.classIds.map(className);
        return `
            <li>
                <span class="mini-avatar" aria-hidden="true">${safe(classInitials(subject.name))}</span>
                <div>
                    <strong>${safe(subject.name)}</strong>
                    <span class="hint">${names.length ? safe(names.join(", ")) : "Not in any class yet"}</span>
                </div>
                <button type="button" class="icon-btn remove" data-delete-subject="${safeAttr(subject.id)}" aria-label="Delete subject ${safeAttr(subject.name)}" title="Delete subject">${classIcon("trash")}</button>
                <button type="button" class="class-open" data-open-subject="${safeAttr(subject.id)}" aria-label="Open subject ${safeAttr(subject.name)}">Open${classIcon("arrow")}</button>
            </li>
        `;
    }).join("")}</ul>`;
}

// Creates the subject and links it to classIds. Removes the subject again if linking fails.
async function insertSubject(name, classIds) {
    const { data: subject, error } = await supabaseClient
        .from("subjects")
        .insert({ name: name, teacher_id: currentUserId })
        .select("id")
        .single();

    if (error) {
        return { error: error };
    }

    if (classIds.length) {
        const { error: linkError } = await supabaseClient.from("subject_classes").insert(classIds.map(function (classId) {
            return { subject_id: subject.id, class_id: classId };
        }));
        if (linkError) {
            await supabaseClient.from("subjects").delete().eq("id", subject.id);
            return { error: linkError };
        }
    }

    return { id: subject.id };
}

// Handles the New subject form on the class list page.
async function createSubject(event) {
    event.preventDefault();

    const name = field("subject-name");
    const classIds = pickedClasses("subject-class");

    if (!name) {
        showStatus("subject-status", "Please enter a subject name.", true);
        return;
    }
    const button = event.target.querySelector('button[type="submit"]');
    setBusy(button, true, "Creating...");
    const result = await insertSubject(name, classIds);
    setBusy(button, false);

    if (result.error) {
        showStatus("subject-status", "Could not create the subject. Please try again.", true);
        return;
    }

    event.target.reset();
    showStatus("subject-status", "", false);
    document.getElementById("subject-form-box").hidden = true;
    document.getElementById("subject-form-toggle").setAttribute("aria-expanded", "false");
    toast("Subject \"" + name + "\" created.", false);
    loadMySubjects();
}
