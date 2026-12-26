// campus-map-3d.js: the 3D view of the campus map, built with three.js (loaded on demand from the import map in
// index.html). Its ground is the flat map's own drawing; the same roofs stand on it, on walls with windows and doors, among
// the same trees (campus-scenery.js). Rooms are coloured by status; click a place to select it.
//
// One map unit is one scene unit, with the middle of the map at the centre.

// The layout gives no building heights, windows or doors: these are only for looks. Doors are on a side with a path.
const MAP3D_WALLS = { "gym": 54, "industrial": 40, "library": 40, "faculty": 40, "guard-house": 22, "chapel": 22 };
const MAP3D_DEFAULT_WALLS = 30;
const MAP3D_DOORS = {
    "sao": "s", "bonifacio": "s", "tle lab": "s", "durian": "s", "sci lab": "e", "cr": "s", "industrial": "s", "restroom": "s", "gym": "w",
    "guidance-office": "n", "pod-office": "n", "clinic": "s", "chapel": "s", "guard-house": "e", "library": "w", "faculty": "w",
    "lawaan": "n", "dao": "n", "acacia": "n", "aguinaldo": "n", "daisy": "n", "cattleya": "n", "adelfa": "n", "atis": "n"
};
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

// Where a map point is in the scene.
function map3dX(x) {
    return x - MAP_W / 2;
}
function map3dZ(y) {
    return y - MAP_H / 2;
}

// Creates the sky and the lights.
function map3dScene(THREE) {
    const scene = new THREE.Scene();
    const sky = new THREE.Color(map3dVar("--wa-sky-2", "#e8f6fb"));
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 2200, 4000);

    const ambient = new THREE.HemisphereLight();
    map3dTint(ambient, "--m3d-sky-light", "#ffffff");
    map3dTint(ambient, "--fm-path", "#f1e3c8", "groundColor");
    map3dLevel(ambient, "intensity", 1.75, 1.15);
    scene.add(ambient);
    // Daylight sun in light mode, a cool dimmer moon in dark mode. It stands in front, on the left, so the walls are lit.
    const sun = new THREE.DirectionalLight();
    map3dTint(sun, "--m3d-sun", "#ffffff");
    map3dLevel(sun, "intensity", 1.75, 1.3);
    sun.position.set(-480, 800, 430);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -760, right: 760, top: 620, bottom: -620, near: 100, far: 2000 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.6;
    scene.add(sun);
    return scene;
}

// The flat map's ground as a picture, in the colours of the current theme.
async function map3dGround(THREE) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_W * 2}" height="${MAP_H * 2}" viewBox="0 0 ${MAP_W} ${MAP_H}">${mapGround()}</svg>`
        .replace(/var\((--[\w-]+)\)/g, function (match, name) { return map3dVar(name, "#86c86a"); });
    const picture = new Image();
    await new Promise(function (resolve, reject) {
        picture.onload = resolve;
        picture.onerror = reject;
        picture.src = "data:image/svg+xml," + encodeURIComponent(svg);
    });
    const canvas = document.createElement("canvas");
    canvas.width = MAP_W * 2;
    canvas.height = MAP_H * 2;
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;  // keeps its lines sharp at an angle
    return texture;
}

// Many copies of one shape, each at its own [x, y, z] with its own size [x, y, z], and a turn and a tint if it has them.
function map3dCopies(THREE, geometry, material, spots) {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    const copy = new THREE.Object3D();
    spots.forEach(function (spot, i) {
        copy.position.fromArray(spot.at);
        copy.scale.fromArray(spot.size);
        copy.rotation.y = spot.turn || 0;
        copy.updateMatrix();
        mesh.setMatrixAt(i, copy.matrix);
        if (spot.tint) {
            mesh.setColorAt(i, new THREE.Color().fromArray(spot.tint));
        }
    });
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
}

