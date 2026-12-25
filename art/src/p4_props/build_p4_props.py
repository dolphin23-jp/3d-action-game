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
    # 骨組み・持ち手バー・補強ワイヤー・多段布翼
    ac.add_box(bm, (0, 0, 0.56), (0.14, 1.02, 0.10), color="#6e4b2c")
    ac.add_box(bm, (0, -0.50, 0.56), (0.16, 0.12, 0.12), color="#d8b044")
    add_cyl(bm, (0, -0.05, 0.14), 0.042, 0.042, 0.78, segs=10, color="#4a3420",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    for sx in (-0.36, 0.36):
        ac.add_cone_cyl(bm, (sx, -0.05, 0.14), (sx, -0.05, 0.58), 0.032, 0.028, segments=8, color="#4a3420")
        ac.add_cone_cyl(bm, (sx, -0.05, 0.14), (sx * 2.2, 0.05, 0.62), 0.015, 0.015, segments=5, color="#c8c4b8")
    for s in (-1, 1):
        rm = Matrix.Rotation(s * -0.14, 4, "Y") @ Matrix.Rotation(s * 0.18, 4, "Z")
        ac.add_box(bm, (s * 0.66, 0.05, 0.62), (1.28, 0.78, 0.065), color="#f2ece0", rot_mat=rm)
        ac.add_box(bm, (s * 0.96, 0.12, 0.68), (0.64, 0.46, 0.075), color="#2ca8d8", rot_mat=rm)
        ac.add_box(bm, (s * 1.18, 0.16, 0.72), (0.28, 0.30, 0.080), color="#f4b838", rot_mat=rm)
        # 翼骨リブ 3 本
        for off in (-0.28, 0.0, 0.28):
            ac.add_box(bm, (s * (0.48 + off * 0.4), 0.05 + off * 0.35, 0.64), (1.16, 0.04, 0.09), color="#78502e", rot_mat=rm)
    # 尾翼フィン
    ac.add_box(bm, (0, 0.54, 0.58), (0.56, 0.30, 0.05), color="#2ca8d8")
    ac.add_box(bm, (0, 0.62, 0.72), (0.05, 0.22, 0.26), color="#f4b838")
    return export_clean_prop("prop_glider_wing", bm)


def build_surf_board():
    bm = ac.new_bmesh()
    # 流線形ボード＋センターライン＋波柄＋デッキパッド＋リーシュ栓＋3枚フィン
    ac.add_ellipsoid(bm, (0, 0, 0.13), (0.44, 1.12, 0.085), u_seg=18, v_seg=8, color="#2ebfe8", smooth=True)
    ac.add_box(bm, (0, -0.02, 0.205), (0.14, 1.72, 0.032), color="#faf6e8")
    ac.add_box(bm, (0, -0.46, 0.212), (0.54, 0.18, 0.034), color="#f4b838")
    ac.add_box(bm, (0, -0.26, 0.212), (0.64, 0.09, 0.032), color="#ff6e48")
    ac.add_box(bm, (0, 0.58, 0.202), (0.42, 0.40, 0.036), color="#1a4e78")
    ac.add_box(bm, (0, 0.68, 0.05), (0.05, 0.28, 0.18), color="#16466e")
    for sx in (-0.22, 0.22):
        ac.add_box(bm, (sx, 0.52, 0.06), (0.04, 0.18, 0.13), color="#1e5c8c",
                   rot_mat=Matrix.Rotation(sx * -0.4, 4, "Z"))
    return export_clean_prop("prop_surf_board", bm)


def build_climb_glove():
    bm = ac.new_bmesh()
    # 本格ピッケル（グリップテープ・石突・曲刃・アッズ）＋多重巻きロープ＋カラビナ
    add_cyl(bm, (0, 0, 0.48), 0.046, 0.040, 0.96, segs=10, color="#8c5830", smooth=True)
    add_cyl(bm, (0, 0, 0.18), 0.052, 0.052, 0.24, segs=10, color="#2e3540")
    add_cyl(bm, (0, 0, 0.02), 0.038, 0.008, 0.12, segs=8, color="#dce4ec", rot_mat=Matrix.Rotation(math.pi, 4, "X"))
    ac.add_box(bm, (0, 0, 0.94), (0.12, 0.48, 0.10), color="#98a8b8")
    add_cyl(bm, (0, -0.32, 0.90), 0.056, 0.012, 0.30, segs=8, color="#dce6f0",
            rot_mat=Matrix.Rotation(-1.38, 4, "X"))
    ac.add_box(bm, (0, 0.26, 0.93), (0.16, 0.18, 0.045), color="#c8d4e0", rot_mat=Matrix.Rotation(0.24, 4, "X"))
    # 多重巻きロープ 4 段（リング柱で滑らか＆軽量）＋結びバンド
    for z, col in ((0.06, "#e6c478"), (0.12, "#d2af64"), (0.18, "#e6c478"), (0.24, "#d2af64")):
        for k in range(8):
            a = k * 2 * math.pi / 8
            ac.add_ellipsoid(bm, (0.28 + math.cos(a) * 0.16, math.sin(a) * 0.16, z), (0.072, 0.072, 0.040), u_seg=5, v_seg=3, color=col)
    ac.add_box(bm, (0.42, 0.0, 0.15), (0.08, 0.09, 0.24), color="#d84238")
    # カラビナ
    add_cyl(bm, (0.12, -0.22, 0.06), 0.08, 0.08, 0.035, segs=10, color="#3ca4e8")
    return export_clean_prop("prop_climb_glove", bm)


def build_ride_saddle():
    bm = ac.new_bmesh()
    # 馬具鞍台＋立体革鞍＋赤い座布団＋前橋・後橋＋金縁＋左右あぶみ革＆金具
    for sx in (-0.28, 0.28):
        for sy in (-0.34, 0.34):
            ac.add_cone_cyl(bm, (sx, sy, 0.0), (sx * 0.8, sy * 0.8, 0.24), 0.042, 0.042, segments=6, color="#5c3e26")
    ac.add_box(bm, (0, 0, 0.28), (0.62, 0.94, 0.18), color="#8c4a26")
    ac.add_box(bm, (0, 0, 0.39), (0.50, 0.62, 0.08), color="#d84238")
    ac.add_box(bm, (0, 0, 0.43), (0.44, 0.50, 0.04), color="#f2c444")
    ac.add_ellipsoid(bm, (0, -0.38, 0.48), (0.28, 0.11, 0.16), u_seg=10, v_seg=6, color="#6e3618", smooth=True)
    ac.add_ellipsoid(bm, (0, 0.38, 0.46), (0.30, 0.12, 0.15), u_seg=10, v_seg=6, color="#6e3618", smooth=True)
    # 装飾金鋲
    for sy in (-0.42, 0.42):
        for sx in (-0.18, 0.0, 0.18):
            ac.add_ellipsoid(bm, (sx, sy, 0.46), (0.025, 0.025, 0.025), u_seg=6, v_seg=4, color="#ffe066")
    for s in (-1, 1):
        ac.add_box(bm, (s * 0.34, 0.0, 0.20), (0.05, 0.09, 0.24), color="#5c3218")
        add_cyl(bm, (s * 0.36, 0.0, 0.08), 0.08, 0.08, 0.04, segs=8, color="#e6be48",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
        ac.add_box(bm, (s * 0.33, 0.24, 0.28), (0.06, 0.24, 0.18), color="#9e5830")
    return export_clean_prop("prop_ride_saddle", bm)


# ══ 探索ギミック 8 点 ══

def build_jump_pad():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.12), 1.02, 0.90, 0.24, segs=16, color="#68707c")
    add_cyl(bm, (0, 0, 0.26), 0.82, 0.76, 0.08, segs=16, color="#2e3e4c")
    add_cyl(bm, (0, 0, 0.32), 0.70, 0.66, 0.08, segs=16, color="#3ce4da")
    add_cyl(bm, (0, 0, 0.37), 0.40, 0.36, 0.04, segs=12, color="#b8fffa")
    # 4基の石ブレード＋黄金金具
    for k in range(4):
        a = k * math.pi * 0.5 + math.pi * 0.25
        ac.add_box(bm, (math.cos(a) * 0.86, math.sin(a) * 0.86, 0.20), (0.28, 0.22, 0.30), color="#d8b044",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
    # 渦巻く上昇風リング 3 段
    for i, (r, z, col) in enumerate([(0.62, 0.56, "#78f2ec"), (0.48, 0.84, "#aef8f4"), (0.34, 1.12, "#e0fffc")]):
        for k in range(8):
            a = k * math.pi / 4 + i * 0.42
            ac.add_box(bm, (math.cos(a) * r, math.sin(a) * r, z), (0.30, 0.07, 0.08), color=col,
                       rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z") @ Matrix.Rotation(0.18, 4, "X"))
    return export_clean_prop("prop_jump_pad", bm)


def build_warp_stone():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.12), 0.96, 0.84, 0.24, segs=8, color="#686e78")
    add_cyl(bm, (0, 0, 0.28), 0.72, 0.62, 0.12, segs=8, color="#868c98")
    # 主モノリス＋側面黄金トリム
    ac.add_box(bm, (0, 0, 1.24), (0.80, 0.44, 1.88), color="#989ea8")
    for sx in (-0.42, 0.42):
        ac.add_box(bm, (sx, 0, 1.18), (0.10, 0.34, 1.72), color="#d8b044")
    ac.add_box(bm, (0, -0.23, 1.28), (0.34, 0.06, 1.14), color="#3ce8ff")
    ac.add_box(bm, (0, -0.25, 1.28), (0.18, 0.05, 0.84), color="#b8f8ff")
    ac.add_box(bm, (0, 0.23, 1.28), (0.28, 0.05, 0.96), color="#3ce8ff")
    # 頂部浮遊クリスタル＋周りのかけら
    ac.add_crystal_prism(bm, (0, 0, 2.26), (0, 0, 1), 0.82, 0.28, color="#56e8ff")
    ac.add_crystal_prism(bm, (0, 0, 2.26), (0, 0, -1), 0.32, 0.22, color="#2ab8e0")
    for k in range(4):
        a = k * math.pi * 0.5 + 0.4
        ac.add_crystal_prism(bm, (math.cos(a) * 0.56, math.sin(a) * 0.56, 0.34), (math.cos(a) * 0.2, math.sin(a) * 0.2, 1), 0.54, 0.14, color="#78efff")
    return export_clean_prop("prop_warp_stone", bm)


