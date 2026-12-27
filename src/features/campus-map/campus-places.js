// campus-places.js: every place named on the official campus layout, and where it is. The flat map, the 3D view and the
// search all read this one list, so a place is never in two different spots; tests/campus-map.test.js checks it (in Node the
// same names are exported). What the buildings look like is in campus-buildings.js, and the ground and the trees around
// them in campus-scenery.js.
//
// Positions are pixels of the picture in "UM campus layout.pdf" (1315 by 736), traced by eye: this is an illustrated map,
// not GPS.
//
// key    the place's one id. For a room it also finds the record: letters and numbers that only this room's name has
//        (areaRoom in campus-map.js), so it must not change
// label  the name shown. also: another spelling people may search for, or what is inside
// where  only for places with the same name: tells them apart in the search, in the details and for screen readers
// kind   what it is, which decides how it is built (MAP_KINDS in campus-buildings.js)
// at     its outline: two opposite corners, or every corner clockwise from the top left. An extension belongs to the
//        outline of its building, so the two are always one place
// twin   the outline of a second, separate building with the same name
// pin    where its marker goes
// text   where its name is written: the middle of it, and the size of the letters
// middle   the point its name stands over in the 3D view, when that is not the middle of its outline (placeMiddle)
// wing   only for a room in a wing (MAP_WINGS)
// name, building   only for rooms, as in the portal's room records
// offices   only for a building with offices that open and close: its name in their records (campus-offices.js)
// ground   open ground: nothing is built there
const MAP_W = 1315;
const MAP_H = 736;

// The wings are rows of rooms: where each starts, its size, how many rooms share its length equally, and the size of the
// letters. The south wing is a building of its own, the north wing the middle of one.
const MAP_WINGS = {
    north: { x: 349, y: 143, w: 219, h: 64, rooms: 3, size: 10.5 },
    south: { x: 432, y: 478, w: 615, h: 73, rooms: 9, size: 10.5 }
};

// A room in a wing, n counted from the left: its outline, its marker and the spot for its name.
function wingRoom(name, n) {
    const wing = MAP_WINGS[name];
    const wide = wing.w / wing.rooms;
    const x = wing.x + n * wide;
    const middle = x + wide / 2;
    return { wing: name, at: [[x, wing.y], [x + wide, wing.y + wing.h]], pin: [middle, wing.y + 18], text: [middle, wing.y + wing.h * 0.66, wing.size] };
}

