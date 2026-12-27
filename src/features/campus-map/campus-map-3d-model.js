// campus-map-3d-model.js: what stands in the 3D view of the campus map: the ground, which is the flat map's own drawing, the
// buildings (campus-buildings.js), and the trees, hedges, fences and benches (campus-scenery.js). The camera, the light,
// the names and the clicks are in campus-map-3d.js.
//
// One map unit is one scene unit, with the middle of the map at the centre. Spots are written as [x, y, height], with x and
// y as on the flat map. Colours that follow the light or dark theme are set with map3dTint (campus-map-3d.js).

// Where a map point is in the scene.
function map3dX(x) {
    return x - MAP_W / 2;
}
function map3dZ(y) {
    return y - MAP_H / 2;
}

// Collects flat pieces, so that a building is drawn in one go however many it has.
function map3dPieces(THREE) {
    const at = [];
    const paints = [];
    const tiles = [];
    const paint = new THREE.Color();
    const pieces = {
        // A flat piece with these corners, clockwise as seen from outside: light and shadows go by the way it faces. shades:
        // how light each corner is. map: where each is on the tiles.
        flat: function (corners, color, shades, map) {
            paint.set(color);
            for (let i = 2; i < corners.length; i++) {
                [0, i, i - 1].forEach(function (n) {
                    const shade = shades ? shades[n] : 1;
                    at.push(map3dX(corners[n][0]), corners[n][2], map3dZ(corners[n][1]));
                    paints.push(paint.r * shade, paint.g * shade, paint.b * shade);
                    tiles.push(map ? map[n][0] : 0.1, map ? map[n][1] : 0.1);
                });
            }
        },
        // A straight beam from one spot to another. An upright one has its width along x. On a roof the courses of tiles run
        // across it.
        bar: function (from, to, wide, high, color) {
            const [x, y, z] = to.map(function (n, i) { return n - from[i]; });
            const level = Math.hypot(x, y);
            const long = Math.hypot(level, z);
            const side = level > 0.01 ? [-y / level, x / level, 0] : [1, 0, 0];
            const up = level > 0.01 ? [-x * z / level / long, -y * z / level / long, level / long] : [0, 1, 0];
            const ends = [from, to].map(function (end) {
                return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(function (k) {
                    return end.map(function (n, i) { return n + side[i] * k[0] * wide / 2 + up[i] * k[1] * high / 2; });
                });
            });
            pieces.flat(ends[0], color);
            pieces.flat(ends[1].slice().reverse(), color);
            ends[0].forEach(function (corner, i) {
                pieces.flat([corner, ends[1][i], ends[1][(i + 1) % 4], ends[0][(i + 1) % 4]], color, null, [[0.1, 0], [0.1, long / 16.5], [0.1, long / 16.5], [0.1, 0]]);
            });
        },
        mesh: function (material) {
            const shape = new THREE.BufferGeometry();
            shape.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
            shape.setAttribute("color", new THREE.Float32BufferAttribute(paints, 3));
            shape.setAttribute("uv", new THREE.Float32BufferAttribute(tiles, 2));
            shape.computeVertexNormals();
            const mesh = new THREE.Mesh(shape, material);
            mesh.castShadow = mesh.receiveShadow = true;
            return mesh;
        }
    };
    return pieces;
}

// A small picture that repeats over a surface, drawn once. It is grey: the colour comes from the material.
function map3dPicture(THREE, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    draw(canvas.getContext("2d"));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;  // keeps its lines sharp at an angle
    return texture;
}

// ======================================================================
// Ground
// ======================================================================
// The flat map's ground as a picture, in the colours of the current theme.
async function map3dGround(THREE) {
    const dark = map3dDark();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_W * 2}" height="${MAP_H * 2}" viewBox="0 0 ${MAP_W} ${MAP_H}">${mapGround()}</svg>`
        .replace(/var\((--[\w-]+)\)/g, function (match, name) { return map3dVar(name, "#729d41"); });
    const picture = new Image();
    await new Promise(function (resolve, reject) {
        picture.onload = resolve;
        picture.onerror = reject;
        picture.src = "data:image/svg+xml," + encodeURIComponent(svg);
    });
    if (dark !== map3dDark()) {
        return map3dGround(THREE);  // the theme changed in the meantime
    }
    const canvas = document.createElement("canvas");
    canvas.width = MAP_W * 2;
    canvas.height = MAP_H * 2;
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

