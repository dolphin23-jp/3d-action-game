#!/usr/bin/env python3
"""
P4 大規模拡張 Wave 1：調査道具 4 点・探索ギミック 8 点・新バイオーム環境小物 12 点（計 24 点）を
Blender 4.0.2 で造形し、public/models/prop/*.glb へ書き出すスクリプト。

すべて単一材質（拡張なし）・BYTE_COLOR sRGB 頂点カラー・足もと原点 (X/Z 中央寄せ)・正面 +Z。
三角形数 1,500 以内（小物規格完全準拠）。

実行:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p4_props/build_p4_props.py
"""

import math
import os
import random
import sys
import tempfile
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "prop")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p4_props", "p4_props_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=10, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r_bot, radius2=r_top, depth=height
    )
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    for v in verts:
        p = v.co.copy()
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    ac.paint_faces(bm, faces, color)
    return verts, faces


def export_clean_prop(name, bm):
    ac.reset_scene()
    ac.finalize_bmesh(bm)

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    mz = min(zs)
    for v in bm.verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= mz

    mat = ac.create_shared_material(f"{name}_mat")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.calc_loop_triangles()
    tris = len(mesh.loop_triangles)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_apply=True,
        export_normals=True,
        export_colors=True,
        export_attributes=True,
        export_materials="EXPORT",
        export_texcoords=False,
        export_yup=True,
    )
    kb = os.path.getsize(out_glb) // 1024
    print(f"○ {name:26s}: {tris:4d} tris, {kb:3d} KB", flush=True)
    return out_glb


# ══ 調査道具 4 点（DESIGN.md §6.3） ══

def build_glider_wing():
    bm = ac.new_bmesh()
    # 骨組みと持ち手バー
    ac.add_box(bm, (0, 0, 0.55), (0.14, 0.95, 0.10), color="#6e4b2c")
    add_cyl(bm, (0, -0.05, 0.14), 0.04, 0.04, 0.72, segs=8, color="#4a3420",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    for sx in (-0.34, 0.34):
        add_cyl(bm, (sx, -0.05, 0.35), 0.03, 0.03, 0.44, segs=6, color="#4a3420")
    # 左右の滑空翼（布張り＋鮮やかな風紋）
    for s in (-1, 1):
        ac.add_box(bm, (s * 0.65, 0.05, 0.62), (1.25, 0.78, 0.07), color="#f2ece0",
                   rot_mat=Matrix.Rotation(s * -0.14, 4, "Y") @ Matrix.Rotation(s * 0.16, 4, "Z"))
        ac.add_box(bm, (s * 0.95, 0.12, 0.68), (0.62, 0.45, 0.08), color="#2ca8d8",
                   rot_mat=Matrix.Rotation(s * -0.14, 4, "Y") @ Matrix.Rotation(s * 0.16, 4, "Z"))
    return export_clean_prop("prop_glider_wing", bm)


def build_surf_board():
    bm = ac.new_bmesh()
    ac.add_ellipsoid(bm, (0, 0, 0.12), (0.42, 1.05, 0.09), u_seg=12, v_seg=6, color="#3ec4e8", smooth=True)
    ac.add_box(bm, (0, -0.05, 0.19), (0.16, 1.55, 0.04), color="#f8f6ec")
    ac.add_box(bm, (0, -0.45, 0.20), (0.48, 0.18, 0.04), color="#f4b838")
    ac.add_box(bm, (0, 0.65, 0.05), (0.06, 0.28, 0.16), color="#1e5c8c")
    return export_clean_prop("prop_surf_board", bm)


def build_climb_glove():
    bm = ac.new_bmesh()
    # 登攀ピッケル＋巻きロープ一式（しっかり柄と頭部を結合）
    add_cyl(bm, (0, 0, 0.46), 0.048, 0.042, 0.92, segs=8, color="#8c5830")
    ac.add_box(bm, (0, 0, 0.90), (0.12, 0.46, 0.10), color="#b8c4d0")
    add_cyl(bm, (0, -0.28, 0.88), 0.055, 0.012, 0.22, segs=6, color="#dce4ec",
            rot_mat=Matrix.Rotation(-1.42, 4, "X"))
    # 巻きロープ
    add_cyl(bm, (0.24, 0.0, 0.14), 0.18, 0.18, 0.16, segs=10, color="#e6c478")
    add_cyl(bm, (0.24, 0.0, 0.15), 0.08, 0.08, 0.18, segs=8, color="#9e7a40")
    return export_clean_prop("prop_climb_glove", bm)


def build_ride_saddle():
    bm = ac.new_bmesh()
    # 鞍本体＋鞍台
    ac.add_box(bm, (0, 0, 0.28), (0.58, 0.88, 0.22), color="#8c4a26")
    ac.add_box(bm, (0, -0.36, 0.44), (0.52, 0.18, 0.22), color="#6e3618")
    ac.add_box(bm, (0, 0.36, 0.42), (0.54, 0.18, 0.20), color="#6e3618")
    ac.add_box(bm, (0, 0, 0.40), (0.46, 0.56, 0.08), color="#d84238")
    for s in (-1, 1):
        ac.add_box(bm, (s * 0.34, 0.0, 0.14), (0.06, 0.16, 0.28), color="#d4b048")
    return export_clean_prop("prop_ride_saddle", bm)


# ══ 探索ギミック 8 点 ══

def build_jump_pad():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.14), 0.95, 0.86, 0.28, segs=12, color="#6e7682")
    add_cyl(bm, (0, 0, 0.30), 0.72, 0.68, 0.10, segs=12, color="#48e0d8")
    # 渦巻く上昇風リング
    for i, (r, z) in enumerate([(0.56, 0.58), (0.42, 0.88)]):
        for k in range(6):
            a = k * math.pi / 3 + i * 0.5
            ac.add_box(bm, (math.cos(a) * r, math.sin(a) * r, z), (0.34, 0.08, 0.10), color="#aef8f4",
                       rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))
    return export_clean_prop("prop_jump_pad", bm)


