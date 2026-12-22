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
function renderStudy() {
    ensureStudyData();
    studyHome("sets");
    if (studySyncedFor !== currentUserId) {
        syncStudySets(false);
    }
}

// Home screen with tabs: "sets" (the user's sets), "shared" (sets other people shared) or "history" (past quizzes).
function studyHome(tab) {
    const content = studyContent();

    content.innerHTML = `
        <div class="study-top">
            <h2>Flashcards &amp; Quiz</h2>
            <button type="button" data-study="new-set"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg>New study set</button>
        </div>

        <div class="tabs study-tabs">
            <button type="button" class="tab ${tab === "sets" ? "active" : ""}" data-study="tab" data-id="sets">My sets</button>
            <button type="button" class="tab ${tab === "shared" ? "active" : ""}" data-study="tab" data-id="shared">Shared with me</button>
            <button type="button" class="tab ${tab === "history" ? "active" : ""}" data-study="tab" data-id="history">Quiz history</button>
        </div>

        <div id="study-tab"></div>
    `;

    if (tab === "history") {
        renderStudyHistory();
    } else if (tab === "shared") {
        renderSharedSets();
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
        set.shared ? "Shared with " + shareAudience() : "",
        learning ? learning + " still learning" : ""
    ].filter(Boolean).join(" · ");
    return `
        <li class="stack" data-depth="${depth}">
            <p class="stack-head"><span>${safe(set.subject || "General")}</span><span>${plural(count, "card")}</span></p>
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

// Who sees a set this user shares: teachers and administrators share with every account, students with students
// of their own grade level (the database enforces both).
function shareAudience() {
    return currentRole === "student" ? "classmates" : "everyone";
}

// On the owner's set page: who can see the set, and the button that changes it.
function sharePanel(set) {
    const audience = shareAudience();
    const who = audience === "everyone" ? "Every student and teacher" : "Students of your grade level";
    const text = set.shared ? who + " can review, quiz and copy it. Only you can change it."
        : set.cards.length ? "If you share it, " + who.charAt(0).toLowerCase() + who.slice(1) + " can review, quiz and copy it, but not change it."
        : "Add a card first, then you can share this set.";
    return `
        <section class="study-share ${set.shared ? "is-shared" : ""}" aria-label="Sharing">
            <svg class="ico" aria-hidden="true"><use href="#i-users"/></svg>
            <p><strong>${set.shared ? "Shared with " + audience : "Only you can see this set"}</strong>${text}</p>
            <button type="button" class="${set.shared ? "ghost" : "study-second"}" data-study="share" data-id="${set.id}" ${set.shared || set.cards.length ? "" : "disabled"}>${set.shared ? "Stop sharing" : "Share with " + audience}</button>
        </section>
    `;
}

// Turns sharing on or off for one of the user's sets. It only counts once the account has it, so a failed
// upload puts the set back as it was and says so.
async function toggleShareSet(id, button) {
    const set = studySets.find(function (s) { return s.id === id; });
    if (!set) {
        return;
    }
    const share = !set.shared;
    button.disabled = true;
    button.textContent = share ? "Sharing..." : "Stopping...";

    set.shared = share;
    set.updatedAt = new Date().toISOString();
    const saved = await cloudSaveSet(set);
    if (!saved) {
        set.shared = !share;
    }
    saveStudySets();
    if (saved) {
        toast(share ? "\"" + set.title + "\" is now shared with " + shareAudience() + "." : "\"" + set.title + "\" is private again.", false);
    } else {
        toast(share ? "This set could not be shared. Check your connection and try again."
            : "Sharing could not be stopped, so others can still see this set. Check your connection and try again.");
    }

    // Redraw only when this set's page is still the one on screen.
    if (button.isConnected) {
        studyOpenSet(id);
        document.querySelector('[data-study="share"]').focus({ preventScroll: true });
    }
}

// Sets other people shared: from teachers to everyone, and from students to their own grade level. Row level
// security returns only those this account may see.
// shortcut: loads every shared set with its cards and pictures; load the cards on open if this list gets slow.
async function renderSharedSets() {
    const box = document.getElementById("study-tab");
    box.innerHTML = `<p class="hint study-lead">You can review these sets, take a quiz or save your own copy.</p><div id="study-shared-list" aria-busy="true">${classSkeleton("rows", 3)}</div>`;
    const owner = currentUserId;
    const { data, error } = await supabaseClient.from("study_sets").select("*")
        .eq("shared", true).neq("user_id", owner).order("updated_at", { ascending: false });
    if (owner !== currentUserId) {
        return;
    }
    studySharedError = Boolean(error);
    studyShared = error ? [] : data.map(normalizeSet).filter(Boolean);
    const labels = await personLabels(studyShared.map(function (s) { return s.ownerId; }));
    const list = document.getElementById("study-shared-list");
    if (!list) {
        return;
    }
    list.setAttribute("aria-busy", "false");
    if (studySharedError) {
        list.innerHTML = classState("error", "cards", "Could not load shared sets", "Check your connection and try again.",
            `<button type="button" class="ghost" data-study="tab" data-id="shared">Try again</button>`);
        return;
    }
    if (!studyShared.length) {
        list.innerHTML = classState("empty", "cards", "Nothing shared with you yet", "To share one of your sets, open it and choose Share with " + shareAudience() + ".",
            `<button type="button" class="ghost" data-study="tab" data-id="sets">Go to my sets</button>`);
        return;
    }
    // The last group is only used when the names and roles could not be loaded.
    list.innerHTML = [["From teachers", "teacher"], ["From classmates", "student"], ["Other sets", undefined]].map(function (group) {
        const sets = studyShared.filter(function (set) { return personRoleCache[set.ownerId] === group[1]; });
        return !sets.length ? "" : `<h3 class="study-group">${group[0]}</h3><ul class="stack-grid">${sets.map(function (set) {
            return studyStack(set, labels[set.ownerId] || "someone at school");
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
