// study-home.js: the Flashcards & Quiz home page, shared sets and quiz history.

// ======================================================================
// Shared helpers
// ======================================================================
// The main content area.
function studyContent() {
    return document.getElementById("main-content");
}

// A shuffled copy of a list (Fisher-Yates).
function shuffled(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = copy[i];
        copy[i] = copy[j];
        copy[j] = t;
    }
    return copy;
}

// Normalises an answer for comparing: lower case, single spaces, no trailing punctuation.
function normAnswer(value) {
    return String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
}

// True when a card has at least two choices and one of them is the answer.
function isMultipleChoice(card) {
    return card.choices.length >= 2 && card.choices.some(function (c) { return normAnswer(c) === normAnswer(card.answer); });
}

// "1 card" / "3 cards".
function plural(n, word) {
    return n + " " + word + (n === 1 ? "" : "s");
}

// Page heading with a back button above it.
function studyHeader(title, subtitle, backAction, backLabel, backId) {
    return `
        <button type="button" class="study-link study-back" data-study="${backAction}" ${backId ? `data-id="${backId}"` : ""}><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg>${backLabel}</button>
        <h2>${safe(title)}</h2>
        ${subtitle ? `<p>${subtitle}</p>` : ""}
    `;
}

// Reads an image (up to 10 MB) and returns it as a data: URL, shrunk for storage.
function readImageFile(file) {
    return new Promise(function (resolve, reject) {
        if (!file.type.startsWith("image/")) {
            reject(new Error("Please choose an image file."));
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            reject(new Error("Please choose an image smaller than 10 MB."));
            return;
        }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = function () {
            const scale = Math.min(1, 900 / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            let quality = 0.82;
            let data = canvas.toDataURL("image/jpeg", quality);
            while (data.length > 700000 && quality > 0.4) {
                quality -= 0.12;
                data = canvas.toDataURL("image/jpeg", quality);
            }
            resolve(data);
        };
        img.onerror = function () {
            URL.revokeObjectURL(url);
            reject(new Error("That image could not be read."));
        };
        img.src = url;
    });
}

// ======================================================================
// Home and sets
// ======================================================================
// Opens the Flashcards & Quiz page.
async function renderStudy() {
    ensureStudyData();
    const wanted = pendingStudyOpen;
    pendingStudyOpen = "";
    studyFolderId = "";
    if (studySyncedFor !== currentUserId) {
        syncStudySets(false);
    }
    loadStudyShares().then(renderStudySetCards);
    await studyHome(wanted ? "shared" : "sets");
    // Still on the list a notification led to: go on to its set.
    if (wanted && studyShared && document.getElementById("study-shared-list")) {
        if (findSet(wanted)) {
            studyOpenSet(wanted);
        } else {
            toast("That set is no longer shared with you.", "info");
        }
    }
}

// Home screen with tabs: "sets" (the user's sets), "shared" (sets other people shared), "folders" or "history" (past
// quizzes). Resolves once the tab is drawn.
function studyHome(tab) {
    const content = studyContent();

    content.innerHTML = `
        <div class="study-top">
            <h2>Flashcards &amp; Quiz</h2>
            <button type="button" data-study="new-set"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg>New study set</button>
        </div>

        <div class="tabs study-tabs">
            <button type="button" class="tab ${tab === "sets" ? "active" : ""}" data-study="tab" data-id="sets">My sets</button>
            <button type="button" class="tab ${tab === "shared" ? "active" : ""}" data-study="tab" data-id="shared">Shared with me${noticeBadge("study:shared")}</button>
            <button type="button" class="tab ${tab === "folders" ? "active" : ""}" data-study="tab" data-id="folders">Folders</button>
            <button type="button" class="tab ${tab === "history" ? "active" : ""}" data-study="tab" data-id="history">Quiz history</button>
        </div>

        <div id="study-tab"></div>
    `;

    if (tab === "history") {
        renderStudyHistory();
    } else if (tab === "shared") {
        return renderSharedSets();
    } else if (tab === "folders") {
        return renderStudyFolders();
    } else {
        document.getElementById("study-tab").innerHTML = `
            <div class="study-toolbar">
                <label class="search-field">
                    <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
                    <input type="search" id="study-search" placeholder="Search study sets" aria-label="Search study sets">
                </label>
                ${cloudPill()}
            </div>
            <div id="study-set-list"></div>
        `;
        document.getElementById("study-search").addEventListener("input", renderStudySetCards);
        renderStudySetCards();
    }
}

// One set as a stack of index cards. The title opens the set (the whole stack is its click area);
// more cards make a thicker stack.
function studyStack(set, sharedBy) {
    const count = set.cards.length;
    const learning = stillLearning(set).length;
    const depth = count >= 25 ? 3 : count >= 10 ? 2 : count >= 2 ? 1 : 0;
    const note = sharedBy ? "By " + safe(sharedBy) : [
        sharedWithText(set) ? "Shared with " + sharedWithText(set) : "",
        learning ? learning + " still learning" : ""
    ].filter(Boolean).join(" · ");
    return `
        <li class="stack" data-depth="${depth}">
            <p class="stack-head"><span>${safe(set.subject || "General")}</span>${sharedBy ? noticeBadge("study:" + set.id) : ""}<span>${plural(count, "card")}</span></p>
            <h3><button type="button" class="stack-open" data-study="open" data-id="${set.id}">${safe(set.title)}</button></h3>
            <div class="stack-foot">
                <span>${note}</span>
                ${count || sharedBy
                    ? `<button type="button" data-study="review" data-id="${set.id}" aria-label="Review ${safeAttr(set.title)}" ${count ? "" : "disabled"}>Review</button>`
                    : `<button type="button" class="ghost" data-study="add-card" data-id="${set.id}">Add cards</button>`}
            </div>
        </li>
    `;
}

// Draws the user's sets that match the search, newest first.
function renderStudySetCards() {
    const box = document.getElementById("study-set-list");
    if (!box) {
        return;
    }

    const search = normAnswer((document.getElementById("study-search") || {}).value || "");
    const sets = studySets
        .filter(function (set) {
            return !search || normAnswer(set.title).includes(search) || normAnswer(set.subject).includes(search);
        })
        .sort(function (a, b) { return b.updatedAt.localeCompare(a.updatedAt); });

    if (sets.length === 0) {
        box.innerHTML = studySets.length
            ? `<p class="empty">No study sets match your search.</p>`
            : `
                <div class="study-blank">
                    <h3>No study sets yet</h3>
                    <p>Write a question on one side and the answer on the other. Your sets will appear here.</p>
                    <button type="button" data-study="new-set">Create a study set</button>
                </div>
            `;
        return;
    }

    box.innerHTML = `<ul class="stack-grid">${sets.map(function (set) { return studyStack(set); }).join("")}</ul>`;
}

// Who the user's own sets are shared with: set id -> { people: [ids], classes: [ids] }.
let studyShares = {};

async function loadStudyShares() {
    const { data, error } = await supabaseClient.from("study_shares").select("set_id, user_id, class_id");
    if (error) {
        return;
    }
    studyShares = {};
    data.forEach(function (row) {
        const to = studyShares[row.set_id] = studyShares[row.set_id] || { people: [], classes: [] };
        (row.user_id ? to.people : to.classes).push(row.user_id || row.class_id);
    });
}

// "all classmates, 1 section, 2 people", or "" when a set is private.
function sharedWithText(set) {
    const to = studyShares[set.id] || { people: [], classes: [] };
    return [
        set.shared ? shareAudience() : "",
        to.classes.length ? plural(to.classes.length, "section") : "",
        to.people.length ? to.people.length + (to.people.length === 1 ? " person" : " people") : ""
    ].filter(Boolean).join(", ");
}

// The widest choice: teachers and administrators can share with every account, students with students of their own
// grade level (the database enforces both).
function shareAudience() {
    return currentRole === "student" ? "all classmates" : "everyone";
}

// On the owner's set page: who can see the set, and the button that changes it.
function sharePanel(set) {
    const to = sharedWithText(set);
    const text = to ? "They can review, quiz and copy it. Only you can change it."
        : set.cards.length ? "Share it with one person, several people or a whole section. They can review, quiz and copy it, but not change it."
        : "Add a card first, then you can share this set.";
    return `
        <section class="study-share ${to ? "is-shared" : ""}" aria-label="Sharing">
            <svg class="ico" aria-hidden="true"><use href="#i-users"/></svg>
            <p><strong>${to ? "Shared with " + to : "Only you can see this set"}</strong>${text}</p>
            <button type="button" class="${to ? "ghost" : "study-second"}" data-study="share" data-id="${set.id}" ${to || set.cards.length ? "" : "disabled"}>${to ? "Change sharing" : "Share"}</button>
        </section>
    `;
}

// Chooses who a set is shared with. The database keeps the list and says who this user may share with.
async function openShareDialog(id, button) {
    const set = studySets.find(function (s) { return s.id === id; });
    if (!set) {
        return;
    }
    button.disabled = true;
    const saved = set.synced || await cloudSaveSet(set);
    const [targets] = saved ? await Promise.all([supabaseClient.rpc("study_share_targets"), loadStudyShares()]) : [{ error: true }];
    const now = studyShares[id] || { people: [], classes: [] };
    // Someone who left the sender's class stays listed until they are unticked.
    const listed = (targets.data || []).map(function (t) { return t.id; });
    const gone = now.people.filter(function (p) { return !listed.includes(p); });
    const labels = await personLabels(gone);
    button.disabled = false;
    if (targets.error) {
        toast("Could not open sharing. A set must be saved to your account first, so check your connection and try again.");
        return;
    }
    const rows = targets.data.concat(
        gone.map(function (p) { return { kind: "person", id: p, name: labels[p] || "Someone at school", detail: "" }; }),
        now.classes.filter(function (c) { return !listed.includes(c); }).map(function (c) { return { kind: "section", id: c, name: "A section you are no longer in", detail: "" }; }));
    const list = function (kind, label, on) {
        const mine = rows.filter(function (t) { return t.kind === kind; })
            .sort(function (a, b) { return on.includes(b.id) - on.includes(a.id); });  // the chosen ones first
        return mine.length ? `<fieldset class="check-list"><legend>${label}</legend><div class="pick-list">${mine.map(function (t) {
            return `<label><input type="checkbox" name="${kind}" value="${safeAttr(t.id)}"${on.includes(t.id) ? " checked" : ""}>
                <span>${safe(t.name)}${t.detail ? `<small class="hint">${safe(t.detail)}</small>` : ""}</span></label>`;
        }).join("")}</div></fieldset>` : "";
    };
    const dialog = openAppDialog("Share " + set.title, `
        <form class="app-dialog-form" novalidate>
            <label class="search-field">${classIcon("search")}<input type="search" name="find" placeholder="Search sections and people" aria-label="Search sections and people" autocomplete="off"></label>
            ${list("section", "Sections", now.classes)}
            ${list("person", "People", now.people)}
            <fieldset class="check-list"><legend>Everyone</legend>
                <label><input type="checkbox" name="everyone"${set.shared ? " checked" : ""}> <span>${currentRole === "student" ? "All students of my grade level" : "Every student and teacher"}<small class="hint">They find it under Shared with me. Only the people and sections chosen above get a notification.</small></span></label>
            </fieldset>
            <p class="field-error" role="alert"></p>
            <div class="app-dialog-actions">
                <button type="button" class="ghost" data-dialog-cancel>Cancel</button>
                <button type="submit">Save sharing</button>
            </div>
        </form>`);
    const form = dialog.querySelector("form");
    const error = form.querySelector(".field-error");
    form.querySelector("[data-dialog-cancel]").addEventListener("click", function () { dialog.close(); });
    form.elements.find.addEventListener("input", function (event) {
        const q = event.target.value.trim().toLowerCase();
        form.querySelectorAll(".pick-list label").forEach(function (label) {
            label.hidden = !label.textContent.toLowerCase().includes(q);
        });
    });
    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const picked = function (kind) {
            return Array.from(form.querySelectorAll('[name="' + kind + '"]:checked')).map(function (b) { return b.value; });
        };
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        const { error: shareError } = await supabaseClient.rpc("share_study_set", { p_set: id, p_users: picked("person"), p_classes: picked("section") });
        let done = !shareError;
        // The set only counts as shared with everyone once the account has it.
        if (done && form.elements.everyone.checked !== set.shared) {
            const before = set.updatedAt;
            set.shared = !set.shared;
            set.updatedAt = new Date().toISOString();
            done = await cloudSaveSet(set);
            if (!done) {
                set.shared = !set.shared;
                set.updatedAt = before;
            }
        }
        await loadStudyShares();
        submit.disabled = false;
        if (!done) {
            error.textContent = shareError && shareError.code === "42501" ? shareError.message : "Could not save the sharing. Check your connection and try again.";
            return;
        }
        dialog.close();
        const to = sharedWithText(set);
        toast("\"" + set.title + "\" is now " + (to ? "shared with " + to + "." : "private."), "success");
        if (document.querySelector('[data-study="share"][data-id="' + id + '"]')) {
            studyOpenSet(id);
        }
    });
}

