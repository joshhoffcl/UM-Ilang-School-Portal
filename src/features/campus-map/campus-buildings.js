// campus-buildings.js: what is built on each place of the campus map: its roof, as on the official layout and on the
// pictures of the entrance, the Computer Lab, the Faculty and the Guard House, and what stands under it. The flat map
// draws these roofs from above and the 3D view stands the same roofs on walls or posts, so both show the same buildings.
// Where a place is and what it is called is in campus-places.js.
//
// The layout is a view from above. Heights, walls, doors and windows are estimates, for looks only: change them here. One
// map unit is about 10 cm, if a classroom is about 9 metres long.

// How each kind of place is built.
//   walls    their height, up to the roof
//   paint    the walls, the band along their foot, and the doors
//   windows  width, height, height of the sill, and the distance from one to the next
//   door     width and height
//   extra    ribs: sheet metal, awnings: over the windows, piers: between the windows
//   open     a roof on posts, without walls: people walk or sit under it
//   paved    its outline is that of the paving around it, which is wider than its roof
const MAP_KINDS = {
    classroom: { walls: 32, paint: ["#f1e2c4", "#b7794c", "#74482b"], windows: [14, 12, 11, 20], door: [11, 21] },
    laboratory: { walls: 32, paint: ["#e7e8df", "#6d8b90", "#4d6a70"], windows: [16, 11, 12, 22], door: [14, 21] },
    workshop: { walls: 42, paint: ["#cfd2d2", "#7b5a50", "#8f989c"], windows: [15, 7, 31, 20], door: [30, 27], extra: "ribs" },
    library: { walls: 32, paint: ["#ecd9b4", "#8a5a3c", "#5f3a22"], windows: [8, 19, 7, 14], door: [18, 22] },
    faculty: { walls: 32, paint: ["#efdfc3", "#94664a", "#6b4128"], windows: [12, 13, 10, 20], door: [13, 21] },
    office: { walls: 32, paint: ["#f4ead6", "#8f4b45", "#6d3430"], windows: [12, 12, 11, 19], door: [11, 21] },
    canteen: { walls: 32, paint: ["#f6e3a9", "#c26a3a", "#8a4a26"], windows: [19, 13, 9, 25], door: [16, 21], extra: "awnings" },
    clinic: { walls: 32, paint: ["#f7f6f0", "#5fa08a", "#3f7d69"], windows: [11, 11, 12, 19], door: [12, 21] },
    chapel: { walls: 26, paint: ["#faf6ea", "#b9a88a", "#6b4128"], windows: [4, 13, 7, 10], door: [10, 18] },
    gym: { walls: 62, paint: ["#e9e4d8", "#93403a", "#7d3530"], windows: [18, 9, 45, 24], door: [28, 27], extra: "piers" },
    restroom: { walls: 27, paint: ["#dfe8ea", "#6f9aa8", "#54788a"], windows: [9, 4, 16, 15], door: [9, 19] },
    guard_house: { walls: 24, paint: ["#f6f1e4", "#4f6f8f", "#3c566f"], windows: [13, 9, 10, 17], door: [8, 19] },
    building: { walls: 30, paint: ["#eee3cc", "#86705c", "#5d4838"], windows: [12, 11, 12, 18], door: [12, 21] },
    covered_walkway: { walls: 27, open: true },
    covered_seating: { walls: 27, open: true, paved: true },
    parking: {},
    field: {}
};

