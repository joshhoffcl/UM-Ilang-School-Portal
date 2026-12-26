// campus-map-3d.js: the 3D view of the campus map, built with three.js (loaded on demand from the import map
// in index.html). It is the official layout picture laid flat, with every building on it raised and the flat map's
// markers above it. Rooms' walls are coloured by status; click a place to select it.

// Picture pixels to scene units: the campus is 1000 units wide, with the middle of the picture at the centre.
const MAP3D_SCALE = 1000 / MAP_W;
// The layout gives no heights, so every building is raised the same.
const MAP3D_HEIGHT = 24;
// Roofs on the layout without a readable name: raised like the others, but they cannot be selected.
const MAP3D_UNNAMED = [
    [[173, 68], [200, 68], [200, 96], [173, 96]],
    [[239, 201], [340, 201], [340, 248], [239, 248]],
    [[239, 458], [354, 458], [354, 513], [239, 513]],
    [[107, 349], [140, 344], [171, 532], [137, 537]],
    [[47, 504], [206, 504], [206, 583], [47, 583]]
];
// The two camera positions: angled view and top-down view.
const MAP3D_ISO = [170, 960, 720];
const MAP3D_TOP = [0, 1150, 1];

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
// prop is "color" (default) or "groundColor".
function map3dTint(target, name, fallback, prop) {
    const key = prop || "color";
    target.userData.tint = Object.assign(target.userData.tint || {}, { [key]: [name, fallback] });
    target[key].set(map3dVar(name, fallback));
    return target;
}

// Gives a light one brightness in light mode and another in dark mode.
function map3dLevel(target, prop, light, dark) {
    target.userData.level = Object.assign(target.userData.level || {}, { [prop]: [light, dark] });
    target[prop] = map3dDark() ? dark : light;
    return target;
}

// Where a picture point is in the scene.
function map3dX(x) {
    return (x - MAP_W / 2) * MAP3D_SCALE;
}
function map3dZ(y) {
    return (y - MAP_H / 2) * MAP3D_SCALE;
}

// The colour of a place's walls: its room status, or plain for a place without one.
function map3dColor(place) {
    const state = mapState[place.key];
    return map3dVar(state ? "--fm-" + state.status : "--m3d-wall", "#8792a6");
}

// Creates the sky and the lights.
function map3dScene(THREE) {
    const scene = new THREE.Scene();
    const sky = new THREE.Color(map3dVar("--wa-sky-2", "#e8f6fb"));
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 1500, 2800);

    const ambient = new THREE.HemisphereLight();
    map3dTint(ambient, "--m3d-sky-light", "#ffffff");
    map3dTint(ambient, "--m3d-grass", "#86c86a", "groundColor");
    map3dLevel(ambient, "intensity", 1.7, 1.05);
    scene.add(ambient);
    // Daylight sun in light mode, a cool dimmer moon in dark mode. It stands in front, so the coloured walls are lit.
    const sun = new THREE.DirectionalLight();
    map3dTint(sun, "--m3d-sun", "#ffffff");
    map3dLevel(sun, "intensity", 1.9, 1.2);
    sun.position.set(-360, 620, 300);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -580, right: 580, top: 420, bottom: -420, near: 100, far: 1500 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    return scene;
}

// A building: its outline raised, with the part of the picture that it covers as its roof.
function map3dBlock(THREE, corners, roof, wall) {
    const shape = new THREE.Shape(corners.map(function (corner) { return new THREE.Vector2(map3dX(corner[0]), -map3dZ(corner[1])); }));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: MAP3D_HEIGHT, bevelEnabled: false }).rotateX(-Math.PI / 2);
    const at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
        geometry.attributes.uv.setXY(i, at.getX(i) / 1000 + 0.5, 0.5 - at.getZ(i) / (MAP_H * MAP3D_SCALE));
    }
    const block = new THREE.Mesh(geometry, [roof, wall]);
    block.castShadow = block.receiveShadow = true;
    return block;
}

// A line around a place, thick enough to see from any side. It shows while the place is selected.
function map3dOutline(THREE, place) {
    const outline = new THREE.Group();
    const bar = new THREE.BoxGeometry(1, 1, 1);
    const paint = map3dTint(new THREE.MeshBasicMaterial(), "--accent-bright", "#f9c74f");
    const y = place.ground ? 1 : MAP3D_HEIGHT;
    const points = placeCorners(place).map(function (corner) { return new THREE.Vector3(map3dX(corner[0]), y, map3dZ(corner[1])); });

    points.forEach(function (from, i) {
        const to = points[(i + 1) % points.length];
        const edge = new THREE.Mesh(bar, paint);
        edge.position.lerpVectors(from, to, 0.5);
        edge.lookAt(to);
        edge.scale.set(4, 4, from.distanceTo(to) + 4);
        outline.add(edge);
    });
    outline.visible = false;
    return outline;
}

