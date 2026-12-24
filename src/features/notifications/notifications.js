// notifications.js: the persistent in-app notifications (bell in the top bar and its panel).
// Rows in public.notifications are written only by the database (announcements, assignments, events, Lost and Found,
// reports, schedules, tutoring, shared study sets, system notices); a user can read their own rows and mark them read.
// Badges anywhere in the portal come from the same unread rows: noticeBadge(keys) draws one, and ackNotices(key)
// clears it when that content is opened. noticeKeys (logic.js) says which badges a row counts toward.
// The unread count stays in step through Supabase Realtime, with a poll every minute as a fallback.
// Short-lived feedback ("Saved", "That didn't work") is the separate centred popup, toast() in notices.js.

const NOTIF_TYPES = {
    announcement: { label: "Announcement", icon: "i-news" },
    assignment: { label: "Assignment", icon: "i-check" },
    lost_found: { label: "Lost and Found", icon: "i-search" },
    report: { label: "Report", icon: "i-flag" },
    schedule: { label: "Schedule", icon: "i-cal-clock" },
    event: { label: "Event", icon: "i-calendar" },
    submission: { label: "Submission", icon: "i-check" },
    score: { label: "Score", icon: "i-check" },
    officer: { label: "Class officer", icon: "i-users" },
    "co-teacher": { label: "Class", icon: "i-users" },
    tutoring: { label: "Tutoring", icon: "i-cap" },
    study: { label: "Flashcards & Quiz", icon: "i-cards" },
    system: { label: "System update", icon: "i-info" },
    general: { label: "Update", icon: "i-bell" }
};
const NOTIF_PAGE_SIZE = 30;
const NOTIF_POLL_MS = 60000;
// Opening one of these pages shows everything its notices are about. Elsewhere each section or item clears its own.
const PAGES_READ_WHOLE = ["announcements", "reports", "my-schedule"];

// rows: the unread ones (null until first loaded). seen: keys opened before then, cleared as soon as they load.
const notifState = { userId: "", unread: 0, rows: null, seen: [], items: null, error: false, filter: "all", channel: null, timer: 0, request: 0, refresh: 0 };

// Called by enterPortal (session.js) once the user is known.
function startNotifications() {
    stopNotifications();
    notifState.userId = currentUserId;
    refreshNotifications();

    notifState.channel = supabaseClient
        .channel("notifications-" + currentUserId)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + currentUserId },
            function () { refreshNotifications(); })
        .subscribe();
    notifState.timer = setInterval(refreshNotifications, NOTIF_POLL_MS);
}

// Called by showLogin (session.js) on sign-out.
function stopNotifications() {
    if (notifState.channel) {
        supabaseClient.removeChannel(notifState.channel);
    }
    clearInterval(notifState.timer);
    Object.assign(notifState, { userId: "", unread: 0, rows: null, seen: [], items: null, error: false, channel: null, timer: 0 });
    closeNotifPanel(false);
    paintNotifBadge();
    paintBadges();
}

// Coming back to the tab catches up at once instead of waiting for the next poll.
document.addEventListener("visibilitychange", function () {
    if (!document.hidden && notifState.userId) {
        refreshNotifications();
    }
});

// Reloads the unread rows and their count, and the list too when it has been opened before.
// shortcut: badges count the newest 1000 unread rows, count them in the database if anyone ever has more.
async function refreshNotifications() {
    const userId = notifState.userId;
    if (!userId) {
        return;
    }
    const refresh = ++notifState.refresh;
    const { data, count, error } = await supabaseClient
        .from("notifications")
        .select("id, type, class_id, link_page, ref_id, dedupe_key", { count: "exact" })
        .eq("user_id", userId)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(1000);
    // A slow older answer must not bring back a badge that was just cleared.
    if (refresh !== notifState.refresh || userId !== notifState.userId) {
        return;
    }
    if (!error) {
        const grew = (count || 0) > notifState.unread;
        notifState.unread = count || 0;
        notifState.rows = data;
        paintNotifBadge(grew);
        paintBadges();
        notifState.seen.splice(0).forEach(ackNotices);
    }
    if (notifState.items !== null || isNotifPanelOpen()) {
        loadNotifList();
    }
}

