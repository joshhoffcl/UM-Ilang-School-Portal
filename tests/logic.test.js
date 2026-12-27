// Checks for logic.js. Run: node --test tests/logic.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/shared/utils/logic.js");

// A database function as it is in force: the text from its definition on, in the newest migration that defines it.
function inForce(name) {
    const fs = require("node:fs");
    const folder = require("node:path").join(__dirname, "../supabase/migrations/");
    const start = new RegExp("create (or replace )?function public\\." + name + "\\(");
    const sql = fs.readdirSync(folder).sort().map(function (file) { return fs.readFileSync(folder + file, "utf8"); })
        .filter(function (text) { return start.test(text); }).pop();
    return sql.slice(sql.search(start));
}

test("assignment status", function () {
    const task = { due_date: "2026-12-10", due_time: "17:00:00" };
    assert.equal(L.assignmentStatus(task, null, "2026-12-09T08:00"), "not-started");
    // Work once "started" by hand has no completed_at: it was never submitted.
    assert.equal(L.assignmentStatus(task, { completed_at: null }, "2026-12-09T08:00"), "not-started");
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
    assert.deepEqual(L.TASK_STATUSES.map(function (s) { return s.key; }), ["not-started", "submitted", "overdue"]);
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
    const body = inForce("perm_default");
    const keysOf = function (role) {
        const block = body.slice(body.indexOf("'" + role + "' then"));
        return block.slice(block.indexOf("array["), block.indexOf("])")).match(/'[a-z_.]+'/g).map(function (k) { return k.slice(1, -1); }).sort();
    };
    ["teacher", "student"].forEach(function (role) {
        const js = L.PERMISSIONS.filter(function (p) { return p[role]; }).map(function (p) { return p.key; }).sort();
        assert.deepEqual(js, keysOf(role), role);
    });
    // The update function accepts exactly the catalogue's keys.
    const sql = inForce("admin_update_user");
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
    ["lost_found.review", "offices.manage", "reports.review", "tutoring.review"].forEach(function (key) {
        assert.equal(L.hasPermission({ role: "teacher", permissions: {} }, key), false, key);
    });
});

test("each notice counts only toward its own badges", function () {
    assert.deepEqual(L.noticeKeys({ type: "assignment", link_page: "classes", class_id: "c1", ref_id: "a1", dedupe_key: "assignment:x" }),
        ["page:classes", "class:c1", "class:c1:assignments"]);
    // A class announcement shows on the Announcements page and in the class.
    assert.deepEqual(L.noticeKeys({ type: "announcement", link_page: "announcements", class_id: "c1", ref_id: "a1", dedupe_key: "announcement:x" }),
        ["page:announcements", "class:c1", "page:classes", "class:c1:announcements"]);
    assert.deepEqual(L.noticeKeys({ type: "announcement", link_page: "announcements", class_id: null }), ["page:announcements"]);
    assert.deepEqual(L.noticeKeys({ type: "event", link_page: "calendar", ref_id: "e1", dedupe_key: "event:e1" }), ["page:calendar", "event:e1"]);
    assert.deepEqual(L.noticeKeys({ type: "study", link_page: "study", ref_id: "s1", dedupe_key: "study-share:s1" }), ["page:study", "study:shared", "study:s1"]);
    // The three Lost and Found sections, and the tutoring ones, never mix.
    [["lf:1", "lf:posted"], ["lf-status:1:approved", "lf:mine"], ["lf-review:1", "lf:pending"]].forEach(function (c) {
        assert.deepEqual(L.noticeKeys({ type: "lost_found", link_page: "lost-and-found", ref_id: "1", dedupe_key: c[0] }), ["page:lost-and-found", c[1]]);
    });
    [["tutor:1", "tutor:available"], ["tutor-status:1", "tutor:mine"], ["tutor-review:1", "tutor:pending"]].forEach(function (c) {
        assert.deepEqual(L.noticeKeys({ type: "tutoring", link_page: "tutoring", ref_id: "1", dedupe_key: c[0] }), ["page:tutoring", c[1]]);
    });
    assert.deepEqual(L.noticeKeys({ type: "system", dedupe_key: "broadcast:1" }), []);
});