// Sets other people shared with this user: by name, through a section, or with everyone. Row level security returns
// only those this account may see.
// shortcut: loads every shared set with its cards and pictures; load the cards on open if this list gets slow.
async function loadSharedSets() {
    const owner = currentUserId;
    const { data, error } = await supabaseClient.from("study_sets").select("*")
        .neq("user_id", owner).order("updated_at", { ascending: false });
    if (owner !== currentUserId) {
        return;
    }
    studyShared = error ? null : data.map(normalizeSet).filter(Boolean);
    await personLabels((studyShared || []).map(function (s) { return s.ownerId; }));
}

async function renderSharedSets() {
    const box = document.getElementById("study-tab");
    box.innerHTML = `<p class="hint study-lead">You can review these sets, take a quiz or save your own copy.</p><div id="study-shared-list" aria-busy="true">${classSkeleton("rows", 3)}</div>`;
    await loadSharedSets();
    const list = document.getElementById("study-shared-list");
    if (!list) {
        return;
    }
    list.setAttribute("aria-busy", "false");
    if (!studyShared) {
        list.innerHTML = classState("error", "cards", "Could not load shared sets", "Check your connection and try again.",
            `<button type="button" class="ghost" data-study="tab" data-id="shared">Try again</button>`);
        return;
    }
    if (!studyShared.length) {
        list.innerHTML = classState("empty", "cards", "Nothing shared with you yet", "To share one of your sets, open it and choose Share.",
            `<button type="button" class="ghost" data-study="tab" data-id="sets">Go to my sets</button>`);
        return;
    }
    // The last group is only used when the names and roles could not be loaded.
    list.innerHTML = [["From teachers", "teacher"], ["From classmates", "student"], ["Other sets", undefined]].map(function (group) {
        const sets = studyShared.filter(function (set) { return personRoleCache[set.ownerId] === group[1]; });
        return !sets.length ? "" : `<h3 class="study-group">${group[0]}</h3><ul class="stack-grid">${sets.map(function (set) {
            return studyStack(set, personLabelCache[set.ownerId] || "someone at school");
        }).join("")}</ul>`;
    }).join("");
}

