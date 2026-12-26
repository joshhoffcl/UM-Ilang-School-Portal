// campus-places.js: every place named on the official campus layout, and where it is. The flat map, the 3D view and the
// search all read this list; tests/logic.test.js checks it (in Node the same names are exported).
//
// Positions are pixels of the picture in "UM campus layout.pdf" (1315 by 736), measured by eye from the printed names:
// this is an illustrated map, not GPS.
//
// label  the printed name, letter for letter ("Acaicia", "Agunaldo"); only the capitals differ
// at     its outline: two opposite corners, or every corner. No border is printed between names that share a roof, so
//        that roof is split halfway between them
// pin    where its marker goes
// text   where its name is written: the middle of it, the size of the letters, and a turn in degrees if it is not level
// name, building   only for rooms, as in the portal's room records. key is that name in lowercase and finds the record
//        (areaRoom in campus-map.js), so it must not change
// also   another spelling people may search for
// ground  open ground: the 3D view raises nothing there
const MAP_W = 1315;
const MAP_H = 736;

const MAP_PLACES = [
    { key: "entrance", label: "Entrance", at: [[17, 463], [52, 612]], pin: [26, 482], text: [26.5, 550, 13, 90], ground: true },
    // Listed before Parking because it stands inside it.
    { key: "guard-house", label: "Guard House", at: [[37, 132], [74, 170]], pin: [55, 136], text: [55.5, 156, 9] },
    { key: "parking", label: "Parking", at: [[35, 70], [178, 277]], pin: [52, 87], text: [108, 87, 17], also: "Parking Area", ground: true },
    { key: "sao", label: "SAO", at: [[36, 278], [147, 343]], pin: [91, 296], text: [91.5, 325, 24] },
    { key: "computer-lab", label: "Computer Lab", at: [[239, 144], [349, 201]], pin: [294, 157], text: [294, 187, 13] },
    { key: "bonifacio", label: "Bonifacio", at: [[349, 143], [417, 207]], pin: [383, 159], text: [383, 191, 11], name: "Bonifacio", building: "North Wing", also: "Bonifacio T.E. Lab" },
    { key: "tle lab", label: "TLE Lab", at: [[417, 143], [489, 207]], pin: [453, 159], text: [453, 191, 12], name: "TLE Lab", building: "North Wing", also: "Bonifacio T.E. Lab" },
    { key: "durian", label: "Durian", at: [[489, 143], [568, 207]], pin: [528, 159], text: [528, 191, 13], name: "Durian", building: "North Wing" },
    { key: "sci lab", label: "Science Lab", at: [[568, 94], [634, 207]], pin: [601, 124], text: [601, 156, 14], name: "Sci Lab", building: "North Wing" },
    { key: "cr", label: "CR", at: [[401, 11], [524, 84]], pin: [462, 31], text: [462, 63, 26] },
    { key: "industrial", label: "Industrial Building", at: [[672, 27], [817, 99]], pin: [744, 44], text: [744.5, 79, 15], name: "Industrial", building: "Industrial Building" },
    { key: "restroom", label: "Restroom", at: [[863, 76], [1034, 156]], pin: [948, 97], text: [948.5, 133, 27] },
    { key: "library", label: "Library", at: [[239, 248], [351, 361]], pin: [295, 280], text: [295, 319, 23], name: "Library", building: "Library" },
    { key: "faculty", label: "Faculty", at: [[239, 361], [351, 458]], pin: [295, 392], text: [295, 427, 23] },
    { key: "guidance-office", label: "Guidance Office", at: [[351, 235], [399, 280]], pin: [375, 237], text: [375, 260, 8.5] },
    { key: "pod-office", label: "POD Office", at: [[399, 235], [447, 280]], pin: [423, 237], text: [423, 260, 8.5] },
    { key: "canteen", label: "Canteen", at: [[351, 280], [447, 280], [447, 288], [485, 314], [485, 400], [447, 427], [447, 430], [351, 430]], pin: [407, 334], text: [410, 374, 20] },
    { key: "clinic", label: "Clinic", at: [[351, 430], [447, 478]], pin: [399, 442], text: [399, 464, 15] },
    { key: "chapel", label: "Chapel", at: [[363, 483], [406, 522]], pin: [384, 488], text: [384.5, 507, 9.5] },
    { key: "field", label: "Field", at: [[450, 238], [650, 238], [650, 113], [751, 113], [751, 101], [862, 101], [862, 192], [947, 192], [947, 347], [1047, 347], [1047, 457], [448, 457], [448, 428], [486, 402], [486, 313], [448, 287]], pin: [726, 306], text: [726, 356, 40], ground: true },
    { key: "covered-bench", label: "Covered Bench", at: [[947, 193], [1047, 347]], pin: [995, 238], text: [995, 274, 13] },
    { key: "gym", label: "Gym", at: [[1081, 71], [1262, 381]], pin: [1171, 180], text: [1171.5, 234, 46], name: "Gym", building: "Gym" },
    { key: "lawaan", label: "Lawaan", at: [[432, 478], [528, 551]], pin: [480, 496], text: [480, 531, 14], name: "Lawaan", building: "Southwest Wing" },
    { key: "dao", label: "Dao", at: [[528, 478], [581, 551]], pin: [554, 496], text: [554.5, 531, 14], name: "Dao", building: "Southwest Wing" },
    { key: "acacia", label: "Acaicia", at: [[581, 478], [672, 551]], pin: [626, 496], text: [626.5, 531, 14], name: "Acacia", building: "Southwest Wing" },
    { key: "aguinaldo", label: "Agunaldo", at: [[672, 478], [801, 551]], pin: [736, 496], text: [736.5, 531, 14], name: "Aguinaldo", building: "Southwest Wing" },
    { key: "daisy", label: "Daisy", at: [[801, 478], [857, 551]], pin: [829, 496], text: [829, 531, 13], name: "Daisy", building: "Southeast Wing" },
    { key: "cattleya", label: "Cattleya", at: [[857, 478], [923, 551]], pin: [890, 496], text: [890, 531, 11.5], name: "Cattleya", building: "Southeast Wing" },
    { key: "adelfa", label: "Adelfa", at: [[923, 478], [981, 551]], pin: [952, 496], text: [952, 531, 12], name: "Adelfa", building: "Southeast Wing" },
    { key: "atis", label: "Atis", at: [[981, 478], [1048, 551]], pin: [1014, 496], text: [1014.5, 531, 13], name: "Atis", building: "Southeast Wing" }
];

