// campus-map-2d.js: the flat campus map: the campus drawn from above, with its roofs (campus-buildings.js), its ground and
// trees (campus-scenery.js), and a marker on every place (campus-places.js) that shows a room's status. Zoom with the
// buttons, Ctrl + scroll or a pinch, and drag to move. Zooming only changes which part of the drawing shows, so it is
// never stretched.

const MAP_MAX_SCALE = 3;      // screen pixels per map unit; one room fills a phone's screen at this scale
const MAP_TAP_REACH = 22;     // a tap this many screen pixels from a marker still counts as a tap on it
const MAP_READABLE = 0.8;     // the scale at which every name can be read
const MAP_SMALLEST = 6.2;     // names under this many screen pixels are left out, as on a phone that shows the whole campus

// What is showing: the map point in the middle, and the scale. mapFits: the map is at the scale it opens at, and stays at
// it when the page changes size.
let mapCam = { x: 0, y: MAP_H / 2, scale: 0 };
let mapFits = true;
let mapFrame = 0;
let mapHovered = null;        // the place under the mouse or the keyboard focus

// The sign on each marker, so a status never depends on colour alone. Places without a status have none.
const MAP_SIGNS = {
    free: "M-4.5 .5l3 3 6-6.5",
    busy: "M-4.5 0h9",
    suspended: "M-3.5-3.5l7 7M3.5-3.5l-7 7",
    closed: "M-3.5 3.5l7-7",
    missing: "M0-5V.5M0 4.5v.01"
};

// A marker's drawing, on the map, in the legend and beside search results.
function mapMarker(status) {
    return `<circle r="10"></circle><path class="map-sign" d="${MAP_SIGNS[status] || ""}"></path>`;
}

// The same marker as a small picture of its own.
function mapMarkerIcon(status) {
    return `<svg class="map-key ${status || ""}" viewBox="-12 -12 24 24" aria-hidden="true">${mapMarker(status)}</svg>`;
}

// A place's name with its status, when it has one: "Library: Free", "SAO: 2 of 3 offices open".
function mapTitle(place) {
    const state = mapState[place.key];
    const status = state ? MAP_STATUS_TEXT[state.status] : officeSummary(place);
    return place.label + (status ? ": " + status : "");
}

// The marker of every place.
function mapPins() {
    return MAP_PLACES.map(function (place) {
        return `<g class="map-pin" data-area="${place.key}" style="--x:${place.pin[0]}px;--y:${place.pin[1]}px" tabindex="0" role="button">${mapMarker("")}</g>`;
    }).join("");
}

function mapOutline(place) {
    return place ? placeOutlines(place).map(mapLines).join("") : "";
}

// A closed outline as an SVG path.
function mapLines(points) {
    return "M" + points.map(function (point) { return +point[0].toFixed(1) + " " + +point[1].toFixed(1); }).join("L") + "Z";
}

// Separate lines as one SVG path.
function mapStrokes(lines) {
    return lines.map(function (line) { return mapLines(line).slice(0, -1); }).join("");
}

// A place's name in rows: words that do not fit on it side by side go under each other.
function mapNameRows(place) {
    return place.label.length * place.text[2] * 0.62 < placeBox(place).w ? [place.label] : place.label.split(" ");
}

// A place's name as it is written on the flat map, in capitals as on the layout.
function mapName(place) {
    const [x, y, size] = place.text;
    const rows = mapNameRows(place);

    return `<text class="map-label" font-size="${size}" transform="translate(${x} ${y})">${rows.map(function (row, i) {
        return `<tspan x="0" y="${(i - (rows.length - 1) / 2) * size * 1.08}">${safe(row.toUpperCase())}</tspan>`;
    }).join("")}</text>`;
}

// ======================================================================
// Roofs
// ======================================================================
// The way the tiles of a roof's side run, in degrees. Sides that face opposite ways have the same.
function mapTileTurn(face) {
    const [a, b] = face.eave;
    return (Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) + 180) % 180;
}

