// announcements.js: the Announcements page: the school banner, then one feed (announcements, schedule changes and
// assignments) beside the posting options. Accounts that cannot post get the announcement feed there instead.

// What can be posted, and what the feed can be filtered by.
const POST_TYPES = [
    { key: "school", label: "School announcement", note: "Everyone in the school sees it.", icon: "news" },
    { key: "class", label: "Class announcement", note: "Only the sections you choose see it.", icon: "users" },
    { key: "assignment", label: "Assignment", note: "Posted to Class Management with a due date.", icon: "check" },
    { key: "change", label: "Schedule change", note: "Suspend classes or announce new times.", icon: "swap" }
];
const FEED_FILTERS = [["all", "All"], ["announcement", "Announcements"], ["assignment", "Assignments"], ["change", "Schedule changes"]];
const FEED_BADGES = { announcement: "Announcement", assignment: "Assignment", change: "Schedule change" };

let feedItems = [];
let feedClassIds = [];
let feedFilter = "all";
let pendingFeedOpen = "";  // the announcement a notification wants opened, by id

// The post types this account may use. The database enforces the same rules.
function allowedPostTypes() {
    const can = function (key) { return hasPermission(currentProfile, key); };
    const teacher = currentRole === "teacher";
    return POST_TYPES.filter(function (t) {
        if (t.key === "school") {
            return teacher && can("announcements.school");
        }
        if (t.key === "class") {
            return can("announcements.post") && can("classes.access");
        }
        if (t.key === "assignment") {
            return can("classes.access") && (teacher || can("announcements.post"));
        }
        return can("schedule_changes.post");
    });
}

function canPost(key) {
    return allowedPostTypes().some(function (t) { return t.key === key; });
}

// Student audience for school-wide announcements and events. The database shows each post only to the
// students of the chosen level (sees_audience); staff always see everything.
const AUDIENCES = [
    ["all", "All students"],
    ["JHS", "Junior High School students"],
    ["SHS", "Senior High School students"]
];
function audienceFieldHtml(selected) {
    return `<label>Student audience
        <select name="audience">${AUDIENCES.map(function (a) {
            return `<option value="${a[0]}"${a[0] === (selected || "all") ? " selected" : ""}>${a[1]}</option>`;
        }).join("")}</select>
    </label>`;
}
function audienceValue(form) {
    const input = form.elements.namedItem("audience");
    return input && AUDIENCES.some(function (a) { return a[0] === input.value; }) ? input.value : "all";
}
function audienceLabel(value) {
    return (AUDIENCES.find(function (a) { return a[0] === value; }) || AUDIENCES[0])[1];
}

// Classes this user may post to: the sections a teacher teaches, or a student's own class.
async function getPostableClasses() {
    const { data } = currentRole === "teacher"
        ? await supabaseClient.rpc("teaching_classes")
        : await supabaseClient.from("classes").select("id, name").order("name");
    return data || [];
}

// ======================================================================
// Page and feed
// ======================================================================
function renderAnnouncements() {
    const content = document.getElementById("main-content");
    const types = allowedPostTypes();
    feedFilter = "all";

    content.innerHTML = `
        ${bannerHtml()}
        <h2>Announcements</h2>
        <p>School and class updates, schedule changes and new assignments in one place.</p>
        <div class="split split-60">
            <section class="panel split-pane${types.length ? "" : " feed-brief"}" aria-label="Posts">
                <div class="chip-filters" role="group" aria-label="Filter posts">
                    ${FEED_FILTERS.map(function (f) {
                        const on = f[0] === feedFilter;
                        return `<button type="button" class="chip${on ? " active" : ""}" data-feed-filter="${f[0]}" aria-pressed="${on}">${f[1]}</button>`;
                    }).join("")}
                </div>
                <div id="ann-list" class="feed split-scroll" tabindex="0" role="region" aria-label="Announcement feed" aria-busy="true">${classSkeleton("rows", 5)}</div>
            </section>
            ${types.length ? `
            <section class="panel split-pane" aria-labelledby="post-heading">
                <h3 id="post-heading">Make a post</h3>
                <p class="hint">Choose what to post. You see only what your account is allowed to post.</p>
                <button type="button" class="post-main" data-post-new="">${classIcon("plus")}Make a Post / Announcement</button>
                <ul class="post-options">
                    ${types.map(function (t) {
                        return `<li><button type="button" class="ghost post-option" data-post-new="${t.key}">${classIcon(t.icon)}<span><strong>${t.label}</strong><small>${t.note}</small></span></button></li>`;
                    }).join("")}
                </ul>
            </section>` : `
            <section class="panel split-pane feed-wall" aria-labelledby="wall-heading">
                <h3 id="wall-heading">Announcement feed</h3>
                <div id="ann-wall" class="feed split-scroll" tabindex="0" role="region" aria-labelledby="wall-heading">${classSkeleton("rows", 5)}</div>
            </section>`}
        </div>
    `;
    startBanner();
    loadFeed();
}