def build_warp_stone():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.18), 0.85, 0.72, 0.36, segs=8, color="#787e88")
    ac.add_box(bm, (0, 0, 1.25), (0.76, 0.42, 1.85), color="#989ea8")
    ac.add_crystal_prism(bm, (0, 0, 2.08), (0, 0, 1), 0.72, 0.26, color="#56e8ff")
    ac.add_box(bm, (0, -0.22, 1.28), (0.32, 0.06, 1.05), color="#56e8ff")
    return export_clean_prop("prop_warp_stone", bm)


def build_crystal_switch():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.15), 0.58, 0.48, 0.30, segs=6, color="#6a6e7c")
    ac.add_crystal_prism(bm, (0, 0, 0.28), (0, 0, 1), 1.15, 0.32, color="#ff68b4")
    for k in range(3):
        a = k * 2 * math.pi / 3
        d = Vector((math.cos(a) * 0.38, math.sin(a) * 0.38, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(a) * 0.22, math.sin(a) * 0.22, 0.25), d, 0.52, 0.14, color="#ffa8d8")
    return export_clean_prop("prop_crystal_switch", bm)


def build_push_boulder():
    bm = ac.new_bmesh()
    rng = random.Random(42)
    ac.add_icosphere(bm, (0, 0, 0.68), (0.72, 0.70, 0.68), subdivisions=2, noise=0.06, rng=rng, color="#8e887e", smooth=False)
    # 押せる目印の刻み紋章帯
    ac.add_box(bm, (0, 0, 0.68), (1.46, 0.24, 0.24), color="#d8a846")
    ac.add_box(bm, (0, 0, 0.68), (0.24, 1.46, 0.24), color="#d8a846")
    return export_clean_prop("prop_push_boulder", bm)


def build_locked_gate():
    bm = ac.new_bmesh()
    for sx in (-1.35, 1.35):
        ac.add_box(bm, (sx, 0, 1.45), (0.48, 0.48, 2.90), color="#8c887e")
        ac.add_box(bm, (sx, 0, 2.95), (0.64, 0.64, 0.24), color="#6e6a62")
    ac.add_box(bm, (0, 0, 2.75), (3.1, 0.44, 0.36), color="#7a766e")
    # 鉄格子 5 本＋中央錠前紋章
    for x in (-0.88, -0.44, 0.0, 0.44, 0.88):
        add_cyl(bm, (x, 0, 1.32), 0.055, 0.055, 2.55, segs=6, color="#484e58")
    ac.add_box(bm, (0, 0, 1.32), (2.25, 0.14, 0.18), color="#484e58")
    ac.add_box(bm, (0, -0.10, 1.32), (0.44, 0.14, 0.48), color="#e6b83c")
    return export_clean_prop("prop_locked_gate", bm)


