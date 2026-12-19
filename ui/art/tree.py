# SPDX-FileCopyrightText: 2026 The odh-freshness contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sculpts the old tree on the Pulse pages and bakes its light.

blender -b --factory-startup -P tree.py -- preview out.png
blender -b --factory-startup -P tree.py -- bake bark.png ../bark.bin

The wood is a distance field. Strands run down the trunk, fuse, and leave it
as roots. The grain follows each strand. y is up and z points to the reader.
"""
import sys, math
import numpy as np
import bpy, openvdb

args = sys.argv[sys.argv.index("--") + 1 :]
VOXEL = 0.0075 if args[0] == "bake" or "fine" in args else 0.012
rng = np.random.default_rng(11)
LOW = np.array([-1.95, -0.6, -1.5], np.float32)
HIGH = np.array([1.95, 2.95, 1.5], np.float32)
size = np.ceil((HIGH - LOW) / VOXEL).astype(int)
axes = [LOW[i] + VOXEL * np.arange(size[i], dtype=np.float32) for i in range(3)]

lattice = rng.random((32, 32, 32)).astype(np.float32)


def noise(x, y, z):
    """Smooth noise from 0 to 1."""
    i, j, k = (np.floor(v).astype(np.int32) for v in (x, y, z))
    u, v, w = (t * t * (3 - 2 * t) for t in (x - i, y - j, z - k))
    i0, j0, k0, i1, j1, k1 = (
        a & 31 for a in (i, j, k, i + 1, j + 1, k + 1)
    )
    a = lattice[i0, j0, k0] * (1 - u) + lattice[i1, j0, k0] * u
    b = lattice[i0, j1, k0] * (1 - u) + lattice[i1, j1, k0] * u
    c = lattice[i0, j0, k1] * (1 - u) + lattice[i1, j0, k1] * u
    d = lattice[i0, j1, k1] * (1 - u) + lattice[i1, j1, k1] * u
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w


def fbm(x, y, z, octaves=4):
    total, weight = 0, 0
    for o in range(octaves):
        f, g = 2.03**o, 0.5**o
        total = total + g * noise(x * f + 7 * o, y * f + 3 * o, z * f + 11 * o)
        weight += g
    return total / weight


def ridged(x, y, z, octaves=3):
    total, weight = 0, 0
    for o in range(octaves):
        f, g = 2.1**o, 0.55**o
        total = total + g * (
            1 - np.abs(2 * noise(x * f + 5 * o, y * f + 9 * o, z * f + 2 * o) - 1)
        )
        weight += g
    return total / weight


def one(f, *p):
    return float(f(*(np.array([v], np.float32) for v in p))[0])


field = np.full(size, 1.0, np.float32)
near = np.full(size, 1.0, np.float32)
kind = np.zeros(size, np.uint8)  # 0 bark, 1 ground, 2 root, 3 bough
grain = [np.zeros(size, np.float32) for _ in range(3)]


def capsule(p, q, r0, r1, along, name, what, blend):
    """Add one piece of a strand, and remember where the grain runs."""
    p, q = np.asarray(p, np.float32), np.asarray(q, np.float32)
    pad = max(r0, r1) + blend + 0.05
    lo = np.clip(((np.minimum(p, q) - pad - LOW) / VOXEL).astype(int), 0, size)
    hi = np.clip(((np.maximum(p, q) + pad - LOW) / VOXEL).astype(int) + 1, 0, size)
    if np.any(hi <= lo):
        return
    cut = tuple(slice(a, b) for a, b in zip(lo, hi))
    x, y, z = np.meshgrid(*(axes[i][cut[i]] for i in range(3)), indexing="ij")
    way = q - p
    long2 = float(way @ way) + 1e-9
    rx, ry, rz = x - p[0], y - p[1], z - p[2]
    t = np.clip((rx * way[0] + ry * way[1] + rz * way[2]) / long2, 0, 1)
    ox, oy, oz = rx - t * way[0], ry - t * way[1], rz - t * way[2]
    far = np.sqrt(ox * ox + oy * oy + oz * oz)
    d = far - (r0 + (r1 - r0) * t)
    old = field[cut]
    h = np.clip(0.5 + 0.5 * (old - d) / blend, 0, 1)
    field[cut] = old * (1 - h) + d * h - blend * h * (1 - h)
    closer = d < near[cut]
    near[cut] = np.where(closer, d, near[cut])
    kind[cut] = np.where(closer, what, kind[cut])
    # Two directions across the strand.
    w = way / math.sqrt(long2)
    side = np.cross(w, [0.3, 0.1, 0.95])
    side /= np.linalg.norm(side) + 1e-9
    up = np.cross(w, side)
    scale = 1 / (far + 1e-6)
    a = (ox * side[0] + oy * side[1] + oz * side[2]) * scale
    b = (ox * up[0] + oy * up[1] + oz * up[2]) * scale
    values = (
        name * 3.7 + a * 1.0,
        along + t * math.sqrt(long2),
        name * 1.9 + b * 1.0,
    )
    for g, v in zip(grain, values):
        g[cut] = np.where(closer, v, g[cut])


def strand(points, radii, name, what=0, blend=0.03):
    along = 0.0
    for p, q, r0, r1 in zip(points, points[1:], radii, radii[1:]):
        capsule(p, q, r0, r1, along, name, what, blend)
        along += float(np.linalg.norm(np.asarray(q) - np.asarray(p)))


def ground(x, z):
    return 0.2 * fbm(x * 1.3 + 4, x * 0 + 2, z * 1.3 + 4, 3) - 0.13


def axis(y):
    """The trunk leans a little and bends back."""
    return 0.10 * math.sin(y * 1.35 + 0.2) - 0.05, 0.05 * math.sin(y * 1.9)


def ring(a, y):
    """Distance of the strands from the middle."""
    r = 0.30 + 0.17 * math.exp(-y / 0.42) + 0.035 * math.sin(y * 3.1 + 1)
    r *= 1 + 0.17 * math.cos(2 * a + 0.5) + 0.10 * math.cos(3 * a + 2)
    if y > 1.75:
        r += 0.10 * (y - 1.75)
    return r


def crown(a):
    """Height of the broken top. There is a notch on the right."""
    notch = math.exp(-(((a - 0.75 + math.pi) % (2 * math.pi) - math.pi) ** 2) / 0.18)
    return 2.30 + 0.75 * (one(noise, math.cos(a) * 1.6 + 5, 3, math.sin(a) * 1.6 + 5) - 0.5) - 0.42 * notch


def root(a, start, r0, long, name, forks=1, drift=0.0, trunk=None):
    fall = trunk is not None
    """Roots creep over the ground, fork, and sink."""
    steps = max(8, int(long / 0.05))
    p, way = np.array(start, float), a
    points, radii = [p.copy()], [r0]
    for i in range(1, steps + 1):
        t = i / steps
        way += 0.42 * (one(noise, name * 3.3, i * 0.31, 2) - 0.5) + drift / steps
        # The first pieces still come down the trunk.
        pace = min(1.0, 0.22 + i * 0.085) if fall else 1.0
        p[0] += math.cos(way) * long / steps * pace
        p[2] += math.sin(way) * long / steps * pace
        r = r0 * (1 - t) ** 1.05 + 0.011
        floor = one(ground, p[0], p[2]) + r * (0.8 - 1.7 * t**5)
        p[1] += (floor - p[1]) * (min(0.6, 0.11 + i * 0.016) if fall else 0.6)
        points.append(p.copy())
        radii.append(r * (1 + 0.28 * (one(noise, name, i * 0.6, 7) - 0.5)))
        if forks and i in (int(steps * 0.3), int(steps * 0.55)):
            turn = (0.55 + rng.random() * 0.4) * (1 if (i + name) % 2 else -1)
            root(way + turn, p.copy(), r * 0.72, long * (0.75 - 0.5 * t), name + 40 + i, forks - 1)
    if fall:
        strand(trunk[0] + points[1:], trunk[1] + radii[1:], name, 0, 0.026)
    else:
        strand(points, radii, name, 2, 0.022)


def build():
    # A solid heart closes the gaps between strands.
    heart = [(*axis(y)[:1], y, axis(y)[1]) for y in np.linspace(-0.1, 1.95, 16)]
    strand(heart, [0.27 + 0.12 * math.exp(-max(y, 0) / 0.4) for y in np.linspace(-0.1, 1.95, 16)], 99, 0, 0.05)

    count = 21
    for i in range(count):
        a0 = 2 * math.pi * (i + 0.35 * rng.random()) / count
        top, thick = crown(a0), 0.062 + 0.055 * rng.random()
        turn = 0.16 + 0.10 * rng.random()
        points, radii = [], []
        for y in np.linspace(top, 0.62, 34):
            a = a0 + turn * (2.3 - y) + 0.30 * (one(noise, i * 2.7, y * 1.5, 4) - 0.5)
            cx, cz = axis(y)
            r = ring(a, y) + 0.06 * (one(noise, i * 5.1, y * 1.9, 9) - 0.5)
            points.append((cx + r * math.cos(a), y, cz + r * math.sin(a)))
            swell = 1 + 0.5 * (one(noise, i * 1.3, y * 2.6, 1) - 0.5)
            end = min(1, 0.45 + (top - y) * 5)
            radii.append(thick * swell * end * (1 + 0.45 * math.exp(-y / 0.35)))
        long = 1.0 + 0.8 * rng.random()
        root(a, points[-1], radii[-1], long, i, 2 if i % 2 else 1, 0.5 * (rng.random() - 0.5), (points, radii))

    # Thin roots hang and climb over the trunk and over each other.
    for i in range(34):
        a, y = rng.random() * 6.283, 0.75 + 1.45 * rng.random()
        name, thin = 60 + i, 0.011 + 0.017 * rng.random()
        slope = 0.9 * (rng.random() - 0.5)
        points, radii = [], []
        bottom = max(0.12, y - 0.6 - 1.2 * rng.random())
        for k, h in enumerate(np.linspace(y, bottom, 40)):
            a += slope * 0.028 + 0.16 * (one(noise, name, k * 0.28, 3) - 0.5)
            cx, cz = axis(h)
            r = ring(a, h) + 0.072 + 0.03 * math.exp(-h / 0.3)
            points.append((cx + r * math.cos(a), h, cz + r * math.sin(a)))
            radii.append(thin * (0.55 + 0.45 * min(1, k / 12)))
        strand(points, radii, name, 0, 0.012)

    # Short, crooked boughs.
    global tips
    tips = []
    boughs = [
        (2.75, 1.98, 1.05, 0.34), (3.50, 1.62, 0.88, 0.16), (2.25, 2.16, 0.80, 0.80),
        (0.15, 1.78, 1.05, 0.28), (-0.50, 2.00, 0.85, 0.50), (0.80, 2.00, 0.72, 0.75),
        (2.55, 1.22, 0.62, 0.14), (0.40, 1.18, 0.72, 0.10), (3.20, 0.95, 0.60, 0.05),
        (4.7, 2.1, 0.70, 0.7), (1.50, 2.2, 0.50, 1.10),
    ]

    def bough(p, a, lift, long, r0, name, forks):
        steps = max(6, int(long / 0.045))
        points, radii = [np.array(p, float)], [r0]
        for i in range(1, steps + 1):
            t = i / steps
            a += 0.75 * (one(noise, name, i * 0.42, 6) - 0.5)
            up = lift + 1.5 * (one(noise, name, i * 0.37, 12) - 0.5)
            step = np.array([math.cos(a) * math.cos(up), math.sin(up), math.sin(a) * math.cos(up)])
            points.append(points[-1] + step * long / steps)
            radii.append(r0 * (1 - t) ** 0.9 + 0.0075)
            if t > 0.35:
                tips.append((*points[-1], *step, t))
            if forks and i in (int(steps * 0.32), int(steps * 0.5), int(steps * 0.72)):
                turn = (0.45 + 0.55 * rng.random()) * (1 if i % 2 else -1)
                bough(points[-1], a + turn, lift * 0.6 + 0.7 * rng.random() - 0.1, long * (0.75 - 0.5 * t), radii[-1] * 0.62, name + i * 7, forks - 1)
        strand(points, radii, name, 3, 0.03)

    for i, (a, y, long, lift) in enumerate(boughs):
        cx, cz = axis(y)
        r = ring(a, y) * 0.75
        bough((cx + r * math.cos(a), y, cz + r * math.sin(a)), a, lift, long, 0.058, 200 + i * 31, 2 if long > 0.5 else 1)

    # Ground: a torn piece of soil with rock layers on the right.
    x, z = np.meshgrid(axes[0], axes[2], indexing="ij")
    a = np.arctan2(z, x)
    edge = 1.34 + 0.6 * (fbm(np.cos(a) * 1.5 + 9, a * 0 + 1, np.sin(a) * 1.5 + 9, 3) - 0.35) + 0.16 * (ridged(x * 3, z * 0 + 4, z * 3) - 0.6)
    far = np.hypot(x * 0.86, z * 1.06)
    inside = np.clip((edge - far) / 0.5, -1, 1)
    top = ground(x, z) - 0.16 * np.clip(1 - inside * 2, 0, 2)
    base = -0.12 - 0.36 * np.clip(inside, 0, 1) ** 0.7 * (0.35 + fbm(x * 2.2, z * 0 + 15, z * 2.2, 4))
    for j, y in enumerate(axes[1]):
        d = np.maximum(np.maximum(y - top, base - y) * 0.75, (far - edge) * 0.6)
        old = field[:, j, :]
        h = np.clip(0.5 + 0.5 * (old - d) / 0.02, 0, 1)
        field[:, j, :] = old * (1 - h) + d * h - 0.02 * h * (1 - h)
        closer = d < near[:, j, :]
        near[:, j, :] = np.where(closer, d, near[:, j, :])
        kind[:, j, :] = np.where(closer, 1, kind[:, j, :])

    # Boulders lean against the trunk on the right.
    for i in range(15):
        cx, cz = 0.72 + 0.85 * rng.random(), -0.55 + 0.85 * rng.random()
        wide = 0.31 - 0.011 * i + 0.06 * rng.random()
        tall = (0.36 - 0.2 * (cx - 0.72)) * (i / 14) - 0.02
        xx, yy, zz = np.meshgrid(axes[0] - cx, axes[1] - tall, axes[2] - cz, indexing="ij", sparse=True)
        bend = 0.5 * (rng.random() - 0.5)
        yy = yy + bend * xx
        # Flat slabs with blunt edges.
        d = ((np.abs(xx) / wide) ** 4 + (np.abs(yy) / (wide * 0.42)) ** 4 + (np.abs(zz) / (wide * 0.9)) ** 4) ** 0.25
        d = ((d - 1) * wide * 0.5).astype(np.float32)
        h = np.clip(0.5 + 0.5 * (field - d) / 0.025, 0, 1)
        np.copyto(field, field * (1 - h) + d * h - 0.025 * h * (1 - h))
        closer = d < near
        np.copyto(near, d, where=closer)
        kind[closer] = 1


def detail():
    """Carve bark and stone into the field, only close to the surface."""
    at = np.nonzero(np.abs(field) < 0.07)
    x, y, z = (axes[i][at[i]] for i in range(3))
    g = [v[at] for v in grain]
    what = kind[at]
    wood = what != 1
    cut = np.zeros(len(x), np.float32)
    # Bark: long fibres, cracks and worn hollows.
    u, l, v = (c[wood] for c in g)
    xx, yy, zz = x[wood], y[wood], z[wood]
    fibre = ridged(u * 3.2, l * 2.6, v * 3.2, 4)
    crack = ridged(u * 1.9 + 20, l * 1.5, v * 1.9 + 20, 2) ** 5
    worn = fbm(xx * 5.5, yy * 3.0, zz * 5.5, 4)
    size_ = np.where(what[wood] == 3, 0.26, np.where(what[wood] == 2, 0.6, np.clip(0.6 + (yy - 0.1) * 0.9, 0.6, 1)))
    cut[wood] = size_ * (0.034 * (fibre - 0.62) - 0.034 * crack + 0.07 * (worn - 0.5))
    # The broken top is eaten away.
    high = np.clip((yy - 1.85) / 0.35, 0, 1) * (what[wood] == 0)
    cut[wood] += high * 0.15 * (ridged(xx * 4.5 + 3, yy * 4.5, zz * 4.5 + 3, 3) - 0.72)
    # Soil and stone.
    s = ~wood
    xx, yy, zz = x[s], y[s], z[s]
    cut[s] = 0.085 * (fbm(xx * 5, yy * 7, zz * 5, 5) - 0.5) + 0.085 * (ridged(xx * 2.6, yy * 8 + xx * 1.5, zz * 2.6, 4) - 0.6)
    field[at] -= cut
    depth = np.zeros(size, np.float32)
    depth[at] = cut
    return depth


build()
depth = detail()
grid = openvdb.FloatGrid(1.0)
grid.copyFromArray(np.minimum(field, 0.06))
points, triangles, quads = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
spot = np.clip(np.round(points).astype(int), 0, size - 1)
index = tuple(spot.T)
points = points * VOXEL + LOW
print("vertices", len(points), "quads", len(quads), flush=True)

# Keep the piece that holds the trunk. Drop loose crumbs.
import bmesh  # noqa: E402

mesh = bpy.data.meshes.new("tree")
mesh.from_pydata(np.column_stack([points[:, 0], -points[:, 2], points[:, 1]]), [], quads)
mesh.flip_normals()
mesh.update()
normals = np.zeros(len(points) * 3, np.float32)
mesh.vertices.foreach_get("normal", normals)
normals = normals.reshape(-1, 3)
if (normals[:, 2] * (points[:, 1] > 2.0)).sum() < 0:
    mesh.flip_normals()
    normals = -normals
up = normals[:, 2]

what, cut = kind[index], depth[index]
x, y, z = points.T
tone = fbm(x * 3, y * 3, z * 3, 4)
small = fbm(x * 14, y * 14, z * 14, 3)
colour = np.zeros((len(points), 3), np.float32)
wood = what != 1
light = np.clip(0.5 + cut * 17, 0.06, 1.35) * (0.65 + 0.7 * small)
bark = np.stack([0.17 * light, 0.17 * light, 0.163 * light], 1)
bark *= (0.65 + 0.7 * tone)[:, None]
pale = 1 + 0.95 * np.exp(-np.clip(y, 0, 9) / 0.38)
bark *= pale[:, None] * np.array([1.0, 0.985, 0.95])
stone = np.clip(0.45 + cut * 7, 0.1, 1.1)[:, None] * (0.5 + small[:, None])
rust = np.clip((tone - 0.42) * 4, 0, 1)[:, None]
soil = stone * ((1 - rust) * np.array([0.12, 0.115, 0.105]) + rust * np.array([0.25, 0.135, 0.06]))
colour = np.where(wood[:, None], bark, soil)
moss = np.clip((up - 0.25) * 1.6, 0, 1) * np.clip((fbm(x * 2.2 + 9, y * 2.2, z * 2.2, 4) - 0.49) * 7, 0, 1)
moss *= np.where(wood, np.clip(1.1 - y * 0.35, 0.25, 1), 0.85)
colour = colour * (1 - moss[:, None]) + moss[:, None] * np.array([0.055, 0.105, 0.025]) * (0.5 + small[:, None])
data = np.ones((len(points), 4), np.float32)
data[:, :3] = np.clip(colour, 0.004, 0.9)
layer = mesh.color_attributes.new("colour", "FLOAT_COLOR", "POINT")
layer.data.foreach_set("color", data.ravel())
mesh.shade_smooth()

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
tree = bpy.data.objects.new("tree", mesh)
scene = bpy.context.scene
scene.collection.objects.link(tree)

edit = bmesh.new()
edit.from_mesh(mesh)
edit.verts.ensure_lookup_table()
seen = np.zeros(len(edit.verts), bool)
groups = []
for v in edit.verts:
    if seen[v.index]:
        continue
    seen[v.index] = True
    stack, group = [v], []
    while stack:
        w = stack.pop()
        group.append(w)
        for e in w.link_edges:
            o = e.other_vert(w)
            if not seen[o.index]:
                seen[o.index] = True
                stack.append(o)
    groups.append(group)
best = max(groups, key=len)
loose = [v for g in groups if g is not best for v in g]
print("loose", len(loose), flush=True)
bmesh.ops.delete(edit, geom=loose, context="VERTS")
edit.to_mesh(mesh)
edit.free()

material = bpy.data.materials.new("bark")
material.use_nodes = True
nodes, links = material.node_tree.nodes, material.node_tree.links
shader = nodes["Principled BSDF"]
paint = nodes.new("ShaderNodeVertexColor")
paint.layer_name = "colour"
shader.inputs["Roughness"].default_value = 0.62
shader.inputs["Specular IOR Level"].default_value = 0.35
# Grain too fine for the field: fibres along the trunk and pores.
place = nodes.new("ShaderNodeNewGeometry")
shade = None
before = None
for stretch, scale, power in ((0.16, 46, 0.55), (0.5, 120, 0.4)):
    move = nodes.new("ShaderNodeMapping")
    move.inputs["Scale"].default_value = (1, 1, stretch)
    links.new(place.outputs["Position"], move.inputs["Vector"])
    fine = nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = scale
    fine.inputs["Detail"].default_value = 6
    fine.inputs["Roughness"].default_value = 0.65
    fine.inputs["Distortion"].default_value = 0.6
    links.new(move.outputs["Vector"], fine.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = power
    bump.inputs["Distance"].default_value = 0.02
    links.new(fine.outputs[0], bump.inputs["Height"])
    if before:
        links.new(before.outputs["Normal"], bump.inputs["Normal"])
    else:
        shade = fine
    before = bump
links.new(before.outputs["Normal"], shader.inputs["Normal"])
ramp = nodes.new("ShaderNodeMapRange")
ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = 0.32, 0.68
ramp.inputs["To Min"].default_value, ramp.inputs["To Max"].default_value = 0.35, 1.6
links.new(shade.outputs[0], ramp.inputs["Value"])
times = nodes.new("ShaderNodeVectorMath")
times.operation = "MULTIPLY"
links.new(paint.outputs["Color"], times.inputs[0])
links.new(ramp.outputs["Result"], times.inputs[1])
links.new(times.outputs["Vector"], shader.inputs["Base Color"])
mesh.materials.append(material)


def lamp(name, at, power, wide, tint):
    light = bpy.data.lights.new(name, "AREA")
    light.energy, light.size, light.color = power, wide, tint
    o = bpy.data.objects.new(name, light)
    o.location = at
    from mathutils import Vector

    o.rotation_euler = (Vector((0, 0, 0.95)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


lamp("key", (-3.4, -1.9, 3.6), 420, 0.55, (1.0, 0.98, 0.94))
lamp("rim", (3.4, 1.6, 2.6), 330, 0.8, (0.86, 0.95, 1.0))
lamp("back", (-3.2, 2.2, 2.2), 70, 1.2, (0.85, 1.0, 0.9))
lamp("fill", (1.2, -4.5, 0.9), 20, 3.0, (0.9, 0.96, 1.0))
world = bpy.data.worlds.new("world")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.005, 0.0045, 1)
scene.world = world
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for backend in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = backend
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type != "CPU"
        scene.cycles.device = "GPU"
        break
    except TypeError:
        pass
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"

if args[0] == "preview":
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.location = (0, -6.2, 1.12)
    camera.rotation_euler = (math.pi / 2, 0, 0)
    camera.data.lens = 56
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 1000, 900
    scene.cycles.samples = 64
    scene.render.filepath = args[1]
    bpy.ops.render.render(write_still=True)

if args[0] == "bake":
    import json
    import os

    # A light copy of the sculpture carries the baked picture of the heavy one.
    low = tree.copy()
    low.data = tree.data.copy()
    scene.collection.objects.link(low)
    bpy.context.view_layer.objects.active = low
    thin = low.modifiers.new("thin", "DECIMATE")
    thin.ratio = 57000 / (2 * len(mesh.polygons))
    graph = bpy.context.evaluated_depsgraph_get()
    light_mesh = bpy.data.meshes.new_from_object(low.evaluated_get(graph))
    low.modifiers.clear()
    low.data = light_mesh
    # The page turns the tree only a little. Faces at the back are never seen.
    edit = bmesh.new()
    edit.from_mesh(light_mesh)
    edit.normal_update()
    bmesh.ops.delete(edit, geom=[f for f in edit.faces if f.normal.y > 0.66], context="FACES")
    bmesh.ops.triangulate(edit, faces=edit.faces)
    edit.to_mesh(light_mesh)
    edit.free()
    light_mesh.shade_smooth()
    print("triangles", len(light_mesh.polygons), flush=True)

    for o in scene.objects:
        o.select_set(o is low)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0012, area_weight=0.6)
    bpy.ops.object.mode_set(mode="OBJECT")

    wide = 4096
    picture = bpy.data.images.new("bark", wide, wide, float_buffer=False)
    plain = bpy.data.materials.new("low")
    plain.use_nodes = True
    target = plain.node_tree.nodes.new("ShaderNodeTexImage")
    target.image = picture
    plain.node_tree.nodes.active = target
    low.data.materials.clear()
    low.data.materials.append(plain)
    tree.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    low.visible_diffuse = low.visible_shadow = low.visible_glossy = False
    scene.cycles.samples = 96
    scene.render.bake.margin = 6
    bpy.ops.object.bake(
        type="COMBINED", pass_filter={"DIRECT", "INDIRECT", "DIFFUSE", "EMIT"},
        use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.08,
    )
    picture.filepath_raw = args[1]
    picture.file_format = "PNG"
    picture.save()

    # Corners that share a position and a picture point become one.
    uv = np.zeros(len(light_mesh.loops) * 2, np.float32)
    light_mesh.uv_layers.active.data.foreach_get("uv", uv)
    corner = np.zeros(len(light_mesh.loops), np.int32)
    light_mesh.loops.foreach_get("vertex_index", corner)
    place = np.zeros(len(light_mesh.vertices) * 3, np.float32)
    light_mesh.vertices.foreach_get("co", place)
    place = place.reshape(-1, 3)[corner]
    place = np.column_stack([place[:, 0], place[:, 2], -place[:, 1]])
    quant = np.clip((place - LOW) / (HIGH - LOW), 0, 1)
    rows = np.round(np.column_stack([quant, uv.reshape(-1, 2) * [1, -1] + [0, 1]]) * 65535).astype(np.uint16)
    rows, faces = np.unique(rows, axis=0, return_inverse=True)
    faces = faces.ravel()
    print("corners", len(rows), flush=True)

    # Places where leaves can grow, far apart from each other first.
    boughs = np.array([t[:6] for t in tips], np.float32)
    normal = normals[:, [0, 2, 1]] * [1, 1, -1]
    side = (points[:, 1] > 0.45) & (points[:, 1] < 2.1) & (np.abs(normal[:, 1]) < 0.3) & (np.abs(points[:, 0]) < 0.62) & (what == 0) & (normal[:, 2] > -0.2)
    pick = rng.choice(np.nonzero(side)[0], 1500)
    skin = np.column_stack([points[pick], normal[pick]]).astype(np.float32)

    def spread(p, count):
        chosen = [int(np.argmax(p[:, 1]))]
        gap = np.full(len(p), 9.0)
        for _ in range(count - 1):
            gap = np.minimum(gap, np.linalg.norm(p[:, :3] - p[chosen[-1], :3], axis=1))
            chosen.append(int(np.argmax(gap)))
        return p[chosen]

    head = json.dumps({
        "low": LOW.tolist(), "high": HIGH.tolist(), "corners": len(rows), "indices": len(faces),
        "boughs": np.round(spread(boughs, 140), 3).tolist(),
        "skin": np.round(spread(skin, 60), 3).tolist(),
    }, separators=(",", ":")).encode()
    head += b" " * (-(len(head) + 4) % 4)
    with open(args[2], "wb") as f:
        f.write(np.uint32(len(head)).tobytes() + head)
        f.write(faces.astype(np.uint32 if len(rows) > 65535 else np.uint16).tobytes())
        f.write(rows.tobytes())
    print("written", os.path.getsize(args[2]), flush=True)
