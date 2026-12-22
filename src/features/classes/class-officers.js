// class-officers.js: the Students & Officers section of a class.

// Students & Officers section (teachers): per-student officer settings and permissions.
function tabOfficers() {
    const box = document.getElementById("class-tab");

    box.innerHTML = `
        ${sectionHead("Students & Officers", "Choose what each student may do. Taking attendance also needs Officer ticked.")}
        <section class="panel">
            <div class="class-toolbar">
                <label class="search-field">
                    ${classIcon("search")}
                    <input type="search" id="officer-search" placeholder="Find a student" aria-label="Find a student" autocomplete="off">
                </label>
                <span class="hint" id="officer-count"></span>
            </div>
            <p id="officer-status" class="status" role="status"></p>
            <div id="officer-list" aria-busy="true">${classSkeleton("rows", 4)}</div>
            <datalist id="officer-titles">${OFFICER_TITLES.map(function (t) { return `<option value="${safeAttr(t)}"></option>`; }).join("")}</datalist>
        </section>
    `;

    document.getElementById("officer-search").addEventListener("input", function (event) {
        filterRows("#officer-list .officer-row", event.target.value);
    });

    loadOfficers();
}

// Loads the students with their officer settings and draws one row of controls per student.
async function loadOfficers() {
    const list = document.getElementById("officer-list");
    const cls = openClass;

    const { data, error } = await supabaseClient.rpc("class_roster", { p_class: cls.id });

    if (openClass !== cls || !document.getElementById("officer-list")) {
        return;
    }

    list.setAttribute("aria-busy", "false");

    if (error) {
        list.innerHTML = classState("error", "users", "Could not load the class list", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="officers">Try again</button>`);
        return;
    }

    const officers = data.filter(function (s) { return s.is_officer; }).length;
    document.getElementById("officer-count").textContent = classPlural(data.length, "student") + " · " + classPlural(officers, "officer");

    if (!data.length) {
        list.innerHTML = classState("empty", "users", "No students yet", "Students appear here after they join with the class code.",
            `<button type="button" class="ghost" data-copy-code="${safeAttr(cls.code)}">${classIcon("copy")}Copy class code</button>`);
        return;
    }

    list.innerHTML = `<div class="officer-rows">${data.map(function (student) {
        const name = String(student.full_name || "Student");
        const id = safeAttr(student.student_id);
        return `
            <div class="officer-row${student.is_officer ? " is-officer" : ""}" data-officer-row data-name="${safeAttr(name.toLowerCase())}">
                <div class="att-who">
                    <span class="mini-avatar" aria-hidden="true">${safe(classInitials(name))}</span>
                    <div><strong>${safe(name)}</strong><span class="hint">${student.section ? safe(student.section) : "No section"}</span></div>
                </div>
                <div class="officer-controls">
                    <label class="check"><input type="checkbox" name="is_officer" data-f="is_officer"${student.is_officer ? " checked" : ""}> Officer</label>
                    <input type="text" name="officer_title" data-f="officer_title" list="officer-titles" value="${safeAttr(student.officer_title || "")}" placeholder="Title, e.g. President" aria-label="Officer title for ${safeAttr(name)}" maxlength="40">
                    <label class="check"><input type="checkbox" name="can_attendance" data-f="can_attendance"${student.can_attendance ? " checked" : ""}> Takes attendance</label>
                    <button type="button" class="ghost" data-save-officer="${id}" aria-label="Save settings for ${safeAttr(name)}">Save</button>
                    <button type="button" class="danger" data-remove-student="${id}" data-name="${safeAttr(name)}" aria-label="Remove ${safeAttr(name)} from this class">Remove</button>
                </div>
            </div>
        `;
    }).join("")}</div>`;
}
