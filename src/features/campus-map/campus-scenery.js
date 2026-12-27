// campus-scenery.js: what is around the buildings on the campus map: the ground with its paths, the parking area and the
// field, the trees and hedges, the fences and the benches, traced by eye from the picture in "UM campus layout.pdf" in the
// same measure as campus-places.js. The flat map (campus-map-2d.js) and the 3D view (campus-map-3d-model.js) are both made
// from this, so they always match. Colours are the --fm- variables in campus-map.css.

// Trees as [x, y, radius]: the belts along the edges, then the three that stand alone.
const MAP_BELTS = [
    [60, 6, 20], [97, 8, 22], [130, 10, 17], [160, 12, 23], [195, 14, 24], [230, 19, 20], [272, 14, 30], [268, 64, 34], [253, 118, 20], [303, 123, 17],
    [338, 28, 42], [350, 94, 42], [384, 60, 24], [396, 107, 26], [337, 134, 14], [430, 100, 14], [437, 126, 16],
    [536, 26, 11], [537, 58, 9], [562, 1, 14], [598, 0, 13], [634, 1, 14], [661, 12, 12], [660, 48, 10], [698, 6, 24], [745, 2, 24], [792, 4, 25],
    [845, 34, 38], [828, 99, 22], [892, 34, 40], [952, 14, 22], [973, 53, 30], [1014, 26, 31], [1043, 74, 21],
    [1098, 26, 36], [1145, 20, 34], [1195, 24, 35], [1250, 22, 32], [1294, 30, 26],
    [1290, 84, 25], [1288, 134, 25], [1291, 184, 25], [1288, 234, 25], [1291, 284, 25], [1289, 334, 25], [1287, 386, 24],
    [1289, 440, 34], [1268, 500, 30], [1222, 524, 21], [1240, 547, 22], [1268, 576, 34],
    [1090, 598, 42], [1160, 594, 51], [1240, 634, 42], [1291, 640, 27], [1040, 666, 28], [1112, 666, 33], [1182, 664, 22], [1204, 704, 31], [1286, 696, 29], [1150, 714, 28], [1082, 714, 28],
    [938, 610, 43], [1006, 630, 48], [930, 692, 32], [980, 704, 30], [1034, 714, 26],
    [838, 592, 20], [862, 622, 31], [866, 668, 31], [824, 694, 30], [884, 714, 26],
    [698, 604, 41], [768, 626, 51], [690, 674, 34], [750, 708, 32],
    [605, 590, 20], [625, 640, 34], [582, 678, 31], [640, 710, 30],
    [464, 604, 41], [536, 618, 50], [456, 670, 32], [520, 702, 34],
    [378, 584, 21], [400, 622, 34], [394, 668, 27], [420, 714, 28],
    [234, 612, 42], [306, 614, 50], [234, 682, 38], [300, 696, 38], [356, 694, 32],
    [58, 646, 44], [132, 658, 50], [176, 664, 26], [52, 714, 30], [116, 720, 24]
];
const MAP_LONE_TREES = [[120, 141, 37], [120, 231, 37], [369, 219, 25]];

// The two hedges along the driveway, from end to end.
const MAP_HEDGES = [[[190, 108], [190, 274]], [[178, 322], [181, 486]]];

// The fences along the street, and the two gates in them, from end to end.
const MAP_FENCES = [[[13, 0], [13, 100]], [[34, 0], [34, 41]], [[34, 68], [34, 131]], [[36, 463], [36, 503]]];
const MAP_GATES = [[[13, 41], [34, 41]], [[17, 551], [36, 551]]];

// The benches of the covered bench, as [x, y, width, depth]: those in the four corners of its paving, as on the layout, and
// two rows under the roof, where the layout does not show what is there.
const MAP_BENCHES = [
    [949, 196, 21, 6], [949, 202, 6, 17], [1023, 196, 21, 6], [1038, 202, 6, 17],
    [949, 338, 21, 6], [949, 321, 6, 17], [1023, 338, 21, 6], [1038, 321, 6, 17],
    [976, 222, 7, 42], [976, 275, 7, 42], [1007, 222, 7, 42], [1007, 275, 7, 42]
];

