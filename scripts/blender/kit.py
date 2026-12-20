# Jhapta's building kit, built in Blender: pieces the city code places on buildings (src/world/kit.ts).
#   ac      a split air-conditioner's outdoor unit on two brackets: x along the wall, y up, z out of the wall,
#           the back on the wall at z 0, the bottom at y 0 (0.82 x 0.56 x 0.3 m)
#   tank    a ribbed plastic roof water tank with a screw lid: unit radius and height, centred (tinted in the game)
#   chhatri a domed stone pavilion on four columns for the roofs of the old stone buildings, base centred at 0
#   thela   a street vendor's wooden handcart: plank bed (top at y 0.86) with a low rim, a painted frame running
#           out into push handles (-x), two spoked wheels on an axle (x 0.2), legs at the front (+x); x along
# Vertex colours only (linear), no materials. Written in the game's axes (y up) and turned into Blender's here.
# Run: blender -b --factory-startup --python scripts/blender/kit.py   (writes public/models/kit.glb)
import bpy, bmesh, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'public', 'models', 'kit.glb'))


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


WHITE, CASE, GRILLE, FAN, STEEL, PIPE, INSUL = lin(0xffffff), lin(0xe4e2dc), lin(0x2a2b2c), lin(0x141414), lin(0x7c7a74), lin(0xb07a4a), lin(0xd8d4c8)
LID = lin(0xcccccc)


class Acc:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def add(self, verts, faces, col):
        b = len(self.v)
        self.v += [(x, -z, y) for x, y, z in verts]  # game (x, y up, z) -> Blender (x, -z, y); the exporter turns it back
        for f in faces:
            self.f.append([b + i for i in f])
            self.c.append(col)


def box(acc, x, y, z, sx, sy, sz, col, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES')
    bmesh.ops.translate(bm, vec=(x, y, z), verts=bm.verts)
    bm.verts.index_update()
    acc.add([tuple(v.co) for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], col)
    bm.free()


def lathe(acc, prof, seg, cols, x=0.0, y=0.0, z=0.0, axis='y'):
    """Turn a profile [(r, h), ...] round the y axis (or z, facing out of the wall); cols per profile span."""
    rings = []
    for r, h in prof:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            c, s = math.cos(a) * r, math.sin(a) * r
            ring.append((x + c, y + h, z + s) if axis == 'y' else (x + c, y + s, z + h))
        rings.append(ring)
    for j in range(len(prof) - 1):
        verts = rings[j] + rings[j + 1]
        faces = [(i, seg + i, seg + (i + 1) % seg, (i + 1) % seg) if axis == 'y' else (i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]  # facing out
        acc.add(verts, faces, cols[j] if isinstance(cols, list) else cols)


def beam(acc, p, q, w, col):
    """A square bar of half-width w from p to q (game axes)."""
    d = (Vector(q) - Vector(p)).normalized()
    u = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized() * w
    v = d.cross(u).normalized() * w
    P, Q = Vector(p), Vector(q)
    vs = [tuple(c + a + b) for c in (P, Q) for a, b in ((-u, -v), (u, -v), (u, v), (-u, v))]
    acc.add(vs, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0), (4, 5, 6, 7)], col)


# --- the AC unit: casing, a round fan grille, fins, a pipe, two brackets (kept light: there are many) ---
ac = Acc()
box(ac, 0, 0.28, 0.15, 0.82, 0.56, 0.3, CASE)
lathe(ac, [(0.2, 0.301), (0.15, 0.297), (0.09, 0.301), (0.0, 0.297)], 8, [GRILLE, GRILLE, FAN], -0.12, 0.28, 0, axis='z')
for k in range(4):  # fins on the right of the front
    x = 0.2 + k * 0.05
    ac.add([(x - 0.008, 0.07, 0.302), (x + 0.008, 0.07, 0.302), (x + 0.008, 0.49, 0.302), (x - 0.008, 0.49, 0.302)], [(0, 1, 2, 3)], GRILLE)
for s in (-1, 1):  # brackets under it
    box(ac, s * 0.3, -0.015, 0.17, 0.03, 0.03, 0.34, STEEL)
box(ac, 0.43, 0.2, 0.03, 0.03, 0.3, 0.03, INSUL)  # the pipe into the wall, wrapped