// Unread notices for a badge. keys: one key, or several separated by spaces (a calendar day with two events).
function unreadNotices(keys) {
    const wanted = keys.split(" ");
    return (notifState.rows || []).filter(function (row) {
        return noticeKeys(row).some(function (key) { return wanted.includes(key); });
    });
}

// A red count for those keys, hidden at 0. It keeps itself up to date for as long as it is on the page.
function noticeBadge(keys) {
    const n = unreadNotices(keys).length;
    return `<span class="nav-badge" data-badge="${safeAttr(keys)}"${n ? "" : " hidden"}>${badgeText(n)}</span>`;
}

function badgeText(n) {
    return (n > 99 ? "99+" : String(n)) + '<span class="sr-only"> new</span>';
}

function paintBadges() {
    document.querySelectorAll(".side-nav [data-page], .tabbar [data-page]").forEach(function (button) {
        if (!button.querySelector("[data-badge]")) {
            button.insertAdjacentHTML("beforeend", noticeBadge("page:" + button.dataset.page));
        }
    });
    document.querySelectorAll("[data-badge]").forEach(function (badge) {
        const n = unreadNotices(badge.dataset.badge).length;
        badge.hidden = !n;
        badge.innerHTML = badgeText(n);
    });
}

// The content behind a key is open: its unread notices are read now, and only those.
async function ackNotices(key) {
    if (!notifState.rows) {
        notifState.seen.push(key);
        return;
    }
    const rows = unreadNotices(key);
    if (!rows.length) {
        return;
    }
    const { error } = await supabaseClient.from("notifications").update({ is_read: true })
        .eq("user_id", notifState.userId).in("id", rows.map(function (row) { return row.id; }));
    if (!error) {
        refreshNotifications();
    }
}

// The red count on the bell: hidden at 0, "99+" above 99. The button's name carries the count for screen readers.
function paintNotifBadge(grew) {
    const badge = document.getElementById("notif-badge");
    const button = document.getElementById("notif-button");
    if (!badge || !button) {
        return;
    }
    const n = notifState.unread;
    badge.hidden = n === 0;
    badge.textContent = n > 99 ? "99+" : String(n);
    button.setAttribute("aria-label", n ? "Notifications, " + n + " unread" : "Notifications");
    if (grew && n) {
        badge.classList.remove("bump");
        void badge.offsetWidth;  // restart the animation
        badge.classList.add("bump");
        document.getElementById("notif-live").textContent = "You have " + n + " unread notification" + (n === 1 ? "" : "s") + ".";
    }
    const readAll = document.getElementById("notif-read-all");
    if (readAll) {
        readAll.disabled = n === 0;
    }
}

async function loadNotifList() {
    const userId = notifState.userId;
    const request = ++notifState.request;
    let query = supabaseClient
        .from("notifications")
        .select("id, title, message, type, class_id, link_page, ref_id, dedupe_key, is_read, created_at")
        .eq("user_id", userId)
        .order("is_read")
        .order("created_at", { ascending: false })
        .limit(NOTIF_PAGE_SIZE);
    if (notifState.filter === "unread") {
        query = query.eq("is_read", false);
    }
    const { data, error } = await query;
    // A newer request (another filter, another user) replaces this one.
    if (request !== notifState.request || userId !== notifState.userId) {
        return;
    }
    notifState.error = Boolean(error);
    notifState.items = error ? notifState.items : data;
    drawNotifList();
}