// What only one place has.
//   doors   spots on its walls, where a path of the layout leads
//   porch   the side (n, e, s, w) where the roof reaches over a corridor along a path, on posts
//   posts   under an open roof: rows of them, as [from, to, how many, height]
//   signs   a cross on the wall beside the clinic's door. units: the lab's coolers. pipes: its air pipes. All spots on walls
//   cross   on top of the roof
const MAP_BUILT = {
    "entrance": { posts: [
        [[41, 508], [125, 508], 3, 27], [[172, 508], [202, 508], 2, 27], [[41, 544], [202, 544], 5, 27], [[41, 580], [202, 580], 5, 27],
        [[111.5, 352], [135, 500], 5, 27], [[136.5, 348], [161.5, 500], 5, 27]
    ] },
    "guard-house": { doors: [[74, 151], [173, 84]] },
    "sao": { doors: [[76, 343], [123, 343]] },
    "computer-lab": { doors: [[340, 222]], units: [[239, 166], [239, 184], [239, 226]] },
    "bonifacio": { doors: [[372, 207], [401, 207]], porch: "s" },
    "tle lab": { doors: [[444, 207], [474, 207]], porch: "s" },
    "durian": { doors: [[517, 207], [547, 207]], porch: "s" },
    "sci lab": { doors: [[601, 207], [568, 127]], pipes: [[634, 122], [634, 130], [634, 160]] },
    "cr": { doors: [[453, 84], [474, 84]] },
    "industrial": { doors: [[708, 99], [756, 99]] },
    "restroom": { doors: [[914, 156], [983, 156]] },
    "library": { doors: [[239, 304]] },
    "faculty": { doors: [[239, 410], [333, 513]] },
    "guidance-office": { doors: [[381, 235]] },
    "pod-office": { doors: [[418, 235]] },
    "canteen": { doors: [[485, 357]] },
    "clinic": { doors: [[447, 467]], signs: [[447, 449]] },
    "chapel": { doors: [[384, 522]], cross: true },
    "covered-bench": { posts: [[[963, 211], [963, 328], 4, 27], [[1027, 211], [1027, 328], 4, 27]] },
    "gym": { doors: [[1081, 226], [1171, 381]] },
    "building-1": { doors: [[598, 72]] }
};
// The rooms of the south wing are all the same: a door in the middle of each, to the corridor along the path.
const MAP_SOUTH_ROOMS = MAP_PLACES.filter(function (place) { return place.wing === "south"; });
MAP_SOUTH_ROOMS.forEach(function (room) { MAP_BUILT[room.key] = { doors: [[room.pin[0], MAP_WINGS.south.y]], porch: "n" }; });

// Everything with a roof: the places that are not open ground, and the buildings without a name.
const MAP_STRUCTURES = MAP_PLACES.filter(function (place) { return !place.ground; }).concat(MAP_UNNAMED);

const MAP_PITCH = 0.55;   // how much a roof rises for each unit inward
const MAP_EAVES = 4;      // how far a roof reaches out over the walls
const MAP_PORCH = 14;     // and over a corridor

