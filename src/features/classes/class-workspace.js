// class-workspace.js: opens one class, works out what the user may do in it, and switches its sections.

// ======================================================================
// 4. Class workspace
// ======================================================================
// Opens a class workspace. Works out what this user may do (the access object), builds the side menu
// from that, and shows the requested section (Overview by default) and the announcements panel.
// task: the id of an assignment to open in the Assignments section.
async function openClassDetail(id, section, task) {
    const item = classCache.find(function (c) { return c.id === id; });

    if (!item) {
        toast("That class could not be found. It may have been deleted.");
        return;
    }

    const teacher = currentRole === "teacher";
    let membership = classMemberships[id] || null;

    if (!teacher) {
        const { data } = await supabaseClient
            .from("class_members")
            .select("class_id, is_officer, officer_title, can_attendance")
            .eq("class_id", id)
            .eq("student_id", currentUserId)
            .maybeSingle();

        if (data) {
            membership = data;
            classMemberships[id] = data;
        }
    }

    const officer = Boolean(membership && membership.is_officer);
    const access = {
        teacher: teacher,
        owner: teacher && item.owner_id === currentUserId,
        attendance: teacher || (officer && membership.can_attendance),
        assign: canPost("assignment"),
        post: canPost("class"),
        officer: officer
    };

    const sections = [["overview", "Overview", "home"], ["assignments", "Assignments", "check"], ["subjects", "Subjects", "book"]];
    if (access.attendance) {
        sections.push(["attendance", "Attendance", "calendar"]);
    }
    if (access.teacher) {
        sections.push(["officers", "Students & Officers", "users"]);
    }
    if (access.owner) {
        sections.push(["teachers", "Teachers", "users"]);
    }
    if (access.teacher) {
        sections.push(["logs", "Activity log", "clock"]);
    }
    access.sections = sections.map(function (s) { return s[0]; });

    openClass = item;
    openSubject = null;
    classAccess = access;
    classOpenTask = task || "";
    classTasks = null;
    classSubjects = [];
    classDone = null;
    classDoneCounts = null;
    classStudentCount = 0;
    classTaskFilter = "all";
    classTaskQuery = "";
    classTaskSubject = "all";

    const content = document.getElementById("main-content");

    content.innerHTML = `
        <div class="cw">
            ${teacher ? `<button type="button" class="ghost cw-back" data-classes-back>${classIcon("back")}All classes</button>` : ""}

            <header class="cw-head ${classTone(item.id)}">
                <span class="class-avatar lg" aria-hidden="true">${safe(classInitials(item.name))}</span>
                <div class="cw-title">
                    <h2>${safe(item.name)}</h2>
                    <p>${classLevelText(item) ? safe(classLevelText(item)) : item.subject ? safe(item.subject) : "No subject set"} · ${safe(classRoleLabel(item))}</p>
                </div>
                <div class="cw-head-actions">
                    ${teacher ? `
                    <div class="code-chip">
                        <span>Class code</span>
                        <b id="cw-code">${safe(item.code)}</b>
                        <button type="button" class="icon-btn" id="cw-copy" data-copy-code="${safeAttr(item.code)}" aria-label="Copy class code" title="Copy class code">${classIcon("copy")}</button>
                    </div>` : ""}
                    ${access.owner ? `
                    <button type="button" class="ghost" data-set-level="${safeAttr(item.id)}">${item.grade_level ? "Change level" : "Set level"}</button>
                    <button type="button" class="ghost" data-new-code="${safeAttr(item.id)}">${classIcon("refresh")}New code</button>
                    <button type="button" class="danger" data-delete-class="${safeAttr(item.id)}">${classIcon("trash")}Delete class</button>` : ""}
                </div>
            </header>

            <div class="cw-layout">
                <nav class="cw-menu" aria-label="Class sections">
                    <span class="crumb">Class menu</span>
                    ${sections.map(function (s) {
                        return `<button type="button" class="cw-link" data-tab="${s[0]}">${classIcon(s[2])}<span>${s[1]}</span>${noticeBadge("class:" + item.id + (s[0] === "overview" ? "" : ":" + s[0]))}</button>`;
                    }).join("")}
                </nav>

                <section class="cw-main" id="class-tab" tabindex="-1"></section>

                <section class="panel cw-side" role="complementary" aria-labelledby="cw-ann-heading">
                    <div class="panel-head">
                        <h3 id="cw-ann-heading">Announcements ${noticeBadge("class:" + item.id + ":announcements")}</h3>
                        <button type="button" class="btn-link mark-read" data-read-announcements>Mark as read</button>
                        ${access.post ? `<button type="button" class="ghost" data-cw-post="class">${classIcon("plus")}Add</button>` : ""}
                    </div>
                    <div id="cw-ann-list" aria-busy="true">${classSkeleton("rows", 2)}</div>
                </section>
            </div>
        </div>
    `;

    content.scrollIntoView({ block: "start" });
    window.scrollTo({ top: 0 });

    showTab(section || "overview");
    loadClassAnnouncements();
}

// Switches the class workspace to a section. Falls back to Overview when the user may not see that section.
function showTab(name) {
    if (!classAccess || classAccess.sections.indexOf(name) === -1) {
        name = "overview";
    }

    classSection = name;
    // Overview shows only counts, so opening it clears nothing: its badge is the total of the sections still unread.
    if (name !== "overview") {
        ackNotices("class:" + openClass.id + ":" + name);
    }

    document.querySelectorAll(".cw-menu [data-tab]").forEach(function (button) {
        const on = button.dataset.tab === name;
        button.classList.toggle("active", on);
        if (on) {
            button.setAttribute("aria-current", "page");
            centerInRow(button);
        } else {
            button.removeAttribute("aria-current");
        }
    });

    if (name === "assignments") {
        tabAssignments();
    } else if (name === "subjects") {
        tabSubjects();
    } else if (name === "attendance") {
        tabAttendance();
    } else if (name === "officers") {
        tabOfficers();
    } else if (name === "teachers") {
        tabTeachers();
    } else if (name === "logs") {
        tabClassLogs();
    } else {
        tabOverview();
    }
}

// Teacher: what happened in this class (posts, assignments, students joining), newest first. The database
// returns only rows of classes this teacher teaches (activity_log policy).
async function tabClassLogs() {
    const box = document.getElementById("class-tab");
    const cls = openClass;
    box.innerHTML = `
        ${sectionHead("Activity log", "Announcements, assignments and other activity in this class, with who did it and when.")}
        <div id="cw-logs" aria-busy="true">${classSkeleton("rows", 4)}</div>`;
    const { data, error } = await supabaseClient.from("activity_log")
        .select("actor_name, actor_role, action, description, status, created_at")
        .eq("class_id", cls.id).order("created_at", { ascending: false }).limit(300);
    const list = document.getElementById("cw-logs");
    if (openClass !== cls || classSection !== "logs" || !list) {
        return;
    }
    list.setAttribute("aria-busy", "false");
    list.innerHTML = error
        ? classState("error", "clock", "Could not load the activity log", "Check your connection and try again.", `<button type="button" class="ghost" data-tab="logs">Try again</button>`)
        : activityTable(data, false);
}

// Heading row at the top of a section: title, short note and an optional button.
function sectionHead(title, text, action) {
    return `
        <div class="cw-section-head">
            <div>
                <h3>${title}</h3>
                ${text ? `<p class="hint" id="cw-section-note">${text}</p>` : ""}
            </div>
            ${action ? `<div class="cw-section-actions">${action}</div>` : ""}
        </div>
    `;
}
