// class-list.js: the class list, creating a class, its grade level, and joining with a code.

// ======================================================================
// 3. Class list page
// ======================================================================
// Draws the Classes page. Teachers get the class list with search and filters and their subjects; a student
// goes straight to their class, or to the join form when they have none. Also clears any open workspace.
async function renderClasses() {
    const content = document.getElementById("main-content");

    openClass = null;
    openSubject = null;
    classAccess = null;
    classTasks = null;
    classQuery = "";
    classFilter = "all";

    if (currentRole !== "teacher") {
        renderStudentClass();
        return;
    }

    content.innerHTML = `
        <div class="page-head">
            <div>
                <h2>Class Management</h2>
                <p>Create classes, share the class code, and manage assignments, attendance and class officers.</p>
            </div>
        </div>

        <div class="dash-grid">
            <div class="dash-col">
                <section class="panel class-page-panel" id="class-panel">
                    <div class="panel-head">
                        <h3>Your classes</h3>
                        <button type="button" id="class-form-toggle" aria-expanded="false" aria-controls="class-form-box">
                            ${classIcon("plus")}New class
                        </button>
                    </div>

                    <div id="class-form-box" class="class-form-box" hidden>
                        <form id="class-create-form" class="grid-form class-level-form">
                            <label>Section name<input type="text" id="class-name" placeholder="e.g. Adelfa" maxlength="80" required></label>
                            <label>School level
                                <select id="class-level" required>
                                    <option value="">Choose...</option>
                                    <option value="JHS">Junior High School</option>
                                    <option value="SHS">Senior High School</option>
                                </select>
                            </label>
                            <label>Grade level
                                <select id="class-grade" required disabled><option value="">Choose a school level first</option></select>
                            </label>
                            <label id="class-strand-field" hidden>Strand
                                <select id="class-strand">
                                    <option value="">Choose...</option>
                                    ${CLASS_STRANDS.map(function (s) { return `<option>${s}</option>`; }).join("")}
                                </select>
                            </label>
                            <button type="submit">Create class</button>
                        </form>
                        <p class="hint">A class code is made for you. Share it so students can join. Add subjects inside the class or under Your subjects.</p>
                        <p id="class-status" class="status" role="status"></p>
                    </div>

                    <div class="class-toolbar">
                        <label class="search-field">
                            ${classIcon("search")}
                            <input type="search" id="class-search" placeholder="Search by name, subject or code" aria-label="Search classes" autocomplete="off">
                        </label>
                        <select id="class-sort" aria-label="Sort classes">
                            <option value="newest">Newest first</option>
                            <option value="name">Name A to Z</option>
                            <option value="subject">Subject</option>
                        </select>
                    </div>
                    <div class="chip-filters" role="group" aria-label="Filter classes">
                        ${[["all", "All"], ["owner", "My classes"], ["co", "Co-teaching"]].map(function (f) {
                            return `<button type="button" class="chip${f[0] === "all" ? " active" : ""}" data-class-filter="${f[0]}" aria-pressed="${f[0] === "all"}">${f[1]}</button>`;
                        }).join("")}
                    </div>
                    <p class="hint class-count" id="class-count" aria-live="polite"></p>
                    <div id="class-grid" aria-busy="true">${classSkeleton("cards", 3)}</div>
                </section>
            </div>

            <div class="dash-col">
                <section class="panel class-page-panel" id="subject-panel">
                    <div class="panel-head">
                        <h3>Your subjects</h3>
                        <button type="button" id="subject-form-toggle" aria-expanded="false" aria-controls="subject-form-box">${classIcon("plus")}New subject</button>
                    </div>
                    <div id="subject-form-box" class="class-form-box" hidden>
                        <form id="subject-create-form" class="grid-form">
                            <input type="text" id="subject-name" placeholder="Subject name, e.g. Mathematics" aria-label="Subject name" maxlength="80" required>
                            <fieldset class="check-list">
                                <legend>Classes that take this subject (optional)</legend>
                                <div id="subject-class-picks"></div>
                            </fieldset>
                            <button type="submit">Create subject</button>
                        </form>
                        <p id="subject-status" class="status" role="status"></p>
                    </div>
                    <div id="subject-grid" aria-busy="true">${classSkeleton("rows", 2)}</div>
                </section>
            </div>
        </div>
    `;

    document.getElementById("class-form-toggle").addEventListener("click", function () {
        toggleClassForm();
    });
    document.getElementById("class-create-form").addEventListener("submit", createClass);
    document.getElementById("class-level").addEventListener("change", syncClassLevelFields);
    document.getElementById("subject-create-form").addEventListener("submit", createSubject);
    document.getElementById("subject-form-toggle").addEventListener("click", function () {
        const box = document.getElementById("subject-form-box");
        box.hidden = !box.hidden;
        this.setAttribute("aria-expanded", String(!box.hidden));
        if (!box.hidden) {
            document.getElementById("subject-name").focus();
        }
    });

    document.getElementById("class-search").addEventListener("input", function (event) {
        classQuery = event.target.value;
        drawClassGrid();
    });

    const sort = document.getElementById("class-sort");
    sort.value = classSort;
    sort.addEventListener("change", function (event) {
        classSort = event.target.value;
        drawClassGrid();
    });

    loadClassList();
}

