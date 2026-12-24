// tutoring.js: Tutoring Services. Students and teachers offer to tutor and find tutors. Only accounts with the
// tutoring.review permission approve or reject offers; everyone else's offers wait for them.

function tutorReviewer() {
    return currentRole === "teacher" && hasPermission(currentProfile, "tutoring.review");
}

// Subjects offered in the form and the filter.
const TUTOR_SUBJECTS = ["Mathematics", "Science", "English", "Filipino", "Araling Panlipunan", "TLE", "MAPEH", "ICT", "Other"];

// Loaded listings, the filters and the list tab on screen.
let tutorCache = [];
let tutorFilter = "";
let tutorSearch = "";
let tutorTutorType = "";
let tutorTab = "available";
let pendingTutorTab = "";  // the tab a notification wants opened
let tutorNew = new Set();  // offers that were new to this user when their tab was opened

// 60/40: listings on the left (Available Tutoring, My Offers and, for reviewers, offers to approve), with filters
// that work in place; the offer or session form on the right. Each side scrolls on its own on wide screens.
async function renderTutoring() {
    const content = document.getElementById("main-content");
    const reviewer = tutorReviewer();
    const canOffer = hasPermission(currentProfile, "tutoring.post");
    tutorFilter = "";
    tutorSearch = "";
    tutorTutorType = "";
    tutorNew = new Set();
    const tabs = [["available", "Available Tutoring"], ["mine", "My Offers"]].concat(reviewer ? [["pending", "Pending Approval"]] : []);
    tutorTab = tabs.some(function (t) { return t[0] === pendingTutorTab; }) ? pendingTutorTab : "available";
    pendingTutorTab = "";

    content.innerHTML = `
        <h2>Tutoring Services</h2>
        <p>${reviewer
            ? "Approve or reject tutoring offers, post sessions, and remove listings that are no longer available."
            : "Find a classmate or teacher who can help you study, or offer to tutor a subject you are good at. Offers appear after approved staff review them."}</p>

        <div class="split split-60">
            <section class="panel split-pane" aria-label="Tutoring listings">
                <div class="tabs tutor-tabs" role="group" aria-label="Show">
                    ${tabs.map(function (t) {
                        return `<button type="button" class="tab${t[0] === tutorTab ? " active" : ""}" data-tutor-tab="${t[0]}" aria-pressed="${t[0] === tutorTab}">${t[1]}<span class="tab-count" id="tutor-n-${t[0]}"></span>${noticeBadge("tutor:" + t[0])}</button>`;
                    }).join("")}
                </div>
                <div class="tutor-filters">
                    <label class="search-field">
                        <svg class="ico" aria-hidden="true"><use href="#i-search"/></svg>
                        <input type="search" id="tu-search" placeholder="Search topic or tutor" aria-label="Search tutoring" autocomplete="off">
                    </label>
                    <select id="tu-filter" aria-label="Subject">
                        <option value="">All subjects</option>
                        ${TUTOR_SUBJECTS.map(function (s) { return `<option>${s}</option>`; }).join("")}
                    </select>
                    <select id="tu-type" aria-label="Tutor">
                        <option value="">All tutors</option>
                        <option value="teacher">Teachers</option>
                        <option value="student">Student tutors</option>
                    </select>
                </div>
                <div id="tutor-list" class="split-scroll" aria-busy="true">${classSkeleton("rows", 4)}</div>
            </section>

            <section class="panel split-pane" aria-labelledby="tutor-form-h">
                <div class="split-scroll">
                <h3 id="tutor-form-h">${reviewer ? "Post a tutoring session" : "Offer to tutor"}</h3>
                ${canOffer ? `
                <form id="tutor-form" class="grid-form tutor-form">
                    <label>Subject <select id="tu-subject">${TUTOR_SUBJECTS.map(function (s) { return `<option>${s}</option>`; }).join("")}</select></label>
                    <label>Topics <input type="text" id="tu-topic" maxlength="120" required></label>
                    <label>When <input type="text" id="tu-when" placeholder="e.g. Tuesdays, 3 to 4 PM" maxlength="80" required></label>
                    <label>Where <input type="text" id="tu-where" placeholder="e.g. Library" maxlength="80"></label>
                    <label>Slots <input type="number" id="tu-slots" min="1" max="50"></label>
                    <label>Details <textarea id="tu-details" rows="4" maxlength="1000" placeholder="Describe how you can help. Do not include phone numbers or home addresses."></textarea></label>
                    <button type="submit">${reviewer ? "Post session" : "Submit for approval"}</button>
                </form>
                <p id="tutor-status" class="status"></p>` : `<p class="empty">Your account cannot post tutoring offers. Ask the administrator.</p>`}
                </div>
            </section>
        </div>
    `;

    if (canOffer) {
        document.getElementById("tutor-form").addEventListener("submit", submitTutoring);
    }
    document.getElementById("tu-filter").addEventListener("change", function (event) {
        tutorFilter = event.target.value;
        drawTutoring();
    });
    document.getElementById("tu-type").addEventListener("change", function (event) {
        tutorTutorType = event.target.value;
        drawTutoring();
    });
    document.getElementById("tu-search").addEventListener("input", function (event) {
        tutorSearch = event.target.value.trim().toLowerCase();
        drawTutoring();
    });

    loadTutoring();
}

