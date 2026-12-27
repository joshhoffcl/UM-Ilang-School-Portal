// Checks for the Campus Map: its places, offices, buildings, scenery and colours. Run all tests: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/shared/utils/logic.js");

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
    const root = require("node:path").join(__dirname, "../src/features/campus-map/");
    const css = fs.readFileSync(root + "campus-map.css", "utf8");
    const names = function (text) { return Array.from(new Set(text.match(/--(?:fm|m3d)-[\w-]+/g))).sort(); };
    const blocks = css.slice(css.indexOf("/* Colours of the drawn campus map")).split("}");
    assert.ok(blocks[0].includes(":root {") && blocks[1].includes(':root[data-theme="dark"] {'));
    assert.deepEqual(names(blocks[0]), names(blocks[1]));

    // The code builds the names of the last two from "day" and "night", so a search cannot see them.
    const used = names(fs.readdirSync(root).map(function (file) { return fs.readFileSync(root + file, "utf8"); }).join("")).concat("--fm-day", "--fm-night");
    assert.deepEqual(used.filter(function (name) { return !names(blocks[0]).includes(name); }), []);
});
