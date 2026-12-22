"""
フィールドの小物 2（prop_field_set2、12 点）を造形して .glb に書き出す Blender スクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/prop_field_set2/build_props2.py
  blender --background --python art/src/prop_field_set2/build_props2.py -- --preview

仕様:
  - 発注書: art/jobs/prop_field_set2.yaml
  - 出力先: public/models/prop/<id>.glb（12 点）
  - 単位: 1 = 1m、glTF 書き出し時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面）
  - 色: 頂点カラー（COLOR_0、バイト層に sRGB 値を直接記載）、材質は 1 点につき 1 個
  - 原点: 地面（ハスの葉は水面）に接する所の中心、回転・拡大縮小は適用ずみ
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_DIR = os.path.join(REPO_ROOT, "public", "models", "prop")
PREVIEW_PNG = os.path.join(REPO_ROOT, "art", "src", "prop_field_set2", "prop_field_set2_preview.png")
os.makedirs(OUT_DIR, exist_ok=True)

# 共通パレット（prop_pilot_set に合わせて統一）
COL_LEAF_LIGHT = "#7ec252"
COL_LEAF_DARK = "#4d8a3f"
COL_GRASS_A = "#58993b"
COL_GRASS_B = "#68ad44"
COL_GRASS_C = "#7ec44e"
COL_MOSS = "#759c36"
COL_WOOD = "#8c5c38"
COL_WOOD_DARK = "#6b4226"
COL_WOOD_CUT = "#e0c092"
COL_PLANK = "#b58350"
COL_WHITE = "#f8f7f2"
COL_YELLOW = "#f7c948"
COL_RED = "#e84a36"
COL_TENT_CLOTH = "#f2ead3"
COL_TENT_TRIM = "#df4d36"
COL_TENT_DARK = "#3a2c38"
COL_MUSH_RED = "#e04638"
COL_MUSH_STEM = "#f0e4c8"
COL_REED_HEAD = "#7a4728"
COL_LILY = "#5aa148"
COL_LILY_BUD = "#f295a8"
COL_ROOF = "#5a4238"
COL_LANTERN_FIRE = "#f8e27c"
COL_STONE = "#7b8087"


def add_pyramid_blade(bm, p_base, p_tip, w_base, color, smooth=False):
    """底面三角形＋先端の 4 三角形閉立体（茎・草・葉・花びら・きのこ点など超軽量用）。"""
    p0 = Vector(p_base)
    p1 = Vector(p_tip)
    vec = p1 - p0
    length = vec.length
    if length < 1e-6:
        return []
    d = vec.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()
    b_vs = []
    for k in range(3):
        ang = 2.0 * math.pi * k / 3.0
        b_vs.append(bm.verts.new(p0 + (u * math.cos(ang) + v * math.sin(ang)) * w_base))
    vt = bm.verts.new(p1)
    fs = [
        bm.faces.new((b_vs[0], b_vs[1], vt)),
        bm.faces.new((b_vs[1], b_vs[2], vt)),
        bm.faces.new((b_vs[2], b_vs[0], vt)),
        bm.faces.new((b_vs[2], b_vs[1], b_vs[0])),
    ]
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    for f in fs:
        f.smooth = smooth
    ac.paint_faces(bm, fs, color)
    return fs


def add_octahedron(bm, center, radii, color, smooth=False, rot_mat=None):
    """8 三角形の閉八面体（花・つぼみ・灯火コア用）。"""
    c = Vector(center)
    rx, ry, rz = radii if isinstance(radii, (tuple, list)) else (radii, radii, radii)
    pts = [
        Vector((rx, 0, 0)), Vector((0, ry, 0)), Vector((-rx, 0, 0)), Vector((0, -ry, 0)),
        Vector((0, 0, rz)), Vector((0, 0, -rz)),
    ]
    if rot_mat is not None:
        pts = [rot_mat @ p for p in pts]
    vs = [bm.verts.new(c + p) for p in pts]
    fs = [
        bm.faces.new((vs[0], vs[1], vs[4])),
        bm.faces.new((vs[1], vs[2], vs[4])),
        bm.faces.new((vs[2], vs[3], vs[4])),
        bm.faces.new((vs[3], vs[0], vs[4])),
        bm.faces.new((vs[1], vs[0], vs[5])),
        bm.faces.new((vs[2], vs[1], vs[5])),
        bm.faces.new((vs[3], vs[2], vs[5])),
        bm.faces.new((vs[0], vs[3], vs[5])),
    ]
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    for f in fs:
        f.smooth = smooth
    ac.paint_faces(bm, fs, color)
    return fs


def add_4_cup(bm, center, radii, color, smooth=False, rot_mat=None):
    """6 三角形の四角錐（上を平らにした花冠用：逆さ四角錐で上が開いた形）。"""
    c = Vector(center)
    rx, ry, rz = radii
    pts = [
        Vector((rx, 0, rz * 0.45)),
        Vector((0, ry, rz * 0.45)),
        Vector((-rx, 0, rz * 0.45)),
        Vector((0, -ry, rz * 0.45)),
        Vector((0, 0, -rz * 0.55)),
    ]
    if rot_mat is not None:
        pts = [rot_mat @ p for p in pts]
    vs = [bm.verts.new(c + p) for p in pts]
    fs = [
        bm.faces.new((vs[0], vs[1], vs[2], vs[3])),  # 2 tris
        bm.faces.new((vs[1], vs[0], vs[4])),
        bm.faces.new((vs[2], vs[1], vs[4])),
        bm.faces.new((vs[3], vs[2], vs[4])),
        bm.faces.new((vs[0], vs[3], vs[4])),
    ]
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    for f in fs:
        f.smooth = smooth
    ac.paint_faces(bm, fs, color)
    return fs


def export_prop(bm, prop_id, target_height, sockets_world=None, recenter_xy="bbox"):
    """単一メッシュ小物を正規化して public/models/prop/<prop_id>.glb に書き出す。"""
    ac.finalize_bmesh(bm)
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    for v in bm.verts:
        min_x = min(min_x, v.co.x); max_x = max(max_x, v.co.x)
        min_y = min(min_y, v.co.y); max_y = max(max_y, v.co.y)
        min_z = min(min_z, v.co.z); max_z = max(max_z, v.co.z)

    scale = target_height / max(1e-6, (max_z - min_z))
    if recenter_xy == "bbox":
        cx = 0.5 * (min_x + max_x)
        cy = 0.5 * (min_y + max_y)
    elif isinstance(recenter_xy, (tuple, list)):
        cx, cy = recenter_xy
    else:
        cx, cy = 0.0, 0.0

    for v in bm.verts:
        v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - min_z) * scale))

    mesh = bpy.data.meshes.new(name=f"{prop_id}_mesh")
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0

    mat = ac.create_shared_material(f"{prop_id}_mat")
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name=prop_id, object_data=mesh)
    bpy.context.collection.objects.link(obj)

    if sockets_world:
        for s_name, (sx, sy, sz) in sockets_world.items():
            empty = bpy.data.objects.new(name=s_name, object_data=None)
            empty.empty_display_type = "PLAIN_AXES"
            empty.empty_display_size = 0.1
            empty.location = Vector(((sx - cx) * scale, (sy - cy) * scale, (sz - min_z) * scale))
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
    print(f"[EXPORT] {prop_id}: tris={len(mesh.polygons)}, height={target_height:.3f}m -> {out_path}")


# ───────────────────────── 1. prop_bush（しげみ 0.9m, <=160 tris） ─────────────────────────
def build_bush():
    ac.reset_scene()
    rng = random.Random(201)
    bm = ac.new_bmesh()
    # 丸い葉のかたまり 3 個（prop_tree_round と同じ 2 色 #7ec252 / #4d8a3f、計 126 tris）
    clumps = [
        ((0.00, 0.04, 0.48), (0.48, 0.44, 0.42), COL_LEAF_LIGHT),
        ((-0.38, -0.10, 0.34), (0.36, 0.34, 0.34), COL_LEAF_DARK),
        ((0.36, -0.06, 0.32), (0.35, 0.33, 0.32), COL_LEAF_DARK),
    ]
    for ctr, rads, col in clumps:
        verts, _ = ac.add_ellipsoid(bm, ctr, rads, u_seg=7, v_seg=4, color=col, smooth=True)
        for v in verts:
            v.co += Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), rng.uniform(-0.015, 0.015)))
            if v.co.z < 0.0:
                v.co.z = 0.0
    export_prop(bm, "prop_bush", target_height=0.90)


# ───────────────────────── 2 & 3. prop_flower_white / prop_flower_red ─────────────────────────
def build_flower_clump(prop_id, target_height, petal_color, seed):
    ac.reset_scene()
    rng = random.Random(seed)
    bm = ac.new_bmesh()
    # 3 輪の花（細い茎＋花冠＋黄芯）＋根もとから外へ開く 3 枚の葉（計 54 tris <= 60）
    for i in range(3):
        ang = (2.0 * math.pi * i / 3.0) + rng.uniform(-0.18, 0.18)
        h = target_height * (0.98 if i == 0 else rng.uniform(0.76, 0.90))
        lean = 0.11 + rng.uniform(0.01, 0.04)
        tip = Vector((math.cos(ang) * lean, math.sin(ang) * lean, h - 0.025))
        base = Vector((math.cos(ang) * 0.018, math.sin(ang) * 0.018, 0.0))
        add_pyramid_blade(bm, base, tip, 0.014, COL_GRASS_B, smooth=False)
        # 花冠（6 tris）＋黄芯（4 tris）
        rot_f = Euler((math.sin(ang) * 0.25, -math.cos(ang) * 0.25, ang)).to_matrix()
        add_4_cup(bm, tip + Vector((0, 0, 0.010)), (0.068, 0.068, 0.036), petal_color, smooth=False, rot_mat=rot_f)
        add_pyramid_blade(bm, tip + Vector((0, 0, 0.018)), tip + Vector((0, 0, 0.045)), 0.024, COL_YELLOW, smooth=False)

    for i in range(3):
        ang = (2.0 * math.pi * (i + 0.5) / 3.0) + rng.uniform(-0.15, 0.15)
        leaf_tip = Vector((math.cos(ang) * 0.16, math.sin(ang) * 0.16, target_height * 0.42))
        add_pyramid_blade(bm, (0.0, 0.0, 0.0), leaf_tip, 0.030, COL_GRASS_A if i % 2 == 0 else COL_GRASS_C, smooth=False)

    export_prop(bm, prop_id, target_height=target_height)


# ───────────────────────── 4. prop_stump（切り株 0.5m, <=120 tris） ─────────────────────────
def build_stump():
    ac.reset_scene()
    rng = random.Random(204)
    bm = ac.new_bmesh()
    # 太い切り株本体（8 角柱）
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.36, radius2=0.30, depth=0.50)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for v in verts:
        v.co.z += 0.25
        if v.co.z > 0.45:
            v.co.z += rng.uniform(-0.012, 0.012)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        if f.normal.z > 0.7:
            f.smooth = False
            ac.paint_faces(bm, [f], COL_WOOD_CUT)
        else:
            f.smooth = True
            ac.paint_faces(bm, [f], COL_WOOD)

    # 地面に張り出す 4 本の根（各 10 tris 程度）
    for i in range(4):
        ang = (2.0 * math.pi * i / 4.0) + rng.uniform(-0.22, 0.22)
        p0 = Vector((math.cos(ang) * 0.24, math.sin(ang) * 0.24, 0.16))
        p1 = Vector((math.cos(ang) * 0.54, math.sin(ang) * 0.54, 0.03))
        rv, _ = ac.add_cone_cyl(bm, p0, p1, 0.11, 0.035, segments=5, color=COL_WOOD_DARK, smooth=True)
        for v in rv:
            if v.co.z < 0.0:
                v.co.z = 0.0

    export_prop(bm, "prop_stump", target_height=0.50)


# ───────────────────────── 5. prop_log（たおれた丸太 0.5m・長さ 2.2m(X), <=160 tris） ─────────────────────────
def build_log():
    ac.reset_scene()
    rng = random.Random(205)
    bm = ac.new_bmesh()
    # 横だおしの太い丸太（長さ 2.2m が X 軸、高さ 0.50m）
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=9, radius1=0.25, radius2=0.23, depth=2.20)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    rot_x = Matrix.Rotation(math.radians(90.0), 4, "Y")
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0.0, 0.0, 0.24)) @ rot_x, verts=verts)
    for v in verts:
        if v.co.z < 0.0:
            v.co.z = 0.0
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        c = f.calc_center_median()
        if abs(f.normal.x) > 0.7:
            f.smooth = False
            ac.paint_faces(bm, [f], COL_WOOD_CUT)
        elif c.x > 0.35 and f.normal.z > 0.25:
            f.smooth = True
            ac.paint_faces(bm, [f], COL_MOSS)
        else:
            f.smooth = True
            ac.paint_faces(bm, [f], COL_WOOD)

    # 片はし（+X 側）の立体苔かぶり（2 個の低ポリ塊）
    ac.add_icosphere(bm, (0.68, 0.02, 0.42), (0.34, 0.22, 0.08), subdivisions=1, noise=0.10, rng=rng, color=COL_MOSS, smooth=False)
    ac.add_icosphere(bm, (0.38, -0.06, 0.40), (0.22, 0.16, 0.07), subdivisions=1, noise=0.10, rng=rng, color=COL_LEAF_LIGHT, smooth=False)

    # 短い枝のあと 1 つ（-X 側寄り）
    bv, bf = ac.add_cone_cyl(bm, (-0.38, -0.06, 0.34), (-0.55, -0.18, 0.50), 0.095, 0.065, segments=6, color=COL_WOOD_DARK, smooth=True)
    for f in bf:
        if f.normal.z > 0.65:
            f.smooth = False
            ac.paint_faces(bm, [f], COL_WOOD_CUT)

    export_prop(bm, "prop_log", target_height=0.50)


# ───────────────────────── 6. prop_fence（木の柵 1.0m・幅 2.0m(X), <=160 tris） ─────────────────────────
def build_fence():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 幅 2.0m（x = -1.0 .. +1.0）。つなげて並べられるよう右端には杭を置かず、左端 (-0.94) と中央 (0.06) に杭 2 本
    for px in (-0.94, 0.06):
        ac.add_box(bm, (px, 0.0, 0.47), (0.11, 0.11, 0.94), color=COL_WOOD, smooth=False)
        # 杭のてっぺん（少しとがった面取り）
        ac.add_cone_cyl(bm, (px, 0.0, 0.94), (px, 0.0, 1.00), 0.075, 0.025, segments=4, color=COL_WOOD_DARK, smooth=False)

    # 横木 2 本（幅ちょうど 2.00m、x = -1.00 .. +1.00）
    ac.add_box(bm, (0.0, -0.06, 0.72), (2.00, 0.045, 0.11), color=COL_PLANK, smooth=False)
    ac.add_box(bm, (0.0, -0.06, 0.34), (2.00, 0.045, 0.11), color=COL_PLANK, smooth=False)

    export_prop(bm, "prop_fence", target_height=1.00, recenter_xy=(0.0, 0.0))


# ───────────────────────── 7. prop_tent（テント 1.9m, <=300 tris） ─────────────────────────
def build_tent():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 三角の小さな A フレームテント（正面 +Z = Blender -Y）
    W = 0.95   # 半幅
    L = 1.05   # 半奥行
    H = 1.82   # 棟の高さ
    T = 0.045  # 布の厚み

    def add_slab(p0, p1, p2, p3, thick, color):
        """4 頂点の布パネルに厚みを持たせた閉直方体（12 tris）。"""
        v0, v1, v2, v3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
        n = (v1 - v0).cross(v3 - v0).normalized()
        pts_a = [v0, v1, v2, v3]
        pts_b = [p - n * thick for p in pts_a]
        va = [bm.verts.new(p) for p in pts_a]
        vb = [bm.verts.new(p) for p in pts_b]
        fs = [
            bm.faces.new((va[0], va[1], va[2], va[3])),
            bm.faces.new((vb[3], vb[2], vb[1], vb[0])),
            bm.faces.new((va[0], vb[0], vb[1], va[1])),
            bm.faces.new((va[1], vb[1], vb[2], va[2])),
            bm.faces.new((va[2], vb[2], vb[3], va[3])),
            bm.faces.new((va[3], vb[3], vb[0], va[0])),
        ]
        bmesh.ops.recalc_face_normals(bm, faces=fs)
        for f in fs:
            f.smooth = False
        ac.paint_faces(bm, fs, color)

    def add_tri_slab(p0, p1, p2, thick, color):
        v0, v1, v2 = Vector(p0), Vector(p1), Vector(p2)
        n = (v1 - v0).cross(v2 - v0).normalized()
        va = [bm.verts.new(p) for p in (v0, v1, v2)]
        vb = [bm.verts.new(p - n * thick) for p in (v0, v1, v2)]
        fs = [
            bm.faces.new((va[0], va[1], va[2])),
            bm.faces.new((vb[2], vb[1], vb[0])),
            bm.faces.new((va[0], vb[0], vb[1], va[1])),
            bm.faces.new((va[1], vb[1], vb[2], va[2])),
            bm.faces.new((va[2], vb[2], vb[0], va[0])),
        ]
        bmesh.ops.recalc_face_normals(bm, faces=fs)
        for f in fs:
            f.smooth = False
        ac.paint_faces(bm, fs, color)

    # 左右の生成り布の屋根面（下端の縁は朱色にするため上下 2 分割）
    # 左屋根 (+X)
    split_x, split_z = W * 0.84, H * 0.16
    add_slab((0, -L, H), (0, L, H), (split_x, L, split_z), (split_x, -L, split_z), T, COL_TENT_CLOTH)
    add_slab((split_x, -L, split_z), (split_x, L, split_z), (W, L, 0.0), (W, -L, 0.0), T, COL_TENT_TRIM)
    # 右屋根 (-X)
    add_slab((-split_x, -L, split_z), (-split_x, L, split_z), (0, L, H), (0, -L, H), T, COL_TENT_CLOTH)
    add_slab((-W, -L, 0.0), (-W, L, 0.0), (-split_x, L, split_z), (-split_x, -L, split_z), T, COL_TENT_TRIM)

    # 棟の朱色ふち飾り
    ac.add_box(bm, (0.0, 0.0, H + 0.02), (0.14, L * 2.04, 0.09), color=COL_TENT_TRIM, smooth=False)

    # 背面の三角壁 (+Y)
    add_tri_slab((-W + 0.03, L - 0.02, 0.0), (W - 0.03, L - 0.02, 0.0), (0.0, L - 0.02, H - 0.03), 0.04, COL_TENT_CLOTH)

    # 内側の暗い床＆暗い奥空間（入口から奥が暗く見えるように）
    ac.add_box(bm, (0.0, 0.05, 0.03), (W * 1.72, L * 1.85, 0.06), color=COL_TENT_DARK, smooth=False)
    add_tri_slab((-W * 0.82, 0.25, 0.05), (W * 0.82, 0.25, 0.05), (0.0, 0.25, H * 0.84), 0.05, COL_TENT_DARK)

    # 入口（正面 -Y）：右半分 (-X) は閉じ、左半分 (+X) は外へめくり上げて留めた形
    add_tri_slab((-W + 0.03, -L + 0.02, 0.0), (-0.02, -L + 0.02, 0.0), (0.0, -L + 0.02, H - 0.04), 0.04, COL_TENT_CLOTH)
    # 閉じた布のふち（朱色）
    ac.add_box(bm, (-0.04, -L - 0.005, H * 0.45), (0.06, 0.05, H * 0.86), color=COL_TENT_TRIM, smooth=False)
    # めくり上げた左側の布（+X 側の斜面に沿ってロール＆めくりフラップ）
    add_tri_slab((0.02, -L - 0.03, H - 0.05), (W * 0.78, -L - 0.08, 0.28), (W * 0.96, -L + 0.02, 0.05), 0.045, COL_TENT_TRIM)
    ac.add_cone_cyl(bm, (0.10, -L - 0.06, H * 0.86), (W * 0.84, -L - 0.08, 0.22), 0.065, 0.085, segments=6, color=COL_TENT_CLOTH, smooth=True)

    # 木の支柱（前後 2 本＋棟木）とペグ 4 本
    ac.add_cone_cyl(bm, (0.0, -L - 0.04, 0.0), (0.0, -L - 0.04, H + 0.10), 0.045, 0.038, segments=6, color=COL_WOOD, smooth=True)
    ac.add_cone_cyl(bm, (0.0, L + 0.04, 0.0), (0.0, L + 0.04, H + 0.10), 0.045, 0.038, segments=6, color=COL_WOOD, smooth=True)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            ac.add_cone_cyl(bm, (sx * (W + 0.10), sy * (L - 0.08), 0.0), (sx * (W + 0.04), sy * (L - 0.08), 0.14), 0.025, 0.015, segments=4, color=COL_WOOD_DARK, smooth=False)

    export_prop(bm, "prop_tent", target_height=1.90)


# ───────────────────────── 8. prop_mushroom（きのこ 0.3m, <=80 tris） ─────────────────────────
def build_mushroom():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 赤いかさに白い点のきのこ大小 2 本（丸みのある 2 段かさ＋白点、計 72 tris <= 80）
    def add_one_mush(base_xy, h, cap_r, tilt_x, n_spots):
        bx, by = base_xy
        # 茎（3 角柱 8 tris）
        ac.add_cone_cyl(bm, (bx, by, 0.0), (bx + tilt_x * 0.3, by, h * 0.72), cap_r * 0.34, cap_r * 0.24, segments=3, color=COL_MUSH_STEM, smooth=True)
        # 5 角 2 段ドームかさ（18 tris）
        segs = 5
        cx, cy, cz = bx + tilt_x * 0.35, by, h * 0.68
        r_bot = cap_r
        r_mid = cap_r * 0.76
        z_bot = cz
        z_mid = cz + h * 0.20
        z_top = h
        ring_b = [bm.verts.new(Vector((cx + math.cos(2 * math.pi * k / segs) * r_bot, cy + math.sin(2 * math.pi * k / segs) * r_bot, z_bot))) for k in range(segs)]
        ring_m = [bm.verts.new(Vector((cx + math.cos(2 * math.pi * k / segs) * r_mid, cy + math.sin(2 * math.pi * k / segs) * r_mid, z_mid))) for k in range(segs)]
        v_top = bm.verts.new(Vector((cx, cy, z_top)))
        fs = []
        for k in range(segs):
            kn = (k + 1) % segs
            fs.append(bm.faces.new((ring_b[k], ring_b[kn], ring_m[kn], ring_m[k])))
            fs.append(bm.faces.new((ring_m[k], ring_m[kn], v_top)))
        fs.append(bm.faces.new(tuple(reversed(ring_b))))
        bmesh.ops.recalc_face_normals(bm, faces=fs)
        for f in fs:
            f.smooth = True
        ac.paint_faces(bm, fs, COL_MUSH_RED)
        # 白い点（4 tris ずつ）
        for s_idx in range(n_spots):
            ang = 2.0 * math.pi * s_idx / n_spots + 0.4
            sp0 = Vector((cx + math.cos(ang) * r_mid * 0.72, cy + math.sin(ang) * r_mid * 0.72, z_mid - 0.004))
            sp1 = sp0 + Vector((math.cos(ang) * 0.014, math.sin(ang) * 0.014, 0.018))
            add_pyramid_blade(bm, sp0, sp1, cap_r * 0.22, COL_WHITE, smooth=False)

    add_one_mush((-0.05, 0.00), 0.30, 0.13, -0.03, 3)
    add_one_mush((0.12, -0.04), 0.19, 0.088, 0.04, 2)
    export_prop(bm, "prop_mushroom", target_height=0.30)


# ───────────────────────── 9. prop_reed（水辺のあし 1.4m, <=60 tris） ─────────────────────────
def build_reed():
    ac.reset_scene()
    rng = random.Random(209)
    bm = ac.new_bmesh()
    # 細長い葉 6 枚（各 4 tris = 24 tris）
    for i in range(6):
        ang = (2.0 * math.pi * i / 6.0) + rng.uniform(-0.2, 0.2)
        h = rng.uniform(0.75, 1.15)
        lean = rng.uniform(0.22, 0.38)
        p0 = Vector((math.cos(ang) * 0.05, math.sin(ang) * 0.05, 0.0))
        p1 = Vector((math.cos(ang) * lean, math.sin(ang) * lean, h))
        col = COL_GRASS_A if i % 2 == 0 else COL_GRASS_B
        add_pyramid_blade(bm, p0, p1, 0.042, col, smooth=False)

    # 茶色の穂 2 本（茎 4 tris + 穂 8 tris 八面体 × 2 = 24 tris -> 合計 48 tris <= 60）
    for idx, (ox, oy, h, lx, ly) in enumerate([
        (-0.04, 0.02, 1.40, -0.08, 0.05),
        (0.06, -0.04, 1.22, 0.12, -0.07),
    ]):
        add_pyramid_blade(bm, (ox, oy, 0.0), (lx, ly, h), 0.022, COL_GRASS_B, smooth=False)
        head_c = Vector((lx * 0.86 + ox * 0.14, ly * 0.86 + oy * 0.14, h * 0.84))
        add_octahedron(bm, head_c, (0.042, 0.042, 0.145), COL_REED_HEAD, smooth=True)

    export_prop(bm, "prop_reed", target_height=1.40)


# ───────────────────────── 10. prop_lilypad（ハスの葉 0.06m・直径 0.8m, <=40 tris） ─────────────────────────
def build_lilypad():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 直径 0.8m、切れ込み 1 つの平らな丸葉（6 扇形 = 28 tris）＋桃色の小さなつぼみ（8 tris）= 36 tris <= 40
    R = 0.40
    TH = 0.014
    n_wedges = 6
    notch_half = math.radians(20.0)
    start_ang = notch_half
    end_ang = 2.0 * math.pi - notch_half

    top_c = bm.verts.new(Vector((0.0, 0.0, TH)))
    bot_c = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    top_rim = []
    bot_rim = []
    for k in range(n_wedges + 1):
        ang = start_ang + (end_ang - start_ang) * (k / n_wedges)
        x, y = math.cos(ang) * R, math.sin(ang) * R
        top_rim.append(bm.verts.new(Vector((x, y, TH))))
        bot_rim.append(bm.verts.new(Vector((x, y, 0.0))))

    fs = []
    for k in range(n_wedges):
        fs.append(bm.faces.new((top_c, top_rim[k], top_rim[k + 1])))
        fs.append(bm.faces.new((bot_c, bot_rim[k + 1], bot_rim[k])))
        fs.append(bm.faces.new((bot_rim[k], bot_rim[k + 1], top_rim[k + 1], top_rim[k])))
    # 切れ込みの両側面
    fs.append(bm.faces.new((bot_c, bot_rim[0], top_rim[0], top_c)))
    fs.append(bm.faces.new((bot_rim[-1], bot_c, top_c, top_rim[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    for f in fs:
        f.smooth = False
    ac.paint_faces(bm, fs, COL_LILY)

    # 小さな桃色のつぼみ（8 tris 八面体、高さ 0.060m に合わせる）
    add_octahedron(bm, (-0.12, 0.10, 0.036), (0.048, 0.048, 0.024), COL_LILY_BUD, smooth=True)

    export_prop(bm, "prop_lilypad", target_height=0.060)


# ───────────────────────── 11. prop_crate（木箱 0.6m, <=60 tris） ─────────────────────────
def build_crate():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 四角い木箱：5 面（上面＋4 側面）に 3D 段差付きの濃い色ふち枠＋明るい中央板、底面は単一四角（計 52 tris <= 60）
    H = 0.30
    IN = 0.22
    REC = 0.015  # 中央パネルのわずかな凹み

    # 外箱 8 頂点
    corners = {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                corners[(sx, sy, sz)] = bm.verts.new(Vector((sx * H, sy * H, (sz + 1) * H)))

    # 5 つの可視面（法線方向と 4 隅を反時計回りに定義）
    visible_faces = [
        # (nvec, [c0, c1, c2, c3])
        (Vector((0, 0, 1)), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]),      # +Z 上
        (Vector((0, -1, 0)), [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)]),  # -Y 前
        (Vector((0, 1, 0)), [(1, 1, -1), (-1, 1, -1), (-1, 1, 1), (1, 1, 1)]),       # +Y 後
        (Vector((1, 0, 0)), [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)]),       # +X 左
        (Vector((-1, 0, 0)), [(-1, 1, -1), (-1, -1, -1), (-1, -1, 1), (-1, 1, 1)]),  # -X 右
    ]

    border_fs = []
    inner_fs = []
    for nvec, keys in visible_faces:
        outer_vs = [corners[k] for k in keys]
        center_pt = sum((v.co for v in outer_vs), Vector((0, 0, 0))) / 4.0
        in_vs = []
        for v in outer_vs:
            p = center_pt + (v.co - center_pt) * (IN / H) - nvec * REC
            in_vs.append(bm.verts.new(p))
        for i in range(4):
            j = (i + 1) % 4
            border_fs.append(bm.faces.new((outer_vs[i], outer_vs[j], in_vs[j], in_vs[i])))
        inner_fs.append(bm.faces.new((in_vs[0], in_vs[1], in_vs[2], in_vs[3])))

    # 底面 (-Z)
    bot_f = bm.faces.new((corners[(-1, 1, -1)], corners[(1, 1, -1)], corners[(1, -1, -1)], corners[(-1, -1, -1)]))
    border_fs.append(bot_f)

    all_fs = border_fs + inner_fs
    bmesh.ops.recalc_face_normals(bm, faces=all_fs)
    for f in all_fs:
        f.smooth = False
    ac.paint_faces(bm, border_fs, COL_WOOD_DARK)
    ac.paint_faces(bm, inner_fs, COL_PLANK)

    export_prop(bm, "prop_crate", target_height=0.60)


# ───────────────────────── 12. prop_lantern（道しるべの灯 1.6m, <=200 tris, socket: fx） ─────────────────────────
def build_lantern():
    ac.reset_scene()
    bm = ac.new_bmesh()
    # 土台石（12 tris）
    ac.add_box(bm, (0.0, 0.0, 0.08), (0.34, 0.34, 0.16), color=COL_STONE, smooth=False)
    # 木の柱（6 角柱、20 tris）
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.14), (0.0, 0.0, 1.08), 0.075, 0.065, segments=6, color=COL_WOOD, smooth=True)
    # 灯ろうの受け皿（12 tris）
    ac.add_box(bm, (0.0, 0.0, 1.10), (0.32, 0.32, 0.07), color=COL_WOOD_DARK, smooth=False)
    # 4 隅の細い格子柱（4 × 12 = 48 tris）
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            ac.add_box(bm, (sx * 0.125, sy * 0.125, 1.26), (0.036, 0.036, 0.28), color=COL_WOOD_DARK, smooth=False)
    # 火の入る所（うすい黄色 #f8e27c、12 tris）
    ac.add_box(bm, (0.0, 0.0, 1.26), (0.18, 0.18, 0.22), color=COL_LANTERN_FIRE, smooth=False)
    # 四角錐の小さな屋根（6 tris）＋軒板（12 tris）＋てっぺん飾り（8 tris）
    ac.add_box(bm, (0.0, 0.0, 1.40), (0.44, 0.44, 0.05), color=COL_ROOF, smooth=False)
    ac.add_cone_cyl(bm, (0.0, 0.0, 1.42), (0.0, 0.0, 1.56), 0.30, 0.04, segments=4, color=COL_ROOF, smooth=False)
    add_octahedron(bm, (0.0, 0.0, 1.575), (0.035, 0.035, 0.035), COL_WOOD_DARK, smooth=False)

    export_prop(bm, "prop_lantern", target_height=1.60, sockets_world={"fx": (0.0, 0.0, 1.26)})


def render_lineup_preview():
    """書き出した 12 点の .glb を 2 段に並べてレンダリングし、目視確認画像を出力する。"""
    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.72, 0.72, 0.72, 1.0)
    bg.inputs[1].default_value = 0.9

    for name, energy, rot in [("Key", 2.4, (40, 15, -35)), ("Fill", 1.1, (55, 0, 145))]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    # 12 点を 2 列に配置（前列: 小さめ小物 6 点、後列: 大きめ小物 6 点）
    placements = [
        ("prop_flower_white", (-3.2, -1.5, 0.0)),
        ("prop_flower_red", (-2.2, -1.5, 0.0)),
        ("prop_mushroom", (-1.2, -1.5, 0.0)),
        ("prop_lilypad", (0.0, -1.5, 0.0)),
        ("prop_stump", (1.3, -1.5, 0.0)),
        ("prop_crate", (2.5, -1.5, 0.0)),
        ("prop_bush", (-4.2, 1.2, 0.0)),
        ("prop_reed", (-2.8, 1.2, 0.0)),
        ("prop_log", (-0.8, 1.2, 0.0)),
        ("prop_fence", (1.8, 1.2, 0.0)),
        ("prop_lantern", (3.6, 1.2, 0.0)),
        ("prop_tent", (5.2, 1.2, 0.0)),
    ]
    for pid, pos in placements:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f"{pid}.glb"))
        added = [o for o in bpy.data.objects if o not in before and o.parent is None]
        for o in added:
            o.location += Vector(pos)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 11.8
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    target = Vector((0.6, 0.0, 0.7))
    cam_obj.location = Vector((0.6, -8.5, 4.8))
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()

    scene.render.filepath = PREVIEW_PNG
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG}")


def build_all():
    build_bush()
    build_flower_clump("prop_flower_white", 0.35, COL_WHITE, 202)
    build_flower_clump("prop_flower_red", 0.40, COL_RED, 203)
    build_stump()
    build_log()
    build_fence()
    build_tent()
    build_mushroom()
    build_reed()
    build_lilypad()
    build_crate()
    build_lantern()


if __name__ == "__main__":
    build_all()
    if "--preview" in sys.argv:
        render_lineup_preview()
