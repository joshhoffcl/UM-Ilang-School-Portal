// campus-map-3d.js: the 3D view of the campus map, built with three.js (loaded on demand from the import map in
// index.html): its light, its camera, the names over the places, and what a click, a hover or the theme changes. What stands
// in it is made in campus-map-3d-model.js. The edge of a room's roof has the colour of its status.

// Where the camera stands and the point it looks at: the angled view and the view from the top.
const MAP3D_ISO = [[280, 1115, 1132], [-17, 0, 97]];
const MAP3D_TOP = [[0, 1500, 1], [0, 0, 0]];

// How much of its own colour the place under the pointer gets on top.
const MAP3D_LIT = 0.2;

// The names over the places grow and shrink a little with the buildings: they have the size in campus-map.css where a map unit
// is this many pixels, and at least and at most so much of it. mark: how high the marker under a name is at that size, and
// dot: how much of that a marker without a status fills.
const MAP3D_NAMES = { unit: 0.74, least: 0.85, most: 1.15, mark: 15, dot: 0.64 };

// The live 3D scene, or null when it is not open. map3dToken cancels a load that finishes after the user left.
let map3d = null;
let map3dToken = 0;

// True when this browser can draw WebGL.
function map3dSupported() {
    try {
        const canvas = document.createElement("canvas");
        return Boolean(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
    } catch (error) {
        return false;
    }
}

// Reads a CSS colour variable so the 3D scene follows the light/dark theme.
function map3dVar(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

// True while EduCentral is in dark mode (data-theme on <html>, set by applyTheme in theme.js).
function map3dDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
}

// Colours a material or light from a CSS variable and remembers it, so map3dTheme can recolour it later.
// prop is "color" (default), "emissive" or "groundColor".
function map3dTint(target, name, fallback, prop) {
    const key = prop || "color";
    target.userData.tint = Object.assign(target.userData.tint || {}, { [key]: [name, fallback] });
    target[key].set(map3dVar(name, fallback));
    return target;
}

// Gives a number (light intensity, window glow) one value in light mode and another in dark mode.
function map3dLevel(target, prop, light, dark) {
    target.userData.level = Object.assign(target.userData.level || {}, { [prop]: [light, dark] });
    target[prop] = map3dDark() ? dark : light;
    return target;
}

// Creates the sky and the lights.
function map3dScene(THREE) {
    const scene = new THREE.Scene();
    const sky = new THREE.Color(map3dVar("--m3d-sky", "#e8f6fb"));
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 2200, 4000);

    const ambient = new THREE.HemisphereLight();
    map3dTint(ambient, "--m3d-sky-light", "#ffffff");
    map3dTint(ambient, "--fm-path", "#dcc8a7", "groundColor");
    // At night the colours themselves are dark, so the light is about as strong as by day: a dark scene in dim light would
    // hide the roofs and the walls. Both keep the ground as bright as on the flat map.
    map3dLevel(ambient, "intensity", 1.5, 1.7);
    scene.add(ambient);
    // The sun in light mode, a cool moon in dark mode. It stands on the left as on the flat map, but a little to the front, so
    // the walls that face the viewer are lit.
    const sun = new THREE.DirectionalLight();
    map3dTint(sun, "--m3d-sun", "#ffffff");
    map3dLevel(sun, "intensity", 2.5, 2.7);
    sun.position.set(-620, 800, 270);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    // Just wide enough for the campus from there, so the shadows are as sharp as the picture allows.
    Object.assign(sun.shadow.camera, { left: -615, right: 615, top: 620, bottom: -585, near: 400, far: 1750 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.9;
    scene.add(sun);
    return scene;
}

// Loads three.js, builds the scene, camera and controls, and starts listening for clicks, hovers and resizes.
async function map3dInit(stage) {
    const token = ++map3dToken;
    stage.innerHTML = `<div class="map3d-loading" role="status">Loading 3D campus...</div>`;

    let THREE;
    let OrbitControls;
    let picture;
    try {
        THREE = await import("three");
        OrbitControls = (await import("three/addons/controls/OrbitControls.js")).OrbitControls;
        picture = await map3dGround(THREE);
    } catch (error) {
        if (token === map3dToken) {
            mapFallback2d("The 3D map could not load, so the flat map is shown instead.");
        }
        return;
    }

    if (token !== map3dToken || !stage.isConnected) {
        return;
    }

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (error) {
        mapFallback2d("This device cannot show the 3D map, so the flat map is shown instead.");
        return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;  // nothing moves, so new shadows are asked for only when they can change
    renderer.shadowMap.needsUpdate = true;

    const scene = map3dScene(THREE);
    const places = map3dCampus(THREE, scene);
    // The third side of a box is its top.
    const lawn = map3dTint(new THREE.MeshStandardMaterial({ roughness: 1 }), "--fm-grass", "#729d41");
    const ground = new THREE.Mesh(new THREE.BoxGeometry(MAP_W, 18, MAP_H), [lawn, lawn, new THREE.MeshStandardMaterial({ map: picture, roughness: 1 }), lawn, lawn, lawn]);
    ground.position.y = -9;
    ground.receiveShadow = true;
    scene.add(ground);
    const camera = new THREE.PerspectiveCamera(35, 1, 5, 5000);
    camera.position.fromArray(MAP3D_ISO[0]);

    stage.innerHTML = `
        <svg class="map3d-mark" aria-hidden="true">
            <mask id="map3d-outside" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="#fff"></rect><path></path></mask>
            <path class="map-outline is-selected" mask="url(#map3d-outside)"></path>
        </svg>
        <div class="map3d-names" aria-hidden="true">${MAP_PLACES.map(function (place) {
            return `<span class="map-name" data-area="${place.key}"><b>${mapNameRows(place).map(function (row) { return safe(row); }).join("<br>")}</b><svg viewBox="-12 -12 24 24">${mapMarker("")}</svg></span>`;
        }).join("")}</div>
        <p class="map3d-note">Drag to turn the view. Heights, walls, doors and windows are illustrative.</p>
    `;
    stage.prepend(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.minDistance = 160;
    controls.maxDistance = 2200;
    controls.maxPolarAngle = 1.38;
    controls.target.fromArray(MAP3D_ISO[1]);
    controls.listenToKeyEvents(stage);
    controls.update();

    map3d = {
        THREE: THREE, renderer: renderer, scene: scene, camera: camera, controls: controls, ground: ground, places: places,
        stage: stage, names: Array.from(stage.querySelectorAll(".map-name")), raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(),
        spots: [], marked: "", width: 0, height: 0, frame: 0, drawn: 0, fly: null, hover: "", focused: "", hidden: new Set(), down: null, token: token,
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches
    };

    controls.addEventListener("change", map3dRequest);
    controls.addEventListener("start", function () { map3d.fly = null; map3d.focused = ""; });

    map3d.resize = new ResizeObserver(map3dRequest);
    map3d.resize.observe(stage);

    const canvas = renderer.domElement;
    // Phones can drop the drawing while the browser is in the background; draw it again when they give it back.
    canvas.addEventListener("webglcontextrestored", function () {
        renderer.shadowMap.needsUpdate = true;
        map3dRequest();
    });
    canvas.addEventListener("pointermove", map3dPointerMove);
    canvas.addEventListener("pointerleave", function () { map3dHover(""); });
    canvas.addEventListener("pointerdown", function (event) { map3d.down = { x: event.clientX, y: event.clientY }; });
    canvas.addEventListener("pointerup", function (event) {
        const down = map3d.down;
        map3d.down = null;
        if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 6) {
            const key = map3dPick(event);
            if (key) {
                selectPlace(key, true);
            }
        }
    });
    stage.addEventListener("keydown", function (event) {
        if (event.target !== stage) {
            return;
        }
        const keys = { "+": "in", "=": "in", "-": "out", "r": "reset", "t": "top" };
        if (keys[event.key]) {
            event.preventDefault();
            map3dTool(keys[event.key]);
        }
    });

    mapPaint();
    mapApplyFilter();
    if (selectedArea) {
        map3dSelect(selectedArea);
    }
}

// How much to magnify so that the campus just fills a screen of this shape in the angled view, with no corner cut off and
// room for the names at the back.
function map3dFit(THREE, aspect) {
    const camera = new THREE.PerspectiveCamera(35, aspect, 5, 5000);
    camera.position.fromArray(MAP3D_ISO[0]);
    camera.lookAt(new THREE.Vector3().fromArray(MAP3D_ISO[1]));
    camera.updateMatrixWorld();
    const reach = [[-1, 90, -1], [1, 90, -1], [1, -18, 1], [-1, -18, 1]].map(function (corner) {
        const spot = new THREE.Vector3(corner[0] * MAP_W / 2, corner[1], corner[2] * MAP_H / 2).project(camera);
        return Math.max(Math.abs(spot.x), Math.abs(spot.y));
    });
    return 0.97 / Math.max.apply(null, reach);
}

// Asks for a redraw on the next animation frame (only draws when something changed).
function map3dRequest() {
    if (map3d && !map3d.frame) {
        map3d.frame = requestAnimationFrame(map3dFrame);
    }
}

// Draws one frame, moving the camera along any fly animation in progress.
function map3dFrame() {
    const now = performance.now();
    const m = map3d;
    const width = m.stage.clientWidth;
    const height = m.stage.clientHeight;
    m.frame = 0;
    if (!width || !height) {
        return;  // the flat map is open
    }
    // A new size empties the picture, so it is set here, right before drawing.
    if (width !== m.width || height !== m.height) {
        m.width = width;
        m.height = height;
        m.renderer.setSize(width, height);
        m.camera.aspect = width / height;
        m.camera.zoom = map3dFit(m.THREE, m.camera.aspect);
        m.camera.updateProjectionMatrix();
    }

    if (m.fly) {
        const k = m.fly.ms ? Math.min(1, (now - m.fly.t0) / m.fly.ms) : 1;
        const e = 1 - Math.pow(1 - k, 3);
        m.camera.position.lerpVectors(m.fly.fromPos, m.fly.pos, e);
        m.controls.target.lerpVectors(m.fly.fromTarget, m.fly.target, e);
        if (k < 1) {
            map3dRequest();
        } else {
            m.fly = null;
        }
    }

    // The place pointed at lights up in a fifth of a second. The first frame after a rest counts as a short one.
    const step = m.reduced ? 1 : Math.min(now - m.drawn, 34) / 200;
    m.drawn = now;
    Object.keys(m.places).forEach(function (key) {
        const part = m.places[key];
        part.lit = map3dToward(part.lit, key === m.hover, step);
        if (part.roof) {
            part.wall.emissiveIntensity = part.roof.emissiveIntensity = part.lit * MAP3D_LIT;
        }
    });

    m.controls.update();
    m.renderer.render(m.scene, m.camera);
    map3dMark();
    map3dPlaceNames();
}

// Moves a number one step toward 1 or 0, and asks for another frame when it is not there yet.
function map3dToward(from, on, step) {
    const to = Math.min(1, Math.max(0, from + (on ? step : -step)));
    if (to !== Number(on)) {
        map3dRequest();
    }
    return to;
}

// A point of the scene as the camera sees it. In front of the camera z is below zero.
function map3dSeen(point) {
    return point.clone().applyMatrix4(map3d.camera.matrixWorldInverse);
}

// Where such a point is on the screen, in pixels.
function map3dSpot(seen) {
    const spot = seen.clone().applyMatrix4(map3d.camera.projectionMatrix);
    return [(spot.x + 1) / 2 * map3d.width, (1 - spot.y) / 2 * map3d.height];
}

// Draws the line around the selected place over the picture, so no tree hides it: around all of its outer faces (shell) that can
// be seen from here, as one shape. It has the colour and the width of the line on the flat map (.map-outline in campus-map.css),
// from far away as from close by. The mask cuts off what is inside the shape, so no line crosses the building.
function map3dMark() {
    const m = map3d;
    const near = -m.camera.near;
    const shape = (selectedArea ? m.places[selectedArea].shell : []).map(function (corners) {
        const seen = corners.map(map3dSeen);
        // Without what is behind the camera, which would be drawn upside down.
        const face = seen.flatMap(function (a, i) {
            const b = seen[(i + 1) % seen.length];
            const cut = (a.z < near) === (b.z < near) ? [] : [a.clone().lerp(b, (near - a.z) / (b.z - a.z))];
            return (a.z < near ? [a] : []).concat(cut);
        }).map(map3dSpot);
        const turn = face.reduce(function (sum, a, i) {
            const b = face[(i + 1) % face.length];
            return sum + a[0] * b[1] - b[0] * a[1];
        }, 0);
        return turn > 0 ? mapLines(face) : "";  // clockwise on the screen too, so its outside is what is seen
    }).join("");
    const [inside, old] = m.stage.querySelectorAll(".map3d-mark path");
    // A new line fades in, as on the flat map.
    const line = m.marked === selectedArea ? old : old.cloneNode();
    if (line !== old) {
        m.marked = selectedArea;
        old.replaceWith(line);
    }
    inside.setAttribute("d", shape);
    line.setAttribute("d", shape);
}

// Puts each name over its place in the drawn scene. It stands on the same point over the building (part.anchor) whatever the
// camera does: a room's name on its marker, any other name on the point itself. A name is never moved to make room. Where it
// would cover another one or the marker of a room, only its own marker shows, and where even a marker without a status would,
// nothing does. The selected place goes first, then the nearest. The place pointed at or selected has the tip with its name and
// status over its marker instead, and the names under that make room for it.
function map3dPlaceNames() {
    const m = map3d;
    const named = m.hover || selectedArea;
    const unit = m.height / 2 * m.camera.zoom / Math.tan(m.camera.fov * Math.PI / 360) / m.controls.getDistance();
    const size = Math.min(MAP3D_NAMES.most, Math.max(MAP3D_NAMES.least, unit / MAP3D_NAMES.unit));
    const mark = MAP3D_NAMES.mark * size;
    const covers = function (a, b) { return Math.abs(a.x - b.x) < a.half + b.half && a.top < b.bottom && a.bottom > b.top; };
    if (!m.sizes) {
        m.sizes = m.names.map(function (name) { return [name.firstElementChild.offsetWidth, name.firstElementChild.offsetHeight]; });
    }
    m.spots = MAP_PLACES.map(function (place, i) {
        const seen = map3dSeen(m.places[place.key].anchor);
        const [x, y] = -seen.z > m.camera.near ? map3dSpot(seen) : [-999, -999];  // behind the camera it would be drawn upside down
        const bottom = y - (place.building ? mark : 0);
        const half = mark / 2 * (place.building ? 1 : MAP3D_NAMES.dot);
        return {
            key: place.key, i: i, far: -seen.z, x: x, y: y, room: Boolean(place.building),
            marker: { x: x, half: half, top: y - mark / 2 - half, bottom: y - mark / 2 + half },
            name: { x: x, half: m.sizes[i][0] / 2 * size, top: bottom - m.sizes[i][1] * size, bottom: bottom }
        };
    }).sort(function (a, b) { return (b.key === selectedArea) - (a.key === selectedArea) || a.far - b.far; });

    const shown = [];
    const tipped = m.spots.find(function (spot) { return spot.key === named; });
    mapShowTip(tipped ? findPlace(named) : null, tipped && tipped.x, tipped && tipped.y - mark + 14);
    if (tipped) {
        const stage = m.stage.getBoundingClientRect();
        const tip = document.getElementById("map-tip").getBoundingClientRect();
        shown.push({ x: (tip.left + tip.right) / 2 - stage.left, half: tip.width / 2, top: tip.top - stage.top, bottom: tip.bottom - stage.top });
    }
    m.spots.forEach(function (spot, order) {
        const name = m.names[spot.i];
        const free = function (box) {
            return !shown.some(function (other) { return covers(box, other); })
                && !m.spots.some(function (other) { return other !== spot && other.room && covers(box, other.marker); });
        };
        const fits = spot !== tipped && free(spot.name);
        const gone = !fits && !spot.room && spot !== tipped && !free(spot.marker);
        if (!gone) {
            shown.push(fits ? spot.name : spot.marker);
        }
        // What the pointer has to hit: the name with its marker, or the marker alone. The tip counts as the name, so a name does
        // not let go of the pointer that has just reached it.
        spot.box = gone ? null : fits || spot === tipped ? Object.assign({}, spot.name, { bottom: spot.y }) : spot.marker;
        name.classList.toggle("is-small", !fits);
        name.style.visibility = gone ? "hidden" : "";
        name.style.transform = `translate(${spot.x}px, ${spot.y}px) scale(${size}) translate(-50%, -100%)`;
        name.style.zIndex = MAP_PLACES.length - order;
    });
}

// Recolours the scene for the current light/dark theme: sky, fog, lights, trees and buildings, and a newly drawn ground.
// All of it changes in one frame, which switchTheme (theme.js) waits for and fades to together with the page.
async function map3dTheme() {
    const m = map3d;
    if (!m) {
        return;
    }
    const picture = await map3dGround(m.THREE);
    if (map3d !== m) {  // the view was closed
        picture.dispose();
        return;
    }
    if (!document.startViewTransition && !m.reduced) {
        map3dStill(m);
    }

    const sky = map3dVar("--m3d-sky", "#e8f6fb");
    m.scene.background.set(sky);
    m.scene.fog.color.set(sky);
    m.scene.traverse(function (object) {
        [object].concat(object.material || []).forEach(function (target) {
            const tint = target.userData.tint;
            const level = target.userData.level;
            Object.keys(tint || {}).forEach(function (key) {
                target[key].set(map3dVar(tint[key][0], tint[key][1]));
            });
            Object.keys(level || {}).forEach(function (key) {
                target[key] = level[key][map3dDark() ? 1 : 0];
            });
        });
    });
    const top = m.ground.material[2];
    top.map.dispose();
    top.map = picture;
    map3dPaint();
    m.renderer.render(m.scene, m.camera);  // now, also behind the flat map, so the old colours never show again
}

// For browsers that cannot fade the page as one picture: a still of the scene that fades away over it.
function map3dStill(m) {
    const canvas = m.renderer.domElement;
    const still = document.createElement("canvas");
    still.className = "map3d-still";
    still.width = canvas.width;
    still.height = canvas.height;
    m.renderer.render(m.scene, m.camera);  // a drawing can only be copied in the moment it is made
    still.getContext("2d").drawImage(canvas, 0, 0);
    canvas.after(still);
    setTimeout(function () { still.remove(); }, 300);
}

// Smoothly moves the camera (instantly when the user prefers reduced motion).
function map3dFly(pos, target) {
    const m = map3d;
    m.fly = {
        fromPos: m.camera.position.clone(), fromTarget: m.controls.target.clone(),
        pos: pos, target: target, t0: performance.now(), ms: m.reduced ? 0 : 750
    };
    map3dRequest();
}

// The controls above the map: zoom in, zoom out, reset view, and toggle top-down view.
function map3dTool(action) {
    const m = map3d;
    if (!m) {
        return;
    }
    const V = m.THREE.Vector3;
    const offset = m.camera.position.clone().sub(m.controls.target);
    m.focused = "";

    if (action === "in" || action === "out") {
        const length = Math.min(m.controls.maxDistance, Math.max(m.controls.minDistance, offset.length() * (action === "in" ? 0.72 : 1.38)));
        map3dFly(m.controls.target.clone().add(offset.setLength(length)), m.controls.target.clone());
    } else {
        const topButton = document.querySelector('[data-map-tool="top"]');
        const top = action === "top" && topButton.getAttribute("aria-pressed") !== "true";
        const view = top ? MAP3D_TOP : MAP3D_ISO;
        topButton.setAttribute("aria-pressed", String(top));
        map3dFly(new V().fromArray(view[0]), new V().fromArray(view[1]));
    }
}

// Finds which place is under the pointer: the one whose name it is on (with some room around it for a finger), or the
// building. Open ground, such as the field, has nothing raised to hit, so it is found by where the pointer meets the ground.
function map3dPick(event) {
    const m = map3d;
    const rect = m.renderer.domElement.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const room = event.pointerType === "touch" ? 8 : 0;
    const away = function (spot) { return Math.hypot(spot.x - x, (spot.box.top + spot.box.bottom) / 2 - y); };
    const named = m.spots.filter(function (spot) {
        return spot.box && !m.hidden.has(spot.key) && Math.abs(spot.x - x) <= spot.box.half + room && y >= spot.box.top - room && y <= spot.box.bottom + room;
    }).sort(function (a, b) { return away(a) - away(b); })[0];
    if (named) {
        return named.key;
    }
    m.pointer.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    m.raycaster.setFromCamera(m.pointer, m.camera);

    const bodies = Object.keys(m.places)
        .filter(function (key) { return !m.hidden.has(key); })
        .flatMap(function (key) { return m.places[key].solid; });
    const hit = m.raycaster.intersectObjects(bodies.concat(m.ground), false)[0];
    if (!hit || hit.object !== m.ground) {
        return hit ? hit.object.userData.key : "";
    }
    const place = placeAt(hit.point.x + MAP_W / 2, hit.point.z + MAP_H / 2, 0, 0);
    return place && (place.ground || !m.hidden.has(place.key)) ? place.key : "";
}

// Highlights the place under the pointer.
function map3dPointerMove(event) {
    map3dHover(event.buttons ? "" : map3dPick(event));
}

// Remembers the place under the pointer, for its highlight and its name.
function map3dHover(key) {
    if (map3d && key !== map3d.hover) {
        map3d.hover = key;
        map3d.renderer.domElement.style.cursor = key ? "pointer" : "";
        map3dRequest();
    }
}

// Recolours the places from their status and filter state. map3dFrame shows which one is selected.
function map3dPaint() {
    const m = map3d;
    if (!m) {
        return;
    }
    m.sizes = null;  // measured again, in case the letters of the names have only just arrived
    Object.keys(m.places).forEach(function (key) {
        const part = m.places[key];
        const state = key !== selectedArea && mapState[key];  // the selected place has one line around it, not two
        const dim = m.hidden.has(key);
        if (!part.roof) {
            return;
        }
        part.edge.color.set(map3dVar(state ? "--fm-" + state.status : "--m3d-trim", "#f3e9d5"));
        [part.wall, part.roof].forEach(function (material) {
            if (material.transparent !== dim) {
                material.transparent = dim;
                material.opacity = dim ? 0.2 : 1;
                material.depthWrite = !dim;
                material.needsUpdate = true;
                m.renderer.shadowMap.needsUpdate = true;
            }
        });
        part.solid.forEach(function (mesh) { mesh.castShadow = !dim; });
        part.details.forEach(function (mesh) { mesh.visible = !dim; });
    });
    map3dRequest();
}

// Turns the camera toward the selected place.
function map3dSelect(key) {
    const m = map3d;
    const place = findPlace(key);
    if (!m || !place || m.focused === key) {
        return;
    }
    m.focused = key;

    const box = placeBox(place);
    const target = new m.THREE.Vector3(map3dX(box.x + box.w / 2), 0, map3dZ(box.y + box.h / 2));
    const offset = m.camera.position.clone().sub(m.controls.target);
    offset.setLength(Math.max(box.w, box.h) * 1.1 + 400);
    map3dFly(target.clone().add(offset), target);
}

// Fades the places that the filters leave out.
function map3dFilter(hiddenKeys) {
    if (map3d) {
        map3d.hidden = new Set(hiddenKeys);
        map3dPaint();
    }
}

// Shuts the 3D view down and frees its memory (called when leaving the map page).
function map3dDispose() {
    map3dToken += 1;
    const m = map3d;
    if (!m) {
        return;
    }
    map3d = null;
    cancelAnimationFrame(m.frame);
    m.resize.disconnect();
    m.controls.dispose();
    m.scene.traverse(function (object) {
        if (object.geometry) {
            object.geometry.dispose();
        }
        [].concat(object.material || []).forEach(function (material) {
            if (material.map) {
                material.map.dispose();
            }
            material.dispose();
        });
    });
    m.renderer.dispose();
    m.renderer.domElement.remove();
}
