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
}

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
    FaceService.load_targets(body, load_microsoft_visemes=False, load_meta_visemes=False, load_arkit_faceunits=True)
    bake_body_shape(body)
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
                              export_skins=True, export_morph=True, export_morph_normal=False, export_morph_tangent=False,
                              export_animations=True, export_animation_mode='ACTIONS', export_anim_slide_to_zero=True,
                              export_force_sampling=True, export_image_format='AUTO', export_texcoords=True,
                              export_normals=True, export_tangents=False, export_yup=True, export_cameras=False, export_lights=False)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for n in argv or list(CHARACTERS):
    main(n)
