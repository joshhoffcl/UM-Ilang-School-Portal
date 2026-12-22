// study-data.js: Flashcards & Quiz data. Sets are saved in this browser first, then synced to the study_sets table so they
// follow the user's account.

// Difficulty levels a set can have.
const STUDY_DIFFICULTIES = ["Mixed", "Easy", "Medium", "Hard"];

// Study state: the user's sets and quiz history, whose data is loaded, the cloud sync state,
// and the set, review session and quiz currently open.
let studySets = [];
let studyHistory = [];
let studyLoadedFor = "";
let studyCloud = "idle";
let studySyncedFor = "";
let studyActiveSetId = null;
let studyReview = null;
let studyLearning = [];     // ids of cards sorted into "Still learning", kept on this device
let studyQuiz = null;
let studyShared = null;     // sets other people shared with this user (read-only), null until loaded
let studySharedError = false;


// ======================================================================
// Saving in this browser
// ======================================================================
// localStorage key for one list, made unique per signed-in user.
function studyKey(name) {
    return "study-" + name + "-" + currentUserId;
}

// Reads a saved list; returns [] when nothing is saved or the data is damaged.
function studyReadList(name) {
    try {
        const value = JSON.parse(localStorage.getItem(studyKey(name)));
        return Array.isArray(value) ? value : [];
    } catch (error) {
        return [];
    }
}

// Saves a list. Returns false (and tells the user) when browser storage is full or blocked.
function studyWriteList(name, list) {
    try {
        localStorage.setItem(studyKey(name), JSON.stringify(list));
        return true;
    } catch (error) {
        toast("This could not be saved on this device. Your browser storage may be full; try removing large images.");
        return false;
    }
}

// Loads this user's saved sets and history once per sign-in.
function ensureStudyData() {
    if (studyLoadedFor === currentUserId) {
        return;
    }
    studySets = studyReadList("sets").map(normalizeSet).filter(Boolean);
    studyHistory = studyReadList("history");
    studyLearning = studyReadList("learning");
    studyLoadedFor = currentUserId;
    studyCloud = "idle";
}

// Saves all sets in this browser.
function saveStudySets() {
    return studyWriteList("sets", studySets);
}

