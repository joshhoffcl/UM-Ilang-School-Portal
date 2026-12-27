// logic.js: small rules with no page code in them, shared by several pages and checked by tests/logic.test.js
// (node --test tests/logic.test.js). In Node the same functions are exported.

// Accounts made by "Generate accounts" sign in with a username; the auth system stores it as username@LOGIN_DOMAIN.
// Keep in step with LOGIN_DOMAIN in supabase/functions/manage-students/index.ts.
const LOGIN_DOMAIN = "students.educentral.invalid";
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._]{2,29}$/;

// The school's clock, for "today" and the class happening now, whatever the device's time zone.
const SCHOOL_TIME_ZONE = "Asia/Manila";

// Assignment progress for one student, in the order the Assignments list groups them.
const TASK_STATUSES = [
    { key: "not-started", label: "Not Started" },
    { key: "submitted", label: "Completed" },
    { key: "overdue", label: "Past due" }
];

// Permissions an administrator can set, grouped by module, with each role's default. The database is the authority
// (perm_default in the 20261225 migration, admin_update_user in 20261228); keep this list in step with it.
// teacherOnly / studentOnly: only offered for that kind of account. studentLabel: what it means for a student.
const PERMISSIONS = [
    { module: "Announcements", key: "announcements.school", label: "Post announcements for the whole school", teacher: true, student: false, teacherOnly: true },
    { module: "Announcements", key: "announcements.post", label: "Post and edit class announcements", studentLabel: "Post and edit class announcements and assignments", studentNote: "For their own class only.", teacher: true, student: false },
    { module: "Announcements", key: "schedule_changes.post", label: "Post schedule changes", studentNote: "For their own section only.", teacher: true, student: false },
    { module: "Campus Map", key: "offices.manage", label: "Open and close the Registrar, SAO and Cashier offices", teacher: false, student: false, teacherOnly: true },
    { module: "Class Management", key: "classes.access", label: "Manage Class Features", studentLabel: "Open Class Management", teacher: true, student: true },
    { module: "Event Calendar", key: "events.manage", label: "Add and edit school events", teacher: true, student: false },
    { module: "Lost and Found", key: "lost_found.post", label: "Report a lost or found item", teacher: true, student: true },
    { module: "Lost and Found", key: "lost_found.review", label: "Review and approve reported items", teacher: false, student: false, teacherOnly: true },
    { module: "Reports and Suggestions", key: "reports.submit", label: "Send reports and suggestions", teacher: true, student: true, studentOnly: true },
    { module: "Reports and Suggestions", key: "reports.review", label: "Review and answer reports", teacher: false, student: false, teacherOnly: true },
    { module: "Schedules and Rooms", key: "schedules.manage", label: "Add, change and remove class schedules, rooms and exams", teacher: true, student: false, teacherOnly: true },
    { module: "Student Accounts", key: "students.manage", label: "Create, reset and remove student accounts", teacher: true, student: false, teacherOnly: true },
    { module: "Tutoring", key: "tutoring.post", label: "Offer tutoring sessions", teacher: true, student: true },
    { module: "Tutoring", key: "tutoring.review", label: "Approve or Reject Tutor Volunteers", teacher: false, student: false, teacherOnly: true }
];

// Whether a profile has a permission: administrators have all; otherwise the administrator's setting or the role default.
function hasPermission(profile, key) {
    if (!profile) {
        return false;
    }
    if (profile.is_admin) {
        return true;
    }
    const set = profile.permissions && Object.prototype.hasOwnProperty.call(profile.permissions, key);
    if (set) {
        return profile.permissions[key] === true;
    }
    const spec = PERMISSIONS.find(function (p) { return p.key === key; });
    return Boolean(spec && spec[profile.role]);
}

// True for a username the server will accept (lowercase letters, numbers, dots, underscores; 3-30 long).
function isValidUsername(value) {
    return USERNAME_PATTERN.test(String(value || ""));
}