// Student: opens their class, or shows the join form when they have not joined one.
async function renderStudentClass() {
    const content = document.getElementById("main-content");
    content.innerHTML = `<div id="student-class" aria-busy="true">${classSkeleton("rows", 3)}</div>`;

    const [classes, members] = await Promise.all([
        supabaseClient.from("classes").select("*"),
        supabaseClient
            .from("class_members")
            .select("class_id, is_officer, officer_title, can_attendance")
            .eq("student_id", currentUserId)
    ]);

    const box = document.getElementById("student-class");
    if (!box) {
        return;
    }
    if (classes.error || members.error) {
        box.setAttribute("aria-busy", "false");
        box.innerHTML = classState("error", "book", "Could not load your class",
            "Check your internet connection and try again.",
            `<button type="button" class="ghost" data-class-retry>Try again</button>`);
        return;
    }

    classCache = classes.data;
    classMemberships = {};
    members.data.forEach(function (row) { classMemberships[row.class_id] = row; });

    const wanted = pendingClassOpen || {};
    pendingClassOpen = null;
    const joined = classCache.find(function (c) { return classMemberships[c.id]; });
    if (joined) {
        openClassDetail(joined.id, wanted.section, wanted.task);
        return;
    }

    content.innerHTML = `
        <h2>Class Management</h2>
        <p>Join your class with the code from your teacher. Its assignments and updates will show here.</p>
        <section class="panel class-page-panel" id="class-panel">
            <form id="class-join-form" class="grid-form">
                <input type="text" id="join-code" placeholder="Class code" maxlength="10" autocomplete="off" required>
                <button type="submit">Join class</button>
            </form>
            <p class="hint">Ask your teacher for the 6-character class code.</p>
            <p id="class-status" class="status" role="status"></p>
        </section>`;
    document.getElementById("class-join-form").addEventListener("submit", joinWithCode);
}

// Shows or hides the New class form. With no argument it toggles.
function toggleClassForm(open, focus) {
    const box = document.getElementById("class-form-box");
    const button = document.getElementById("class-form-toggle");

    if (!box || !button) {
        return;
    }

    const show = open === undefined ? box.hidden : open;
    box.hidden = !show;
    button.setAttribute("aria-expanded", String(show));

    if (show && focus !== false) {
        const first = box.querySelector("input");
        if (first) {
            first.focus();
        }
    }
}


// Day codes used by the schedules table, and their full names.
const SCHEDULE_WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SCHEDULE_DAY_NAMES = {
    Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday",
    Fri: "Friday", Sat: "Saturday", Sun: "Sunday"
};

// Writes a number into the class summary row, with its label in the singular or plural; a dash when unknown.
function setClassStat(id, value) {
    const element = document.getElementById(id);
    if (element) {
        const label = element.nextElementSibling;
        element.textContent = value == null ? "–" : String(value);
        label.textContent = value === 1 ? label.dataset.one : label.dataset.many;
        element.parentElement.classList.toggle("is-late", id === "cw-stat-overdue" && value > 0);
    }
}

// Time, section, room and teacher lines for one schedule entry.
function scheduleDetails(row, dayLabel) {
    return `
        <p>${dayLabel ? safe(dayLabel) + " · " : ""}${time12(row.start_time)} to ${time12(row.end_time)}</p>
        <p class="hint">${row.section ? safe(row.section) + " · " : ""}${roomLabel(row.rooms)}${row.teacher_name ? " · " + safe(row.teacher_name) : ""}</p>
    `;
}

// Grades and strands offered for each school level (the database checks the same in classes_level_check).
const SCHOOL_LEVELS = { JHS: "Junior High School", SHS: "Senior High School" };

// "Grade 11 · STEM", "Grade 8", or "" for older classes made before levels were recorded.
function classLevelText(item) {
    return item && item.grade_level ? "Grade " + item.grade_level + (item.strand ? " · " + item.strand : "") : "";
}

// The grade list follows the school level; the strand field shows only for Senior High.
function syncClassLevelFields() {
    const level = field("class-level");
    const grade = document.getElementById("class-grade");
    const strandField = document.getElementById("class-strand-field");
    grade.disabled = !level;
    grade.innerHTML = level
        ? `<option value="">Choose...</option>` + CLASS_GRADES[level].map(function (g) { return `<option value="${g}">Grade ${g}</option>`; }).join("")
        : `<option value="">Choose a school level first</option>`;
    strandField.hidden = level !== "SHS";
    document.getElementById("class-strand").required = level === "SHS";
    if (level !== "SHS") {
        document.getElementById("class-strand").value = "";
    }
}