const MAP_PLACES = [
    // The wide roof from the street gate to the driveway, and the slanted one from there to the SAO: a passage without walls.
    { key: "entrance", label: "Main Entrance", kind: "covered_walkway", at: [[37, 504], [132.1, 504], [107, 349], [140, 344], [166, 504], [206, 504], [206, 584], [37, 584]], pin: [121, 540], text: [121, 566, 14.5], middle: [121.5, 544] },
    // Its name is printed on the first; the picture of the Guard House shows the second. Listed before the parking area,
    // because it stands inside it.
    { key: "guard-house", label: "Guard House", kind: "guard_house", at: [[37, 132], [74, 170]], twin: [[173, 68], [200, 96]], pin: [55.5, 137], text: [55.5, 156, 8.5] },
    { key: "parking", label: "Parking Area", kind: "parking", at: [[35, 70], [178, 277]], pin: [50, 87], text: [112, 87, 14], ground: true },
    { key: "sao", label: "SAO", kind: "office", at: [[36, 278], [147, 343]], pin: [91.5, 297], text: [91.5, 325, 24], offices: "SAO Building", also: "SAO Building Registrar Cashier" },
    { key: "computer-lab", label: "Computer Lab", kind: "laboratory", at: [[239, 143], [349, 143], [349, 207], [340, 207], [340, 248], [239, 248]], pin: [292, 162], text: [292, 195, 15], name: "Computer Laboratory", building: "North Wing" },
    { key: "bonifacio", label: "Bonifacio", kind: "classroom", ...wingRoom("north", 0), name: "Bonifacio", building: "North Wing", also: "Bonifacio T.E. Lab" },
    { key: "tle lab", label: "TLE Lab", kind: "laboratory", ...wingRoom("north", 1), name: "TLE Lab", building: "North Wing", also: "Bonifacio T.E. Lab" },
    { key: "durian", label: "Durian", kind: "classroom", ...wingRoom("north", 2), name: "Durian", building: "North Wing" },
    { key: "sci lab", label: "Science Lab", kind: "laboratory", at: [[568, 94], [634, 207]], pin: [601, 126], text: [601, 157, 12.5], name: "Sci Lab", building: "North Wing" },
    // Printed as CR on the layout. The two Restrooms are separate buildings.
    { key: "cr", label: "Restroom", where: "Near the Science Lab", kind: "restroom", at: [[401, 11], [524, 84]], pin: [462.5, 32], text: [462.5, 62, 18], also: "CR" },
    { key: "industrial", label: "Industrial Building", kind: "workshop", at: [[672, 27], [817, 99]], pin: [744.5, 43], text: [744.5, 75, 15], name: "Industrial", building: "Industrial Building" },
    { key: "restroom", label: "Restroom", where: "Near the Gym", kind: "restroom", at: [[863, 76], [1034, 156]], pin: [948.5, 98], text: [948.5, 132, 25], also: "CR" },
    { key: "library", label: "Library", kind: "library", at: [[239, 248], [350, 361]], pin: [294.5, 288], text: [294.5, 321, 21], name: "Library", building: "Library" },
    { key: "faculty", label: "Faculty", kind: "faculty", at: [[239, 361], [350, 361], [350, 458], [352, 458], [352, 513], [239, 513]], pin: [294.5, 414], text: [294.5, 447, 21] },
    // Two small offices side by side: in the 3D view each name stands over the outer half of its own, so that both can be read.
    { key: "guidance-office", label: "Guidance Office", kind: "office", at: [[352, 235], [399.5, 280]], pin: [376, 237], text: [376, 260, 8], middle: [364, 257.5] },
    { key: "pod-office", label: "OSA Office", kind: "office", at: [[399.5, 235], [447, 280]], pin: [423, 237], text: [423, 260, 8], middle: [435, 257.5] },
    { key: "canteen", label: "Canteen", kind: "canteen", at: [[352, 280], [447, 280], [447, 288], [485, 314], [485, 400], [447, 427], [447, 430], [352, 430]], pin: [412, 334], text: [412, 370, 19] },
    { key: "clinic", label: "Clinic", kind: "clinic", at: [[352, 430], [447, 478]], pin: [399.5, 442], text: [399.5, 464, 14] },
    { key: "chapel", label: "Chapel", kind: "chapel", at: [[363, 483], [406, 483], [406, 515], [394, 515], [394, 522], [374, 522], [374, 515], [363, 515]], pin: [384.5, 487], text: [384.5, 506, 9] },
    { key: "field", label: "Field", kind: "field", at: [[450, 238], [650, 238], [650, 113], [751, 113], [751, 101], [862, 101], [862, 192], [947, 192], [947, 347], [1047, 347], [1047, 457], [448, 457], [448, 428], [486, 402], [486, 313], [448, 287]], pin: [733, 290], text: [733, 336, 42], ground: true },
    { key: "covered-bench", label: "Covered Bench", kind: "covered_seating", at: [[947, 193], [1047, 347]], pin: [995, 241], text: [995, 275, 12.5] },
    { key: "gym", label: "Gym", kind: "gym", at: [[1081, 71], [1262, 381]], pin: [1171.5, 182], text: [1171.5, 232, 46], name: "Gym", building: "Gym" },
    // The south wing: one long building with nine rooms.
    { key: "lawaan", label: "Lawaaan", kind: "classroom", ...wingRoom("south", 0), name: "Lawaan", building: "Southwest Wing" },
    { key: "dao", label: "Dao", kind: "classroom", ...wingRoom("south", 1), name: "Dao", building: "Southwest Wing" },
    { key: "acacia", label: "Acacia", kind: "classroom", ...wingRoom("south", 2), name: "Acacia", building: "Southwest Wing", also: "Acaicia" },
    { key: "aguinaldo", label: "Aguinaldo", kind: "classroom", ...wingRoom("south", 3), name: "Aguinaldo", building: "Southwest Wing", also: "Agunaldo" },
    { key: "extension", label: "Extension", kind: "classroom", ...wingRoom("south", 4), name: "Extension", building: "Southwest Wing" },
    { key: "daisy", label: "Daisy", kind: "classroom", ...wingRoom("south", 5), name: "Daisy", building: "Southeast Wing" },
    { key: "cattleya", label: "Cattleya", kind: "classroom", ...wingRoom("south", 6), name: "Cattleya", building: "Southeast Wing" },
    { key: "adelfa", label: "Adelfa", kind: "classroom", ...wingRoom("south", 7), name: "Adelfa", building: "Southeast Wing" },
    { key: "atis", label: "Atis", kind: "classroom", ...wingRoom("south", 8), name: "Atis", building: "Southeast Wing" }
];