// What the sign-in box holds, as the email Supabase signs in with: emails pass through, usernames get LOGIN_DOMAIN.
function loginEmail(identifier) {
    const value = String(identifier || "").trim();
    return value.indexOf("@") === -1 ? value.toLowerCase() + "@" + LOGIN_DOMAIN : value;
}

// The moment an assignment is due: its due time on its due date, or the end of that day. null when undated.
// Dates and times are the school's local clock; now is compared in the same terms (see schoolNow).
function taskDeadline(task) {
    if (!task || !task.due_date) {
        return null;
    }
    const time = task.due_time ? String(task.due_time).slice(0, 5) : "23:59";
    return task.due_date + "T" + time;
}

// One student's status for one assignment.
// completion: their assignment_completions row or nothing. completed_at set = Submitted. Older rows without it were
// "started" by hand, which no longer exists, so they count as not started.
// nowStamp: "YYYY-MM-DDTHH:MM" on the school clock. Submitted work stays Submitted after the deadline.
function assignmentStatus(task, completion, nowStamp) {
    if (completion && completion.completed_at) {
        return "submitted";
    }
    const deadline = taskDeadline(task);
    if (deadline && nowStamp > deadline) {
        return "overdue";
    }
    return "not-started";
}

// The school clock now: { date: "YYYY-MM-DD", minutes: since midnight, day: "Mon".."Sun", stamp: "YYYY-MM-DDTHH:MM" }.
function schoolNow(at) {
    const parts = {};
    new Intl.DateTimeFormat("en-US", {
        timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23"
    }).formatToParts(at || new Date()).forEach(function (p) { parts[p.type] = p.value; });
    const date = parts.year + "-" + parts.month + "-" + parts.day;
    const hm = parts.hour + ":" + parts.minute;
    return {
        date: date,
        minutes: Number(parts.hour) * 60 + Number(parts.minute),
        day: parts.weekday,
        stamp: date + "T" + hm
    };
}

// "13:30" or "13:30:00" -> minutes since midnight.
function timeMinutes(value) {
    const parts = String(value || "").split(":").map(Number);
    return parts[0] * 60 + (parts[1] || 0);
}

// The class running at this minute: start <= now < end. Never one outside its own interval.
function currentClass(rows, nowMinutes) {
    return (rows || []).find(function (row) {
        return timeMinutes(row.start_time) <= nowMinutes && nowMinutes < timeMinutes(row.end_time);
    }) || null;
}

// Posts count as new for three days.
function isNewPost(createdAt, now) {
    const age = (now || new Date()) - new Date(createdAt);
    return age >= 0 && age < 3 * 24 * 60 * 60 * 1000;
}

// Whether a "YYYY-MM-DD" date is within { from, to }, both days included. No range means everything.
function inDateRange(date, range) {
    return !range || (date >= range.from && date <= range.to);
}

// The date an assignment is reported under: its due date, or the day it was posted when it has none.
function taskReportDate(task) {
    return task.due_date || schoolNow(new Date(task.created_at)).date;
}

// "1 class", "3 classes".
function countOf(n, one, many) {
    return n + " " + (n === 1 ? one : many);
}

// The class running at this minute, otherwise the next one still to come today: { row, now } or null.
function nextClass(rows, nowMinutes) {
    const current = currentClass(rows, nowMinutes);
    if (current) {
        return { row: current, now: true };
    }
    const later = (rows || []).filter(function (row) { return timeMinutes(row.start_time) > nowMinutes; })
        .sort(function (a, b) { return timeMinutes(a.start_time) - timeMinutes(b.start_time); });
    return later.length ? { row: later[0], now: false } : null;
}

