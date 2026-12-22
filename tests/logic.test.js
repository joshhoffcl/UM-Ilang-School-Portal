// Checks for logic.js. Run: node --test tests/logic.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/shared/utils/logic.js");

test("assignment status", function () {
    const task = { due_date: "2026-12-10", due_time: "17:00:00" };
    assert.equal(L.assignmentStatus(task, null, "2026-12-09T08:00"), "not-started");
    assert.equal(L.assignmentStatus(task, { completed_at: null }, "2026-12-09T08:00"), "in-progress");
    assert.equal(L.assignmentStatus(task, { completed_at: "2026-12-09T09:00Z" }, "2026-12-09T08:00"), "submitted");
    assert.equal(L.assignmentStatus(task, null, "2026-12-10T17:01"), "overdue");
    assert.equal(L.assignmentStatus(task, { completed_at: null }, "2026-12-11T00:00"), "overdue");
    // Submitted stays submitted after the deadline.
    assert.equal(L.assignmentStatus(task, { completed_at: "2026-12-09T09:00Z" }, "2027-01-01T00:00"), "submitted");
    // Due on the minute is not overdue yet; no time means end of day.
    assert.equal(L.assignmentStatus(task, null, "2026-12-10T17:00"), "not-started");
    assert.equal(L.assignmentStatus({ due_date: "2026-12-10" }, null, "2026-12-10T23:59"), "not-started");
    // No due date never goes overdue.
    assert.equal(L.assignmentStatus({ due_date: null }, null, "2099-01-01T00:00"), "not-started");
    assert.deepEqual(L.TASK_STATUSES.map(function (s) { return s.key; }), ["not-started", "in-progress", "submitted", "overdue"]);
});

test("usernames and sign-in identifier", function () {
    ["jdelacruz042", "ana.cruz", "a_b", "0abc"].forEach(function (u) { assert.ok(L.isValidUsername(u), u); });
    ["ab", "Ana", "ana cruz", ".ana", "a".repeat(31), "ana@x", ""].forEach(function (u) { assert.ok(!L.isValidUsername(u), u); });
    assert.equal(L.loginEmail(" Ana.Cruz "), "ana.cruz@" + L.LOGIN_DOMAIN);
    assert.equal(L.loginEmail("teacher@gmail.com"), "teacher@gmail.com");
});

test("current class uses the real interval", function () {
    const rows = [{ start_time: "13:00:00", end_time: "14:00:00", id: "a" }, { start_time: "14:00", end_time: "15:00", id: "b" }];
    assert.equal(L.currentClass(rows, 12 * 60 + 59), null);
    assert.equal(L.currentClass(rows, 13 * 60).id, "a");
    assert.equal(L.currentClass(rows, 13 * 60 + 59).id, "a");
    assert.equal(L.currentClass(rows, 14 * 60).id, "b");
    assert.equal(L.currentClass(rows, 15 * 60), null);
});

test("permission defaults match the database", function () {
    const sql = require("node:fs").readFileSync(require("node:path").join(__dirname,
        "../supabase/migrations/20261220000000_portal_revision.sql"), "utf8");
    const body = sql.slice(sql.indexOf("function public.perm_default"), sql.indexOf("function public.perm_for"));
    const keysOf = function (role) {
        const block = body.slice(body.indexOf("'" + role + "' then"));
        return block.slice(block.indexOf("array["), block.indexOf("])")).match(/'[a-z_.]+'/g).map(function (k) { return k.slice(1, -1); }).sort();
    };
    ["teacher", "student"].forEach(function (role) {
        const js = L.PERMISSIONS.filter(function (p) { return p[role]; }).map(function (p) { return p.key; }).sort();
        assert.deepEqual(js, keysOf(role), role);
    });
    // The update function accepts exactly the catalogue's keys.
    const allowed = sql.slice(sql.indexOf("if k not in ("), sql.indexOf(") then", sql.indexOf("if k not in ("))).match(/'[a-z_.]+'/g).map(function (k) { return k.slice(1, -1); }).sort();
    assert.deepEqual(L.PERMISSIONS.map(function (p) { return p.key; }).sort(), allowed);
});