def build_nushi_nest():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.24), 1.85, 1.65, 0.48, segs=12, color="#7a5a38")
    add_cyl(bm, (0, 0, 0.38), 1.25, 1.25, 0.22, segs=12, color="#a88656")
    # 巣を囲む枝・石片リング
    for i in range(10):
        a = (i / 10.0) * 2 * math.pi
        ac.add_box(bm, (math.cos(a) * 1.52, math.sin(a) * 1.52, 0.48), (0.68, 0.22, 0.24), color="#5c4228",
                   rot_mat=Matrix.Rotation(a + 0.4, 4, "Z") @ Matrix.Rotation(0.25, 4, "Y"))
    # 輝く大型タマゴ/宝珠
    ac.add_ellipsoid(bm, (0, 0, 0.78), (0.42, 0.42, 0.56), u_seg=10, v_seg=7, color="#f4e6a8", smooth=True)
    return export_clean_prop("prop_nushi_nest", bm)


def build_treasure_crystal():
    bm = ac.new_bmesh()
    rng = random.Random(77)
    ac.add_icosphere(bm, (0, 0, 0.35), (0.82, 0.78, 0.42), subdivisions=2, noise=0.08, rng=rng, color="#6c6872", smooth=False)
    for ang, tilt, ln, rad, col in [
        (0.2, 0.18, 1.35, 0.24, "#4ee6ff"),
        (2.1, 0.36, 0.98, 0.20, "#f4d248"),
        (4.1, 0.32, 1.05, 0.22, "#7ef4ff"),
        (5.4, 0.45, 0.78, 0.16, "#ffe478"),
    ]:
        d = Vector((math.cos(ang) * tilt, math.sin(ang) * tilt, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(ang) * 0.26, math.sin(ang) * 0.26, 0.32), d, ln, rad, color=col)
    return export_clean_prop("prop_treasure_crystal", bm)


def build_healing_spring():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.22), 1.55, 1.48, 0.44, segs=12, color="#989c94")
    add_cyl(bm, (0, 0, 0.34), 1.24, 1.24, 0.26, segs=12, color="#5ce4f2")
    # 縁の石塊 6 個
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi
        ac.add_ellipsoid(bm, (math.cos(a) * 1.38, math.sin(a) * 1.38, 0.46), (0.34, 0.28, 0.24),
                         u_seg=7, v_seg=5, color="#828a82", smooth=False)
    # 湧き上がる光玉
    ac.add_ellipsoid(bm, (0, 0, 0.85), (0.24, 0.24, 0.24), u_seg=8, v_seg=6, color="#c8fffa", smooth=True)
    return export_clean_prop("prop_healing_spring", bm)


# ══ 新バイオーム環境小物 12 点 ══

def build_bamboo_grove():
    bm = ac.new_bmesh()
    stalks = [(-0.42, -0.25, 3.6, 0.08), (0.05, 0.12, 4.2, 0.09), (0.46, -0.15, 3.2, 0.075), (-0.15, 0.42, 3.8, 0.08)]
    for x, y, h, r in stalks:
        add_cyl(bm, (x, y, h * 0.5), r, r * 0.86, h, segs=7, color="#4e9e44")
        for z in (h * 0.28, h * 0.56, h * 0.82):
            add_cyl(bm, (x, y, z), r * 1.18, r * 1.18, 0.06, segs=7, color="#84c860")
        # 頭頂の笹葉クラスタ
        ac.add_ellipsoid(bm, (x + 0.22, y, h - 0.25), (0.52, 0.32, 0.22), u_seg=7, v_seg=5, color="#3a8636", smooth=False)
        ac.add_ellipsoid(bm, (x - 0.20, y + 0.18, h - 0.55), (0.45, 0.28, 0.18), u_seg=7, v_seg=5, color="#5eb852", smooth=False)
    return export_clean_prop("prop_bamboo_grove", bm)


