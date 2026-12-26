// campus-scenery.js: the rest of the drawn campus map: its ground, roofs, trees and hedges, traced by eye from the
// picture in "UM campus layout.pdf", in the same measure as campus-places.js. The flat map (campus-map-2d.js) and the 3D
// view (campus-map-3d.js) are both made from this, so they always match. Colours are the --fm- variables in style.css.

// Every roof. key: the place under it; a roof without one has no readable name on the layout and cannot be selected.
// at: two opposite corners, or all four clockwise from the top left. along: the way its ridge runs, x or y.
// open: the sides (n, e, s, w) where it runs on into the next roof instead of sloping down. walkway: it stands on posts.
const MAP_ROOFS = [
    { at: [[173, 68], [200, 96]], along: "x" },
    { at: [[239, 201], [340, 248]], along: "x" },
    { at: [[239, 458], [354, 513]], along: "x" },
    { at: [[47, 504], [206, 544]], along: "x" },
    { at: [[47, 544], [206, 583]], along: "x" },
    { at: [[107, 349], [140, 344], [171, 532], [137, 537]], along: "y", open: "ns", walkway: true },
    { key: "guard-house", at: [[37, 132], [74, 170]], along: "x" },
    { key: "sao", at: [[36, 278], [147, 343]], along: "x" },
    { key: "computer-lab", at: [[239, 144], [349, 201]], along: "x" },
    { key: "bonifacio", at: [[349, 143], [417, 207]], along: "x", open: "e" },
    { key: "tle lab", at: [[417, 143], [489, 207]], along: "x", open: "ew" },
    { key: "durian", at: [[489, 143], [568, 207]], along: "x", open: "w" },
    { key: "sci lab", at: [[568, 94], [634, 207]], along: "y" },
    { key: "cr", at: [[401, 11], [524, 84]], along: "x" },
    { key: "industrial", at: [[672, 27], [817, 99]], along: "x" },
    { key: "restroom", at: [[863, 76], [1034, 156]], along: "x" },
    { key: "library", at: [[239, 248], [351, 361]], along: "y", open: "s" },
    { key: "faculty", at: [[239, 361], [351, 458]], along: "y", open: "n" },
    { key: "guidance-office", at: [[351, 235], [399, 280]], along: "x", open: "e" },
    { key: "pod-office", at: [[399, 235], [447, 280]], along: "x", open: "w" },
    { key: "canteen", at: [[351, 280], [447, 430]], along: "y", open: "ns" },
    // Its wing toward the field runs into the middle of that roof, so its sides are written out as roofFaces gives them.
    { key: "canteen", at: [[447, 288], [485, 314], [485, 400], [447, 427]], open: "w", depth: 96, faces: [
        [[447, 288], [485, 314], [458, 357], [399, 357]],
        [[485, 314], [485, 400], [458, 357]],
        [[485, 400], [447, 427], [399, 357], [458, 357]]
    ] },
    { key: "clinic", at: [[351, 430], [447, 478]], along: "y", open: "n" },
    { key: "chapel", at: [[363, 483], [406, 515]], along: "x" },
    { key: "covered-bench", at: [[959, 207], [1031, 332]], along: "y", walkway: true },
    { key: "gym", at: [[1081, 71], [1262, 381]], along: "y" },
    { key: "lawaan", at: [[432, 478], [528, 551]], along: "x", open: "e" },
    { key: "dao", at: [[528, 478], [581, 551]], along: "x", open: "ew" },
    { key: "acacia", at: [[581, 478], [672, 551]], along: "x", open: "ew" },
    { key: "aguinaldo", at: [[672, 478], [801, 551]], along: "x", open: "ew" },
    { key: "daisy", at: [[801, 478], [857, 551]], along: "x", open: "ew" },
    { key: "cattleya", at: [[857, 478], [923, 551]], along: "x", open: "ew" },
    { key: "adelfa", at: [[923, 478], [981, 551]], along: "x", open: "ew" },
    { key: "atis", at: [[981, 478], [1048, 551]], along: "x", open: "w" }
];

