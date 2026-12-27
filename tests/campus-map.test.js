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
    // The names that differ from the printed ones, and the one room that is not on the layout.
    const renamed = { "cr": "CR", "pod-office": "POD Office", "lawaan": "Lawaan", "acacia": "Acaicia" };
    const printedName = function (place) { return renamed[place.key] || place.label; };
    assert.deepEqual(C.MAP_PLACES.map(printedName).sort(), Object.keys(printed).concat("Extension").sort());
    assert.equal(new Set(C.MAP_PLACES.map(function (p) { return p.key; })).size, 31);
    C.MAP_PLACES.forEach(function (place) {
        // The Extension stands where the name of the Aguinaldo is printed, which is now the room before it.
        const name = printed[place.key === "extension" ? "Aguinaldo" : printedName(place)];
        assert.ok(place.key === "aguinaldo" || at(name[0], name[1]) === place, place.label + " is where its name is printed");
        assert.equal(at(place.pin[0], place.pin[1]), place, place.label + "'s marker is on it");
        assert.ok(C.insidePlace(place, ...C.placeMiddle(place)), place.label + "'s name in the 3D view is over it");
    });
    // The south wing, from left to right: nine rooms of one size, each with its marker and its name in the middle.
    const south = C.MAP_PLACES.filter(function (p) { return p.wing === "south"; });
    assert.deepEqual(south.map(function (p) { return p.label; }), ["Lawaaan", "Dao", "Acacia", "Aguinaldo", "Extension", "Daisy", "Cattleya", "Adelfa", "Atis"]);
    south.forEach(function (place, n) {
        const wide = 615 / 9;
        const middle = 432 + (n + 0.5) * wide;
        const box = C.placeBox(place);
        [[box.x, middle - wide / 2], [box.w, wide], [box.y, 478], [box.h, 73], [place.pin[0], middle], [place.pin[1], 496], [place.text[0], middle], [C.placeMiddle(place)[0], middle]]
            .forEach(function (pair) { assert.ok(Math.abs(pair[0] - pair[1]) < 0.001, place.label + ": " + pair); });
    });
    // No two places overlap; only the Guard House stands in another one, the parking area.
    for (let x = 0.5; x < C.MAP_W; x += 4) {
        for (let y = 0.5; y < C.MAP_H; y += 4) {
            const here = C.MAP_PLACES.filter(function (p) { return C.insidePlace(p, x, y); }).map(function (p) { return p.key; }).join();
            assert.ok(!here.includes(",") || here === "guard-house,parking", here + " at " + x + ", " + y);
        }
    }

    // The portal's room records keep their own names; a changed key would lose a room's schedule.
    assert.deepEqual(C.MAP_AREAS.map(function (p) { return p.name; }).sort(), ["Acacia", "Adelfa", "Aguinaldo", "Atis", "Bonifacio",
        "Cattleya", "Computer Laboratory", "Daisy", "Dao", "Durian", "Extension", "Gym", "Industrial", "Lawaan", "Library", "Sci Lab", "TLE Lab"]);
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
    assert.deepEqual(found("office"), ["Guidance Office", "OSA Office"]);
    assert.deepEqual(found("pod"), []);
    // Both spellings, and the names in the school's own list, lead to the same place.
    [["acacia", "Acacia"], ["acaicia", "Acacia"], ["lawaan", "Lawaaan"], ["lawaaan", "Lawaaan"], ["osa", "OSA Office"], ["aguinaldo", "Aguinaldo"], ["agunaldo", "Aguinaldo"], ["parking", "Parking Area"], ["entrance", "Main Entrance"],
        ["sci lab", "Science Lab"], ["computer laboratory", "Computer Lab"], ["registrar", "SAO"], ["cashier", "SAO"], ["sao building", "SAO"]].forEach(function (pair) { assert.deepEqual(found(pair[0]), [pair[1]], pair[0]); });
    assert.deepEqual(found("Bonifacio T.E. Lab"), ["Bonifacio", "TLE Lab"]);
    assert.equal(found("").length, 31);
    assert.deepEqual(found("swimming pool"), []);
});

test("campus map: the building without a name is a building and nothing else", function () {
    const C = require("../src/features/campus-map/campus-places.js");
    assert.equal(C.MAP_UNNAMED.length, 1);
    const building = C.MAP_UNNAMED[0];
    // Nothing to show for it, no place of that key, and a tap on it means none, however near the next marker is.
    assert.deepEqual(Object.keys(building).sort(), ["at", "key", "kind"]);
    assert.equal(C.findPlace(building.key), null);
    const box = C.placeBox(building);
    assert.equal(C.placeAt(box.x + box.w / 2, box.y + box.h / 2, 5, 500), null);
    // It is between the first Restroom and the Industrial Building, behind the Science Lab, with room to walk around it.
    const [restroom, industrial, lab] = ["cr", "industrial", "sci lab"].map(function (key) { return C.placeBox(C.findPlace(key)); });
    const free = [box.x - restroom.x - restroom.w, industrial.x - box.x - box.w, lab.y - box.y - box.h, box.y];
    assert.ok(free.every(function (gap) { return gap > 12; }), "free around it: " + free);
    assert.ok(box.x < lab.x + lab.w && box.x + box.w > lab.x);
});

