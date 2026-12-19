# Jhapta's vehicles, built in Blender. The city bus: a Karachi bus in truck art. A rounded body over arched wheel wells, chrome-framed
# windows, two open doors on the kerb side, a painted visor with lamps over the windscreen, bands of colour with flowers,
# chrome strips, reflectors, a chain fringe under the bumper, big mirrors, a roof rack with luggage and a ladder.
# Exports two meshes with vertex colours (linear) and no materials: bus_paint (the body, white, tinted per bus in the
# game) and bus_fixed (everything that keeps its colour). The wheels are the game's own, so they turn.
# Blender axes: x forward, z up, +y the bus's left (the kerb side, as traffic keeps left).
# The car, rickshaw, pickup and goods truck below follow the same rules.
# Run: blender -b --factory-startup --python scripts/blender/vehicles.py   (writes public/models/vehicles.glb)
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'public', 'models', 'vehicles.glb'))


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


WHITE, GLASS, CHROME, DARK, RUBBER = lin(0xffffff), lin(0x121a20), lin(0xcfcfca), lin(0x1a1a1a), lin(0x101010)
LENS, RED, AMBER, GREY = lin(0xfff3d6), lin(0xc8141e), lin(0xff9a1f), lin(0x55524c)
ART = [lin(h) for h in (0xf6c026, 0xd92b2b, 0x1f9e4a, 0x1f6fd1, 0xe0478f, 0xf07a1a)]
YEL, REDA, GRN, BLU, PINK, ORA = ART
CREAM = lin(0xf2efe6)
TARP = [lin(h) for h in (0x2f6db5, 0xb8442c, 0x6b7f3a, 0xd9c9a0)]


class Acc:
    """Faces with a colour each, gathered into one mesh."""
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def add(self, verts, faces, col, m=Matrix.Identity(4)):
        b = len(self.v)
        self.v += [tuple(m @ Vector(p)) for p in verts]
        for f in faces:
            self.f.append([b + i for i in f])
            self.c.append(col)

    def add_bm(self, bm, col, m=Matrix.Identity(4)):
        bm.verts.index_update()
        self.add([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], col, m)
        bm.free()


paint, fixed = Acc(), Acc()


def M(x, y, z, rx=0.0, ry=0.0, rz=0.0, s=(1, 1, 1)):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Diagonal((*s, 1))


CUBE_V = [(-.5, -.5, -.5), (.5, -.5, -.5), (.5, .5, -.5), (-.5, .5, -.5), (-.5, -.5, .5), (.5, -.5, .5), (.5, .5, .5), (-.5, .5, .5)]
CUBE_F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(acc, x, y, z, sx, sy, sz, col, rx=0.0, ry=0.0, rz=0.0, bevel=0.0):
    if bevel:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(sx, sy, sz) * 0.45), segments=2, affect='EDGES', profile=0.5)
        acc.add_bm(bm, col, M(x, y, z, rx, ry, rz))
    else:
        acc.add(CUBE_V, CUBE_F, col, M(x, y, z, rx, ry, rz, (sx, sy, sz)))


def cyl(acc, x, y, z, r, h, col, axis='y', seg=12, r2=None):
    """A cylinder (or cone, r2 at the far end) along an axis, centred at (x, y, z)."""
    r2 = r if r2 is None else r2
    v, f = [], []
    for k, (rr, t) in enumerate(((r, -h / 2), (r2, h / 2))):
        for i in range(seg):
            a = 2 * math.pi * i / seg
            v.append((math.cos(a) * rr, math.sin(a) * rr, t))
    for i in range(seg):
        j = (i + 1) % seg
        f.append((i, j, seg + j, seg + i))
    f.append(tuple(reversed(range(seg))))
    f.append(tuple(range(seg, 2 * seg)))
    rot = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'z': Matrix.Identity(4)}[axis]
    acc.add(v, f, col, Matrix.Translation((x, y, z)) @ rot)


def flower(acc, x, y, z, r, petal, eye, side):
    """Five round petals and an eye, flat on a side of the bus (side +1 left, -1 right)."""
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        cyl(acc, x + math.cos(a) * r * 0.55, y, z + math.sin(a) * r * 0.55, r * 0.42, 0.012, petal, 'y', 8)
    cyl(acc, x, y + side * 0.004, z, r * 0.3, 0.014, eye, 'y', 8)


# --- the body: the side profile (x, z) with arches over the wheels, extruded across, edges rounded ---
L2, W2 = 4.8, 1.23
AX = [3.0, -2.55]  # axles
AR = 0.64  # arch radius about the wheel centre (wheels r 0.5 at z 0.5)


def profile():
    pts = [(-L2, 0.55)]
    for cx in sorted(AX):
        pts.append((cx - AR, 0.55))
        for i in range(1, 12):
            a = math.pi - math.pi * i / 12
            pts.append((cx + math.cos(a) * AR, 0.5 + math.sin(a) * AR))
        pts.append((cx + AR, 0.55))
    pts += [(L2 + 0.05, 0.55), (L2 + 0.05, 1.35), (L2 - 0.08, 2.78), (L2 - 0.3, 3.0), (-L2 + 0.15, 3.0), (-L2, 2.86)]
    return pts


bm = bmesh.new()
vs = [bm.verts.new((x, -W2, z)) for x, z in profile()]
face = bm.faces.new(vs)
ext = bmesh.ops.extrude_face_region(bm, geom=[face])
bmesh.ops.translate(bm, vec=(0, 2 * W2, 0), verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# round the long edges (roof, front, rear) and soften the side panels' outline
long_edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 1 and e.verts[0].co.z > 1.0]
bmesh.ops.bevel(bm, geom=long_edges, offset=0.14, segments=3, affect='EDGES', profile=0.5)
paint.add_bm(bm, WHITE)