// Buildings without a name. Both maps draw them, but they are not places: they have no marker, name, details or record, the
// search does not know them, and they cannot be selected. The key is only for the code.
const MAP_UNNAMED = [
    { key: "building-1", kind: "building", at: [[548, 14], [648, 72]] }
];

// The rooms among the places: those with a status and a schedule.
const MAP_AREAS = MAP_PLACES.filter(function (place) { return place.building; });

function findPlace(key) {
    return MAP_PLACES.find(function (place) { return place.key === key; }) || null;
}

// Places matching what was typed (name shown, room name, building or other spelling), A to Z.
function findPlaces(typed) {
    return MAP_PLACES.filter(function (place) {
        return matchesWords([place.label, place.name, place.building, place.also].join(" "), typed);
    }).sort(function (a, b) { return a.label.localeCompare(b.label); });
}

// The corners of an outline in order, as [x, y].
function placeCorners(shape) {
    const a = shape.at[0];
    const b = shape.at[1];
    return shape.at.length > 2 ? shape.at : [a, [b[0], a[1]], b, [a[0], b[1]]];
}

// Every outline of a place: one, or two for a place with a twin.
function placeOutlines(place) {
    return [place.at].concat(place.twin ? [place.twin] : []).map(function (at) { return placeCorners({ at: at }); });
}

// The rectangle around a place.
function placeBox(place) {
    const xs = place.at.map(function (corner) { return corner[0]; });
    const ys = place.at.map(function (corner) { return corner[1]; });
    const x = Math.min.apply(null, xs);
    const y = Math.min.apply(null, ys);
    return { x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y };
}

// The point of a place that its name stands over in the 3D view.
function placeMiddle(place) {
    const box = placeBox(place);
    return place.middle || [box.x + box.w / 2, box.y + box.h / 2];
}

// Whether a point is inside an outline: a line drawn from it to the right crosses the outline an odd number of times.
function insideCorners(corners, x, y) {
    return corners.filter(function (a, i) {
        const b = corners[(i + 1) % corners.length];
        return (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0];
    }).length % 2 === 1;
}

function insidePlace(place, x, y) {
    return placeOutlines(place).some(function (corners) { return insideCorners(corners, x, y); });
}

// The place meant by a tap at this point, or null: a marker that was hit (within disc), then the place under the
// point, then the nearest marker within reach, so small markers are easy to tap. A building without a name is no place, so
// a tap on it means none. All in map units.
function placeAt(x, y, disc, reach) {
    const away = function (place) { return Math.hypot(place.pin[0] - x, place.pin[1] - y); };
    const nearest = MAP_PLACES.reduce(function (best, place) { return away(place) < away(best) ? place : best; });
    if (away(nearest) <= disc) {
        return nearest;
    }
    const under = MAP_PLACES.concat(MAP_UNNAMED).find(function (place) { return insidePlace(place, x, y); });
    return under ? findPlace(under.key) : away(nearest) <= reach ? nearest : null;
}

if (typeof module !== "undefined") {
    module.exports = { MAP_W, MAP_H, MAP_WINGS, MAP_PLACES, MAP_UNNAMED, MAP_AREAS, findPlace, findPlaces, placeBox, placeCorners, placeOutlines, placeMiddle, insideCorners, insidePlace, placeAt };
}