// Trees as [x, y, radius]: the belts along the edges, then the three that stand alone.
const MAP_BELTS = [
    [60, 6, 20], [97, 8, 22], [130, 10, 17], [160, 12, 23], [195, 14, 24], [230, 19, 20], [272, 14, 30], [268, 64, 34], [253, 118, 20], [303, 123, 17],
    [338, 28, 42], [350, 94, 42], [384, 60, 24], [398, 106, 28], [337, 136, 16], [430, 100, 14], [437, 126, 17],
    [546, 48, 24], [578, 14, 34], [571, 66, 30], [640, 20, 42], [698, 6, 24], [745, 2, 24], [792, 4, 25],
    [845, 34, 40], [838, 88, 24], [892, 34, 40], [952, 14, 22], [972, 50, 29], [1014, 26, 31], [1050, 72, 22],
    [1098, 26, 36], [1145, 20, 34], [1195, 24, 35], [1250, 22, 32], [1294, 30, 26],
    [1290, 84, 25], [1288, 134, 27], [1291, 184, 25], [1288, 234, 26], [1291, 284, 25], [1289, 334, 27], [1287, 386, 25],
    [1289, 440, 34], [1268, 500, 30], [1222, 524, 21], [1240, 547, 22], [1268, 576, 34],
    [1090, 596, 42], [1160, 594, 51], [1240, 634, 42], [1291, 640, 27], [1040, 666, 28], [1112, 666, 33], [1182, 664, 22], [1204, 704, 31], [1286, 696, 29], [1150, 714, 28], [1082, 714, 28],
    [938, 608, 43], [1006, 628, 48], [930, 692, 32], [980, 704, 30], [1034, 714, 26],
    [838, 592, 20], [862, 622, 31], [866, 668, 31], [824, 694, 30], [884, 714, 26],
    [698, 602, 41], [768, 624, 51], [690, 674, 34], [750, 708, 32],
    [605, 590, 20], [625, 640, 34], [582, 678, 31], [640, 710, 30],
    [464, 600, 41], [536, 616, 50], [456, 670, 32], [520, 702, 34],
    [378, 582, 21], [400, 622, 34], [394, 668, 27], [420, 714, 28],
    [234, 604, 42], [306, 612, 50], [234, 682, 38], [300, 696, 38], [356, 694, 32],
    [58, 646, 44], [132, 658, 50], [176, 664, 26], [52, 714, 30], [116, 720, 24]
];
const MAP_LONE_TREES = [[120, 141, 37], [120, 231, 37], [372, 223, 27]];

// The two hedges along the driveway, from end to end.
const MAP_HEDGES = [[[190, 106], [190, 274]], [[178, 322], [181, 486]]];

// How deep a roof is, across its ridge.
function roofDepth(roof) {
    const [nw, ne, , sw] = placeCorners(roof);
    const side = roof.along === "x" ? sw : ne;
    return roof.depth || Math.hypot(side[0] - nw[0], side[1] - nw[1]);
}