# --- underneath: chassis, arch liners, mud flaps ---
box(fixed, 0, 0, 0.48, 9.2, 2.1, 0.22, DARK)
for cx in AX:
    for s in (1, -1):
        v, f = [], []
        for i in range(13):
            a = math.pi * i / 12
            v += [(cx + math.cos(a) * (AR - 0.02), s * (W2 - 0.02), 0.5 + math.sin(a) * (AR - 0.02)), (cx + math.cos(a) * (AR - 0.02), s * 0.75, 0.5 + math.sin(a) * (AR - 0.02))]
        for i in range(12):
            f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
        fixed.add(v, f, RUBBER)
        # chrome trim round the arch
        for i in range(12):
            a0, a1 = math.pi * i / 12, math.pi * (i + 1) / 12
            am = (a0 + a1) / 2
            box(fixed, cx + math.cos(am) * (AR + 0.025), s * (W2 + 0.012), 0.5 + math.sin(am) * (AR + 0.025), 0.18, 0.02, 0.05, CHROME, ry=-(am - math.pi / 2))
        box(fixed, cx - 0.75, s * (W2 - 0.12), 0.32, 0.03, 0.42, 0.42, RUBBER)  # mud flap
        cyl(fixed, cx - 0.765, s * (W2 - 0.12), 0.3, 0.05, 0.012, RED, 'x', 8)

# --- the sides: windows, doors, bands of colour, flowers, chrome strips, reflectors ---
DOORS = [(1.3, 2.25), (-1.05, -0.1)]  # on the left (kerb) side
WIN_Z0, WIN_Z1 = 1.58, 2.46


def spans(x0, x1, cuts):
    out, a = [], x0
    for c0, c1 in sorted(cuts):
        if c1 <= a or c0 >= x1:
            continue
        if c0 > a:
            out.append((a, c0))
        a = max(a, c1)
    if a < x1:
        out.append((a, x1))
    return out


for s in (1, -1):
    y = s * (W2 + 0.006)
    doors = DOORS if s == 1 else []
    arches = [(cx - AR - 0.03, cx + AR + 0.03) for cx in AX]
    # windows with chrome frames; the body shows between them as pillars
    for a, b in spans(-L2 + 0.35, L2 - 0.55, [(d0 - 0.06, d1 + 0.06) for d0, d1 in doors]):
        n = max(1, round((b - a) / 1.0))
        w = (b - a) / n
        for k in range(n):
            cx = a + (k + 0.5) * w
            box(fixed, cx, y, (WIN_Z0 + WIN_Z1) / 2, w - 0.16, 0.012, WIN_Z1 - WIN_Z0, GLASS)
            box(fixed, cx, y + s * 0.006, WIN_Z1 + 0.012, w - 0.12, 0.014, 0.03, CHROME)
            box(fixed, cx, y + s * 0.006, WIN_Z0 - 0.012, w - 0.12, 0.014, 0.03, CHROME)
            box(fixed, cx, y + s * 0.006, (WIN_Z0 + WIN_Z1) * 0.5 + 0.12, w - 0.16, 0.012, 0.018, CHROME)  # the sliding pane's rail
    # doors: dark openings with steps and grab rails
    for d0, d1 in doors:
        box(fixed, (d0 + d1) / 2, y - s * 0.05, 1.5, d1 - d0, 0.1, 1.9, DARK)
        for k, zz in enumerate((0.42, 0.68)):
            box(fixed, (d0 + d1) / 2, s * (W2 - 0.12 - k * 0.22), zz, d1 - d0 - 0.06, 0.26, 0.05, GREY)
        for xx in (d0 + 0.05, d1 - 0.05):
            cyl(fixed, xx, y + s * 0.03, 1.55, 0.018, 1.6, CHROME, 'z', 6)
        box(fixed, (d0 + d1) / 2, y + s * 0.012, 2.52, d1 - d0 + 0.08, 0.02, 0.04, CHROME)
    # bands: a yellow skirt, a green panel of flowers under the windows, a border of triangles over them
    for a, b in spans(-L2 + 0.08, L2 - 0.02, arches + [(d0 - 0.02, d1 + 0.02) for d0, d1 in doors]):
        box(fixed, (a + b) / 2, y, 0.8, b - a, 0.012, 0.36, YEL)
        for zz in (0.62, 0.98):
            box(fixed, (a + b) / 2, y + s * 0.008, zz, b - a, 0.014, 0.035, CHROME)
        for k in range(int((b - a) / 0.34)):  # reflectors along the skirt, red and amber
            cyl(fixed, a + 0.17 + k * 0.34, y + s * 0.012, 0.8, 0.04, 0.012, RED if k % 2 else AMBER, 'y', 8)
    for a, b in spans(-L2 + 0.12, L2 - 0.3, [(d0 - 0.02, d1 + 0.02) for d0, d1 in doors]):
        box(fixed, (a + b) / 2, y, 1.25, b - a, 0.012, 0.42, GRN)
        box(fixed, (a + b) / 2, y + s * 0.008, 1.48, b - a, 0.014, 0.035, CHROME)
        box(fixed, (a + b) / 2, y + s * 0.008, 1.03, b - a, 0.014, 0.03, CHROME)
        for k in range(int((b - a) / 0.5)):
            flower(fixed, a + 0.25 + k * 0.5, y + s * 0.009, 1.25, 0.15, [PINK, YEL, CREAM, ORA][k % 4], [YEL, REDA, REDA, BLU][k % 4], s)
    for a, b in spans(-L2 + 0.2, L2 - 0.4, []):
        n = int((b - a) / 0.2)
        for k in range(n):
            x0 = a + k * 0.2
            fixed.add([(x0, y, 2.56), (x0 + 0.2, y, 2.56), (x0 + 0.1, y, 2.78)], [(0, 1, 2) if s < 0 else (2, 1, 0)], [REDA, BLU, YEL][k % 3])
        box(fixed, (a + b) / 2, y + s * 0.006, 2.53, b - a, 0.014, 0.03, CHROME)

# --- the front: windscreen, visor with lamps, grille, headlights, bumper and its chain fringe, mirrors, wipers ---
FX = L2 + 0.05
slope = math.atan2(0.13, 1.43)
box(fixed, FX - 0.065 + 0.012, 0, 2.07, 0.02, 2.2, 1.3, GLASS, ry=-slope)
box(fixed, FX - 0.06 + 0.02, 0, 2.07, 0.03, 0.06, 1.32, DARK, ry=-slope)  # centre pillar
for s in (1, -1):
    box(fixed, FX + 0.02, s * 0.45, 1.5, 0.02, 0.6, 0.025, DARK, ry=-0.3, rx=s * 0.3)  # wipers