// Lays the picture down as the ground and raises every building on it. Returns the parts that change later: the
// ground, and for each place its outline and (for buildings) body, roof and wall.
function map3dCampus(THREE, scene, picture) {
    const paper = new THREE.MeshStandardMaterial({ map: picture, roughness: 1 });
    const grass = map3dTint(new THREE.MeshStandardMaterial({ roughness: 1 }), "--m3d-grass", "#86c86a");
    const plain = map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.8 }), "--m3d-wall", "#e9dccb");
    const places = {};

    // The third side of a box is its top.
    const ground = new THREE.Mesh(new THREE.BoxGeometry(1000, 14, MAP_H * MAP3D_SCALE), [grass, grass, paper, grass, grass, grass]);
    ground.position.y = -7;
    ground.receiveShadow = true;
    scene.add(ground);

    MAP3D_UNNAMED.forEach(function (corners) { scene.add(map3dBlock(THREE, corners, paper, plain)); });

    MAP_PLACES.forEach(function (place) {
        const part = { outline: map3dOutline(THREE, place) };
        scene.add(part.outline);
        if (!place.ground) {
            part.roof = paper.clone();
            part.wall = new THREE.MeshStandardMaterial({ roughness: 0.75 });
            part.body = map3dBlock(THREE, placeCorners(place), part.roof, part.wall);
            part.body.userData.key = place.key;
            scene.add(part.body);
        }
        places[place.key] = part;
    });

    return { ground: ground, places: places };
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
        picture = await new THREE.TextureLoader().loadAsync("assets/images/campus-map.jpg");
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
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.anisotropy = renderer.capabilities.getMaxAnisotropy();  // keeps the printed names sharp at an angle

    const scene = map3dScene(THREE);
    const campus = map3dCampus(THREE, scene, picture);
    const camera = new THREE.PerspectiveCamera(35, 1, 5, 4000);
    camera.position.set(MAP3D_ISO[0], MAP3D_ISO[1], MAP3D_ISO[2]);

    stage.innerHTML = `
        <svg class="map3d-pins" aria-hidden="true">${mapPins("")}</svg>
        <p class="map3d-note">Drag to turn the view. The layout gives no building heights, so all are drawn the same.</p>
    `;
    stage.prepend(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.minDistance = 120;
    controls.maxDistance = 1600;
    controls.maxPolarAngle = 1.38;
    controls.listenToKeyEvents(stage);
    controls.update();

    map3d = {
        THREE: THREE, renderer: renderer, scene: scene, camera: camera, controls: controls, ground: campus.ground, places: campus.places,
        stage: stage, pins: stage.querySelectorAll(".map-pin"), raycaster: new THREE.Raycaster(), pointer: new THREE.Vector2(),
        frame: 0, fly: null, hover: "", focused: "", hidden: new Set(), down: null, token: token,
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches
    };

    controls.addEventListener("change", map3dRequest);
    controls.addEventListener("start", function () { map3d.fly = null; map3d.focused = ""; });

    map3d.resize = new ResizeObserver(function () {
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        if (!width || !height) {
            return;
        }
        renderer.setSize(width, height);
        camera.aspect = width / height;
        // Zoomed out enough that no corner of the campus is cut off; more so on narrow screens.
        camera.zoom = Math.min(1, camera.aspect / 1.75);
        camera.updateProjectionMatrix();
        map3dRequest();
    });
    map3d.resize.observe(stage);

    // Follow EduCentral's theme (header toggle or Settings) while the map is open.
    map3d.theme = new MutationObserver(function () { map3dTheme(true); });
    map3d.theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const canvas = renderer.domElement;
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
    m.frame = 0;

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
    map3dPlacePins();
}

// Puts each marker over its place in the drawn scene, and the name over the one pointed at or selected.
function map3dPlacePins() {
    const m = map3d;
    const width = m.stage.clientWidth;
    const height = m.stage.clientHeight;
    const named = findPlace(m.hover || selectedArea);
    if (!width) {
        return;  // the flat map is open
    }
    MAP_PLACES.forEach(function (place, i) {
        const spot = new m.THREE.Vector3(map3dX(place.pin[0]), place.ground ? 0 : MAP3D_HEIGHT, map3dZ(place.pin[1])).project(m.camera);
        const behind = spot.z > 1;  // behind the camera, where it would be drawn upside down
        const x = behind ? -99 : (spot.x + 1) / 2 * width;
        const y = behind ? -99 : (1 - spot.y) / 2 * height;
        m.pins[i].style.setProperty("--x", x + "px");
        m.pins[i].style.setProperty("--y", y + "px");
        if (place === named) {
            mapShowTip(place, x, y);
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

// Recolours the scene for the current light/dark theme: sky, fog, lights, ground and building statuses.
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
        map3dFly(new V(view[0], view[1], view[2]), new V(0, 0, 0));
    }
}

// Finds which place is under the pointer. Open ground, such as the field, has nothing raised to hit, so it is found by
// where the pointer meets the picture.
function map3dPick(event) {
    const m = map3d;
    const rect = m.renderer.domElement.getBoundingClientRect();
    m.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    m.raycaster.setFromCamera(m.pointer, m.camera);

    const bodies = Object.keys(m.places)
        .filter(function (key) { return m.places[key].body && !m.hidden.has(key); })
        .map(function (key) { return m.places[key].body; });
    const hit = m.raycaster.intersectObjects(bodies.concat(m.ground), false)[0];
    if (!hit || hit.object !== m.ground) {
        return hit ? hit.object.userData.key : "";
    }
    const place = placeAt(hit.point.x / MAP3D_SCALE + MAP_W / 2, hit.point.z / MAP3D_SCALE + MAP_H / 2, 0, 0);
    return place && place.ground ? place.key : "";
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
    MAP_PLACES.forEach(function (place) {
        const part = m.places[place.key];
        const dim = m.hidden.has(place.key);

        part.outline.visible = place.key === selectedArea;
        if (!part.body) {
            return;
        }
        part.wall.color.set(map3dColor(place));
        [part.wall, part.roof].forEach(function (material) {
            material.emissive.set(place.key === m.hover ? "#ffffff" : "#000000");
            material.emissiveIntensity = 0.08;
            if (material.transparent !== dim) {
                material.transparent = dim;
                material.opacity = dim ? 0.2 : 1;
                material.depthWrite = !dim;
                material.needsUpdate = true;
            }
        });
        part.body.castShadow = !dim;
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
    offset.setLength(Math.max(box.w, box.h) * MAP3D_SCALE * 2.2 + 220);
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