def build_crystal_switch():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.14), 0.64, 0.52, 0.28, segs=8, color="#5d6270")
    add_cyl(bm, (0, 0, 0.30), 0.52, 0.44, 0.08, segs=8, color="#d8b044")
    # 中央の巨大な双錐結晶
    ac.add_crystal_prism(bm, (0, 0, 0.32), (0, 0, 1), 1.26, 0.34, color="#ff5ea8")
    ac.add_crystal_prism(bm, (0, 0, 0.94), (0, 0, 1), 0.62, 0.22, color="#ffc2e0")
    # 周囲を囲む小結晶 5 本
    for k in range(5):
        a = k * 2 * math.pi / 5
        d = Vector((math.cos(a) * 0.42, math.sin(a) * 0.42, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(a) * 0.24, math.sin(a) * 0.24, 0.28), tuple(d), 0.58 if k % 2 == 0 else 0.46, 0.14, color="#ff92cc" if k % 2 == 0 else "#d8488c")
    # 台座のルーン鋲 4 個
    for k in range(4):
        a = k * math.pi * 0.5
        ac.add_box(bm, (math.cos(a) * 0.56, math.sin(a) * 0.56, 0.16), (0.10, 0.10, 0.14), color="#ff7ec0",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
    return export_clean_prop("prop_crystal_switch", bm)


def build_push_boulder():
    bm = ac.new_bmesh()
    rng = random.Random(42)
    ac.add_icosphere(bm, (0, 0, 0.72), (0.76, 0.74, 0.72), subdivisions=2, noise=0.06, rng=rng,
                     color="#827c72", top_color="#9e988c", top_thresh=0.45, smooth=False)
    # 押せる目印の黄金十字フレーム帯＋4隅鋲＋中央ダイヤ刻印
    ac.add_box(bm, (0, 0, 0.72), (1.60, 0.26, 0.26), color="#e2b444")
    ac.add_box(bm, (0, 0, 0.72), (0.26, 1.60, 0.26), color="#e2b444")
    ac.add_box(bm, (0, 0, 0.72), (0.26, 0.26, 1.54), color="#e2b444")
    for sx, sy in ((0, -0.82), (0, 0.82), (-0.82, 0), (0.82, 0)):
        ac.add_ellipsoid(bm, (sx, sy, 0.72), (0.12, 0.12, 0.12), u_seg=7, v_seg=5, color="#ffe26e")
    ac.add_ellipsoid(bm, (0, 0, 1.50), (0.15, 0.15, 0.08), u_seg=8, v_seg=5, color="#ffe26e")
    return export_clean_prop("prop_push_boulder", bm)


def build_locked_gate():
    bm = ac.new_bmesh()
    for sx in (-1.38, 1.38):
        ac.add_box(bm, (sx, 0, 0.18), (0.64, 0.64, 0.36), color="#68645c")
        ac.add_box(bm, (sx, 0, 1.52), (0.48, 0.48, 2.52), color="#8c887e")
        ac.add_box(bm, (sx, 0, 2.86), (0.66, 0.66, 0.24), color="#6e6a62")
        ac.add_crystal_prism(bm, (sx, 0, 3.00), (0, 0, 1), 0.38, 0.14, color="#f2c444")
    # アーチまぐさ＋中央紋章
    ac.add_box(bm, (0, 0, 2.74), (3.18, 0.46, 0.36), color="#76726a")
    ac.add_box(bm, (0, 0, 2.98), (2.24, 0.38, 0.20), color="#646058")
    # 鉄格子 7 本（穂先付き）＋上下横バー
    for x in (-0.96, -0.64, -0.32, 0.0, 0.32, 0.64, 0.96):
        add_cyl(bm, (x, 0, 1.32), 0.052, 0.052, 2.52, segs=6, color="#424852")
        add_cyl(bm, (x, 0, 2.56), 0.08, 0.015, 0.18, segs=4, color="#5c6472")
    for z in (0.44, 1.32, 2.20):
        ac.add_box(bm, (0, 0, z), (2.32, 0.14, 0.14), color="#484e58")
    # 重厚な黄金錠前＋鎖風リング
    ac.add_box(bm, (0, -0.10, 1.32), (0.50, 0.16, 0.54), color="#e6b83c")
    ac.add_box(bm, (0, -0.18, 1.32), (0.14, 0.06, 0.20), color="#2d261e")
    ac.add_box(bm, (0, -0.10, 1.64), (0.34, 0.10, 0.18), color="#d8a228")
    return export_clean_prop("prop_locked_gate", bm)


def build_nushi_nest():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.22), 1.92, 1.68, 0.44, segs=16, color="#6d4e30")
    add_cyl(bm, (0, 0, 0.36), 1.28, 1.28, 0.24, segs=16, color="#b8945e")
    # 巣を囲む枝・石片リング（2段組みで立体的）
    for layer, z, rad, col in ((0, 0.44, 1.56, "#5c4228"), (1, 0.62, 1.44, "#7a5a38")):
        for i in range(12):
            a = (i / 12.0) * 2 * math.pi + layer * 0.26
            ac.add_box(bm, (math.cos(a) * rad, math.sin(a) * rad, z), (0.72, 0.20, 0.22), color=col,
                       rot_mat=Matrix.Rotation(a + 0.38, 4, "Z") @ Matrix.Rotation(0.22, 4, "Y"))
    # 羽・黄金草のアクセント
    for i in range(6):
        a = i * math.pi / 3 + 0.15
        ac.add_ellipsoid(bm, (math.cos(a) * 1.10, math.sin(a) * 1.10, 0.56), (0.32, 0.14, 0.06), u_seg=6, v_seg=4, color="#e8c85a")
    # 輝く大型タマゴ＋斑点装飾
    ac.add_ellipsoid(bm, (0, 0, 0.86), (0.46, 0.46, 0.60), u_seg=14, v_seg=9, color="#faf0c2", smooth=True)
    for ang, z, col in ((0.4, 0.92, "#46c8e8"), (2.1, 0.78, "#f4a438"), (4.2, 1.02, "#46c8e8"), (5.3, 0.74, "#72d878")):
        ac.add_ellipsoid(bm, (math.cos(ang) * 0.40, math.sin(ang) * 0.40, z), (0.12, 0.12, 0.12), u_seg=7, v_seg=5, color=col, smooth=True)
    return export_clean_prop("prop_nushi_nest", bm)


