# Empress Market (Saddar, Karachi, 1889) for Jhapta, built in Blender from code.
# Build the model and write public/models/empress.glb and empress_light.png (takes a few minutes):
#   blender -b --factory-startup --python scripts/blender/empress.py
# Inside a running Blender, exec() it; set EM_NO_EXPORT = True first to only build the model.
# Textures come from Poly Haven (CC0) into ../assets-raw/polyhaven: sandstone_blocks_08 (2k),
# worn_corrugated_iron and rusty_metal_sheet (1k): diffuse and nor_gl maps.
# Units are metres, Blender Z up. The front (clock tower side) faces +Y; the glTF exporter turns
# +Y into three.js -Z, the lot side nearest the market's map point (see src/world/empress.ts).
import bpy, bmesh, math
from mathutils import Vector, Matrix

HL, HW = 35.6, 31.4          # half length (x) and half width (y) of the building on its lot
DEPTH = 12.0                 # depth of the hall ranges round the courtyard
HALL_H = 7.2                 # hall wall height, top of the cornice
PAV = 13.0                   # corner pavilion size
PAV_H = 13.2                 # pavilion wall height
TW = 9.0                     # tower width
TOWER_OUT = 2.6              # how far the tower stands out of the front
TOP = 32.5                   # top of the tower masonry
UP = Vector((0, 0, 1))


# ---------------------------------------------------------------- outlines (u along the wall, v up)
def arch_top(w, spring, rise, seg=7):
    """Points over a pointed arch from the left springing to the right springing.
    rise = w/2 gives a round arch; more gives a pointed one."""
    c = max(0.0, (rise * rise - w * w / 4) / w)   # arc centres sit at +-c on the springing line
    r = w / 2 + c
    top = math.atan2(rise, c)
    left = [(c - r * math.cos(top * i / seg), spring + r * math.sin(top * i / seg)) for i in range(seg)]
    right = [(-c + r * math.cos(top * i / seg), spring + r * math.sin(top * i / seg)) for i in range(seg - 1, -1, -1)]
    return left + [(0.0, spring + rise)] + right


def arch(w, spring, rise, bottom=0.0, seg=7):
    """Closed arch outline, counter-clockwise seen from the front."""
    return [(w / 2, bottom)] + list(reversed(arch_top(w, spring, rise, seg))) + [(-w / 2, bottom)]


def arch_chain(w, spring, rise, bottom=0.0, grow=0.0, seg=7):
    """Open chain from the left foot over the arch to the right foot, grown outward by grow."""
    W, R = w + 2 * grow, rise + grow
    return [(-W / 2, bottom)] + arch_top(W, spring, R, seg) + [(W / 2, bottom)]