// The paths: the driveway from the gate around to the south row, the two openings to the street, the crossing at the SAO,
// the short ways to the entrance and the Faculty, the way along the north rooms to the first Restroom and the Industrial
// Building, the paving in front of the building between those two, the way from the second Restroom along the Gym, and the
// one along the south row.
const MAP_PATHS = "M33 41H170A53 54 0 0 1 223 95V490A40 40 0 0 0 263 530H415V478H432V559H254A54 54 0 0 1 200 505V68H33Z"
    + "M14 0H33V100H14ZM17 463H36V625H17ZM160 282H223V314H160ZM68 343H85V504H68ZM325 513H341V530H325Z"
    + "M340 207H634V94H751V113H650V235H340ZM453 84H474V115H568V139H453ZM549 74H649V94H568V115H549Z"
    + "M866 156H1081V382H1047V192H866ZM447 457H1047V478H447Z";

// The bushes that make up the hedges, as [x, y, radius].
function mapBushes() {
    return MAP_HEDGES.flatMap(function (hedge) {
        return Array.from({ length: 19 }, function (_, i) {
            const spot = mapBetween(hedge[0], hedge[1], i / 18);
            return [spot[0] + [-6, 5, -1][i % 3], spot[1], 9.5 + i * 7 % 4];
        });
    });
}

// Circles as one SVG path, so those that touch run into each other.
function mapCircles(spots, more) {
    return spots.map(function (spot) {
        const r = spot[2] + more;
        return `M${spot[0] - r} ${spot[1]}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`;
    }).join("");
}

// Spots scattered over a square, the same ones every time and without visible rows.
function mapScatter(count, size) {
    return Array.from({ length: count }, function (_, i) { return [(0.5 + i * 0.7548777) % 1 * size, (0.5 + i * 0.5698403) % 1 * size]; });
}