def build_treasure_crystal():
    bm = ac.new_bmesh()
    rng = random.Random(77)
    ac.add_icosphere(bm, (0, 0, 0.32), (0.88, 0.82, 0.40), subdivisions=2, noise=0.12, rng=rng,
                     color="#5c5864", top_color="#787482", top_thresh=0.45, smooth=False)
    for ang, tilt, ln, rad, col in [
        (0.2, 0.14, 1.52, 0.25, "#3ee2ff"),
        (1.6, 0.34, 1.12, 0.20, "#f4d248"),
        (2.8, 0.30, 1.18, 0.22, "#78f4ff"),
        (4.1, 0.38, 0.96, 0.18, "#ffe478"),
        (5.2, 0.46, 0.84, 0.16, "#28b8e6"),
        (0.9, 0.48, 0.72, 0.14, "#c8fbff"),
    ]:
        d = Vector((math.cos(ang) * tilt, math.sin(ang) * tilt, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(ang) * 0.26, math.sin(ang) * 0.26, 0.28), tuple(d), ln, rad, color=col)
    return export_clean_prop("prop_treasure_crystal", bm)


def build_healing_spring():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.18), 1.62, 1.54, 0.36, segs=16, color="#868c84")
    add_cyl(bm, (0, 0, 0.32), 1.28, 1.28, 0.24, segs=16, color="#3ed8eb")
    add_cyl(bm, (0, 0, 0.45), 0.72, 0.72, 0.04, segs=14, color="#8ef6ff")
    # 縁の石塊 10 個＋苔
    for i in range(10):
        a = (i / 10.0) * 2 * math.pi
        rad = 1.44 + (0.04 if i % 2 == 0 else -0.04)
        ac.add_ellipsoid(bm, (math.cos(a) * rad, math.sin(a) * rad, 0.42), (0.34, 0.26, 0.22),
                         u_seg=7, v_seg=5, color="#7c857c" if i % 2 == 0 else "#929a90", smooth=False)
        if i % 3 == 0:
            ac.add_ellipsoid(bm, (math.cos(a + 0.1) * (rad - 0.08), math.sin(a + 0.1) * (rad - 0.08), 0.56), (0.18, 0.14, 0.08), u_seg=6, v_seg=4, color="#58a448")
    # 蓮の花 2 輪＋湧き上がる光玉
    for lx, ly in ((-0.68, -0.42), (0.64, 0.46)):
        add_cyl(bm, (lx, ly, 0.46), 0.24, 0.24, 0.03, segs=9, color="#48a84e")
        ac.add_ellipsoid(bm, (lx, ly, 0.51), (0.12, 0.12, 0.08), u_seg=7, v_seg=5, color="#ffb8d4", smooth=True)
    ac.add_ellipsoid(bm, (0, 0, 0.92), (0.26, 0.26, 0.26), u_seg=10, v_seg=7, color="#d4fffc", smooth=True)
    ac.add_crystal_prism(bm, (0, 0, 0.46), (0, 0, 1), 0.34, 0.12, color="#84f4ff")
    return export_clean_prop("prop_healing_spring", bm)


