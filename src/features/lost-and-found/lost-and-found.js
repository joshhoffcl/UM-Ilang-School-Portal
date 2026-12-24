// lost-and-found.js: Lost and Found. Students report items (with an optional photo) for school staff to review.
// Teachers with the lost_found.review permission approve or reject submissions, and their own items appear at once;
// every teacher can mark an approved item as returned.

// True when the signed-in user may approve submissions (the database enforces this too).
function lfModerator() {
    return currentRole === "teacher" && hasPermission(currentProfile, "lost_found.review");
}

// Signed photo links for the items on screen, by storage path; the loaded items; the open tab, and the tab a
// notification wants opened; the items that were new to this user when their tab was opened.
let lfUrls = {};
let lfItems = null;
let lfTab = "posted";
let pendingLfTab = "";
let lfNew = new Set();

// 60/40: on the left, Posted items as square-photo cards (left to right, scrolling on their own) with
// My submissions and, for reviewers, Pending approval as tabs beside it; on the right, the report form.
async function renderLostFound() {
    const content = document.getElementById("main-content");
    const reviewer = lfModerator();
    const canPost = hasPermission(currentProfile, "lost_found.post");
    lfItems = null;
    lfNew = new Set();
    const tabs = [["posted", "Posted Items"], ["mine", "My Submissions"]].concat(reviewer ? [["pending", "Pending Approval"]] : []);
    lfTab = tabs.some(function (t) { return t[0] === pendingLfTab; }) ? pendingLfTab : "posted";
    pendingLfTab = "";

    content.innerHTML = `
        <h2>Lost and Found</h2>
        <p>${reviewer
            ? "Review submissions, post items directly, and mark items as returned."
            : "Browse items found or lost on campus. Submitted items appear after approved staff review them."}</p>

        <div class="split split-60">
            <section class="panel split-pane" aria-label="Items">
                <div class="tabs" role="group" aria-label="Show">
                    ${tabs.map(function (t) {
                        return `<button type="button" class="tab${t[0] === lfTab ? " active" : ""}" data-lf-tab="${t[0]}" aria-pressed="${t[0] === lfTab}">${t[1]}<span class="tab-count" id="lf-n-${t[0]}"></span>${noticeBadge("lf:" + t[0])}</button>`;
                    }).join("")}
                </div>
                <div id="lf-list" class="split-scroll" aria-busy="true">${classSkeleton("rows", 4)}</div>
            </section>

            <section class="panel split-pane" aria-labelledby="lf-form-h">
                <div class="split-scroll">
                <h3 id="lf-form-h">${reviewer ? "Post an item" : "Report a lost or found item"}</h3>
                ${canPost ? `
                <form id="lf-form" class="grid-form lf-form">
                    <label>Lost or found <select id="lf-kind"><option>Lost</option><option>Found</option></select></label>
                    <label>Item name <input type="text" id="lf-item" maxlength="120" placeholder="e.g. Blue umbrella" required></label>
                    <label>Where <input type="text" id="lf-location" maxlength="120" placeholder="e.g. Canteen"></label>
                    <label>Date <input type="date" id="lf-date"></label>
                    <label>Photo (optional) <input type="file" id="lf-photo" accept="image/jpeg,image/png,image/webp"></label>
                    <label>Description <textarea id="lf-details" rows="3" maxlength="1000" placeholder="Colour, brand, marks. Do not include phone numbers."></textarea></label>
                    <button type="submit">${reviewer ? "Post item" : "Submit for approval"}</button>
                </form>
                <p id="lf-status" class="status"></p>` : `<p class="empty">Your account cannot report items. Ask the administrator.</p>`}
                </div>
            </section>
        </div>
    `;

    const form = document.getElementById("lf-form");
    if (form) {
        form.addEventListener("submit", submitLostFound);
    }
    loadLostFound();
}

