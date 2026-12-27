// campus-map-3d.js: the 3D view of the campus map, built with three.js (loaded on demand from the import map in
// index.html): its light, its camera, the names over the places, and what a click, a hover or the theme changes. What stands
// in it is made in campus-map-3d-model.js. The edge of a room's roof has the colour of its status.

// Where the camera stands and the point it looks at: the angled view and the view from the top.
const MAP3D_ISO = [[280, 1115, 1132], [-17, 0, 97]];
const MAP3D_TOP = [[0, 1500, 1], [0, 0, 0]];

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
    const sky = new THREE.Color(map3dVar("--wa-sky-2", "#e8f6fb"));
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 2200, 4000);

    const ambient = new THREE.HemisphereLight();
    map3dTint(ambient, "--m3d-sky-light", "#ffffff");
    map3dTint(ambient, "--fm-path", "#dcc8a7", "groundColor");
    map3dLevel(ambient, "intensity", 1.5, 1.15);
    scene.add(ambient);
    // Daylight sun in light mode, a cool dimmer moon in dark mode. It stands on the left as on the flat map, but a little to
    // the front, so the walls that face the viewer are lit.
    const sun = new THREE.DirectionalLight();
    map3dTint(sun, "--m3d-sun", "#ffffff");
    map3dLevel(sun, "intensity", 2.5, 1.5);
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
    renderer.shadowMap.autoUpdate = false;  // nothing moves, so map3dPaint asks for new shadows only when they can change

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
        <div class="map3d-names" aria-hidden="true">${MAP_PLACES.map(function (place) {
            return `<span class="map-name" data-area="${place.key}"><svg viewBox="-12 -12 24 24">${mapMarker("")}</svg><b>${safe(place.label)}</b></span>`;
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
        spots: [], width: 0, height: 0, frame: 0, fly: null, hover: "", focused: "", hidden: new Set(), down: null, token: token,
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches
    };

    controls.addEventListener("change", map3dRequest);
    controls.addEventListener("start", function () { map3d.fly = null; map3d.focused = ""; });

    map3d.resize = new ResizeObserver(map3dRequest);
    map3d.resize.observe(stage);

    // Follow EduCentral's theme (header toggle or Settings) while the map is open.
    map3d.theme = new MutationObserver(function () { map3dTheme(true); });
    map3d.theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const canvas = renderer.domElement;
    // Phones can drop the drawing while the browser is in the background; draw it again when they give it back.
    canvas.addEventListener("webglcontextrestored", map3dPaint);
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

    if (m.fade) {
        const k = Math.min(1, (now - m.fade.t0) / MAP3D_FADE_MS);
        const e = k * k * (3 - 2 * k);
        m.fade.from.forEach(function (entry, i) {
            const to = m.fade.to[i][2];
            if (typeof to === "number") {
                entry[0][entry[1]] = entry[2] + (to - entry[2]) * e;
            } else {
                entry[0][entry[1]].lerpColors(entry[2], to, e);
            }
        });
        if (k < 1) {
            map3dRequest();
        } else {
            m.fade = null;
            map3dPaint(); // re-apply any hover/selection change made during the fade
        }
    }

    m.controls.update();
    m.renderer.render(m.scene, m.camera);
    map3dPlaceNames();
}

// Where a name may stand over its place: how many pixels up, on a stem, and whether the stem is under its middle (0) or
// under one of its ends (-1, 1).
const MAP3D_STANDS = [0, 12, 24, 36, 48, 60, 72, 84, 96].flatMap(function (up) {
    return up ? [[up, 0], [up, 1], [up, -1]] : [[0, 0]];
});

// Puts each name over its place in the drawn scene: the selected one first, then the nearest, each where it covers none
// that is already there and is not cut off at the top. A name without any room shrinks to its marker. The place pointed at
// or selected shows its name and status instead.
function map3dPlaceNames() {
    const m = map3d;
    const width = m.width;
    const height = m.height;
    const named = m.hover || selectedArea;
    const phone = width < 700;  // no room for stems, so names show only where they cover no other marker
    const stands = phone ? [MAP3D_STANDS[0]] : MAP3D_STANDS;
    if (!m.widths) {
        m.names.forEach(function (name) { name.hidden = false; name.classList.remove("is-small"); });
        m.widths = m.names.map(function (name) { return name.offsetWidth; });
    }
    m.spots = MAP_PLACES.map(function (place, i) {
        const spot = new m.THREE.Vector3(map3dX(place.text[0]), m.places[place.key].top + 6, map3dZ(place.text[1])).project(m.camera);
        // Behind the camera it would be drawn upside down.
        return { key: place.key, i: i, far: spot.z, x: spot.z > 1 ? -999 : (spot.x + 1) / 2 * width, y: spot.z > 1 ? -999 : (1 - spot.y) / 2 * height, half: 9 };
    }).sort(function (a, b) { return (b.key === selectedArea) - (a.key === selectedArea) || a.far - b.far; });

    m.spots.forEach(function (spot, order) {
        const name = m.names[spot.i];
        const half = m.widths[spot.i] / 2;
        const others = m.spots.slice(0, phone ? undefined : order).filter(function (other) { return other !== spot; });
        const stand = stands.find(function (at) {
            return spot.y - at[0] > 22 && !others.some(function (other) {
                return Math.abs(other.x - spot.x - at[1] * (half - 12)) < other.half + half + 2 && Math.abs(other.y - spot.y + at[0]) < 22;
            });
        });
        const [up, aside] = stand || [0, 0];
        name.classList.toggle("is-small", !stand);
        name.style.setProperty("--stem", up + "px");
        name.style.setProperty("--aside", aside * (half - 12) + "px");
        spot.half = stand ? half : 9;
        spot.x += aside * (half - 12);
        spot.y -= up;
        name.style.setProperty("--x", spot.x + "px");
        name.style.setProperty("--y", spot.y + "px");
        name.style.zIndex = MAP_PLACES.length - order;
        name.hidden = spot.key === named;
        if (name.hidden) {
            mapShowTip(findPlace(named), spot.x, spot.y + 14);
        }
    });
    if (!named) {
        mapShowTip(null);
    }
}

const MAP3D_FADE_MS = 450;

// Every colour and light level a theme change can touch, as [object, property, value] (values are copies).
function map3dSnapshot(scene) {
    const list = [[scene, "background"], [scene.fog, "color"]];
    scene.traverse(function (object) {
        if (object.isLight) {
            list.push([object, "color"], [object, "intensity"]);
            if (object.groundColor) {
                list.push([object, "groundColor"]);
            }
        }
        [].concat(object.material || []).forEach(function (material) {
            if (material.color) {
                list.push([material, "color"]);
            }
            if (material.emissive) {
                list.push([material, "emissive"], [material, "emissiveIntensity"]);
            }
        });
    });
    return list.map(function (entry) {
        const value = entry[0][entry[1]];
        return [entry[0], entry[1], typeof value === "number" ? value : value.clone()];
    });
}

// Recolours the scene for the current light/dark theme: sky, fog, lights, trees and buildings, and a newly drawn ground.
// With animate, colours fade from the old theme to the new one (instantly for reduced motion).
function map3dTheme(animate) {
    const m = map3d;
    if (!m) {
        return;
    }
    const dark = map3dDark();
    const before = animate && !m.reduced ? map3dSnapshot(m.scene) : null;

    const sky = map3dVar("--wa-sky-2", "#e8f6fb");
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
                target[key] = level[key][dark ? 1 : 0];
            });
        });
    });
    map3dPaint();
    map3dGround(m.THREE).then(function (picture) {
        const top = m.ground.material[2];
        const current = map3d === m && dark === map3dDark();  // the view may have been closed, or the theme changed again
        const unused = current ? top.map : picture;
        if (current) {
            top.map = picture;
            map3dRequest();
        }
        unused.dispose();
    });

    if (before) {
        const after = map3dSnapshot(m.scene);
        before.forEach(function (entry) {
            if (typeof entry[2] === "number") {
                entry[0][entry[1]] = entry[2];
            } else {
                entry[0][entry[1]].copy(entry[2]);
            }
        });
        m.fade = { from: before, to: after, t0: performance.now() };
    }
    map3dRequest();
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
    const away = function (spot) { return Math.hypot(spot.x - x, spot.y - 10 - y); };
    const named = m.spots.filter(function (spot) {
        return !m.hidden.has(spot.key) && Math.abs(spot.x - x) <= spot.half + room && Math.abs(spot.y - 10 - y) <= 10 + room;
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
        map3dPaint();
    }
}