test("which classes a suspension covers", function () {
    const row = { id: "s1", section: "Rizal" };
    assert.ok(L.suspensionCovers({ audience: "all" }, row, "JHS"));
    assert.ok(L.suspensionCovers({ audience: "JHS" }, row, "JHS"));
    assert.ok(!L.suspensionCovers({ audience: "SHS" }, row, "JHS"));
    assert.ok(!L.suspensionCovers({ audience: "JHS" }, row, undefined));
    assert.ok(L.suspensionCovers({ section: "Rizal", audience: "all" }, row, "JHS"));
    assert.ok(!L.suspensionCovers({ section: "Mabini", audience: "all" }, row, "JHS"));
    assert.ok(!L.suspensionCovers({ schedule_id: "s2", audience: "all" }, row, "JHS"));
});

test("quiz question range stays within the set", function () {
    assert.deepEqual(L.questionRange(1, 10, 10), { from: 1, to: 10 });
    assert.deepEqual(L.questionRange(4, 4, 10), { from: 4, to: 4 });
    [[0, 5], [1, 11], [1.5, 3], [NaN, 3], [5, 4]].forEach(function (r) { assert.ok(L.questionRange(r[0], r[1], 10).error, r.join()); });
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

test("the privacy page repeats the agreement word for word", function () {
    const read = function (file) { return require("node:fs").readFileSync(require("node:path").join(__dirname, "..", file), "utf8"); };
    const source = read("src/features/auth/guidelines.js");
    const start = source.indexOf("const GUIDELINES = {");
    const guidelines = new Function(source.slice(start, source.indexOf("};", start) + 2) + "return GUIDELINES;")();
    const section = guidelines.disclaimer.find(function (item) { return item.heading === "Privacy and Data Protection"; });
    const page = read("privacy.html");
    [section.heading, section.text, section.after].concat(section.points).forEach(function (text) {
        assert.ok(page.includes(">" + text + "<"), text);
    });
});

test("student emails are for administrators only", function () {
    const list = inForce("student_directory");
    assert.ok(list.includes("case when public.is_admin() then u.email::text end,"));
    // Everyone else gets at most the username, and only for accounts that sign in with one.
    assert.ok(list.includes("case when u.email like '%@" + L.LOGIN_DOMAIN + "' then split_part(u.email::text, '@', 1) end"));
    assert.equal(list.match(/u\.email/g).length, 3);
});

test("name search: any part, any order, no capitals or accents", function () {
    ["Juan Dela Cruz", "juan", "ela cr", "cruz juan", "CRUZ, Juan", " ", ""].forEach(function (typed) {
        assert.ok(L.matchesWords("Juan Dela Cruz", typed), typed);
    });
    assert.ok(L.matchesWords("Niña Peña", "pena nina"));
    assert.ok(L.matchesWords("Pena", "Peña"));
    ["juana", "juan santos", "cruzz"].forEach(function (typed) { assert.ok(!L.matchesWords("Juan Dela Cruz", typed), typed); });
    assert.ok(!L.matchesWords(null, "a"));
});

test("campus places: names, where the official layout has them, taps and search", function () {
    global.matchesWords = L.matchesWords;
    const C = require("../src/features/campus-map/campus-places.js");
    // Every place on the layout, and the middle of its name as printed on the picture.
    const printed = {
        "Main Entrance": [41, 543], "Parking Area": [57, 83], "Guard House": [55, 152], "SAO": [87, 311], "Computer Lab": [283, 173],
        "Bonifacio": [380, 171], "TLE Lab": [453, 173], "Durian": [525, 173], "Science Lab": [601, 144], "CR": [461, 43],
        "Industrial Building": [747, 63], "Restroom": [950, 112], "Library": [287, 313], "Faculty": [289, 409], "Guidance Office": [371, 263],
        "POD Office": [422, 263], "Canteen": [401, 347], "Clinic": [400, 447], "Chapel": [385, 503], "Field": [733, 319],
        "Covered Bench": [994, 269], "Gym": [1171, 229], "Lawaan": [481, 532], "Dao": [555, 532], "Acaicia": [627, 532],
        "Aguinaldo": [732, 532], "Daisy": [828, 525], "Cattleya": [885, 521], "Adelfa": [952, 517], "Atis": [1009, 515]
    };
    const at = function (x, y) { return C.placeAt(x, y, 0, 0); };
    // The one name that differs from the printed one: the CR is shown as a Restroom.
    const printedName = function (place) { return place.key === "cr" ? "CR" : place.label; };
    assert.deepEqual(C.MAP_PLACES.map(printedName).sort(), Object.keys(printed).sort());
    assert.equal(new Set(C.MAP_PLACES.map(function (p) { return p.key; })).size, 30);
    C.MAP_PLACES.forEach(function (place) {
        const name = printed[printedName(place)];
        assert.equal(at(name[0], name[1]), place, place.label + " is where its name is printed");
        assert.equal(at(place.pin[0], place.pin[1]), place, place.label + "'s marker is on it");
    });
    // The south row, from left to right.
    assert.deepEqual(C.MAP_AREAS.filter(function (p) { return p.building.startsWith("South"); }).sort(function (a, b) { return a.pin[0] - b.pin[0]; })
        .map(function (p) { return p.label; }), ["Lawaan", "Dao", "Acaicia", "Aguinaldo", "Daisy", "Cattleya", "Adelfa", "Atis"]);
    // No two places overlap; only the Guard House stands in another one, the parking area.
    for (let x = 0.5; x < C.MAP_W; x += 4) {
        for (let y = 0.5; y < C.MAP_H; y += 4) {
            const here = C.MAP_PLACES.filter(function (p) { return C.insidePlace(p, x, y); }).map(function (p) { return p.key; }).join();
            assert.ok(!here.includes(",") || here === "guard-house,parking", here + " at " + x + ", " + y);
        }
    }

    // The portal's room records keep their own names; a changed key would lose a room's schedule.
    assert.deepEqual(C.MAP_AREAS.map(function (p) { return p.name; }).sort(), ["Acacia", "Adelfa", "Aguinaldo", "Atis", "Bonifacio",
        "Cattleya", "Computer Laboratory", "Daisy", "Dao", "Durian", "Gym", "Industrial", "Lawaan", "Library", "Sci Lab", "TLE Lab"]);
    // As areaRoom() compares them: a room's key is in its own name and in no other.
    const plain = function (text) { return text.toLowerCase().replace(/[^a-z0-9]/g, ""); };
    C.MAP_AREAS.forEach(function (p) {
        assert.deepEqual(C.MAP_AREAS.filter(function (room) { return plain(room.name).includes(plain(p.key)); }), [p], p.name);
    });

    // An extension is the building itself: the Computer Lab's, the Faculty's, and the slanted roof of the entrance.
    assert.deepEqual([at(290, 225), at(295, 490), at(139, 440)].map(function (p) { return p.label; }), ["Computer Lab", "Faculty", "Main Entrance"]);
    // A tap: the marker itself, then the building under it, then the nearest marker in reach.
    assert.equal(C.placeAt(300, 330, 5, 5).label, "Library");
    assert.equal(at(186, 82).label, "Guard House");
    assert.equal(at(100, 225).label, "Parking Area");
    assert.equal(C.placeAt(600, 700, 10, 20), null);
    assert.equal(C.placeAt(1060, 500, 5, 60).label, "Atis");

    const found = function (typed) { return C.findPlaces(typed).map(function (p) { return p.label; }); };
    assert.deepEqual(found("gym"), ["Gym"]);
    assert.deepEqual(found("office"), ["Guidance Office", "POD Office"]);
    // Both spellings, and the names in the school's own list, lead to the same place.
    [["acacia", "Acaicia"], ["acaicia", "Acaicia"], ["aguinaldo", "Aguinaldo"], ["agunaldo", "Aguinaldo"], ["parking", "Parking Area"], ["entrance", "Main Entrance"],
        ["sci lab", "Science Lab"], ["computer laboratory", "Computer Lab"], ["registrar", "SAO"], ["cashier", "SAO"], ["sao building", "SAO"]].forEach(function (pair) { assert.deepEqual(found(pair[0]), [pair[1]], pair[0]); });
    assert.deepEqual(found("Bonifacio T.E. Lab"), ["Bonifacio", "TLE Lab"]);
    assert.equal(found("").length, 30);
    assert.deepEqual(found("swimming pool"), []);
});

test("campus places: two Restrooms, each a building of its own", function () {
    global.matchesWords = L.matchesWords;
    const C = require("../src/features/campus-map/campus-places.js");
    const restrooms = C.MAP_PLACES.filter(function (place) { return place.label === "Restroom"; });
    assert.deepEqual(restrooms.map(function (place) { return place.key; }), ["cr", "restroom"]);
    assert.deepEqual(restrooms.map(C.placeBox), [{ x: 401, y: 11, w: 123, h: 73 }, { x: 863, y: 76, w: 171, h: 80 }]);
    // The search finds both, also by the name on the layout, and no two places look the same in it.
    ["restroom", "CR"].forEach(function (typed) { assert.deepEqual(C.findPlaces(typed), restrooms, typed); });
    assert.equal(new Set(C.MAP_PLACES.map(function (place) { return place.label + ", " + place.where; })).size, 30);
});

test("offices: only whether one is open can change, and only with the permission", function () {
    const C = require("../src/features/campus-map/campus-places.js");
    const sql = require("node:fs").readFileSync(require("node:path").join(__dirname,
        "../supabase/migrations/20261228000000_computer_lab_and_offices.sql"), "utf8").replace(/\r/g, ""); // Git on Windows may end lines with \r\n
    const rule = "(public.is_teacher() and public.has_perm('offices.manage'))";
    assert.ok(sql.includes("for update to authenticated\n    using " + rule + "\n    with check " + rule + ";"));
    assert.deepEqual(sql.match(/^(grant|revoke) .* public\.offices .*$/gm), ["revoke all on public.offices from public, anon, authenticated;",
        "grant select, update (is_open) on public.offices to authenticated;"]);
    // The map finds the records by these names.
    ["Registrar", "SAO", "Cashier"].forEach(function (name) { assert.ok(sql.includes("('" + C.findPlace("sao").offices + "', '" + name + "', "), name); });
    const lab = C.findPlace("computer-lab");
    assert.ok(sql.includes("select '" + lab.name + "', '" + lab.building + "'\n"));
});

test("campus buildings: a roof over each, doors in outer walls, and the four with their own pictures", function () {
    const C = require("../src/features/campus-map/campus-places.js");
    Object.assign(global, C);
    const B = require("../src/features/campus-map/campus-buildings.js");
    const buildings = C.MAP_PLACES.filter(function (place) { return !place.ground; });
    const open = buildings.filter(function (place) { return B.MAP_KINDS[place.kind].open; });

    buildings.forEach(function (place) {
        const box = C.placeBox(place);
        const faces = B.placeRoofs(place).flatMap(function (part) { return part.faces; });
        faces.forEach(function (face) {
            const middle = [0, 1].map(function (i) { return face.at.reduce(function (sum, corner) { return sum + corner[i]; }, 0) / face.at.length; });
            assert.ok(C.insidePlace(place, middle[0], middle[1]), "the roof of " + place.label + " is over it");
        });
        // The paving around the covered bench is wider than its roof.
        for (let x = box.x + 1.3; x < box.x + box.w && place.key !== "covered-bench"; x += 3) {
            for (let y = box.y + 1.7; y < box.y + box.h; y += 3) {
                assert.ok(!C.insideCorners(C.placeCorners(place), x, y) || faces.some(function (face) { return C.insideCorners(face.at, x, y); }), place.label + " has no roof at " + x + ", " + y);
            }
        }
        if (open.includes(place)) {
            return;
        }
        // Every door is in a wall that no other building stands against, close to the path it is meant for.
        const { windows: [, , sill], door: [doorWide, doorHigh] } = B.mapBuilt(place);
        const doors = B.placeWalls(place).flat().filter(function (side) { return !side.joined; }).flatMap(function (side) {
            return side.doors.map(function (far) {
                side.windows.forEach(function (window) {
                    const clear = Math.abs(window[0] - far) > (window[1] + doorWide) / 2 || sill > doorHigh + 3;
                    assert.ok(clear, "a window of " + place.label + " is in the way of a door");
                });
                return B.mapBetween(side.a, side.b, far / B.mapApart(side.a, side.b));
            });
        });
        assert.equal(doors.length, B.MAP_BUILT[place.key].doors.length, place.label);
        B.MAP_BUILT[place.key].doors.forEach(function (spot) {
            assert.ok(doors.some(function (door) { return B.mapApart(door, spot) < 15; }), place.label + " has a door at " + spot);
        });
    });

    // The Computer Lab and the Faculty: one outline each, under more than one roof.
    ["computer-lab", "faculty"].forEach(function (key) {
        const place = C.findPlace(key);
        assert.equal(C.placeOutlines(place).length, 1, place.label);
        assert.ok(B.placeRoofs(place).length > 1, place.label);
    });
    // The entrance is a roof on posts to walk under, with nothing of a room. The Guard House is a building of its own.
    assert.deepEqual(open.map(function (place) { return place.key; }), ["entrance", "covered-bench"]);
    const entrance = B.mapBuilt(C.findPlace("entrance"));
    ["doors", "windows", "door", "paint"].forEach(function (part) { assert.equal(entrance[part], undefined, part); });
    entrance.posts.forEach(function (row) {
        row.slice(0, 2).forEach(function (spot) { assert.equal(C.placeAt(spot[0], spot[1], 0, 0).key, "entrance", "a post at " + spot); });
    });
    assert.ok(B.MAP_ROOFS.every(function (roof) { return !roof.over.includes("entrance") && !roof.over.includes("guard-house") || roof.over.length === 1; }));
});

test("campus scenery: no tree or bench stands in a building or on the field", function () {
    const C = require("../src/features/campus-map/campus-places.js");
    Object.assign(global, C, require("../src/features/campus-map/campus-buildings.js"));
    const S = require("../src/features/campus-map/campus-scenery.js");
    S.MAP_BELTS.concat(S.MAP_LONE_TREES, S.mapBushes()).forEach(function (tree) {
        const under = C.placeAt(tree[0], tree[1], 0, 0);
        assert.ok(!under || under.key === "parking", "a tree at " + tree);
    });
    S.MAP_BENCHES.forEach(function (bench) {
        assert.equal(C.placeAt(bench[0] + bench[2] / 2, bench[1] + bench[3] / 2, 0, 0).key, "covered-bench");
    });
});

test("campus map colours: each has a light and a dark value, and none is used that has neither", function () {
    const fs = require("node:fs");
    const root = require("node:path").join(__dirname, "../");
    const css = fs.readFileSync(root + "assets/styles/style.css", "utf8");
    const names = function (text) { return Array.from(new Set(text.match(/--(?:fm|m3d)-[\w-]+/g))).sort(); };
    const blocks = css.slice(css.indexOf("/* Colours of the drawn campus map")).split("}");
    assert.ok(blocks[0].includes(":root {") && blocks[1].includes(':root[data-theme="dark"] {'));
    assert.deepEqual(names(blocks[0]), names(blocks[1]));

    const folder = root + "src/features/campus-map/";
    const used = names(fs.readdirSync(folder).map(function (file) { return fs.readFileSync(folder + file, "utf8"); }).join("") + css);
    assert.deepEqual(used.filter(function (name) { return !names(blocks[0]).includes(name); }), []);
});