// A unique id for a new set or card.
function studyId() {
    if (window.crypto && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
}

// True for an embedded image (a data: URL), which cards may use instead of text.
function isImageData(value) {
    return typeof value === "string" && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(value);
}

// Cleans up one card: fills missing fields and drops invalid ones. Returns null if it is unusable.
function normalizeCard(card) {
    if (!card || typeof card !== "object") {
        return null;
    }
    const question = String(card.question || "").trim();
    const answer = String(card.answer || "").trim();
    if (!question || !answer) {
        return null;
    }
    return {
        id: String(card.id || studyId()),
        question: question,
        description: String(card.description || ""),
        answer: answer,
        choices: Array.isArray(card.choices) ? card.choices.map(String).map(function (c) { return c.trim(); }).filter(Boolean) : [],
        explanation: String(card.explanation || ""),
        image: isImageData(card.image) ? card.image : null,
        attachmentName: String(card.attachmentName || ""),
        attachmentText: String(card.attachmentText || "")
    };
}

// Cleans up one set and its cards. Returns null if it is unusable.
function normalizeSet(set) {
    if (!set || typeof set !== "object" || !set.id) {
        return null;
    }
    const now = new Date().toISOString();
    return {
        id: String(set.id),
        title: String(set.title || "Untitled set").slice(0, 100),
        subject: String(set.subject || "").slice(0, 100),
        description: String(set.description || "").slice(0, 1000),
        difficulty: STUDY_DIFFICULTIES.includes(set.difficulty) ? set.difficulty : "Mixed",
        cards: (Array.isArray(set.cards) ? set.cards : []).map(normalizeCard).filter(Boolean),
        createdAt: set.createdAt || set.created_at || now,
        updatedAt: set.updatedAt || set.updated_at || now,
        synced: Boolean(set.synced),
        shared: Boolean(set.shared),
        ownerId: set.user_id || set.ownerId || ""
    };
}

// The set with this id: one of the user's own, or one shared with them (read-only).
function findSet(id) {
    return studySets.find(function (set) { return set.id === id; })
        || (studyShared || []).find(function (set) { return set.id === id; });
}

// True for the user's own sets; shared sets can be reviewed, quizzed and copied, never changed.
function ownsSet(set) {
    return studySets.indexOf(set) !== -1;
}


// ======================================================================
// Cloud sync
// ======================================================================
// True when the study_sets table is not set up yet, so sync is skipped instead of failing.
function isMissingTable(error) {
    return error && (error.code === "42P01" || error.code === "PGRST205" ||
        /study_sets/.test(error.message || "") && /(not find|does not exist)/i.test(error.message || ""));
}

// A set in the shape of a study_sets row (lengths trimmed to the column limits).
function setToRow(set) {
    return {
        id: set.id,
        user_id: currentUserId,
        title: set.title.slice(0, 100) || "Untitled set",
        subject: set.subject.slice(0, 100),
        description: set.description.slice(0, 1000),
        difficulty: set.difficulty,
        cards: set.cards,
        shared: Boolean(set.shared),
        created_at: set.createdAt,
        updated_at: set.updatedAt
    };
}

// Updates the sync state and the status pill on screen.
function setCloud(state) {
    studyCloud = state;
    const pill = document.getElementById("study-cloud");
    if (pill) {
        pill.outerHTML = cloudPill();
    }
}

// The small status note that shows whether sets are saved to the account, with a button to sync now.
function cloudPill() {
    const states = {
        idle: ["", "Not synced yet"],
        syncing: ["busy", "Syncing..."],
        ok: ["good", "Saved to your account"],
        offline: ["warn", "Saved on this device (offline)"],
        missing: ["warn", "Saved on this device (cloud sync not set up)"]
    };
    const s = states[studyCloud] || states.idle;
    const busy = studyCloud === "syncing";
    return `<div id="study-cloud" class="cloud-pill ${s[0]}">
        <span role="status">${s[1]}</span>
        <button type="button" data-study="sync" ${busy ? "disabled" : ""}><svg class="ico" aria-hidden="true"><use href="#i-refresh"/></svg>${s[0] === "warn" ? "Try again" : "Sync now"}</button>
    </div>`;
}

// Two-way sync: sends pending deletes, then merges local and cloud sets (the newest version of each wins)
// and uploads local changes. announce forces a retry even when the table was missing.
async function syncStudySets(announce) {
    if (studyCloud === "syncing" || studyCloud === "missing" && !announce) {
        return;
    }
    const owner = currentUserId;
    setCloud("syncing");

    const deleted = studyReadList("deleted");
    if (deleted.length) {
        const { error } = await supabaseClient.from("study_sets").delete().in("id", deleted);
        if (!error) {
            studyWriteList("deleted", []);
        }
    }

    // Only this user's sets: other people's shared sets are also readable, and are listed separately.
    const { data, error } = await supabaseClient.from("study_sets").select("*").eq("user_id", owner);

    if (owner !== currentUserId) {
        return;
    }
    if (error) {
        setCloud(isMissingTable(error) ? "missing" : "offline");
        if (announce) {
            toast(isMissingTable(error)
                ? "Cloud sync is not set up yet. Your sets are saved on this device."
                : "Could not reach the cloud. Your sets are saved on this device.", "warning");
        }
        return;
    }

    const pendingDelete = studyReadList("deleted");
    const remote = new Map(data.map(function (row) { return [row.id, row]; }));
    const merged = [];
    const uploads = [];

    studySets.forEach(function (local) {
        const row = remote.get(local.id);
        if (!row) {
            if (!local.synced) {
                merged.push(local);
                uploads.push(local);
            }
            return;
        }
        remote.delete(local.id);
        if (new Date(row.updated_at) > new Date(local.updatedAt)) {
            merged.push(normalizeSet(Object.assign({}, row, { synced: true })));
        } else {
            merged.push(local);
            if (new Date(local.updatedAt) > new Date(row.updated_at) || !local.synced) {
                uploads.push(local);
            }
        }
    });

    remote.forEach(function (row) {
        if (!pendingDelete.includes(row.id)) {
            const set = normalizeSet(Object.assign({}, row, { synced: true }));
            if (set) {
                merged.push(set);
            }
        }
    });

    let uploadError = null;
    if (uploads.length) {
        const result = await supabaseClient.from("study_sets").upsert(uploads.map(setToRow), { onConflict: "id" });
        uploadError = result.error;
        if (!uploadError) {
            uploads.forEach(function (set) { set.synced = true; });
        }
    }

    studySets = merged.filter(Boolean).map(function (set) { return set; });
    saveStudySets();
    studySyncedFor = owner;
    setCloud(uploadError ? "offline" : "ok");

    if (announce) {
        toast(uploadError ? "Some sets could not be uploaded. They are still saved on this device." : "Your study sets are up to date.", Boolean(uploadError));
    }

    if (document.getElementById("study-set-list")) {
        renderStudySetCards();
    }
}

// Uploads one set after a change (stays saved locally if offline). Returns true when the account has it.
async function cloudSaveSet(set) {
    if (studyCloud === "missing") {
        return false;
    }
    const { error } = await supabaseClient.from("study_sets").upsert(setToRow(set), { onConflict: "id" });
    if (error) {
        setCloud(isMissingTable(error) ? "missing" : "offline");
        return false;
    }
    set.synced = true;
    saveStudySets();
    if (studyCloud !== "syncing") {
        setCloud("ok");
    }
    return true;
}

// Deletes a set in the cloud, or remembers to delete it at the next sync if offline.
async function cloudDeleteSet(set) {
    if (!set.synced) {
        return;
    }
    const { error } = await supabaseClient.from("study_sets").delete().eq("id", set.id);
    if (error) {
        const pending = studyReadList("deleted");
        pending.push(set.id);
        studyWriteList("deleted", pending);
    }
}

// Saves a changed set locally, then uploads it.
function commitSet(set) {
    set.updatedAt = new Date().toISOString();
    if (!saveStudySets()) {
        return false;
    }
    cloudSaveSet(set);
    return true;
}
