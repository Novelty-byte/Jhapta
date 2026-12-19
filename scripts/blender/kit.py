# Jhapta's building kit, built in Blender: pieces the city code places on buildings (src/world/kit.ts).
#   ac      a split air-conditioner's outdoor unit on two brackets: x along the wall, y up, z out of the wall,
#           the back on the wall at z 0, the bottom at y 0 (0.82 x 0.56 x 0.3 m)
#   tank    a ribbed plastic roof water tank with a screw lid: unit radius and height, centred (tinted in the game)
#   chhatri a domed stone pavilion on four columns for the roofs of the old stone buildings, base centred at 0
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


def export(name, acc):
    me = bpy.data.meshes.new(name)
    me.from_pydata(acc.v, [], acc.f)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    ci = bm.faces.layers.int.new('ci')
    for i, f in enumerate(bm.faces):
        f[ci] = i
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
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
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    print(name, sum(len(p.vertices) - 2 for p in me.polygons), 'tris')
    return ob


for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for o in (export('ac', ac), export('tank', tank), export('chhatri', ch)):
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_materials='NONE',
                          export_vertex_color='ACTIVE', export_normals=True, export_texcoords=False, export_yup=True, export_apply=False)
print('exported', OUT, os.path.getsize(OUT) // 1024, 'KB')