// ======================================================================
// Trees, hedges, fences and benches
// ======================================================================
// Trees by the balls of leaves in their crown, each [x, y, height, radius] for a tree one unit in radius and 1.6 high, and
// how high the trunk goes. The first has a wide crown, the second a round one, the third a loose one; the last is a bush.
const MAP3D_TREES = [
    { trunk: 0.7, crown: [[0, 0, 1.02, 0.56], [0.5, 0.08, 0.86, 0.46], [0.1, 0.52, 0.8, 0.45], [-0.46, 0.3, 0.88, 0.46], [-0.4, -0.38, 0.82, 0.46], [0.2, -0.5, 0.9, 0.46], [0.08, 0.05, 1.28, 0.34]] },
    { trunk: 0.6, crown: [[0, 0, 0.98, 0.6], [0.34, 0.26, 0.84, 0.5], [-0.4, 0.14, 0.8, 0.5], [0.04, -0.42, 0.88, 0.48], [-0.08, 0.06, 1.24, 0.38]] },
    { trunk: 0.8, crown: [[-0.3, 0.2, 0.98, 0.48], [0.4, 0.16, 0.86, 0.46], [0.02, -0.42, 0.94, 0.46], [-0.42, -0.34, 0.8, 0.36], [0.1, 0.5, 0.78, 0.38], [0.06, 0, 1.24, 0.36]] },
    { trunk: 0, crown: [[0.1, 0.1, 0.62, 0.62], [-0.38, -0.2, 0.5, 0.52], [0.34, -0.36, 0.48, 0.5]] }
];

// The shape of such a tree: the leaves get darker toward the bottom, as little light comes there.
function map3dTree(THREE, tree) {
    const at = [];
    const paints = [];
    const facing = [];
    const tiles = [];
    const add = function (shape, x, y, z, size, paint) {
        const spots = shape.getAttribute("position");
        const map = shape.getAttribute("uv");
        for (let i = 0; i < spots.count; i++) {
            const n = [spots.getX(i), spots.getY(i), spots.getZ(i)];
            // An uneven ball: the same spot always moves the same way, so its sides stay closed.
            const bump = paint ? 1 : 1 + 0.13 * Math.sin(n[0] * 7 + x * 20) * Math.cos(n[2] * 6 + n[1] * 5 + z * 20);
            const spot = [x + n[0] * size[0] * bump, y + n[1] * size[1] * bump, z + n[2] * size[0] * bump];
            const light = Math.min(1.12, 0.3 + spot[1] * 0.56);
            at.push(...spot);
            facing.push(...n);
            paints.push(...(paint || [light, light, light]));
            tiles.push(map.getX(i) * 3, map.getY(i) * 2);
        }
    };
    if (tree.trunk) {
        // Brown, once it is multiplied with the green of the leaves.
        add(new THREE.CylinderGeometry(0.75, 1, 1, 6).toNonIndexed(), 0, tree.trunk / 2, 0, [0.085, tree.trunk], [0.5, 0.17, 0.32]);
    }
    tree.crown.forEach(function (ball) {
        add(new THREE.IcosahedronGeometry(1, 1), ball[0], ball[2], ball[1], [ball[3], ball[3] * 0.86]);
    });
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(facing, 3));
    shape.setAttribute("color", new THREE.Float32BufferAttribute(paints, 3));
    shape.setAttribute("uv", new THREE.Float32BufferAttribute(tiles, 2));
    return shape;
}