// The ground as SVG: lawn, driveway, paths, paving, the parking area and the field. The 3D view turns the same drawing into
// its ground, which is why every colour is an attribute here and not a rule in campus-map.css.
function mapGround() {
    // Blades of grass and grains of sand: short strokes in a square that repeats.
    const blades = function (from, to, size) {
        return mapScatter(to, size).slice(from).map(function (spot, i) {
            return `M${spot[0].toFixed(1)} ${spot[1].toFixed(1)}l${[1.4, -1.2, 0.6][i % 3]} ${[-3.4, -2.8, -3.8][i % 3]}`;
        }).join("");
    };
    const grains = function (count) { return mapCircles(mapScatter(count, 60).map(function (spot) { return [+spot[0].toFixed(1), +spot[1].toFixed(1), 0]; }), 0.55); };
    const field = mapLines(findPlace("field").at);
    const fences = MAP_FENCES.concat(MAP_GATES).map(function (fence) { return "M" + fence[0].join(" ") + "L" + fence[1].join(" "); }).join("");
    // At night there is light at every door, and between the posts of the open roofs. It is drawn below in the same way as the
    // worn patch of the field: another kind of gradient holds up the first change of theme while the device prepares it.
    const lights = MAP_STRUCTURES.map(mapBuilt).flatMap(function (built) {
        return (built.doors || []).concat((built.posts || []).flatMap(function (row) {
            return Array.from({ length: row[2] - 1 }, function (_, i) { return mapBetween(row[0], row[1], (i + 0.5) / (row[2] - 1)); });
        }));
    });

    return `
        <defs>
            <pattern id="fm-blades" width="84" height="84" patternUnits="userSpaceOnUse">
                <path d="${blades(0, 95, 84)}" stroke="var(--fm-grass-dark)" stroke-width="1" stroke-opacity=".36" fill="none"></path>
                <path d="${blades(95, 160, 84)}" stroke="var(--fm-grass-light)" stroke-width="1" stroke-opacity=".45" fill="none"></path>
            </pattern>
            <pattern id="fm-sand" width="60" height="60" patternUnits="userSpaceOnUse">
                <path d="${grains(46)}" fill="var(--fm-path-line)"></path>
            </pattern>
            <pattern id="fm-slabs" width="10.4" height="10.4" patternUnits="userSpaceOnUse" x="223" y="457">
                <path d="M0 0H10.4M0 0V10.4" stroke="var(--fm-path-line)" stroke-width="1.1"></path>
            </pattern>
            <pattern id="fm-paving" width="20.3" height="20.3" patternUnits="userSpaceOnUse" x="1047" y="382">
                <path d="M0 0H20.3V20.3H0Z" fill="none" stroke="var(--fm-paving-line)" stroke-width="1.4"></path>
                <path d="M10.15 0V20.3M0 10.15H20.3" stroke="var(--fm-paving-line)" stroke-width=".6" stroke-opacity=".6"></path>
            </pattern>
            ${[["n", 1, 0.1], ["s", 0, 0.07]].map(function (belt) {
                // It is darker under the trees along the north and the south.
                return `<linearGradient id="fm-under-${belt[0]}" x1="0" x2="0" y1="${belt[1]}" y2="${1 - belt[1]}"><stop offset="0" stop-color="var(--fm-under)" stop-opacity="0"></stop><stop offset="${belt[2]}" stop-color="var(--fm-under)"></stop></linearGradient>`;
            }).join("")}
            <radialGradient id="fm-worn"><stop offset="0" stop-color="var(--fm-field-worn)"></stop><stop offset="1" stop-color="var(--fm-field-worn)" stop-opacity="0"></stop></radialGradient>
            <radialGradient id="fm-light"><stop offset="0" stop-color="#ffc26a" stop-opacity=".53"></stop><stop offset="1" stop-color="#ffc26a" stop-opacity="0"></stop></radialGradient>
        </defs>
        <rect x="-1400" y="-800" width="4115" height="2336" fill="var(--fm-grass)"></rect>
        <path d="M-1400 -800H2715V100H-1400Z" fill="url(#fm-under-n)"></path>
        <path d="M-1400 556H2715V1536H-1400Z" fill="url(#fm-under-s)"></path>
        <path d="${field}" fill="var(--fm-field)"></path>
        <g fill="url(#fm-worn)" fill-opacity=".85">
            <ellipse cx="735" cy="325" rx="265" ry="125"></ellipse><ellipse cx="765" cy="190" rx="120" ry="80" fill-opacity=".5"></ellipse>
        </g>
        <rect x="-1400" y="-800" width="4115" height="2336" fill="url(#fm-blades)"></rect>

        <path d="M33 68H200V277H33Z" fill="var(--fm-lot)"></path>
        <path d="M33 68H200V277H33Z" fill="url(#fm-sand)"></path>
        <path d="M37 180H78M37 203.5H78M37 227H78M37 250.5H78M37 274H78" stroke="var(--fm-kerb)" stroke-width="1.8" fill="none"></path>
        <path d="M12 100H33V463H12Z" fill="var(--fm-paving)"></path>
        <path d="M22.5 100V463" stroke="var(--fm-paving-line)" stroke-width="1"></path>
        <path d="M0 466H17V633H0Z" fill="var(--fm-road)"></path>
        <path d="M37 504H206V584H37ZM107 349L140 344L171 532L137 537Z" fill="var(--fm-path)" stroke="var(--fm-path-edge)" stroke-width="5" stroke-linejoin="round" paint-order="stroke"></path>

        <path d="${MAP_PATHS}" fill="none" stroke="var(--fm-path-edge)" stroke-width="6" stroke-linejoin="round"></path>
        <path d="${MAP_PATHS}" fill="none" stroke="var(--fm-kerb)" stroke-width="3.6" stroke-linejoin="round"></path>
        <path d="${MAP_PATHS}" fill="var(--fm-path)"></path>
        <path d="${MAP_PATHS}" fill="url(#fm-slabs)"></path>
        <path d="M160 282H223V314H160Z" fill="var(--fm-path)"></path>
        <path d="M160 282H223V314H160ZM172.6 282V314M185.2 282V314M197.8 282V314M210.4 282V314M160 298H223" stroke="var(--fm-path-edge)" stroke-width="1.2" fill="none"></path>

        <path d="M1047 382H1270V566H1047Z" fill="var(--fm-paving)" stroke="var(--fm-paving-line)" stroke-width="2"></path>
        <path d="M1047 382H1270V566H1047Z" fill="url(#fm-paving)"></path>
        <path d="M947 193H1047V347H947Z" fill="var(--fm-paving)" stroke="var(--fm-paving-line)" stroke-width="2.5"></path>
        <path d="${fences}" stroke="var(--fm-fence)" stroke-width="2.6" fill="none"></path>
        <g fill="url(#fm-light)" fill-opacity=".85" visibility="var(--fm-night)">${lights.map(function (spot) { return `<circle cx="${+spot[0].toFixed(1)}" cy="${+spot[1].toFixed(1)}" r="26"></circle>`; }).join("")}</g>
    `;
}

if (typeof module !== "undefined") {
    module.exports = { MAP_BELTS, MAP_LONE_TREES, MAP_BENCHES, mapBushes };
}
