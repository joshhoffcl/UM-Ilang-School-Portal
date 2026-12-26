// campus-map-2d.js: the flat campus map: the official layout picture with a marker on every place it names
// (campus-places.js). Zoom with the buttons, Ctrl + scroll or a pinch, and drag to move. Zooming only changes which part
// of the picture shows, so the picture is never stretched.

const MAP_MAX_SCALE = 3;      // screen pixels per picture pixel; closer than this it is only blur
const MAP_TAP_REACH = 22;     // a tap this many screen pixels from a marker still counts as a tap on it
const MAP_READABLE = 0.8;     // the scale at which the printed names can be read

// What is showing: the picture point in the middle of the map, and the scale. mapFits: the whole picture is in view,
// and stays in view when the map changes size.
let mapCam = { x: MAP_W / 2, y: MAP_H / 2, scale: 0 };
let mapFits = true;
let mapFrame = 0;
let mapHovered = null;        // the place under the mouse or the keyboard focus

// The sign on each marker, so a status never depends on colour alone. Places without a status have a dot.
const MAP_SIGNS = {
    free: "M-4.5 .5l3 3 6-6.5",
    busy: "M-4.5 0h9",
    suspended: "M-3.5-3.5l7 7M3.5-3.5l-7 7",
    closed: "M-3.5 3.5l7-7",
    missing: "M0-5V.5M0 4.5v.01"
};

// A marker's drawing, on the map, in the legend and beside search results.
function mapMarker(status) {
    return `<circle r="10"></circle><path d="${MAP_SIGNS[status] || "M0 0v.01"}"></path>`;
}

// The same marker as a small picture of its own.
function mapMarkerIcon(status) {
    return `<svg class="map-key ${status || ""}" viewBox="-12 -12 24 24" aria-hidden="true">${mapMarker(status)}</svg>`;
}

// A place's name with its status, when it has one: "Library: Free".
function mapTitle(place) {
    const state = mapState[place.key];
    return place.label + (state ? ": " + MAP_STATUS_TEXT[state.status] : "");
}

// The markers of every place, for either view.
function mapPins(attributes) {
    return MAP_PLACES.map(function (place) {
        return `<g class="map-pin" data-area="${place.key}" style="--x:${place.pin[0]}px;--y:${place.pin[1]}px" ${attributes}>${mapMarker("")}</g>`;
    }).join("");
}

function mapOutline(place) {
    return place ? "M" + placeCorners(place).map(function (corner) { return corner.join(" "); }).join("L") + "Z" : "";
}

// Draws the picture and the markers. Statuses are filled in by mapPaint() when they arrive.
function drawMap() {
    const stage = document.getElementById("map-stage");
    const box = document.getElementById("map-box");

    stage.dataset.state = "loading";
    box.innerHTML = `
        <svg class="campus-map" role="group" aria-label="Places on the campus map">
            <image width="${MAP_W}" height="${MAP_H}" aria-hidden="true"></image>
            <path class="map-shade" fill-rule="evenodd"></path>
            <path class="map-outline"></path>
            <path class="map-outline is-selected"></path>
            ${mapPins('tabindex="0" role="button"')}
        </svg>`;

    const picture = box.querySelector("image");
    picture.addEventListener("load", function () { stage.dataset.state = "ready"; });
    picture.addEventListener("error", function () { stage.dataset.state = "error"; });
    picture.setAttribute("href", "assets/images/campus-map.jpg");

    mapPaint();
    mapApplyFilter();
    mapResize();
}

// Shows each marker's status and which place is selected.
function mapPaint() {
    const box = document.getElementById("map-box");
    const selected = findPlace(selectedArea);

    document.querySelectorAll("#map-stage .map-pin").forEach(function (pin) {
        const place = findPlace(pin.dataset.area);
        const status = mapState[place.key] ? mapState[place.key].status : "";
        Object.keys(MAP_STATUS_TEXT).forEach(function (key) { pin.classList.toggle(key, key === status); });
        pin.querySelector("path").setAttribute("d", MAP_SIGNS[status] || "M0 0v.01");
        pin.classList.toggle("selected", place === selected);
        pin.setAttribute("aria-pressed", String(place === selected));
        pin.setAttribute("aria-label", mapTitle(place));
    });
    box.querySelector(".map-outline.is-selected").setAttribute("d", mapOutline(selected));
    // Everything but the selected place is shaded.
    box.querySelector(".map-shade").setAttribute("d", selected ? `M0 0H${MAP_W}V${MAP_H}H0Z` + mapOutline(selected) : "");
    mapTip();
}

// ======================================================================
// What part of the picture shows
// ======================================================================
function mapSize() {
    const box = document.getElementById("map-box");
    return { w: box ? box.clientWidth : 0, h: box ? box.clientHeight : 0 };
}

// The scale at which the whole picture is in view; it never gets smaller than that.
function mapFitScale(size) {
    return Math.min(size.w / MAP_W, size.h / MAP_H);
}

// Shows this part of the picture, kept inside its edges.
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
    mapFits = scale < fit * 1.01;
    svg.setAttribute("viewBox", [mapCam.x - w / 2, mapCam.y - h / 2, w, h].join(" "));
    svg.style.setProperty("--k", mapPinSize() / scale);
    document.getElementById("map-stage").classList.toggle("is-zoomed", !mapFits);
    mapToolState("out", mapFits);
    mapToolState("reset", mapFits);
    mapToolState("in", scale >= MAP_MAX_SCALE);
    mapTip();
}

// Markers keep their size on screen at any zoom, and are smaller while a small screen shows the whole campus.
function mapPinSize() {
    return Math.min(1.1, Math.max(0.65, 0.4 + mapCam.scale));
}

// Marks a control as having nothing left to do. It keeps the keyboard focus, unlike a disabled button.
function mapToolState(name, off) {
    document.querySelector('[data-map-tool="' + name + '"]').setAttribute("aria-disabled", String(off));
}

// Moves to this part of the picture, at once when the device asks for less motion.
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
    mapGo({ x: MAP_W / 2, y: MAP_H / 2, scale: mapFitScale(mapSize()) });
}

// The map changed size: a full view stays full, a closer one keeps its scale and middle.
function mapResize() {
    const size = mapSize();
    if (size.w) {
        mapLook(mapFits ? { x: MAP_W / 2, y: MAP_H / 2, scale: mapFitScale(size) } : mapCam);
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
// Outlines the place under the mouse or the keyboard focus and shows its name.
function mapHover(place) {
    if (place === mapHovered) {
        return;
    }
    mapHovered = place;
    document.querySelector("#map-box .map-outline").setAttribute("d", mapOutline(place));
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
// The picture point under an event.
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

// Zooms by factor and keeps the picture point that was under "from" under "to".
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

// Drag, pinch, scroll, tap and keyboard focus. With the whole map in view one finger scrolls the page as usual, and
// moves the map only once it is zoomed in (touch-action in style.css). A plain scroll wheel always scrolls the page.
function mapListen() {
    const box = document.getElementById("map-box");
    const down = new Map();  // where each pressed finger or the mouse is
    let first = null;
    let last = null;
    let dragged = false;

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
            dragged = false;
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
            mapHover(null);
        }
        box.setPointerCapture(event.pointerId);
        mapPull(last, now, last.apart && now.apart ? now.apart / last.apart : 1);
        last = now;
    });
    box.addEventListener("pointerup", release);
    box.addEventListener("pointercancel", release);
    box.addEventListener("pointerleave", function () { mapHover(null); });

    // Two fingers zoom the map, not the page.
    box.addEventListener("touchmove", function (event) {
        if (event.touches.length > 1 && event.cancelable) {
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