# ══ 新バイオーム環境小物 12 点 ══

def build_bamboo_grove():
    bm = ac.new_bmesh()
    stalks = [
        (-0.46, -0.26, 3.8, 0.085, 0.04),
        ( 0.06,  0.14, 4.4, 0.095, -0.03),
        ( 0.48, -0.16, 3.3, 0.078, 0.05),
        (-0.18,  0.44, 3.9, 0.082, -0.04),
        ( 0.26, -0.42, 2.7, 0.068, 0.06),
    ]
    for x, y, h, r, lean in stalks:
        tilt = Matrix.Rotation(lean, 4, "Y")
        add_cyl(bm, (x, y, h * 0.5), r, r * 0.84, h, segs=6, color="#4e9e44", rot_mat=tilt)
        for z in (h * 0.28, h * 0.58, h * 0.85):
            add_cyl(bm, (x + lean * z, y, z), r * 1.22, r * 1.22, 0.06, segs=6, color="#8cd268", rot_mat=tilt)
        tx = x + lean * h
        ac.add_ellipsoid(bm, (tx + 0.24, y, h - 0.22), (0.56, 0.32, 0.22), u_seg=6, v_seg=3, color="#3a8636", smooth=False)
        ac.add_ellipsoid(bm, (tx - 0.22, y + 0.18, h - 0.58), (0.48, 0.28, 0.18), u_seg=6, v_seg=3, color="#62be54", smooth=False)
        ac.add_ellipsoid(bm, (tx + 0.06, y - 0.22, h - 0.92), (0.40, 0.24, 0.16), u_seg=5, v_seg=3, color="#4aa042", smooth=False)
    # 根元のタケノコ 2 本
    add_cyl(bm, (-0.12, -0.22, 0.22), 0.10, 0.02, 0.44, segs=6, color="#b89858")
    add_cyl(bm, (0.34, 0.26, 0.16), 0.08, 0.02, 0.32, segs=6, color="#c8a862")
    return export_clean_prop("prop_bamboo_grove", bm)


