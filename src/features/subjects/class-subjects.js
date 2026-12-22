// class-subjects.js: the Subjects section of a class.

// Subjects section of a class: lists its subjects; teachers can add one by name.
async function tabSubjects() {
    const box = document.getElementById("class-tab");
    const access = classAccess;

    box.innerHTML = `
        ${sectionHead("Subjects", access.teacher
            ? "Subjects taught in this class. Type a subject you already teach to add it here, or a new name to create one."
            : "Subjects taught in this class.")}
        ${access.teacher ? `
        <section class="panel">
            <form id="cs-form" class="grid-form cw-inline-form">
                <input type="text" id="cs-name" placeholder="Subject name" aria-label="Subject name" maxlength="80" list="cs-mine" autocomplete="off" required>
                <datalist id="cs-mine"></datalist>
                <button type="submit">${classIcon("plus")}Add subject</button>
            </form>
            <p id="cs-status" class="status" role="status"></p>
        </section>` : ""}
        <div id="cs-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
    `;

    if (access.teacher) {
        document.getElementById("cs-form").addEventListener("submit", addClassSubject);
    }

    loadClassSubjectList();
}

// Loads the class's subjects (with task counts) and, for teachers, their own subjects for name suggestions.
async function loadClassSubjectList() {
    const cls = openClass;
    const results = await Promise.all([
        loadClassTasks(true),
        classAccess.teacher
            ? supabaseClient.from("subjects").select("id, name").eq("teacher_id", currentUserId).order("name")
            : { data: [] }
    ]);
    const list = document.getElementById("cs-list");

    if (openClass !== cls || classSection !== "subjects" || !list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    if (results[0].error) {
        list.innerHTML = classState("error", "book", "Could not load subjects", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="subjects">Try again</button>`);
        return;
    }

    mySubjects = (results[1].data || []).map(function (s) { return { id: s.id, name: s.name }; });
    const mine = document.getElementById("cs-mine");
    if (mine) {
        mine.innerHTML = mySubjects
            .filter(function (s) { return !subjectName(s.id); })
            .map(function (s) { return `<option value="${safeAttr(s.name)}"></option>`; })
            .join("");
    }

    if (!classSubjects.length) {
        list.innerHTML = classState("empty", "book", "No subjects yet",
            classAccess.teacher ? "Add a subject above to group this class's tasks by subject." : "Your teacher hasn't added subjects to this class.", "");
        return;
    }

    list.innerHTML = `<ul class="teacher-list">${classSubjects.map(function (subject) {
        const count = classTasks.filter(function (t) { return t.subject_id === subject.id; }).length;
        const owned = subject.teacher_id === currentUserId;
        return `
            <li>
                <span class="mini-avatar" aria-hidden="true">${safe(classInitials(subject.name))}</span>
                <div>
                    <strong>${safe(subject.name)}</strong>
                    <span class="hint">${classPlural(count, "task")}${owned ? " · Your subject" : ""}</span>
                </div>
                <button type="button" class="ghost" data-subject-tasks="${safeAttr(subject.id)}">Assignments</button>
                ${owned ? `<button type="button" class="ghost" data-open-subject="${safeAttr(subject.id)}">Open subject</button>` : ""}
                ${classAccess.teacher ? `<button type="button" class="icon-btn remove" data-unlink-subject="${safeAttr(subject.id)}" data-class="${safeAttr(openClass.id)}" aria-label="Remove ${safeAttr(subject.name)} from this class" title="Remove from class">${classIcon("trash")}</button>` : ""}
            </li>
        `;
    }).join("")}</ul>`;
}

// Teacher: adds a subject to the class. Reuses their subject with the same name, or creates a new one.
async function addClassSubject(event) {
    event.preventDefault();

    const name = field("cs-name");
    const button = event.target.querySelector('button[type="submit"]');
    const existing = mySubjects.find(function (s) { return s.name.trim().toLowerCase() === name.toLowerCase(); });

    if (!name) {
        return;
    }
    if (existing && subjectName(existing.id)) {
        showStatus("cs-status", "\"" + existing.name + "\" is already in this class.", true);
        return;
    }

    setBusy(button, true, "Adding...");
    const { error } = existing
        ? await supabaseClient.from("subject_classes").insert({ subject_id: existing.id, class_id: openClass.id })
        : await insertSubject(name, [openClass.id]);
    setBusy(button, false);

    if (error) {
        showStatus("cs-status", "Could not add the subject. Please try again.", true);
        return;
    }

    event.target.reset();
    showStatus("cs-status", "", false);
    toast("\"" + (existing ? existing.name : name) + "\" added to " + openClass.name + ".", false);
    loadClassSubjectList();
}