# ---------------------------------------------------------------- mesh building
class Part:
    """Geometry for one material."""
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def poly(self, pts):
        return self.bm.faces.new([self.bm.verts.new(p) for p in pts])

    def box(self, c, size, rz=0.0):
        """Box with its bottom centre at c, size (sx, sy, sz), turned rz about Z."""
        sx, sy, sz = size[0] / 2, size[1] / 2, size[2]
        m = Matrix.Translation(Vector(c)) @ Matrix.Rotation(rz, 4, 'Z')
        p = [m @ Vector(v) for v in [(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0),
                                       (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]]
        for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
            self.poly([p[i] for i in f])

    def wbox(self, fr, u0, u1, v0, v1, d0, d1):
        """Box on a wall frame: u (along), v (up), d (out of the wall)."""
        o, u, n = fr
        P = lambda a, b, d: o + u * a + UP * b + n * d
        q = [P(u0, v0, d0), P(u1, v0, d0), P(u1, v1, d0), P(u0, v1, d0),
             P(u0, v0, d1), P(u1, v0, d1), P(u1, v1, d1), P(u0, v1, d1)]
        for f in [(4, 5, 6, 7), (0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
            self.poly([q[i] for i in f])

    def prism(self, outline, fr, d0, d1, back=True):
        """A closed outline (u, v) pushed out of the wall from depth d0 to d1."""
        o, u, n = fr
        P = lambda q, d: o + u * q[0] + UP * q[1] + n * d
        front = [P(q, d1) for q in outline]
        rear = [P(q, d0) for q in outline]
        self.poly(front)
        if back:
            self.poly(list(reversed(rear)))
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            self.poly([rear[i], rear[j], front[j], front[i]])

    def ring(self, inner, outer, fr, d0, d1):
        """A moulding between two open chains with the same number of points."""
        o, u, n = fr
        P = lambda q, d: o + u * q[0] + UP * q[1] + n * d
        for i in range(len(inner) - 1):
            a, b, c, e = inner[i], inner[i + 1], outer[i + 1], outer[i]
            self.poly([P(a, d1), P(b, d1), P(c, d1), P(e, d1)])
            self.poly([P(e, d0), P(e, d1), P(c, d1), P(c, d0)])
            self.poly([P(a, d0), P(b, d0), P(b, d1), P(a, d1)])
        q, r = inner[0], outer[0]
        self.poly([P(q, d0), P(q, d1), P(r, d1), P(r, d0)])
        q, r = inner[-1], outer[-1]
        self.poly([P(q, d0), P(r, d0), P(r, d1), P(q, d1)])

    def obj(self):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0005)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def wall(p0, p1, normal):
    """Frame for a wall from p0 to p1 (x, y) whose outside faces normal: origin at p0 on the ground."""
    a, b = Vector((p0[0], p0[1], 0)), Vector((p1[0], p1[1], 0))
    n = Vector((normal[0], normal[1], 0))
    if (b - a).normalized().cross(UP).dot(n) < 0:   # keep u running left to right seen from outside
        a, b = b, a
    return (a, (b - a).normalized(), n), (b - a).length


def bays(length, step):
    """Centres of evenly spaced bays along a wall."""
    k = max(1, int(length // step))
    pad = (length - k * step) / 2
    return [pad + step * (i + 0.5) for i in range(k)]


# ---------------------------------------------------------------- scene
for ob in list(bpy.data.objects):
    if ob.name.startswith('EM_'):
        bpy.data.objects.remove(ob, do_unlink=True)
for me in list(bpy.data.meshes):
    if me.users == 0:
        bpy.data.meshes.remove(me)

P = {k: Part('EM_' + k) for k in ['trim', 'roof', 'spire', 'window', 'void', 'iron', 'clock']}
pieces = []    # solid masses (centre-bottom, size); window pockets are cut into these
pockets = []   # (outline, frame, depth)


def mass(c, size):
    pieces.append((Vector(c), Vector(size)))


mass((0, HW - DEPTH / 2, 0), (2 * HL, DEPTH, HALL_H))
mass((0, -HW + DEPTH / 2, 0), (2 * HL, DEPTH, HALL_H))
mass((HL - DEPTH / 2, 0, 0), (DEPTH, 2 * HW - 2 * DEPTH + 0.02, HALL_H))
mass((-HL + DEPTH / 2, 0, 0), (DEPTH, 2 * HW - 2 * DEPTH + 0.02, HALL_H))
PX, PY = HL - PAV / 2 + 0.4, HW - PAV / 2 + 0.4
for sx in (-1, 1):
    for sy in (-1, 1):
        mass((sx * PX, sy * PY, 0), (PAV, PAV, PAV_H))
TY = HW + TOWER_OUT - TW / 2
mass((0, TY, 0), (TW, TW, TOP))

# ---------------------------------------------------------------- hall facades
HALL_WIN = dict(w=1.25, spring=4.1, rise=0.95)
SILL = 1.15
GABLES = [((0, -HW), (0, -1)), ((HL, 0), (1, 0)), ((-HL, 0), (-1, 0))]   # gabled entrances: centre, outward normal
GABLE_W = 9.0


def behind_gable(p, n):
    """True where a point on an outer wall is covered by a gabled entrance."""
    for c, gn in GABLES:
        c, gn = Vector((c[0], c[1], 0)), Vector((gn[0], gn[1], 0))
        if gn.dot(n) > 0.99 and abs((p - c).dot(gn)) < 0.5 and abs((p - c).cross(gn).z) < GABLE_W / 2 + 0.5:
            return True
    return False


def hall_facade(p0, p1, normal, step, outer=True):
    fr, L = wall(p0, p1, normal)
    o, u, n = fr
    for t in bays(L, step):
        if behind_gable(o + u * t, n):
            continue
        f = (o + u * t + UP * SILL, u, n)
        pockets.append((arch(**HALL_WIN), f, 0.42))
        # arch moulding and sill
        P['trim'].ring(arch_chain(**HALL_WIN, grow=0.0), arch_chain(**HALL_WIN, grow=0.16), f, 0, 0.09)
        P['trim'].wbox(f, -0.82, 0.82, -0.16, 0.0, 0, 0.14)
        # iron bars in the opening
        for k in range(5):
            x = -0.5 + k * 0.25
            P['iron'].wbox(f, x - 0.018, x + 0.018, 0.0, 4.6 if abs(x) < 0.3 else 4.35, -0.2, -0.16)
        if outer:  # pilasters between the windows, with bases and capitals
            for side in (-1, 1):
                pu = t + side * step / 2
                if 0.3 < pu < L - 0.3 and not behind_gable(o + u * pu, n):
                    pf = (o, u, n)
                    P['trim'].wbox(pf, pu - 0.26, pu + 0.26, 0.0, 6.0, 0, 0.16)
                    P['trim'].wbox(pf, pu - 0.36, pu + 0.36, 0.0, 0.7, 0, 0.24)
                    P['trim'].wbox(pf, pu - 0.36, pu + 0.36, 5.75, 6.15, 0, 0.26)
    # plinth, string course, cornice with dentils
    P['trim'].wbox(fr, 0, L, 0.0, 0.55, 0, 0.12)
    P['trim'].wbox(fr, 0, L, 6.15, 6.45, 0, 0.3)
    P['trim'].wbox(fr, 0, L, 6.85, HALL_H, 0, 0.42)
    if outer:
        x = 0.15
        while x < L - 0.15:
            P['trim'].wbox(fr, x, x + 0.14, 6.55, 6.85, 0, 0.22)
            x += 0.32


IX, IY = HL - PAV + 0.4, HW - PAV + 0.4          # where the halls meet the pavilions
hall_facade((-IX, HW), (-TW / 2, HW), (0, 1), 3.4)
hall_facade((TW / 2, HW), (IX, HW), (0, 1), 3.4)
hall_facade((IX, -HW), (-IX, -HW), (0, -1), 3.4)
hall_facade((HL, -IY), (HL, IY), (1, 0), 3.4)
hall_facade((-HL, IY), (-HL, -IY), (-1, 0), 3.4)
CX, CY = HL - DEPTH, HW - DEPTH
hall_facade((CX, CY), (-CX, CY), (0, -1), 4.0, outer=False)
hall_facade((-CX, -CY), (CX, -CY), (0, 1), 4.0, outer=False)
hall_facade((CX, -CY), (CX, CY), (-1, 0), 4.0, outer=False)
hall_facade((-CX, CY), (-CX, -CY), (1, 0), 4.0, outer=False)


# ---------------------------------------------------------------- shared details
def corbel_frieze(fr, u0, u1, v, out=0.26, step=0.72):
    """A row of small round arches on corbels under a band (the 'corbel table' on the pavilions and tower)."""
    P['trim'].wbox(fr, u0, u1, v, v + 0.32, 0, out + 0.04)
    k = max(1, int((u1 - u0) // step))
    s = (u1 - u0) / k
    for i in range(k + 1):
        x = u0 + i * s
        P['trim'].wbox(fr, x - 0.09, x + 0.09, v - 0.55, v, 0, out)
        P['trim'].wbox(fr, x - 0.07, x + 0.07, v - 0.7, v - 0.55, 0, out * 0.6)
    for i in range(k):
        x = u0 + (i + 0.5) * s
        w = s - 0.18
        f = (fr[0] + fr[1] * x, fr[1], fr[2])
        P['trim'].ring(arch_chain(w, v - 0.36 - w / 2 + 0.06, w / 2, bottom=v - 0.36 - w / 2 + 0.06, seg=4),
                       arch_chain(w, v - 0.36 - w / 2 + 0.06, w / 2, bottom=v - 0.36 - w / 2 + 0.06, grow=0.07, seg=4),
                       f, 0, out * 0.8)


def lancets(fr, uc, sill, specs, depth=0.55, gap=0.32, bars=True):
    """A group of pointed windows side by side, centred at uc. specs: list of (w, spring, rise)."""
    total = sum(s[0] for s in specs) + gap * (len(specs) - 1)
    x = uc - total / 2
    for w, spring, rise in specs:
        f = (fr[0] + fr[1] * (x + w / 2) + UP * sill, fr[1], fr[2])
        pockets.append((arch(w, spring, rise), f, depth))
        P['trim'].ring(arch_chain(w, spring, rise), arch_chain(w, spring, rise, grow=0.14), f, 0, 0.1)
        P['trim'].wbox(f, -w / 2 - 0.14, w / 2 + 0.14, -0.14, 0, 0, 0.16)
        if bars:
            P['iron'].wbox(f, -0.025, 0.025, 0, spring + rise, -depth + 0.06, -depth + 0.1)
            for h in (spring * 0.33, spring * 0.66, spring):
                P['iron'].wbox(f, -w / 2, w / 2, h - 0.025, h + 0.025, -depth + 0.06, -depth + 0.1)
        x += w + gap
    # hood mould over the group
    P['trim'].wbox(fr, uc - total / 2 - 0.3, uc + total / 2 + 0.3, sill - 0.32, sill - 0.14, 0, 0.2)


def hip_roof(cx, cy, sx, sy, z, rise, part, ridge_along='x', overhang=0.5):
    """A hipped roof: the ridge runs along the longer side."""
    hx, hy = sx / 2 + overhang, sy / 2 + overhang
    if ridge_along == 'x':
        r = max(0.0, hx - hy)
        a, b = Vector((cx - r, cy, z + rise)), Vector((cx + r, cy, z + rise))
    else:
        r = max(0.0, hy - hx)
        a, b = Vector((cx, cy - r, z + rise)), Vector((cx, cy + r, z + rise))
    c = [Vector((cx - hx, cy - hy, z)), Vector((cx + hx, cy - hy, z)), Vector((cx + hx, cy + hy, z)), Vector((cx - hx, cy + hy, z))]
    pr = P[part]
    if ridge_along == 'x':
        pr.poly([c[0], c[1], b, a]); pr.poly([c[2], c[3], a, b]); pr.poly([c[1], c[2], b]); pr.poly([c[3], c[0], a])
    else:
        pr.poly([c[1], c[2], b, a]); pr.poly([c[3], c[0], a, b]); pr.poly([c[2], c[3], b]); pr.poly([c[0], c[1], a])
    pr.poly(list(reversed(c)))  # soffit
    return a, b


def cresting(a, b, h=0.7):
    """Iron cresting along a roof ridge."""
    d = b - a
    L = d.length
    n = max(2, int(L / 0.25))
    for i in range(n + 1):
        p = a + d * (i / n)
        P['iron'].box((p.x, p.y, p.z), (0.04, 0.04, h * (1.0 if i % 4 == 0 else 0.6)))
    if L > 0.01:
        m = (a + b) / 2
        P['iron'].box((m.x, m.y, m.z + h * 0.55), (L if abs(d.x) > abs(d.y) else 0.05, L if abs(d.y) > abs(d.x) else 0.05, 0.05))


def dormer(base, facing, w=1.4, h=1.2):
    """A small gabled dormer with a louvred front, standing on a roof slope at base, facing a 2D direction."""
    n = Vector((facing[0], facing[1], 0)).normalized()
    u = Vector((-n.y, n.x, 0))
    fr = (Vector(base) - u * (w / 2), u, n)
    P['trim'].wbox(fr, 0, w, 0, h, -1.6, 0)
    gable = [(0, h), (w, h), (w / 2, h + w * 0.55)]
    P['trim'].prism(gable, fr, -1.6, 0.02)
    P['window'].wbox(fr, 0.2, w - 0.2, 0.15, h - 0.05, 0, 0.03)
    for k in range(5):
        y = 0.25 + k * (h - 0.35) / 5
        P['trim'].wbox(fr, 0.2, w - 0.2, y, y + 0.05, 0.03, 0.09)
    # little roof over the gable
    o = fr[0]
    for s in (0, 1):
        x0 = 0 if s == 0 else w
        p = [o + u * x0 + UP * h + n * 0.15, o + u * (w / 2) + UP * (h + w * 0.55 + 0.08) + n * 0.15,
             o + u * (w / 2) + UP * (h + w * 0.55 + 0.08) - n * 1.7, o + u * x0 + UP * h - n * 1.7]
        P['spire'].poly(p if s == 0 else list(reversed(p)))
    tip = o + u * (w / 2) + UP * (h + w * 0.55 + 0.08) + n * 0.1
    P['iron'].box((tip.x, tip.y, tip.z), (0.05, 0.05, 0.6))


# ---------------------------------------------------------------- corner pavilions
for sx in (-1, 1):
    for sy in (-1, 1):
        cx, cy = sx * PX, sy * PY
        h = PAV / 2
        # the two outward faces
        for nx, ny in ((sx, 0), (0, sy)):
            # frame from left to right as seen from outside
            n = Vector((nx, ny, 0))
            u = Vector((-ny, nx, 0))
            o = Vector((cx, cy, 0)) + n * h - u * h
            fr = (o, u, n)
            lancets(fr, h, 3.6, [(1.25, 5.4, 1.2), (1.45, 6.0, 1.35), (1.25, 5.4, 1.2)], depth=0.6, gap=0.5)
            P['trim'].wbox(fr, 0, PAV, 0, 0.6, 0, 0.14)
            P['trim'].wbox(fr, 0, PAV, 2.9, 3.15, 0, 0.18)
            corbel_frieze(fr, 0.4, PAV - 0.4, PAV_H - 1.1)
            P['trim'].wbox(fr, -0.1, PAV + 0.1, PAV_H - 0.45, PAV_H, 0, 0.5)
            # corner quoins: slightly proud strips up the corners
            for e in (0.0, PAV - 0.7):
                P['trim'].wbox(fr, e, e + 0.7, 0.6, PAV_H - 1.8, 0, 0.08)
        a, b = hip_roof(cx, cy, PAV, PAV, PAV_H, 3.4, 'roof')
        cresting(a, b)
        for nx, ny in ((sx, 0), (0, sy)):
            n = Vector((nx, ny, 0))
            base = Vector((cx, cy, 0)) + n * (h - 1.6) + Vector((0, 0, PAV_H + 0.85))
            dormer(base, (nx, ny))


# ---------------------------------------------------------------- hall roofs (corrugated, with a raised clerestory)
def range_roof(x0, x1, y0, y1):
    along = 'x' if (x1 - x0) > (y1 - y0) else 'y'
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    a, b = hip_roof(cx, cy, x1 - x0, y1 - y0, HALL_H, 2.3, 'roof', along, overhang=0.6)
    # clerestory: a low louvred box along the ridge with its own roof
    L = (b - a).length
    if L > 2:
        if along == 'x':
            lo, hi = Vector((a.x, cy - 1.3, HALL_H + 1.6)), Vector((b.x, cy + 1.3, HALL_H + 2.6))
        else:
            lo, hi = Vector((cx - 1.3, a.y, HALL_H + 1.6)), Vector((cx + 1.3, b.y, HALL_H + 2.6))
        c = (lo + hi) / 2
        P['window'].box((c.x, c.y, lo.z), (hi.x - lo.x, hi.y - lo.y, hi.z - lo.z))
        hip_roof(c.x, c.y, hi.x - lo.x, hi.y - lo.y, hi.z, 0.8, 'roof', along, overhang=0.35)


range_roof(-IX, IX, HW - DEPTH, HW)
range_roof(-IX, IX, -HW, -HW + DEPTH)
range_roof(HL - DEPTH, HL, -IY, IY)
range_roof(-HL, -HL + DEPTH, -IY, IY)


# ---------------------------------------------------------------- gabled entrances in the middle of the other three sides
def gable_entrance(c, n):
    c, n = Vector((c[0], c[1], 0)), Vector((n[0], n[1], 0))
    u = Vector((-n.y, n.x, 0))
    W, H, OUT = GABLE_W, 9.4, 1.3
    mass(c + n * (OUT / 2 - 1.0), (W if abs(n.y) > 0 else 2.0 + OUT, W if abs(n.x) > 0 else 2.0 + OUT, H))
    o = c + n * OUT - u * (W / 2)
    fr = (o, u, n)
    door = dict(w=2.8, spring=3.4, rise=1.8)
    f = (o + u * (W / 2), u, n)
    pockets.append((arch(**door), f, 1.6))
    P['trim'].ring(arch_chain(**door), arch_chain(**door, grow=0.3), f, 0, 0.18)
    P['trim'].ring(arch_chain(**door, grow=0.3), arch_chain(**door, grow=0.55), f, 0, 0.1)
    lancets(fr, W / 2, 6.0, [(0.9, 1.6, 0.8), (0.9, 1.6, 0.8)], depth=0.4, gap=0.3)
    P['trim'].wbox(fr, 0, W, 0, 0.6, 0, 0.14)
    P['trim'].wbox(fr, -0.1, W + 0.1, H - 0.4, H, 0, 0.4)
    gable = [(-0.3, H), (W + 0.3, H), (W / 2, H + 3.6)]
    P['trim'].prism(gable, fr, -2.4, 0.05)
    coping_l = [(-0.4, H - 0.1), (-0.1, H - 0.1), (W / 2, H + 3.4), (W / 2, H + 3.85)]
    P['trim'].prism(coping_l, fr, -2.4, 0.2)
    coping_r = [(W + 0.1, H - 0.1), (W + 0.4, H - 0.1), (W / 2, H + 3.85), (W / 2, H + 3.4)]
    P['trim'].prism(coping_r, fr, -2.4, 0.2)
    tip = o + u * (W / 2) + UP * (H + 3.85) + n * 0.1
    P['trim'].box((tip.x, tip.y, tip.z), (0.4, 0.4, 0.9))


for c, n in GABLES:
    gable_entrance(c, n)


# ---------------------------------------------------------------- clock tower
TCX, TCY = 0.0, TY
CLOCK_Z = 25.6
for k in range(4):
    a = k * math.pi / 2
    n = Vector((math.sin(a), math.cos(a), 0))    # k=0 faces +Y, the front
    u = Vector((-n.y, n.x, 0))                   # left to right seen from outside
    o = Vector((TCX, TCY, 0)) + n * (TW / 2) - u * (TW / 2)
    fr = (o, u, n)
    m = TW / 2
    P['trim'].wbox(fr, 0, TW, 0, 0.8, 0, 0.18)
    if k == 0:
        gate = dict(w=3.4, spring=4.4, rise=2.2)
        f = (o + u * m, u, n)
        pockets.append((arch(**gate), f, 2.4))
        for g0, g1, d in ((0.0, 0.3, 0.22), (0.3, 0.6, 0.14), (0.6, 0.85, 0.08)):
            P['trim'].ring(arch_chain(**gate, grow=g0), arch_chain(**gate, grow=g1), f, 0, d)
        for bx in range(9):  # iron gate
            x = -1.5 + bx * 0.375
            P['iron'].wbox(f, x - 0.03, x + 0.03, 0, 6.0, -1.5, -1.45)
    elif k != 2:
        lancets(fr, m, 6.0, [(0.8, 2.0, 0.7)], depth=0.4)
    # balcony on corbels with an iron railing
    for i in range(7):
        x = 1.6 + i * (TW - 3.2) / 6
        P['trim'].wbox(fr, x - 0.2, x + 0.2, 11.0, 12.0, 0, 0.95)
        P['trim'].wbox(fr, x - 0.16, x + 0.16, 10.6, 11.0, 0, 0.45)
    P['trim'].wbox(fr, 1.2, TW - 1.2, 12.0, 12.35, 0, 1.15)
    P['iron'].wbox(fr, 1.25, TW - 1.25, 13.3, 13.36, 1.04, 1.1)
    x = 1.3
    while x < TW - 1.25:
        P['iron'].wbox(fr, x, x + 0.03, 12.35, 13.3, 1.05, 1.08)
        x += 0.14
    for ux in (1.25, TW - 1.31):   # the railing's two short sides, back to the wall
        P['iron'].wbox(fr, ux, ux + 0.06, 13.3, 13.36, 0.1, 1.1)
        d = 0.2
        while d < 1.05:
            P['iron'].wbox(fr, ux + 0.015, ux + 0.045, 12.35, 13.3, d, d + 0.03)
            d += 0.14
    lancets(fr, m, 12.5, [(0.95, 3.6, 0.85), (1.05, 4.0, 0.95), (0.95, 3.6, 0.85)], depth=0.5, gap=0.38)
    P['trim'].wbox(fr, 0, TW, 18.2, 18.45, 0, 0.2)
    corbel_frieze(fr, 0.2, TW - 0.2, 19.6, out=0.32)
    P['trim'].wbox(fr, -0.05, TW + 0.05, 19.9, 20.3, 0, 0.42)
    # clock stage: stepped corner buttresses, the clock with small windows beside it
    for e, s in ((0.0, 1), (TW, -1)):
        for j, (zz, ww, dd) in enumerate(((20.3, 1.3, 0.55), (21.8, 1.0, 0.45), (23.0, 0.75, 0.35), (24.0, 0.5, 0.25))):
            u0, u1 = (e, e + ww) if s > 0 else (e - ww, e)
            P['trim'].wbox(fr, u0, u1, zz, zz + 1.5, 0, dd)
    f = (o + u * m + UP * CLOCK_Z, u, n)
    ring_out = [(math.cos(t) * 1.25, math.sin(t) * 1.25) for t in [i * math.pi * 2 / 24 for i in range(25)]]
    ring_in = [(math.cos(t) * 1.02, math.sin(t) * 1.02) for t in [i * math.pi * 2 / 24 for i in range(25)]]
    P['trim'].ring(ring_in, ring_out, f, 0, 0.22)
    face = [(math.cos(t) * 1.04, math.sin(t) * 1.04) for t in [i * math.pi * 2 / 24 for i in range(24)]]
    P['clock'].prism(face, f, 0.0, 0.14)
    for side in (-1, 1):
        g = (o + u * (m + side * 2.4) + UP * 24.2, u, n)
        pockets.append((arch(0.5, 1.3, 0.4), g, 0.35))
        P['trim'].ring(arch_chain(0.5, 1.3, 0.4), arch_chain(0.5, 1.3, 0.4, grow=0.1), g, 0, 0.08)
    P['trim'].wbox(fr, 0, TW, 27.6, 27.9, 0, 0.25)
    # top stage: a blind arcade under the cornice
    for i in range(7):
        x = 0.9 + i * (TW - 1.8) / 6
        g = (o + u * x + UP * 28.3, u, n)
        pockets.append((arch(0.5, 1.2, 0.4), g, 0.18))
    corbel_frieze(fr, 0.2, TW - 0.2, 31.2, out=0.36)
    P['trim'].wbox(fr, -0.25, TW + 0.25, 31.6, TOP, 0, 0.6)

# spire: a steep pyramid with a slight bell cast, lucarnes, finial
S0, S1 = TW / 2 + 0.6, TW / 2 - 0.55
apex = Vector((TCX, TCY, 47.5))
c0 = [Vector((TCX + x * S0, TCY + y * S0, TOP)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
c1 = [Vector((TCX + x * S1, TCY + y * S1, TOP + 1.6)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
for i in range(4):
    j = (i + 1) % 4
    P['spire'].poly([c0[i], c0[j], c1[j], c1[i]])
    P['spire'].poly([c1[i], c1[j], apex])
P['spire'].poly(list(reversed(c0)))
for k in range(4):
    a = k * math.pi / 2
    n = Vector((math.sin(a), math.cos(a), 0))
    zb = TOP + 3.0
    half = S1 * (1 - (zb - TOP - 1.6) / (apex.z - TOP - 1.6))   # the spire face's distance from the centre there
    dormer(Vector((TCX, TCY, zb)) + n * (half + 0.05), (n.x, n.y), w=1.6, h=2.2)
P['iron'].box((apex.x, apex.y, apex.z - 0.3), (0.12, 0.12, 4.2))
P['iron'].box((apex.x, apex.y, apex.z + 2.6), (1.4, 0.05, 0.05))
P['iron'].box((apex.x, apex.y, apex.z + 2.6), (0.05, 1.4, 0.05))
for z in (apex.z + 0.4, apex.z + 0.9):
    P['iron'].box((apex.x, apex.y, z), (0.5, 0.5, 0.06))


# ---------------------------------------------------------------- body: masses with pockets cut in
def build_body():
    objs = []
    for idx, (c, s) in enumerate(pieces):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((c.x + v.co.x * s.x, c.y + v.co.y * s.y, c.z + (v.co.z + 0.5) * s.z))
        me = bpy.data.meshes.new(f'EM_piece{idx}')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(f'EM_piece{idx}', me)
        bpy.context.scene.collection.objects.link(ob)
        objs.append(ob)
    cut = Part('EM_cutter')
    for outline, fr, depth in pockets:
        cut.prism(outline, fr, -depth, 0.35)
    cob = cut.obj()
    for ob in objs:
        mod = ob.modifiers.new('pockets', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.use_self = True          # the cutter's prisms may overlap
        mod.object = cob
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cob, do_unlink=True)
    return objs


body = build_body()


def classify(objs):
    """The back of each window pocket becomes glass (or a dark void for doorways)."""
    hits, found = 0, set()
    for ob in objs:
        me = ob.data
        for f in me.polygons:
            c = ob.matrix_world @ f.center
            nn = f.normal
            for pi, (outline, (o, u, n), depth) in enumerate(pockets):
                if nn.dot(n) < 0.99 or abs((c - o).dot(n) + depth) > 0.02:
                    continue
                q = c - o
                x, y = q.dot(u), q.z
                if min(p[0] for p in outline) - 0.01 <= x <= max(p[0] for p in outline) + 0.01 and \
                   min(p[1] for p in outline) - 0.01 <= y <= max(p[1] for p in outline) + 0.01:
                    f.material_index = 2 if depth > 1.2 else 1
                    hits += 1
                    found.add(pi)
                    break
    print('pocket back faces', hits, 'pockets without a back', len(pockets) - len(found))


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = objs[0].data.name = name
    return objs[0]


ROOT = r'C:/agy/Banao/jhapta'
TEX = ROOT + '/assets-raw/polyhaven/'
BUILD = ROOT + '/assets-raw/build/'


def tinted(src, name, tint, gamma=1.0):
    """A copy of a texture multiplied by a colour (saved, so the glTF export embeds it)."""
    import numpy as np, os
    os.makedirs(BUILD, exist_ok=True)
    img = bpy.data.images.load(TEX + src, check_existing=True)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    px[:, :3] = np.clip((px[:, :3] ** gamma) * np.array(tint, dtype=np.float32), 0, 1)
    out = bpy.data.images.get(name) or bpy.data.images.new(name, img.size[0], img.size[1])
    out.scale(img.size[0], img.size[1])
    out.pixels = px.ravel().tolist()
    out.filepath_raw = BUILD + name + '.jpg'
    out.file_format = 'JPEG'
    out.save()
    return out


def material(name, color=(1, 1, 1), rough=0.8, metal=0.0, tex=None, normal=None, rough_tex=None, nstrength=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'):
            nt.nodes.remove(n)
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = tex
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(TEX + normal, check_existing=True)
        t.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nstrength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if rough_tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(TEX + rough_tex, check_existing=True)
        t.image.colorspace_settings.name = 'Non-Color'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs[1], bsdf.inputs['Roughness'])
    return m


def project_uv(ob, size, roof=False):
    """World-scale texture coordinates: walls get (along, up), flat parts (x, y); roofs run down the slope."""
    me = ob.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for f in me.polygons:
        n = f.normal
        for li in f.loop_indices:
            p = ob.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            if roof and abs(n.z) < 0.999:
                down = Vector((n.x, n.y, 0)).normalized()
                side = Vector((-down.y, down.x, 0))
                uv.data[li].uv = (p.dot(side) / size, (p.dot(down) - p.z * 0.0) / size)
            elif abs(n.z) > max(abs(n.x), abs(n.y)):
                uv.data[li].uv = (p.x / size, p.y / size)
            elif abs(n.x) > abs(n.y):
                uv.data[li].uv = ((p.y if n.x > 0 else -p.y) / size, p.z / size)
            else:
                uv.data[li].uv = ((-p.x if n.y > 0 else p.x) / size, p.z / size)


stone = join(body, 'EM_stone')
objs = {'stone': stone}
for k, part in P.items():
    objs[k] = part.obj()

SAND = (1.2, 1.15, 0.92)            # warm the grey-brown blocks to Empress Market's buff sandstone
stone_tex = tinted('sandstone_blocks_08_diff_2k.jpg', 'em_sandstone', SAND)
mats = {
    'stone': material('EM_Stone', tex=stone_tex, normal='sandstone_blocks_08_nor_gl_2k.jpg'),
    'trim': material('EM_Trim', color=(1.0, 1.0, 1.0), tex=stone_tex, normal='sandstone_blocks_08_nor_gl_2k.jpg', nstrength=0.5),  # the game lightens it a touch
    'glass': material('EM_Glass', color=(0.03, 0.07, 0.06), rough=0.25),
    'void': material('EM_Void', color=(0.015, 0.013, 0.012), rough=1.0),
    'roof': material('EM_Roof', tex=tinted('worn_corrugated_iron_diff_1k.jpg', 'em_roof', (1.3, 1.2, 1.05)), normal='worn_corrugated_iron_nor_gl_1k.jpg', rough=0.7),
    'spire': material('EM_Spire', tex=tinted('rusty_metal_sheet_diff_1k.jpg', 'em_spire', (1.05, 0.72, 0.62)), normal='rusty_metal_sheet_nor_gl_1k.jpg', rough=0.65, metal=0.3),
    'iron': material('EM_Iron', color=(0.035, 0.035, 0.035), rough=0.5, metal=0.7),
    'clock': material('EM_Clock', color=(0.92, 0.9, 0.84), rough=0.5),
}
stone.data.materials.clear()
for m in (mats['stone'], mats['glass'], mats['void']):
    stone.data.materials.append(m)
classify([stone])
for k, m in (('trim', 'trim'), ('roof', 'roof'), ('spire', 'spire'), ('window', 'glass'), ('void', 'void'), ('iron', 'iron'), ('clock', 'clock')):
    objs[k].data.materials.clear()
    objs[k].data.materials.append(mats[m])
project_uv(stone, 3.0)
project_uv(objs['trim'], 1.5)
project_uv(objs['roof'], 1.8, roof=True)
project_uv(objs['spire'], 2.0, roof=True)
# the clock face: 0..1 across the disc, for the dial texture the game draws
for ob in (objs['clock'],):
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    for f in me.polygons:
        n = f.normal
        u = Vector((-n.y, n.x, 0)).normalized() if abs(n.z) < 0.9 else Vector((1, 0, 0))
        cen = ob.matrix_world @ f.center
        for li in f.loop_indices:
            p = ob.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (0.5 + (p - cen).dot(u) / 2.1, 0.5 + (p.z - cen.z) / 2.1)
for ob in objs.values():
    for poly in ob.data.polygons:
        poly.use_smooth = False
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs.values())
print('pockets', len(pockets), 'triangles', tris)


# ---------------------------------------------------------------- one mesh, light map, export
# The game's sun (src/world/atmosphere.ts sunDir) in this model's frame: the model stands on its lot turned
# -2.672 rad about the vertical (src/world/empress.ts), and three.js (x, y, z) is Blender (x, -z, y).
SUN = Vector((0.8466, 0.0177, 0.5321)).normalized()
OUT = ROOT + '/app/public/models/'


def bake_and_export(size=2048):
    import numpy as np, os
    market = join([o for o in bpy.data.objects if o.name.startswith('EM_') and o.type == 'MESH'], 'EM_market')
    me = market.data
    light_uv = me.uv_layers.new(name='Light')          # second UV set: TEXCOORD_1, uv1 in three.js
    me.uv_layers.active = light_uv
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.world.light_settings.distance = 5.0
    for ob in sc.objects:
        if not ob.name.startswith('EM_'):
            ob.hide_render = True     # the default cube and lamp stay out of the bake
    sun = bpy.data.objects.new('EM_tmp_sun', bpy.data.lights.new('EM_tmp_sun', 'SUN'))
    sun.data.angle = math.radians(2.0)
    sun.rotation_euler = (-SUN).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
    gm = bpy.data.meshes.new('EM_tmp_ground')
    gm.from_pydata([(-300, -300, -0.01), (300, -300, -0.01), (300, 300, -0.01), (-300, 300, -0.01)], [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new('EM_tmp_ground', gm)
    sc.collection.objects.link(ground)

    def bake(kind, samples):
        sc.cycles.samples = samples
        img = bpy.data.images.new('em_bake_' + kind, size, size, alpha=False, float_buffer=False)
        img.colorspace_settings.name = 'Non-Color'
        nodes = []
        for m in me.materials:
            n = m.node_tree.nodes.new('ShaderNodeTexImage')
            n.image = img
            m.node_tree.nodes.active = n
            nodes.append((m, n))
        bpy.ops.object.select_all(action='DESELECT')
        market.select_set(True)
        bpy.context.view_layer.objects.active = market
        bpy.ops.object.bake(type=kind, margin=6, use_clear=True)
        for m, n in nodes:
            m.node_tree.nodes.remove(n)
        return np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)

    sh = bake('SHADOW', 8)
    ao = bake('AO', 32)
    k = ao[..., 0]                       # a light 3x3 blur takes the sampling noise out of the occlusion
    p = np.pad(k, 1, mode='edge')
    ao[..., 0] = sum(p[1 + dy:size + 1 + dy, 1 + dx:size + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9.0
    out = np.zeros((size, size, 4), dtype=np.float32)
    out[..., 0] = sh[..., 0]     # red: sunlight that reaches the surface
    out[..., 1] = ao[..., 0]     # green: sky light (ambient occlusion)
    out[..., 3] = 1.0
    img = bpy.data.images.new('empress_light', size, size, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels = out.ravel().tolist()
    os.makedirs(OUT, exist_ok=True)
    img.filepath_raw = OUT + 'empress_light.png'
    img.file_format = 'PNG'
    img.save()

    for ob in (sun, ground):
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    market.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + 'empress.glb', export_format='GLB', use_selection=True,
                              export_texcoords=True, export_normals=True, export_tangents=False,
                              export_materials='EXPORT', export_image_format='AUTO', export_yup=True,
                              export_apply=False, export_cameras=False, export_lights=False)
    print('exported', OUT + 'empress.glb', 'triangles', sum(len(p.vertices) - 2 for p in me.polygons))


if not globals().get('EM_NO_EXPORT'):
    bake_and_export()