# --- the water tank: a rib round the body, a domed top and a screw lid (ribs darker, so they read far off) ---
tank = Acc()
prof = [(0.0, -0.5), (0.93, -0.5), (0.97, -0.38), (0.97, -0.03), (1.0, 0.02), (0.97, 0.07), (0.97, 0.32), (0.86, 0.45), (0.38, 0.52), (0.38, 0.58), (0.0, 0.6)]
RIB = tuple(c * 0.75 for c in WHITE)
cols = [WHITE, WHITE, WHITE, RIB, RIB, WHITE, WHITE, WHITE, LID, LID]
lathe(tank, prof, 8, cols)

# --- the chhatri: plinth, four columns with bases and capitals, an entablature, a drum, a dome and a finial ---
ch = Acc()
STONE, SHADE = lin(0xffffff), lin(0xd8d2c6)
box(ch, 0, 0.15, 0, 2.4, 0.3, 2.4, STONE, 0.03)
box(ch, 0, 0.36, 0, 2.2, 0.12, 2.2, SHADE, 0.02)
for sx in (-0.85, 0.85):
    for sz in (-0.85, 0.85):
        box(ch, sx, 0.5, sz, 0.32, 0.16, 0.32, STONE, 0.02)
        lathe(ch, [(0.12, 0.58), (0.11, 1.9), (0.14, 2.0)], 8, STONE, sx, 0, sz)
        box(ch, sx, 2.06, sz, 0.34, 0.12, 0.34, STONE, 0.02)
box(ch, 0, 2.27, 0, 2.3, 0.3, 2.3, STONE, 0.03)
box(ch, 0, 2.46, 0, 2.5, 0.08, 2.5, SHADE, 0.02)
for k in range(4):  # a scalloped edge under the entablature on each side
    a = k * math.pi / 2
    for i in range(5):
        t = -0.68 + i * 0.34
        x, z = math.cos(a) * 1.16 - math.sin(a) * t, math.sin(a) * 1.16 + math.cos(a) * t
        box(ch, x, 2.06, z, 0.1 if k % 2 == 0 else 0.3, 0.16, 0.3 if k % 2 == 0 else 0.1, SHADE)
dome = [(0.95, 2.5), (0.95, 2.7), (0.9, 2.7)]
for i in range(1, 9):
    a = i * math.pi / 2 / 8
    dome.append((0.92 * math.cos(a) + 0.02, 2.7 + 0.95 * math.sin(a) ** 0.9))
dome += [(0.08, 3.7), (0.06, 3.9), (0.1, 3.95), (0.0, 4.1)]
lathe(ch, dome, 14, [SHADE, SHADE] + [STONE] * (len(dome) - 3))