# the visor over the windscreen: stripes and a row of lamps, chrome edged
box(fixed, FX - 0.1, 0, 2.93, 0.34, 2.5, 0.3, REDA, bevel=0.03)
for k, c in enumerate((YEL, GRN, BLU)):
    box(fixed, FX + 0.075, 0, 2.84 + k * 0.07, 0.01, 2.4, 0.05, c)
for k in range(9):
    cyl(fixed, FX + 0.075, -1.0 + k * 0.25, 3.03, 0.035, 0.03, AMBER, 'x', 8)
box(fixed, FX + 0.08, 0, 2.77, 0.02, 2.52, 0.03, CHROME)
box(fixed, FX + 0.08, 0, 3.09, 0.02, 2.52, 0.03, CHROME)
# the lower front: a painted panel, grille, two pairs of round headlamps, indicators
box(fixed, FX + 0.006, 0, 0.98, 0.012, 2.3, 0.62, YEL)
for k in range(5):
    box(fixed, FX + 0.02, 0, 0.78 + k * 0.08, 0.02, 0.9, 0.03, CHROME)
for s in (1, -1):
    for k, yy in enumerate((0.72, 0.98)):
        cyl(fixed, FX + 0.03, s * yy, 1.0, 0.11, 0.05, CHROME, 'x', 14)
        cyl(fixed, FX + 0.06, s * yy, 1.0, 0.085, 0.02, LENS, 'x', 14)
    box(fixed, FX + 0.03, s * 1.12, 1.22, 0.04, 0.12, 0.08, AMBER)
    flower(fixed, FX + 0.012, s * 0.45, 1.2, 0.07, PINK, YEL, 1)  # (on the front face: flattened along y is fine at this size)
box(fixed, FX + 0.11, 0, 0.62, 0.12, 2.55, 0.16, CHROME, bevel=0.03)  # bumper
for k in range(25):  # the chain fringe hanging from it
    yy = -1.2 + k * 0.1
    box(fixed, FX + 0.15, yy, 0.47, 0.008, 0.008, 0.14, CHROME)
    cyl(fixed, FX + 0.15, yy, 0.39, 0.018, 0.03, [YEL, REDA, GRN, BLU][k % 4], 'z', 6)
for s in (1, -1):  # big mirrors on bent stalks
    box(fixed, FX - 0.1, s * (W2 + 0.18), 2.35, 0.04, 0.38, 0.04, CHROME, rx=s * 0.35)
    box(fixed, FX + 0.05, s * (W2 + 0.34), 2.05, 0.05, 0.04, 0.6, CHROME)
    box(fixed, FX + 0.08, s * (W2 + 0.34), 1.95, 0.06, 0.24, 0.4, DARK, bevel=0.02)

# --- the rear: window, painted panel with a big flower, tail lamps, bumper, ladder ---
RX = -L2
box(fixed, RX - 0.008, 0, 2.2, 0.012, 2.0, 0.75, GLASS)
box(fixed, RX - 0.006, 0, 1.25, 0.012, 2.3, 0.9, BLU)
for i in range(8):  # a big flower medallion, petals round an eye
    a = 2 * math.pi * i / 8
    cyl(fixed, RX - 0.02, math.cos(a) * 0.2, 1.25 + math.sin(a) * 0.2, 0.11, 0.012, [YEL, PINK][i % 2], 'x', 10)
cyl(fixed, RX - 0.026, 0, 1.25, 0.12, 0.012, REDA, 'x', 12)
for s in (1, -1):
    cyl(fixed, RX - 0.02, s * 1.0, 1.0, 0.08, 0.04, RED, 'x', 12)
    cyl(fixed, RX - 0.02, s * 1.0, 1.2, 0.06, 0.04, AMBER, 'x', 12)
box(fixed, RX - 0.1, 0, 0.62, 0.12, 2.5, 0.14, CHROME, bevel=0.03)
for yy in (-0.95, -0.65):  # the ladder up the back, on the right
    box(fixed, RX - 0.08, yy, 2.0, 0.03, 0.03, 2.3, CHROME)
for k in range(9):
    box(fixed, RX - 0.08, -0.8, 0.95 + k * 0.26, 0.03, 0.3, 0.025, CHROME)

# --- the roof rack and luggage ---
for s in (1, -1):
    box(fixed, -0.3, s * 1.05, 3.28, 8.4, 0.04, 0.04, CHROME)
    for k in range(9):
        box(fixed, -4.45 + k * 1.05, s * 1.05, 3.14, 0.035, 0.035, 0.28, CHROME)
for x in (-4.5, 3.9):
    box(fixed, x, 0, 3.28, 0.04, 2.1, 0.04, CHROME)
for k, (x, y, sx, sy, sz) in enumerate(((-3.2, 0.3, 1.1, 0.9, 0.45), (-1.9, -0.4, 0.8, 0.8, 0.35), (-0.6, 0.35, 1.3, 0.7, 0.5), (1.2, -0.3, 0.9, 1.0, 0.4), (2.4, 0.4, 0.7, 0.6, 0.3))):
    box(fixed, x, y, 3.0 + sz / 2, sx, sy, sz, TARP[k % 4], rz=0.1 * (k - 2), bevel=0.08)


# ================================================================ the smaller vehicles and the goods truck
# Each keeps the size and wheel positions of the model it replaces (src/city/vehicles.ts), so traffic and story
# scenes need no change. Helpers first.

def arch_profile(x0, x1, z0, axles, ar, wz):
    """The bottom of a side profile from the rear x0 to the front x1 at height z0, arched over each axle."""
    pts = [(x0, z0)]
    a0 = math.asin(max(-1.0, min(1.0, (z0 - wz) / ar)))
    for cx in sorted(axles):
        for i in range(13):
            a = math.pi - a0 - (math.pi - 2 * a0) * i / 12
            pts.append((cx + math.cos(a) * ar, wz + math.sin(a) * ar))
    pts.append((x1, z0))
    return pts