// Trees and hedges: a trunk, a crown and a lighter top on it, as on the flat map.
function map3dTrees(THREE, scene) {
    const leaves = function (name, fallback) {
        return map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), name, fallback);
    };
    const trees = MAP_BELTS.concat(MAP_LONE_TREES).map(function (tree) { return { x: map3dX(tree[0]), z: map3dZ(tree[1]), r: tree[2], trunk: 7 + tree[2] * 0.2 }; });
    const crowns = trees.concat(mapBushes().map(function (bush) { return { x: map3dX(bush[0]), z: map3dZ(bush[1]), r: bush[2], trunk: 0 }; }));
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const tints = [[1, 1, 1], [1.12, 1.04, 0.72], [0.8, 0.96, 1.02]];  // a third of them yellower and a third bluer, as on the flat map

    scene.add(map3dCopies(THREE, new THREE.CylinderGeometry(0.7, 1, 1, 6), map3dTint(new THREE.MeshStandardMaterial(), "--fm-trunk", "#6b4a2b"), trees.map(function (tree) {
        return { at: [tree.x, tree.trunk / 2, tree.z], size: [tree.r * 0.12, tree.trunk, tree.r * 0.12] };
    })));
    scene.add(map3dCopies(THREE, ball, leaves("--fm-leaf-mid", "#429a54"), crowns.map(function (tree, i) {
        return { at: [tree.x, tree.trunk + tree.r * 0.42, tree.z], size: [tree.r * 0.86, tree.r * 0.5, tree.r * 0.86], turn: i, tint: tints[i % 3] };
    })));
    scene.add(map3dCopies(THREE, ball, leaves("--fm-leaf-light", "#74c062"), crowns.map(function (tree, i) {
        return { at: [tree.x - tree.r * 0.12, tree.trunk + tree.r * 0.68, tree.z - tree.r * 0.06], size: [tree.r * 0.56, tree.r * 0.37, tree.r * 0.56], turn: i * 2, tint: tints[i % 3] };
    })));
}

// A flat shape with these corners, raised from height y by depth.
function map3dRaise(THREE, corners, y, depth, material) {
    const shape = new THREE.Shape(corners.map(function (corner) { return new THREE.Vector2(map3dX(corner[0]), -map3dZ(corner[1])); }));
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false }).rotateX(-Math.PI / 2), material);
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
}

// The sloping sides of a roof whose lower edge is at height y, and the lines where they meet.
function map3dRoof(THREE, roof, y, rise, material, line) {
    const sides = [];
    const edges = [];
    roofFaces(roof).forEach(function (face) {
        const points = face.map(function (point, i) { return [map3dX(point[0]), i < 2 ? y : y + rise, map3dZ(point[1])]; });
        for (let i = 2; i < points.length; i++) {
            sides.push(points[0], points[i], points[i - 1]);
        }
        for (let i = 1; i < points.length; i++) {
            edges.push(points[i], points[(i + 1) % points.length]);
        }
    });
    const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(sides.flat(), 3));
    shape.computeVertexNormals();
    const top = new THREE.Mesh(shape, material);
    top.castShadow = top.receiveShadow = true;
    const ridges = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(edges.flat(), 3)), line);
    return [top, ridges];
}

// Where the windows and the door go: along each wall that has nothing built against it, one or two rows high.
function map3dOpenings(corners, open, walls, door) {
    const windows = [];
    const doors = [];
    ["n", "e", "s", "w"].forEach(function (side, i) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const count = Math.floor((length - 6) / 17);
        const turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
        const spot = function (along, y) { return [map3dX(a[0] + (b[0] - a[0]) * along), y, map3dZ(a[1] + (b[1] - a[1]) * along)]; };
        if (open.includes(side)) {
            return;
        }
        if (door === side) {
            doors.push({ at: spot(0.5, 8.5), size: [11, 17, 2.5], turn: turn });
        }
        for (let n = 0; n < count; n++) {
            const along = 0.5 + (n - (count - 1) / 2) * 17 / length;
            (walls < 40 ? [16] : [14, 14 + walls * 0.44]).forEach(function (y) {
                if (door !== side || y > 20 || Math.abs(along - 0.5) * length > 12) {
                    windows.push({ at: spot(along, y), size: [8, 9, 1.6], turn: turn });
                }
            });
        }
    });
    return { windows: windows, doors: doors };
}

// A thick line around a place, in front of everything so no roof or tree hides it. It shows while the place is selected.
function map3dOutline(THREE, place, y) {
    const outline = new THREE.Group();
    const bar = new THREE.BoxGeometry(1, 1, 1);
    const paint = map3dTint(new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), "--accent-bright", "#f9c74f");
    const points = placeCorners(place).map(function (corner) { return new THREE.Vector3(map3dX(corner[0]), y, map3dZ(corner[1])); });

    points.forEach(function (from, i) {
        const to = points[(i + 1) % points.length];
        const edge = new THREE.Mesh(bar, paint);
        edge.position.lerpVectors(from, to, 0.5);
        edge.lookAt(to);
        edge.scale.set(5, 5, from.distanceTo(to) + 5);
        outline.add(edge);
    });
    outline.visible = false;
    return outline;
}

