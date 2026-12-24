// subject-workspace.js: one subject across all of its classes.

// ======================================================================
// 5. Subject workspace
// ======================================================================
// Subject workspace: one subject across all of its classes. Only the subject's owner opens it.
async function openSubjectDetail(id, section) {
    const { data, error } = await supabaseClient
        .from("subjects")
        .select("id, name, teacher_id, subject_classes(class_id)")
        .eq("id", id)
        .eq("teacher_id", currentUserId)
        .maybeSingle();

    if (error || !data) {
        toast(error ? "Could not open the subject. Please try again." : "That subject could not be found. It may have been deleted.");
        return;
    }

    const linked = data.subject_classes.map(function (l) { return l.class_id; });

    openClass = null;
    classAccess = { teacher: true };
    classTasks = null;
    classSubjects = [];
    classDoneCounts = null;
    openSubject = {
        id: data.id,
        name: data.name,
        classes: classCache.filter(function (c) { return linked.indexOf(c.id) !== -1; })
    };

    const content = document.getElementById("main-content");
    const sections = [["overview", "Overview", "home"], ["tasks", "Assignments", "check"]];

    content.innerHTML = `
        <div class="cw">
            <button type="button" class="ghost cw-back" data-classes-back>${classIcon("back")}All classes</button>

            <header class="cw-head ${classTone(data.id)}">
                <span class="class-avatar lg" aria-hidden="true">${safe(classInitials(data.name))}</span>
                <div class="cw-title">
                    <h2>${safe(data.name)}</h2>
                    <p id="sw-count">Subject · taught in ${classPlural(openSubject.classes.length, "class")}</p>
                </div>
                <div class="cw-head-actions">
                    <button type="button" class="danger" data-delete-subject="${safeAttr(data.id)}">${classIcon("trash")}Delete subject</button>
                </div>
            </header>

            <div class="cw-layout">
                <nav class="cw-menu" aria-label="Subject sections">
                    <span class="crumb">Subject menu</span>
                    ${sections.map(function (s) {
                        return `<button type="button" class="cw-link" data-stab="${s[0]}">${classIcon(s[2])}<span>${s[1]}</span></button>`;
                    }).join("")}
                </nav>

                <section class="cw-main" id="subject-tab" tabindex="-1"></section>

                <section class="panel cw-side" role="complementary" aria-labelledby="sw-ann-heading">
                    <div class="panel-head">
                        <h3 id="sw-ann-heading">Announcements</h3>
                        ${canPost("class") ? `<button type="button" class="ghost" data-cw-post="class">${classIcon("plus")}Add</button>` : ""}
                    </div>
                    <div id="sw-ann-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
                </section>
            </div>
        </div>
    `;

    window.scrollTo({ top: 0 });
    showSubjectTab(section || "overview");
    loadSubjectAnnouncements();
}

// Switches the subject workspace between Overview and Tasks.
function showSubjectTab(name) {
    subjectSection = name === "tasks" ? "tasks" : "overview";

    document.querySelectorAll(".cw-menu [data-stab]").forEach(function (button) {
        const on = button.dataset.stab === subjectSection;
        button.classList.toggle("active", on);
        if (on) {
            button.setAttribute("aria-current", "page");
            centerInRow(button);
        } else {
            button.removeAttribute("aria-current");
        }
    });

    if (subjectSection === "tasks") {
        tabSubjectTasks();
    } else {
        tabSubjectOverview();
    }
}