def export(name, acc, fix=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(acc.v, [], acc.f)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    ci = bm.faces.layers.int.new('ci')
    for i, f in enumerate(bm.faces):
        f[ci] = i
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if fix:  # closed bars and rings built in any winding: face them all outwards
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(math.pi) < math.radians(40)
    cols = [acc.c[f[ci]] for f in bm.faces]
    bm.to_mesh(me)
    bm.free()
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for p, c in zip(me.polygons, cols):
        for li in p.loop_indices:
            col.data[li].color = (*c, 1.0)
    me.color_attributes.active_color = col
    old = bpy.data.objects.get(name)  # the game looks pieces up by their exact name
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    print(name, sum(len(p.vertices) - 2 for p in me.polygons), 'tris')
    return ob


# --- the handcart (thela): plank bed with a rim, a painted frame out into push handles, spoked wheels ---
WOOD, WOOD2, WOODD, FRAME, TYRE, RIM = lin(0x7a5a3a), lin(0x8d6a45), lin(0x4a3422), lin(0x2f6a52), lin(0x1b1b1b), lin(0x8a8a84)
th = Acc()
for i in range(6):  # planks, gaps between them, two tones
    box(th, 0, 0.84, -0.375 + i * 0.15, 1.8, 0.035, 0.14, WOOD if i % 2 else WOOD2)
for zz in (-0.45, 0.45):  # side boards and the frame rails, out into handles
    box(th, 0, 0.905, zz, 1.84, 0.1, 0.03, WOODD)
    beam(th, (0.95, 0.79, zz * 0.9), (-1.45, 0.8, zz * 0.9), 0.03, FRAME)
    beam(th, (0.85, 0.0, zz * 0.78), (0.85, 0.77, zz * 0.78), 0.025, FRAME)  # front legs
    beam(th, (0.85, 0.25, zz * 0.78), (0.2, 0.36, zz * 0.85), 0.015, FRAME)  # brace to the axle
for xx in (-0.92, 0.92):
    box(th, xx, 0.905, 0, 0.03, 0.1, 0.93, WOODD)
for xx in (-0.6, 0.0, 0.6):  # cross bearers under the planks
    beam(th, (xx, 0.79, -0.41), (xx, 0.79, 0.41), 0.025, FRAME)
beam(th, (0.85, 0.4, -0.35), (0.85, 0.4, 0.35), 0.015, FRAME)
lathe(th, [(0.022, -0.36), (0.022, 0.36)], 6, RIM, 0.2, 0.36, 0.0, axis='z')  # handle grip and axle
lathe(th, [(0.03, -0.42), (0.03, 0.42)], 6, TYRE, -1.42, 0.8, 0.0, axis='z')
for s in (-1, 1):  # wheels: tyre, steel rim, hub, spokes
    z0 = s * 0.52
    lathe(th, [(0.3, -0.028), (0.345, -0.032), (0.36, 0.0), (0.345, 0.032), (0.3, 0.028), (0.3, -0.028)], 16, [TYRE, TYRE, TYRE, TYRE, RIM], 0.2, 0.36, z0, axis='z')
    lathe(th, [(0.045, -0.04), (0.045, 0.04), (0.0, 0.04)], 8, RIM, 0.2, 0.36, z0, axis='z')
    for k in range(10):
        a = k * math.pi / 5
        beam(th, (0.2 + 0.04 * math.cos(a), 0.36 + 0.04 * math.sin(a), z0 - s * 0.03 * (k % 2)), (0.2 + 0.3 * math.cos(a), 0.36 + 0.3 * math.sin(a), z0), 0.005, RIM)

# --- the street light: a tapered steel pole on a plinth, a curved arm out over the road (+x) to a lamp housing,
# a crossarm with insulators for the power line, a junction box; pole at 0, 7.2 m to the arm ---
GALV, GALVD, CONC, INS, BOXC = lin(0x8c8f8a), lin(0x5d605c), lin(0xa49d90), lin(0xd9d4c4), lin(0x6f7d6a)
lp = Acc()
lathe(lp, [(0.2, 0.0), (0.2, 0.35), (0.16, 0.4), (0.0, 0.41)], 6, CONC)
lathe(lp, [(0.11, 0.4), (0.085, 3.5), (0.06, 7.25), (0.0, 7.3)], 8, [GALV, GALV, GALVD])
for i in range(6):  # the arm: rises out of the pole and curves level over the road
    t0, t1 = i / 6, (i + 1) / 6
    pt = lambda t: (1.75 * t, 6.7 + 0.9 * math.sin(t * math.pi / 2), 0.0)
    beam(lp, pt(t0), pt(t1), 0.028, GALV)
box(lp, 1.72, 7.53, 0, 0.5, 0.1, 0.22, GALVD)  # lamp housing (the glow is drawn by the game under it)
beam(lp, (0, 6.9, -0.65), (0, 6.9, 0.65), 0.035, GALVD)  # crossarm and insulators
for zz in (-0.55, 0.0, 0.55):
    lathe(lp, [(0.035, 6.93), (0.05, 6.98), (0.03, 7.02), (0.045, 7.06), (0.0, 7.1)], 6, INS, 0.0, 0.0, zz)
box(lp, -0.12, 1.5, 0, 0.12, 0.38, 0.2, BOXC)  # junction box

KIT = ('ac', 'tank', 'chhatri', 'thela', 'lamp')
for o in list(bpy.data.objects):  # only the kit's own pieces: this may run in someone's open Blender
    if o.name.split('.')[0] in KIT:
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in (export('ac', ac), export('tank', tank), export('chhatri', ch), export('thela', th, True), export('lamp', lp, True)):
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_materials='NONE',
                          export_vertex_color='ACTIVE', export_normals=True, export_texcoords=False, export_yup=True, export_apply=False)
print('exported', OUT, os.path.getsize(OUT) // 1024, 'KB')