def build_cherry_tree():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 1.15), 0.34, 0.22, 2.30, segs=8, color="#6c4632")
    for a in (0.4, 2.5, 4.6):
        add_cyl(bm, (math.cos(a) * 0.45, math.sin(a) * 0.45, 2.15), 0.14, 0.08, 1.05, segs=6, color="#6c4632",
                rot_mat=Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(0.55, 4, "Y"))
    # 桜色の雲状樹冠
    blobs = [
        ((0, 0, 3.35), (1.45, 1.35, 0.95), "#f8a8c4"),
        ((-0.88, -0.35, 2.85), (0.95, 0.88, 0.72), "#ffc0d8"),
        ((0.88, 0.28, 2.92), (0.98, 0.90, 0.75), "#f28eb2"),
        ((0.12, -0.78, 2.95), (0.85, 0.78, 0.68), "#ffd0e2"),
    ]
    for pos, rad, col in blobs:
        ac.add_ellipsoid(bm, pos, rad, u_seg=9, v_seg=6, color=col, smooth=True)
    return export_clean_prop("prop_cherry_tree", bm)


def build_floating_rock():
    bm = ac.new_bmesh()
    # 上面は平らな草生える天空浮石、下は逆円錐の岩塊
    add_cyl(bm, (0, 0, 1.35), 1.35, 1.25, 0.28, segs=9, color="#56b858")
    add_cyl(bm, (0, 0, 0.62), 0.16, 1.28, 1.24, segs=9, color="#8c94a0")
    ac.add_crystal_prism(bm, (0, 0, 0.42), (0, 0, -1), 0.42, 0.22, color="#78e8ff")
    return export_clean_prop("prop_floating_rock", bm)


def build_sky_pillar():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.24), (1.15, 1.15, 0.48), color="#d8e2ec")
    add_cyl(bm, (0, 0, 1.85), 0.42, 0.36, 2.75, segs=10, color="#f2f6fa")
    ac.add_box(bm, (0, 0, 3.35), (1.10, 1.10, 0.28), color="#e6b84c")
    ac.add_crystal_prism(bm, (0, 0, 3.55), (0, 0, 1), 0.65, 0.20, color="#78e4ff")
    return export_clean_prop("prop_sky_pillar", bm)


def build_amethyst_spire():
    bm = ac.new_bmesh()
    for ang, tilt, ln, rad, col in [
        (0.0, 0.05, 2.35, 0.38, "#9658e8"),
        (1.6, 0.34, 1.45, 0.28, "#b882ff"),
        (3.4, 0.38, 1.25, 0.24, "#743ec4"),
        (5.0, 0.42, 1.05, 0.22, "#d0a4ff"),
    ]:
        d = Vector((math.cos(ang) * tilt, math.sin(ang) * tilt, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.0), d, ln, rad, color=col)
    return export_clean_prop("prop_amethyst_spire", bm)


def build_coral_cluster():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.14), 0.72, 0.62, 0.28, segs=9, color="#b8aa90")
    branches = [
        ((0, 0, 0.22), (0.05, 0.05, 1.0), 0.95, 0.14, "#f46878"),
        ((-0.32, 0.15, 0.20), (-0.42, 0.18, 1.0), 0.78, 0.12, "#ff8862"),
        ((0.34, -0.12, 0.20), (0.45, -0.16, 1.0), 0.82, 0.12, "#f8a83c"),
        ((0.08, 0.34, 0.20), (0.12, 0.44, 1.0), 0.68, 0.11, "#e85498"),
    ]
    for p0, dv, ln, r, col in branches:
        v = Vector(dv).normalized()
        p1 = Vector(p0) + v * ln
        ac.add_cone_cyl(bm, p0, tuple(p1), r, r * 0.65, segments=7, color=col)
        ac.add_ellipsoid(bm, tuple(p1), (r * 0.95, r * 0.95, r * 0.95), u_seg=7, v_seg=5, color=col)
    return export_clean_prop("prop_coral_cluster", bm)