// Lists finished quizzes with their scores and the average.
function renderStudyHistory() {
    const box = document.getElementById("study-tab");

    if (studyHistory.length === 0) {
        box.innerHTML = classState("empty", "cards", "No quizzes yet", "Finish a quiz to see your score here.",
            `<button type="button" class="ghost" data-study="tab" data-id="sets">Go to my sets</button>`);
        return;
    }

    const average = Math.round(studyHistory.reduce(function (t, h) { return t + h.percentage; }, 0) / studyHistory.length);
    const rows = studyHistory.map(function (item) {
        const tone = item.percentage >= 75 ? "approved" : item.percentage >= 50 ? "pending" : "rejected";
        return `
            <tr>
                <td>${safe(new Date(item.date).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }))}</td>
                <td>${safe(item.title)}</td>
                <td>${item.score} / ${item.total}</td>
                <td><span class="badge ${tone}">${item.percentage}%</span></td>
            </tr>
        `;
    });

    box.innerHTML = `
        <div class="study-toolbar">
            <p>Average score <strong class="study-average">${average}%</strong> over ${studyHistory.length === 1 ? "1 quiz" : studyHistory.length + " quizzes"}. Saved on this device.</p>
            <button type="button" class="danger" data-study="clear-history">Clear history</button>
        </div>
        ${buildTable(["Date", "Study set", "Score", "Result"], rows)}
    `;
}