// The dashboard's sentence about today. classes: today's classes, each with "suspended" and an optional "note" about
// its change (null = could not load). closed: why the whole school has no classes ("" = no reason given, null = open).
// todos: how many are unfinished (null = could not load).
function daySummary(classes, closed, todos, nowMinutes) {
    const left = todos === null ? "" : todos ? "you have " + countOf(todos, "to-do", "to-dos") + " left" : "your to-do list is clear";
    const lines = [];
    let day = "";

    if (closed !== null) {
        lines.push("Classes are suspended today" + (closed ? ": " + closed.trim().replace(/\.+$/, "") : "") + ".");
    } else if (classes === null) {
        lines.push("Today's classes could not be loaded.");
    } else {
        const running = classes.filter(function (row) { return !row.suspended; });
        const notes = classes.filter(function (row) { return row.note && timeMinutes(row.end_time) > nowMinutes; });
        if (notes.length > 2) {
            lines.push(notes.length + " of your classes have changes today.");
        } else {
            notes.forEach(function (row) { lines.push(row.note + "."); });
        }
        if (!running.length) {
            day = classes.length ? "No other classes today" : "No classes today";
        } else if (running.every(function (row) { return timeMinutes(row.end_time) <= nowMinutes; })) {
            day = running.length === 1 ? "Your class today is finished" : "All " + running.length + " classes today are finished";
        } else {
            day = countOf(running.length, "class", "classes") + " today";
        }
    }

    if (day && left) {
        lines.push(day + ", and " + left + ".");
    } else if (day || left) {
        lines.push(day ? day + "." : left.charAt(0).toUpperCase() + left.slice(1) + ".");
    }
    if (todos === null) {
        lines.push("Your to-do list could not be loaded.");
    }
    return lines.join(" ");
}

// Unfinished to-dos due today or late, as text: "2 due today, 1 overdue". Either part is "" when there are none.
function dueTodos(tasks, today) {
    const open = tasks.filter(function (task) { return !task.done && task.due_date; });
    const due = open.filter(function (task) { return task.due_date === today; }).length;
    const late = open.filter(function (task) { return task.due_date < today; }).length;
    return { due: due ? due + " due today" : "", late: late ? late + " overdue" : "" };
}

// My Schedule's sentence: "3 classes today, 1 still to go. 14 this week. 2 changes coming up."
function weekSummary(today, left, week, changes) {
    const lines = [];
    if (!today) {
        lines.push(week ? "No classes today. " + week + " this week." : "No classes today or this week.");
    } else {
        lines.push(countOf(today, "class", "classes") + " today, " + (left ? left + " still to go" : today === 1 ? "finished" : "all finished") + ". " + week + " this week.");
    }
    if (changes) {
        lines.push(countOf(changes, "change", "changes") + " coming up.");
    }
    return lines.join(" ");
}

// The grades of each school level, and the Senior High strands.
const CLASS_GRADES = { JHS: [7, 8, 9, 10], SHS: [11, 12] };
const CLASS_STRANDS = ["HUMSS", "ABM", "STEM"];

// Whether a class's level is complete. The database checks the same rule (classes_level_check).
function isValidClassLevel(level, grade, strand) {
    return Object.hasOwn(CLASS_GRADES, level) && CLASS_GRADES[level].includes(grade)
        && (level === "SHS" ? CLASS_STRANDS.includes(strand) : !strand);
}

// A flashcard pile (a list of card ids) after adding or removing cards. Adding never duplicates an id.
function updatePile(pile, ids, add) {
    const rest = pile.filter(function (id) { return !ids.includes(id); });
    return add ? rest.concat(ids) : rest;
}

// Reports in the order staff should take them, as [{ status, rows }] without empty groups. Open ones wait longest
// first; escalated ones lead for moderators and come last for staff who cannot act on them. Suggestions are not
// urgent, so open ones form one group, newest first. Closed ones are always last, newest first.
function groupReports(rows, moderator) {
    const pick = function (status, test, oldestFirst) {
        return { status: status, rows: rows.filter(test).sort(function (a, b) {
            return (oldestFirst ? 1 : -1) * a.created_at.localeCompare(b.created_at);
        }) };
    };
    const incident = function (status) {
        return pick(status, function (r) { return r.status === status && r.kind !== "Suggestion"; }, true);
    };
    const escalated = incident("Escalated");
    return [].concat(moderator ? escalated : [], incident("New"), incident("In review"), moderator ? [] : escalated,
        pick("Open", function (r) { return r.kind === "Suggestion" && (r.status === "New" || r.status === "In review"); }),
        pick("Closed", function (r) { return r.status === "Resolved" || r.status === "Dismissed"; })
    ).filter(function (group) { return group.rows.length; });
}