def build_onsen_tub():
    bm = ac.new_bmesh()
    # 檜の露天風呂＋湯水面＋竹の湯口
    add_cyl(bm, (0, 0, 0.44), 1.38, 1.44, 0.88, segs=12, color="#b8844c")
    add_cyl(bm, (0, 0, 0.89), 1.24, 1.24, 0.04, segs=12, color="#6ee4f4")
    add_cyl(bm, (0, 0, 0.28), 1.45, 1.45, 0.08, segs=12, color="#5c4228")
    add_cyl(bm, (0, 0, 0.66), 1.47, 1.47, 0.08, segs=12, color="#5c4228")
    # 竹の湯口
    add_cyl(bm, (0, 1.38, 0.78), 0.08, 0.08, 1.25, segs=7, color="#58a446")
    add_cyl(bm, (0, 1.15, 1.15), 0.06, 0.05, 0.62, segs=7, color="#58a446",
            rot_mat=Matrix.Rotation(1.25, 4, "X"))
    return export_clean_prop("prop_onsen_tub", bm)


def build_paper_lantern_row():
    bm = ac.new_bmesh()
    for sx in (-1.35, 1.35):
        add_cyl(bm, (sx, 0, 1.25), 0.09, 0.08, 2.50, segs=7, color="#5c3c24")
    add_cyl(bm, (0, 0, 2.38), 0.035, 0.035, 2.75, segs=6, color="#3a2818",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    for i, x in enumerate((-0.84, -0.28, 0.28, 0.84)):
        col = "#ff5844" if i % 2 == 0 else "#ffe066"
        ac.add_ellipsoid(bm, (x, 0, 2.02), (0.18, 0.18, 0.26), u_seg=8, v_seg=6, color=col)
    return export_clean_prop("prop_paper_lantern_row", bm)


def build_wooden_cart():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.68), (1.15, 1.65, 0.52), color="#9c6c3e")
    ac.add_box(bm, (0, 0, 0.96), (1.02, 1.50, 0.14), color="#d8a85c")
    # 左右車輪
    for sx in (-0.68, 0.68):
        add_cyl(bm, (sx, 0, 0.42), 0.42, 0.42, 0.12, segs=12, color="#684426",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    # 引き手バー (-Y)
    for sx in (-0.36, 0.36):
        ac.add_box(bm, (sx, -1.18, 0.62), (0.09, 0.88, 0.09), color="#78502e")
    return export_clean_prop("prop_wooden_cart", bm)


def build_fishing_rod_rack():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.08), (1.25, 0.52, 0.16), color="#7a5432")
    for sx in (-0.52, 0.52):
        ac.add_box(bm, (sx, 0, 0.65), (0.12, 0.12, 1.10), color="#7a5432")
    ac.add_box(bm, (0, 0, 1.12), (1.18, 0.12, 0.10), color="#986c42")
    # 立てかけた釣り竿 3 本
    for i, x in enumerate((-0.32, 0.0, 0.32)):
        col = ["#d8543c", "#3a88d4", "#e6b83c"][i]
        add_cyl(bm, (x, 0.04, 1.05), 0.035, 0.014, 1.95, segs=6, color=col,
                rot_mat=Matrix.Rotation(0.14, 4, "X"))
    return export_clean_prop("prop_fishing_rod_rack", bm)


def build_camp_flag():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.12), 0.32, 0.24, 0.24, segs=8, color="#7a7e84")
    add_cyl(bm, (0, 0, 1.45), 0.055, 0.045, 2.75, segs=7, color="#6e4b2c")
    ac.add_box(bm, (0.58, 0, 2.38), (1.08, 0.06, 0.62), color="#e8583c")
    ac.add_box(bm, (0.58, -0.04, 2.38), (0.36, 0.04, 0.36), color="#fff2a8")
    return export_clean_prop("prop_camp_flag", bm)


def build_weather_vane():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.18), 0.34, 0.26, 0.36, segs=8, color="#828890")
    add_cyl(bm, (0, 0, 1.15), 0.05, 0.04, 1.95, segs=7, color="#48505c")
    # 十字方位バー
    ac.add_box(bm, (0, 0, 1.72), (0.95, 0.06, 0.06), color="#d8b044")
    ac.add_box(bm, (0, 0, 1.72), (0.06, 0.95, 0.06), color="#d8b044")
    # 鳥シルエットの風見矢
    ac.add_box(bm, (0, 0, 2.10), (0.08, 1.08, 0.08), color="#e6b83c")
    ac.add_ellipsoid(bm, (0, -0.10, 2.28), (0.12, 0.24, 0.16), u_seg=7, v_seg=5, color="#f2c844")
    return export_clean_prop("prop_weather_vane", bm)