test("campus places: two Restrooms, each a building of its own", function () {
    global.matchesWords = L.matchesWords;
    const C = require("../src/features/campus-map/campus-places.js");
    const restrooms = C.MAP_PLACES.filter(function (place) { return place.label === "Restroom"; });
    assert.deepEqual(restrooms.map(function (place) { return place.key; }), ["cr", "restroom"]);
    assert.deepEqual(restrooms.map(C.placeBox), [{ x: 401, y: 11, w: 123, h: 73 }, { x: 863, y: 76, w: 171, h: 80 }]);
    // The search finds both, also by the name on the layout, and no two places look the same in it.
    ["restroom", "CR"].forEach(function (typed) { assert.deepEqual(C.findPlaces(typed), restrooms, typed); });
    assert.equal(new Set(C.MAP_PLACES.map(function (place) { return place.label + ", " + place.where; })).size, 31);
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
    const open = B.MAP_STRUCTURES.filter(function (place) { return B.MAP_KINDS[place.kind].open; });
    assert.equal(B.MAP_STRUCTURES.length, C.MAP_PLACES.filter(function (place) { return !place.ground; }).length + C.MAP_UNNAMED.length);

    B.MAP_STRUCTURES.forEach(function (place) {
        const box = C.placeBox(place);
        const faces = B.placeRoofs(place).flatMap(function (part) { return part.faces; });
        faces.forEach(function (face) {
            const middle = [0, 1].map(function (i) { return face.at.reduce(function (sum, corner) { return sum + corner[i]; }, 0) / face.at.length; });
            assert.ok(C.insidePlace(place, middle[0], middle[1]), "the roof of " + place.key + " is over it");
        });
        // The paving around the covered bench is wider than its roof.
        for (let x = box.x + 1.3; x < box.x + box.w && place.key !== "covered-bench"; x += 3) {
            for (let y = box.y + 1.7; y < box.y + box.h; y += 3) {
                assert.ok(!C.insideCorners(C.placeCorners(place), x, y) || faces.some(function (face) { return C.insideCorners(face.at, x, y); }), place.key + " has no roof at " + x + ", " + y);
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
                    assert.ok(clear, "a window of " + place.key + " is in the way of a door");
                });
                return B.mapBetween(side.a, side.b, far / B.mapApart(side.a, side.b));
            });
        });
        assert.equal(doors.length, B.MAP_BUILT[place.key].doors.length, place.key);
        B.MAP_BUILT[place.key].doors.forEach(function (spot) {
            assert.ok(doors.some(function (door) { return B.mapApart(door, spot) < 15; }), place.key + " has a door at " + spot);
        });
    });

    // The Computer Lab and the Faculty: one outline each, with the extension. The Faculty's has a roof of its own.
    ["computer-lab", "faculty"].forEach(function (key) { assert.equal(C.placeOutlines(C.findPlace(key)).length, 1, key); });
    assert.ok(B.placeRoofs(C.findPlace("faculty")).length > 1);
    // The three buildings under one roof: all their parts have the same one and no other, its ridge has one height all along,
    // its sides are flat, and the 3D view does not mark where the next part starts.
    const south = C.MAP_PLACES.filter(function (place) { return place.wing === "south"; });
    [["entrance"], ["computer-lab", "bonifacio", "tle lab", "durian", "sci lab"], south.map(function (place) { return place.key; })].forEach(function (keys) {
        const roofs = B.MAP_ROOFS.filter(function (roof) { return keys.some(function (key) { return roof.over.includes(key); }); });
        assert.deepEqual(roofs.map(function (roof) { return roof.over; }), [keys]);
        assert.ok(roofs[0].seamless || keys.length === 1, keys[0]);
        const faces = B.roofFaces(roofs[0]);
        assert.equal(new Set(faces.flatMap(function (face) { return face.at.map(function (corner) { return corner[2].toFixed(3); }); })).size, 2, keys[0]);
        faces.forEach(function (face) {
            const [a, b] = face.eave;
            const out = B.mapFacing(a, b);
            face.at.forEach(function (corner) {
                const inward = (a[0] - corner[0]) * out[0] + (a[1] - corner[1]) * out[1];
                assert.ok(Math.abs(inward * face.steep - corner[2]) < 0.1, keys[0] + " has a bent roof at " + corner);
            });
        });
    });
    // The rooms of the south wing are built alike: a door in the middle, and doors and windows at the same spots in each.
    const built = south.map(function (place) {
        const spots = B.placeWalls(place).flat().filter(function (side) { return Math.abs(side.out[1]) > 0.5; }).map(function (side) {
            return ["doors", "windows"].map(function (what) {
                return side[what].map(function (far) { return (B.mapBetween(side.a, side.b, [].concat(far)[0] / B.mapApart(side.a, side.b))[0] - C.placeBox(place).x).toFixed(2); });
            });
        });
        return spots.flat(2).join(" ");
    });
    assert.equal(new Set(built).size, 1, built.join(" | "));
    assert.equal(built[0].split(" ")[0], (615 / 18).toFixed(2));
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
        assert.ok(!C.MAP_UNNAMED.some(function (building) { return C.insidePlace(building, tree[0], tree[1]); }), "a tree at " + tree);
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

    // The line around the selected place has the colour and the width of its sample in the legend: both are set once, for all.
    ["--selected", "--selected-line"].forEach(function (name) {
        assert.equal(css.split(name + ":").length, 2, name);
        [".map-outline.is-selected {", ".map-key-selected {"].forEach(function (rule) {
            assert.ok(css.slice(css.indexOf(rule)).split("}")[0].includes("var(" + name + ")"), rule);
        });
    });
    assert.deepEqual(css.split("\n").filter(function (line) { return /selected/.test(line) && /var\(--accent/.test(line) && !line.includes("--selected:"); }), []);
});