// Everything this user may see, newest first with pinned posts on top. Throws when announcements cannot be read.
async function fetchFeed() {
    const today = schoolNow().date;
    const none = Promise.resolve({ data: [] });
    const results = await Promise.all([
        supabaseClient.from("announcements").select("*, classes(name), subjects(name)").order("created_at", { ascending: false }).limit(200),
        hasPermission(currentProfile, "classes.access")
            ? supabaseClient.from("assignments").select("*, classes(name), subjects(name)").order("created_at", { ascending: false }).limit(100)
            : none,
        supabaseClient.from("schedule_changes").select("*, schedules(subject, section), rooms(name, building), events(title)").gte("change_date", today).limit(100),
        getPostableClasses()
    ]);
    // Teachers may change a class post only in the classes they teach.
    feedClassIds = results[3].map(function (c) { return c.id; });
    const failed = results.find(function (r) { return r.error; });
    if (failed) {
        throw failed.error;
    }

    // Copies of one post sent to several sections share post_group: show them as one item.
    const grouped = function (rows, kind) {
        const groups = {};
        rows.forEach(function (row) {
            const item = groups[row.post_group] = groups[row.post_group] || {
                kind: kind, key: kind + ":" + row.post_group, row: row, title: row.title, sections: [], ids: [],
                body: kind === "assignment"
                    ? (row.due_date ? "Due " + classNiceDate(row.due_date) + (row.due_time ? " at " + time12(row.due_time) : "") + ". " : "No due date. ") + (row.details || row.instructions || "")
                    : row.body
            };
            item.ids.push(row.id);
            if (row.class_id) {
                item.sections.push(row.classes ? row.classes.name : "Class");
            }
        });
        return Object.values(groups);
    };
    const changes = results[2].data.map(function (row) {
        return {
            kind: "change", key: "change:" + row.id, row: row, sections: [], ids: [row.id],
            title: row.title || row.kind + ": " + changeTarget(row),
            body: changeWhen(row) + ". " + (row.title ? changeTarget(row) : changeDetail(row)) + "." + (row.reason ? " Reason: " + row.reason : "")
        };
    });

    return grouped(results[0].data, "announcement").concat(grouped(results[1].data, "assignment"), changes).sort(function (a, b) {
        return Boolean(b.row.pinned) - Boolean(a.row.pinned) || b.row.created_at.localeCompare(a.row.created_at);
    });
}