// The rooms among them: the places with a status and a schedule.
const MAP_AREAS = MAP_PLACES.filter(function (place) { return place.building; });

function findPlace(key) {
    return MAP_PLACES.find(function (place) { return place.key === key; }) || null;
}

// Places matching what was typed (printed name, room name, building or other spelling), A to Z.
function findPlaces(typed) {
    return MAP_PLACES.filter(function (place) {
        return matchesWords([place.label, place.name, place.building, place.also].join(" "), typed);
    }).sort(function (a, b) { return a.label.localeCompare(b.label); });
}

// A place's corners in order, as [x, y].
function placeCorners(place) {
    const a = place.at[0];
    const b = place.at[1];
    return place.at.length > 2 ? place.at : [a, [b[0], a[1]], b, [a[0], b[1]]];
}

// The rectangle around a place.
function placeBox(place) {
    const xs = place.at.map(function (corner) { return corner[0]; });
    const ys = place.at.map(function (corner) { return corner[1]; });
    const x = Math.min.apply(null, xs);
    const y = Math.min.apply(null, ys);
    return { x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y };
}

// Whether a point is inside a place: a line drawn from it to the right crosses the outline an odd number of times.
function insidePlace(place, x, y) {
    const corners = placeCorners(place);
    return corners.filter(function (a, i) {
        const b = corners[(i + 1) % corners.length];
        return (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0];
    }).length % 2 === 1;
}

// The place meant by a tap at this point, or null: a marker that was hit (within disc), then the place under the
// point, then the nearest marker within reach, so small markers are easy to tap. All in map units.
function placeAt(x, y, disc, reach) {
    const away = function (place) { return Math.hypot(place.pin[0] - x, place.pin[1] - y); };
    const nearest = MAP_PLACES.reduce(function (best, place) { return away(place) < away(best) ? place : best; });
    if (away(nearest) <= disc) {
        return nearest;
    }
    return MAP_PLACES.find(function (place) { return insidePlace(place, x, y); }) || (away(nearest) <= reach ? nearest : null);
}

if (typeof module !== "undefined") {
    module.exports = { MAP_W, MAP_H, MAP_PLACES, MAP_AREAS, findPlace, findPlaces, placeBox, placeCorners, placeAt };
}
