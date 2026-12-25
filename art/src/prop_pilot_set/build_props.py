"""
小物のパイロット一式（prop_pilot_set）を造形して .glb に書き出す Blender スクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/prop_pilot_set/build_props.py

仕様:
  - 発注書: art/jobs/prop_pilot_set.yaml
  - 出力先: public/models/prop/<id>.glb（7 点）
  - 単位: 1 = 1m、glTF 書き出し時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面）
  - 色: テクスチャなし、頂点カラー（COLOR_0）、材質は 1 点につき 1 個
  - 原点: 地面に接する所の中心（min.z == 0、XY 中心 0）、回転・拡大縮小は適用ずみ
  - 乱数は種を固定し、何度実行しても同一のモデルを生成する
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector, Euler

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "models", "prop")
os.makedirs(OUT_DIR, exist_ok=True)


def hex_to_rgba(hex_str):
    # bmesh の loops.layers.color は「バイト色（sRGB で持つ）」の層。
    # ここには sRGB の値（色見本の 16 進そのまま）を書く。リニアへの変換は glTF の書き出しが 1 回だけ行う。
    # （2026-12-22 Claude: ここでリニアに直してから書くと変換が 2 回かかり、ゲームで色が暗く沈む。直した）
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_vcol_material(mat_name):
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
    color_layer = bm.loops.layers.color.get("Col")
    if color_layer is None:
        color_layer = bm.loops.layers.color.new("Col")
    rgba = hex_to_rgba(hex_color)
    for f in faces:
        for loop in f.loops:
            loop[color_layer] = rgba


def add_icosphere(bm, radius, subdivisions, center, scale=(1.0, 1.0, 1.0),
                  noise=0.0, rng=None, color="#888888", smooth=True,
                  top_color=None, top_thresh=0.45):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]

    for v in verts:
        p = v.co.copy()
        if noise > 0.0 and rng is not None:
            n_dir = p.normalized() if p.length > 1e-6 else Vector((0, 0, 1))
            w = (
                math.sin(n_dir.x * 3.1 + rng.uniform(-0.1, 0.1)) * 0.45
                + math.cos(n_dir.y * 2.7 + 0.5) * 0.35
                + math.sin(n_dir.z * 3.5 - 0.3) * 0.2
            )
            jitter = 1.0 + noise * (w * 0.5 + rng.uniform(-0.5, 0.5))
            p *= jitter
        v.co = Vector((
            p.x * scale[0] + center[0],
            p.y * scale[1] + center[1],
            p.z * scale[2] + center[2],
        ))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth

    if top_color is not None:
        top_faces = [f for f in faces if f.normal.z >= top_thresh]
        other_faces = [f for f in faces if f.normal.z < top_thresh]
        paint_faces(bm, other_faces, color)
        paint_faces(bm, top_faces, top_color)
    else:
        paint_faces(bm, faces, color)
    return verts, faces


def add_tapered_cylinder(bm, r_bottom, r_top, height, segments, matrix,
                         color="#8b5a2b", smooth=True, cap_bottom=True, cap_top=True):
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=r_bottom,
        radius2=r_top,
        depth=height,
    )
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    shift = Matrix.Translation((0.0, 0.0, height * 0.5))
    bmesh.ops.transform(bm, matrix=matrix @ shift, verts=verts)

    if not cap_bottom or not cap_top:
        to_del = []
        for f in faces:
            if len(f.verts) == segments:
                local_c = (matrix.inverted() @ f.calc_center_median())
                if not cap_bottom and local_c.z < height * 0.1:
                    to_del.append(f)
                elif not cap_top and local_c.z > height * 0.9:
                    to_del.append(f)
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="FACES_ONLY")
            faces = [f for f in faces if f.is_valid]

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_box(bm, size, matrix, color="#b8844f", smooth=False, face_colors=None):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    scale_m = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=matrix @ scale_m, verts=verts)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    if face_colors:
        for f in faces:
            n = f.normal
            if "front_-y" in face_colors and n.y < -0.7:
                paint_faces(bm, [f], face_colors["front_-y"])
            elif "back_+y" in face_colors and n.y > 0.7:
                paint_faces(bm, [f], face_colors["back_+y"])
            elif "top_+z" in face_colors and n.z > 0.7:
                paint_faces(bm, [f], face_colors["top_+z"])
    return verts, faces


def finalize_and_export(bm, prop_id, target_height, sockets=None):
    """
    - 三角化・法線の外向き統一
    - 高さ target_height に正規化（足もと Z=0、XY 中心 0）
    - 単一メッシュ・単一材質で GLB に書き出し
    """
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    cur_h = max_z - min_z
    scale = target_height / cur_h if cur_h > 1e-6 else 1.0
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    for v in bm.verts:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - min_z) * scale

    mesh = bpy.data.meshes.new(name=f"{prop_id}_mesh")
    bm.to_mesh(mesh)
    bm.free()

    # 頂点カラー属性をアクティブ・レンダリング対象に設定して COLOR_0 として書き出す
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0

    obj = bpy.data.objects.new(name=prop_id, object_data=mesh)
    bpy.context.collection.objects.link(obj)

    mat = create_vcol_material(f"{prop_id}_mat")
    mesh.materials.append(mat)

    if sockets:
        for s_name, (sx, sy, sz) in sockets.items():
            empty = bpy.data.objects.new(name=s_name, object_data=None)
            empty.empty_display_type = "PLAIN_AXES"
            empty.empty_display_size = 0.1
            empty.location = Vector((sx, sy, sz))
            bpy.context.collection.objects.link(empty)

    out_path = os.path.join(OUT_DIR, f"{prop_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_colors=True,
        export_attributes=True,
        export_normals=True,
        export_texcoords=False,
    )
    tri_count = len(mesh.polygons)
    print(f"[EXPORT] {prop_id}: tris={tri_count}, vcols={len(mesh.color_attributes)}, height={target_height:.2f}m -> {out_path}")


# ───────────────────────── 1. prop_tree_round (丸い木 4.0m, <=800 tris) ─────────────────────────
def build_tree_round():
    reset_scene()
    rng = random.Random(101)
    bm = new_bmesh()

    # 幹: 1 本のなめらかなテーパー幹（継ぎ目なし）＋左右の小さな枝
    add_tapered_cylinder(bm, 0.36, 0.17, 2.35, 10, Matrix.Translation((0.0, 0.0, 0.0)), color="#8c5c38", smooth=True)
    m_br1 = Matrix.Translation((-0.05, 0.0, 1.85)) @ Euler((0.0, -0.55, 0.2)).to_matrix().to_4x4()
    add_tapered_cylinder(bm, 0.13, 0.08, 0.75, 6, m_br1, color="#8c5c38", smooth=True)
    m_br2 = Matrix.Translation((0.05, 0.0, 1.75)) @ Euler((0.15, 0.58, -0.3)).to_matrix().to_4x4()
    add_tapered_cylinder(bm, 0.12, 0.07, 0.70, 6, m_br2, color="#8c5c38", smooth=True)

    # 丸い葉のかたまり 3 個（深い緑 #4d8a3f と明るい緑 #7ec252 の 2 色）
    add_icosphere(bm, radius=1.08, subdivisions=2, center=(0.0, 0.05, 3.05),
                  scale=(1.08, 1.02, 0.92), noise=0.06, rng=rng, color="#7ec252", smooth=True)
    add_icosphere(bm, radius=0.88, subdivisions=2, center=(-0.78, -0.18, 2.42),
                  scale=(1.05, 1.0, 0.88), noise=0.06, rng=rng, color="#4d8a3f", smooth=True)
    add_icosphere(bm, radius=0.84, subdivisions=2, center=(0.74, 0.22, 2.38),
                  scale=(1.04, 1.0, 0.86), noise=0.06, rng=rng, color="#4d8a3f", smooth=True)

    finalize_and_export(bm, "prop_tree_round", target_height=4.0)


# ───────────────────────── 2. prop_tree_pine (とがった木 5.5m, <=800 tris) ─────────────────────────
def build_tree_pine():
    reset_scene()
    rng = random.Random(202)
    bm = new_bmesh()

    # 根張り付きの幹（下部が太く自然なシルエット）
    add_tapered_cylinder(bm, 0.44, 0.28, 0.55, 10, Matrix.Translation((0.0, 0.0, 0.0)), color="#5e3b24", smooth=True)
    add_tapered_cylinder(bm, 0.28, 0.14, 1.95, 10, Matrix.Translation((0.0, 0.0, 0.45)), color="#7a4f30", smooth=True)
    # 露出する根 4 本
    for i in range(4):
        ang = i * math.pi * 0.5 + 0.35
        rm = Matrix.Translation((math.cos(ang) * 0.18, math.sin(ang) * 0.18, 0.06)) @ Euler((0.0, 0.92, ang)).to_matrix().to_4x4()
        add_tapered_cylinder(bm, 0.12, 0.04, 0.52, 6, rm, color="#563520", smooth=True)

    # 4 段のスカラップ（波打ち）樹冠＋先端の明るい層
    tiers = [
        (1.10, 1.62, 0.32, 1.60, "#245c49", "#347e63"),
        (2.15, 1.38, 0.26, 1.50, "#2c6d56", "#3f9475"),
        (3.15, 1.08, 0.20, 1.40, "#358064", "#4ba885"),
        (4.05, 0.76, 0.00, 1.45, "#429676", "#62c09a"),
    ]
    segs = 14
    for idx, (zb, rb, rt, h, col_lo, col_hi) in enumerate(tiers):
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=rb, radius2=rt, depth=h,
        )
        verts = ret["verts"]
        vset = set(verts)
        faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
        rot_z = idx * (math.pi / segs)
        for v in verts:
            if v.co.z < 0.0:
                ang = math.atan2(v.co.y, v.co.x)
                wave = 1.0 + 0.11 * math.sin(ang * 7.0 + idx * 1.2) + rng.uniform(-0.025, 0.025)
                v.co.x *= wave
                v.co.y *= wave
                v.co.z -= 0.08 * (0.5 + 0.5 * math.sin(ang * 7.0 + idx * 1.2))
            x, y = v.co.x, v.co.y
            v.co.x = x * math.cos(rot_z) - y * math.sin(rot_z)
            v.co.y = x * math.sin(rot_z) + y * math.cos(rot_z)
            v.co.z += zb + h * 0.5
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        for f in faces:
            f.smooth = False
            if f.normal.z < -0.35:
                paint_faces(bm, [f], "#1b4436")
            elif f.calc_center_median().z > zb + h * 0.45:
                paint_faces(bm, [f], col_hi)
            else:
                paint_faces(bm, [f], col_lo)

    finalize_and_export(bm, "prop_tree_pine", target_height=5.5)


# ───────────────────────── 3. prop_rock_small (小さな岩 0.6m, <=300 tris) ─────────────────────────
def build_rock_small():
    reset_scene()
    rng = random.Random(303)
    bm = new_bmesh()

    # 角を落としたひざ下くらいの岩（フラット、上面だけ少し明るい灰色）
    verts, _ = add_icosphere(
        bm, radius=0.45, subdivisions=2, center=(0.0, 0.0, 0.25),
        scale=(1.22, 1.05, 0.78), noise=0.14, rng=rng,
        color="#7b8087", smooth=False, top_color="#a3a8ae", top_thresh=0.48,
    )
    # 地面に安定して座るように底面を平らにカット
    for v in verts:
        if v.co.z < 0.0:
            v.co.z = 0.0

    finalize_and_export(bm, "prop_rock_small", target_height=0.6)


# ───────────────────────── 4. prop_rock_large (大きな岩 1.8m, <=500 tris) ─────────────────────────
def build_rock_large():
    reset_scene()
    rng = random.Random(404)
    bm = new_bmesh()

    # 3 個の岩が重なった大きな岩。片側（+X 寄り上面）に苔の緑 (#739c3c)
    rocks = [
        # (radius, center, scale, noise)
        (0.95, (-0.10, 0.05, 0.85), (1.10, 0.95, 1.05), 0.14),
        (0.72, (0.68, -0.22, 0.52), (1.05, 1.10, 0.82), 0.15),
        (0.60, (-0.65, -0.35, 0.40), (1.00, 0.90, 0.78), 0.14),
    ]
    for rad, ctr, scl, ns in rocks:
        add_icosphere(
            bm, radius=rad, subdivisions=2, center=ctr, scale=scl,
            noise=ns, rng=rng, color="#737880", smooth=False,
            top_color="#9ba0a7", top_thresh=0.52,
        )

    # 底面を接地させる
    for v in bm.verts:
        if v.co.z < 0.0:
            v.co.z = 0.0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # 片側（+X 側の上向き斜面）に苔の緑を塗る
    moss_faces = [
        f for f in bm.faces
        if f.calc_center_median().x > 0.12 and f.normal.z > 0.28 and f.calc_center_median().z > 0.35
    ]
    paint_faces(bm, moss_faces, "#759c36")

    finalize_and_export(bm, "prop_rock_large", target_height=1.8)


# ───────────────────────── 5. prop_grass_tuft (草むら 0.5m, <=64 tris) ─────────────────────────
def build_grass_tuft():
    reset_scene()
    rng = random.Random(505)
    bm = new_bmesh()

    # 6 枚の葉。1 枚あたり 2 段折れ曲がりの厚み付き三角柱（頂点 7 個、三角形 10 枚 -> 6 枚で 60 三角形 <= 64）
    # どの角度から見ても立体で、裏返りゼロ！
    num_blades = 6
    base_colors = ["#58993b", "#68ad44", "#7ec44e"]

    for i in range(num_blades):
        ang = (2.0 * math.pi * i / num_blades) + rng.uniform(-0.18, 0.18)
        h = 0.42 + rng.uniform(0.0, 0.12)
        if i == 0:
            h = 0.52  # 最高点を決めて高さを安定させる
        lean = 0.18 + rng.uniform(0.02, 0.10)
        w0 = 0.055  # 根元の幅
        d0 = 0.025  # 根元の厚み
        w1 = 0.040
        d1 = 0.016

        # 葉のローカル座標（+Y 方向へ外側にしなる）
        pts_local = [
            # 根元三角形 (z=0)
            Vector((-w0, 0.0, 0.0)),
            Vector((w0, 0.0, 0.0)),
            Vector((0.0, d0, 0.0)),
            # 中間三角形 (z=0.55*h)
            Vector((-w1, lean * 0.45, h * 0.55)),
            Vector((w1, lean * 0.45, h * 0.55)),
            Vector((0.0, lean * 0.45 + d1, h * 0.55)),
            # 先端 (z=h)
            Vector((0.0, lean, h)),
        ]

        rot = Matrix.Rotation(ang, 4, "Z")
        offset = Vector((math.cos(ang + math.pi / 2) * 0.04, math.sin(ang + math.pi / 2) * 0.04, 0.0))
        vs = [bm.verts.new(rot @ p + offset) for p in pts_local]

        # 下段 3 側面（各四角形 = 2 tris -> 6 tris）+ 上段 3 側面（3 tris）= 9 tris / 葉
        # 6 枚 * 9 tris = 54 tris (<= 64!)
        f_low = [
            bm.faces.new((vs[0], vs[1], vs[4], vs[3])),
            bm.faces.new((vs[1], vs[2], vs[5], vs[4])),
            bm.faces.new((vs[2], vs[0], vs[3], vs[5])),
        ]
        f_top = [
            bm.faces.new((vs[3], vs[4], vs[6])),
            bm.faces.new((vs[4], vs[5], vs[6])),
            bm.faces.new((vs[5], vs[3], vs[6])),
        ]
        all_f = f_low + f_top
        bmesh.ops.recalc_face_normals(bm, faces=all_f)
        for f in all_f:
            f.smooth = False
        paint_faces(bm, f_low, base_colors[0])
        paint_faces(bm, f_top, base_colors[1 + (i % 2)])

    finalize_and_export(bm, "prop_grass_tuft", target_height=0.5)


# ───────────────────────── 6. prop_signboard (看板 1.2m, <=300 tris) ─────────────────────────
def build_signboard():
    reset_scene()
    bm = new_bmesh()

    # Blender の -Y が glTF の正面 (+Z) になる！
    # 木の杭（中央の太い柱、少し面取り感ある 8 角柱）
    add_tapered_cylinder(
        bm, 0.075, 0.068, 1.20, 8,
        Matrix.Translation((0.0, 0.03, 0.0)),
        color="#784f30", smooth=False,
    )
    # 根元の小さな支え石/土台ブロック（安定感）
    add_tapered_cylinder(
        bm, 0.13, 0.10, 0.10, 8,
        Matrix.Translation((0.0, 0.03, 0.0)),
        color="#644127", smooth=False,
    )
    # 杭のてっぺんキャップ
    add_tapered_cylinder(
        bm, 0.072, 0.045, 0.05, 8,
        Matrix.Translation((0.0, 0.03, 1.15)),
        color="#644127", smooth=False,
    )

    # 横長の看板板（表が正面 -Y -> glTF +Z）
    # 外枠の板（濃い木色）
    add_box(
        bm, size=(0.92, 0.06, 0.52),
        matrix=Matrix.Translation((0.0, -0.02, 0.86)),
        color="#8f5d38", smooth=False,
        face_colors={"front_-y": "#9e6b43", "top_+z": "#a87349"},
    )
    # 表側（-Y 面）の明るい表示パネル（文字なし、ゲーム側でテキストを出す領域）
    add_box(
        bm, size=(0.82, 0.02, 0.42),
        matrix=Matrix.Translation((0.0, -0.055, 0.86)),
        color="#e6cfa3", smooth=False,
        face_colors={"front_-y": "#f2dfb8"},
    )
    # 釘の頭（2 本、表から打った表現）
    for nx in (-0.34, 0.34):
        for nz in (0.72, 1.00):
            add_box(
                bm, size=(0.032, 0.018, 0.032),
                matrix=Matrix.Translation((nx, -0.066, nz)),
                color="#55585e", smooth=False,
            )

    finalize_and_export(bm, "prop_signboard", target_height=1.2)


# ───────────────────────── 7. prop_campfire (たき火 0.4m, <=600 tris, sockets=[fx]) ─────────────────────────
def build_campfire():
    reset_scene()
    rng = random.Random(707)
    bm = new_bmesh()

    # 中心の灰・炭の床（薄い円盤）
    add_tapered_cylinder(
        bm, 0.34, 0.30, 0.04, 10,
        Matrix.Translation((0.0, 0.0, 0.0)),
        color="#47464a", smooth=False,
    )

    # 石を輪に 9 個並べる（各 20 tris 程度の subdivisions=1 イコ球 -> 9*20 = 180 tris）
    num_stones = 9
    ring_r = 0.40
    for i in range(num_stones):
        ang = 2.0 * math.pi * i / num_stones + rng.uniform(-0.08, 0.08)
        sx = math.cos(ang) * ring_r
        sy = math.sin(ang) * ring_r
        rad = 0.115 + rng.uniform(-0.015, 0.018)
        scl = (1.15, 0.95, 0.72 + rng.uniform(-0.08, 0.12))
        verts, _ = add_icosphere(
            bm, radius=rad, subdivisions=1, center=(sx, sy, rad * scl[2] * 0.75),
            scale=scl, noise=0.12, rng=rng,
            color="#757980", smooth=False, top_color="#989ca3", top_thresh=0.45,
        )
        for v in verts:
            if v.co.z < 0.0:
                v.co.z = 0.0

    # まん中に薪を 5 本組む（外側の根元から中心上方へ収束するテント状に交差）
    num_logs = 5
    for i in range(num_logs):
        ang = 2.0 * math.pi * i / num_logs + 0.25
        r_base = 0.27
        base_pt = Vector((math.cos(ang) * r_base, math.sin(ang) * r_base, 0.03))
        # 中心の上方（わずかにずらして自然に交差させる）
        apex_ang = ang + 0.35
        apex_pt = Vector((math.cos(apex_ang) * 0.03, math.sin(apex_ang) * 0.03, 0.40 + rng.uniform(-0.02, 0.02)))
        vec = apex_pt - base_pt
        log_len = vec.length
        quat = vec.normalized().to_track_quat("Z", "Y")
        mat_log = Matrix.Translation(base_pt) @ quat.to_matrix().to_4x4()

        verts, faces = add_tapered_cylinder(
            bm, 0.052, 0.042, log_len, 6, mat_log,
            color="#8f5d38", smooth=True,
        )
        # 薪の先端（中心側の上部）を焦げた炭色に塗る
        char_faces = [f for f in faces if f.calc_center_median().z > 0.23]
        paint_faces(bm, char_faces, "#3d3330")

    # 炎と煙を出す目印 fx（薪のまん中の少し上: Blender Z=0.28 -> glTF Y=0.28）
    finalize_and_export(bm, "prop_campfire", target_height=0.4, sockets={"fx": (0.0, 0.0, 0.28)})


# ───────────────────────── LOD 1. prop_tree_round_lod (4.0m, <=90 tris) ─────────────────────────
def build_tree_round_lod():
    reset_scene()
    rng = random.Random(101)
    bm = new_bmesh()

    # 5 角形の幹（ふたなし 10 tris）
    add_tapered_cylinder(
        bm, 0.36, 0.17, 2.35, 5, Matrix.Translation((0.0, 0.0, 0.0)),
        color="#8c5c38", smooth=True, cap_bottom=False, cap_top=False,
    )

    # 細分割なしの多面体 3 個（各 20 tris × 3 = 60 tris -> 合計 70 tris <= 90）
    add_icosphere(bm, radius=1.08, subdivisions=1, center=(0.0, 0.05, 3.05),
                  scale=(1.08, 1.02, 0.92), noise=0.05, rng=rng, color="#7ec252", smooth=True)
    add_icosphere(bm, radius=0.88, subdivisions=1, center=(-0.78, -0.18, 2.42),
                  scale=(1.05, 1.0, 0.88), noise=0.05, rng=rng, color="#4d8a3f", smooth=True)
    add_icosphere(bm, radius=0.84, subdivisions=1, center=(0.74, 0.22, 2.38),
                  scale=(1.04, 1.0, 0.86), noise=0.05, rng=rng, color="#4d8a3f", smooth=True)

    finalize_and_export(bm, "prop_tree_round_lod", target_height=4.0)


# ───────────────────────── LOD 2. prop_tree_pine_lod (5.5m, <=60 tris) ─────────────────────────
def build_tree_pine_lod():
    reset_scene()
    rng = random.Random(202)
    bm = new_bmesh()

    # 5 角形の幹（ふたなし 10 tris）
    add_tapered_cylinder(
        bm, 0.30, 0.16, 2.0, 5, Matrix.Translation((0.0, 0.0, 0.0)),
        color="#7a4f30", smooth=True, cap_bottom=False, cap_top=False,
    )

    # 6 角形の円すい 3 段（底のふたなし: 下 2 段 12×2 + 上段 6 = 30 tris -> 合計 40 tris <= 60）
    tiers = [
        (1.25, 1.55, 0.28, 1.85, "#2f755e"),
        (2.45, 1.25, 0.22, 1.75, "#3a8c70"),
        (3.60, 0.92, 0.00, 1.90, "#49a384"),
    ]
    segs = 6
    for idx, (zb, rb, rt, h, col) in enumerate(tiers):
        ret = bmesh.ops.create_cone(
            bm, cap_ends=False, cap_tris=False, segments=segs,
            radius1=rb, radius2=rt, depth=h,
        )
        verts = ret["verts"]
        vset = set(verts)
        faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
        rot_z = idx * (math.pi / segs)
        for v in verts:
            if v.co.z < 0.0:
                ang = math.atan2(v.co.y, v.co.x)
                r_jit = 1.0 + 0.05 * math.sin(ang * 3.0 + idx) + rng.uniform(-0.02, 0.02)
                v.co.x *= r_jit
                v.co.y *= r_jit
            x, y = v.co.x, v.co.y
            v.co.x = x * math.cos(rot_z) - y * math.sin(rot_z)
            v.co.y = x * math.sin(rot_z) + y * math.cos(rot_z)
            v.co.z += zb + h * 0.5
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        for f in faces:
            f.smooth = True
        paint_faces(bm, faces, col)

    finalize_and_export(bm, "prop_tree_pine_lod", target_height=5.5)


# ───────────────────────── LOD 3. prop_rock_large_lod (1.8m, <=60 tris) ─────────────────────────
def build_rock_large_lod():
    reset_scene()
    rng = random.Random(404)
    bm = new_bmesh()

    # 岩 2 個の重なり（細分割なし 各 20 tris × 2 = 40 tris <= 60）。幅・高さ・苔を近景とそろえる
    rocks = [
        (0.98, (-0.18, 0.04, 0.85), (1.20, 1.00, 1.04), 0.10),
        (0.74, (0.68, -0.22, 0.52), (1.08, 1.12, 0.84), 0.10),
    ]
    for rad, ctr, scl, ns in rocks:
        add_icosphere(
            bm, radius=rad, subdivisions=1, center=ctr, scale=scl,
            noise=ns, rng=rng, color="#737880", smooth=False,
            top_color="#9ba0a7", top_thresh=0.52,
        )

    for v in bm.verts:
        if v.co.z < 0.0:
            v.co.z = 0.0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    moss_faces = [
        f for f in bm.faces
        if f.calc_center_median().x > 0.12 and f.normal.z > 0.22 and f.calc_center_median().z > 0.30
    ]
    paint_faces(bm, moss_faces, "#759c36")

    finalize_and_export(bm, "prop_rock_large_lod", target_height=1.8)


if __name__ == "__main__":
    build_tree_round()
    build_tree_pine()
    build_rock_small()
    build_rock_large()
    build_grass_tuft()
    build_signboard()
    build_campfire()
    build_tree_round_lod()
    build_tree_pine_lod()
    build_rock_large_lod()
    print("All 7 pilot props and 3 LOD props built successfully.")