// Every roof on the layout. Some are over several places, which each have the part above them; some places have several.
//   over    the places under it
//   at      two opposite corners, or all four clockwise from the top left
//   along   the way its ridge runs, x or y
//   hip     how far in from its ends the ridge starts. Without it, half the roof's depth: then all sides are equally steep
//   rise    the height of the ridge above the eaves, when it does not follow from MAP_PITCH
//   ridge, to    one roof that turns corners, over a building of any shape: at is its outline, ridge the points of its
//           ridge, which has one height all along, and to: which of these the line up from each corner leads to
//   seamless   the 3D view does not mark on it where the next place starts
//   metal   smooth, without tiles
//   eaves, peak    instead of a ridge: sides that rise from these corners to one point
//   front, back, tip, low    instead of a ridge: a small roof that sticks out of a larger one. front: its two front
//           corners, back: how far they reach back at the same height, tip: where its ridge runs into the larger roof,
//           low: the height of the front corners
const MAP_ROOFS = [
    // The entrance: one roof over its wide part and the slanted passage to the SAO, whose ridges meet.
    { over: ["entrance"], at: findPlace("entrance").at, ridge: [[77, 544], [155.5, 544], [166, 544], [126.1, 362.8]], to: [0, 1, 3, 3, 1, 2, 2, 0], rise: 12 },
    { over: ["guard-house"], at: [[37, 132], [74, 170]], along: "x", rise: 13 },
    { over: ["guard-house"], at: [[173, 68], [200, 96]], along: "x", rise: 11 },
    { over: ["sao"], at: [[36, 278], [147, 343]], along: "x" },
    // One roof from the Computer Lab with its extension to the Science Lab.
    { over: ["computer-lab", "bonifacio", "tle lab", "durian", "sci lab"], at: [[239, 143], [568, 143], [568, 94], [634, 94], [634, 207], [340, 207], [340, 248], [239, 248]],
        ridge: [[289.5, 216], [289.5, 175], [601, 175], [601, 127]], to: [1, 2, 3, 3, 2, 1, 0, 0], rise: 32 * MAP_PITCH, seamless: true },
    { over: ["cr"], at: [[401, 11], [524, 84]], along: "x" },
    { over: ["building-1"], at: [[548, 14], [648, 72]], along: "x" },
    { over: ["industrial"], at: [[672, 27], [817, 99]], along: "x", hip: 17, rise: 15, metal: true },
    { over: ["restroom"], at: [[863, 76], [1034, 156]], along: "x" },
    { over: ["library", "faculty"], at: [[239, 248], [350, 458]], along: "y", hip: 33 },
    { over: ["library"], front: [[246, 295], [246, 338]], tip: [285, 316.5], low: 7 * MAP_PITCH, rise: 46 * MAP_PITCH },
    { over: ["library"], front: [[343, 338], [343, 295]], tip: [304, 316.5], low: 7 * MAP_PITCH, rise: 46 * MAP_PITCH },
    { over: ["faculty"], front: [[246, 374], [246, 417]], tip: [285, 395.5], low: 7 * MAP_PITCH, rise: 46 * MAP_PITCH },
    { over: ["faculty"], front: [[343, 417], [343, 374]], tip: [304, 395.5], low: 7 * MAP_PITCH, rise: 46 * MAP_PITCH },
    // The Faculty's extension.
    { over: ["faculty"], at: [[239, 458], [352, 513]], along: "x", hip: 20 },
    { over: ["guidance-office", "pod-office", "canteen", "clinic"], at: [[352, 235], [447, 478]], along: "y", hip: 35 },
    // The canteen's round wing, up to a point on the slope of the roof behind it.
    { over: ["canteen"], eaves: [[447, 288], [485, 314], [485, 400], [447, 427]], peak: [409, 357], rise: 38 * MAP_PITCH },
    { over: ["chapel"], at: [[363, 483], [406, 515]], along: "x", rise: 14 },
    { over: ["chapel"], front: [[374, 522], [394, 522]], back: 7, tip: [384, 506], low: 0, rise: 8 },
    { over: ["covered-bench"], at: [[959, 207], [1031, 332]], along: "y", rise: 17 },
    { over: ["gym"], at: [[1081, 71], [1262, 381]], along: "y", hip: 79, rise: 38 },
    // One roof over the nine rooms of the south wing.
    { over: MAP_SOUTH_ROOMS.map(function (room) { return room.key; }), at: [[432, 478], [1047, 551]], along: "x", seamless: true }
];

// How a place is built: what its kind has, and what only it has.
function mapBuilt(place) {
    return Object.assign({}, MAP_KINDS[place.kind], MAP_BUILT[place.key]);
}

// A spot between two others, k of the way: map points, with or without a height.
function mapBetween(a, b, k) {
    return a.map(function (from, i) { return from + (b[i] - from) * k; });
}