def build_cherry_tree():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.35), 0.48, 0.32, 0.70, segs=10, color="#583826", smooth=True)
    add_cyl(bm, (0, 0, 1.32), 0.32, 0.20, 1.65, segs=10, color="#6e4632", smooth=True)
    for a in (0.3, 2.4, 4.5):
        ac.add_cone_cyl(bm, (0, 0, 1.95), (math.cos(a) * 0.92, math.sin(a) * 0.92, 2.75), 0.14, 0.06, segments=7, color="#6e4632")
    blobs = [
        ((0, 0, 3.45), (1.48, 1.38, 0.95), "#f8a8c4"),
        ((-0.92, -0.35, 2.90), (0.98, 0.90, 0.74), "#ffc4dc"),
        ((0.92, 0.28, 2.96), (1.02, 0.92, 0.76), "#f08ab0"),
        ((0.12, -0.82, 2.98), (0.88, 0.80, 0.68), "#ffd4e4"),
        ((-0.24, 0.82, 3.12), (0.86, 0.78, 0.66), "#fa9ec0"),
        ((0.46, 0.08, 3.92), (0.72, 0.68, 0.50), "#ffe0ec"),
    ]
    for pos, rad, col in blobs:
        ac.add_ellipsoid(bm, pos, rad, u_seg=10, v_seg=7, color=col, smooth=True)
    # 根元の落ち花びら溜まり
    for k in range(5):
        a = k * 2 * math.pi / 5
        ac.add_ellipsoid(bm, (math.cos(a) * 0.95, math.sin(a) * 0.95, 0.03), (0.28, 0.22, 0.03), u_seg=6, v_seg=3, color="#ffc4dc")
    return export_clean_prop("prop_cherry_tree", bm)


def build_floating_rock():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 1.38), 1.44, 1.32, 0.28, segs=12, color="#4fb852")
    add_cyl(bm, (0, 0, 1.50), 1.18, 1.08, 0.08, segs=12, color="#72d266")
    add_cyl(bm, (0, 0, 0.64), 0.16, 1.36, 1.26, segs=12, color="#7f8794")
    # 浮力を生むクリスタル 3 本＋岩肌段差
    ac.add_crystal_prism(bm, (0, 0, 0.44), (0, 0, -1), 0.48, 0.24, color="#6ee8ff")
    for k in range(3):
        a = k * 2 * math.pi / 3
        ac.add_crystal_prism(bm, (math.cos(a) * 0.54, math.sin(a) * 0.54, 0.72), (math.cos(a) * 0.25, math.sin(a) * 0.25, -1), 0.36, 0.12, color="#a8f4ff")
        # 上面の小さな遺跡石
        ac.add_box(bm, (math.cos(a + 0.5) * 0.68, math.sin(a + 0.5) * 0.68, 1.62), (0.26, 0.22, 0.20), color="#d0d8e2",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
    return export_clean_prop("prop_floating_rock", bm)


def build_sky_pillar():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.16), (1.32, 1.32, 0.32), color="#c4d0dc")
    ac.add_box(bm, (0, 0, 0.42), (1.06, 1.06, 0.20), color="#e2eaf2")
    # 溝入り神殿柱（縦リブ 8 本）
    add_cyl(bm, (0, 0, 1.88), 0.42, 0.36, 2.76, segs=16, color="#f2f6fa", smooth=True)
    for k in range(8):
        a = k * math.pi / 4
        add_cyl(bm, (math.cos(a) * 0.38, math.sin(a) * 0.38, 1.88), 0.055, 0.048, 2.68, segs=6, color="#dce4ee")
    ac.add_box(bm, (0, 0, 3.36), (1.16, 1.16, 0.24), color="#e6b84c")
    ac.add_box(bm, (0, 0, 3.54), (0.86, 0.86, 0.12), color="#f2f6fa")
    ac.add_crystal_prism(bm, (0, 0, 3.60), (0, 0, 1), 0.72, 0.22, color="#78e4ff")
    # 柱中腹の黄金装飾帯
    add_cyl(bm, (0, 0, 2.48), 0.43, 0.43, 0.10, segs=12, color="#e6b84c")
    return export_clean_prop("prop_sky_pillar", bm)