def slab(pts, w2, bevel=0.0, keep=lambda v: True, seg=3):
    """A side profile (x, z) extruded across +-w2; edges across it whose ends pass keep(v) are rounded."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, -w2, z)) for x, z in pts])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(0, 2 * w2, 0), verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > w2 and all(keep(v) for v in e.verts)]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
    return bm


def prism_x(poly, x0, x1):
    """A shape drawn across the vehicle (y, z), extruded along x from x0 to x1."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x0, y, z)) for y, z in poly])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(x1 - x0, 0, 0), verts=[e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def not_arch(axles, ar, wz):
    return lambda v: all(math.hypot(v.co.x - cx, v.co.z - wz) > ar + 0.02 for cx in axles)


def biggest(bm, test):
    faces = [f for f in bm.faces if test(f.normal, f.calc_center_median())]
    return max(faces, key=lambda f: f.calc_area()) if faces else None


def glaze(bm, faces, rim=0.05):
    """Inset faces into glass in a frame of the body; returns the glass faces."""
    faces = [f for f in faces if f]
    bmesh.ops.inset_individual(bm, faces=faces, thickness=rim, depth=-0.008)
    return set(faces)


def give(bm, pick, m=Matrix.Identity(4)):
    """Hand each face to an accumulator: pick(face) -> (acc, colour)."""
    for f in bm.faces:
        acc, col = pick(f)
        acc.add([v.co for v in f.verts], [list(range(len(f.verts)))], col, m)
    bm.free()


def flat(acc, pts, col):
    """A flat panel facing out from the vehicle's centre line (decals on a body side, windows): the world
    material draws front faces only."""
    n = len(pts)
    nx = sum((pts[i][1] - pts[(i + 1) % n][1]) * (pts[i][2] + pts[(i + 1) % n][2]) for i in range(n))
    ny = sum((pts[i][2] - pts[(i + 1) % n][2]) * (pts[i][0] + pts[(i + 1) % n][0]) for i in range(n))
    cx, cy = sum(q[0] for q in pts) / n, sum(q[1] for q in pts) / n
    out = cx * nx + cy * ny > 0
    acc.add(pts, [list(range(n)) if out else list(reversed(range(n)))], col)


def liners(acc, axles, ar, wz, y_out, y_in, z0=0.0):
    a0 = math.asin(max(-1.0, min(1.0, (z0 - wz) / ar)))
    for cx in axles:
        for s in (1, -1):
            v, fs = [], []
            for i in range(13):
                a = a0 + (math.pi - 2 * a0) * i / 12
                v += [(cx + math.cos(a) * ar, s * y_out, wz + math.sin(a) * ar), (cx + math.cos(a) * ar, s * y_in, wz + math.sin(a) * ar)]
            for i in range(12):  # facing the wheel
                fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) if s > 0 else (2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i))
            acc.add(v, fs, RUBBER)


def rbox(acc, x, y, z, sx, sy, sz, col, r=0.03, **k):
    box(acc, x, y, z, sx, sy, sz, col, bevel=r, **k)


PLATE, SEAT, WOOD, WOOD2, CANVAS = lin(0xe8e6dc), lin(0x5e1c24), lin(0x7a5232), lin(0x5a3a22), lin(0x1e1e1c)
SACKS = [lin(h) for h in (0xd9ccb0, 0xc8b48c, 0xe6e0d2)]