// A roof's sloping sides, clockwise. Each starts with the two ends of its lower edge; the rest of it is on the ridge.
function roofFaces(roof) {
    if (roof.faces) {
        return roof.faces;
    }
    const [nw, ne, se, sw] = placeCorners(roof);
    const open = roof.open || "";
    const x = roof.along === "x";
    const between = function (a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const first = x ? between(nw, sw, 0.5) : between(nw, ne, 0.5);
    const last = x ? between(ne, se, 0.5) : between(sw, se, 0.5);
    const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
    // All sides are equally steep, so the ridge starts half the roof's depth in from an end that slopes.
    const slope = Math.min(roofDepth(roof), length) / 2 / length;
    const from = between(first, last, open.includes(x ? "w" : "n") ? 0 : slope);
    const to = between(first, last, open.includes(x ? "e" : "s") ? 1 : 1 - slope);

    const sides = x ? { n: [nw, ne, to, from], e: [ne, se, to], s: [se, sw, from, to], w: [sw, nw, from] }
        : { n: [nw, ne, from], e: [ne, se, to, from], s: [se, sw, to], w: [sw, nw, from, to] };

    return Object.keys(sides).filter(function (side) { return !open.includes(side); }).map(function (side) { return sides[side]; });
}

// The bushes that make up the hedges, as [x, y, radius].
function mapBushes() {
    return MAP_HEDGES.flatMap(function (hedge) {
        return Array.from({ length: 15 }, function (_, i) {
            const k = i / 14;
            return [hedge[0][0] + (hedge[1][0] - hedge[0][0]) * k + (i % 2 ? 6 : -6), hedge[0][1] + (hedge[1][1] - hedge[0][1]) * k, 11 + i * 7 % 4];
        });
    });
}

// Circles as one SVG path, so those that touch run into each other.
function mapCircles(spots, more) {
    return spots.map(function (spot) {
        const r = spot[2] + more;
        return `M${spot[0] - r} ${spot[1]}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    }).join("");
}

// The ground as SVG: lawn, driveway, walkways, paving and the field. The 3D view turns the same drawing into its ground,
// which is why every colour is an attribute here and not a rule in style.css.
function mapGround() {
    const walks = "M33 41H170A53 54 0 0 1 223 95V490A40 40 0 0 0 263 530H415V478H432V559H254A54 54 0 0 1 200 505V68H33Z"  // driveway
        + "M14 0H33V100H14ZM17 463H36V625H17Z"                       // the two openings to the street
        + "M160 282H223V314H160ZM68 343H85V504H68ZM325 513H341V530H325Z"
        + "M340 207H634V93H751V113H650V235H340ZM453 84H474V115H568V139H453Z"
        + "M866 157H1081V382H1047V192H866ZM447 457H1047V478H447Z";

    return `
        <defs>
            <pattern id="fm-mown" width="56" height="8" patternUnits="userSpaceOnUse">
                <rect width="56" height="8" fill="var(--fm-field)"></rect><rect width="28" height="8" fill="var(--fm-mown)"></rect>
            </pattern>
            <pattern id="fm-tiles" width="20.3" height="20.3" patternUnits="userSpaceOnUse" x="1047" y="382">
                <path d="M0 0H20.3M0 0V20.3" stroke="var(--fm-paving-line)" stroke-width="1.6"></path>
            </pattern>
        </defs>
        <rect x="-1400" y="-800" width="4115" height="2336" fill="var(--fm-grass)"></rect>
        <g fill="var(--fm-patch)">
            <ellipse cx="775" cy="178" rx="118" ry="42"></ellipse><ellipse cx="985" cy="402" rx="48" ry="34"></ellipse>
        </g>
        <path d="${mapCircles(MAP_BELTS, 13)}" fill="var(--fm-under)"></path>

        <path d="M33 68H178V277H33Z" fill="var(--fm-lot)"></path>
        <path d="M12 100H33V463H12Z" fill="var(--fm-paving)"></path>
        <path d="M0 466H17V633H0Z" fill="var(--fm-road)"></path>
        <path d="${walks}" fill="none" stroke="var(--fm-path-edge)" stroke-width="4" stroke-linejoin="round"></path>
        <path d="${walks}" fill="var(--fm-path)"></path>
        <path d="M172 282V314M184.5 282V314M197 282V314M209.5 282V314M160 298H223" stroke="var(--fm-path-edge)" stroke-width="1.2" fill="none"></path>
        <path d="M34 0V44M34 66V131M13 0V100M13 41H34M36 463V503" stroke="var(--fm-trunk)" stroke-width="2.5" fill="none"></path>

        <path d="M1047 382H1272V566H1047Z" fill="var(--fm-paving)"></path>
        <path d="M1047 382H1272V566H1047Z" fill="url(#fm-tiles)"></path>
        <path d="M947 193H1047V347H947Z" fill="var(--fm-paving)" stroke="var(--fm-paving-line)" stroke-width="2"></path>
        <path d="M952 222V200H970M1020 200H1041V222M952 320V341H970M1020 341H1041V320" fill="none" stroke="var(--fm-wood)" stroke-width="6"></path>

        <rect x="522" y="254" width="408" height="188" rx="46" fill="url(#fm-mown)"></rect>
        <rect x="536" y="268" width="380" height="160" rx="34" fill="none" stroke="var(--fm-field-line)" stroke-width="3"></rect>
    `;
}

if (typeof module !== "undefined") {
    module.exports = { MAP_ROOFS, roofFaces };
}