// One roof from above: its sides, lighter or darker by how they face the light at the top left, then its tiles, its
// ridges, and the lines where the next room starts under the same roof.
function mapRoof(part) {
    const turns = part.faces.map(mapTileTurn).filter(function (turn, i, all) { return all.indexOf(turn) === i; });
    const ridges = mapStrokes(part.ridges);

    return `<g${part.roof.metal ? ' class="is-metal"' : ""}>
        <path class="fm-roof-base" d="${part.faces.map(function (face) { return mapLines(face.at); }).join("")}"></path>
        ${part.faces.map(function (face) {
            const out = mapFacing(face.eave[0], face.eave[1]);
            const light = -0.55 * out[0] - 0.83 * out[1];
            return `<path class="fm-side${light < 0 ? " is-shade" : ""}" d="${mapLines(face.at)}" fill-opacity="${(light < 0 ? 0.1 - light * 0.32 : light * 0.2).toFixed(2)}"></path>`;
        }).join("")}
        ${turns.map(function (turn) {
            const faces = part.faces.filter(function (face) { return mapTileTurn(face) === turn; });
            return `<path fill="url(#fm-tiles-${turn})" d="${faces.map(function (face) { return mapLines(face.at); }).join("")}"></path>`;
        }).join("")}
        <path class="fm-eaves" d="${mapStrokes(part.faces.flatMap(function (face) { return face.edge ? [face.edge] : []; }))}"></path>
        <path class="fm-ridge-edge" d="${ridges}"></path>
        <path class="fm-ridge" d="${ridges}"></path>
        <path class="fm-cut" d="${mapStrokes(part.cuts)}"></path>
    </g>`;
}

// A building from above. An open roof shows the posts it stands on, so it is not taken for a building with rooms.
function mapBuilding(place) {
    const posts = (mapBuilt(place).posts || []).flatMap(function (row) {
        return Array.from({ length: row[2] }, function (_, i) { return mapBetween(row[0], row[1], i / (row[2] - 1)); });
    });
    return `<g class="map-building${posts.length ? " is-open" : ""}" data-area="${place.key}">
        ${placeRoofs(place).map(mapRoof).join("")}
        ${posts.length ? `<path class="fm-posts" d="${posts.map(function (post) { return `M${post[0] - 1.9} ${post[1] - 1.9}h3.8v3.8h-3.8Z`; }).join("")}"></path>` : ""}
        ${place.building ? `<path class="fm-status" d="${mapLines(insetCorners(placeCorners(place), placeCorners(place).map(function () { return 1.9; })))}"></path>` : ""}
        ${place.label ? mapName(place) : ""}
    </g>`;
}