test("hasPermission: admin, override, then role default; titles grant nothing", function () {
    assert.equal(L.hasPermission({ role: "student", permissions: {} }, "events.manage"), false);
    assert.equal(L.hasPermission({ role: "student", title: "SSG President", permissions: {} }, "events.manage"), false);
    assert.equal(L.hasPermission({ role: "student", permissions: { "events.manage": true } }, "events.manage"), true);
    assert.equal(L.hasPermission({ role: "teacher", permissions: { "events.manage": false } }, "events.manage"), false);
    assert.equal(L.hasPermission({ role: "teacher", permissions: {} }, "students.manage"), true);
    assert.equal(L.hasPermission({ role: "student", is_admin: true, permissions: { "events.manage": false } }, "events.manage"), true);
    assert.equal(L.hasPermission(null, "events.manage"), false);
});

test("posting is off for students unless the administrator allows it", function () {
    ["announcements.post", "announcements.school", "schedule_changes.post", "lost_found.review"].forEach(function (key) {
        assert.equal(L.hasPermission({ role: "student", permissions: {} }, key), false, key);
    });
    assert.equal(L.hasPermission({ role: "teacher", permissions: {} }, "lost_found.review"), false);
});

test("new posts and report date ranges", function () {
    const now = new Date("2026-12-20T00:00:00Z");
    assert.equal(L.isNewPost("2026-12-19T00:00:00Z", now), true);
    assert.equal(L.isNewPost("2026-12-17T00:00:00Z", now), false);
    const range = { from: "2026-12-01", to: "2026-12-10" };
    assert.deepEqual(["2026-11-30", "2026-12-01", "2026-12-10", "2026-12-11"].map(function (d) { return L.inDateRange(d, range); }), [false, true, true, false]);
    assert.equal(L.inDateRange("1999-01-01", null), true);
    // Undated work counts by the day it was posted, on the school clock (00:30 on the 11th in Manila).
    assert.equal(L.taskReportDate({ due_date: null, created_at: "2026-12-10T16:30:00Z" }), "2026-12-11");
    assert.equal(L.taskReportDate({ due_date: "2026-12-05", created_at: "2026-12-10T16:30:00Z" }), "2026-12-05");
});

test("school clock is Manila time", function () {
    const now = L.schoolNow(new Date("2026-12-18T16:30:00Z")); // 00:30 next day in Manila (UTC+8)
    assert.equal(now.date, "2026-12-19");
    assert.equal(now.minutes, 30);
    assert.equal(now.day, "Sat");
    assert.equal(now.stamp, "2026-12-19T00:30");
});

test("dashboard sentence", function () {
    const at = function (start, end, extra) { return Object.assign({ start_time: start, end_time: end }, extra); };
    const two = [at("08:00", "09:00"), at("13:00", "14:00")];
    const noon = 12 * 60;
    assert.equal(L.daySummary([], null, 0, noon), "No classes today, and your to-do list is clear.");
    assert.equal(L.daySummary(two, null, 1, noon), "2 classes today, and you have 1 to-do left.");
    assert.equal(L.daySummary(two, null, 2, 15 * 60), "All 2 classes today are finished, and you have 2 to-dos left.");
    assert.equal(L.daySummary(two.slice(0, 1), null, 0, noon), "Your class today is finished, and your to-do list is clear.");
    assert.equal(L.daySummary(two, "Typhoon signal no. 2.", 0, noon), "Classes are suspended today: Typhoon signal no. 2. Your to-do list is clear.");
    assert.equal(L.daySummary([], "", 3, noon), "Classes are suspended today. You have 3 to-dos left.");
    assert.equal(L.daySummary([at("13:00", "14:00", { suspended: true, note: "Math is suspended today" })], null, 0, noon),
        "Math is suspended today. No other classes today, and your to-do list is clear.");
    // A change to a class that is already over is old news.
    assert.equal(L.daySummary([at("08:00", "09:00", { note: "Math is now in Room 5" }), two[1]], null, 0, noon), "2 classes today, and your to-do list is clear.");
    // Never claims "no classes" or "clear" when something failed to load.
    assert.equal(L.daySummary(null, null, 0, noon), "Today's classes could not be loaded. Your to-do list is clear.");
    assert.equal(L.daySummary([], null, null, noon), "No classes today. Your to-do list could not be loaded.");
});

