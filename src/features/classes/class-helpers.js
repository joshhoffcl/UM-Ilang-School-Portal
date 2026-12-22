// class-helpers.js: class codes, icons, colours, dates, roles and other small pieces of the Classes page.

// ======================================================================
// 2. Small helpers
// ======================================================================
// Makes a random 6-character class code. Leaves out look-alike characters (0/O, 1/I) so codes are easy to read aloud.
function makeCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(bytes).map(function (b) {
        return chars[b % chars.length];
    }).join("");
}


// Returns an SVG icon from the sprite in index.html, e.g. classIcon("trash").
function classIcon(name) {
    return `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

// Picks a stable colour theme for a class or subject from its id, so it always gets the same colour.
function classTone(id) {
    let hash = 0;
    for (const ch of String(id)) {
        hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    }
    return "ctone-" + (hash % CLASS_TONES);
}

// Two-letter initials for avatars: first letters of the first two words, or the first two letters of one word.
function classInitials(name) {
    const words = String(name || "?").trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
    return letters.toUpperCase();
}

// "1 task", "3 tasks", "2 classes": a number with its word, plural when needed.
function classPlural(count, word) {
    return count + " " + word + (count === 1 ? "" : /s$/.test(word) ? "es" : "s");
}

// Today's date as YYYY-MM-DD in the user's own time zone.
function classTodayString() {
    return new Date().toLocaleDateString("en-CA");
}

// Whole days from today until a YYYY-MM-DD date (negative when the date has passed).
function classDaysUntil(dateString) {
    const due = new Date(dateString + "T00:00:00");
    const today = new Date(classTodayString() + "T00:00:00");
    return Math.round((due - today) / 86400000);
}

// Describes a due date: a key for styling and filters, a label such as "Due tomorrow", a badge colour and the days left.
function classDue(dateString) {
    if (!dateString) {
        return { key: "none", label: "No due date", badge: "", days: null };
    }

    const days = classDaysUntil(dateString);

    if (days < 0) {
        return { key: "overdue", label: "Past due by " + classPlural(-days, "day"), badge: "rejected", days: days };
    }
    if (days === 0) {
        return { key: "soon", label: "Due today", badge: "new", days: days };
    }
    if (days === 1) {
        return { key: "soon", label: "Due tomorrow", badge: "new", days: days };
    }
    if (days <= 7) {
        return { key: "soon", label: "Due in " + days + " days", badge: "new", days: days };
    }
    return { key: "later", label: "Due " + classNiceDate(dateString), badge: "new", days: days };
}

// Formats YYYY-MM-DD as a readable date, e.g. "Dec 4, 2026".
function classNiceDate(dateString) {
    return new Date(dateString + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// The small month/day block shown on the left of a task.
function classDateBlock(dateString) {
    if (!dateString) {
        return `<div class="ctask-date" aria-hidden="true"><span>No</span><b>–</b></div>`;
    }
    const parts = dateString.split("-");
    return `<div class="ctask-date" aria-hidden="true"><span>${CLASS_MONTHS[Number(parts[1]) - 1]}</span><b>${Number(parts[2])}</b></div>`;
}

// This user's role in a class: owner or co (teachers), officer or member (students).
function classRoleOf(item) {
    if (currentRole === "teacher") {
        return item.owner_id === currentUserId ? "owner" : "co";
    }
    const member = classMemberships[item.id];
    return member && member.is_officer ? "officer" : "member";
}

// Readable role name; officers show their own title when they have one.
function classRoleLabel(item) {
    const role = classRoleOf(item);
    if (role === "owner") {
        return "Owner";
    }
    if (role === "co") {
        return "Co-teacher";
    }
    if (role === "officer") {
        const member = classMemberships[item.id];
        return member && member.officer_title ? member.officer_title : "Class officer";
    }
    return "Member";
}

// The role as a coloured badge.
function classRoleBadge(item) {
    const styles = { owner: "approved", co: "in-review", officer: "pending", member: "" };
    return `<span class="badge ${styles[classRoleOf(item)]}">${safe(classRoleLabel(item))}</span>`;
}

// A centred message box for empty and error states, with an optional button.
function classState(kind, icon, title, text, action) {
    return `
        <div class="class-state ${kind}">
            ${classIcon(icon)}
            <strong>${title}</strong>
            <p>${text}</p>
            ${action || ""}
        </div>
    `;
}

// Grey placeholder shapes shown while data loads: "cards" for the class grid, "rows" for lists.
function classSkeleton(kind, count) {
    const items = [];
    for (let i = 0; i < count; i++) {
        items.push(kind === "cards"
            ? `<div class="class-card is-skeleton"><span class="sk sk-band"></span><span class="sk sk-line w70"></span><span class="sk sk-line w40"></span></div>`
            : `<span class="sk sk-row"></span>`);
    }
    return kind === "cards"
        ? `<div class="class-grid" aria-hidden="true">${items.join("")}</div>`
        : `<div class="sk-rows" aria-hidden="true">${items.join("")}</div>`;
}

// A stacked progress bar with a legend. Each part is { key, label, value }; key picks the colour (.k-* in style.css).
function classBar(label, parts) {
    const total = parts.reduce(function (sum, part) { return sum + part.value; }, 0);

    if (!total) {
        return "";
    }

    const summary = parts.map(function (part) { return part.label + " " + part.value; }).join(", ");

    return `
        <div class="seg-bar" role="img" aria-label="${safeAttr(label + ": " + summary)}">
            ${parts.filter(function (part) { return part.value; }).map(function (part) {
                return `<span class="k-${part.key}" style="flex:${part.value}"></span>`;
            }).join("")}
        </div>
        <ul class="seg-legend">
            ${parts.map(function (part) {
                return `<li><i class="seg-dot k-${part.key}"></i>${part.label}<b>${part.value}</b></li>`;
            }).join("")}
        </ul>
    `;
}

// Copies a class code to the clipboard, or shows the code when copying is not possible.
function copyClassCode(code) {
    if (!navigator.clipboard) {
        toast("Copy is not available here. The class code is " + code + ".", "info");
        return;
    }
    navigator.clipboard.writeText(code).then(function () {
        toast("Class code " + code + " copied.", false);
    }, function () {
        toast("Could not copy. The class code is " + code + ".", "info");
    });
}

// Checkboxes for picking classes; read them back with pickedClasses(name).
function classPicks(name, classes, checked) {
    if (!classes.length) {
        return `<p class="hint">No classes to choose from yet.</p>`;
    }
    return classes.map(function (item) {
        return `<label class="check"><input type="checkbox" name="${name}" value="${safeAttr(item.id)}"${checked ? " checked" : ""}> ${safe(item.name)}</label>`;
    }).join("");
}

function pickedClasses(name) {
    return Array.from(document.querySelectorAll('input[name="' + name + '"]:checked')).map(function (input) {
        return input.value;
    });
}

// Name of a subject linked to the open class, or "" when it is not one of them.
function subjectName(id) {
    const subject = classSubjects.find(function (s) { return s.id === id; });
    return subject ? subject.name : "";
}

// Name of a class from the loaded class list, or "Class" when it is not there.
function className(id) {
    const item = classCache.find(function (c) { return c.id === id; });
    return item ? item.name : "Class";
}
