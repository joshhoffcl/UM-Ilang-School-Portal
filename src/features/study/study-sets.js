// study-sets.js: making, editing and copying flashcard sets and their cards.

// Form to create a set (id null) or edit one.
function studySetForm(id) {
    const set = id ? findSet(id) : null;
    const content = studyContent();

    content.innerHTML = `
        ${set
            ? studyHeader("Edit study set", safe(set.title), "open", "Back to set", set.id)
            : studyHeader("New study set", "Set up a new collection of flashcards.", "home", "Study sets")}
        <form id="study-set-form" class="grid-form study-form">
            <label>Title
                <input type="text" id="set-title" maxlength="100" required value="${set ? safeAttr(set.title) : ""}">
            </label>
            <label>Subject
                <input type="text" id="set-subject" placeholder="For example, Science" maxlength="100" value="${set ? safeAttr(set.subject) : ""}">
            </label>
            <label>Difficulty
                <select id="set-difficulty">
                    ${STUDY_DIFFICULTIES.map(function (d) { return `<option ${set && set.difficulty === d ? "selected" : ""}>${d}</option>`; }).join("")}
                </select>
            </label>
            <label>Description (optional)
                <textarea id="set-description" maxlength="1000" rows="3">${set ? safe(set.description) : ""}</textarea>
            </label>
            <div class="form-actions">
                <button type="submit">${set ? "Save changes" : "Create study set"}</button>
                ${set ? `<button type="button" class="danger" data-study="delete-set" data-id="${set.id}">Delete study set</button>` : ""}
            </div>
        </form>
    `;

    document.getElementById("study-set-form").addEventListener("submit", function (event) {
        event.preventDefault();
        const values = {
            title: document.getElementById("set-title").value.trim(),
            subject: document.getElementById("set-subject").value.trim(),
            difficulty: document.getElementById("set-difficulty").value,
            description: document.getElementById("set-description").value.trim()
        };

        if (!values.title) {
            toast("Please give the study set a title.", "warning");
            return;
        }

        if (set) {
            Object.assign(set, values);
            if (commitSet(set)) {
                toast("Study set saved.", false);
                studyOpenSet(set.id);
            }
            return;
        }

        const now = new Date().toISOString();
        const created = Object.assign({ id: studyId(), cards: [], createdAt: now, updatedAt: now, synced: false }, values);
        studySets.push(created);
        if (commitSet(created)) {
            studyOpenSet(created.id);
        } else {
            studySets.pop();
        }
    });
}

// Deletes a set after confirming.
async function deleteStudySet(id) {
    const set = findSet(id);
    if (!set || !await askConfirm("Delete \"" + set.title + "\" and all of its flashcards? This cannot be undone.")) {
        return;
    }
    studySets = studySets.filter(function (s) { return s.id !== id; });
    if (saveStudySets()) {
        cloudDeleteSet(set);
        toast("Study set deleted.", false);
        studyHome("sets");
    }
}

// Makes a copy of a set under a new id.
function copyStudySet(id) {
    const set = findSet(id);
    if (!set) {
        return;
    }
    const now = new Date().toISOString();
    const copy = normalizeSet(Object.assign({}, JSON.parse(JSON.stringify(set)), {
        id: studyId(),
        title: (set.title + " (copy)").slice(0, 100),
        createdAt: now,
        updatedAt: now,
        synced: false,
        shared: false,
        ownerId: currentUserId
    }));
    copy.cards.forEach(function (card) { card.id = studyId(); });
    studySets.push(copy);
    if (commitSet(copy)) {
        toast("Made a copy of \"" + set.title + "\".", false);
        studyOpenSet(copy.id);
    }
}


