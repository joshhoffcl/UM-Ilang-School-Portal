// co-teachers.js: the Teachers section of a class: the owner adds and removes co-teachers.

// Teachers section (class owner): add co-teachers by email and see who teaches the class.
function tabTeachers() {
    const box = document.getElementById("class-tab");

    box.innerHTML = `
        ${sectionHead("Teachers", "Co-teachers can see this class, post tasks and take attendance. Add them by their account email.")}
        <section class="panel">
            <form id="cot-form" class="grid-form cw-inline-form">
                <input type="email" id="cot-email" placeholder="Teacher email" required>
                <button type="submit">${classIcon("plus")}Add teacher</button>
            </form>
            <p id="cot-status" class="status" role="status"></p>
            <div id="cot-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
        </section>
    `;

    document.getElementById("cot-form").addEventListener("submit", addCoTeacher);
    loadCoTeachers();
}

// Adds a co-teacher by their account email (add_co_teacher database function).
async function addCoTeacher(event) {
    event.preventDefault();

    const button = event.target.querySelector('button[type="submit"]');
    setBusy(button, true, "Adding...");

    const { error } = await supabaseClient.rpc("add_co_teacher", {
        p_class: openClass.id,
        p_email: field("cot-email")
    });

    setBusy(button, false);

    if (error) {
        showStatus("cot-status", error.message, true);
        return;
    }

    document.getElementById("cot-form").reset();
    showStatus("cot-status", "", false);
    toast("Teacher added.", false);
    loadCoTeachers();
}

// Lists the class's teachers with the subjects each one teaches here.
async function loadCoTeachers() {
    const list = document.getElementById("cot-list");
    const cls = openClass;

    const results = await Promise.all([
        supabaseClient.rpc("class_teacher_list", { p_class: cls.id }),
        supabaseClient.rpc("class_teacher_subjects", { p_class: cls.id })
    ]);
    const { data, error } = results[0];
    const subjects = results[1].data || [];

    if (openClass !== cls || !document.getElementById("cot-list")) {
        return;
    }

    list.setAttribute("aria-busy", "false");

    if (error) {
        list.innerHTML = classState("error", "users", "Could not load teachers", "Check your connection and try again.",
            `<button type="button" class="ghost" data-tab="teachers">Try again</button>`);
        return;
    }

    list.innerHTML = `<ul class="teacher-list">${data.map(function (row) {
        const name = String(row.full_name || "Teacher");
        const taught = subjects
            .filter(function (s) { return s.teacher_id === row.teacher_id; })
            .map(function (s) { return s.subject_name; });
        return `
            <li>
                <span class="mini-avatar" aria-hidden="true">${safe(classInitials(name))}</span>
                <div><strong>${safe(name)}</strong><span class="hint">${row.is_owner ? "Owner" : "Co-teacher"}${taught.length ? " · " + safe(taught.join(", ")) : ""}</span></div>
                ${row.is_owner
                    ? `<span class="badge approved">Owner</span>`
                    : `<button type="button" class="danger" data-remove-cot="${safeAttr(row.teacher_id)}" aria-label="Remove ${safeAttr(name)} from this class">Remove</button>`}
            </li>
        `;
    }).join("")}</ul>`;
}