# ---------------------------------------------------------------- a small saloon (generic, no badges)
def car():
    p, f = Acc(), Acc()
    W2, BELT, ROOF = 0.8, 0.97, 1.43
    AXL, AR, WZ = [1.18, -1.2], 0.37, 0.3
    pts = arch_profile(-1.95, 1.95, 0.3, AXL, AR, WZ) + [(1.98, 0.62), (1.9, 0.8), (0.85, 0.93), (0.22, ROOF), (-0.72, ROOF), (-1.38, 1.0), (-1.88, 0.97), (-1.97, 0.62)]
    bm = slab(pts, W2, 0.075, not_arch(AXL, AR, WZ))
    taper = lambda z: 1 - 0.17 * max(0.0, z - BELT) / (ROOF - BELT)
    for v in bm.verts:
        v.co.y *= taper(v.co.z) * (1 - 0.05 * max(0.0, v.co.x - 1.5) / 0.5)
    glass = glaze(bm, [biggest(bm, lambda n, c: n.x > 0.4 and n.z > 0.3 and c.z > BELT), biggest(bm, lambda n, c: n.x < -0.4 and n.z > 0.3 and c.z > BELT + 0.05)], 0.06)
    give(bm, lambda fc: (f, GLASS) if fc in glass else (p, WHITE))
    # side windows on the tapered greenhouse, chrome along the belt, door shut lines, handles, a rubbing strip
    xa = lambda z: 0.85 + (z - 0.93) * (0.22 - 0.85) / (ROOF - 0.93)
    xc = lambda z: -0.72 - (ROOF - z) * 0.66 / 0.43
    for s in (1, -1):
        y = lambda z, o=0.004: s * (W2 * taper(z) + o)
        for poly in ([(-0.17, 1.01), (xa(1.01) - 0.08, 1.01), (xa(1.33) - 0.08, 1.33), (-0.17, 1.33)],
                     [(xc(1.01) + 0.08, 1.01), (-0.29, 1.01), (-0.29, 1.33), (xc(1.33) + 0.08, 1.33)]):
            flat(f, [(x, y(z), z) for x, z in poly], GLASS)
        box(f, -0.25, s * W2, 0.985, 2.15, 0.014, 0.022, CHROME)
        for x in (0.8, -0.22, -0.82):
            flat(f, [(x - 0.006, s * (W2 + 0.002), 0.36), (x + 0.006, s * (W2 + 0.002), 0.36), (x + 0.006, s * (W2 + 0.002), 0.95), (x - 0.006, s * (W2 + 0.002), 0.95)], DARK)
        for x in (0.42, -0.52):
            rbox(f, x, s * (W2 + 0.012), 0.86, 0.13, 0.025, 0.035, CHROME, 0.01)
        box(f, -0.02, s * (W2 + 0.008), 0.6, 1.5, 0.02, 0.05, DARK)
        rbox(p, 0.7, s * (W2 + 0.1), 1.04, 0.09, 0.15, 0.1, WHITE, 0.03)  # mirror housing, body colour
        box(f, 0.74, s * (W2 + 0.04), 1.0, 0.04, 0.1, 0.03, DARK)
        box(f, 0.66, s * (W2 + 0.176), 1.04, 0.01, 0.12, 0.08, GLASS)
        # lamps: headlamp in a chrome rim, indicator, tail lamp with its amber half
        rbox(f, 1.955, s * 0.55, 0.62, 0.05, 0.34, 0.16, CHROME, 0.03)
        rbox(f, 1.975, s * 0.55, 0.62, 0.03, 0.3, 0.12, LENS, 0.025)
        rbox(f, 1.975, s * 0.72, 0.47, 0.03, 0.1, 0.06, AMBER, 0.012)
        rbox(f, -1.955, s * 0.6, 0.74, 0.04, 0.24, 0.13, RED, 0.025)
        rbox(f, -1.965, s * 0.42, 0.74, 0.03, 0.1, 0.1, AMBER, 0.02)
        box(f, 0.78, s * 0.3, 0.955, 0.02, 0.5, 0.02, DARK, rz=s * 0.12)  # wipers
    rbox(f, 1.97, 0, 0.6, 0.04, 0.66, 0.14, DARK, 0.02)  # grille and its bars
    for z in (0.56, 0.6, 0.64):
        box(f, 1.99, 0, z, 0.01, 0.62, 0.012, CHROME)
    rbox(f, 1.99, 0, 0.37, 0.16, 1.62, 0.17, GREY, 0.05)  # bumpers
    rbox(f, -1.99, 0, 0.37, 0.16, 1.62, 0.17, GREY, 0.05)
    box(f, 2.075, 0, 0.38, 0.01, 0.42, 0.11, PLATE)
    box(f, -1.94, 0, 0.53, 0.01, 0.42, 0.11, PLATE)
    box(f, 0, 0, 0.28, 3.3, 1.36, 0.14, DARK)
    cyl(f, -1.9, -0.42, 0.24, 0.03, 0.2, CHROME, 'x', 8)
    liners(f, AXL, AR - 0.01, WZ, W2 - 0.005, 0.45, 0.3)
    return p, f


# ---------------------------------------------------------------- a Karachi auto-rickshaw
def rickshaw():
    p, f = Acc(), Acc()
    rbox(p, -0.1, 0, 0.32, 2.45, 1.22, 0.1, WHITE, 0.03)  # floor pan
    side = arch_profile(-1.3, -0.14, 0.36, [-0.86], 0.25, 0.33) + [(-0.14, 0.84), (-1.2, 0.92), (-1.3, 0.86)]
    for s in (1, -1):
        give(slab(side, 0.025, 0.012), lambda fc: (p, WHITE), Matrix.Translation((0, s * 0.59, 0)))
    rbox(p, -1.3, 0, 0.62, 0.05, 1.23, 0.52, WHITE, 0.02)  # the tub's back
    # the cowl over the front wheel, narrowing to the nose
    cowl = slab([(0.52, 0.38), (1.22, 0.38), (1.29, 0.6), (1.19, 1.02), (0.96, 1.08), (0.7, 0.95), (0.52, 0.7)], 0.475, 0.11, seg=4)
    for v in cowl.verts:
        v.co.y *= 1 - 0.3 * max(0.0, min(1.0, (v.co.x - 0.6) / 0.7))
    give(cowl, lambda fc: (p, WHITE))
    # the hood: a curved canvas shell with a back, a chrome edge and a coloured fringe
    arc = lambda r: [(math.sin(a) * r, 0.62 + math.cos(a) * r) for a in (-0.72 + i * 0.144 for i in range(11))]
    give(prism_x(arc(1.0) + list(reversed(arc(0.965))), -1.3, 1.1), lambda fc: (f, CANVAS))
    back = [(-0.62, 0.84), (0.62, 0.84)] + [(math.sin(a) * 0.965, 0.62 + math.cos(a) * 0.965) for a in (0.698 - i * 0.1396 for i in range(11))]
    give(prism_x(back, -1.3, -1.26), lambda fc: (f, CANVAS))
    for s in (1, -1):
        box(f, -0.1, s * 0.66, 1.21, 2.42, 0.02, 0.03, CHROME)
        box(f, -0.1, s * 0.655, 1.15, 2.4, 0.02, 0.1, CANVAS)
        for i in range(16):
            x = -1.24 + i * 0.152
            box(f, x, s * 0.662, 1.07, 0.1, 0.012, 0.07, ART[(i + (s > 0) * 3) % len(ART)])
            cyl(f, x, s * 0.666, 1.03, 0.012, 0.02, CHROME, 'z', 6)
        for x in (0.98, -0.18, -1.28):  # stanchions up to the hood
            cyl(f, x, s * 0.62, 1.04 if x > 0.5 else 1.02, 0.017, 0.36 if x > 0.5 else 0.36, CHROME, 'z', 8)
        box(f, -0.67, s * 0.618, 0.885, 1.1, 0.012, 0.035, CHROME, ry=math.atan2(0.08, 1.06))
        for k in range(4):  # reflectors and a painted band on the tub
            cyl(f, -0.32 - k * 0.24, s * 0.617, 0.72, 0.03, 0.01, RED if k % 2 else AMBER, 'y', 8)
        flat(f, [(-1.26, s * 0.617, 0.62), (-0.16, s * 0.617, 0.62), (-0.16, s * 0.617, 0.66), (-1.26, s * 0.617, 0.66)], YEL)
        rbox(f, 1.25, s * 0.3, 0.56, 0.05, 0.1, 0.06, AMBER, 0.015)
        rbox(f, -1.335, s * 0.5, 0.72, 0.03, 0.09, 0.12, RED, 0.015)
        box(f, -1.12, s * 0.6, 0.18, 0.02, 0.16, 0.24, DARK)  # mud flaps
    box(f, 1.03, 0, 1.07, 0.02, 0.86, 0.46, GLASS, ry=0.2)  # windscreen in a chrome frame
    for z in (0.83, 1.31):
        box(f, 1.03 + (z - 1.07) * 0.2, 0, z, 0.025, 0.9, 0.025, CHROME)
    # seats, handlebar and its column, headlamp, bumper bar, rear plate, a painted flower on the back
    rbox(f, -0.85, 0, 0.68, 0.5, 1.1, 0.12, SEAT, 0.04)
    rbox(f, -1.19, 0, 0.94, 0.09, 1.1, 0.42, SEAT, 0.04, ry=-0.15)
    rbox(f, 0.4, 0, 0.78, 0.36, 0.46, 0.1, DARK, 0.04)
    cyl(f, 0.82, 0, 1.0, 0.016, 0.64, CHROME, 'y', 8)
    for s in (1, -1):
        cyl(f, 0.82, s * 0.29, 1.0, 0.024, 0.1, DARK, 'y', 8)
    cyl(f, 0.88, 0, 0.92, 0.02, 0.2, CHROME, 'z', 8)
    cyl(f, 1.27, 0, 0.74, 0.1, 0.04, CHROME, 'x', 14)
    cyl(f, 1.29, 0, 0.74, 0.08, 0.02, LENS, 'x', 14)
    cyl(f, 1.33, 0, 0.41, 0.022, 0.84, CHROME, 'y', 8)
    box(f, -1.33, 0, 0.44, 0.01, 0.32, 0.13, PLATE)
    for i in range(6):
        a = 2 * math.pi * i / 6
        cyl(f, -1.33, math.cos(a) * 0.07, 0.68 + math.sin(a) * 0.07, 0.045, 0.01, [YEL, PINK][i % 2], 'x', 8)
    cyl(f, -1.335, 0, 0.68, 0.04, 0.01, REDA, 'x', 8)
    box(f, 0, 0, 0.2, 2.0, 0.9, 0.1, DARK)
    return p, f