// Sends a tutoring offer for approval, or posts it at once for someone who may approve offers.
async function submitTutoring(event) {
    event.preventDefault();

    const reviewer = tutorReviewer();
    const slots = field("tu-slots");

    const { error } = await supabaseClient.from("tutoring_listings").insert({
        subject: field("tu-subject"),
        topic: field("tu-topic"),
        meeting_time: field("tu-when"),
        location: field("tu-where"),
        slots: slots ? Number(slots) : null,
        details: field("tu-details"),
        status: reviewer ? "approved" : "pending",
        tutor_id: currentUserId,
        tutor_name: currentProfile.full_name,
        tutor_role: currentRole
    });

    if (error) {
        showStatus("tutor-status", "Could not save the listing. Please try again.", true);
        return;
    }

    document.getElementById("tutor-form").reset();
    showStatus(
        "tutor-status",
        reviewer ? "Session posted." : "Submitted. Approved staff will review your offer before it appears.",
        false
    );
    document.querySelector('[data-tutor-tab="mine"]').click();
    loadTutoring();
}

// Loads all listings this user can see, then draws them.
async function loadTutoring() {
    const { data, error } = await supabaseClient
        .from("tutoring_listings")
        .select("*")
        .order("created_at", { ascending: false });

    const list = document.getElementById("tutor-list");
    if (!list) {
        return;
    }
    if (error) {
        list.setAttribute("aria-busy", "false");
        list.innerHTML = classState("error", "cap", "Could not load tutoring listings", "Check your connection and try again. If this keeps happening, tell the administrator.",
            `<button type="button" class="ghost" onclick="loadTutoring()">Try again</button>`);
        return;
    }

    tutorCache = data;
    drawTutoring();
}

// HTML card for one listing: subject, tutor, when, where, slots and any action buttons.
function tutorCard(row, actions) {
    const facts = [
        row.meeting_time ? "When: " + safe(row.meeting_time) : "",
        row.location ? "Where: " + safe(row.location) : "",
        row.slots ? row.slots + " slots" : ""
    ].filter(Boolean).join(" · ");

    return `
        <div class="report-card tutor-card${row.is_full ? " full" : ""}">
            <div class="report-top">
                <span class="badge">${safe(row.subject)}</span>
                ${row.tutor_role === "teacher" ? `<span class="badge approved">Teacher</span>` : `<span class="badge">Student tutor</span>`}
                ${row.is_full ? `<span class="badge rejected">Full</span>` : ""}
                ${row.status !== "approved" ? `<span class="badge ${row.status}">${row.status}</span>` : ""}
                ${tutorNew.has(row.id) ? `<span class="badge-new">New</span>` : ""}
            </div>
            <h4>${safe(row.topic)}</h4>
            ${row.details ? `<p>${safe(row.details)}</p>` : ""}
            <p class="meta">${facts}</p>
            <p class="meta">Tutor: ${safe(row.tutor_name)}</p>
            ${actions ? `<div class="note-actions">${actions}</div>` : ""}
        </div>
    `;
}

