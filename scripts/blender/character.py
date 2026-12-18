# Jhapta's people, built in Blender with MPFB (MakeHuman's extension): body, skin, eyes, hair and clothes
# from the MakeHuman system assets (CC0), the 52 ARKit face shape keys (faceunits01, CC0) for expressions,
# and the Quaternius animation clips (CC0) retargeted onto MPFB's game_engine skeleton.
#
# Needs: Blender 4.5 with the MPFB extension (extensions.blender.org, "MPFB"), and in MPFB's user data folder
# the asset packs makehuman_system_assets_cc0 and faceunits01 (static.makehumancommunity.org/assets/assetpacks.html),
# plus ../assets-raw/quaternius-men (see scripts/build-characters.mjs). Writes ../assets-raw/build/characters/<name>.glb;
# scripts/build-characters.mjs compresses it into public/characters/.
# Run: blender -b --factory-startup --python scripts/blender/character.py -- shani
import bpy, bmesh, os, sys, math
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.normpath(os.path.join(HERE, '..', '..'))
RAW = os.path.normpath(os.path.join(APP, '..', 'assets-raw'))
BUILD = os.path.join(RAW, 'build', 'characters')
QUATERNIUS = os.path.join(RAW, 'quaternius-men', 'Individual Characters', 'glTF', 'Casual_2.gltf')
CLIPS = ['Idle', 'Idle_Neutral', 'Walk', 'Run', 'Interact', 'Wave', 'Punch_Right', 'HitRecieve', 'Death', 'Roll']