// Opens a set: the review and quiz buttons, then its cards as rows. The owner selects a row to edit that card.
function studyOpenSet(id) {
    const set = findSet(id);
    if (!set) {
        studyHome("sets");
        return;
    }
    studyActiveSetId = id;
    const count = set.cards.length;
    const own = ownsSet(set);
    const learning = stillLearning(set).length;
    const about = safe(set.subject || "General") + " · " + safe(set.difficulty);

    studyContent().innerHTML = `
        ${own
            ? studyHeader(set.title, about, "home", "Study sets")
            : studyHeader(set.title, about + " · Shared by " + safe(personLabelCache[set.ownerId] || "someone at school") + ", read-only", "tab", "Shared with me", "shared")}
        ${set.description ? `<p class="study-desc">${safe(set.description)}</p>` : ""}
        <div class="study-main-actions">
            <button type="button" data-study="review" data-id="${set.id}" ${count ? "" : "disabled"}>Review</button>
            <button type="button" class="study-second" data-study="quiz" data-id="${set.id}" ${count ? "" : "disabled"}>Quiz</button>
        </div>
        ${learning ? `<p class="study-learning">${learning} still learning. <button type="button" class="study-link" data-study="review-learning" data-id="${set.id}">Review only ${learning === 1 ? "this card" : "these"}</button></p>` : ""}
        <div class="study-more">
            <button type="button" class="study-link" data-study="copy" data-id="${set.id}">${own ? "Make a copy" : "Save a copy"}</button>
            ${own ? `<button type="button" class="study-link" data-study="edit-set" data-id="${set.id}">Edit details</button>` : ""}
        </div>
        ${own ? sharePanel(set) : ""}
        <div class="study-list-head">
            <h3>${plural(count, "card")}</h3>
            ${own ? `<button type="button" class="ghost" data-study="add-card" data-id="${set.id}"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg>Add card</button>` : ""}
        </div>
        ${count
            ? `<ol class="card-rows">${set.cards.map(function (card, index) { return `<li>${studyCardRow(card, index, own)}</li>`; }).join("")}</ol>`
            : `<p class="empty">${own ? "No cards yet. Add your first question and answer." : "This set has no cards yet."}</p>`}
    `;
}

// One card in a set's list: question, answer and a note of what else it holds.
function studyCardRow(card, index, own) {
    const extras = [
        card.choices.length ? plural(card.choices.length, "choice") : "",
        card.description ? "hint" : "",
        card.explanation ? "explanation" : "",
        card.attachmentName ? safe(card.attachmentName) : ""
    ].filter(Boolean).join(" · ");
    const body = `
        <span class="row-number">${index + 1}</span>
        <span class="row-question">${safe(card.question)}${extras ? `<small>${extras}</small>` : ""}</span>
        <span class="row-answer">${safe(card.answer)}</span>
        ${card.image ? `<img src="${card.image}" alt="Image on card ${index + 1}">` : ""}
    `;
    return own
        ? `<button type="button" class="card-row" data-study="edit-card" data-id="${card.id}">${body}<span class="study-sr">Edit card</span></button>`
        : `<div class="card-row">${body}</div>`;
}