// "Dec 20, 2026, 9:15 AM"
function postedAt(value) {
    return new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// Loads the feed with each poster's name. null when it could not be loaded. Also used by the dashboard.
async function loadFeedItems() {
    try {
        const items = await fetchFeed();
        const labels = await personLabels(items.map(function (i) { return i.row.created_by; }));
        items.forEach(function (i) { i.by = labels[i.row.created_by] || i.row.author_name || ""; });
        feedItems = items;
        return items;
    } catch (error) {
        return null;
    }
}

// Loads and draws the feed, and opens the announcement a notification pointed at.
async function loadFeed() {
    const items = await loadFeedItems();
    const box = document.getElementById("ann-list");
    if (!box) {
        return;
    }
    const wall = document.getElementById("ann-wall");
    box.setAttribute("aria-busy", "false");
    if (!items) {
        box.innerHTML = classState("error", "news", "Could not load announcements", "Check your connection and try again.",
            `<button type="button" class="ghost" data-feed-retry>Try again</button>`);
        if (wall) {
            wall.innerHTML = `<p class="empty">Could not load announcements.</p>`;
        }
        return;
    }
    drawFeed();
    if (wall) {
        const posts = items.filter(function (i) { return i.kind === "announcement"; });
        wall.innerHTML = posts.map(function (i) { return feedCard(i, false); }).join("") || `<p class="empty">No announcements yet.</p>`;
        loadPostFiles(wall);
    }
    const target = pendingFeedOpen && items.find(function (i) { return i.ids.includes(pendingFeedOpen); });
    pendingFeedOpen = "";
    if (target) {
        openFeedItem(target.key);
    }
}

function drawFeed() {
    const box = document.getElementById("ann-list");
    const shown = feedItems.filter(function (i) { return feedFilter === "all" || i.kind === feedFilter; });
    if (!shown.length) {
        box.innerHTML = feedFilter === "all"
            ? classState("empty", "news", "No announcements yet", "School and class posts will appear here.",
                allowedPostTypes().length ? `<button type="button" class="ghost" data-post-new="">Make a post</button>` : "")
            : `<p class="empty">Nothing of this kind yet.</p>`;
        return;
    }
    box.innerHTML = shown.map(function (i) { return feedCard(i, true); }).join("");
    loadPostFiles(box);
}

// The marks shared by every list of posts.
function pinTag(row) {
    return row.pinned ? `<span class="feed-pin">${classIcon("pin")}Pinned</span>` : "";
}
function newTag(row) {
    return isNewPost(row.created_at) ? `<span class="badge-new">New</span>` : "";
}

// One post: its marks, title, date and poster, caption, then images and files. withActions adds edit, pin and remove.
function feedCard(item, withActions) {
    const row = item.row;
    const teacher = currentRole === "teacher";
    const mine = row.created_by === currentUserId;
    const isPost = item.kind === "announcement";
    const isChange = item.kind === "change";
    const manages = teacher && (!row.class_id || feedClassIds.indexOf(row.class_id) !== -1);
    const canEdit = withActions && isPost && (mine || manages) && canPost(row.class_id ? "class" : "school");
    const canRemove = withActions && (isChange ? (mine || teacher) && canPost("change") : mine || manages);
    return `
        <article class="feed-item${row.pinned ? " is-pinned" : ""}" data-kind="${item.kind}">
            <div class="feed-top">
                ${pinTag(row)}
                ${newTag(row)}
                <span class="badge feed-kind">${FEED_BADGES[item.kind]}</span>
                ${isPost && !row.class_id ? `<span class="badge">${row.audience && row.audience !== "all" ? safe(audienceLabel(row.audience)) : "School-wide"}</span>` : ""}
                ${item.sections.map(function (name) { return `<span class="badge">${safe(name)}</span>`; }).join("")}
                ${row.subjects ? `<span class="badge">${safe(row.subjects.name)}</span>` : ""}
            </div>
            <h4><button type="button" class="feed-open" data-feed-open="${safeAttr(item.key)}">${safe(item.title)}</button></h4>
            <p class="feed-meta"><time datetime="${safeAttr(row.created_at)}">${postedAt(row.created_at)}</time>${item.by ? " · " + safe(item.by) : ""}</p>
            ${captionHtml(item.body)}
            ${postFilesHtml(row.attachments)}
            ${canEdit || canRemove ? `
            <div class="feed-actions">
                ${canEdit ? `<button type="button" class="ghost" data-ann-edit="${safeAttr(item.key)}">Edit</button>` : ""}
                ${canEdit && teacher ? `<button type="button" class="ghost" data-ann-pin="${safeAttr(row.post_group)}" data-pinned="${row.pinned}">${classIcon("pin")}${row.pinned ? "Unpin" : "Pin"}</button>` : ""}
                ${canRemove ? `<button type="button" class="danger" ${isChange ? `data-chg-del="${safeAttr(row.id)}"` : `data-ann-del="${safeAttr(row.post_group)}"`}>${item.kind === "assignment" ? "Delete" : "Remove"}</button>` : ""}
            </div>` : ""}
        </article>`;
}

// Opens an item: assignments go to their class, anything else shows its full text and files.
function openFeedItem(key) {
    const item = feedItems.find(function (i) { return i.key === key; });
    if (!item) {
        return;
    }
    if (item.kind === "assignment") {
        pendingClassOpen = { id: item.row.class_id, section: "assignments", task: item.row.id };
        showPage("classes");
        return;
    }
    const dialog = openAppDialog(item.title, `
        <p class="feed-meta">${postedAt(item.row.created_at)}${item.by ? " · " + safe(item.by) : ""}${item.sections.length ? " · " + safe(item.sections.join(", ")) : item.kind === "announcement" ? " · " + safe(audienceLabel(item.row.audience)) : ""}</p>
        <p class="feed-full">${safe(item.body)}</p>
        ${postFilesHtml(item.row.attachments)}
        ${item.row.events ? `<p class="hint">Linked event: ${safe(item.row.events.title)}</p>` : ""}`, "lg");
    loadPostFiles(dialog);
}

// ======================================================================
// Clicks
// ======================================================================
document.addEventListener("click", async function (event) {
    const target = event.target;

    const open = target.closest("[data-feed-open]");
    if (open) {
        openFeedItem(open.dataset.feedOpen);
        return;
    }
    if (currentPage !== "announcements") {
        return;
    }
    const add = target.closest("[data-post-new]");
    if (add) {
        openPostDialog({ type: add.dataset.postNew });
        return;
    }

    const filter = target.closest("[data-feed-filter]");
    if (filter) {
        feedFilter = filter.dataset.feedFilter;
        document.querySelectorAll("[data-feed-filter]").forEach(function (chip) {
            chip.classList.toggle("active", chip === filter);
            chip.setAttribute("aria-pressed", String(chip === filter));
        });
        document.getElementById("ann-list").scrollTop = 0;
        drawFeed();
        return;
    }

    if (target.closest("[data-feed-retry]")) {
        loadFeed();
        return;
    }

    const edit = target.closest("[data-ann-edit]");
    if (edit) {
        const item = feedItems.find(function (i) { return i.key === edit.dataset.annEdit; });
        if (item) {
            openPostDialog({ announcement: item.row });
        }
        return;
    }

    const pin = target.closest("[data-ann-pin]");
    if (pin) {
        const { data, error } = await supabaseClient
            .from("announcements")
            .update({ pinned: pin.dataset.pinned !== "true" })
            .eq("post_group", pin.dataset.annPin)
            .select("id");
        if (error || !data.length) {
            toast("Could not update the announcement. Please try again.");
            return;
        }
        loadFeed();
        return;
    }

    const remove = target.closest("[data-ann-del]");
    if (remove) {
        const task = remove.closest(".feed-item").dataset.kind === "assignment";
        if (!await askConfirm(task
            ? "Delete this assignment from all its sections? Its student scores and progress are deleted too. This cannot be undone."
            : "Remove this announcement?")) {
            return;
        }
        // Every copy of the post; RLS limits it to copies this user may remove.
        const { data, error } = await supabaseClient.from(task ? "assignments" : "announcements").delete().eq("post_group", remove.dataset.annDel).select("id");
        if (error || !data.length) {
            toast("Could not remove it. You can only remove posts you are allowed to manage.");
            return;
        }
        loadFeed();
        return;
    }

    const change = target.closest("[data-chg-del]");
    if (change) {
        if (!await askConfirm("Remove this change? Classes go back to their normal schedule.")) {
            return;
        }
        const { data, error } = await supabaseClient.from("schedule_changes").delete().eq("id", change.dataset.chgDel).select("id");
        if (error || !data.length) {
            toast("Could not remove the change. Please try again.");
            return;
        }
        loadFeed();
    }
});