// Owner: sets the grade (and strand) of a class. Classes made before levels were recorded need this before
// their students get Junior or Senior High posts, or accounts can be generated for them.
function openClassLevelDialog(cls) {
    const choices = function (level) {
        return CLASS_GRADES[level].flatMap(function (g) {
            return (level === "SHS" ? CLASS_STRANDS : [""]).map(function (s) {
                const chosen = cls.grade_level === g && (cls.strand || "") === s;
                return `<option value="${level}|${g}|${s}"${chosen ? " selected" : ""}>Grade ${g}${s ? " · " + s : ""}</option>`;
            });
        }).join("");
    };
    const dialog = openAppDialog("Level of " + cls.name, `
        <form class="app-dialog-form" novalidate>
            <label>Grade level
                <select name="level" required>
                    <option value="">Choose...</option>
                    ${Object.keys(CLASS_GRADES).map(function (l) { return `<optgroup label="${SCHOOL_LEVELS[l]}">${choices(l)}</optgroup>`; }).join("")}
                </select>
            </label>
            <p class="hint">Decides which Junior or Senior High announcements and events these students see, and who they can share flashcards with.</p>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions"><button type="submit">Save</button></div>
        </form>`);
    dialog.querySelector("form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const parts = event.target.elements.level.value.split("|");
        const values = { school_level: parts[0], grade_level: Number(parts[1]), strand: parts[2] || null };
        const problem = dialog.querySelector(".field-error");
        if (!isValidClassLevel(values.school_level, values.grade_level, values.strand)) {
            problem.textContent = "Choose a grade level.";
            return;
        }
        const { data, error } = await supabaseClient.from("classes").update(values).eq("id", cls.id).select("id");
        if (error || !data.length) {
            problem.textContent = "Could not save the level. Please try again.";
            return;
        }
        Object.assign(cls, values);
        dialog.close();
        toast("Level saved.", false);
        const line = document.querySelector(".cw-title p");
        if (line) {
            line.textContent = classLevelText(cls) + " · " + classRoleLabel(cls);
        }
    });
}

// Teacher: creates a class with a new code. Tries a few times in case the random code is already taken (error 23505).
async function createClass(event) {
    event.preventDefault();

    const button = event.target.querySelector('button[type="submit"]');
    const name = field("class-name");
    const level = field("class-level");
    const grade = Number(field("class-grade"));
    const strand = level === "SHS" ? field("class-strand") : "";

    if (!name || !isValidClassLevel(level, grade, strand)) {
        showStatus("class-status", "Please enter the section name, school level, grade level" + (level === "SHS" ? " and strand." : "."), true);
        return;
    }

    setBusy(button, true, "Creating...");

    for (let attempt = 0; attempt < 4; attempt++) {
        const { error } = await supabaseClient.from("classes").insert({
            name: name,
            school_level: level,
            grade_level: grade,
            strand: strand || null,
            code: makeCode(),
            owner_id: currentUserId
        });

        if (!error) {
            setBusy(button, false);
            document.getElementById("class-create-form").reset();
            syncClassLevelFields();
            showStatus("class-status", "", false);
            toggleClassForm(false);
            toast("Class \"" + name + "\" created.", false);
            loadClassList();
            return;
        }

        if (error.code !== "23505") {
            break;
        }
    }

    setBusy(button, false);
    showStatus("class-status", "Could not create the class. Please try again.", true);
}

// Student: joins a class with its code (join_class database function), then opens that class.
async function joinWithCode(event) {
    event.preventDefault();

    const button = event.target.querySelector('button[type="submit"]');
    const code = field("join-code").toUpperCase();

    if (!code) {
        showStatus("class-status", "Please enter the class code.", true);
        return;
    }

    setBusy(button, true, "Joining...");
    const { data, error } = await supabaseClient.rpc("join_class", { p_code: code });
    setBusy(button, false);

    if (error) {
        showStatus("class-status", error.code === "23505"
            ? "You are already enrolled in a class. Students can join only one class."
            : error.message, true);
        return;
    }

    toast("You joined " + data + ".", false);
    renderClasses();
}