// "Just now", "5 min ago", "3 h ago", "Yesterday", or a date.
function notifWhen(iso) {
    const then = new Date(iso);
    const mins = Math.round((Date.now() - then.getTime()) / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return mins + " min ago";
    if (mins < 24 * 60) return Math.round(mins / 60) + " h ago";
    if (mins < 48 * 60) return "Yesterday";
    return then.toLocaleDateString("en-US", { month: "short", day: "numeric", year: then.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

function drawNotifList() {
    const list = document.getElementById("notif-list");
    if (!list) {
        return;
    }
    list.setAttribute("aria-busy", "false");

    if (notifState.error && !notifState.items) {
        list.innerHTML = `<li class="notif-state"><strong>Couldn't load notifications</strong><span>Check your connection, then try again.</span><button type="button" class="notif-link" data-notif-retry>Try again</button></li>`;
        return;
    }
    const items = notifState.items || [];
    if (!items.length) {
        list.innerHTML = notifState.filter === "unread"
            ? `<li class="notif-state"><svg class="ico" aria-hidden="true"><use href="#i-ok"/></svg><strong>No unread notifications</strong></li>`
            : `<li class="notif-state"><svg class="ico" aria-hidden="true"><use href="#i-bell"/></svg><strong>No notifications yet</strong><span>New announcements, assignments and Lost and Found posts will show here.</span></li>`;
        return;
    }

    list.innerHTML = items.map(function (n) {
        const type = NOTIF_TYPES[n.type] || NOTIF_TYPES.general;
        const exact = new Date(n.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
        return `
            <li class="notif-item${n.is_read ? "" : " is-unread"}" data-type="${safeAttr(n.type || "general")}">
                <button type="button" class="notif-open" data-notif-open="${safeAttr(n.id)}">
                    <span class="notif-icon" aria-hidden="true"><svg class="ico"><use href="#${type.icon}"/></svg></span>
                    <span class="notif-text">
                        <span class="notif-meta"><span>${safe(type.label)}</span><time datetime="${safeAttr(n.created_at)}" title="${safeAttr(exact)}">${safe(notifWhen(n.created_at))}</time></span>
                        <strong>${safe(n.title)}</strong>
                        <span class="notif-msg">${safe(n.message)}</span>
                        ${n.is_read ? "" : `<span class="sr-only">Unread.</span>`}
                    </span>
                </button>
                ${n.is_read ? "" : `<button type="button" class="notif-mark" data-notif-read="${safeAttr(n.id)}" aria-label="Mark as read: ${safeAttr(n.title)}" title="Mark as read"><span class="notif-dot" aria-hidden="true"></span></button>`}
            </li>`;
    }).join("") + (notifState.error ? `<li class="notif-state is-inline"><span>Couldn't refresh. Showing the last list.</span></li>` : "");
}

function isNotifPanelOpen() {
    const panel = document.getElementById("notif-panel");
    return Boolean(panel && !panel.hidden);
}

function openNotifPanel() {
    const panel = document.getElementById("notif-panel");
    panel.hidden = false;
    document.getElementById("notif-button").setAttribute("aria-expanded", "true");
    if (notifState.items === null) {
        document.getElementById("notif-list").innerHTML = Array.from({ length: 3 }, function () {
            return `<li class="notif-skel" aria-hidden="true"><span></span><span></span></li>`;
        }).join("");
    } else {
        drawNotifList();
    }
    loadNotifList();
    paintNotifBadge();
    panel.querySelector("#notif-read-all").focus({ preventScroll: true });
}

function closeNotifPanel(returnFocus) {
    const panel = document.getElementById("notif-panel");
    if (!panel || panel.hidden) {
        return;
    }
    panel.hidden = true;
    document.getElementById("notif-button").setAttribute("aria-expanded", "false");
    if (returnFocus) {
        document.getElementById("notif-button").focus();
    }
}

// Marks notifications read in the database first, then on screen (so the count never drifts from the rows).
async function markNotifsRead(ids) {
    let query = supabaseClient.from("notifications").update({ is_read: true }).eq("user_id", notifState.userId).eq("is_read", false);
    if (ids) {
        query = query.in("id", ids);
    }
    const { error } = await query;
    if (error) {
        toast("Could not mark notifications as read. Please try again.");
        return false;
    }
    (notifState.items || []).forEach(function (n) {
        if (!ids || ids.indexOf(n.id) !== -1) {
            n.is_read = true;
        }
    });
    if (notifState.filter === "unread") {
        notifState.items = (notifState.items || []).filter(function (n) { return !n.is_read; });
    }
    drawNotifList();
    refreshNotifications();
    return true;
}

// Goes to what a notification is about: the class section, event, tab or study set, not just its page.
function openNotifTarget(n) {
    const tab = noticeKeys(n).find(function (key) { return /^(lf|tutor):/.test(key); });
    if (n.link_page === "classes" && n.class_id) {
        const section = NOTICE_CLASS_SECTIONS[n.type] || "overview";
        pendingClassOpen = { id: n.class_id, section: section, task: section === "assignments" ? n.ref_id : "" };
    } else if (n.type === "event") {
        pendingEventOpen = n.ref_id;
    } else if (n.type === "study") {
        pendingStudyOpen = n.ref_id;
    } else if (n.type === "announcement") {
        pendingFeedOpen = n.ref_id;
    } else if (tab && n.type === "lost_found") {
        pendingLfTab = tab.slice(3);
    } else if (tab) {
        pendingTutorTab = tab.slice(6);
    }
    if (n.link_page && PAGE_RENDERERS[n.link_page]) {
        showPage(n.link_page);
    }
}

document.addEventListener("click", async function (event) {
    if (!notifState.userId) {
        return;
    }
    const target = event.target;

    if (target.closest("#notif-button")) {
        if (isNotifPanelOpen()) {
            closeNotifPanel(false);
        } else {
            openNotifPanel();
        }
        return;
    }

    if (!target.closest("#notif-panel")) {
        closeNotifPanel(false);
        return;
    }

    const filter = target.closest("[data-notif-filter]");
    if (filter) {
        notifState.filter = filter.dataset.notifFilter;
        document.querySelectorAll("[data-notif-filter]").forEach(function (b) {
            b.setAttribute("aria-pressed", String(b === filter));
        });
        loadNotifList();
        return;
    }

    if (target.closest("#notif-read-all")) {
        if (notifState.unread && await markNotifsRead(null)) {
            document.getElementById("notif-live").textContent = "All notifications marked as read.";
        }
        return;
    }

    if (target.closest("[data-notif-retry]")) {
        loadNotifList();
        return;
    }

    const mark = target.closest("[data-notif-read]");
    if (mark) {
        const item = mark.closest(".notif-item");
        const next = item && (item.nextElementSibling || item.previousElementSibling);
        await markNotifsRead([mark.dataset.notifRead]);
        const focusTo = next && next.querySelector(".notif-open");
        (focusTo || document.getElementById("notif-read-all")).focus();
        return;
    }

    const open = target.closest("[data-notif-open]");
    if (open) {
        const n = (notifState.items || []).find(function (x) { return x.id === open.dataset.notifOpen; });
        if (!n) {
            return;
        }
        if (!n.is_read) {
            markNotifsRead([n.id]);
        }
        closeNotifPanel(false);
        openNotifTarget(n);
    }
});

// Escape closes the panel; Up/Down move between notifications.
document.addEventListener("keydown", function (event) {
    if (!isNotifPanelOpen()) {
        return;
    }
    if (event.key === "Escape") {
        closeNotifPanel(true);
        return;
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && event.target.closest("#notif-panel")) {
        const rows = Array.from(document.querySelectorAll("#notif-list .notif-open"));
        if (!rows.length) {
            return;
        }
        event.preventDefault();
        const at = rows.indexOf(event.target);
        const next = rows[at === -1 ? 0 : Math.min(Math.max(at + (event.key === "ArrowDown" ? 1 : -1), 0), rows.length - 1)];
        next.focus();
    }
});