# ---------------------------------------------------------------- a small cab-over pickup with sacks in the bed
def pickup():
    p, f = Acc(), Acc()
    W2 = 0.71
    cab = slab(arch_profile(0.62, 1.66, 0.42, [1.12], 0.35, 0.28) + [(1.69, 0.98), (1.44, 1.72), (1.34, 1.79), (0.62, 1.79)], W2, 0.07, not_arch([1.12], 0.35, 0.28))
    for v in cab.verts:
        v.co.y *= 1 - 0.06 * max(0.0, v.co.z - 1.0) / 0.79
    glass = glaze(cab, [biggest(cab, lambda n, c: n.x > 0.5 and n.z > 0.15 and c.z > 1.0)], 0.06)
    give(cab, lambda fc: (f, GLASS) if fc in glass else (p, WHITE))
    xw = lambda z: 1.69 + (z - 0.98) * (1.44 - 1.69) / (1.72 - 0.98)
    for s in (1, -1):
        y = lambda z, o=0.004: s * (W2 * (1 - 0.06 * max(0.0, z - 1.0) / 0.79) + o)
        flat(f, [(x, y(z), z) for x, z in [(0.8, 1.1), (xw(1.1) - 0.12, 1.1), (xw(1.6) - 0.12, 1.6), (0.8, 1.6)]], GLASS)
        for poly in ([(0.72, 0.72), (0.73, 0.72), (0.73, 1.7), (0.72, 1.7)], [(0.72, 0.71), (1.6, 0.71), (1.6, 0.72), (0.72, 0.72)]):
            flat(f, [(x, y(z, 0.002), z) for x, z in poly], DARK)
        rbox(f, 0.86, y(1.0, 0.012), 1.0, 0.12, 0.02, 0.03, CHROME, 0.008)
        box(f, 1.5, s * (W2 + 0.07), 1.3, 0.03, 0.14, 0.03, CHROME)
        rbox(f, 1.5, s * (W2 + 0.15), 1.38, 0.04, 0.09, 0.2, DARK, 0.015)
        rbox(f, 1.68, s * 0.5, 0.8, 0.04, 0.26, 0.15, CHROME, 0.025)
        rbox(f, 1.695, s * 0.5, 0.8, 0.03, 0.22, 0.11, LENS, 0.02)
        rbox(f, 1.685, s * 0.63, 0.63, 0.03, 0.09, 0.06, AMBER, 0.012)
        rbox(f, -1.72, s * 0.6, 0.56, 0.04, 0.12, 0.18, RED, 0.02)
        box(f, -1.5, s * 0.62, 0.22, 0.02, 0.2, 0.26, DARK)
    rbox(f, 1.69, 0, 0.9, 0.03, 0.72, 0.09, DARK, 0.015)  # grille
    rbox(f, 1.71, 0, 0.47, 0.13, 1.46, 0.15, GREY, 0.04)  # bumper
    box(f, 1.785, 0, 0.47, 0.01, 0.34, 0.11, PLATE)
    box(f, 0.615, 0, 1.4, 0.01, 0.9, 0.34, GLASS)  # rear cab window
    # the bed: floor, a skirt arched over the rear wheels, ribbed drop sides with hinges, tailgate, headboard guard
    give(slab(arch_profile(-1.68, 0.6, 0.42, [-1.0], 0.35, 0.28) + [(0.6, 0.66), (-1.68, 0.66)], W2), lambda fc: (p, WHITE))
    rbox(p, -0.54, 0, 0.67, 2.3, 1.42, 0.04, WHITE, 0.01)
    for s in (1, -1):
        rbox(p, -0.54, s * 0.69, 0.87, 2.3, 0.04, 0.38, WHITE, 0.012)
        for z in (0.78, 0.96):
            box(p, -0.54, s * 0.713, z, 2.2, 0.012, 0.035, WHITE)
        for x in (-1.4, -0.54, 0.3):
            box(f, x, s * 0.715, 0.7, 0.06, 0.015, 0.05, CHROME)
    rbox(p, -1.68, 0, 0.87, 0.04, 1.42, 0.38, WHITE, 0.012)
    for z in (0.78, 0.96):
        box(p, -1.703, 0, z, 0.012, 1.32, 0.035, WHITE)
    rbox(p, 0.58, 0, 0.98, 0.05, 1.42, 0.6, WHITE, 0.012)
    for y in (-0.62, -0.31, 0, 0.31, 0.62):
        cyl(f, 0.56, y, 1.45, 0.016, 0.42, DARK, 'z', 6)
    cyl(f, 0.56, 0, 1.66, 0.02, 1.28, DARK, 'y', 6)
    box(f, -1.73, 0, 0.58, 0.01, 0.34, 0.11, PLATE)
    for k, (x, y, rz) in enumerate(((-0.3, 0.3, 0.2), (-0.9, -0.25, -0.3), (-1.3, 0.35, 0.5))):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=1.0)
        give(bm, lambda fc, k=k: (f, SACKS[k]), M(x, y, 0.86, 0, 0.1, rz, (0.36, 0.26, 0.2)))
    box(f, 0, 0, 0.3, 3.2, 1.0, 0.16, DARK)
    cyl(f, -0.2, -0.45, 0.36, 0.13, 0.5, DARK, 'x', 10)
    liners(f, [1.12, -1.0], 0.34, 0.28, W2 - 0.005, 0.4, 0.42)
    return p, f