// Stands every building on the ground. Returns, for each place, the parts that change later: its outline, how high its
// name stands, and for buildings the solid parts to click, the details to hide when it is faded, its roof and its walls.
// The buildings without a name are together under "".
function map3dCampus(THREE, scene) {
    const places = { "": { solid: [], details: [] } };
    const box = new THREE.BoxGeometry(1, 1, 1);
    const trim = map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.8 }), "--fm-paper", "#ffffff");
    const line = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    const wood = map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.8 }), "--m3d-door", "#3a2a24");
    // Windows are dark glass by day and lit from inside at night.
    const glass = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 });
    map3dTint(glass, "--m3d-window", "#2c3946");
    map3dTint(glass, "--m3d-window-glow", "#000000", "emissive");
    map3dLevel(glass, "emissiveIntensity", 0, 0.7);

    MAP_PLACES.forEach(function (place) {
        places[place.key] = { solid: [], details: [], top: 0 };
    });
    MAP_ROOFS.forEach(function (roof) {
        const part = places[roof.key || ""];
        const walls = MAP3D_WALLS[roof.key] || MAP3D_DEFAULT_WALLS;
        const rise = Math.min(roofDepth(roof) * 0.29, 34);
        const open = roof.open || "";
        const corners = placeCorners(roof);
        // The roof reaches out over the walls, except where the next building starts.
        const inside = corners.map(function (corner, i) {
            const west = i === 0 || i === 3;
            const north = i < 2;
            return [corner[0] + (open.includes(west ? "w" : "e") ? 0 : west ? 3 : -3), corner[1] + (open.includes(north ? "n" : "s") ? 0 : north ? 3 : -3)];
        });

        // Set back a little in depth, so the lines along its edges are not lost in it.
        part.roof = part.roof || map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), "--fm-plain", "#e9b98f");
        part.wall = part.wall || map3dTint(new THREE.MeshStandardMaterial({ roughness: 0.85 }), "--fm-wall", "#fbf1e2");
        part.top = Math.max(part.top || 0, walls + rise);

        const eaves = map3dRaise(THREE, corners, walls - 1.5, 2.5, trim);
        const [top, ridges] = map3dRoof(THREE, roof, walls + 1, rise, part.roof, line);
        const solid = [top];
        const details = [eaves, ridges];
        if (roof.walkway) {
            const posts = [];
            [[inside[0], inside[3]], [inside[1], inside[2]]].forEach(function (side) {
                const count = Math.round(Math.hypot(side[1][0] - side[0][0], side[1][1] - side[0][1]) / 42);
                for (let i = 0; i <= count; i++) {
                    posts.push({ at: [map3dX(side[0][0] + (side[1][0] - side[0][0]) * i / count), walls / 2, map3dZ(side[0][1] + (side[1][1] - side[0][1]) * i / count)], size: [3, walls, 3] });
                }
            });
            details.push(map3dCopies(THREE, box, trim, posts));
        } else {
            const holes = map3dOpenings(inside, open, walls, MAP3D_DOORS[roof.key]);
            solid.push(map3dRaise(THREE, inside, 0, walls, part.wall));
            details.push(map3dCopies(THREE, box, trim, holes.windows.map(function (hole) { return { at: hole.at, size: [hole.size[0] + 2.4, hole.size[1] + 2.4, 1], turn: hole.turn }; })));
            details.push(map3dCopies(THREE, box, glass, holes.windows));
            details.push(map3dCopies(THREE, box, wood, holes.doors));
        }
        solid.forEach(function (mesh) { mesh.userData.key = roof.key || ""; });
        solid.concat(details).forEach(function (mesh) { scene.add(mesh); });
        part.solid.push(...solid);
        part.details.push(...details);
    });

    MAP_PLACES.forEach(function (place) {
        const part = places[place.key];
        part.outline = map3dOutline(THREE, place, part.roof && place.key !== "covered-bench" ? MAP3D_WALLS[place.key] || MAP3D_DEFAULT_WALLS : 2);
        scene.add(part.outline);
    });
    return places;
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
    map3dTrees(THREE, scene);
    // The third side of a box is its top.
    const lawn = map3dTint(new THREE.MeshStandardMaterial({ roughness: 1 }), "--fm-grass", "#86c86a");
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
        <p class="map3d-note">Drag to turn the view. Building heights, windows and doors are illustrative.</p>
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
        // A room's roof has the colour of its status, and its walls a pale tint of it.
        part.roof.color.set(map3dVar(state ? "--fm-" + state.status : "--fm-plain", "#8792a6"));
        part.wall.color.set(map3dVar("--fm-wall", "#fbf1e2"));
        if (state) {
            part.wall.color.lerp(part.roof.color, 0.2);
        }
        [part.wall, part.roof].forEach(function (material) {
            material.emissive.set(key && key === m.hover ? white : "#000000");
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