// The shadows of all buildings as one shape, so they are not darker where they overlap. The light comes from the top left,
// so a shadow lies down and to the right, further from a higher roof. drawMap lays it down three times, each a little wider,
// for a soft edge.
function mapShadows() {
    const cast = function (point, height) { return [point[0] + height * 0.27, point[1] + height * 0.32]; };
    return MAP_STRUCTURES.flatMap(function (place) {
        const built = mapBuilt(place);
        if (built.open) {
            return placeRoofs(place).flatMap(function (part) {
                return part.faces.map(function (face) { return face.at.map(function (point) { return cast(point, built.walls); }); });
            });
        }
        return placeOutlines(place).flatMap(function (corners) {
            const far = corners.map(function (point) { return cast(point, built.walls); });
            return [far].concat(corners.map(function (a, i) {
                const next = (i + 1) % corners.length;
                const side = [a, corners[next], far[next], far[i]];
                // Every part has to turn the same way around, or two that overlap would leave a hole.
                const turn = side.reduce(function (sum, p, n) { const q = side[(n + 1) % 4]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
                return turn < 0 ? side.reverse() : side;
            }));
        });
    }).map(mapLines).join("");
}

// ======================================================================
// Trees
// ======================================================================
// The kinds of trees, seen from above, for a crown one unit in radius. leaves: the greens from under the crown to its top.
// boughs: how many round masses of leaves make up the crown, and reach: how wide each is. clumps: how many clumps of leaves
// a bough has of each green, and size: how large those are. thin: the branches show in the middle. A shrub has only blades:
// how many pointed leaves around its middle.
const MAP_TREES = {
    broad: { leaves: ["#29461a", "#416d25", "#5c8c31", "#7fae42", "#a6cf63"], boughs: 9, reach: 0.42, clumps: 13, size: 0.085 },
    round: { leaves: ["#2b451a", "#476f24", "#66902f", "#88b03e", "#b0d05d"], boughs: 7, reach: 0.46, clumps: 15, size: 0.095 },
    dense: { leaves: ["#23421c", "#386828", "#4f8733", "#6fa746", "#98ca66"], boughs: 11, reach: 0.38, clumps: 12, size: 0.075 },
    light: { leaves: ["#4b6a2a", "#648c3a", "#82ae4d", "#a3c867", "#c6e08d"], boughs: 11, reach: 0.3, clumps: 10, size: 0.075, thin: true },
    bush: { leaves: ["#1e3a16", "#336024", "#4c8530", "#70ab43"], blades: 19 }
};
let mapTreePictures = null;

// Draws a kind of tree once, by day and by night, as pictures that every tree of the kind uses: its shadow, and boughs of
// small leaves that get lighter toward the light at the top left, with some branches showing between them. The middle of the
// tree is at 0, 0 and the picture goes from -1.1 to 1.5 both ways, as the shadow needs room. drawMap shows it a little larger,
// because the gaps between the outer boughs make a crown look narrower than it is.
function mapTreePicture(kind) {
    const tree = MAP_TREES[kind];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 364;
    const pen = canvas.getContext("2d", { willReadFrequently: true });  // read back by mapDayAndNight, which is slow from a graphics card
    pen.setTransform(140, 0, 0, 140, 154, 154);
    const fade = function (x, y, small, large, color, strength) {
        const shade = pen.createRadialGradient(x, y, small, x, y, large);
        shade.addColorStop(0, `rgba(${color}, ${strength})`);
        shade.addColorStop(1, `rgba(${color}, 0)`);
        pen.fillStyle = shade;
        pen.fillRect(-1.1, -1.1, 2.6, 2.6);
    };
    // The same kind always looks the same: numbers from 0 to 1 without a pattern to see, instead of random ones.
    let n = kind.length * 100;
    const any = function () { n += 1; return Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1; };

    fade(0.26, 0.3, 0.55, 1.12, "20, 32, 12", 0.5);
    if (tree.blades) {
        tree.leaves.forEach(function (green, layer) {
            pen.fillStyle = green;
            pen.beginPath();
            for (let i = 0; i < tree.blades; i++) {
                const turn = (i + any()) / tree.blades * 6.28;
                const long = [1.05, 0.95, 0.8, 0.62][layer] * (0.78 + any() * 0.25);
                const [x, y] = [Math.cos(turn) * long, Math.sin(turn) * long];
                pen.moveTo(0, 0);
                pen.quadraticCurveTo(x * 0.6 - y * 0.2, y * 0.6 + x * 0.2, x, y);
                pen.quadraticCurveTo(x * 0.6 + y * 0.2, y * 0.6 - x * 0.2, 0, 0);
            }
            pen.fill();
        });
        fade(0, 0, 0, 0.55, "18, 38, 12", 0.85);
        return mapDayAndNight(canvas);
    }

    // One clump of leaves in each green, to stamp wherever it is needed.
    const clumps = tree.leaves.map(function (green) {
        const stamp = document.createElement("canvas");
        stamp.width = stamp.height = 48;
        const leaf = stamp.getContext("2d", { willReadFrequently: true });
        leaf.translate(24, 24);
        leaf.fillStyle = green;
        for (let i = 0; i < 6; i++) {
            leaf.rotate(0.95 + any() * 0.2);
            leaf.beginPath();
            leaf.ellipse(12, 0, 12, 5, 0, 0, 7);
            leaf.fill();
        }
        return stamp;
    });
    const branches = function () {
        pen.strokeStyle = "#5e452b";
        pen.lineWidth = 0.034;
        pen.lineCap = pen.lineJoin = "round";
        pen.beginPath();
        for (let i = 0; i < 7; i++) {
            const branch = i * 0.9 + any() * 0.5;
            const bend = branch + 0.6 - any() * 1.2;
            pen.moveTo(0.04, 0.05);
            pen.lineTo(0.04 + Math.cos(branch) * 0.24, 0.05 + Math.sin(branch) * 0.24);
            pen.lineTo(0.04 + Math.cos(bend) * (tree.thin ? 0.42 : 0.7), 0.05 + Math.sin(bend) * (tree.thin ? 0.42 : 0.7));
        }
        pen.stroke();
    };
    // From the outer boughs to the inner ones, which are on top; the last is on the side of the light.
    for (let bough = tree.boughs - 1; bough >= (tree.thin ? 3 : 0); bough--) {
        const far = Math.sqrt((bough + 0.4) / tree.boughs) * 0.66;
        const [x, y] = [Math.cos(bough * 2.4 + 3.9) * far, Math.sin(bough * 2.4 + 3.9) * far];
        const reach = tree.reach * (0.9 + any() * 0.25);
        // Those away from the light are missing the lightest leaves.
        tree.leaves.slice(0, x + y > 0.4 ? 3 : x + y > 0 ? 4 : 5).forEach(function (green, layer) {
            const spread = reach * [1, 0.88, 0.74, 0.58, 0.4][layer];
            if (!layer) {
                pen.fillStyle = green;
                pen.beginPath();
                pen.arc(x, y, reach, 0, 7);
                pen.fill();
            }
            for (let i = 0; i < tree.clumps; i++) {
                const turn = i * 2.4 + layer + bough;
                const out = layer ? Math.sqrt((i + any()) / tree.clumps) * spread : spread;
                const size = tree.size * (1.05 + any() * 0.7);
                pen.save();
                pen.translate(x + Math.cos(turn) * out - layer * 0.032, y + Math.sin(turn) * out - layer * 0.04);
                pen.rotate(any() * 6);
                pen.drawImage(clumps[layer], -size, -size, size * 2, size * 2);
                pen.restore();
            }
        });
        if (bough === 3) {
            branches();
        }
    }
    return mapDayAndNight(canvas);
}

// A drawn tree as two pictures, by day and by night: the same leaves, darker and a little bluer.
function mapDayAndNight(canvas) {
    const pen = canvas.getContext("2d");
    const day = canvas.toDataURL();
    pen.globalCompositeOperation = "source-atop";  // only where the tree is
    pen.fillStyle = "rgba(9, 22, 28, .5)";
    pen.fillRect(-2, -2, 4, 4);
    return [day, canvas.toDataURL()];
}

// ======================================================================
// The map
// ======================================================================
// Draws the map and its markers. Statuses are filled in by mapPaint() when they arrive.
function drawMap() {
    const turns = new Set(MAP_ROOFS.flatMap(roofFaces).map(mapTileTurn));
    const trees = MAP_BELTS.map(function (tree, i) { return tree.concat(["broad", "dense", "round"][i % 3]); })
        .concat(MAP_LONE_TREES.map(function (tree) { return tree.concat("light"); }), mapBushes().map(function (bush) { return bush.concat("bush"); }));
    mapTreePictures = mapTreePictures || Object.keys(MAP_TREES).map(mapTreePicture);

    document.getElementById("map-box").innerHTML = `
        <svg class="campus-map" role="group" aria-label="Places on the campus map">
            <defs>
                <pattern id="fm-tiles" width="4.4" height="7" patternUnits="userSpaceOnUse">
                    <path class="fm-tile-gap" d="M.5 0V7"></path><path class="fm-tile-top" d="M2.5 0V7"></path><path class="fm-tile-row" d="M0 .4H4.4"></path>
                </pattern>
                ${Array.from(turns, function (turn) { return `<pattern id="fm-tiles-${turn}" href="#fm-tiles" patternTransform="rotate(${turn})"></pattern>`; }).join("")}
                ${Object.keys(MAP_TREES).map(function (kind, i) {
                    // The variable, unlike a rule in campus-map.css, reaches the copies in every browser.
                    return `<g id="fm-tree-${kind}" class="fm-tree">${["day", "night"].map(function (time, n) {
                        return `<image href="${mapTreePictures[i][n]}" x="-1.22" y="-1.22" width="2.88" height="2.88" visibility="var(--fm-${time})"></image>`;
                    }).join("")}</g>`;
                }).join("")}
                <path id="fm-cast" d="${mapShadows()}"></path>
            </defs>
            <g aria-hidden="true">
                ${mapGround()}
                <g class="fm-shadow">${[0, 3, 6].map(function (wide) { return `<use href="#fm-cast" stroke-width="${wide}"></use>`; }).join("")}</g>
                <path class="fm-bench" d="${MAP_BENCHES.map(function (bench) { return `M${bench[0]} ${bench[1]}h${bench[2]}v${bench[3]}h${-bench[2]}Z`; }).join("")}"></path>
                ${MAP_STRUCTURES.map(mapBuilding).join("")}
                <g class="fm-trees">${trees.map(function (tree, i) {
                    // Half of them are mirrored, along the light so that it still comes from the same side.
                    const [x, y, r, kind] = tree;
                    return `<use href="#fm-tree-${kind}" transform="matrix(${i % 2 ? [r, 0, 0, r] : [0, r, r, 0]} ${x} ${y})"></use>`;
                }).join("")}</g>
                ${MAP_PLACES.filter(function (place) { return place.ground; }).map(function (place) { return `<g class="map-open" data-area="${place.key}">${mapName(place)}</g>`; }).join("")}
            </g>
            <path class="map-shade" fill-rule="evenodd"></path>
            <path class="map-outline"></path>
            <path class="map-outline is-selected"></path>
            <g id="map-pins">${mapPins()}</g>
        </svg>`;

    mapPaint();
    mapApplyFilter();
    mapResize();
}

// Shows each place's status, on the drawing and on its marker, and which place is selected.
function mapPaint() {
    const box = document.getElementById("map-box");
    const selected = findPlace(selectedArea);

    document.querySelectorAll("#map-stage [data-area]").forEach(function (part) {
        const status = mapState[part.dataset.area] ? mapState[part.dataset.area].status : "";
        const sign = part.querySelector(".map-sign");
        Object.keys(MAP_STATUS_TEXT).forEach(function (key) { part.classList.toggle(key, key === status); });
        part.classList.toggle("selected", part.dataset.area === selectedArea);
        if (sign) {
            sign.setAttribute("d", MAP_SIGNS[status] || "");
        }
    });
    box.querySelectorAll(".map-pin").forEach(function (pin) {
        const place = findPlace(pin.dataset.area);
        pin.setAttribute("aria-pressed", String(place === selected));
        pin.setAttribute("aria-label", mapTitle(place) + (place.where ? ", " + place.where : ""));
    });
    mapMark(".map-outline.is-selected", mapOutline(selected));
    mapMarkHovered();
    // Everything but the selected place is shaded.
    mapMark(".map-shade", selected ? "M-1400-800H2715V1536H-1400Z" + mapOutline(selected) : "");
    mapTip();
}

// Moves a mark on the drawing to another place: the new one fades in while the old one fades out (campus-map.css).
function mapMark(name, shape) {
    const old = document.querySelector("#map-box " + name);
    if ((old.getAttribute("d") || "") === shape) {
        return;
    }
    const mark = old.cloneNode();
    mark.setAttribute("d", shape);
    old.before(mark);  // the first of its name is the one that counts
    old.classList.add("is-gone");
    setTimeout(function () { old.remove(); }, 200);
}

// ======================================================================
// What part of the map shows
// ======================================================================
function mapSize() {
    const box = document.getElementById("map-box");
    return { w: box ? box.clientWidth : 0, h: box ? box.clientHeight : 0 };
}

// The scale at which the whole map is in view; it never gets smaller than that.
function mapFitScale(size) {
    return Math.min(size.w / MAP_W, size.h / MAP_H);
}

// What the map opens at: all of it. On a narrow page, where campus-map.css makes it taller than its own shape, it opens at its
// full height and its left edge instead, to be dragged sideways.
function mapStart(size) {
    const beside = size.w < document.getElementById("map-wrap").clientWidth;  // the details are next to it, not under it
    const scale = beside ? mapFitScale(size) : size.h / MAP_H;
    return { x: Math.min(MAP_W, size.w / scale) / 2, y: MAP_H / 2, scale: scale };
}

// Shows this part of the map, kept inside its edges.
function mapLook(cam) {
    const size = mapSize();
    if (!size.w) {
        return;  // the 3D view is open, or the page was left
    }
    const svg = document.querySelector("#map-box svg");
    const fit = mapFitScale(size);
    const scale = Math.min(Math.max(cam.scale, fit), Math.max(MAP_MAX_SCALE, fit));
    const w = size.w / scale;
    const h = size.h / scale;
    const inside = function (middle, shown, full) {
        return shown >= full ? full / 2 : Math.min(Math.max(middle, shown / 2), full - shown / 2);
    };

    mapCam = { x: inside(cam.x, w, MAP_W), y: inside(cam.y, h, MAP_H), scale: scale };
    mapFits = Math.abs(scale / mapStart(size).scale - 1) < 0.01;
    svg.setAttribute("viewBox", [mapCam.x - w / 2, mapCam.y - h / 2, w, h].join(" "));
    document.getElementById("map-pins").style.setProperty("--k", mapPinSize() / scale);
    svg.querySelectorAll(".map-label").forEach(function (name) {
        name.classList.toggle("is-tiny", name.getAttribute("font-size") * scale < MAP_SMALLEST);
    });
    const stage = document.getElementById("map-stage");
    stage.classList.toggle("is-zoomed", scale > fit * 1.01);
    stage.classList.toggle("is-wide", h > MAP_H * 0.99);  // its full height shows, so it only moves sideways
    mapToolState("out", scale < fit * 1.01);
    mapToolState("reset", mapFits && mapCam.x < w / 2 + 1);
    mapToolState("in", scale >= MAP_MAX_SCALE);
    mapTip();
}

// Markers keep their size on screen at any zoom, and are smaller while a small screen shows the whole campus.
function mapPinSize() {
    return Math.min(0.95, Math.max(0.65, 0.4 + mapCam.scale));
}

// Marks a control as having nothing left to do. It keeps the keyboard focus, unlike a disabled button.
function mapToolState(name, off) {
    document.querySelector('[data-map-tool="' + name + '"]').setAttribute("aria-disabled", String(off));
}

// Moves to this part of the map, at once when the device asks for less motion.
function mapGo(to) {
    const from = mapCam;
    const began = performance.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = function (now) {
        const t = Math.max(0, now - began) / 260;
        const k = 1 - Math.pow(1 - t, 3);
        if (still || t >= 1) {
            mapLook(to);
            return;
        }
        mapLook({
            x: from.x + (to.x - from.x) * k,
            y: from.y + (to.y - from.y) * k,
            scale: from.scale * Math.pow(to.scale / from.scale, k)
        });
        mapFrame = requestAnimationFrame(step);
    };
    cancelAnimationFrame(mapFrame);
    step(began);
}

function mapZoom(factor) {
    const size = mapSize();
    const scale = Math.min(Math.max(mapCam.scale * factor, mapFitScale(size)), MAP_MAX_SCALE);
    mapGo({ x: mapCam.x, y: mapCam.y, scale: scale });
}

function mapReset() {
    mapGo(mapStart(mapSize()));
}

// The map changed size: at the scale it opens at it stays so, otherwise it keeps its scale and middle.
function mapResize() {
    const size = mapSize();
    if (size.w) {
        mapLook(mapFits ? { x: mapCam.x, y: mapCam.y, scale: mapStart(size).scale } : mapCam);
    }
}

// Brings a whole place into view, close enough to read. Does nothing when it already is.
function mapReveal(place) {
    const size = mapSize();
    if (!size.w) {
        return;
    }
    const box = placeBox(place);
    const most = Math.min(size.w / (box.w * 1.3), size.h / (box.h * 1.3));
    const scale = Math.min(Math.max(mapCam.scale, Math.min(MAP_READABLE, most)), most, MAP_MAX_SCALE);
    const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const seen = Math.abs(middle.x - mapCam.x) + box.w / 2 <= size.w / 2 / mapCam.scale
        && Math.abs(middle.y - mapCam.y) + box.h / 2 <= size.h / 2 / mapCam.scale;

    if (!seen || Math.abs(scale - mapCam.scale) > 0.001) {
        mapGo({ x: middle.x, y: middle.y, scale: scale });
    } else {
        mapLook(mapCam);  // the details may have just made the map narrower
    }
}

// ======================================================================
// Names on the map
// ======================================================================
// Outlines the place pointed at. The selected one has its own line already.
function mapMarkHovered() {
    mapMark(".map-outline:not(.is-selected)", mapOutline(mapHovered && mapHovered.key !== selectedArea ? mapHovered : null));
}

// Outlines the place under the mouse or the keyboard focus and shows its name.
function mapHover(place) {
    if (place === mapHovered) {
        return;
    }
    mapHovered = place;
    mapMarkHovered();
    document.getElementById("map-box").classList.toggle("is-over", Boolean(place));
    mapTip();
}

// The name above a marker: the one being pointed at, otherwise the selected one.
function mapTip() {
    const place = mapHovered || findPlace(selectedArea);
    const size = mapSize();
    if (size.w) {  // otherwise the 3D view is open and shows it
        mapShowTip(place, place ? size.w / 2 + (place.pin[0] - mapCam.x) * mapCam.scale : 0, place ? size.h / 2 + (place.pin[1] - mapCam.y) * mapCam.scale : 0);
    }
}

// Shows a place's name above a point on the map, in either view. Nothing shows while that point is out of sight.
function mapShowTip(place, x, y) {
    const tip = document.getElementById("map-tip");
    const stage = document.getElementById("map-stage");

    tip.hidden = !place || x < 0 || y < 0 || x > stage.clientWidth || y > stage.clientHeight;
    if (tip.hidden) {
        return;
    }
    tip.textContent = mapTitle(place);
    tip.classList.toggle("is-below", y < 56);
    const half = tip.offsetWidth / 2 + 4;
    tip.style.left = Math.min(Math.max(x, half), stage.clientWidth - half) + "px";
    tip.style.top = y + "px";
}

// ======================================================================
// Mouse, touch and keyboard
// ======================================================================
// The map point under an event.
function mapPoint(event) {
    const rect = document.getElementById("map-box").getBoundingClientRect();
    return {
        x: mapCam.x + (event.clientX - rect.left - rect.width / 2) / mapCam.scale,
        y: mapCam.y + (event.clientY - rect.top - rect.height / 2) / mapCam.scale
    };
}

// The place an event points at. reach: how many screen pixels beside a marker still count.
function mapPlaceUnder(event, reach) {
    const point = mapPoint(event);
    return placeAt(point.x, point.y, 11 * mapPinSize() / mapCam.scale, reach / mapCam.scale);
}

// Zooms by factor and keeps the map point that was under "from" under "to".
function mapPull(from, to, factor) {
    const size = mapSize();
    const rect = document.getElementById("map-box").getBoundingClientRect();
    const point = mapPoint({ clientX: from.x, clientY: from.y });
    const scale = Math.min(Math.max(mapCam.scale * factor, mapFitScale(size)), MAP_MAX_SCALE);
    mapLook({
        x: point.x - (to.x - rect.left - rect.width / 2) / scale,
        y: point.y - (to.y - rect.top - rect.height / 2) / scale,
        scale: scale
    });
}

// Drag, pinch, scroll, tap and keyboard focus. While the map's full height is in view, one finger up or down scrolls the
// page as usual and only sideways moves the map; zoomed in further, it moves the map every way (touch-action in
// campus-map.css). A plain scroll wheel always scrolls the page.
function mapListen() {
    const box = document.getElementById("map-box");
    const down = new Map();  // where each pressed finger or the mouse is
    let first = null;
    let last = null;
    let dragged = false;
    let ours = false;        // this drag moves the map, so the browser must not scroll with it

    // The middle of the pressed fingers, and how far apart they are.
    const grip = function () {
        const spots = Array.from(down.values());
        const a = spots[0];
        const b = spots[1] || a;
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const release = function (event) {
        down.delete(event.pointerId);
        first = last = down.size ? grip() : null;
    };

    box.addEventListener("pointerdown", function (event) {
        if (event.button) {
            return;
        }
        if (!down.size) {
            dragged = ours = false;
        }
        cancelAnimationFrame(mapFrame);
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        first = last = grip();
    });
    box.addEventListener("pointermove", function (event) {
        if (!down.has(event.pointerId)) {
            if (event.pointerType === "mouse") {
                mapHover(mapPlaceUnder(event, 0));
            }
            return;
        }
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const now = grip();
        // A tap or click is rarely perfectly still.
        if (!dragged && Math.hypot(now.x - first.x, now.y - first.y) < 6 && Math.abs(now.apart - first.apart) < 6) {
            return;
        }
        if (!dragged) {
            dragged = true;
            const page = getComputedStyle(box).touchAction;
            ours = page === "none" || page === "pan-y" && Math.abs(now.x - first.x) > Math.abs(now.y - first.y);
            mapHover(null);
        }
        box.setPointerCapture(event.pointerId);
        mapPull(last, now, last.apart && now.apart ? now.apart / last.apart : 1);
        last = now;
    });
    box.addEventListener("pointerup", release);
    box.addEventListener("pointercancel", release);
    box.addEventListener("pointerleave", function () { mapHover(null); });

    // Two fingers zoom the map, not the page. One finger's drag is kept from the browser as well: after a quick swipe its
    // momentum would run on unseen and swallow the next tap.
    box.addEventListener("touchmove", function (event) {
        if ((ours || event.touches.length > 1) && event.cancelable) {
            event.preventDefault();
        }
    }, { passive: false });
    // A trackpad pinch arrives as Ctrl + scroll too.
    box.addEventListener("wheel", function (event) {
        if (!event.ctrlKey && !event.metaKey) {
            return;
        }
        event.preventDefault();
        const spot = { x: event.clientX, y: event.clientY };
        mapPull(spot, spot, Math.exp(-Math.max(-25, Math.min(25, event.deltaY)) / 100));
    }, { passive: false });

    box.addEventListener("click", function (event) {
        if (dragged) {
            dragged = false;
            return;
        }
        // Screen readers and other tools click a marker without a position (detail 0).
        const pin = event.detail === 0 && event.target.closest(".map-pin");
        const place = pin ? findPlace(pin.dataset.area) : mapPlaceUnder(event, MAP_TAP_REACH);
        if (place) {
            selectPlace(place.key, true);
        }
    });

    box.addEventListener("focusin", function (event) {
        if (!event.target.matches(".map-pin:focus-visible")) {
            return;
        }
        const place = findPlace(event.target.dataset.area);
        const size = mapSize();
        if (Math.abs(place.pin[0] - mapCam.x) > size.w / 2 / mapCam.scale - 20 || Math.abs(place.pin[1] - mapCam.y) > size.h / 2 / mapCam.scale - 20) {
            mapGo({ x: place.pin[0], y: place.pin[1], scale: mapCam.scale });
        }
        mapHover(place);
    });
    box.addEventListener("focusout", function () { mapHover(null); });
}