def build_amethyst_spire():
    bm = ac.new_bmesh()
    rng = random.Random(317)
    ac.add_icosphere(bm, (0, 0, 0.18), (0.72, 0.68, 0.24), subdivisions=1, noise=0.14, rng=rng, color="#484256")
    for ang, tilt, ln, rad, col in [
        (0.0, 0.05, 2.52, 0.40, "#9658e8"),
        (1.3, 0.32, 1.62, 0.28, "#b882ff"),
        (2.6, 0.38, 1.38, 0.25, "#743ec4"),
        (3.8, 0.36, 1.24, 0.22, "#d0a4ff"),
        (5.0, 0.44, 1.08, 0.20, "#a86cf4"),
        (0.6, 0.48, 0.86, 0.16, "#e4c8ff"),
    ]:
        d = Vector((math.cos(ang) * tilt, math.sin(ang) * tilt, 1.0)).normalized()
        ac.add_crystal_prism(bm, (math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.10), tuple(d), ln, rad, color=col)
    return export_clean_prop("prop_amethyst_spire", bm)


def build_coral_cluster():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.14), 0.78, 0.66, 0.28, segs=12, color="#b8aa90")
    branches = [
        ((0, 0, 0.22), (0.05, 0.05, 1.0), 1.02, 0.14, "#f46878"),
        ((-0.32, 0.15, 0.20), (-0.42, 0.18, 1.0), 0.84, 0.12, "#ff8862"),
        ((0.34, -0.12, 0.20), (0.45, -0.16, 1.0), 0.88, 0.12, "#f8a83c"),
        ((0.08, 0.34, 0.20), (0.12, 0.44, 1.0), 0.74, 0.11, "#e85498"),
        ((-0.18, -0.34, 0.20), (-0.28, -0.42, 1.0), 0.68, 0.10, "#ff92a8"),
    ]
    for p0, dv, ln, r, col in branches:
        v = Vector(dv).normalized()
        p1 = Vector(p0) + v * ln
        ac.add_cone_cyl(bm, p0, tuple(p1), r, r * 0.62, segments=8, color=col, smooth=True)
        ac.add_ellipsoid(bm, tuple(p1), (r * 0.96, r * 0.96, r * 0.96), u_seg=8, v_seg=6, color=col, smooth=True)
        # 副分岐
        side = Vector((-v.y, v.x, 0.35)).normalized()
        pm = Vector(p0) + v * (ln * 0.55)
        pe = pm + side * (ln * 0.38)
        ac.add_cone_cyl(bm, tuple(pm), tuple(pe), r * 0.72, r * 0.45, segments=7, color=col, smooth=True)
        ac.add_ellipsoid(bm, tuple(pe), (r * 0.68, r * 0.68, r * 0.68), u_seg=7, v_seg=5, color=col, smooth=True)
    # 巻貝アクセント
    ac.add_ellipsoid(bm, (0.42, -0.42, 0.26), (0.14, 0.10, 0.10), u_seg=7, v_seg=5, color="#f6e4c4")
    return export_clean_prop("prop_coral_cluster", bm)