def render_preview(glbs):
    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 240
    scene.render.resolution_y = 200
    scene.world = bpy.data.worlds.new("W")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.88, 0.92, 0.96, 1.0)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 2.5
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = Euler((math.radians(48), math.radians(-18), math.radians(32)), "XYZ")
    scene.collection.objects.link(so)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.type = "ORTHO"
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    cols = 6
    rows = (len(glbs) + cols - 1) // cols
    W, H = 240, 200
    canvas = Image.new("RGB", (cols * W, 42 + rows * (H + 24)), (236, 242, 248))
    draw = ImageDraw.Draw(canvas)
    draw.text((12, 12), "P4 Wave 1 — 24 Field Tools, Gimmicks & Biome Props", fill=(25, 28, 36))

    with tempfile.TemporaryDirectory() as tmp:
        for idx, (name, path) in enumerate(glbs):
            for o in list(bpy.data.objects):
                if o.type == "MESH":
                    bpy.data.objects.remove(o, do_unlink=True)
            bpy.ops.import_scene.gltf(filepath=path)
            bpy.context.view_layer.update()
            mn = Vector((1e9, 1e9, 1e9))
            mx = Vector((-1e9, -1e9, -1e9))
            for o in bpy.data.objects:
                if o.type == "MESH":
                    for v in o.data.vertices:
                        w = o.matrix_world @ v.co
                        mn = Vector((min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)))
                        mx = Vector((max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)))
            ctr = (mn + mx) * 0.5
            span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
            cam_d.ortho_scale = span * 1.32
            v = Vector((0.68, -0.78, 0.44)).normalized()
            cam_o.location = ctr + v * (span * 3.0)
            cam_o.rotation_euler = (ctr - cam_o.location).to_track_quat("-Z", "Y").to_euler()
            out_p = os.path.join(tmp, f"{name}.png")
            scene.render.filepath = out_p
            bpy.ops.render.render(write_still=True)
            r, c = idx // cols, idx % cols
            ox, oy = c * W, 42 + r * (H + 24)
            draw.text((ox + 6, oy + 4), name, fill=(25, 28, 36))
            canvas.paste(Image.open(out_p).convert("RGB"), (ox, oy + 20))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] {PREVIEW_PNG} ({canvas.size})", flush=True)


def main():
    builders = [
        ("prop_glider_wing", build_glider_wing),
        ("prop_surf_board", build_surf_board),
        ("prop_climb_glove", build_climb_glove),
        ("prop_ride_saddle", build_ride_saddle),
        ("prop_jump_pad", build_jump_pad),
        ("prop_warp_stone", build_warp_stone),
        ("prop_crystal_switch", build_crystal_switch),
        ("prop_push_boulder", build_push_boulder),
        ("prop_locked_gate", build_locked_gate),
        ("prop_nushi_nest", build_nushi_nest),
        ("prop_treasure_crystal", build_treasure_crystal),
        ("prop_healing_spring", build_healing_spring),
        ("prop_bamboo_grove", build_bamboo_grove),
        ("prop_cherry_tree", build_cherry_tree),
        ("prop_floating_rock", build_floating_rock),
        ("prop_sky_pillar", build_sky_pillar),
        ("prop_amethyst_spire", build_amethyst_spire),
        ("prop_coral_cluster", build_coral_cluster),
        ("prop_onsen_tub", build_onsen_tub),
        ("prop_paper_lantern_row", build_paper_lantern_row),
        ("prop_wooden_cart", build_wooden_cart),
        ("prop_fishing_rod_rack", build_fishing_rod_rack),
        ("prop_camp_flag", build_camp_flag),
        ("prop_weather_vane", build_weather_vane),
    ]
    glbs = [(n, fn()) for n, fn in builders]
    render_preview(glbs)


if __name__ == "__main__":
    main()