// Sends the form, uploading the photo first when there is one.
async function submitLostFound(event) {
    event.preventDefault();

    const reviewer = lfModerator();
    let photoPath = null;
    const photo = document.getElementById("lf-photo").files[0];

    if (photo) {
        try {
            photoPath = await uploadPhoto("lost-found-photos", photo);
        } catch (uploadError) {
            showStatus("lf-status", uploadError.message, true);
            return;
        }
    }

    const { error } = await supabaseClient.from("lost_found").insert({
        kind: field("lf-kind"),
        item: field("lf-item"),
        location: field("lf-location"),
        event_date: field("lf-date") || null,
        description: field("lf-details"),
        status: reviewer ? "approved" : "pending",
        submitted_by: currentUserId,
        submitter_name: currentProfile.full_name,
        photo_path: photoPath
    });

    if (error) {
        showStatus("lf-status", "Could not submit the item. Please try again.", true);
        return;
    }

    document.getElementById("lf-form").reset();
    showStatus(
        "lf-status",
        reviewer ? "Item posted." : "Submitted. Approved staff will review it before it appears.",
        false
    );
    loadLostFound();
}

// Loads the items this user can see (row level security decides), then draws the open tab.
async function loadLostFound() {
    const { data, error } = await supabaseClient
        .from("lost_found")
        .select("*")
        .order("created_at", { ascending: false });

    const list = document.getElementById("lf-list");
    if (!list) {
        return;
    }
    list.setAttribute("aria-busy", "false");
    if (error) {
        list.innerHTML = classState("error", "search", "Could not load items", "Check your connection and try again.",
            `<button type="button" class="ghost" onclick="loadLostFound()">Try again</button>`);
        return;
    }

    lfUrls = await signedPhotoUrls("lost-found-photos", data.map(function (row) { return row.photo_path; }));
    lfItems = data;
    drawLostFound();
}

// The items in each tab.
function lfGroups() {
    return {
        posted: lfItems.filter(function (row) { return row.status === "approved" || row.status === "returned"; }),
        mine: lfItems.filter(function (row) { return row.submitted_by === currentUserId; }),
        pending: lfModerator() ? lfItems.filter(function (row) { return row.status === "pending"; }) : []
    };
}

function drawLostFound() {
    const list = document.getElementById("lf-list");
    if (!list || !lfItems) {
        return;
    }
    const groups = lfGroups();
    Object.keys(groups).forEach(function (key) {
        const n = document.getElementById("lf-n-" + key);
        if (n) {
            n.textContent = groups[key].length ? " " + groups[key].length : "";
        }
    });
    const rows = groups[lfTab];
    // This tab's items are on screen now, so its notices count as read. The other tabs keep theirs.
    unreadNotices("lf:" + lfTab).forEach(function (n) { lfNew.add(n.ref_id); });
    ackNotices("lf:" + lfTab);
    const empty = {
        posted: ["No items posted yet", "Lost and found items will appear here."],
        mine: ["You have not reported any items", "Items you report appear here with their status."],
        pending: ["Nothing to review", "New submissions from students will wait here."]
    }[lfTab];
    const report = lfTab !== "pending" && document.getElementById("lf-form")
        ? `<button type="button" class="ghost" onclick="document.getElementById('lf-item').focus()">${lfModerator() ? "Post an item" : "Report an item"}</button>` : "";
    list.innerHTML = rows.length ? `<ul class="lf-grid">${rows.map(function (row) {
        const url = lfUrls[row.photo_path];
        const status = row.status === "approved" ? "" : `<span class="badge ${row.status}">${row.status === "returned" ? "Returned" : row.status}</span>`;
        return `<li class="lf-card">
            ${url ? `<button type="button" class="lf-photo" data-photo-full aria-label="View the photo of ${safeAttr(row.item)}"><img src="${safeAttr(url)}" alt="${safeAttr(row.item)}" loading="lazy"></button>`
                : `<span class="lf-photo">${classIcon("image")}</span>`}
            <button type="button" class="lf-card-body" data-lf-open="${row.id}" aria-label="${safeAttr(row.kind + ": " + row.item)}. Open details.">
                <span class="lf-card-tags"><span class="badge lf-${row.kind.toLowerCase()}">${safe(row.kind)}</span>${status}${lfNew.has(row.id) ? `<span class="badge-new">New</span>` : ""}</span>
                <strong>${safe(row.item)}</strong>
                <span class="hint">${[row.location, row.event_date ? classNiceDate(row.event_date) : ""].filter(Boolean).map(safe).join(" · ") || "No place or date given"}</span>
            </button>
        </li>`;
    }).join("")}</ul>` : classState("empty", lfTab === "pending" ? "check" : "search", empty[0], empty[1], report);
}