// Draws the open tab (Available, My offers or Pending approval) with the filters applied, and each tab's count.
function drawTutoring() {
    const teacher = currentRole === "teacher";
    const reviewer = tutorReviewer();
    const list = document.getElementById("tutor-list");

    if (!list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    const matches = function (row) {
        return (!tutorFilter || row.subject === tutorFilter)
            && (!tutorTutorType || row.tutor_role === tutorTutorType)
            && (!tutorSearch || [row.topic, row.tutor_name, row.details, row.subject].join(" ").toLowerCase().indexOf(tutorSearch) !== -1);
    };
    const groups = {
        available: tutorCache.filter(function (row) { return row.status === "approved"; }),
        mine: tutorCache.filter(function (row) { return row.tutor_id === currentUserId; }),
        pending: reviewer ? tutorCache.filter(function (row) { return row.status === "pending"; }) : []
    };
    Object.keys(groups).forEach(function (key) {
        const n = document.getElementById("tutor-n-" + key);
        if (n) {
            n.textContent = groups[key].length ? " " + groups[key].length : "";
        }
    });

    // This tab's offers are on screen now, so its notices count as read. The other tabs keep theirs.
    unreadNotices("tutor:" + tutorTab).forEach(function (n) { tutorNew.add(n.ref_id); });
    ackNotices("tutor:" + tutorTab);

    const rows = groups[tutorTab].filter(matches);
    const empty = {
        available: ["No tutoring listed yet", "Sessions and approved offers will appear here."],
        mine: reviewer ? ["You have not posted any sessions", "Sessions you post appear here."]
            : ["You have not offered to tutor yet", "Your offers appear here with their status."],
        pending: ["Nothing to approve", "New offers will wait here."]
    }[tutorTab];
    if (!rows.length) {
        const offer = tutorTab !== "pending" && document.getElementById("tutor-form")
            ? `<button type="button" class="ghost" onclick="document.getElementById('tu-topic').focus()">${reviewer ? "Post a session" : "Offer to tutor"}</button>` : "";
        list.innerHTML = groups[tutorTab].length
            ? `<p class="empty">Nothing matches these filters.</p>`
            : classState("empty", tutorTab === "pending" ? "check" : "cap", empty[0], empty[1], offer);
        return;
    }

    list.innerHTML = `<div class="tutor-grid">${rows.map(function (row) {
        let actions = "";
        if (tutorTab === "pending") {
            actions = `<button class="ghost" data-tutor-status="approved" data-id="${row.id}">Approve</button>
                <button class="danger" data-tutor-status="rejected" data-id="${row.id}">Reject</button>`;
        } else if (row.status === "approved" && (reviewer || (teacher && row.tutor_id === currentUserId))) {
            // Reviewers, and teachers on their own sessions (enforced by RLS too).
            actions = `<button class="ghost" data-tutor-full="${row.id}" data-full="${row.is_full}">${row.is_full ? "Mark open" : "Mark full"}</button>
                <button class="danger" data-tutor-del="${row.id}">Remove</button>`;
        } else if (row.tutor_id === currentUserId && row.status !== "approved") {
            actions = `<button class="danger" data-tutor-del="${row.id}">${row.status === "pending" ? "Cancel" : "Remove"}</button>`;
        }
        return tutorCard(row, actions);
    }).join("")}</div>`;
}

// Approve/reject (data-tutor-status), mark full (data-tutor-full) or remove (data-tutor-del) a listing.
document.addEventListener("click", async function (event) {
    const tab = currentPage === "tutoring" && event.target.closest("[data-tutor-tab]");
    if (tab) {
        tutorTab = tab.dataset.tutorTab;
        document.querySelectorAll("[data-tutor-tab]").forEach(function (b) {
            b.classList.toggle("active", b === tab);
            b.setAttribute("aria-pressed", String(b === tab));
        });
        drawTutoring();
        return;
    }

    const status = event.target.closest("[data-tutor-status]");

    if (status) {
        const { error } = await supabaseClient
            .from("tutoring_listings")
            .update({ status: status.dataset.tutorStatus })
            .eq("id", status.dataset.id);

        if (error) {
            toast("Could not update the listing. Please try again.");
            return;
        }

        loadTutoring();
        return;
    }

    const full = event.target.closest("[data-tutor-full]");

    if (full) {
        const { error } = await supabaseClient
            .from("tutoring_listings")
            .update({ is_full: full.dataset.full !== "true" })
            .eq("id", full.dataset.tutorFull);

        if (error) {
            toast("Could not update the listing. Please try again.");
            return;
        }

        loadTutoring();
        return;
    }

    const remove = event.target.closest("[data-tutor-del]");

    if (remove) {
        if (!await askConfirm("Remove this tutoring listing?")) {
            return;
        }

        const { error } = await supabaseClient.from("tutoring_listings").delete().eq("id", remove.dataset.tutorDel);

        if (error) {
            toast("Could not remove the listing. Please try again.");
            return;
        }

        loadTutoring();
    }
});