function mapApart(a, b) {
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

// A roof's sloping sides, clockwise. at: the corners as [x, y, height above the eaves]. eave: two points along the lower
// edge, clockwise, for the way it faces and its tiles run. steep: how much it rises for each unit inward.
function roofFaces(roof) {
    // The side that rises from the edge a to b up to these points.
    const slope = function (a, b, tops) {
        const across = Math.abs((b[0] - a[0]) * (a[1] - tops[0][1]) - (a[0] - tops[0][0]) * (b[1] - a[1])) / mapApart(a, b);
        return { at: [a.concat(0), b.concat(0)].concat(tops.map(function (top) { return top.concat(roof.rise); })), eave: [a, b], steep: roof.rise / across };
    };
    if (roof.peak) {
        return roof.eaves.slice(1).map(function (b, i) { return slope(roof.eaves[i], b, [roof.peak]); });
    }
    if (roof.ridge) {
        return roof.at.map(function (a, i) {
            const next = (i + 1) % roof.at.length;
            const [from, to] = [roof.ridge[roof.to[next]], roof.ridge[roof.to[i]]];
            // Every point of the ridge on the way from the one to the other, which may be the same.
            const tops = roof.ridge.filter(function (point) { return mapApart(from, point) + mapApart(point, to) < mapApart(from, to) + 0.01; })
                .sort(function (p, q) { return mapApart(from, p) - mapApart(from, q); });
            return slope(a, roof.at[next], tops);
        });
    }
    if (roof.front) {
        const [a, b] = roof.front;
        const middle = mapBetween(a, b, 0.5);
        const inward = [(roof.tip[0] - middle[0]) / mapApart(middle, roof.tip), (roof.tip[1] - middle[1]) / mapApart(middle, roof.tip)];
        const behind = function (corner, far) { return [corner[0] + inward[0] * far, corner[1] + inward[1] * far]; };
        const ridge = [middle.concat(roof.rise), roof.tip.concat(roof.rise)];
        const steep = (roof.rise - roof.low) / mapApart(a, middle);
        const left = [a].concat(roof.back ? [behind(a, roof.back)] : []).map(function (corner) { return corner.concat(roof.low); });
        const right = (roof.back ? [behind(b, roof.back)] : []).concat([b]).map(function (corner) { return corner.concat(roof.low); });
        return [
            { at: left.concat([ridge[1], ridge[0]]), eave: [a, behind(a, roof.back || 1)], steep: steep },
            { at: ridge.concat(right), eave: [behind(b, roof.back || 1), b], steep: steep }
        ];
    }

    const [nw, ne, se, sw] = placeCorners(roof);
    const x = roof.along === "x";
    const ends = x ? [mapBetween(nw, sw, 0.5), mapBetween(ne, se, 0.5)] : [mapBetween(nw, ne, 0.5), mapBetween(sw, se, 0.5)];
    const length = mapApart(ends[0], ends[1]);
    const half = (x ? mapApart(nw, sw) : mapApart(nw, ne)) / 2;
    const hip = Math.min(roof.hip || half, length / 2);
    const rise = roof.rise || half * MAP_PITCH;
    const from = mapBetween(ends[0], ends[1], hip / length).concat(rise);
    const to = mapBetween(ends[0], ends[1], 1 - hip / length).concat(rise);
    const side = function (a, b, top) {
        return { at: [a.concat(0), b.concat(0)].concat(top), eave: [a, b], steep: rise / (top.length > 1 ? half : hip) };
    };
    return x ? [side(nw, ne, [to, from]), side(ne, se, [to]), side(se, sw, [from, to]), side(sw, nw, [from])]
        : [side(nw, ne, [from]), side(ne, se, [to, from]), side(se, sw, [to]), side(sw, nw, [from, to])];
}

// Whether a line of a roof is a valley: the line up from an inner corner of its outline.
function roofValley(roof, line) {
    return Boolean(roof.ridge) && roof.at.some(function (corner, i) {
        const last = roof.at[(i + roof.at.length - 1) % roof.at.length];
        const next = roof.at[(i + 1) % roof.at.length];
        const inner = (corner[0] - last[0]) * (next[1] - corner[1]) - (corner[1] - last[1]) * (next[0] - corner[0]) < 0;
        return inner && line.some(function (end) { return mapApart(end, corner) < 0.01; });
    });
}

// The lines where the sides of a roof meet, each once. The lower edges are not among them.
function roofRidges(faces) {
    const seen = new Set();
    return faces.flatMap(function (face) {
        return face.at.map(function (corner, i) { return [corner, face.at[(i + 1) % face.at.length]]; });
    }).filter(function (line) {
        const name = line.map(function (end) { return end.slice(0, 2).map(function (n) { return Math.round(n * 10); }).join(); }).sort().join(" ");
        const wanted = !seen.has(name) && line.some(function (end) { return end[2] > 0.01; });
        seen.add(name);
        return wanted;
    });
}

// The part of a flat side, or of a line, that is over a box: each border of the box in turn cuts off what is beyond it.
function clipToBox(corners, box) {
    return [[0, box.x, 1], [0, box.x + box.w, -1], [1, box.y, 1], [1, box.y + box.h, -1]].reduce(function (kept, border) {
        const beyond = function (corner) { return (corner[border[0]] - border[1]) * border[2]; };
        return kept.flatMap(function (corner, i) {
            const next = kept[(i + 1) % kept.length];
            const here = beyond(corner);
            const there = beyond(next);
            const cut = here < -0.001 && there > 0.001 || here > 0.001 && there < -0.001 ? [mapBetween(corner, next, here / (here - there))] : [];
            return (here >= -0.001 ? [corner] : []).concat(cut);
        });
    }, corners);
}

function mapArea(corners) {
    return Math.abs(corners.reduce(function (sum, a, i) {
        const b = corners[(i + 1) % corners.length];
        return sum + a[0] * b[1] - b[0] * a[1];
    }, 0)) / 2;
}

// The way a side of a building or a roof faces, from its two ends in clockwise order: one unit long.
function mapFacing(a, b) {
    return [(b[1] - a[1]) / mapApart(a, b), (a[0] - b[0]) / mapApart(a, b)];
}

// The roofs over one place, in the order they are drawn. faces: as roofFaces gives them, without what is over the place
// next door, and with edge: the part of the lower edge that is over this place and ends in the open, if any. ridges: the
// lines where they meet, with a row of tiles on top, so without the valleys. cuts: the lines where the roof runs on over the
// next place.
function placeRoofs(place) {
    const box = placeBox(place);
    const parts = MAP_ROOFS.filter(function (roof) { return roof.over.includes(place.key); }).map(function (roof) {
        const whole = roofFaces(roof);
        const ridges = roofRidges(whole).filter(function (line) { return !roofValley(roof, line); });
        if (roof.over.length === 1) {
            return { roof: roof, faces: whole, ridges: ridges, cuts: [] };
        }
        const faces = whole.map(function (face) { return Object.assign({}, face, { at: clipToBox(face.at, box) }); })
            .filter(function (face) { return face.at.length > 2 && mapArea(face.at) > 1; });
        const onBorder = function (line) {
            return [[0, box.x], [0, box.x + box.w], [1, box.y], [1, box.y + box.h]].some(function (border) {
                return line.every(function (end) { return Math.abs(end[border[0]] - border[1]) < 0.01; });
            });
        };
        return {
            roof: roof,
            faces: faces,
            ridges: ridges.map(function (line) { return clipToBox(line, box).slice(0, 2); })
                .filter(function (line) { return line.length === 2 && mapApart(line[0], line[1]) > 0.5; }),
            cuts: roofRidges(faces).filter(function (line) { return onBorder(line) && Math.abs(line[0][2] - line[1][2]) > 0.01; })
        };
    });
    parts.forEach(function (part) {
        part.faces.forEach(function (face) {
            const out = mapFacing(face.eave[0], face.eave[1]);
            const [a, b] = part.roof.over.length > 1 ? clipToBox(face.eave, box) : face.eave;
            // Where another roof starts right behind it, there is no edge. A dormer's lower edge lies on the roof.
            const open = b && mapApart(a, b) > 2 && [0.1, 0.5, 0.9].some(function (k) {
                const spot = mapBetween(a, b, k);
                return !MAP_ROOFS.some(function (other) {
                    return other !== part.roof && other.at && insideCorners(placeCorners(other), spot[0] + out[0] * 3, spot[1] + out[1] * 3);
                });
            });
            face.edge = open ? [a, b] : null;
        });
    });
    return parts;
}

// An outline with each of its sides moved inward by its own distance.
function insetCorners(corners, by) {
    const inward = corners.map(function (a, i) { return mapFacing(corners[(i + 1) % corners.length], a); });
    return corners.map(function (corner, i) {
        const last = (i + corners.length - 1) % corners.length;
        const [a, b] = [inward[last], inward[i]];
        const turn = a[0] * b[1] - a[1] * b[0];
        return Math.abs(turn) < 0.001 ? [corner[0] + b[0] * by[i], corner[1] + b[1] * by[i]]
            : [corner[0] + (by[last] * b[1] - by[i] * a[1]) / turn, corner[1] + (a[0] * by[i] - b[0] * by[last]) / turn];
    });
}

// Whether a building with walls stands at this point.
function mapWalledAt(x, y) {
    return MAP_PLACES.some(function (place) { return MAP_KINDS[place.kind].walls && !MAP_KINDS[place.kind].open && insidePlace(place, x, y); });
}

// The windows along a wall this long, as [how far along, how wide]: evenly spread over what the doors leave free.
function mapWindows(length, doors, built) {
    const [wide, , sill, pitch] = built.windows;
    const [doorWide, doorHigh] = built.door;
    // Windows that are higher than the doors and their canopies go on over them.
    const taken = sill >= doorHigh + 4 ? [] : doors.slice().sort(function (a, b) { return a - b; });
    return [0].concat(taken.map(function (far) { return far + doorWide / 2 + 1.5; })).flatMap(function (from, i) {
        const free = (i < taken.length ? taken[i] - doorWide / 2 - 1.5 : length) - from;
        const count = Math.max(1, Math.floor(free / pitch));
        const fits = Math.min(wide, free / count - 5);
        return fits < 4 ? [] : Array.from({ length: count }, function (_, n) { return [from + free * (n + 0.5) / count, fits]; });
    });
}

// The walls of a place, one closed outline for each of its buildings. The roof reaches out over them, but not where the
// next building starts: there they stand against each other. Each side of an outline has its ends a and b, the way it faces
// (out), whether another building stands against it (joined) or a corridor runs along it (porch), and what is on it, as
// distances from a: doors, windows (mapWindows), units, pipes and signs. bay: the stretch its windows and the posts of its
// corridor are spread over, as [from, how long]: the wall, but along a wing the whole length of the room. The wall of the
// last room is a little shorter, and this way everything on it still stands where it does in the other rooms.
function placeWalls(place) {
    const built = mapBuilt(place);
    const outlines = placeOutlines(place).map(function (corners) {
        const sides = corners.map(function (a, i) {
            const b = corners[(i + 1) % corners.length];
            const out = mapFacing(a, b);
            const joined = [0.1, 0.3, 0.5, 0.7, 0.9].filter(function (k) {
                const spot = mapBetween(a, b, k);
                return mapWalledAt(spot[0] + out[0] * 5, spot[1] + out[1] * 5);
            }).length > 3;
            const faces = Math.abs(out[0]) > Math.abs(out[1]) ? (out[0] > 0 ? "e" : "w") : (out[1] > 0 ? "s" : "n");
            return { out: out, joined: joined, porch: faces === built.porch, inset: joined ? 0.1 : faces === built.porch ? MAP_PORCH : MAP_EAVES };
        });
        const walls = insetCorners(corners, sides.map(function (side) { return side.inset; }));
        return sides.map(function (side, i) {
            const next = (i + 1) % sides.length;
            const last = sides[(i + sides.length - 1) % sides.length];
            const inRow = place.wing && (last.joined || sides[next].joined);
            const bay = inRow ? [-last.inset, mapApart(corners[i], corners[next])] : [0, mapApart(walls[i], walls[next])];
            return Object.assign(side, { a: walls[i], b: walls[next], bay: bay });
        });
    });

    const free = outlines.flat().filter(function (side) { return !side.joined; });
    // How far along a side a spot is, and how far away from it.
    const along = function (side, spot) {
        const from = [spot[0] - side.a[0], spot[1] - side.a[1]];
        const length = mapApart(side.a, side.b);
        const far = Math.min(length, Math.max(0, from[1] * side.out[0] - from[0] * side.out[1]));
        return { far: far, away: mapApart(spot, mapBetween(side.a, side.b, far / length)) };
    };
    ["doors", "units", "pipes", "signs"].forEach(function (what) {
        free.forEach(function (side) { side[what] = []; });
        (built[what] || []).forEach(function (spot) {
            const nearest = free.reduce(function (best, side) { return along(side, spot).away < along(best, spot).away ? side : best; });
            nearest[what].push(along(nearest, spot).far);
        });
    });
    free.forEach(function (side) {
        const [from, length] = side.bay;
        side.windows = mapWindows(length, side.doors.concat(side.signs).map(function (far) { return far - from; }), built)
            .map(function (window) { return [window[0] + from, window[1]]; });
    });
    return outlines;
}

if (typeof module !== "undefined") {
    module.exports = { MAP_KINDS, MAP_BUILT, MAP_STRUCTURES, MAP_ROOFS, mapBuilt, mapBetween, mapApart, mapFacing, roofFaces, mapArea, placeRoofs, placeWalls };
}