// The full details of one item, with the actions this user has.
function openLostFoundItem(id) {
    const row = (lfItems || []).find(function (r) { return r.id === id; });
    if (!row) {
        return;
    }
    const teacher = currentRole === "teacher";
    const url = lfUrls[row.photo_path];
    const actions = [];
    if (row.status === "pending" && lfModerator()) {
        actions.push(`<button type="button" class="ghost" data-lf-status="approved" data-id="${row.id}">Approve</button>`,
            `<button type="button" class="danger" data-lf-status="rejected" data-id="${row.id}">Reject</button>`);
    }
    if (row.status === "approved" && teacher) {
        actions.push(`<button type="button" class="ghost" data-lf-status="returned" data-id="${row.id}">Mark returned</button>`);
    }
    if (teacher && row.status !== "pending") {
        actions.push(`<button type="button" class="danger" data-lf-del="${row.id}" data-photo="${row.photo_path || ""}">Remove</button>`);
    } else if (row.submitted_by === currentUserId && row.status === "pending") {
        actions.push(`<button type="button" class="danger" data-lf-del="${row.id}" data-photo="${row.photo_path || ""}">Cancel submission</button>`);
    }
    openAppDialog(row.kind + ": " + row.item, `
        <div class="lf-detail">
            ${url ? `<button type="button" class="lf-detail-photo" data-photo-full aria-label="View the photo at full size"><img src="${safeAttr(url)}" alt="${safeAttr(row.item)}"></button>` : ""}
            <div>
                ${row.description ? `<p class="feed-full">${safe(row.description)}</p>` : `<p class="hint">No description.</p>`}
                <dl class="ws-facts">
                    <div><dt>Status</dt><dd>${safe({ approved: "Open", returned: "Returned", pending: "Waiting for review", rejected: "Not approved" }[row.status] || row.status)}</dd></div>
                    <div><dt>Where</dt><dd>${safe(row.location) || "Not given"}</dd></div>
                    <div><dt>Date</dt><dd>${row.event_date ? classNiceDate(row.event_date) : "Not given"}</dd></div>
                    <div><dt>Reported by</dt><dd>${safe(row.submitter_name) || "Unknown"}</dd></div>
                    <div><dt>Reported on</dt><dd>${postedAt(row.created_at)}</dd></div>
                </dl>
            </div>
        </div>
        ${actions.length ? `<div class="app-dialog-actions">${actions.join("")}</div>` : ""}`, "lg");
}

// Change an item's status (data-lf-status) or remove it (data-lf-del).
document.addEventListener("click", async function (event) {
    if (currentPage !== "lost-and-found") {
        return;
    }
    const tab = event.target.closest("[data-lf-tab]");
    if (tab) {
        lfTab = tab.dataset.lfTab;
        document.querySelectorAll("[data-lf-tab]").forEach(function (b) {
            b.classList.toggle("active", b === tab);
            b.setAttribute("aria-pressed", String(b === tab));
        });
        drawLostFound();
        return;
    }
    const open = event.target.closest("[data-lf-open]");
    if (open) {
        openLostFoundItem(open.dataset.lfOpen);
        return;
    }

    const change = event.target.closest("[data-lf-status]");

    if (change) {
        const { error } = await supabaseClient
            .from("lost_found")
            .update({ status: change.dataset.lfStatus })
            .eq("id", change.dataset.id);

        if (error) {
            toast(error.code === "42501"
                ? "Only approved staff can approve or reject items."
                : "Could not update the item. Please try again.");
            return;
        }

        const dialog = change.closest("dialog");
        if (dialog) {
            dialog.close();
        }
        loadLostFound();
        return;
    }

    const remove = event.target.closest("[data-lf-del]");

    if (remove) {
        if (!await askConfirm("Remove this item?")) {
            return;
        }

        const { error } = await supabaseClient.from("lost_found").delete().eq("id", remove.dataset.lfDel);

        if (error) {
            toast("Could not remove the item. Please try again.");
            return;
        }

        if (remove.dataset.photo) {
            supabaseClient.storage.from("lost-found-photos").remove([remove.dataset.photo]);
        }

        const dialog = remove.closest("dialog");
        if (dialog) {
            dialog.close();
        }
        loadLostFound();
    }
});