def build_onsen_tub():
    bm = ac.new_bmesh()
    # 檜桶＋外枠リム（中央は中空の青緑湯面！）＋竹タガ＋浮かぶ柚子＋木桶＋竹の湯口＋湯気球
    add_cyl(bm, (0, 0, 0.42), 1.40, 1.48, 0.84, segs=18, color="#be884e", smooth=True)
    # 縁のリング（18本の弧板で囲んで中身を水面にする）
    for k in range(18):
        a = k * 2 * math.pi / 18
        ac.add_box(bm, (math.cos(a) * 1.38, math.sin(a) * 1.38, 0.88), (0.20, 0.52, 0.14), color="#d29a5c",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
    # 湯水面（縁より少し低く光るターコイズ）
    add_cyl(bm, (0, 0, 0.845), 1.30, 1.30, 0.03, segs=18, color="#48dcf0")
    add_cyl(bm, (0, 0, 0.862), 0.78, 0.78, 0.015, segs=14, color="#92f6ff")
    for z in (0.24, 0.64):
        add_cyl(bm, (0, 0, z), 1.49, 1.49, 0.075, segs=18, color="#4e3822")
    # 浮く柚子 4 個
    for ang, r in ((0.4, 0.62), (1.9, 0.48), (3.5, 0.72), (5.0, 0.42)):
        ac.add_ellipsoid(bm, (math.cos(ang) * r, math.sin(ang) * r, 0.89), (0.095, 0.095, 0.08), u_seg=7, v_seg=5, color="#ffe044", smooth=True)
    # 縁の木桶
    add_cyl(bm, (1.18, -0.58, 1.02), 0.18, 0.21, 0.18, segs=12, color="#d6a468")
    add_cyl(bm, (1.18, -0.58, 1.00), 0.215, 0.215, 0.03, segs=12, color="#4e3822")
    # 竹の湯口＋節
    add_cyl(bm, (0, 1.42, 0.78), 0.085, 0.085, 1.32, segs=8, color="#58a446")
    add_cyl(bm, (0, 1.15, 1.16), 0.065, 0.055, 0.66, segs=8, color="#58a446", rot_mat=Matrix.Rotation(1.25, 4, "X"))
    # 湯水柱
    add_cyl(bm, (0, 0.84, 0.99), 0.04, 0.06, 0.28, segs=7, color="#c8fbff", smooth=True)
    # ふんわり湯気
    for pos, r in (((0.2, 0.2, 1.24), 0.22), ((-0.3, -0.1, 1.38), 0.18), ((0.0, 0.4, 1.50), 0.15)):
        ac.add_ellipsoid(bm, pos, (r, r, r * 0.78), u_seg=7, v_seg=5, color="#f4fbff", smooth=True)
    return export_clean_prop("prop_onsen_tub", bm)


def build_paper_lantern_row():
    bm = ac.new_bmesh()
    for sx in (-1.38, 1.38):
        add_cyl(bm, (sx, 0, 0.10), 0.20, 0.16, 0.20, segs=6, color="#7e828a")
        add_cyl(bm, (sx, 0, 1.30), 0.095, 0.082, 2.52, segs=8, color="#5c3c24")
        ac.add_box(bm, (sx, 0, 2.56), (0.28, 0.28, 0.08), color="#3a2818")
    add_cyl(bm, (0, 0, 2.38), 0.036, 0.036, 2.86, segs=7, color="#3a2818",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    for i, x in enumerate((-0.90, -0.30, 0.30, 0.90)):
        col = "#ff5440" if i % 2 == 0 else "#ffe066"
        ac.add_cone_cyl(bm, (x, 0, 2.38), (x, 0, 2.24), 0.015, 0.015, segments=5, color="#2e2218")
        ac.add_ellipsoid(bm, (x, 0, 2.00), (0.19, 0.19, 0.26), u_seg=10, v_seg=7, color=col, smooth=True)
        add_cyl(bm, (x, 0, 2.24), 0.10, 0.10, 0.05, segs=8, color="#2b221e")
        add_cyl(bm, (x, 0, 1.76), 0.09, 0.09, 0.05, segs=8, color="#2b221e")
        ac.add_cone_cyl(bm, (x, 0, 1.74), (x, 0, 1.60), 0.024, 0.012, segments=5, color="#d83828" if i % 2 == 0 else "#f2b830")
    return export_clean_prop("prop_paper_lantern_row", bm)


def build_wooden_cart():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.62), (1.18, 1.68, 0.14), color="#825630")
    # 側板＆格子柵
    for sx in (-0.56, 0.56):
        ac.add_box(bm, (sx, 0, 0.88), (0.08, 1.68, 0.44), color="#9c6c3e")
        ac.add_box(bm, (sx, 0, 1.12), (0.10, 1.72, 0.06), color="#6e4828")
    for sy in (-0.82, 0.82):
        ac.add_box(bm, (0, sy, 0.88), (1.18, 0.08, 0.44), color="#8c5e34")
    # 荷台の穀物袋＆木箱
    ac.add_ellipsoid(bm, (-0.22, 0.24, 0.96), (0.28, 0.36, 0.24), u_seg=8, v_seg=6, color="#e0c282", smooth=True)
    ac.add_ellipsoid(bm, (0.24, 0.32, 0.94), (0.24, 0.32, 0.22), u_seg=8, v_seg=6, color="#cfa968", smooth=True)
    ac.add_box(bm, (0.02, -0.34, 0.92), (0.58, 0.48, 0.44), color="#b88446")
    # スポーク付き車輪
    for sx in (-0.68, 0.68):
        add_cyl(bm, (sx, 0, 0.42), 0.42, 0.42, 0.10, segs=16, color="#583a20",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
        add_cyl(bm, (sx, 0, 0.42), 0.34, 0.34, 0.11, segs=14, color="#865830",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
        add_cyl(bm, (sx, 0, 0.42), 0.10, 0.10, 0.14, segs=10, color="#3c424d",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    # 引き手バー (-Y)＋横棒＋前足
    for sx in (-0.38, 0.38):
        ac.add_box(bm, (sx, -1.24, 0.58), (0.09, 0.96, 0.09), color="#78502e")
        ac.add_box(bm, (sx, -0.78, 0.30), (0.08, 0.08, 0.60), color="#684426")
    ac.add_box(bm, (0, -1.68, 0.58), (0.86, 0.08, 0.08), color="#5c3c22")
    return export_clean_prop("prop_wooden_cart", bm)


def build_fishing_rod_rack():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.08), (1.32, 0.56, 0.16), color="#7a5432")
    for sx in (-0.56, 0.56):
        ac.add_box(bm, (sx, 0, 0.66), (0.12, 0.14, 1.12), color="#7a5432")
        ac.add_box(bm, (sx, 0, 0.24), (0.14, 0.42, 0.10), color="#5e3e22")
    ac.add_box(bm, (0, 0, 1.14), (1.26, 0.14, 0.10), color="#986c42")
    # 立てかけた釣り竿 4 本＋リール＋糸玉
    for i, x in enumerate((-0.42, -0.14, 0.14, 0.42)):
        col = ["#d8543c", "#3a88d4", "#e6b83c", "#38b878"][i]
        add_cyl(bm, (x, 0.04, 1.08), 0.036, 0.012, 2.02, segs=7, color=col,
                rot_mat=Matrix.Rotation(0.14, 4, "X"))
        add_cyl(bm, (x + 0.05, -0.02, 0.46), 0.065, 0.065, 0.06, segs=8, color="#d8e0e8",
                rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "Y"))
    # 小さな木バケツ
    add_cyl(bm, (0.86, 0.0, 0.18), 0.16, 0.20, 0.36, segs=10, color="#9e6e3e")
    add_cyl(bm, (0.86, 0.0, 0.35), 0.18, 0.18, 0.03, segs=10, color="#48b8dc")
    return export_clean_prop("prop_fishing_rod_rack", bm)