// Recolours the places from their status, selection and filter state.
function map3dPaint() {
    const m = map3d;
    if (!m) {
        return;
    }
    const white = new m.THREE.Color("#ffffff");
    m.widths = null;  // a name is wider with a status sign than without
    MAP_PLACES.forEach(function (place) { m.places[place.key].outline.visible = place.key === selectedArea; });
    Object.keys(m.places).forEach(function (key) {
        const part = m.places[key];
        const state = mapState[key];
        const dim = m.hidden.has(key);
        if (!part.roof) {
            return;
        }
        part.edge.color.set(map3dVar(state ? "--fm-" + state.status : "--m3d-trim", "#f3e9d5"));
        [part.wall, part.roof].forEach(function (material) {
            material.emissive.set(key === m.hover ? white : "#000000");
            material.emissiveIntensity = 0.12;
            if (material.transparent !== dim) {
                material.transparent = dim;
                material.opacity = dim ? 0.2 : 1;
                material.depthWrite = !dim;
                material.needsUpdate = true;
            }
        });
        part.solid.forEach(function (mesh) { mesh.castShadow = !dim; });
        part.details.forEach(function (mesh) { mesh.visible = !dim; });
    });
    m.renderer.shadowMap.needsUpdate = true;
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
    m.theme.disconnect();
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