# MakeHuman macros: age 0.5 is 25 years, 0.1875 is 11; race mixes the three MakeHuman base shapes.
CHARACTERS = {
    'shani': dict(  # 22, runs a phone repair stall in Saddar
        phenotype=dict(gender=1.0, age=0.44, muscle=0.55, weight=0.45, proportions=0.6, height=0.52, cupsize=0.5, firmness=0.5,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='young_caucasian_male.mhmat', skin_tint=(0.76, 0.64, 0.56),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow009.mhclo', eyelashes='eyelashes01.mhclo', hair='short04.mhclo', hair_tint=(0.45, 0.42, 0.4),
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['male_casualsuit03.mhclo', 'shoes02.mhclo'],
        skin_size=2048,
    ),
    'seth': dict(  # Seth Ghaffar, about 50: calm, polite, scary; runs the stolen-phone trade
        phenotype=dict(gender=1.0, age=0.78, muscle=0.38, weight=0.78, proportions=0.45, height=0.48, cupsize=0.5, firmness=0.5,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='middleage_caucasian_male.mhmat', skin_tint=(0.78, 0.66, 0.58),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow011.mhclo', eyelashes='eyelashes01.mhclo', hair='short02.mhclo', hair_recolor=(0.42, 0.41, 0.4),  # greying
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['male_elegantsuit01.mhclo', 'shoes01.mhclo'],
        skin_size=1024,
    ),
    'police': dict(  # a constable: khaki uniform (fictional, no real force's insignia)
        phenotype=dict(gender=1.0, age=0.55, muscle=0.62, weight=0.55, proportions=0.55, height=0.55, cupsize=0.5, firmness=0.5,
                       race=dict(caucasian=0.7, african=0.2, asian=0.10)),
        skin='young_caucasian_male2.mhmat', skin_tint=(0.74, 0.62, 0.54),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow002.mhclo', eyelashes='eyelashes01.mhclo', hair='short01.mhclo', hair_tint=(0.45, 0.42, 0.4),
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['male_casualsuit01.mhclo', 'shoes04.mhclo'],
        recolor={'male_casualsuit01': (0.62, 0.55, 0.38)},  # denim shirt and jeans to uniform khaki
        skin_size=1024,
    ),
    'abbu': dict(  # Shani's father, about 60, in a hospital bed (scene 1); a sheet hides his legs
        phenotype=dict(gender=1.0, age=0.8, muscle=0.3, weight=0.4, proportions=0.45, height=0.5, cupsize=0.5, firmness=0.5,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='old_caucasian_male.mhmat', skin_tint=(0.76, 0.64, 0.56),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow011.mhclo', eyelashes='eyelashes01.mhclo', hair='short02.mhclo', hair_recolor=(0.6, 0.59, 0.57),  # grey
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['male_casualsuit06.mhclo'],
        recolor={'male_casualsuit06': (0.6, 0.7, 0.72)},  # white T-shirt dyed hospital-gown blue-green
        skin_size=1024,
    ),
    'ammi': dict(  # Shani's mother, about 48: shalwar kameez and a dupatta (scenes 3 and 6)
        phenotype=dict(gender=0.0, age=0.72, muscle=0.35, weight=0.62, proportions=0.5, height=0.42, cupsize=0.55, firmness=0.45,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='middleage_caucasian_female.mhmat', skin_tint=(0.78, 0.65, 0.56),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow010.mhclo', eyelashes='eyelashes02.mhclo', hair='ponytail01.mhclo', hair_tint=(0.3, 0.28, 0.27),
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['female_casualsuit02.mhclo', 'shoes05.mhclo'],
        recolor={'female_casualsuit02': (0.42, 0.52, 0.48)}, kameez=(0.42, 0.52, 0.48), long=True, dupatta=(0.86, 0.8, 0.68),
        skin_size=1024,
    ),
    'rukhsana': dict(  # Inspector Rukhsana, about 35: a plain khaki uniform (fictional, no real force's insignia)
        phenotype=dict(gender=0.0, age=0.6, muscle=0.5, weight=0.48, proportions=0.6, height=0.56, cupsize=0.5, firmness=0.5,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='young_caucasian_female2.mhmat', skin_tint=(0.76, 0.63, 0.54),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow003.mhclo', eyelashes='eyelashes02.mhclo', hair='ponytail01.mhclo', hair_tint=(0.22, 0.2, 0.19),
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        clothes=['female_elegantsuit01.mhclo', 'shoes06.mhclo'],
        recolor={'female_elegantsuit01': (0.6, 0.54, 0.38)},
        skin_size=1024,
    ),
}

# Street people: one draw call each (low-poly eyes; no brows, lashes, teeth or face keys; every mesh decimated; all
# textures packed into one atlas). kameez: a long shirt to the knee (women: to mid-calf), skinned to the hips and
# thighs, over clothes dyed the same colour, so shirt and trousers read as shalwar kameez. dupatta: a scarf over
# both shoulders with its ends hanging down the front.
CROWD = {
    'crowd1': dict(phenotype=dict(gender=1.0, age=0.55, muscle=0.5, weight=0.5, proportions=0.5, height=0.5, cupsize=0.5, firmness=0.5,
                                  race=dict(caucasian=0.7, african=0.2, asian=0.1)),
                   skin='young_caucasian_male.mhmat', skin_tint=(0.72, 0.6, 0.52), hair='short02.mhclo', hair_tint=(0.35, 0.33, 0.32),
                   clothes=['male_casualsuit06.mhclo', 'shoes03.mhclo'], recolor={'male_casualsuit06': (0.9, 0.88, 0.82)}, kameez=(0.9, 0.88, 0.82)),
    'crowd2': dict(phenotype=dict(gender=1.0, age=0.75, muscle=0.4, weight=0.65, proportions=0.45, height=0.45, cupsize=0.5, firmness=0.5,
                                  race=dict(caucasian=0.7, african=0.2, asian=0.1)),
                   skin='middleage_caucasian_male.mhmat', skin_tint=(0.74, 0.62, 0.54), hair='short01.mhclo', hair_recolor=(0.36, 0.35, 0.34),
                   clothes=['male_casualsuit02.mhclo', 'shoes01.mhclo'], recolor={'male_casualsuit02': (0.62, 0.68, 0.72)}, kameez=(0.62, 0.68, 0.72)),
    'crowd3': dict(phenotype=dict(gender=1.0, age=0.42, muscle=0.55, weight=0.4, proportions=0.6, height=0.55, cupsize=0.5, firmness=0.5,
                                  race=dict(caucasian=0.65, african=0.25, asian=0.1)),
                   skin='young_caucasian_male2.mhmat', skin_tint=(0.7, 0.57, 0.48), hair='short03.mhclo', hair_tint=(0.3, 0.28, 0.27),
                   clothes=['male_casualsuit04.mhclo', 'shoes02.mhclo']),
    'crowd4': dict(phenotype=dict(gender=1.0, age=0.6, muscle=0.6, weight=0.55, proportions=0.5, height=0.5, cupsize=0.5, firmness=0.5,
                                  race=dict(caucasian=0.6, african=0.3, asian=0.1)),
                   skin='young_caucasian_male.mhmat', skin_tint=(0.66, 0.53, 0.44), hair='short04.mhclo', hair_tint=(0.32, 0.3, 0.29),
                   clothes=['male_casualsuit05.mhclo', 'shoes04.mhclo'], recolor={'male_casualsuit05': (0.52, 0.43, 0.33)}, kameez=(0.52, 0.43, 0.33)),
    'crowd5': dict(phenotype=dict(gender=0.0, age=0.5, muscle=0.45, weight=0.5, proportions=0.55, height=0.45, cupsize=0.5, firmness=0.5,
                                  race=dict(caucasian=0.7, african=0.2, asian=0.1)),
                   skin='young_caucasian_female.mhmat', skin_tint=(0.76, 0.63, 0.55), hair='braid01.mhclo', hair_tint=(0.3, 0.28, 0.27),
                   clothes=['female_casualsuit01.mhclo', 'shoes05.mhclo'], recolor={'female_casualsuit01': (0.66, 0.3, 0.38)}, kameez=(0.66, 0.3, 0.38),
                   long=True, dupatta=(0.88, 0.82, 0.66)),
    'jaggu': dict(phenotype=dict(gender=1.0, age=0.5, muscle=0.72, weight=0.5, proportions=0.55, height=0.56, cupsize=0.5, firmness=0.5,
                                 race=dict(caucasian=0.65, african=0.25, asian=0.1)),  # Seth's right hand: all in black
                  skin='young_caucasian_male2.mhmat', skin_tint=(0.68, 0.55, 0.46), hair='short03.mhclo', hair_tint=(0.2, 0.19, 0.18),
                  clothes=['male_casualsuit04.mhclo', 'shoes02.mhclo'], recolor={'male_casualsuit04': (0.13, 0.13, 0.14)}),
}
for spec in CROWD.values():
    spec.update(crowd=True, eyes='low-poly.mhclo', eye_texture='brown_eye.png', eyebrows='', eyelashes='', teeth='', tongue='', skin_size=512)
CHARACTERS.update(CROWD)

# Quaternius bone -> game_engine bone. Quaternius finger bone 1 is the palm; game_engine's finger 01 is the first joint.
MAP = {'Hips': 'pelvis', 'Abdomen': 'spine_01', 'Torso': 'spine_02', 'Chest': 'spine_03', 'Neck': 'neck_01', 'Head': 'head'}
for s, t in (('L', 'l'), ('R', 'r')):
    MAP.update({f'Shoulder.{s}': f'clavicle_{t}', f'UpperArm.{s}': f'upperarm_{t}', f'LowerArm.{s}': f'lowerarm_{t}', f'Wrist.{s}': f'hand_{t}',
                f'UpperLeg.{s}': f'thigh_{t}', f'LowerLeg.{s}': f'calf_{t}', f'Foot.{s}': f'foot_{t}',
                f'Thumb1.{s}': f'thumb_01_{t}', f'Thumb2.{s}': f'thumb_02_{t}', f'Thumb3.{s}': f'thumb_03_{t}'})
    for f, g in (('Index', 'index'), ('Middle', 'middle'), ('Ring', 'ring'), ('Pinky', 'pinky')):
        MAP.update({f'{f}2.{s}': f'{g}_01_{t}', f'{f}3.{s}': f'{g}_02_{t}', f'{f}4.{s}': f'{g}_03_{t}'})

# Bones that keep their own rest direction and only copy the motion: lining up rest poses matters for the limbs
# (T-pose source, A-pose target); for the trunk it would push MPFB's shoulders to the stylised source's.
KEEP_REST = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r'}

bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.exportservice import ExportService  # noqa: E402
from bl_ext.user_default.mpfb.services.faceservice import FaceService, ARKIT_FACEUNITS  # noqa: E402
from bl_ext.user_default.mpfb.services.assetservice import AssetService  # noqa: E402
from bl_ext.user_default.mpfb.services.objectservice import ObjectService  # noqa: E402


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)


def build_human(name, spec):
    info = HumanService._create_default_human_info_dict()
    info.update(name=name, phenotype=spec['phenotype'], rig='game_engine', proxy='',
                eyes=spec['eyes'], eyebrows=spec['eyebrows'], eyelashes=spec['eyelashes'], hair=spec['hair'],
                teeth=spec['teeth'], tongue=spec['tongue'], clothes=spec['clothes'],
                skin_mhmat=spec['skin'], skin_material_type='MAKESKIN', eyes_material_type='MAKESKIN')
    settings = HumanService.get_default_deserialization_settings()
    settings.update(subdiv_levels=0, load_clothes=True)
    return HumanService.deserialize_from_dict(info, settings)


def coords(key, n):
    a = np.empty(n * 3, dtype=np.float64)
    key.data.foreach_get('co', a)
    return a


def bake_body_shape(mesh_obj):
    """Fold the body-shape shape keys into the basis; keep only the face keys (moved along with the basis)."""
    keys = mesh_obj.data.shape_keys
    if not keys:
        return
    n = len(mesh_obj.data.vertices)
    kb = keys.key_blocks
    basis = kb[0]
    old = coords(basis, n)
    new = old.copy()
    for k in kb[1:]:
        if k.name not in ARKIT_FACEUNITS and k.value != 0.0:
            new += k.value * (coords(k, n) - coords(k.relative_key, n))
    shift = new - old
    for k in kb[1:]:
        if k.name in ARKIT_FACEUNITS:
            k.data.foreach_set('co', coords(k, n) + shift)
    basis.data.foreach_set('co', new)
    mesh_obj.data.vertices.foreach_set('co', new)
    for k in list(kb[1:]):
        if k.name not in ARKIT_FACEUNITS:
            mesh_obj.shape_key_remove(k)
    mesh_obj.data.update()


def delete_masked(ob):
    """Apply the clothes' mask modifiers (they hide the skin under the shirt and shoes) by deleting those
    vertices: unlike applying the modifiers, this keeps the shape keys."""
    for mod in list(ob.modifiers):
        if mod.type != 'MASK' or mod.vertex_group == 'body':
            continue
        vg = ob.vertex_groups.get(mod.vertex_group)
        if vg is not None:
            inside = {v.index for v in ob.data.vertices if any(g.group == vg.index and g.weight > 0 for g in v.groups)}
            kill = inside if mod.invert_vertex_group else set(range(len(ob.data.vertices))) - inside
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in kill], context='VERTS')
            bm.to_mesh(ob.data)
            bm.free()
            print('masked out', mod.vertex_group, len(kill))
        ob.modifiers.remove(mod)


def save_image(img, name, size, tint=None, alpha=False, recolor=None):
    """A resized (and tinted) copy of a texture, saved as JPEG (or PNG with alpha) so the exporter embeds it.
    recolor keeps only the brightness and dyes it (its average brightness becomes the given colour)."""
    os.makedirs(BUILD, exist_ok=True)
    im = img.copy()
    w, h = im.size
    k = size / max(w, h)
    if k < 1:
        im.scale(max(1, int(w * k)), max(1, int(h * k)))
    if tint or recolor:
        px = np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4)
        if recolor:
            lum = px[:, :3] @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
            px[:, :3] = np.clip(lum[:, None] / max(float(lum.mean()), 1e-3) * np.array(recolor, dtype=np.float32), 0, 1)
        if tint:
            px[:, :3] *= np.array(tint, dtype=np.float32)
        im.pixels = px.ravel().tolist()
    path = os.path.join(BUILD, name + ('.png' if alpha else '.jpg'))
    im.filepath_raw = path
    im.file_format = 'PNG' if alpha else 'JPEG'
    im.save()
    out = bpy.data.images.load(path, check_existing=False)
    out.name = name
    if not alpha:
        out.alpha_mode = 'NONE'
    return out


def find_images(mat):
    color, normal = None, None
    if not mat or not mat.use_nodes:
        return color, normal
    for n in mat.node_tree.nodes:
        if n.type != 'TEX_IMAGE' or not n.image:
            continue
        key = (n.name + ' ' + n.label + ' ' + n.image.name + ' ' + n.image.filepath).lower()
        file = os.path.splitext(os.path.basename(n.image.filepath))[0].lower()
        if 'normal' in key:
            normal = normal or n.image
        elif not (file.endswith('_ao') or 'trans' in key or 'bump' in key or 'rough' in key or 'spec' in key):
            color = color or n.image
    return color, normal


def game_material(name, color, normal=None, rough=0.8, alpha=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    if color:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = color
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
            m.surface_render_method = 'BLENDED'
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = normal
        t.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def kind_of(ob):
    """MPFB's own tag for the object: Basemesh, Eyes, Eyebrows, Eyelashes, Teeth, Tongue, Hair or Clothes."""
    t = (ObjectService.get_object_type(ob) or '').lower()
    return {'basemesh': 'body', 'eyebrows': 'eyebrow', 'eyelashes': 'eyelash'}.get(t, t or 'clothes')


def make_materials(name, spec, rig):
    D = os.path.dirname(AssetService.find_asset_absolute_path(spec['eyes'], 'eyes'))
    for ob in rig.children:
        if ob.type != 'MESH':
            continue
        kind = kind_of(ob)
        color, normal = find_images(ob.active_material)
        print('material', ob.name, kind, color and color.filepath, normal and normal.filepath)
        if kind == 'body':
            m = game_material(f'{name}_skin', save_image(color, f'{name}_skin', spec.get('skin_size', 2048), spec['skin_tint']), None, 0.55)
        elif kind == 'eyes':
            eye = bpy.data.images.load(os.path.join(os.path.dirname(D), 'materials', spec['eye_texture']))
            m = game_material(f'{name}_eyes', save_image(eye, f'{name}_eyes', 512, alpha=True), None, 0.15, alpha=True)  # the cornea is see-through
        elif kind in ('eyebrow', 'eyelash', 'hair'):
            tint = spec.get('hair_tint') if kind == 'hair' else None
            recolor = spec.get('hair_recolor') if kind in ('hair', 'eyebrow') else None
            m = game_material(f'{name}_{kind}', save_image(color, f'{name}_{kind}', (1024 if spec.get('skin_size', 2048) > 1024 else 512) if kind == 'hair' else 512, tint, alpha=True, recolor=recolor), None, 0.6, alpha=True)
        elif kind in ('teeth', 'tongue'):
            m = game_material(f'{name}_{kind}', save_image(color, f'{name}_{kind}', 256), None, 0.4)
        else:
            asset = ob.name.split('.')[-1].lower()
            recolor = spec.get('recolor', {}).get(asset)
            m = game_material(f'{name}_{asset}', save_image(color, f'{name}_{asset}', 1024, recolor=recolor),
                              save_image(normal, f'{name}_{asset}_n', 1024) if normal else None, 0.85)
        ob.data.materials.clear()
        ob.data.materials.append(m)


def decimate(ob, tris):
    """Collapse-decimate a mesh (before skinning is evaluated, keeping its vertex groups) to about tris triangles."""
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n <= tris:
        return
    mod = ob.modifiers.new('decimate', 'DECIMATE')
    mod.ratio = tris / n
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)


def fabric(color, size=128):
    """A plain woven cloth tile in one colour (for the kameez and dupatta)."""
    rng = np.random.default_rng(7)
    y, x = np.mgrid[0:size, 0:size]
    weave = 0.04 * np.sin(x * 2.1) * np.sin(y * 2.3) + rng.normal(0, 0.025, (size, size))
    px = np.ones((size, size, 4), dtype=np.float32)
    px[..., :3] = np.clip(np.array(color, dtype=np.float32) * (1 + weave)[..., None], 0, 1)
    return px


def ring_extent(verts, z, band=0.025):
    """Half-width, front and back of the clothes at height z (Blender: front is -Y)."""
    sel = verts[np.abs(verts[:, 2] - z) < band]
    if len(sel) < 4:
        return None
    return float(np.abs(sel[:, 0]).max()), float(sel[:, 1].min()), float(sel[:, 1].max())


def add_tube(rig, name, rings, weights, uv_tile, seg=20):
    """A skinned tube: rings are (z, half_width, front_y, back_y); weights(x, z, half_width) -> {bone: weight}."""
    me = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    rows = []
    for (z, hw, fy, by) in rings:
        cy = (fy + by) / 2
        row = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            c = math.cos(a)
            y = cy - (cy - fy) * c if c > 0 else cy - (by - cy) * c  # a = 0 at the front
            row.append(bm.verts.new((hw * math.sin(a), y, z)))
        rows.append(row)
    bm.verts.ensure_lookup_table()
    u0, v0, sz = uv_tile
    for r in range(len(rows) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]))
            for lp in f.loops:
                lp[uvl].uv = (u0 + sz * 0.5, v0 + sz * 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    groups = {}
    for v in me.vertices:
        hw = next(r[1] for r in rings if abs(r[0] - v.co.z) < 1e-4)
        for bone, w in weights(v.co.x, v.co.z, hw).items():
            if w <= 0:
                continue
            if bone not in groups:
                groups[bone] = ob.vertex_groups.new(name=bone)
            groups[bone].add([v.index], w, 'REPLACE')
    ob.parent = rig
    mod = ob.modifiers.new('armature', 'ARMATURE')
    mod.object = rig
    return ob


def crowd_garments(name, spec, rig, suit, tiles):
    """The kameez (and dupatta), sized from the clothes around them."""
    bones = rig.data.bones
    head = lambda b: (rig.matrix_world @ bones[b].head_local)
    verts = np.array([tuple(suit.matrix_world @ v.co) for v in suit.data.vertices])
    left = 1.0 if head('thigh_l').x > 0 else -1.0
    out = []
    if spec.get('kameez'):
        z_top = head('spine_01').z
        z_crotch = head('thigh_l').z - 0.06
        z_knee = head('calf_l').z
        z_hem = z_knee - (0.2 if spec.get('long') else 0.04)
        heights = [z_top, (z_top + z_crotch) / 2, z_crotch, z_crotch - (z_crotch - z_hem) * 0.35, z_crotch - (z_crotch - z_hem) * 0.7, z_hem]
        rings, prev = [], None
        for k, z in enumerate(heights):
            e = ring_extent(verts, min(z, z_crotch + 0.02) if z < z_crotch else z) or prev
            hw, fy, by = e
            hw, fy, by = hw + 0.018, fy - 0.018, by + 0.018
            if prev and z < z_crotch:  # an A-line below the hips: never narrower than above, a little flare
                flare = 0.012 * k
                hw, fy, by = max(hw, prev[0]) + flare, min(fy, prev[1]) - flare * 0.6, max(by, prev[2]) + flare * 0.6
            rings.append((z, hw, fy, by))
            prev = (hw, fy, by)

        def w(x, z, hw):
            if z >= z_crotch:
                return {'pelvis': 1.0}
            u = min(1.0, (z_crotch - z) / max(1e-3, z_crotch - z_hem)) * 0.8
            s = max(-1.0, min(1.0, x / hw)) * left
            return {'pelvis': 1 - u, 'thigh_l': u * (0.5 + 0.5 * s), 'thigh_r': u * (0.5 - 0.5 * s)}
        out.append(add_tube(rig, f'{name}_kameez', rings, w, tiles['kameez']))
    if spec.get('dupatta'):
        z_sh = head('upperarm_l').z + 0.03
        z_neck = head('neck_01').z
        chest = ring_extent(verts, z_sh - 0.17) or (0.16, -0.12, 0.1)
        # a shawl: a short band around the shoulders and the top of the chest, open at nothing; rigid with the chest
        rings = []
        for z, grow in ((z_neck + 0.02, 0.0), (z_sh + 0.01, 0.025), (z_sh - 0.09, 0.03), (z_sh - 0.2, 0.034)):
            e = ring_extent(verts, z) or chest
            rings.append((z, e[0] + 0.012 + grow * 0.3, e[1] - 0.015 - grow * 0.3, e[2] + 0.012 + grow * 0.2))
        out.append(add_tube(rig, f'{name}_dupatta', rings, lambda x, z, hw: {'spine_03': 1.0} if z < z_sh else {'spine_03': 0.6, 'neck_01': 0.4}, tiles['dupatta']))
    return out


def hero_garments(name, spec, rig):
    """The kameez and dupatta on a full-detail character: each its own cloth material."""
    if not (spec.get('kameez') or spec.get('dupatta')):
        return
    suit = next(o for o in rig.children if o.type == 'MESH' and kind_of(o) == 'clothes' and 'shoe' not in o.name.lower())
    for ob in crowd_garments(name, spec, rig, suit, {'kameez': (0.0, 0.0, 1.0), 'dupatta': (0.0, 0.0, 1.0)}):
        key = ob.name.split('_')[-1]
        im = bpy.data.images.new(f'{name}_{key}', 128, 128, alpha=True)
        im.pixels = fabric(spec[key]).ravel().tolist()
        path = os.path.join(BUILD, f'{name}_{key}.png')
        im.filepath_raw = path
        im.file_format = 'PNG'
        im.save()
        ob.data.materials.append(game_material(f'{name}_{key}', bpy.data.images.load(path, check_existing=False), None, 0.85))


def build_atlas(name, spec, rig, size=1024):
    """Packs every mesh's texture into one atlas, remaps the UVs, joins the meshes: one draw call."""
    tiles = {'body': (0.0, 0.5, 0.5), 'suit': (0.5, 0.5, 0.5), 'hair': (0.0, 0.25, 0.25), 'shoes': (0.25, 0.25, 0.25),
             'eyes': (0.5, 0.375, 0.125), 'kameez': (0.625, 0.375, 0.125), 'dupatta': (0.75, 0.375, 0.125)}
    atlas = np.zeros((size, size, 4), dtype=np.float32)
    atlas[..., 3] = 1.0
    meshes = [o for o in rig.children if o.type == 'MESH']
    suit = next(o for o in meshes if kind_of(o) == 'clothes' and 'shoe' not in o.name.lower())
    def paste(tile, px):
        u0, v0, sz = tile
        n = int(sz * size)
        x0, y0 = int(u0 * size), int(v0 * size)
        atlas[y0:y0 + n, x0:x0 + n] = px[:n, :n]
    def slot(ob):
        k = kind_of(ob)
        return 'body' if k == 'body' else 'eyes' if k == 'eyes' else 'hair' if k == 'hair' else 'shoes' if 'shoe' in ob.name.lower() else 'suit'
    pad = 2 / size
    for ob in meshes:
        t = tiles[slot(ob)]
        img = next(n.image for n in ob.active_material.node_tree.nodes if n.type == 'TEX_IMAGE')
        im = img.copy()
        n = int(t[2] * size)
        im.scale(n, n)
        paste(t, np.array(im.pixels[:], dtype=np.float32).reshape(n, n, 4))
        bpy.data.images.remove(im)
        uv = ob.data.uv_layers.active
        for l in uv.data:
            u, v = l.uv
            l.uv = (t[0] + pad + (u % 1.0 if u != 1.0 else 1.0) * (t[2] - 2 * pad), t[1] + pad + (v % 1.0 if v != 1.0 else 1.0) * (t[2] - 2 * pad))
        while len(ob.data.uv_layers) > 1:
            ob.data.uv_layers.remove(next(l for l in ob.data.uv_layers if l != uv))
        uv.name = 'UVMap'
    for key in ('kameez', 'dupatta'):
        if spec.get(key):
            paste(tiles[key], fabric(spec[key], int(tiles[key][2] * size)))
    extra = crowd_garments(name, spec, rig, suit, tiles)
    im = bpy.data.images.new(f'{name}_atlas', size, size, alpha=True)
    im.pixels = atlas.ravel().tolist()
    path = os.path.join(BUILD, f'{name}_atlas.png')
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    mat = game_material(f'{name}_atlas', bpy.data.images.load(path, check_existing=False), None, 0.8, alpha=True)
    parts = meshes + extra
    for ob in parts:
        ob.data.materials.clear()
        ob.data.materials.append(mat)
    body = next(o for o in parts if kind_of(o) == 'body')
    with bpy.context.temp_override(active_object=body, object=body, selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    print('atlas', name, len(body.data.polygons), 'faces')


def depth(b):
    d = 0
    while b.parent:
        b, d = b.parent, d + 1
    return d


def retarget(src, tgt):
    """Bakes each Quaternius clip onto the game_engine rig: every mapped bone gets the source bone's world-space
    rotation away from its rest pose, applied after lining up the two rest poses (T-pose vs A-pose arms)."""
    scene = bpy.context.scene
    Ws, Wt = src.matrix_world.copy(), tgt.matrix_world.copy()
    Wt_inv_q = Wt.to_quaternion().inverted()
    inv = {v: k for k, v in MAP.items() if k in src.data.bones and v in tgt.data.bones}
    missing = [k for k in MAP if k not in src.data.bones]
    print('unmapped source bones', missing)
    src_rest, tgt_rest, align = {}, {}, {}
    for t, s in inv.items():
        sb, tb = src.data.bones[s], tgt.data.bones[t]
        src_rest[s] = (Ws @ sb.matrix_local).to_quaternion()
        tgt_rest[t] = (Wt @ tb.matrix_local).to_quaternion()
        sd = (Ws.to_3x3() @ (sb.tail_local - sb.head_local)).normalized()
        td = (Wt.to_3x3() @ (tb.tail_local - tb.head_local)).normalized()
        align[t] = td.rotation_difference(sd) if t not in KEEP_REST else td.rotation_difference(td)
    hips_src = (Ws @ src.data.bones['Hips'].matrix_local).translation
    hips_tgt = (Wt @ tgt.data.bones['pelvis'].matrix_local).translation
    hip_scale = hips_tgt.z / hips_src.z
    order = sorted(tgt.pose.bones, key=lambda b: depth(b.bone))
    for pb in tgt.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    tgt.animation_data_create()
    src.animation_data_create()
    for a in list(bpy.data.actions):
        a.name = 'src_' + a.name  # the imported clips: free their names for the retargeted ones
    for clip in CLIPS:
        act = bpy.data.actions.get('src_' + clip)
        if act is None:
            print('missing clip', clip, [a.name for a in bpy.data.actions][:12])
            continue
        src.animation_data.action = act
        if hasattr(act, 'slots') and len(act.slots) and getattr(src.animation_data, 'action_slot', None) is None:
            src.animation_data.action_slot = act.slots[0]
        out = bpy.data.actions.new(clip)
        out.use_fake_user = True
        tgt.animation_data.action = out
        f0, f1 = (int(round(v)) for v in act.frame_range)
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            M = {}
            for pb in order:
                L = pb.bone.matrix_local
                par = pb.parent
                base = M[par.name] @ (par.bone.matrix_local.inverted() @ L) if par else L.copy()
                if pb.name in inv:
                    s = inv[pb.name]
                    sp = src.pose.bones[s]
                    sw = Ws @ sp.matrix
                    rot = Wt_inv_q @ (sw.to_quaternion() @ src_rest[s].inverted() @ align[pb.name] @ tgt_rest[pb.name])
                    loc = base.translation
                    if pb.name == 'pelvis':
                        d = (sw.translation - (Ws @ sp.bone.matrix_local).translation) * hip_scale
                        loc = Wt.inverted() @ ((Wt @ L).translation + d)
                    M[pb.name] = Matrix.Translation(loc) @ rot.to_matrix().to_4x4()
                else:
                    M[pb.name] = base
                basis = (L.inverted() @ par.bone.matrix_local @ M[par.name].inverted() @ M[pb.name]) if par else (L.inverted() @ M[pb.name])
                pb.matrix_basis = basis
                pb.keyframe_insert('rotation_quaternion', frame=f - f0, group=pb.name)
                if pb.name == 'pelvis':
                    pb.keyframe_insert('location', frame=f - f0, group=pb.name)
        print('clip', clip, f1 - f0 + 1, 'frames')
    tgt.animation_data.action = None
    for pb in tgt.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)


def main(name):
    spec = CHARACTERS[name]
    clear_scene()
    body = build_human(name, spec)
    rig = body.parent
    if not spec.get('crowd'):
        FaceService.load_targets(body, load_microsoft_visemes=False, load_meta_visemes=False, load_arkit_faceunits=True)
    bake_body_shape(body)
    if not spec.get('crowd'):
        FaceService.interpolate_targets(body)
    delete_masked(body)
    ExportService.bake_modifiers_remove_helpers(body, bake_masks=False, bake_subdiv=False, remove_helpers=True, also_proxy=False)
    for ob in rig.children:
        if ob.type == 'MESH' and kind_of(ob) in ('hair', 'clothes') and ob.data.shape_keys:
            ob.shape_key_clear()  # only the face and what sits on it keeps the expression keys
        for m in list(ob.modifiers):
            if m.type != 'ARMATURE':
                ob.modifiers.remove(m)
    make_materials(name, spec, rig)
    if not spec.get('crowd'):
        os.makedirs(BUILD, exist_ok=True)
        hero_garments(name, spec, rig)
    if spec.get('crowd'):
        for ob in [o for o in rig.children if o.type == 'MESH']:
            if ob.data.shape_keys:
                ob.shape_key_clear()
            k = kind_of(ob)
            decimate(ob, 3000 if k == 'body' else 700 if k == 'hair' else 300 if 'shoe' in ob.name.lower() else 200 if k == 'eyes' else 1600)
        build_atlas(name, spec, rig)
    print('meshes', [(o.name, len(o.data.vertices), len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0) for o in rig.children if o.type == 'MESH'])

    bpy.ops.import_scene.gltf(filepath=QUATERNIUS)
    src = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE' and o != rig)
    retarget(src, rig)
    for o in list(bpy.context.scene.objects):
        if o == src or o.parent == src:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a.name not in CLIPS:
            bpy.data.actions.remove(a)

    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    for o in rig.children:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    os.makedirs(BUILD, exist_ok=True)
    path = os.path.join(BUILD, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
                              export_skins=True, export_morph=not spec.get('crowd'), export_morph_normal=False, export_morph_tangent=False,
                              export_animations=True, export_animation_mode='ACTIONS', export_anim_slide_to_zero=True,
                              export_force_sampling=True, export_image_format='AUTO', export_texcoords=True,
                              export_normals=True, export_tangents=False, export_yup=True, export_cameras=False, export_lights=False)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if argv == ['crowd']:
    argv = list(CROWD)
for n in argv or list(CHARACTERS):
    main(n)