test("next class, due to-dos and the My Schedule sentence", function () {
    const rows = [{ id: 2, start_time: "13:00", end_time: "14:00" }, { id: 1, start_time: "08:00", end_time: "09:00" }];
    assert.deepEqual([7, 8.5, 9, 13, 14].map(function (h) {
        const next = L.nextClass(rows, h * 60);
        return next && [next.row.id, next.now];
    }), [[1, false], [1, true], [2, false], [2, true], null]);

    const task = function (due_date, done) { return { due_date: due_date, done: Boolean(done) }; };
    assert.deepEqual(L.dueTodos([task("2026-12-22"), task("2026-12-20"), task("2026-12-20", true), task("2026-12-30"), task(null)], "2026-12-22"),
        { due: "1 due today", late: "1 overdue" });
    assert.deepEqual(L.dueTodos([], "2026-12-22"), { due: "", late: "" });

    assert.equal(L.weekSummary(3, 1, 14, 0), "3 classes today, 1 still to go. 14 this week.");
    assert.equal(L.weekSummary(1, 0, 5, 1), "1 class today, finished. 5 this week. 1 change coming up.");
    assert.equal(L.weekSummary(0, 0, 14, 2), "No classes today. 14 this week. 2 changes coming up.");
    assert.equal(L.weekSummary(0, 0, 0, 0), "No classes today or this week.");
});

test("class level: strand only for Senior High, same strands as the database", function () {
    assert.ok(L.isValidClassLevel("JHS", 7, ""));
    assert.ok(L.isValidClassLevel("SHS", 12, "STEM"));
    [["JHS", 11, ""], ["JHS", 7, "STEM"], ["SHS", 11, ""], ["SHS", 11, "GAS"], ["SHS", 10, "ABM"], ["", 7, ""], ["toString", 7, ""]].forEach(function (c) {
        assert.ok(!L.isValidClassLevel(c[0], c[1], c[2]), c.join());
    });
    const sql = require("node:fs").readFileSync(require("node:path").join(__dirname,
        "../supabase/migrations/20261222000000_levels_audience_logs_planner.sql"), "utf8");
    assert.ok(sql.includes("strand in (" + L.CLASS_STRANDS.map(function (s) { return "'" + s + "'"; }).join(", ") + ")"));
});

test("flashcard piles", function () {
    assert.deepEqual(L.updatePile([], ["a", "b"], true), ["a", "b"]);
    // Sorting the same card into the pile again does not count it twice.
    assert.deepEqual(L.updatePile(["a", "b"], ["a"], true), ["b", "a"]);
    assert.deepEqual(L.updatePile(["a", "b"], ["a"], false), ["b"]);
    assert.deepEqual(L.updatePile(["a"], ["x"], false), ["a"]);
});

test("report order", function () {
    const row = function (id, status, day, kind) { return { id: id, status: status, kind: kind || "Report", created_at: "2026-12-" + day + "T08:00:00Z" }; };
    const rows = [row("n2", "New", "20"), row("d", "Dismissed", "01"), row("e", "Escalated", "15"), row("n1", "New", "10"),
        row("r", "Resolved", "19"), row("i", "In review", "05")];
    const flat = function (groups) { return groups.map(function (g) { return g.status + ":" + g.rows.map(function (r) { return r.id; }); }); };
    assert.deepEqual(flat(L.groupReports(rows, true)), ["Escalated:e", "New:n1,n2", "In review:i", "Closed:r,d"]);
    assert.deepEqual(flat(L.groupReports(rows, false)), ["New:n1,n2", "In review:i", "Escalated:e", "Closed:r,d"]);
    assert.deepEqual(flat(L.groupReports([row("a", "In review", "02", "Suggestion"), row("b", "New", "03", "Suggestion")], true)), ["Open:b,a"]);
    assert.deepEqual(L.groupReports([], true), []);
});

test("days waiting counts calendar days", function () {
    assert.equal(L.daysWaiting("2026-12-22T00:10:00", "2026-12-22T23:50:00"), "Today");
    assert.equal(L.daysWaiting("2026-12-21T23:50:00", "2026-12-22T00:10:00"), "1 day");
    assert.equal(L.daysWaiting("2026-12-13T12:00:00", "2026-12-22T09:00:00"), "9 days");
});