// How long something has waited, in calendar days: "Today", "1 day", "9 days".
function daysWaiting(since, now) {
    const day = function (value) { const d = new Date(value); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    const days = Math.round((day(now || Date.now()) - day(since)) / 864e5);
    return days < 1 ? "Today" : days === 1 ? "1 day" : days + " days";
}

// The badges one unread notice counts toward (its row in public.notifications), each cleared on its own when that
// content is opened: "page:<page>" on the menu, "class:<id>" on a class and its overview, "class:<id>:<section>" on
// one of its sections, "event:<id>", "lf:<tab>", "tutor:<tab>", and "study:<set id>" with "study:shared".
const NOTICE_CLASS_SECTIONS = {
    assignment: "assignments", submission: "assignments", score: "assignments",
    announcement: "announcements", officer: "officers", "co-teacher": "teachers"
};
const NOTICE_TABS = {
    "lf": "lf:posted", "lf-status": "lf:mine", "lf-review": "lf:pending",
    "tutor": "tutor:available", "tutor-status": "tutor:mine", "tutor-review": "tutor:pending"
};
function noticeKeys(notice) {
    const keys = [];
    if (notice.link_page) {
        keys.push("page:" + notice.link_page);
    }
    if (notice.class_id) {
        keys.push("class:" + notice.class_id);
        if (notice.link_page !== "classes") {
            keys.push("page:classes");
        }
        if (NOTICE_CLASS_SECTIONS[notice.type]) {
            keys.push("class:" + notice.class_id + ":" + NOTICE_CLASS_SECTIONS[notice.type]);
        }
    }
    if (notice.type === "event") {
        keys.push("event:" + notice.ref_id);
    }
    if (notice.type === "study") {
        keys.push("study:shared", "study:" + notice.ref_id);
    }
    const tab = NOTICE_TABS[String(notice.dedupe_key || "").split(":")[0]];
    return tab ? keys.concat(tab) : keys;
}

// Whether a suspension covers a class: that class, its section, or everyone at its level. level is "JHS", "SHS" or
// unknown; a suspension for one level never touches a class whose level is not known.
function suspensionCovers(change, row, level) {
    if (change.schedule_id) {
        return change.schedule_id === row.id;
    }
    if (change.section) {
        return change.section === row.section;
    }
    return !change.audience || change.audience === "all" || change.audience === level;
}

// The questions from..to (counted from 1) of a set with total questions, as { from, to } or { error }.
function questionRange(from, to, total) {
    const whole = Number.isInteger(from) && Number.isInteger(to);
    if (!whole || from < 1 || to > total) {
        return { error: "Use whole numbers from 1 to " + total + "." };
    }
    return from > to ? { error: "The first question must not come after the last one." } : { from: from, to: to };
}

// Whether text has every word of what was typed, whole or in part, in any order. Capitals, accents and punctuation do not
// count, so "pena" finds "Peña" and "cruz, juan" finds "Juan Dela Cruz". Typing nothing matches everything.
function matchesWords(text, typed) {
    const words = function (value) {
        return String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    };
    const all = words(text);
    return words(typed).split(" ").every(function (word) { return all.includes(word); });
}

if (typeof module !== "undefined") {
    module.exports = { matchesWords, noticeKeys, suspensionCovers, questionRange, groupReports, daysWaiting, updatePile, isValidClassLevel, CLASS_STRANDS, LOGIN_DOMAIN, TASK_STATUSES, PERMISSIONS, hasPermission, isValidUsername, loginEmail, taskDeadline, assignmentStatus, schoolNow, timeMinutes, currentClass, isNewPost, inDateRange, taskReportDate, daySummary, nextClass, dueTodos, weekSummary };
}