def build_camp_flag():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.12), 0.38, 0.28, 0.24, segs=8, color="#727780")
    add_cyl(bm, (0, 0, 0.26), 0.22, 0.18, 0.08, segs=8, color="#585d66")
    add_cyl(bm, (0, 0, 1.54), 0.058, 0.044, 2.86, segs=8, color="#6e4b2c")
    ac.add_ellipsoid(bm, (0, 0, 3.00), (0.09, 0.09, 0.09), u_seg=8, v_seg=6, color="#e6b83c", smooth=True)
    # 波打つ旗布 3 セグメント＋紋章
    for i, (ox, oz, w, col, rot_z) in enumerate([
        (0.28, 2.50, 0.46, "#e85438", 0.06),
        (0.68, 2.48, 0.42, "#dc4830", -0.09),
        (1.04, 2.46, 0.36, "#f2a838", 0.12),
    ]):
        ac.add_box(bm, (ox, math.sin(i * 1.4) * 0.04, oz), (w, 0.05, 0.62 - i * 0.04), color=col,
                   rot_mat=Matrix.Rotation(rot_z, 4, "Z"))
    ac.add_box(bm, (0.58, -0.05, 2.50), (0.30, 0.03, 0.30), color="#fff2a8",
               rot_mat=Matrix.Rotation(math.pi * 0.25, 4, "Y"))
    return export_clean_prop("prop_camp_flag", bm)


def build_weather_vane():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.12), 0.42, 0.34, 0.24, segs=8, color="#7a8088")
    add_cyl(bm, (0, 0, 0.30), 0.26, 0.20, 0.16, segs=8, color="#9298a2")
    add_cyl(bm, (0, 0, 1.24), 0.052, 0.042, 2.02, segs=8, color="#424a56")
    ac.add_ellipsoid(bm, (0, 0, 1.56), (0.11, 0.11, 0.11), u_seg=8, v_seg=6, color="#d8b044")
    # 方位バー＋4先端の球飾り
    ac.add_box(bm, (0, 0, 1.82), (1.06, 0.06, 0.06), color="#d8b044")
    ac.add_box(bm, (0, 0, 1.82), (0.06, 1.06, 0.06), color="#d8b044")
    for px, py in ((-0.56, 0), (0.56, 0), (0, -0.56), (0, 0.56)):
        ac.add_ellipsoid(bm, (px, py, 1.82), (0.06, 0.06, 0.06), u_seg=6, v_seg=4, color="#ffe066")
    # 矢＋鳥シルエット＋羽飾り
    ac.add_box(bm, (0, 0, 2.18), (0.08, 1.18, 0.08), color="#e6b83c")
    add_cyl(bm, (0, -0.66, 2.18), 0.12, 0.015, 0.24, segs=4, color="#ffe066",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    ac.add_box(bm, (0, 0.52, 2.26), (0.06, 0.26, 0.28), color="#d85438")
    ac.add_ellipsoid(bm, (0, -0.10, 2.38), (0.13, 0.26, 0.16), u_seg=9, v_seg=6, color="#f2c844", smooth=True)
    ac.add_box(bm, (0, 0.14, 2.48), (0.06, 0.22, 0.18), color="#ffaa38", rot_mat=Matrix.Rotation(-0.4, 4, "X"))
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
    draw.text((12, 12), "P4 v2 — 24 Upgraded Field Tools, Gimmicks & Biome Props", fill=(25, 28, 36))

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