# ---------------------------------------------------------------- a Karachi goods truck: cab-over, a painted crown, a decorated body
def truck():
    p, f = Acc(), Acc()
    W2, CX0 = 1.15, 1.75
    cab = slab(arch_profile(CX0, 3.62, 0.62, [2.7], 0.66, 0.5) + [(3.63, 1.45), (3.5, 2.4), (3.38, 2.52), (CX0, 2.52)], W2, 0.1, not_arch([2.7], 0.66, 0.5))
    glass = glaze(cab, [biggest(cab, lambda n, c: n.x > 0.5 and n.z > 0.05 and c.z > 1.6)], 0.08)
    give(cab, lambda fc: (f, GLASS) if fc in glass else (p, WHITE))
    for s in (1, -1):
        y = s * (W2 + 0.004)
        flat(f, [(2.55, y, 1.62), (3.38, y, 1.62), (3.44, y, 2.3), (2.55, y, 2.3)], GLASS)
        for poly in ([(2.42, 1.4), (2.43, 1.4), (2.43, 2.4), (2.42, 2.4)], [(2.42, 1.4), (3.5, 1.4), (3.5, 1.41), (2.42, 1.41)]):
            flat(f, [(x, s * (W2 + 0.002), z) for x, z in poly], DARK)
        rbox(f, 2.55, s * (W2 + 0.015), 1.5, 0.16, 0.025, 0.035, CHROME, 0.01)
        box(f, 2.5, s * (W2 + 0.08), 0.95, 0.35, 0.18, 0.04, CHROME)  # step
        box(f, 3.55, s * (W2 + 0.2), 2.3, 0.04, 0.4, 0.04, CHROME, rx=s * 0.3)  # mirror on its stalk
        rbox(f, 3.6, s * (W2 + 0.38), 2.05, 0.06, 0.26, 0.42, DARK, 0.02)
        # front: twin round lamps, indicators
        for yy in (0.62, 0.88):
            cyl(f, 3.64, s * yy, 1.05, 0.12, 0.05, CHROME, 'x', 14)
            cyl(f, 3.665, s * yy, 1.05, 0.095, 0.02, LENS, 'x', 14)
        rbox(f, 3.64, s * 1.05, 1.28, 0.04, 0.12, 0.08, AMBER, 0.015)
    for k in range(6):  # grille bars, a painted band, the bumper and its chain fringe
        box(f, 3.64, 0, 0.82 + k * 0.08, 0.02, 0.8, 0.03, CHROME)
    for k, c in enumerate((YEL, GRN, REDA)):
        box(f, 3.632, 0, 1.3 + k * 0.045, 0.01, 2.2, 0.04, c)
    rbox(f, 3.72, 0, 0.62, 0.14, 2.4, 0.18, CHROME, 0.04)
    for k in range(23):
        yy = -1.1 + k * 0.1
        box(f, 3.76, yy, 0.46, 0.008, 0.008, 0.15, CHROME)
        cyl(f, 3.76, yy, 0.37, 0.02, 0.03, [YEL, REDA, GRN, BLU][k % 4], 'z', 6)
    box(f, 3.79, 0, 0.62, 0.01, 0.4, 0.12, PLATE)
    # the crown over the windscreen: an arched board with stripes, flowers, lamps and chrome
    crown = [(-1.15, 0), (1.15, 0), (1.15, 0.55)] + [(math.cos(a) * 1.15, 0.55 + math.sin(a) * 0.45) for a in (i * math.pi / 10 for i in range(1, 10))] + [(-1.15, 0.55)]
    give(prism_x([(y, z + 2.5) for y, z in crown], 3.24, 3.36), lambda fc: (f, REDA))
    for k, c in enumerate((YEL, GRN, BLU)):
        box(f, 3.365, 0, 2.6 + k * 0.1, 0.01, 2.2, 0.06, c)
    for k in range(5):
        flower(f, 3.37, -0.8 + k * 0.4, 2.98, 0.1, [PINK, YEL, CREAM, ORA, PINK][k], REDA, 1)
    for k in range(11):
        cyl(f, 3.38, -1.0 + k * 0.2, 2.53, 0.03, 0.03, AMBER, 'x', 8)
    for z in (2.5, 3.05):
        box(f, 3.37, 0, z, 0.02, 2.32, 0.03, CHROME)
    # the body: wooden walls painted in bands, chrome strips, reflectors; the back with a medallion; a tarpaulin on top
    rbox(f, -0.95, 0, 2.05, 5.2, 2.45, 2.0, WOOD, 0.03)
    for s in (1, -1):
        y = s * 1.229
        flat(f, [(-3.5, y, 1.12), (1.6, y, 1.12), (1.6, y, 1.48), (-3.5, y, 1.48)], BLU)
        flat(f, [(-3.5, y, 1.58), (1.6, y, 1.58), (1.6, y, 2.12), (-3.5, y, 2.12)], YEL)
        flat(f, [(-3.5, y, 2.22), (1.6, y, 2.22), (1.6, y, 2.6), (-3.5, y, 2.6)], GRN)
        for k in range(12):
            flower(f, -3.3 + k * 0.43, y + s * 0.004, 1.3, 0.13, [PINK, YEL, CREAM, ORA][k % 4], [YEL, REDA, REDA, BLU][k % 4], s)
        for k in range(6):
            cx = -3.1 + k * 0.85
            for i in range(8):
                a = 2 * math.pi * i / 8
                cyl(f, cx + math.cos(a) * 0.14, y + s * 0.004, 1.85 + math.sin(a) * 0.14, 0.08, 0.008, [REDA, BLU][i % 2], 'y', 8)
            cyl(f, cx, y + s * 0.006, 1.85, 0.08, 0.008, GRN, 'y', 10)
        for k in range(25):
            x0 = -3.5 + k * 0.204
            flat(f, [(x0, y + s * 0.003, 2.26), (x0 + 0.204, y + s * 0.003, 2.26), (x0 + 0.102, y + s * 0.003, 2.56)], [REDA, YEL, BLU][k % 3])
        for z in (1.1, 1.53, 2.17, 2.62):
            box(f, -0.95, y + s * 0.005, z, 5.12, 0.012, 0.035, CHROME)
        for k in range(16):
            cyl(f, -3.4 + k * 0.33, y + s * 0.006, 1.03, 0.04, 0.012, RED if k % 2 else AMBER, 'y', 8)
        for z in (2.72, 2.86, 3.0):
            box(f, -0.95, y + s * 0.004, z, 5.2, 0.014, 0.08, WOOD2)
        box(f, -3.4, s * 1.0, 0.3, 0.03, 0.4, 0.45, RUBBER)  # mud flaps with a reflector each
        cyl(f, -3.42, s * 1.0, 0.25, 0.06, 0.012, RED, 'x', 8)
    rx = -3.56
    flat(f, [(rx, -1.15, 1.1), (rx, 1.15, 1.1), (rx, 1.15, 2.65), (rx, -1.15, 2.65)], REDA)
    for i in range(10):
        a = 2 * math.pi * i / 10
        cyl(f, rx - 0.01, math.cos(a) * 0.32, 1.9 + math.sin(a) * 0.32, 0.17, 0.012, [YEL, PINK][i % 2], 'x', 10)
    cyl(f, rx - 0.016, 0, 1.9, 0.18, 0.012, BLU, 'x', 12)
    for s in (1, -1):
        cyl(f, rx - 0.02, s * 0.95, 1.25, 0.09, 0.04, RED, 'x', 12)
        cyl(f, rx - 0.02, s * 0.95, 1.48, 0.07, 0.04, AMBER, 'x', 12)
    rbox(f, rx - 0.08, 0, 0.75, 0.12, 2.4, 0.14, CHROME, 0.03)
    for k in range(23):
        yy = -1.1 + k * 0.1
        box(f, rx - 0.12, yy, 0.6, 0.008, 0.008, 0.15, CHROME)
        cyl(f, rx - 0.12, yy, 0.51, 0.02, 0.03, [YEL, REDA, GRN, BLU][k % 4], 'z', 6)
    rbox(f, -0.95, 0, 3.2, 5.1, 2.4, 0.36, TARP[2], 0.12)
    for k in range(6):
        box(f, -3.2 + k * 0.9, 0, 3.39, 0.03, 2.42, 0.02, DARK)
    # under: chassis, fuel tank, battery box, spare wheel
    box(f, 0.2, 0, 0.72, 7.2, 1.3, 0.24, DARK)
    cyl(f, 0.6, 1.0, 0.68, 0.24, 0.9, GREY, 'x', 12)
    box(f, 0.6, -1.0, 0.72, 0.6, 0.35, 0.35, DARK)
    cyl(f, -0.6, 0, 0.62, 0.46, 0.25, RUBBER, 'z', 14)
    liners(f, [2.7], 0.64, 0.5, W2 - 0.005, 0.7, 0.62)
    return p, f


