"""
全モンスター・人物・小物スクリプトで共用する Blender 4.0.2 造形・書き出し・比較レンダリング基盤。

使い方:
  import sys, os
  sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
  import art_common as ac
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def hex_to_rgba(hex_str):
    """bmesh のバイト色層には sRGB 値（色見本の 16 進そのまま）を書く。glTF 書き出し時に 1 回だけリニア変換される。"""
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_shared_material(mat_name):
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    bsdf.inputs["Roughness"].default_value = 1.0
    links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def new_bmesh():
    bm = bmesh.new()
    bm.loops.layers.color.new("Col")
    return bm


def paint_faces(bm, faces, hex_color):
    layer = bm.loops.layers.color["Col"]
    rgba = hex_to_rgba(hex_color)
    for f in faces:
        if f.is_valid:
            for loop in f.loops:
                loop[layer] = rgba


def finalize_bmesh(bm):
    """頂点・面の並びを決定論的に整えてから三角化・法線統一する。"""
    bm.verts.sort(key=lambda v: round(v.co.z, 4) * 1e8 + round(v.co.y, 4) * 1e4 + round(v.co.x, 4))
    bm.faces.sort(key=lambda f: round(f.calc_center_median().z, 4) * 1e8 + round(f.calc_center_median().y, 4) * 1e4 + round(f.calc_center_median().x, 4))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def add_ellipsoid(bm, center, radii, u_seg=12, v_seg=8, color="#888888", smooth=True, rot_mat=None):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    rx, ry, rz = radii if isinstance(radii, (tuple, list)) else (radii, radii, radii)
    for v in verts:
        p = Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_icosphere(bm, center, radii, subdivisions=2, noise=0.0, rng=None, color="#888888",
                  smooth=False, top_color=None, top_thresh=0.45, rot_mat=None):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    rx, ry, rz = radii if isinstance(radii, (tuple, list)) else (radii, radii, radii)
    for v in verts:
        p = v.co.copy()
        if noise > 0.0 and rng is not None:
            p *= 1.0 + rng.uniform(-noise, noise)
        p = Vector((p.x * rx, p.y * ry, p.z * rz))
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    if top_color is not None:
        top_f = [f for f in faces if f.normal.z >= top_thresh]
        oth_f = [f for f in faces if f.normal.z < top_thresh]
        paint_faces(bm, oth_f, color)
        paint_faces(bm, top_f, top_color)
    else:
        paint_faces(bm, faces, color)
    return verts, faces


def add_box(bm, center, size, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    sx, sy, sz = size
    for v in verts:
        p = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_cone_cyl(bm, p0, p1, r0, r1, segments=8, color="#888888", smooth=True, cap_ends=True):
    p0, p1 = Vector(p0), Vector(p1)
    vec = p1 - p0
    length = vec.length
    if length < 1e-6:
        return [], []
    quat = vec.normalized().to_track_quat("Z", "Y")
    rot = quat.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm, cap_ends=cap_ends, cap_tris=False, segments=segments,
        radius1=r0, radius2=r1, depth=length,
    )
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(p0) @ rot @ Matrix.Translation((0, 0, length * 0.5)), verts=verts)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_curved_tube(bm, points, radii, segments=8, color="#888888", smooth=True, cap_start=True, cap_end=True):
    """points に沿った滑らかな断面チューブ。radii の各要素は float または (rw, rh)。"""
    n = len(points)
    if n < 2:
        return []
    pts = [Vector(p) for p in points]
    r_pairs = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
    rings = []
    prev_up = Vector((0.0, 0.0, 1.0))

    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()

        # 左右軸優先（YZ 面カーブでねじれ防止）
        right = Vector((1.0, 0.0, 0.0))
        if abs(t.dot(right)) > 0.90:
            right = Vector((0.0, 1.0, 0.0))
        up = right.cross(t)
        if up.length < 1e-5:
            up = prev_up
        else:
            up.normalize()
        right = t.cross(up).normalized()
        prev_up = up

        rw, rh = r_pairs[i]
        ring = []
        for s in range(segments):
            th = 2.0 * math.pi * s / segments
            ring.append(bm.verts.new(pts[i] + right * (math.cos(th) * rw) + up * (math.sin(th) * rh)))
        rings.append(ring)

    faces = []
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((r0[s], r0[sn], r1[sn], r1[s])))
    if cap_start:
        t0 = (pts[1] - pts[0]).normalized()
        v0 = bm.verts.new(pts[0] - t0 * (min(r_pairs[0]) * 0.5))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[0][sn], rings[0][s], v0)))
    if cap_end:
        t1 = (pts[-1] - pts[-2]).normalized()
        v1 = bm.verts.new(pts[-1] + t1 * (min(r_pairs[-1]) * 0.7))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[-1][s], rings[-1][sn], v1)))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return faces


def add_elliptic_loft(bm, sections, segments=14, smooth=True, cap_start=True, cap_end=True,
                      top_color="#ea5429", bottom_color="#f5f5f6", white_dir=(0.0, 0.0, -1.0)):
    """
    sections: [{pos, rx, rz, white_frac?, white_dir?, color?}, ...]
    white_dir 方向側を bottom_color、それ以外を top_color（または section['color']）で塗る。
    """
    n = len(sections)
    pts = [Vector(s["pos"]) for s in sections]
    rings = []

    for i, sec in enumerate(sections):
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()

        right = Vector((1.0, 0.0, 0.0))
        up = tangent.cross(right)
        if up.length < 1e-5:
            up = Vector((0.0, 0.0, 1.0))
        else:
            up.normalize()
        if abs(tangent.z) > 0.80:
            if up.y < 0:
                up = -up
        else:
            if up.z < 0:
                up = -up

        rx, rz = sec["rx"], sec["rz"]
        ring = []
        for s_idx in range(segments):
            th = 2.0 * math.pi * s_idx / segments
            p = pts[i] + right * (math.cos(th) * rx) + up * (math.sin(th) * rz)
            ring.append(bm.verts.new(p))
        rings.append((ring, pts[i], sec.get("white_frac", 0.0), sec.get("color", top_color),
                      Vector(sec.get("white_dir", white_dir)).normalized()))

    def color_for_face(f, center_pt, wf, c_top, wd):
        if wf <= 0.0:
            return c_top
        d = f.calc_center_median() - center_pt
        if d.length < 1e-6:
            return c_top
        d.normalize()
        return bottom_color if d.dot(wd) >= math.cos(wf * math.pi) else c_top

    all_faces = []
    for i in range(n - 1):
        r0, c0_pt, wf0, c0, wd0 = rings[i]
        r1, c1_pt, wf1, c1, wd1 = rings[i + 1]
        mid_pt = 0.5 * (c0_pt + c1_pt)
        wf = 0.5 * (wf0 + wf1)
        wd = (wd0 + wd1).normalized()
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r0[s_idx], r0[sn], r1[sn], r1[s_idx]))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, mid_pt, wf, c0, wd))

    if cap_start:
        t0 = (pts[1] - pts[0]).normalized()
        v0 = bm.verts.new(pts[0] - t0 * (min(sections[0]["rx"], sections[0]["rz"]) * 0.55))
        r0, c0_pt, wf0, c0, wd0 = rings[0]
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r0[sn], r0[s_idx], v0))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, c0_pt, wf0, c0, wd0))

    if cap_end:
        t1 = (pts[-1] - pts[-2]).normalized()
        v1 = bm.verts.new(pts[-1] + t1 * (min(sections[-1]["rx"], sections[-1]["rz"]) * 0.55))
        r1, c1_pt, wf1, c1, wd1 = rings[-1]
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r1[s_idx], r1[sn], v1))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, c1_pt, wf1, c1, wd1))

    bmesh.ops.recalc_face_normals(bm, faces=all_faces)
    for f in all_faces:
        f.smooth = smooth
    return all_faces


def add_volumetric_flame(bm, points, widths, thicknesses, segments=7,
                         outer_col="#f57e32", inner_col="#fac862", side_flare=1.25):
    """
    左右にも厚みのある立体炎（前・後ろ・斜め後ろの上から見ても細くならず、立体的）。
    """
    radii_out = [(t * side_flare, w) for w, t in zip(widths, thicknesses)]
    add_curved_tube(bm, points, radii_out, segments=segments, color=outer_col, smooth=True)
    if len(points) >= 3:
        in_pts = []
        in_rads = []
        n = len(points)
        for i in range(n - 1):
            p = Vector(points[i])
            if i == n - 2:
                p = Vector(points[i]).lerp(Vector(points[i + 1]), 0.42)
            in_pts.append(p)
            in_rads.append((thicknesses[i] * side_flare * 1.12 + 0.002, widths[i] * 0.58))
        add_curved_tube(bm, in_pts, in_rads, segments=segments, color=inner_col, smooth=True)


def add_tuft_spikes(bm, centers_normals, base_r, height, color="#fbf6d9", smooth=True, segs=4):
    """輪郭に低い三角のとげ・毛房を並べる（わたげ・毛むくじゃらの立体輪郭用）。"""
    for pos, normal in centers_normals:
        p0 = Vector(pos) - Vector(normal).normalized() * (height * 0.35)
        p1 = Vector(pos) + Vector(normal).normalized() * height
        add_cone_cyl(bm, p0, p1, base_r, 0.001, segments=segs, color=color, smooth=smooth, cap_ends=False)


def add_crystal_prism(bm, base_pos, direction, length, radius, color="#57e9dd", smooth=False):
    """角ばった結晶（6角柱＋先端ピラミッド）。"""
    d = Vector(direction).normalized()
    p0 = Vector(base_pos) - d * (length * 0.25)
    p1 = Vector(base_pos) + d * (length * 0.65)
    p2 = Vector(base_pos) + d * length
    add_cone_cyl(bm, p0, p1, radius * 0.9, radius, segments=6, color=color, smooth=smooth)
    add_cone_cyl(bm, p1, p2, radius, 0.001, segments=6, color=color, smooth=smooth)


def make_object_from_bm(bm, obj_name, local_pos, shared_mat, parent=None):
    finalize_bmesh(bm)
    mesh = bpy.data.meshes.new(name=f"{obj_name}_mesh")
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
    mesh.materials.append(shared_mat)
    obj = bpy.data.objects.new(name=obj_name, object_data=mesh)
    obj.location = Vector(local_pos)
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def normalize_and_export(parts_bms, world_pivots, parents, sockets_world, mat_name, out_glb,
                         target_height, hover_m=0.0, recenter_xy="bbox"):
    """
    全部位をまとめて高さ=target_height、最下端=hover_m、XY中心揃えに厳密正規化して .glb に書き出す。
    parents: {child_name: parent_name}
    sockets_world: {socket_name: (x, y, z)}（正規化前の世界座標）
    """
    shared_mat = create_shared_material(mat_name)
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    for k, bm in parts_bms.items():
        p = Vector(world_pivots[k])
        for v in bm.verts:
            wx, wy, wz = v.co.x + p.x, v.co.y + p.y, v.co.z + p.z
            if wx < min_x: min_x = wx
            if wx > max_x: max_x = wx
            if wy < min_y: min_y = wy
            if wy > max_y: max_y = wy
            if wz < min_z: min_z = wz
            if wz > max_z: max_z = wz

    scale = target_height / max(1e-6, (max_z - min_z))
    if recenter_xy == "bbox":
        cx = 0.5 * (min_x + max_x)
        cy = 0.5 * (min_y + max_y)
    elif isinstance(recenter_xy, (tuple, list)):
        cx, cy = recenter_xy
    else:
        cx, cy = 0.0, 0.0

    def xform_pt(p):
        p = Vector(p)
        return Vector(((p.x - cx) * scale, (p.y - cy) * scale, (p.z - min_z) * scale + hover_m))

    scaled_pivots = {}
    for k, bm in parts_bms.items():
        scaled_pivots[k] = xform_pt(world_pivots[k])
        for v in bm.verts:
            v.co *= scale

    # 親→子の順にオブジェクト生成
    objs = {}
    total_tris = 0
    remaining = list(parts_bms.keys())
    while remaining:
        progressed = False
        for k in list(remaining):
            par_name = parents.get(k)
            if par_name is None or par_name in objs:
                par_obj = objs[par_name] if par_name else None
                local_p = scaled_pivots[k] - scaled_pivots[par_name] if par_name else scaled_pivots[k]
                o = make_object_from_bm(parts_bms[k], k, local_p, shared_mat, parent=par_obj)
                objs[k] = o
                total_tris += len(o.data.polygons)
                remaining.remove(k)
                progressed = True
        if not progressed:
            raise RuntimeError(f"Circular parent hierarchy in {remaining}")

    # ソケット
    for s_name, s_pos in sockets_world.items():
        empty = bpy.data.objects.new(name=s_name, object_data=None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.06
        if s_name == "ground":
            empty.location = Vector((0.0, 0.0, 0.0))
        else:
            empty.location = xform_pt(s_pos)
        bpy.context.collection.objects.link(empty)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_colors=True,
        export_attributes=True,
        export_normals=True,
        export_texcoords=False,
    )
    print(f"[EXPORT] {os.path.basename(out_glb)}: tris={total_tris}, height={target_height:.3f}m, hover={hover_m:.3f}m -> {out_glb}")
    return total_tris


def render_compare_views(glb_path, turnaround_path, compare_path, label_id):
    """
    書き出した .glb を Blender に読み戻し、5 視点
    （正面・左向き横・後ろ・ななめ前・ななめ後ろの上＝ゲームカメラ視点）を描画して、
    三面図と上下に並べた比較画像を保存する。
    """
    from PIL import Image, ImageDraw, ImageFont

    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 420
    scene.render.resolution_y = 420
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.72, 0.72, 0.72, 1.0)
    bg.inputs[1].default_value = 0.9

    for name, energy, rot in [
        ("Key", 2.3, (40, 15, -35)),
        ("Fill", 1.2, (55, 0, 145)),
    ]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()

    # バウンディングボックスから自動でカメラ中心・スケールを算出
    min_c = Vector((1e9, 1e9, 1e9))
    max_c = Vector((-1e9, -1e9, -1e9))
    for o in bpy.data.objects:
        if o.type == "MESH":
            for corner in o.bound_box:
                w = o.matrix_world @ Vector(corner)
                min_c.x = min(min_c.x, w.x); max_c.x = max(max_c.x, w.x)
                min_c.y = min(min_c.y, w.y); max_c.y = max(max_c.y, w.y)
                min_c.z = min(min_c.z, w.z); max_c.z = max(max_c.z, w.z)
    center = 0.5 * (min_c + max_c)
    span = max(max_c.x - min_c.x, max_c.y - min_c.y, max_c.z - min_c.z)
    dist = max(1.8, span * 3.0)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = span * 1.38
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    views = [
        ("Front (+Z)", center + Vector((0.0, -dist, 0.0))),
        ("Side (Left)", center + Vector((dist, 0.0, 0.0))),
        ("Back (-Z)", center + Vector((0.0, dist, 0.0))),
        ("3/4 Front", center + Vector((dist * 0.68, -dist * 0.72, dist * 0.35))),
        ("Back-Top (Cam)", center + Vector((dist * 0.42, dist * 0.78, dist * 0.52))),
    ]

    tmp_dir = f"/tmp/cmp_{label_id}"
    os.makedirs(tmp_dir, exist_ok=True)
    rendered = []
    for i, (lbl, pos) in enumerate(views):
        cam_obj.location = pos
        cam_obj.rotation_euler = (center - pos).to_track_quat("-Z", "Y").to_euler()
        p = os.path.join(tmp_dir, f"v{i}.png")
        scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        rendered.append((lbl, Image.open(p).convert("RGB")))

    W = 420 * 5  # 2100px
    bar_h = 42
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    except Exception:
        font = ImageFont.load_default()

    if turnaround_path and os.path.exists(turnaround_path):
        turn = Image.open(turnaround_path).convert("RGB")
        turn_h = int(turn.height * (W / turn.width))
        turn_resized = turn.resize((W, turn_h), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (W, bar_h + turn_h + bar_h + 420), (235, 235, 235))
        draw = ImageDraw.Draw(canvas)
        draw.text((16, 8), f"Concept Turnaround ({label_id})", fill=(40, 40, 40), font=font)
        canvas.paste(turn_resized, (0, bar_h))
        y2 = bar_h + turn_h
    else:
        canvas = Image.new("RGB", (W, bar_h + 420), (235, 235, 235))
        draw = ImageDraw.Draw(canvas)
        y2 = 0

    draw.text((16, y2 + 8), f"Exported GLB Re-imported 5 Views ({os.path.basename(glb_path)})", fill=(40, 40, 40), font=font)
    for idx, (lbl, im) in enumerate(rendered):
        x0 = idx * 420
        canvas.paste(im, (x0, y2 + bar_h))
        draw.rectangle([x0 + 6, y2 + bar_h + 6, x0 + 235, y2 + bar_h + 36], fill=(245, 245, 245))
        draw.text((x0 + 12, y2 + bar_h + 9), lbl, fill=(35, 35, 35), font=font)

    os.makedirs(os.path.dirname(compare_path), exist_ok=True)
    canvas.save(compare_path, "PNG", optimize=True)
    print(f"[COMPARE] Saved {compare_path} ({canvas.size})")