// Subject Overview: the classes that take the subject with task counts, and a form to add more classes.
async function tabSubjectOverview() {
    const box = document.getElementById("subject-tab");
    const subject = openSubject;
    const others = classCache.filter(function (c) { return subject.classes.indexOf(c) === -1; });

    box.innerHTML = `
        ${sectionHead("Classes", "Classes that take " + safe(subject.name) + ". Open a class for its attendance, scores and students.")}
        <div id="sw-classes" aria-busy="true">${classSkeleton("rows", 2)}</div>
        ${others.length ? `
        <section class="panel">
            <div class="panel-head"><h3>Add to more classes</h3></div>
            <form id="sw-link-form" class="grid-form cw-inline-form">
                <fieldset class="check-list">
                    <legend>Classes</legend>
                    ${classPicks("sw-link-class", others, false)}
                </fieldset>
                <button type="submit">${classIcon("plus")}Add to classes</button>
            </form>
            <p id="sw-link-status" class="status" role="status"></p>
        </section>` : ""}
    `;

    if (others.length) {
        document.getElementById("sw-link-form").addEventListener("submit", linkSubjectClasses);
    }

    const { data, error } = await supabaseClient.from("assignments").select("class_id").eq("subject_id", subject.id);
    const list = document.getElementById("sw-classes");

    if (openSubject !== subject || subjectSection !== "overview" || !list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    if (!subject.classes.length) {
        list.innerHTML = classState("empty", "book", "Not in any class yet", "Add this subject to a class below.", "");
        return;
    }

    list.innerHTML = `<ul class="teacher-list">${subject.classes.map(function (item) {
        const count = error ? null : data.filter(function (t) { return t.class_id === item.id; }).length;
        return `
            <li>
                <span class="mini-avatar" aria-hidden="true">${safe(classInitials(item.name))}</span>
                <div>
                    <strong>${safe(item.name)}</strong>
                    <span class="hint">${count === null ? "Could not count tasks" : classPlural(count, "task") + " for this subject"}</span>
                </div>
                <button type="button" class="ghost" data-open-class="${safeAttr(item.id)}">Open class</button>
                <button type="button" class="icon-btn remove" data-unlink-subject="${safeAttr(subject.id)}" data-class="${safeAttr(item.id)}" aria-label="Remove ${safeAttr(subject.name)} from ${safeAttr(item.name)}" title="Remove from class">${classIcon("trash")}</button>
            </li>
        `;
    }).join("")}</ul>`;
}

// Adds the open subject to the classes ticked in the "Add to more classes" form.
async function linkSubjectClasses(event) {
    event.preventDefault();

    const classIds = pickedClasses("sw-link-class");
    if (!classIds.length) {
        showStatus("sw-link-status", "Choose at least one class.", true);
        return;
    }

    const button = event.target.querySelector('button[type="submit"]');
    setBusy(button, true, "Adding...");
    const { error } = await supabaseClient.from("subject_classes").insert(classIds.map(function (classId) {
        return { subject_id: openSubject.id, class_id: classId };
    }));
    setBusy(button, false);

    if (error) {
        showStatus("sw-link-status", "Could not add the subject to those classes. Please try again.", true);
        return;
    }

    toast(openSubject.name + " added to " + classPlural(classIds.length, "class") + ".", false);
    openSubjectDetail(openSubject.id, "overview");
}

// Subject Tasks: this subject's tasks across its classes.
function tabSubjectTasks() {
    const box = document.getElementById("subject-tab");
    const subject = openSubject;

    box.innerHTML = `
        ${sectionHead("Assignments", "Post one assignment to several classes at once. Each class gets its own copy.",
            subject.classes.length ? `<button type="button" data-cw-post="assignment">${classIcon("plus")}New assignment</button>` : "")}

        <div id="sw-task-list" aria-busy="true">${classSkeleton("rows", 3)}</div>
    `;

    loadSubjectTasks();
}

// Loads every task tagged with the open subject, across all its classes.
async function loadSubjectTasks() {
    const subject = openSubject;
    const { data, error } = await supabaseClient
        .from("assignments")
        .select("*")
        .eq("subject_id", subject.id)
        .order("due_date", { ascending: true });
    const list = document.getElementById("sw-task-list");

    if (openSubject !== subject || !list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    if (error) {
        list.innerHTML = classState("error", "check", "Could not load tasks", "Check your connection and try again.",
            `<button type="button" class="ghost" data-stab="tasks">Try again</button>`);
        return;
    }

    if (!data.length) {
        list.innerHTML = classState("empty", "check", "No assignments yet",
            subject.classes.length ? "Use New assignment to post to this subject's classes." : "Add this subject to a class first.", "");
        return;
    }

    classTasks = data;
    await personLabels(data.map(function (t) { return t.created_by; }));
    list.innerHTML = `<ul class="task-cards">${data.map(taskCard).join("")}</ul>`;
}

// Loads the open subject's announcements (one row per class it was posted to).
async function loadSubjectAnnouncements() {
    const subject = openSubject;
    const { data, error } = await supabaseClient
        .from("announcements")
        .select("*")
        .eq("subject_id", subject.id)
        .order("created_at", { ascending: false })
        .limit(30);
    const list = document.getElementById("sw-ann-list");

    if (openSubject !== subject || !list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    if (error) {
        list.innerHTML = classState("error", "news", "Could not load announcements", "Check your connection and try again.",
            `<button type="button" class="ghost" data-sw-ann-retry>Try again</button>`);
        return;
    }

    if (!data.length) {
        list.innerHTML = classState("empty", "news", "No announcements yet", "Use Add to post to this subject's classes.", "");
        return;
    }

    classAnnRows = data;
    list.innerHTML = data.map(function (row) {
        return `
            <article class="cw-ann" data-ann="${safeAttr(row.id)}">
                <div class="cw-ann-top">
                    <span class="cw-ann-icon">${classIcon(row.pinned ? "pin" : "news")}</span>
                    <div>
                        <h4>${safe(row.title)}</h4>
                        <span class="hint">${safe(className(row.class_id))} · ${postedAt(row.created_at)}${row.author_name ? " · " + safe(row.author_name) : ""}</span>
                    </div>
                    ${annEditButton(row)}
                    <button type="button" class="icon-btn remove" data-cw-ann-del="${safeAttr(row.id)}" data-group="${safeAttr(row.post_group)}" aria-label="Remove announcement ${safeAttr(row.title)}" title="Remove">${classIcon("trash")}</button>
                </div>
                ${row.pinned || isNewPost(row.created_at) ? `<p class="feed-top">${pinTag(row)}${newTag(row)}</p>` : ""}
                ${captionHtml(row.body)}
                ${postFilesHtml(row.attachments)}
            </article>
        `;
    }).join("");
    loadPostFiles(list);
}