def mesh(name, acc):
    me = bpy.data.meshes.new(name)
    me.from_pydata(acc.v, [], acc.f)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    ci = bm.faces.layers.int.new('ci')  # each face keeps its colour through the operations below
    for i, f in enumerate(bm.faces):
        f[ci] = i
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    big = [f for f in bm.faces if len(f.verts) > 4]
    out = bmesh.ops.triangulate(bm, faces=big, quad_method='BEAUTY', ngon_method='EAR_CLIP')  # concave sides (arches)
    flat = set(out['faces'])
    for f in bm.faces:
        f.smooth = f not in flat  # big flat panels shade flat
    for e in bm.edges:  # hard edges where faces meet at more than 35 degrees
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(math.pi) < math.radians(35)
    cols = [acc.c[f[ci]] for f in bm.faces]
    bm.to_mesh(me)
    bm.free()
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for p, c in zip(me.polygons, cols):
        for li in p.loop_indices:
            col.data[li].color = (*c, 1.0)
    me.color_attributes.active_color = col
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    print(name, len(me.polygons), 'faces')
    return ob


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
obs = [mesh('bus_paint', paint), mesh('bus_fixed', fixed)]
for name, make in (('car', car), ('rickshaw', rickshaw), ('pickup', pickup), ('truck', truck)):
    pa, fi = make()
    obs += [mesh(name + '_paint', pa), mesh(name + '_fixed', fi)]
for o in obs:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_materials='NONE',
                          export_vertex_color='ACTIVE', export_normals=True, export_texcoords=False, export_yup=True, export_apply=False)
print('exported', OUT, os.path.getsize(OUT) // 1024, 'KB')