// Teacher: loads the classes they can see, then draws the grid.
async function loadClassList() {
    const grid = document.getElementById("class-grid");

    if (!grid) {
        return;
    }

    grid.setAttribute("aria-busy", "true");

    const classes = await supabaseClient.from("classes").select("*").order("created_at", { ascending: false });

    const box = document.getElementById("class-grid");
    if (!box) {
        return;
    }
    box.setAttribute("aria-busy", "false");

    if (classes.error) {
        document.getElementById("class-count").textContent = "";
        box.innerHTML = classState("error", "book", "Could not load your classes",
            "Check your internet connection and try again.",
            `<button type="button" class="ghost" data-class-retry>Try again</button>`);
        // Subjects load after the classes do, so do not leave their placeholder running.
        const subjects = document.getElementById("subject-grid");
        subjects.setAttribute("aria-busy", "false");
        subjects.innerHTML = `<p class="empty">Subjects show once your classes load.</p>`;
        return;
    }

    classCache = classes.data;

    if (classCache.length === 0) {
        toggleClassForm(true, false);
    }

    drawClassGrid();
    loadMySubjects();

    // Opened from a notification: go straight to that class, if this user can see it.
    if (pendingClassOpen) {
        const wanted = pendingClassOpen;
        pendingClassOpen = null;
        if (classCache.some(function (c) { return c.id === wanted.id; })) {
            openClassDetail(wanted.id, wanted.section, wanted.task);
        }
    }
}

// Draws the class cards using the current search, filter and sort. Shows a helpful message when nothing matches.
function drawClassGrid() {
    const grid = document.getElementById("class-grid");
    const count = document.getElementById("class-count");

    if (!grid || grid.getAttribute("aria-busy") === "true") {
        return;
    }

    const query = classQuery.trim().toLowerCase();

    let list = classCache.filter(function (item) {
        return classFilter === "all" || classRoleOf(item) === classFilter;
    });

    if (query) {
        list = list.filter(function (item) {
            return [item.name, item.subject, item.code].some(function (value) {
                return String(value || "").toLowerCase().indexOf(query) !== -1;
            });
        });
    }

    list = list.slice().sort(function (a, b) {
        if (classSort === "name") {
            return String(a.name).localeCompare(String(b.name));
        }
        if (classSort === "subject") {
            return String(a.subject || "~").localeCompare(String(b.subject || "~")) || String(a.name).localeCompare(String(b.name));
        }
        return String(b.created_at).localeCompare(String(a.created_at));
    });

    const filtered = query || classFilter !== "all";
    const total = classCache.length + (classCache.length === 1 ? " class" : " classes");
    count.textContent = classCache.length ? (filtered ? "Showing " + list.length + " of " + total : total) : "";

    if (classCache.length === 0) {
        grid.innerHTML = classState("empty", "book", "No classes yet", "Create your first class, then share its code with your students.",
            `<button type="button" data-class-form-open>${classIcon("plus")}Create a class</button>`);
        return;
    }

    if (list.length === 0) {
        grid.innerHTML = classState("empty", "search",
            query ? "No classes match \"" + safe(classQuery.trim()) + "\"" : "No classes in this filter",
            "Try a different name, subject or class code, or show all classes.",
            `<button type="button" class="ghost" data-class-clear>Clear search and filters</button>`);
        return;
    }

    grid.innerHTML = `<div class="class-grid">${list.map(classCard).join("")}</div>`;
}

// HTML for one class card: initials, role badge, name, subject, code and actions.
function classCard(item, index) {
    const owner = classRoleOf(item) === "owner";

    return `
        <article class="class-card ${classTone(item.id)}" style="--i:${Math.min(index, 8)}" data-open-class="${safeAttr(item.id)}">
            <div class="class-card-band">
                <span class="class-avatar" aria-hidden="true">${safe(classInitials(item.name))}</span>
                ${noticeBadge("class:" + item.id)}
                ${classRoleBadge(item)}
            </div>
            <div class="class-card-body">
                <h4>${safe(item.name)}</h4>
                <p>${classLevelText(item) ? safe(classLevelText(item)) + (item.school_level ? " · " + safe(SCHOOL_LEVELS[item.school_level]) : "") : item.subject ? safe(item.subject) : "Add subjects inside the class"}</p>
            </div>
            <div class="class-card-foot">
                <span class="code-tag" title="Class code">${classIcon("key")}<b>${safe(item.code)}</b></span>
                <div class="class-card-actions">
                    <button type="button" class="icon-btn" data-copy-code="${safeAttr(item.code)}" aria-label="Copy class code for ${safeAttr(item.name)}" title="Copy class code">${classIcon("copy")}</button>
                    ${owner ? `<button type="button" class="icon-btn remove" data-delete-class="${safeAttr(item.id)}" aria-label="Delete ${safeAttr(item.name)}" title="Delete class">${classIcon("trash")}</button>` : ""}
                    <button type="button" class="class-open" data-open-class="${safeAttr(item.id)}" aria-label="Open ${safeAttr(item.name)}">Open${classIcon("arrow")}</button>
                </div>
            </div>
        </article>
    `;
}
