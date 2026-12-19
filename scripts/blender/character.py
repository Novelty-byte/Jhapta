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
    'ammi': dict(  # Shani's mother, about 48: a printed lawn shalwar kameez, a dupatta over her head (scenes 3 and 6)
        phenotype=dict(gender=0.0, age=0.72, muscle=0.35, weight=0.62, proportions=0.5, height=0.42, cupsize=0.55, firmness=0.45,
                       race=dict(caucasian=0.75, african=0.15, asian=0.10)),
        skin='middleage_caucasian_female.mhmat', skin_tint=(0.78, 0.65, 0.56),
        eyes='high-poly.mhclo', eye_texture='brown_eye.png',
        eyebrows='eyebrow010.mhclo', eyelashes='eyelashes02.mhclo', hair='ponytail01.mhclo', hair_tint=(0.3, 0.28, 0.27),
        teeth='teeth_base.mhclo', tongue='tongue01.mhclo',
        # the long-sleeved blouse is the top of the kameez (in printed lawn), the long kameez tube its skirt; the jeans of
        # the other suit, cut off at the waist, are the shalwar showing below it
        clothes=['female_elegantsuit01.mhclo', 'female_casualsuit01.mhclo', 'shoes04.mhclo'],
        cut={'female_casualsuit01': 'spine_01'}, flare=0.005, waist_gap=0.009,
        lawn={'female_elegantsuit01': ((0.4, 0.13, 0.19), (0.94, 0.87, 0.72))}, plain={'female_casualsuit01': (0.86, 0.82, 0.74)},
        kameez=(0.4, 0.13, 0.19), long=True, head_dupatta=((0.93, 0.89, 0.8), (0.4, 0.13, 0.19)),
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


def delete_masked(ob, cuts=None):
    """Apply the clothes' mask modifiers (they hide the skin under the shirt and shoes) by deleting those
    vertices: unlike applying the modifiers, this keeps the shape keys. cuts: {asset: height} for garments cut off
    above a height, whose masks only take the skin below it."""
    for mod in list(ob.modifiers):
        if mod.type != 'MASK' or mod.vertex_group == 'body':
            continue
        vg = ob.vertex_groups.get(mod.vertex_group)
        if vg is not None:
            inside = {v.index for v in ob.data.vertices if any(g.group == vg.index and g.weight > 0 for g in v.groups)}
            kill = inside if mod.invert_vertex_group else set(range(len(ob.data.vertices))) - inside
            top = (cuts or {}).get(mod.vertex_group.split('.')[-1].lower())
            if top is not None:
                kill = {i for i in kill if (ob.matrix_world @ ob.data.vertices[i].co).z < top}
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
            if asset in spec.get('lawn', {}):  # printed cloth in place of the asset's own (and its buttons and seams)
                m = game_material(f'{name}_{asset}', pixels_image(f'{name}_{asset}', lawn(*spec['lawn'][asset])), None, 0.85)
            elif asset in spec.get('plain', {}):
                m = game_material(f'{name}_{asset}', pixels_image(f'{name}_{asset}', fabric(spec['plain'][asset], 256)), None, 0.85)
            else:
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


def lawn(ground, motif, size=512, cells=20):
    """Printed lawn: rows of small five-petal flowers (staggered) with a dot between them, on a ground colour; tiles."""
    y, x = (np.mgrid[0:size, 0:size] + 0.5) / size * cells
    fx = (x + 0.5 * (np.floor(y) % 2)) % 1.0 - 0.5
    fy = y % 1.0 - 0.5
    r, th = np.hypot(fx, fy), np.arctan2(fy, fx)
    aa = cells / size * 1.2  # about a pixel, in cells
    flower = np.clip((0.27 * (0.5 + 0.5 * np.cos(5 * th)) + 0.04 - r) / aa + 0.5, 0, 1)
    eye = np.clip((0.055 - r) / aa + 0.5, 0, 1)
    dot = np.clip((0.045 - np.hypot(0.5 - np.abs(fx), 0.5 - np.abs(fy))) / aa + 0.5, 0, 1)
    g, m = np.array(ground, dtype=np.float32), np.array(motif, dtype=np.float32)
    col = g + (m - g) * flower[..., None]
    col = col + (np.array((0.8, 0.6, 0.28), dtype=np.float32) - col) * eye[..., None]  # a gold eye to each flower
    col = col + (m - col) * (0.8 * dot)[..., None]
    rng = np.random.default_rng(5)
    weave = 0.03 * np.sin(x * size / cells * 2.1) * np.sin(y * size / cells * 2.3) + rng.normal(0, 0.018, (size, size))
    px = np.ones((size, size, 4), dtype=np.float32)
    px[..., :3] = np.clip(col * (1 + weave)[..., None], 0, 1)
    return px


def dupatta_cloth(cloth, border, size=256):
    """The dupatta's cloth, u measured from its edge (u = 1 half a metre in): a border band, a gold line, plain chiffon."""
    v, u = (np.mgrid[0:size, 0:size] + 0.5) / size
    col = np.empty((size, size, 3), dtype=np.float32)
    col[:] = cloth
    col[u < 0.085] = border
    col[(u > 0.105) & (u < 0.12)] = (0.82, 0.64, 0.3)
    rng = np.random.default_rng(11)
    weave = 0.03 * np.sin(u * size * 2.1) * np.sin(v * size * 2.3) + rng.normal(0, 0.015, (size, size))
    px = np.ones((size, size, 4), dtype=np.float32)
    px[..., :3] = np.clip(col * (1 + weave)[..., None], 0, 1)
    return px


def pixels_image(name, px):
    """Saves generated pixels as a PNG in the build folder and loads it (so the exporter embeds it)."""
    n = px.shape[0]
    im = bpy.data.images.new(name, n, n, alpha=True)
    im.pixels = px.ravel().tolist()
    path = os.path.join(BUILD, f'{name}.png')
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    return bpy.data.images.load(path, check_existing=False)


ARM = ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')


def smooth01(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def head_dupatta(name, spec, rig):
    """A dupatta worn over the head: it covers the hair, frames the face, lies over the shoulders, falls to the shoulder
    blades at the back and down the chest in front. Each column of the cloth hangs straight down from the widest point
    above it, as cloth does: it follows the head and hair (rays from the head's centre), then bridges the neck down
    to the shoulders and chest (rays across, at each height)."""
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
    cloth, border = spec['head_dupatta']
    bones = rig.data.bones
    head = lambda b: rig.matrix_world @ bones[b].head_local
    meshes = [o for o in rig.children if o.type == 'MESH']
    body = next(o for o in meshes if kind_of(o) == 'body')
    hair = next(o for o in meshes if kind_of(o) == 'hair')
    top = next(o for o in meshes if spec['clothes'][0].split('.')[0] in o.name)
    z_sh = head('upperarm_l').z + 0.03

    def arm_weights(ob):
        names = {g.index: g.name for g in ob.vertex_groups}
        w = np.zeros(len(ob.data.vertices))
        for v in ob.data.vertices:
            for g in v.groups:
                if names.get(g.group, '').startswith(ARM):
                    w[v.index] += g.weight
        return w

    # the hair hanging below the back of the head is under the cloth: cut it off, so the cloth falls from the head
    zt = head('head').z + 0.03
    hb = bmesh.new()
    hb.from_mesh(hair.data)
    bmesh.ops.delete(hb, geom=[v for v in hb.verts if (hair.matrix_world @ v.co).z < zt and (hair.matrix_world @ v.co).y > head('head').y], context='VERTS')
    hb.to_mesh(hair.data)
    hb.free()
    # what the cloth rests on: head, hair, shoulders and chest (the arms below the shoulder left out)
    verts, polys = [], []
    for ob in (body, hair, top):
        co = [ob.matrix_world @ v.co for v in ob.data.vertices]
        arm = arm_weights(ob)
        base = len(verts)
        verts += co
        for p in ob.data.polygons:
            if not any(arm[i] > 0.5 and co[i].z < z_sh - 0.07 for i in p.vertices):
                polys.append([base + i for i in p.vertices])
    bvh = BVHTree.FromPolygons(verts, polys)
    hv = np.array([tuple(ob.matrix_world @ v.co) for ob in (hair, body) for v in ob.data.vertices])
    crown = float(hv[:, 2].max())
    z_head = head('head').z
    face = hv[hv[:, 2] > z_head + 0.04]
    yc = float(face[:, 1].min() + face[:, 1].max()) / 2
    zc = crown - 0.125
    C = Vector((0.0, yc, zc))

    I, J = 38, 56
    S_C, S_EDGE = 0.4, 0.17  # rows above S_C cover the dome of the head; the face opening starts at S_EDGE
    a_face, a_chest = math.radians(72), math.radians(40)
    z_chin = zc - 0.12

    def a_open(s, z):
        if s < S_EDGE:
            return 0.0
        if z > z_chin:
            return a_face * math.sqrt(min(1.0, (s - S_EDGE) / (S_C + 0.05 - S_EDGE)))
        return a_face + (a_chest - a_face) * min(1.0, (z_chin - z) / (z_chin - z_sh + 0.03))

    def z_hem(a):
        c = math.cos(a)
        return z_sh - 0.05 - 0.36 * smooth01(0.15, 0.8, c) - 0.27 * smooth01(0.1, 0.9, -c) + 0.008 * math.sin(7 * a)

    def ray(o, d):
        hit = bvh.ray_cast(o + d * 1.0, -d, 1.0)
        return hit[0]

    # each point's ray: from the head's centre on the dome, across from the axis below it
    dirs, origins, R = {}, {}, np.zeros((I + 1, J + 1))
    for j in range(J + 1):
        u = j / J
        zh = z_hem(a_chest + u * (2 * math.pi - 2 * a_chest))
        for i in range(I + 1):
            s = i / I
            if s < S_C:
                b = (s / S_C) * math.pi / 2
                a = a_open(s, zc + 0.1 * math.cos(b))
                a = a + u * (2 * math.pi - 2 * a)
                d, o = Vector((math.sin(a) * math.sin(b), -math.cos(a) * math.sin(b), math.cos(b))), C
            else:
                z = zc - (s - S_C) / (1 - S_C) * (zc - zh)
                a = a_open(s, z)
                a = a + u * (2 * math.pi - 2 * a)
                d, o = Vector((math.sin(a), -math.cos(a), 0.0)), Vector((0.0, yc, z))
            hit = ray(o, d)
            R[i, j] = (hit - o).length if hit else 0.0
            dirs[i, j], origins[i, j] = (d, a), o
    # stray hair cards and gaps between them: the largest radius round each point, then softened
    P = np.pad(R, 1, mode='edge')
    M = np.max([P[1 + di:I + 2 + di, 1 + dj:J + 2 + dj] for di in (-1, 0, 1) for dj in (-1, 0, 1)], axis=0)
    P = np.pad(M, 1, mode='edge')
    R = (4 * M + P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 8
    pos = [[None] * (J + 1) for _ in range(I + 1)]
    for j in range(J + 1):
        rho_max = 0.0
        for i in range(I + 1):
            (d, a), o = dirs[i, j], origins[i, j]
            if i / I < S_C:
                p = o + d * (R[i, j] + 0.016)
            else:
                below = max(0.0, zc - 0.09 - o.z)
                rho = max(R[i, j] + 0.016, rho_max) + 0.008 * min(1.0, below / 0.3) * math.sin(a * 9 + 1.3 * math.sin(a * 3))  # folds
                p = o + d * rho
            rho_max = max(rho_max, math.hypot(p.x, p.y - yc))
            pos[i][j] = p

    bm = bmesh.new()
    grid = [[bm.verts.new(pos[i][j]) for j in range(J + 1)] for i in range(I + 1)]
    for i in range(I):
        for j in range(J):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # the pole, and the front seam above the face
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    f = max(bm.faces, key=lambda f: f.calc_center_median().z)
    if f.normal.z < 0:  # the cap's normal points up: the outside
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    # u: how far each point is from the cloth's edge (for the border), over the mesh's edges
    import heapq
    dist = {v: (0.0 if v.is_boundary else math.inf) for v in bm.verts}
    heap = [(0.0, i, v) for i, v in enumerate(bm.verts) if v.is_boundary]
    heapq.heapify(heap)
    seq = len(heap)
    while heap:
        dv, _, v = heapq.heappop(heap)
        if dv > dist[v]:
            continue
        for e in v.link_edges:
            w = e.other_vert(v)
            nd = dv + e.calc_length()
            if nd < dist[w]:
                dist[w] = nd
                seq += 1
                heapq.heappush(heap, (nd, seq, w))
    uvl = bm.loops.layers.uv.new('UVMap')
    for fc in bm.faces:
        for lp in fc.loops:
            v = lp.vert
            lp[uvl].uv = (min(0.99, dist[v] / 0.5), (v.co.x + v.co.z) * 2)
    me = bpy.data.meshes.new(f'{name}_dupatta')
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(f'{name}_dupatta', me)
    bpy.context.scene.collection.objects.link(ob)

    # skinning: the weights of the nearest skin, kept to the head, neck, chest and collarbones
    keep = {'head', 'neck_01', 'spine_03', 'spine_02', 'clavicle_l', 'clavicle_r'}
    rename = {'upperarm_l': 'clavicle_l', 'upperarm_r': 'clavicle_r'}
    names = {g.index: g.name for g in body.vertex_groups}
    bco = [body.matrix_world @ v.co for v in body.data.vertices]
    kd = KDTree(len(bco))
    for k, c in enumerate(bco):
        kd.insert(c, k)
    kd.balance()
    groups = {}
    for v in me.vertices:
        acc = {}
        for c, k, dd in kd.find_n(v.co, 6):
            for g in body.data.vertices[k].groups:
                n = rename.get(names.get(g.group, ''), names.get(g.group, ''))
                if n in keep:
                    acc[n] = acc.get(n, 0.0) + g.weight / (dd + 0.01)
        tot = sum(acc.values())
        if tot <= 0:
            acc, tot = {'spine_03': 1.0}, 1.0
        for n, w in acc.items():
            if w / tot < 0.02:
                continue
            if n not in groups:
                groups[n] = ob.vertex_groups.new(name=n)
            groups[n].add([v.index], w / tot, 'REPLACE')
    ob.parent = rig
    mod = ob.modifiers.new('armature', 'ARMATURE')
    mod.object = rig
    ob.data.materials.append(game_material(f'{name}_dupatta', pixels_image(f'{name}_dupatta', dupatta_cloth(cloth, border)), None, 0.9))
    print('dupatta', len(me.vertices), 'verts', len(me.polygons), 'faces')
    return ob


def preview(name, rig, out, frame_action=None):
    """Renders the character from the front, three-quarters and behind, head and shoulders and full length (to check)."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'  # on the CPU: EEVEE and Workbench draw nothing in background mode on this machine
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 420, 560
    scene.render.film_transparent = False
    world = scene.world or bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.32, 0.34, 0.36, 1)
    bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    scene.collection.objects.link(sun)
    if frame_action:
        rig.animation_data_create()
        rig.animation_data.action = bpy.data.actions[frame_action]
        scene.frame_set(12)
    zt = (rig.matrix_world @ rig.data.bones['head'].head_local).z
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    views = [('front', 0, 0.75, zt + 0.05, 30), ('quarter', 40, 0.85, zt + 0.02, 30), ('back', 180, 0.85, zt + 0.0, 30),
             ('side', 90, 0.85, zt + 0.02, 30), ('full', 25, 3.2, zt * 0.55, 32)]
    for tag, az, dist, z, lens_deg in views:
        a = math.radians(az)
        cam.location = (math.sin(a) * dist, -math.cos(a) * dist, z + 0.03)
        look = Vector((0, 0, z)) - Vector(cam.location)
        cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler()
        cam.data.angle = math.radians(lens_deg)
        scene.render.filepath = os.path.join(out, f'{name}-{tag}.png')
        bpy.ops.render.render(write_still=True)
    print('preview written to', out)


def ring_extent(verts, z, band=0.025):
    """Half-width, front and back of the clothes at height z (Blender: front is -Y)."""
    sel = verts[np.abs(verts[:, 2] - z) < band]
    if len(sel) < 4:
        return None
    return float(np.abs(sel[:, 0]).max()), float(sel[:, 1].min()), float(sel[:, 1].max())


def add_tube(rig, name, rings, weights, uv_tile, seg=20, uv_scale=None):
    """A skinned tube: rings are (z, half_width, front_y, back_y); weights(x, z, half_width) -> {bone: weight}.
    uv_scale (metres per texture repeat) maps a printed cloth round it; otherwise every point takes uv_tile's centre."""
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
    perim = [2 * math.pi * math.sqrt((hw * hw + ((by - fy) / 2) ** 2) / 2) for (z, hw, fy, by) in rings]
    for r in range(len(rows) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]))
            for lp, (rr, k) in zip(f.loops, ((r, i), (r, i + 1), (r + 1, i + 1), (r + 1, i))):
                if uv_scale:
                    lp[uvl].uv = (k / seg * (perim[r] + perim[r + 1]) / 2 / uv_scale, rings[rr][0] / uv_scale)
                else:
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


def crowd_garments(name, spec, rig, suit, tiles, uv_scale=None):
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
            gap = spec.get('waist_gap', 0.018) if k == 0 else 0.018
            hw, fy, by = hw + gap, fy - gap, by + gap
            if prev and z < z_crotch:  # an A-line below the hips: never narrower than above, a little flare
                flare = spec.get('flare', 0.012) * k
                hw, fy, by = max(hw, prev[0]) + flare, min(fy, prev[1]) - flare * 0.6, max(by, prev[2]) + flare * 0.6
            rings.append((z, hw, fy, by))
            prev = (hw, fy, by)

        def w(x, z, hw):
            if z >= z_crotch:
                return {'pelvis': 1.0}
            u = min(1.0, (z_crotch - z) / max(1e-3, z_crotch - z_hem)) * 0.8
            s = max(-1.0, min(1.0, x / hw)) * left
            return {'pelvis': 1 - u, 'thigh_l': u * (0.5 + 0.5 * s), 'thigh_r': u * (0.5 - 0.5 * s)}
        out.append(add_tube(rig, f'{name}_kameez', rings, w, tiles['kameez'], uv_scale=uv_scale))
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
    first = spec['clothes'][0].split('.')[0]
    suit = next(o for o in rig.children if o.type == 'MESH' and first in o.name)
    printed = next(iter(spec.get('lawn', {}).values()), None)  # a kameez in the same print as its top
    for ob in crowd_garments(name, spec, rig, suit, {'kameez': (0.0, 0.0, 1.0), 'dupatta': (0.0, 0.0, 1.0)}, uv_scale=0.9 if printed else None):
        key = ob.name.split('_')[-1]
        px = lawn(*printed) if key == 'kameez' and printed else fabric(spec[key])
        ob.data.materials.append(game_material(f'{name}_{key}', pixels_image(f'{name}_{key}', px), None, 0.85))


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
    delete_masked(body, {a: (rig.matrix_world @ rig.data.bones[b].head_local).z for a, b in spec.get('cut', {}).items()})
    ExportService.bake_modifiers_remove_helpers(body, bake_masks=False, bake_subdiv=False, remove_helpers=True, also_proxy=False)
    for ob in rig.children:
        if ob.type == 'MESH' and kind_of(ob) in ('hair', 'clothes') and ob.data.shape_keys:
            ob.shape_key_clear()  # only the face and what sits on it keeps the expression keys
        for m in list(ob.modifiers):
            if m.type != 'ARMATURE':
                ob.modifiers.remove(m)
    for ob in [o for o in rig.children if o.type == 'MESH']:
        bone = spec.get('cut', {}).get(ob.name.split('.')[-1].lower())
        if bone:  # keep only what is below that bone (the rest is under other clothes)
            zc = (rig.matrix_world @ rig.data.bones[bone].head_local).z
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if (ob.matrix_world @ v.co).z > zc], context='VERTS')
            bm.to_mesh(ob.data)
            bm.free()
    os.makedirs(BUILD, exist_ok=True)
    make_materials(name, spec, rig)
    if not spec.get('crowd'):
        hero_garments(name, spec, rig)
        if spec.get('head_dupatta'):
            head_dupatta(name, spec, rig)
    if os.environ.get('PREVIEW'):  # renders to check the clothes, without the animations or the export
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.environ['PREVIEW'], f'{name}.blend'))
        preview(name, rig, os.environ['PREVIEW'])
        return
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


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if argv == ['crowd']:
        argv = list(CROWD)
    for n in argv or list(CHARACTERS):
        main(n)