// ======================================================================
// Cards
// ======================================================================
// Form to add a card (cardId null) or edit one: question, answer, optional choices and images.
function studyCardForm(cardId) {
    const set = findSet(studyActiveSetId);
    if (!set) {
        studyHome("sets");
        return;
    }
    const card = cardId ? set.cards.find(function (c) { return c.id === cardId; }) : null;
    let image = card ? card.image : null;

    studyContent().innerHTML = `
        ${studyHeader(card ? "Edit flashcard" : "New flashcard", "Study set: " + safe(set.title), "open", "Back to set", set.id)}
        <form id="card-form" class="grid-form study-form" autocomplete="off">
            <label>Question or term
                <textarea id="card-question" maxlength="500" rows="2" required>${card ? safe(card.question) : ""}</textarea>
            </label>
            <label>Hint (optional)
                <textarea id="card-description" maxlength="1000" rows="2">${card ? safe(card.description) : ""}</textarea>
            </label>
            <label>Answer
                <textarea id="card-answer" maxlength="500" rows="2" required>${card ? safe(card.answer) : ""}</textarea>
            </label>
            <label>Multiple-choice options, one per line, including the answer (optional)
                <textarea id="card-choices" rows="4">${card ? safe(card.choices.join("\n")) : ""}</textarea>
            </label>
            <label>Explanation, shown with the answer (optional)
                <textarea id="card-explanation" maxlength="1000" rows="2">${card ? safe(card.explanation) : ""}</textarea>
            </label>
            <label>Image (optional)
                <input type="file" id="card-image" accept="image/*">
            </label>
            <div id="card-image-preview" class="image-preview"></div>
            <label>Document (optional)
                <input type="file" id="card-file" accept=".txt,.pdf,.doc,.docx">
            </label>
            <p class="hint">Text files are read and saved with the card. PDF and Word files are attached by name only.</p>
            <p class="hint" id="card-file-name">${card && card.attachmentName ? "Current attachment: " + safe(card.attachmentName) : ""}</p>
            <div class="form-actions">
                <button type="submit">${card ? "Save flashcard" : "Add flashcard"}</button>
                ${card
                    ? `<button type="button" class="danger" data-study="delete-card" data-id="${card.id}">Delete flashcard</button>`
                    : `<button type="button" class="ghost" id="card-save-another">Save and add another</button>`}
            </div>
        </form>
    `;

    function showImage() {
        const box = document.getElementById("card-image-preview");
        box.innerHTML = image
            ? `<img src="${image}" alt="Selected image"><button type="button" class="ghost" id="card-image-remove">Remove image</button>`
            : "";
        const remove = document.getElementById("card-image-remove");
        if (remove) {
            remove.addEventListener("click", function () {
                image = null;
                document.getElementById("card-image").value = "";
                showImage();
            });
        }
    }
    showImage();

    document.getElementById("card-image").addEventListener("change", async function () {
        const file = this.files[0];
        if (!file) {
            return;
        }
        try {
            image = await readImageFile(file);
            showImage();
        } catch (error) {
            this.value = "";
            toast(error.message);
        }
    });

    document.getElementById("card-file").addEventListener("change", function () {
        const file = this.files[0];
        document.getElementById("card-file-name").textContent = file ? "Selected: " + file.name : "";
    });

    let addAnother = false;
    const another = document.getElementById("card-save-another");
    if (another) {
        another.addEventListener("click", function () {
            addAnother = true;
            document.getElementById("card-form").requestSubmit();
        });
    }

    document.getElementById("card-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const question = document.getElementById("card-question").value.trim();
        const answer = document.getElementById("card-answer").value.trim();
        const choices = Array.from(new Set(document.getElementById("card-choices").value
            .split("\n").map(function (v) { return v.trim(); }).filter(Boolean)));

        if (!question || !answer) {
            toast("Please enter a question and the correct answer.", "warning");
            addAnother = false;
            return;
        }
        if (choices.length === 1) {
            toast("Add at least two multiple-choice options, or leave the options empty.", "warning");
            addAnother = false;
            return;
        }
        if (choices.length && !choices.some(function (c) { return normAnswer(c) === normAnswer(answer); })) {
            toast("One of the multiple-choice options must match the correct answer exactly.", "warning");
            addAnother = false;
            return;
        }

        let attachmentName = card ? card.attachmentName : "";
        let attachmentText = card ? card.attachmentText : "";
        const file = document.getElementById("card-file").files[0];
        if (file) {
            attachmentName = file.name;
            attachmentText = /\.(txt|md)$/i.test(file.name) || file.type === "text/plain" ? (await file.text()).slice(0, 20000) : "";
        }

        const data = normalizeCard({
            id: card ? card.id : studyId(),
            question: question,
            description: document.getElementById("card-description").value.trim(),
            answer: answer,
            choices: choices,
            explanation: document.getElementById("card-explanation").value.trim(),
            image: image,
            attachmentName: attachmentName,
            attachmentText: attachmentText
        });

        if (card) {
            set.cards[set.cards.indexOf(card)] = data;
        } else {
            set.cards.push(data);
        }

        if (!commitSet(set)) {
            if (!card) {
                set.cards.pop();
            }
            return;
        }

        if (addAnother) {
            toast("Flashcard added.", false);
            studyCardForm(null);
            document.getElementById("card-question").focus();
        } else {
            studyOpenSet(set.id);
        }
    });
}

// Deletes a card after confirming.
async function deleteStudyCard(cardId) {
    const set = findSet(studyActiveSetId);
    if (!set || !await askConfirm("Delete this flashcard?")) {
        return;
    }
    set.cards = set.cards.filter(function (c) { return c.id !== cardId; });
    if (commitSet(set)) {
        studyOpenSet(set.id);
    }
}