// Every tree and bush. All of a kind are drawn in one go, each at its own spot, turned, and in its own shade of green.
function map3dTrees(THREE, scene) {
    const leaves = map3dPicture(THREE, function (pen) {
        pen.fillStyle = "#9c9c9c";
        pen.fillRect(0, 0, 128, 128);
        mapScatter(520, 128).forEach(function (spot, i) {
            const light = 105 + i * 37 % 150;
            pen.fillStyle = `rgb(${light}, ${light}, ${light})`;
            pen.beginPath();
            pen.ellipse(spot[0], spot[1], 5, 2.4, i * 2.4, 0, 7);
            pen.fill();
        });
    });
    const look = map3dTint(new THREE.MeshLambertMaterial({ map: leaves, vertexColors: true }), "--m3d-leaf", "#a4cf63");
    const tints = [[1, 1, 1], [1.14, 1.02, 0.7], [0.78, 0.97, 0.98]];  // a third of them yellower and a third bluer, as on the flat map
    const trees = MAP_BELTS.concat(MAP_LONE_TREES).map(function (tree, i) { return tree.concat(i % 3); })
        .concat(mapBushes().map(function (bush) { return bush.concat(3); }));

    MAP3D_TREES.forEach(function (tree, kind) {
        const spots = trees.filter(function (spot) { return spot[3] === kind; });
        const mesh = new THREE.InstancedMesh(map3dTree(THREE, tree), look, spots.length);
        const copy = new THREE.Object3D();
        spots.forEach(function (spot, i) {
            copy.position.set(map3dX(spot[0]), 0, map3dZ(spot[1]));
            copy.scale.set(spot[2], tree.trunk ? (13 + spot[2]) / 1.6 : 11, spot[2]);
            copy.rotation.y = i * 2.4;
            copy.updateMatrix();
            mesh.setMatrixAt(i, copy.matrix);
            mesh.setColorAt(i, new THREE.Color().fromArray(tints[(i + kind) % 3]));
        });
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
    });
}

// The fences with their gates, and the benches.
function map3dYard(THREE, scene) {
    const yard = map3dPieces(THREE);
    const fence = function (line, post, high, gap, color) {
        const count = Math.round(mapApart(line[0], line[1]) / gap);
        for (let i = 0; i <= count; i++) {
            const spot = mapBetween(line[0], line[1], i / count);
            yard.bar(spot.concat(0), spot.concat(high), post, post, color);
        }
        [0.3, 0.6, 0.88].forEach(function (k) { yard.bar(line[0].concat(high * k), line[1].concat(high * k), 0.7, 0.9, color); });
    };
    MAP_FENCES.forEach(function (line) { fence(line, 1.6, 12, 11, "#77695a"); });
    MAP_GATES.forEach(function (line) { fence(line, 1.3, 13, 4, "#5c6670"); });
    MAP_BENCHES.forEach(function (bench) {
        const [x, y, w, h] = bench;
        const [from, to] = w > h ? [[x, y + h / 2], [x + w, y + h / 2]] : [[x + w / 2, y], [x + w / 2, y + h]];
        yard.bar(mapBetween(from, to, 0.08).concat(2), mapBetween(from, to, 0.92).concat(2), Math.min(w, h) - 2.4, 4, "#a59d8c");
        yard.bar(from.concat(4.8), to.concat(4.8), Math.min(w, h), 1.6, "#a47c4e");
    });
    scene.add(yard.mesh(map3dTint(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), "--m3d-building", "#ffffff")));
}

// ======================================================================
// Buildings
// ======================================================================
const MAP3D_NAME_UP = 5;           // how far over the top of its building a name stands
const MAP3D_TRIM = "#fbf5e8";      // window frames, posts and the like
const MAP3D_STONE = "#c9c2b3";     // steps and floors

// What all buildings share: the tiles of the roofs, the sheets of a metal roof, and the glass, which is dark by day and lit
// from inside at night.
function map3dLooks(THREE) {
    const glass = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.35, side: THREE.DoubleSide });
    map3dTint(glass, "--m3d-window", "#3a4f60");
    map3dTint(glass, "--m3d-window-glow", "#000000", "emissive");
    map3dLevel(glass, "emissiveIntensity", 0, 0.75);
    return {
        glass: glass,
        // Four ribs of tiles in three courses, each course over the next one down.
        tiles: map3dPicture(THREE, function (pen) {
            for (let i = 0; i < 12; i++) {
                const x = i % 4 * 32;
                const y = Math.floor(i / 4) * 128 / 3;
                const light = 232 - i * 7 % 5 * 9;
                const rib = pen.createLinearGradient(x, 0, x + 32, 0);
                [[0, 0.5], [0.16, 0.74], [0.45, 1], [0.72, 0.88], [0.92, 0.6], [1, 0.48]].forEach(function (stop) {
                    rib.addColorStop(stop[0], `rgb(${[1, 1, 1].map(function () { return Math.round(light * stop[1]); }).join()})`);
                });
                pen.fillStyle = rib;
                pen.fillRect(x, y, 32, 43);
                const under = pen.createLinearGradient(0, y, 0, y + 11);
                under.addColorStop(0, "rgba(0, 0, 0, .36)");
                under.addColorStop(1, "rgba(0, 0, 0, 0)");
                pen.fillStyle = under;
                pen.fillRect(x, y, 32, 11);
            }
        }),
        sheets: map3dPicture(THREE, function (pen) {
            pen.fillStyle = "#ececec";
            pen.fillRect(0, 0, 128, 128);
            for (let i = 0; i < 4; i++) {
                pen.fillStyle = "#a9a9a9";
                pen.fillRect(i * 32, 0, 4, 128);
                pen.fillStyle = "#ffffff";
                pen.fillRect(i * 32 + 4, 0, 3, 128);
            }
        })
    };
}

