// notices.js: the pop-up messages in the centre of the screen (toast), shown one at a time.

// ======================================================================
// Shared UI helpers
// ======================================================================
// Notifications: one popup at a time in the centre of the screen. Each type has a title, an icon and how long
// it stays (ms) before closing itself; hovering or focusing the popup holds it open.
const NOTICE_TYPES = {
    success: { title: "Done", icon: "i-ok", ms: 3000 },
    info: { title: "Heads up", icon: "i-info", ms: 5000 },
    warning: { title: "Please review", icon: "i-warn", ms: 7000 },
    error: { title: "That didn't work", icon: "i-error", ms: 8000 }
};
const noticeQueue = [];
let noticeCurrent = null;
let noticeTimer = 0;

// Shows a notification. type is "success", "error", "warning" or "info"; the older forms still work:
// false means success, and leaving it out (or true) means error. options.sticky keeps it until dismissed.
function toast(message, type, options) {
    if (type === false) {
        type = "success";
    }
    if (!NOTICE_TYPES[type]) {
        type = "error";
    }
    const item = Object.assign({ message: String(message), type: type }, options);
    const same = function (n) { return n && n.message === item.message && n.type === item.type; };

    if (same(noticeCurrent)) {
        noticeCurrent.shownAt = Date.now();  // repeated message: keep the one on screen up longer
        armNoticeTimer();
        return;
    }
    if (noticeQueue.some(same)) {
        return;
    }
    noticeQueue.push(item);

    if (noticeCurrent) {
        armNoticeTimer();  // something is waiting, so the current one closes sooner
    } else {
        showNextNotice();
    }
}

// Live region that screen readers watch; created once.
function noticeRegion() {
    let region = document.getElementById("toast-region");
    if (!region) {
        region = document.createElement("div");
        region.id = "toast-region";
        region.setAttribute("aria-live", "polite");
        document.body.appendChild(region);
    }
    return region;
}

function showNextNotice() {
    // Never cover a confirmation dialog: wait until it closes.
    const dialog = document.querySelector("dialog[open]");
    if (dialog) {
        dialog.addEventListener("close", showNextNotice, { once: true });
        return;
    }

    const item = noticeQueue.shift();
    if (!item || noticeCurrent) {
        if (item) {
            noticeQueue.unshift(item);
        }
        return;
    }

    const spec = NOTICE_TYPES[item.type];
    const card = document.createElement("div");
    card.className = "notice " + item.type;
    card.setAttribute("role", item.type === "error" || item.type === "warning" ? "alert" : "status");
    card.innerHTML = `
        <span class="notice-icon"><svg class="ico" aria-hidden="true"><use href="#${spec.icon}"/></svg></span>
        <div class="notice-body"><p class="notice-title"></p><p class="notice-text"></p></div>
        <button type="button" class="notice-close" aria-label="Dismiss notification"><svg class="ico" aria-hidden="true"><use href="#i-x"/></svg></button>`;
    card.querySelector(".notice-title").textContent = item.title || spec.title;
    card.querySelector(".notice-text").textContent = item.message;
    card.querySelector(".notice-close").addEventListener("click", dismissNotice);

    // Hold it open while the pointer or keyboard focus is on it.
    const hold = function () { item.held = true; clearTimeout(noticeTimer); };
    const release = function () { item.held = false; item.shownAt = Date.now(); armNoticeTimer(); };
    card.addEventListener("mouseenter", hold);
    card.addEventListener("mouseleave", release);
    card.addEventListener("focusin", hold);
    card.addEventListener("focusout", release);

    item.card = card;
    item.shownAt = Date.now();
    noticeCurrent = item;
    noticeRegion().replaceChildren(card);
    armNoticeTimer();
}

// Closes the current notification after its time, or sooner (1.5s on screen, 2.5s for errors) when others are waiting.
function armNoticeTimer() {
    clearTimeout(noticeTimer);
    const item = noticeCurrent;
    if (!item || item.held) {
        return;
    }
    let ms = item.sticky ? Infinity : NOTICE_TYPES[item.type].ms;
    if (noticeQueue.length) {
        ms = Math.min(ms, item.type === "error" ? 2500 : 1500);
    }
    if (ms !== Infinity) {
        noticeTimer = setTimeout(dismissNotice, Math.max(ms - (Date.now() - item.shownAt), 0));
    }
}

function dismissNotice() {
    const item = noticeCurrent;
    if (!item || item.leaving) {
        return;
    }
    item.leaving = true;
    clearTimeout(noticeTimer);

    const finish = function () {
        item.card.remove();
        noticeCurrent = null;
        showNextNotice();
    };
    item.card.classList.add("leaving");
    // The exit animation is skipped with reduced motion, so don't rely on animationend alone.
    item.card.addEventListener("animationend", finish, { once: true });
    setTimeout(function () { if (item.card.isConnected) { finish(); } }, 250);
}

// Escape closes the notification (a confirmation dialog handles its own Escape).
document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && noticeCurrent && !document.querySelector("dialog[open]")) {
        dismissNotice();
    }
});