// One side of a building, with all that is on it (placeWalls in campus-buildings.js).
function map3dWall(side, built, body, glass) {
    const [wall, foot, doorPaint] = built.paint;
    const length = mapApart(side.a, side.b);
    // A spot on this side: so far along it, so far out from it, and so high.
    const spot = function (far, out, high) {
        const at = mapBetween(side.a, side.b, far / length);
        return [at[0] + side.out[0] * out, at[1] + side.out[1] * out, high];
    };
    // A box against the wall, by the middle of it, its width, and how far it stands out.
    const panel = function (pieces, far, wide, low, high, out, color) {
        pieces.bar(spot(far - wide / 2, out / 2, (low + high) / 2), spot(far + wide / 2, out / 2, (low + high) / 2), out, high - low, color);
    };

    // The wall is a little darker at the top, under the roof.
    body.flat([spot(0, 0, 0), spot(length, 0, 0), spot(length, 0, built.walls), spot(0, 0, built.walls)], wall, [0.94, 0.94, 0.74, 0.74]);
    if (side.joined) {
        return;
    }
    panel(body, length / 2, length + 1, 0, 5, 0.6, foot);

    const [, windowHigh, sill] = built.windows;
    const [doorWide, doorHigh] = built.door;
    if (built.extra === "ribs") {
        for (let far = 4; far < length - 2; far += 7) {
            panel(body, far, 1.6, 5, built.walls, 0.5, "#b4b9ba");
        }
    }
    side.windows.forEach(function (window, i) {
        const [far, wide] = window;
        const top = sill + windowHigh;
        const next = side.windows[i + 1];
        panel(body, far, wide + 2.6, sill - 1.3, top + 1.3, 0.8, MAP3D_TRIM);
        panel(glass, far, wide, sill, top, 1.1, "#ffffff");
        for (let n = 1; n < Math.round(wide / 6); n++) {
            panel(body, far - wide / 2 + wide * n / Math.round(wide / 6), 0.8, sill, top, 1.4, MAP3D_TRIM);
        }
        panel(body, far, wide, top - windowHigh * 0.32, top - windowHigh * 0.32 + 0.7, 1.4, MAP3D_TRIM);
        panel(body, far, wide + 4, sill - 2.4, sill - 1.3, 2.4, MAP3D_STONE);
        if (built.extra === "awnings") {
            for (let n = 0; n < 6; n++) {
                const from = far - wide / 2 - 1.5 + (wide + 3) * n / 6;
                const to = from + (wide + 3) / 6;
                body.flat([spot(from, 0.5, top + 5), spot(from, 8, top + 0.5), spot(to, 8, top + 0.5), spot(to, 0.5, top + 5)], n % 2 ? "#fdf6e6" : "#c8412f");
            }
        }
        if (built.extra === "piers" && next && next[0] - far < built.windows[3] * 1.5) {
            const middle = (far + next[0]) / 2;
            const over = side.doors.some(function (door) { return Math.abs(door - middle) < doorWide / 2 + 5; });
            panel(body, middle, 4.5, over ? doorHigh + 6 : 0, built.walls, 2.2, "#d6cdbb");
        }
    });
    side.doors.forEach(function (far) {
        panel(body, far, doorWide + 3, 0, doorHigh + 1.5, 0.9, MAP3D_TRIM);
        panel(body, far, doorWide, 0, doorHigh, 1.4, doorPaint);
        if (built.kind === "workshop") {
            for (let y = 3; y < doorHigh; y += 3) {
                panel(body, far, doorWide, y, y + 0.7, 1.9, "#b3babd");
            }
        } else if (doorWide > 14) {
            panel(body, far, 0.7, 0, doorHigh, 1.7, "#3b2a22");
        }
        if (!side.porch) {
            panel(body, far, doorWide + 8, 0, 1.4, 6, MAP3D_STONE);
            panel(body, far, doorWide + 8, doorHigh + 2.6, doorHigh + 4, 8, MAP3D_TRIM);
        }
    });
    side.units.forEach(function (far) {
        panel(body, far, 8, 3.5, 9, 4, "#eceff0");
        panel(body, far, 5, 4.3, 8.2, 4.3, "#8d979c");
    });
    side.pipes.forEach(function (far) {
        body.bar(spot(far, 0, 8), spot(far, 5.6, 8), 1.6, 1.6, "#aeb6b9");
        body.bar(spot(far, 5.6, 8), spot(far, 5.6, built.walls + 12), 1.8, 1.8, "#aeb6b9");
        body.bar(spot(far, 5.6, built.walls + 12), spot(far, 5.6, built.walls + 13.5), 3.2, 3.2, "#8f989c");
    });
    side.signs.forEach(function (far) {
        panel(body, far, 9, 17, 26, 1.4, "#ffffff");
        panel(body, far, 6.6, 20.4, 22.6, 1.9, "#1f8f63");
        panel(body, far, 2.2, 18.2, 24.8, 1.9, "#1f8f63");
    });
    if (side.porch) {
        // The corridor: a floor along the wall, and posts under the edge of the roof.
        const reach = MAP_PORCH - 2.5;
        const [from, long] = side.bay;
        const count = Math.round(long / 28);
        body.bar(spot(0, reach / 2, 0.8), spot(length, reach / 2, 0.8), reach + 2, 1.6, MAP3D_STONE);
        body.bar(spot(0, reach, built.walls - 3), spot(length, reach, built.walls - 3), 1.8, 3, MAP3D_TRIM);
        for (let i = 0; i < count; i++) {
            const far = from + long * (i + 0.5) / count;
            body.bar(spot(far, reach, 0), spot(far, reach, built.walls - 2), 2.6, 2.6, MAP3D_TRIM);
            body.bar(spot(far, reach, 0), spot(far, reach, 5), 3.6, 3.6, foot);
        }
    }
}

// A building. Returns the parts that change later: the solid ones to click, the details to hide when it is faded, the
// materials of its roof, its walls and the band along its eaves, how high it is, and its shell: the roof and the sides under its
// free edges, down to the ground, each clockwise as seen from outside, for the line around it (map3dMark). A building without a
// name stops a click like any other, but its key is empty, so nothing is selected.
function map3dBuilding(THREE, place, looks) {
    const built = Object.assign({ kind: place.kind }, mapBuilt(place));
    const [body, glass, tiles, band] = [0, 1, 2, 3].map(function () { return map3dPieces(THREE); });
    const parts = placeRoofs(place);
    const metal = parts[0].roof.metal;
    const shell = built.paved ? map3dFloor(place) : [];
    const addSide = function (a, b) { shell.push([a.concat(0), b.concat(0), b.concat(built.walls), a.concat(built.walls)]); };
    let top = 0;

    if (!built.open) {
        placeWalls(place).flat().forEach(function (side) { map3dWall(side, built, body, glass); });
    }
    (built.posts || []).forEach(function (row) {
        const [from, to, count, high] = row;
        for (let i = 0; i < count; i++) {
            const spot = mapBetween(from, to, i / (count - 1));
            body.bar(spot.concat(0), spot.concat(high - 1), 3, 3, MAP3D_TRIM);
            body.bar(spot.concat(0), spot.concat(3.5), 4.8, 4.8, MAP3D_STONE);
        }
        body.bar(from.concat(high - 3.4), to.concat(high - 3.4), 2, 3, MAP3D_TRIM);
    });

    parts.forEach(function (part) {
        const base = built.walls;
        const lift = function (more) { return function (corner) { return [corner[0], corner[1], (corner[2] || 0) + base + more]; }; };
        part.faces.forEach(function (face) {
            const [a, b] = face.eave;
            const out = mapFacing(a, b);
            top = Math.max.apply(null, [top].concat(face.at.map(function (corner) { return corner[2] + base; })));
            // Ribs run up the slope, 4.4 apart, and courses along it, 5.5 apart: one picture is four by three.
            tiles.flat(face.at.map(lift(0)), "#ffffff", null, face.at.map(function (corner) {
                const [x, y] = [corner[0] - a[0], corner[1] - a[1]];
                return [(x * -out[1] + y * out[0]) / 17.6, -(x * out[0] + y * out[1]) * Math.hypot(1, face.steep) / 16.5];
            }));
            shell.push(face.at.map(lift(0)));
            if (!part.roof.low) {
                body.flat(face.at.map(function (corner) { return [corner[0], corner[1], base - 1.6]; }).reverse(), "#d9c9ae");
            }
            if (face.edge) {
                band.bar(face.edge[0].concat(base - 0.5), face.edge[1].concat(base - 0.5), 1.8, 3.2, "#ffffff");
                addSide(face.edge[0], face.edge[1]);
            }
        });
        part.ridges.forEach(function (line) { tiles.bar(lift(0.2)(line[0]), lift(0.2)(line[1]), 2, 1.6, "#ffffff"); });
        if (!part.roof.seamless) {
            part.cuts.forEach(function (line) { body.bar(lift(0.2)(line[0]), lift(0.2)(line[1]), 1, 1.2, "#efe3cf"); });
        }
        if (part.roof.front) {
            // The upright front of a small roof, and in that of a dormer a vent.
            const [b, a] = part.roof.front;
            const low = part.roof.low;
            const middle = mapBetween(a, b, 0.5);
            const across = mapBetween(a, b, 0.5 + 4 / mapApart(a, b));
            const front = [a.concat(low), b.concat(low), middle.concat(part.roof.rise)].map(lift(0));
            body.flat(front, "#efe0c4");
            shell.push(front);
            if (!low) {
                addSide(a, b);
            } else {
                const from = mapBetween(middle, across, -1);
                [4, 6.4, 8.8].forEach(function (more) { body.bar(from.concat(base + low + more), across.concat(base + low + more), 1.2, 1.4, "#7a5a40"); });
            }
        }
    });
    if (built.cross) {
        const ridge = parts[0].ridges.reduce(function (best, line) { return Math.min(line[0][2], line[1][2]) > Math.min(best[0][2], best[1][2]) ? line : best; });
        const [x, y] = mapBetween(ridge[0], ridge[1], 0.5);
        body.bar([x, y, top - 1], [x, y, top + 13], 1.4, 1.4, MAP3D_TRIM);
        body.bar([x - 3.6, y, top + 8.5], [x + 3.6, y, top + 8.5], 1.4, 1.4, MAP3D_TRIM);
        top += 13;
    }

    // Each lights up in its own colour while the pointer is on the building (map3dFrame).
    const look = function (name, fallback, more) {
        const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, emissiveIntensity: 0, ...more });
        return map3dTint(map3dTint(material, name, fallback), name, fallback, "emissive");
    };
    const roof = look(metal ? "--m3d-roof-metal" : "--m3d-roof", "#e88a5a", { map: metal ? looks.sheets : looks.tiles });
    const wall = look("--m3d-building", "#ffffff");
    const edge = new THREE.MeshLambertMaterial();
    const solid = [tiles.mesh(roof), body.mesh(wall)];
    solid.forEach(function (mesh) { mesh.userData.key = findPlace(place.key) ? place.key : ""; });
    return { solid: solid, details: [band.mesh(edge)].concat(built.open ? [] : glass.mesh(looks.glass)), roof: roof, wall: wall, edge: edge, top: top, shell: shell };
}

// The outline of open ground or paving, lying just over it.
function map3dFloor(place) {
    return placeOutlines(place).map(function (corners) { return corners.map(function (corner) { return corner.concat(1); }); });
}

// Builds the campus. Returns the parts of each place and building that change later (map3dBuilding), with the point its name
// stands on.
function map3dCampus(THREE, scene) {
    const looks = map3dLooks(THREE);
    const places = {};
    const point = function (x, y, high) { return new THREE.Vector3(map3dX(x), high, map3dZ(y)); };
    MAP_PLACES.concat(MAP_UNNAMED).forEach(function (place) {
        const part = place.ground ? { solid: [], details: [], top: 0, shell: map3dFloor(place) } : map3dBuilding(THREE, place, looks);
        const [x, y] = placeMiddle(place);
        part.solid.concat(part.details).forEach(function (mesh) { scene.add(mesh); });
        part.shell = part.shell.map(function (face) { return face.map(function (spot) { return point(spot[0], spot[1], spot[2]); }); });
        part.anchor = point(x, y, part.top + MAP3D_NAME_UP);
        part.lit = 0;
        places[place.key] = part;
    });
    map3dYard(THREE, scene);
    map3dTrees(THREE, scene);
    return places;
}
