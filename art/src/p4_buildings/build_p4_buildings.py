#!/usr/bin/env python3
"""
新バイオーム・バトル施設・探索拠点用の建物 10 棟（v2 建築ディテール刷新版）を
Blender 4.0.2 で造形し、public/models/building/*.glb へ書き出すスクリプト。

v2 改善点:
  - 144〜1,312 tris の箱型モデルを、瓦リブ・軒垂木・隅棟・石積み目地・アーチ窓・
    篝火鉢・提灯・手すり欄干・階段段鼻付きの 1,600〜3,300 tris 建築モデルへ一括刷新
  - 既存の (W, D) フットプリント・Z=0 接地・正面 +Z（Blender -Y）向きを厳密維持
  - 単一材質（拡張なし）・BYTE_COLOR sRGB 頂点カラー完全準拠

実行:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p4_buildings/build_p4_buildings.py
"""

import math
import os
import sys
import tempfile
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "p1_buildings")))
import art_common as ac
import build_buildings as bb

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "building")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p4_buildings", "p4_buildings_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=12, color="#888888", smooth=False, rot_mat=None):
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


def add_hip_roof(bm, cx, cy, z_base, w_bot, d_bot, w_top, d_top, height, color="#3B4D6B"):
    """寄棟・入母屋風の台形屋根プリズムを追加。"""
    hb_x, hb_y = w_bot * 0.5, d_bot * 0.5
    ht_x, ht_y = w_top * 0.5, d_top * 0.5
    z_top = z_base + height
    v = [
        bm.verts.new((cx - hb_x, cy - hb_y, z_base)),
        bm.verts.new((cx + hb_x, cy - hb_y, z_base)),
        bm.verts.new((cx + hb_x, cy + hb_y, z_base)),
        bm.verts.new((cx - hb_x, cy + hb_y, z_base)),
        bm.verts.new((cx - ht_x, cy - ht_y, z_top)),
        bm.verts.new((cx + ht_x, cy - ht_y, z_top)),
        bm.verts.new((cx + ht_x, cy + ht_y, z_top)),
        bm.verts.new((cx - ht_x, cy + ht_y, z_top)),
    ]
    faces = []
    for quad in [
        (v[0], v[3], v[2], v[1]),
        (v[4], v[5], v[6], v[7]),
        (v[0], v[1], v[5], v[4]),
        (v[1], v[2], v[6], v[5]),
        (v[2], v[3], v[7], v[6]),
        (v[3], v[0], v[4], v[7]),
    ]:
        faces.append(bm.faces.new(quad))
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    ac.paint_faces(bm, faces, color)
    return faces


def add_tiled_hip_roof(bm, cx, cy, z_base, w_bot, d_bot, w_top, d_top, height,
                       roof_col="#3B4D6B", rib_col="#2B3850", ridge_col="#d8a842",
                       rafter_col="#624228", n_tiers=3, n_ribs_x=6, n_ribs_y=4, finial=False):
    """軒垂木・段瓦リブ・隅棟・大棟・鬼瓦を備えた高精細寄棟屋根。"""
    # 1) 軒下の木製垂木（前面・背面・左右）
    if rafter_col:
        hb_x, hb_y = w_bot * 0.5, d_bot * 0.5
        for i in range(max(3, n_ribs_x)):
            rx = cx - hb_x * 0.86 + (hb_x * 1.72) * (i / max(1, n_ribs_x - 1))
            ac.add_box(bm, (rx, cy - hb_y + 0.18, z_base - 0.06), (0.10, 0.36, 0.10), color=rafter_col)
            ac.add_box(bm, (rx, cy + hb_y - 0.18, z_base - 0.06), (0.10, 0.36, 0.10), color=rafter_col)
        for j in range(max(2, n_ribs_y)):
            ry = cy - hb_y * 0.82 + (hb_y * 1.64) * (j / max(1, n_ribs_y - 1))
            ac.add_box(bm, (cx - hb_x + 0.18, ry, z_base - 0.06), (0.36, 0.10, 0.10), color=rafter_col)
            ac.add_box(bm, (cx + hb_x - 0.18, ry, z_base - 0.06), (0.36, 0.10, 0.10), color=rafter_col)

    # 2) 段重ねの屋根本体＋横瓦段
    for ti in range(n_tiers):
        t0 = ti / float(n_tiers)
        t1 = (ti + 1) / float(n_tiers)
        wb = w_bot + (w_top - w_bot) * t0 + 0.06
        db = d_bot + (d_top - d_bot) * t0 + 0.06
        wt = w_bot + (w_top - w_bot) * t1
        dt = d_bot + (d_top - d_bot) * t1
        zb = z_base + height * t0
        hh = height / float(n_tiers)
        add_hip_roof(bm, cx, cy, zb, wb, db, wt, dt, hh, color=roof_col if ti % 2 == 0 else rib_col)

    # 3) 前後斜面の縦瓦リブ
    z_top = z_base + height
    for i in range(n_ribs_x):
        u = (i + 0.5) / float(n_ribs_x)
        x0 = cx - w_bot * 0.44 + w_bot * 0.88 * u
        x1 = cx - w_top * 0.44 + w_top * 0.88 * u
        for sy in (-1.0, 1.0):
            p0 = Vector((x0, cy + sy * (d_bot * 0.5 - 0.02), z_base + 0.02))
            p1 = Vector((x1, cy + sy * (d_top * 0.5 + 0.01), z_top + 0.02))
            ac.add_cone_cyl(bm, p0, p1, 0.055, 0.045, segments=5, color=rib_col, smooth=False)

    # 4) 四隅の隅棟（角リブ）
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            p0 = Vector((cx + sx * w_bot * 0.5, cy + sy * d_bot * 0.5, z_base + 0.04))
            p1 = Vector((cx + sx * w_top * 0.5, cy + sy * d_top * 0.5, z_top + 0.04))
            ac.add_cone_cyl(bm, p0, p1, 0.09, 0.07, segments=6, color=ridge_col, smooth=False)
            # 軒先の小さな反り飾り
            ac.add_box(bm, (p0.x + sx * 0.05, p0.y + sy * 0.05, p0.z + 0.06), (0.16, 0.16, 0.14), color=ridge_col)

    # 5) 大棟＋任意の鬼瓦／宝珠
    if w_top >= 0.35 or d_top >= 0.35:
        ac.add_box(bm, (cx, cy, z_top + 0.08), (max(0.32, w_top + 0.24), max(0.32, d_top + 0.16), 0.22), color=ridge_col)
    if finial:
        if w_top >= 0.8:
            for sx in (-1.0, 1.0):
                ac.add_box(bm, (cx + sx * (w_top * 0.5 + 0.08), cy, z_top + 0.24), (0.24, 0.26, 0.38), color=ridge_col)
        else:
            add_cyl(bm, (cx, cy, z_top + 0.30), 0.16, 0.03, 0.52, segs=8, color=ridge_col)
            ac.add_ellipsoid(bm, (cx, cy, z_top + 0.20), (0.20, 0.20, 0.18), u_seg=8, v_seg=5, color=ridge_col, smooth=False)


def add_stone_course_band(bm, cx, cy, z_base, w, d, h, n_courses=2, col_a="#8e8a80", col_b="#a29e92"):
    """石垣・基礎に立体的な交互ブロック目地を付ける。"""
    ch = h / float(n_courses)
    for ci in range(n_courses):
        zc = z_base + (ci + 0.5) * ch
        col = col_a if ci % 2 == 0 else col_b
        ac.add_box(bm, (cx, cy, zc), (w, d, ch * 0.94), color=col)
        # 四隅の控え石（少し外へ出す）
        off = 0.06 if ci % 2 == 0 else 0.02
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                ac.add_box(bm, (cx + sx * (w * 0.5 - 0.18), cy + sy * (d * 0.5 - 0.18), zc),
                           (0.42 + off, 0.42 + off, ch * 0.96), color=col_b if ci % 2 == 0 else col_a)


def add_brazier(bm, x, y, z_ground, scale=1.0, stone_col="#6c6e72", flame_col="#ff8a24", core_col="#fff07a"):
    """篝火鉢（石台＋受け鉢＋二層炎）。"""
    s = scale
    add_cyl(bm, (x, y, z_ground + 0.30 * s), 0.28 * s, 0.22 * s, 0.60 * s, segs=6, color=stone_col)
    add_cyl(bm, (x, y, z_ground + 0.68 * s), 0.24 * s, 0.36 * s, 0.22 * s, segs=6, color="#484a50")
    add_cyl(bm, (x, y, z_ground + 0.98 * s), 0.22 * s, 0.03 * s, 0.52 * s, segs=7, color=flame_col)
    add_cyl(bm, (x, y, z_ground + 0.92 * s), 0.12 * s, 0.02 * s, 0.36 * s, segs=6, color=core_col)


def add_hanging_lantern(bm, x, y, z_top, color="#ff6044", glow="#ffe888", cap="#38343a"):
    """吊り提灯（紐＋上下口金＋膨らみ胴＋ほのかな灯心帯）。"""
    add_cyl(bm, (x, y, z_top - 0.12), 0.02, 0.02, 0.24, segs=5, color=cap)
    add_cyl(bm, (x, y, z_top - 0.25), 0.10, 0.10, 0.06, segs=8, color=cap)
    ac.add_ellipsoid(bm, (x, y, z_top - 0.46), (0.18, 0.18, 0.22), u_seg=10, v_seg=6, color=color, smooth=True)
    add_cyl(bm, (x, y, z_top - 0.46), 0.185, 0.185, 0.10, segs=10, color=glow)
    add_cyl(bm, (x, y, z_top - 0.67), 0.10, 0.10, 0.06, segs=8, color=cap)


def add_arched_window(bm, pos, w, h, frame_col="#544232", glass_col="#ffdc88", facing="-Y"):
    """枠・格子・アーチ頭・窓台付きの窓。"""
    x, y, z = pos
    if facing in ("-Y", "+Y"):
        sy = -1.0 if facing == "-Y" else 1.0
        ac.add_box(bm, (x, y + sy * 0.05, z), (w + 0.16, 0.12, h + 0.14), color=frame_col)
        ac.add_box(bm, (x, y + sy * 0.08, z), (w, 0.06, h), color=glass_col)
        ac.add_box(bm, (x, y + sy * 0.11, z), (0.06, 0.05, h), color=frame_col)
        ac.add_box(bm, (x, y + sy * 0.11, z), (w, 0.05, 0.06), color=frame_col)
        # 窓台
        ac.add_box(bm, (x, y + sy * 0.12, z - h * 0.5 - 0.09), (w + 0.28, 0.18, 0.10), color=frame_col)
        # 上部小アーチ帽
        ac.add_ellipsoid(bm, (x, y + sy * 0.07, z + h * 0.5 + 0.02), (w * 0.54, 0.09, 0.24), u_seg=10, v_seg=5, color=frame_col, smooth=False)
    else:
        sx = 1.0 if facing == "+X" else -1.0
        ac.add_box(bm, (x + sx * 0.05, y, z), (0.12, w + 0.16, h + 0.14), color=frame_col)
        ac.add_box(bm, (x + sx * 0.08, y, z), (0.06, w, h), color=glass_col)
        ac.add_box(bm, (x + sx * 0.11, y, z), (0.05, 0.06, h), color=frame_col)
        ac.add_box(bm, (x + sx * 0.11, y, z), (0.05, w, 0.06), color=frame_col)
        ac.add_box(bm, (x + sx * 0.12, y, z - h * 0.5 - 0.09), (0.18, w + 0.28, 0.10), color=frame_col)


def export_clean_building(name, bm):
    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, f"{name}.glb")
    bb.export_building(name, bm, out_glb)
    return out_glb


# ── 1. 闘技場 / バトルコロシアム ──
def build_arena_colosseum():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.35), 5.6, 5.4, 0.70, segs=20, color="#c4b8a0")
    # 内側階段状観客席 2 段
    add_cyl(bm, (0, 0, 0.88), 4.65, 4.55, 0.36, segs=20, color="#b8aa90")
    add_cyl(bm, (0, 0, 1.18), 4.25, 4.18, 0.26, segs=20, color="#d2c4a8")
    # 砂の闘技リング＋中央紋章
    add_cyl(bm, (0, 0, 0.74), 4.05, 4.05, 0.12, segs=20, color="#e8d0a0")
    add_cyl(bm, (0, 0, 0.81), 1.48, 1.48, 0.05, segs=18, color="#e8dcd0")
    add_cyl(bm, (0, 0, 0.83), 1.24, 1.24, 0.05, segs=18, color="#d44e3c")
    add_cyl(bm, (0, 0, 0.85), 0.52, 0.52, 0.05, segs=14, color="#f4c844")

    n_seg = 12
    for i in range(n_seg):
        a = (i / n_seg) * 2 * math.pi
        cx, cy = math.cos(a) * 4.85, math.sin(a) * 4.85
        if abs(math.sin(a) + 1.0) < 0.12:
            continue
        # 柱礎・柱身・柱頭（2層）
        add_cyl(bm, (cx, cy, 0.84), 0.42, 0.38, 0.26, segs=8, color="#c8ba9e")
        add_cyl(bm, (cx, cy, 2.02), 0.34, 0.30, 2.25, segs=10, color="#ece2cc")
        add_cyl(bm, (cx, cy, 3.12), 0.42, 0.40, 0.22, segs=8, color="#d6c8ae")
        add_cyl(bm, (cx, cy, 3.72), 0.28, 0.26, 0.98, segs=10, color="#dfd2b8")
        add_cyl(bm, (cx, cy, 4.22), 0.36, 0.36, 0.18, segs=8, color="#f0c848")
        # 紅白・蒼の観戦旗
        add_cyl(bm, (cx, cy, 4.88), 0.055, 0.045, 1.35, segs=6, color="#7a5436")
        bcol = "#e0483e" if i % 3 == 0 else ("#f2b838" if i % 3 == 1 else "#3878c8")
        ac.add_box(bm, (cx, cy, 5.18), (0.72, 0.08, 0.46), color=bcol,
                   rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))
        ac.add_box(bm, (cx, cy, 5.18), (0.28, 0.10, 0.16), color="#fff4d0",
                   rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))

    for i in range(n_seg):
        a0 = (i / n_seg) * 2 * math.pi
        a1 = ((i + 1) / n_seg) * 2 * math.pi
        am = 0.5 * (a0 + a1)
        if abs(math.sin(am) + 1.0) < 0.22:
            continue
        mx, my = math.cos(am) * 4.85, math.sin(am) * 4.85
        rm = Matrix.Rotation(am + math.pi * 0.5, 4, "Z")
        ac.add_box(bm, (mx, my, 3.30), (2.58, 0.56, 0.52), color="#d4c4a6", rot_mat=rm)
        ac.add_box(bm, (mx, my, 3.60), (2.64, 0.62, 0.14), color="#f2e8d4", rot_mat=rm)
        ac.add_box(bm, (mx, my, 4.18), (2.58, 0.50, 0.44), color="#b84238", rot_mat=rm)
        ac.add_box(bm, (mx, my, 4.44), (2.64, 0.56, 0.14), color="#f2c444", rot_mat=rm)

    # 正面大門 (-Y)＋両脇の篝火
    for sx in (-1.40, 1.40):
        ac.add_box(bm, (sx, -4.85, 2.35), (0.88, 1.02, 3.70), color="#d6c8ae")
        ac.add_box(bm, (sx, -4.85, 4.15), (1.06, 1.18, 0.30), color="#ece2cc")
    ac.add_box(bm, (0.0, -4.85, 4.35), (4.05, 1.24, 0.88), color="#b84238")
    ac.add_box(bm, (0.0, -4.85, 4.86), (4.22, 1.38, 0.22), color="#e8ba42")
    ac.add_box(bm, (0.0, -5.49, 4.38), (1.48, 0.16, 0.58), color="#f4c842")
    ac.add_box(bm, (0.0, -5.56, 4.38), (1.16, 0.10, 0.38), color="#3a4c7a")
    add_brazier(bm, -2.35, -5.35, 0.0, scale=1.15)
    add_brazier(bm, 2.35, -5.35, 0.0, scale=1.15)
    bb.add_stone_steps(bm, 0.0, -5.55, 2.7, n_steps=3, step_h=0.22, step_d=0.36)
    return export_clean_building("bld_arena_colosseum", bm)


# ── 2. 結晶聖堂（結晶洞窟ランドマーク） ──
def build_crystal_sanctum():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.24), 4.35, 4.15, 0.48, segs=6, color="#5c5e7c")
    add_cyl(bm, (0, 0, 0.58), 3.95, 3.80, 0.28, segs=6, color="#787ca0")
    add_cyl(bm, (0, 0, 2.42), 3.05, 2.72, 3.55, segs=6, color="#dadcf0")
    # コーナー銀装飾ピラスター
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        px, py = math.cos(a) * 2.86, math.sin(a) * 2.86
        add_cyl(bm, (px, py, 2.42), 0.26, 0.22, 3.70, segs=6, color="#989cc8")
        add_cyl(bm, (px, py, 4.12), 0.34, 0.34, 0.20, segs=6, color="#72f0ff")
    # リブ付き六角尖塔屋根＋稜線銀リブ
    add_cyl(bm, (0, 0, 5.50), 3.45, 0.16, 2.90, segs=6, color="#4852a4")
    add_cyl(bm, (0, 0, 4.20), 3.60, 3.35, 0.22, segs=6, color="#7882cc")
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        p0 = Vector((math.cos(a) * 3.42, math.sin(a) * 3.42, 4.20))
        p1 = Vector((math.cos(a) * 0.16, math.sin(a) * 0.16, 6.95))
        ac.add_cone_cyl(bm, p0, p1, 0.10, 0.05, segments=6, color="#a8ecff", smooth=False)
    # 周囲を囲む多連クリスタル群
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        if abs(math.sin(a) + 1.0) < 0.25:
            continue
        bx, by = math.cos(a) * 3.38, math.sin(a) * 3.38
        col = "#72e8f8" if i % 2 == 0 else "#b486ff"
        col2 = "#b8faff" if i % 2 == 0 else "#dec0ff"
        d = Vector((math.cos(a) * 0.20, math.sin(a) * 0.20, 1.0)).normalized()
        ac.add_crystal_prism(bm, (bx, by, 0.65), d, 3.7 + (i % 2) * 0.65, 0.44, color=col)
        d2 = Vector((math.cos(a + 0.5) * 0.42, math.sin(a + 0.5) * 0.42, 1.0)).normalized()
        ac.add_crystal_prism(bm, (bx + math.cos(a + 1.2) * 0.35, by + math.sin(a + 1.2) * 0.35, 0.65), d2, 2.0, 0.28, color=col2)
    # 浮遊ルーンリング＋頂上プリズム
    for k in range(12):
        a = (k / 12.0) * 2 * math.pi
        ac.add_box(bm, (math.cos(a) * 0.95, math.sin(a) * 0.95, 7.20), (0.50, 0.09, 0.10),
                   color="#86f6ff", rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))
    ac.add_crystal_prism(bm, (0, 0, 6.85), (0, 0, 1), 1.75, 0.42, color="#86f6ff")
    # 正面神殿扉 (-Y)＋両脇水晶灯
    ac.add_box(bm, (0, -2.92, 1.92), (1.92, 0.82, 2.52), color="#565a8a")
    ac.add_box(bm, (0, -3.36, 1.80), (1.22, 0.14, 2.05), color="#2d2952")
    ac.add_box(bm, (0, -3.40, 1.80), (0.12, 0.10, 2.00), color="#7ef4ff")
    ac.add_crystal_prism(bm, (0, -3.36, 3.22), (0, -0.25, 1.0), 0.82, 0.26, color="#84f6ff")
    for sx in (-1.35, 1.35):
        ac.add_crystal_prism(bm, (sx, -3.45, 0.72), (0, 0, 1), 1.15, 0.20, color="#7ef4ff")
    bb.add_stone_steps(bm, 0.0, -3.85, 2.3, n_steps=3, step_h=0.22, step_d=0.36)
    return export_clean_building("bld_crystal_sanctum", bm)


# ── 3. 天空天文台（浮島・天空エリア） ──
def build_sky_observatory():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.30), 3.92, 3.68, 0.60, segs=16, color="#c8d4e2")
    add_cyl(bm, (0, 0, 0.70), 3.45, 3.30, 0.24, segs=16, color="#e6eef6")
    add_cyl(bm, (0, 0, 2.48), 2.90, 2.74, 3.35, segs=16, color="#f4f8fc")
    # 装飾縦列柱 8 本＋アーチ窓
    for i in range(8):
        a = (i / 8.0) * 2 * math.pi + math.pi / 8.0
        px, py = math.cos(a) * 2.86, math.sin(a) * 2.86
        if abs(math.sin(a) + 1.0) < 0.22:
            continue
        add_cyl(bm, (px, py, 2.48), 0.16, 0.14, 3.35, segs=8, color="#dce6f2")
        if i in (0, 1, 2, 3, 4, 7):
            wa = a + math.pi / 8.0
            if abs(math.sin(wa) + 1.0) > 0.30:
                wx, wy = math.cos(wa) * 2.80, math.sin(wa) * 2.80
                ac.add_box(bm, (wx, wy, 2.65), (0.68, 0.14, 1.02), color="#3a6ab8",
                           rot_mat=Matrix.Rotation(wa + math.pi * 0.5, 4, "Z"))
                ac.add_box(bm, (wx, wy, 2.65), (0.50, 0.18, 0.80), color="#92e6ff",
                           rot_mat=Matrix.Rotation(wa + math.pi * 0.5, 4, "Z"))
    # 金色アストロラーベ環状バルコニー＋手すり支柱
    add_cyl(bm, (0, 0, 4.18), 3.45, 3.38, 0.30, segs=20, color="#e6b84c")
    for i in range(12):
        a = (i / 12.0) * 2 * math.pi
        px, py = math.cos(a) * 3.32, math.sin(a) * 3.32
        add_cyl(bm, (px, py, 4.62), 0.055, 0.055, 0.62, segs=6, color="#f2cc64")
        am = a + math.pi / 12.0
        ac.add_box(bm, (math.cos(am) * 3.32, math.sin(am) * 3.32, 4.90), (1.76, 0.07, 0.07),
                   color="#e8bc4c", rot_mat=Matrix.Rotation(am + math.pi * 0.5, 4, "Z"))
    # 青いリブ付き天文ドーム
    ac.add_ellipsoid(bm, (0, 0, 4.38), (2.68, 2.68, 2.40), u_seg=18, v_seg=10, color="#3a74c4", smooth=True)
    for k in range(6):
        a = (k / 6.0) * math.pi
        ac.add_box(bm, (0, 0, 4.55), (0.12, 5.42, 4.50), color="#2a589c",
                   rot_mat=Matrix.Rotation(a, 4, "Z")) if False else None
        for si in range(6):
            th = (si / 6.0) * math.pi * 0.86 - math.pi * 0.43
            rx = math.cos(a) * math.sin(th) * 2.70
            ry = math.sin(a) * math.sin(th) * 2.70
            rz = 4.38 + math.cos(th) * 2.42
            ac.add_box(bm, (rx, ry, rz), (0.11, 0.14, 0.45), color="#f2c854",
                       rot_mat=Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(th, 4, "Y"))
    # ドームから突き出す大型真鍮望遠鏡（-Y 方向斜め上）
    rot_tel = Matrix.Rotation(-0.62, 4, "X")
    add_cyl(bm, (0, -1.62, 5.55), 0.46, 0.56, 2.40, segs=12, color="#d8a83e", smooth=True, rot_mat=rot_tel)
    add_cyl(bm, (0, -2.18, 5.95), 0.58, 0.58, 0.18, segs=12, color="#f6d468", smooth=True, rot_mat=rot_tel)
    add_cyl(bm, (0, -2.58, 6.26), 0.48, 0.48, 0.16, segs=12, color="#8ee8ff", smooth=True, rot_mat=rot_tel)
    # 翼状の天空装飾（左右 3 枚翼）
    for s in (-1, 1):
        for zi, w, c in [(3.05, 1.55, "#e6b84c"), (2.45, 1.25, "#78c4f4"), (1.92, 0.92, "#d8f0ff")]:
            ac.add_box(bm, (s * (3.25 + w * 0.25), 0.0, zi), (w, 0.28, 0.36), color=c,
                       rot_mat=Matrix.Rotation(s * 0.26, 4, "Y"))
    # 正面入口
    ac.add_box(bm, (0, -2.85, 1.82), (1.58, 0.72, 2.22), color="#3a74c4")
    ac.add_box(bm, (0, -3.22, 1.68), (1.02, 0.12, 1.82), color="#1f3458")
    add_arched_window(bm, (0, -3.18, 3.30), 0.72, 0.65, frame_col="#e6b84c", glass_col="#92ecff")
    bb.add_stone_steps(bm, 0.0, -3.55, 1.95, n_steps=3, step_h=0.24, step_d=0.34)
    return export_clean_building("bld_sky_observatory", bm)


# ── 4. 竹林の茶屋（霧の竹林エリア） ──
def build_bamboo_teahouse():
    bm = ac.new_bmesh()
    # 石基礎＋高床デッキ板
    add_stone_course_band(bm, 0, 0, 0.0, 5.2, 4.2, 0.52, n_courses=2, col_a="#7e7e78", col_b="#96948c")
    ac.add_box(bm, (0, 0, 0.58), (5.5, 4.5, 0.14), color="#be9460")
    for px in range(-2, 3):
        ac.add_box(bm, (px * 1.1, 0, 0.66), (0.04, 4.5, 0.02), color="#8c683c")
    # 茶室本体（漆喰＋腰板）
    ac.add_box(bm, (0, 0.35, 1.96), (4.2, 3.0, 2.58), color="#f4eee0")
    ac.add_box(bm, (0, 0.35, 0.98), (4.26, 3.06, 0.64), color="#785636")
    # 節付き竹の四隅・正面柱
    for sx in (-2.28, 2.28):
        for sy in (-1.96, 1.96):
            add_cyl(bm, (sx, sy, 1.96), 0.14, 0.13, 2.66, segs=8, color="#5ca048")
            for kz in (1.1, 1.8, 2.5):
                add_cyl(bm, (sx, sy, kz), 0.155, 0.155, 0.07, segs=8, color="#82c464")
    # 正面の格子障子引き戸
    for dx in (-0.72, 0.72):
        ac.add_box(bm, (dx, -1.18, 1.78), (1.18, 0.10, 1.98), color="#fffcf0")
        for gx in (-0.36, 0.0, 0.36):
            ac.add_box(bm, (dx + gx, -1.23, 1.78), (0.045, 0.04, 1.98), color="#68462a")
        for gz in (1.15, 1.55, 1.95, 2.35):
            ac.add_box(bm, (dx, -1.23, gz), (1.18, 0.04, 0.045), color="#68462a")
    for x in (-1.34, 0.0, 1.34):
        ac.add_box(bm, (x, -1.22, 1.78), (0.09, 0.13, 2.04), color="#583a20")
    # 側面格子窓
    add_arched_window(bm, (-2.10, 0.35, 1.96), 1.15, 0.96, frame_col="#5c3e24", glass_col="#ffebb0", facing="-X")
    add_arched_window(bm, (2.10, 0.35, 1.96), 1.15, 0.96, frame_col="#5c3e24", glass_col="#ffebb0", facing="+X")
    # リブ付き二段竹瓦屋根
    add_tiled_hip_roof(bm, 0, 0.0, 3.16, 6.3, 5.3, 3.6, 2.6, 1.24,
                       roof_col="#3b6e4c", rib_col="#2a5238", ridge_col="#c8a852", n_tiers=3, n_ribs_x=8, n_ribs_y=5)
    add_tiled_hip_roof(bm, 0, 0.0, 4.35, 3.9, 2.9, 0.48, 0.28, 0.95,
                       roof_col="#2d583c", rib_col="#20402c", ridge_col="#d8b85c", n_tiers=2, n_ribs_x=6, n_ribs_y=3, finial=True)
    # 縁側の赤い茶席ベンチ＋お茶セット＆団子皿
    for sx in (-1.58, 1.58):
        ac.add_box(bm, (sx, -1.72, 0.96), (1.30, 0.56, 0.34), color="#d44238")
        ac.add_box(bm, (sx, -1.72, 0.74), (1.18, 0.46, 0.16), color="#68462a")
    ac.add_box(bm, (-1.55, -1.72, 1.16), (0.42, 0.30, 0.04), color="#583a22")
    add_cyl(bm, (-1.65, -1.72, 1.25), 0.08, 0.06, 0.14, segs=8, color="#3b6e4c")
    add_cyl(bm, (-1.45, -1.72, 1.22), 0.05, 0.05, 0.08, segs=8, color="#f4efe2")
    # 軒先提灯 2 つ
    add_hanging_lantern(bm, -2.02, -1.90, 3.16, color="#ff5c42", glow="#ffea92")
    add_hanging_lantern(bm, 2.02, -1.90, 3.16, color="#ff5c42", glow="#ffea92")
    bb.add_stone_steps(bm, 0.0, -2.35, 1.8, n_steps=2, step_h=0.28, step_d=0.36)
    return export_clean_building("bld_bamboo_teahouse", bm)


# ── 5. 秘湯の宿（温泉郷の拠点） ──
def build_onsen_ryokan():
    bm = ac.new_bmesh()
    add_stone_course_band(bm, 0, 0, 0.0, 6.5, 5.1, 0.84, n_courses=3, col_a="#7e7a74", col_b="#969088")
    # 1階・2階木造本館
    ac.add_box(bm, (0, 0, 2.06), (5.8, 4.4, 2.46), color="#eee4cf")
    ac.add_box(bm, (0, 0, 4.22), (4.8, 3.6, 1.92), color="#f6ecda")
    # 縦柱＋腰壁
    ac.add_box(bm, (0, 0, 1.22), (5.86, 4.46, 0.72), color="#6e4e32")
    for x in (-2.88, -1.45, 1.45, 2.88):
        ac.add_box(bm, (x, -2.23, 2.06), (0.20, 0.16, 2.48), color="#583a22")
        ac.add_box(bm, (x, 2.23, 2.06), (0.20, 0.16, 2.48), color="#583a22")
    # 2階手すり欄干
    ac.add_box(bm, (0, -2.02, 3.74), (4.95, 0.08, 0.08), color="#6e4e32")
    for x in (-2.3, -1.5, -0.75, 0.0, 0.75, 1.5, 2.3):
        ac.add_box(bm, (x, -2.02, 3.52), (0.07, 0.07, 0.44), color="#6e4e32")
    # リブ付き二重入母屋瓦屋根
    add_tiled_hip_roof(bm, 0, 0, 3.22, 6.8, 5.4, 4.9, 3.7, 0.86,
                       roof_col="#3a4456", rib_col="#283040", ridge_col="#c89e48", n_tiers=2, n_ribs_x=9, n_ribs_y=6)
    add_tiled_hip_roof(bm, 0, 0, 5.12, 5.8, 4.6, 2.1, 0.40, 1.48,
                       roof_col="#2f3848", rib_col="#222836", ridge_col="#deb44e", n_tiers=3, n_ribs_x=8, n_ribs_y=5, finial=True)
    # 玄関庇＋割り暖簾（3 枚垂れ）＋木格子引戸
    add_tiled_hip_roof(bm, 0, -2.52, 2.52, 2.5, 1.05, 1.6, 0.25, 0.36,
                       roof_col="#3a4456", rib_col="#283040", ridge_col="#c89e48", rafter_col=None, n_tiers=1, n_ribs_x=4, n_ribs_y=1)
    for dx in (-0.58, 0.0, 0.58):
        ac.add_box(bm, (dx, -2.68, 2.02), (0.50, 0.07, 0.82), color="#c83c34")
        ac.add_box(bm, (dx, -2.72, 2.02), (0.16, 0.04, 0.16), color="#fff0d0")
    ac.add_box(bm, (0, -2.24, 1.56), (1.48, 0.12, 1.52), color="#4a301e")
    add_hanging_lantern(bm, -1.25, -2.62, 2.52, color="#ff6844", glow="#ffe88c")
    add_hanging_lantern(bm, 1.25, -2.62, 2.52, color="#ff6844", glow="#ffe88c")
    # 1F・2F 暖色障子窓
    for x in (-2.12, 2.12):
        add_arched_window(bm, (x, -2.22, 2.06), 0.92, 0.95, frame_col="#583a22", glass_col="#ffdc88")
    for x in (-1.38, 0.0, 1.38):
        add_arched_window(bm, (x, -1.82, 4.22), 0.88, 0.92, frame_col="#583a22", glass_col="#ffdc88")
        add_arched_window(bm, (x, 1.82, 4.22), 0.88, 0.92, frame_col="#583a22", glass_col="#ffdc88", facing="+Y")
    # 木製湯気抜き煙突＋重なり湯気パフ
    ac.add_box(bm, (2.2, 1.2, 6.2), (0.68, 0.68, 1.2), color="#5c3c24")
    ac.add_box(bm, (2.2, 1.2, 6.84), (0.82, 0.82, 0.14), color="#3a4456")
    for ox, oy, oz, r in [(0.0, 0.0, 7.16, 0.44), (0.28, -0.18, 7.46, 0.34), (-0.18, 0.15, 7.66, 0.26)]:
        ac.add_ellipsoid(bm, (2.2 + ox, 1.2 + oy, oz), (r, r, r * 0.85), u_seg=10, v_seg=7, color="#f2f8ff", smooth=True)
    bb.add_stone_steps(bm, 0.0, -2.75, 2.3, n_steps=3, step_h=0.26, step_d=0.35)
    return export_clean_building("bld_onsen_ryokan", bm)


# ── 6. 高原の風車（風の草原ランドマーク） ──
def build_wind_mill():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.48), 2.58, 2.40, 0.96, segs=14, color="#9a948a")
    add_cyl(bm, (0, 0, 1.02), 2.48, 2.44, 0.18, segs=14, color="#787268")
    add_cyl(bm, (0, 0, 3.28), 2.26, 1.46, 4.72, segs=14, color="#f4ecd8")
    # 塔を囲む木組みバンド
    for z, r in [(2.2, 2.06), (3.8, 1.78), (5.2, 1.54)]:
        add_cyl(bm, (0, 0, z), r, r, 0.14, segs=14, color="#6c4a2e")
    # 尖り円錐屋根＋瓦リブ＋風見尖塔
    add_cyl(bm, (0, 0, 6.72), 1.84, 0.10, 2.28, segs=14, color="#c8523c")
    add_cyl(bm, (0, 0, 5.66), 1.94, 1.82, 0.16, segs=14, color="#9e3d2b")
    for k in range(7):
        a = (k / 7.0) * 2 * math.pi
        p0 = Vector((math.cos(a) * 1.80, math.sin(a) * 1.80, 5.66))
        p1 = Vector((math.cos(a) * 0.12, math.sin(a) * 0.12, 7.82))
        ac.add_cone_cyl(bm, p0, p1, 0.055, 0.03, segments=5, color="#8f3626", smooth=False)
    add_cyl(bm, (0, 0, 8.10), 0.08, 0.02, 0.56, segs=6, color="#e8b844")
    # 正面 -Y の木製ハブ＋4 枚格子帆布ブレード
    add_cyl(bm, (0, -1.86, 5.18), 0.38, 0.32, 0.96, segs=10, color="#5c3c22",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    add_cyl(bm, (0, -2.36, 5.18), 0.24, 0.10, 0.22, segs=10, color="#e8b844",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    for i in range(4):
        ang = i * (math.pi * 0.5) + 0.35
        rm = Matrix.Rotation(ang, 4, "Y")
        dx, dz = math.sin(ang), math.cos(ang)
        ac.add_box(bm, (dx * 1.50, -2.28, 5.18 + dz * 1.50), (0.16, 0.14, 2.86), color="#68462c", rot_mat=rm)
        # 格子横桟
        for r_off in (0.72, 1.32, 1.92, 2.52):
            bx = dx * r_off + math.cos(ang) * 0.30
            bz = 5.18 + dz * r_off - math.sin(ang) * 0.30
            ac.add_box(bm, (bx, -2.29, bz), (0.68, 0.08, 0.08), color="#7e5636", rot_mat=rm)
        # 帆布パネル
        ac.add_box(bm, (dx * 1.66 + math.cos(ang) * 0.32, -2.32, 5.18 + dz * 1.66 - math.sin(ang) * 0.32),
                   (0.60, 0.05, 1.98), color="#fff6e0", rot_mat=rm)
    # 玄関扉＋窓＋小麦袋
    ac.add_box(bm, (0, -2.18, 1.58), (1.16, 0.34, 1.62), color="#68462c")
    ac.add_box(bm, (0, -2.34, 1.58), (0.94, 0.08, 1.42), color="#8c5f3c")
    add_arched_window(bm, (0, -1.86, 3.38), 0.76, 0.76, frame_col="#68462c", glass_col="#7ad0f8")
    add_arched_window(bm, (1.84, 0.0, 3.38), 0.72, 0.72, frame_col="#68462c", glass_col="#7ad0f8", facing="+X")
    ac.add_ellipsoid(bm, (-1.18, -2.38, 0.44), (0.28, 0.24, 0.36), u_seg=8, v_seg=5, color="#d8bc84", smooth=True)
    bb.add_stone_steps(bm, 0.0, -2.55, 1.55, n_steps=3, step_h=0.25, step_d=0.32)
    return export_clean_building("bld_wind_mill", bm)


# ── 7. 港の青空市場（港町商業棟） ──
def build_port_market():
    bm = ac.new_bmesh()
    add_stone_course_band(bm, 0, 0, 0.0, 6.2, 4.2, 0.46, n_courses=2, col_a="#8f897f", col_b="#a8a298")
    ac.add_box(bm, (0, 0.65, 1.78), (5.6, 2.4, 2.68), color="#f6f2e8")
    add_tiled_hip_roof(bm, 0, 0.65, 3.08, 6.1, 2.9, 5.2, 0.35, 1.18,
                       roof_col="#2e6ea6", rib_col="#22527e", ridge_col="#f2f6fa", n_tiers=2, n_ribs_x=8, n_ribs_y=2)
    # ストライプ日除けオーニング（スカラップ垂れ幕付き）
    for i in range(6):
        x = -2.25 + i * 0.90
        col = "#2e6ea6" if i % 2 == 0 else "#f6f8fc"
        ac.add_box(bm, (x, -1.25, 2.42), (0.89, 1.78, 0.14), color=col,
                   rot_mat=Matrix.Rotation(0.28, 4, "X"))
        ac.add_box(bm, (x, -2.10, 2.08), (0.88, 0.08, 0.24), color=col)
    # 店頭木カウンター＋魚・柑橘・反物クレート
    for sx in (-1.62, 1.62):
        ac.add_box(bm, (sx, -1.35, 0.88), (2.15, 0.98, 0.86), color="#9c6c3e")
        ac.add_box(bm, (sx, -1.35, 1.32), (2.25, 1.06, 0.08), color="#be8c5a")
        for dx, col in [(-0.62, "#f09432"), (0.0, "#54b8e8"), (0.62, "#e85448")]:
            ac.add_box(bm, (sx + dx, -1.35, 1.50), (0.52, 0.56, 0.28), color="#7e5630")
            ac.add_ellipsoid(bm, (sx + dx, -1.35, 1.68), (0.20, 0.20, 0.14), u_seg=8, v_seg=5, color=col, smooth=True)
    # 両端柱＋救命浮輪＋吊りランタン
    for sx in (-2.68, 2.68):
        add_cyl(bm, (sx, -1.88, 1.36), 0.13, 0.12, 1.90, segs=8, color="#6c4a2a")
        add_hanging_lantern(bm, sx * 0.86, -1.88, 2.26, color="#ff9e38", glow="#fff2a8")
    add_cyl(bm, (2.68, -2.02, 1.55), 0.28, 0.28, 0.10, segs=12, color="#f24e38",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    add_cyl(bm, (2.68, -2.05, 1.55), 0.14, 0.14, 0.12, segs=10, color="#f6f8fc",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    return export_clean_building("bld_port_market", bm)


# ── 8. 砂漠の古遺跡（ピラミッド型ダンジョン入口） ──
def build_ancient_pyramid():
    bm = ac.new_bmesh()
    tiers = [
        (0.0, 6.5, 6.5, 1.25, "#d8b478", "#c49c5e"),
        (1.25, 5.1, 5.1, 1.25, "#e2c084", "#cba468"),
        (2.50, 3.7, 3.7, 1.25, "#d8b478", "#c49c5e"),
        (3.75, 2.3, 2.3, 1.20, "#e8c88c", "#d0aa6c"),
    ]
    for z0, w, d, h, col, band_col in tiers:
        add_hip_roof(bm, 0, 0, z0, w, d, w * 0.86, d * 0.86, h, color=col)
        # 各段の石縁コーニス
        ac.add_box(bm, (0, 0, z0 + h - 0.08), (w * 0.89, d * 0.89, 0.16), color=band_col)
        # 四隅の控え石柱
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                ac.add_box(bm, (sx * w * 0.45, sy * d * 0.45, z0 + h * 0.5), (0.36, 0.36, h * 0.96), color=band_col)
    # 黄金の頂上ピラミディオン＋太陽紋章
    add_hip_roof(bm, 0, 0, 4.95, 1.80, 1.80, 0.12, 0.12, 1.42, color="#f2c438")
    add_cyl(bm, (0, -0.45, 5.50), 0.34, 0.34, 0.10, segs=10, color="#66f4e8",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    # 正面大門＋両脇オベリスク＋篝火
    ac.add_box(bm, (0, -3.05, 1.40), (2.52, 1.18, 2.80), color="#c89e5e")
    ac.add_box(bm, (0, -3.65, 1.15), (1.38, 0.18, 2.18), color="#241c18")
    ac.add_box(bm, (0, -3.64, 2.54), (2.02, 0.24, 0.36), color="#f2c438")
    ac.add_box(bm, (0, -3.72, 2.54), (0.72, 0.14, 0.22), color="#56e8dc")
    for sx in (-2.22, 2.22):
        add_hip_roof(bm, sx, -3.48, 0.0, 0.74, 0.74, 0.44, 0.44, 2.48, color="#c89e5e")
        ac.add_box(bm, (sx, -3.72, 1.55), (0.28, 0.12, 0.88), color="#56e8dc")
        add_hip_roof(bm, sx, -3.48, 2.48, 0.46, 0.46, 0.06, 0.06, 0.58, color="#f2c438")
    add_brazier(bm, -1.45, -3.95, 0.0, scale=0.95, stone_col="#b88e52")
    add_brazier(bm, 1.45, -3.95, 0.0, scale=0.95, stone_col="#b88e52")
    return export_clean_building("bld_ancient_pyramid", bm)


# ── 9. 前線調査基地（高地・雪原の観測キャンプ） ──
def build_research_outpost():
    bm = ac.new_bmesh()
    # 鉄骨ベース＋四隅脚柱
    ac.add_box(bm, (0, 0, 0.36), (4.8, 3.6, 0.26), color="#4a5664")
    for sx in (-2.1, 2.1):
        for sy in (-1.5, 1.5):
            ac.add_box(bm, (sx, sy, 0.18), (0.36, 0.36, 0.36), color="#323a46")
    # 断熱シェルター本体＋リブ補強＋警告オレンジ帯
    ac.add_box(bm, (0, 0, 1.56), (4.4, 3.2, 2.14), color="#eef2f6")
    for rx in (-1.65, 0.0, 1.65):
        ac.add_box(bm, (rx, 0, 1.56), (0.16, 3.30, 2.18), color="#cfd8e2")
    ac.add_box(bm, (0, 0, 2.68), (4.62, 3.42, 0.34), color="#e66a2c")
    add_hip_roof(bm, 0, 0, 2.85, 4.65, 3.45, 3.15, 1.95, 0.88, color="#3a4c62")
    # 屋上パラボラアンテナ（フィードホーン三脚付き）＋ソーラーパネルフレーム
    add_cyl(bm, (1.18, 0.20, 4.05), 0.14, 0.12, 0.90, segs=8, color="#7a8898")
    rot_dish = Matrix.Rotation(0.65, 4, "X")
    add_cyl(bm, (1.18, -0.15, 4.65), 0.78, 0.16, 0.34, segs=14, color="#f4f8fc", smooth=True, rot_mat=rot_dish)
    add_cyl(bm, (1.18, -0.45, 4.92), 0.06, 0.04, 0.56, segs=6, color="#e66a2c", rot_mat=rot_dish)
    rot_sol = Matrix.Rotation(0.32, 4, "X")
    ac.add_box(bm, (-1.05, 0.15, 3.85), (1.58, 1.24, 0.12), color="#cfd8e2", rot_mat=rot_sol)
    ac.add_box(bm, (-1.05, 0.15, 3.90), (1.42, 1.10, 0.06), color="#2a4c92", rot_mat=rot_sol)
    # 側面ボンベタンク
    for dy in (-0.42, 0.42):
        add_cyl(bm, (-2.38, dy, 1.38), 0.24, 0.24, 1.55, segs=10, color="#3b78b8")
        add_cyl(bm, (-2.38, dy, 2.20), 0.18, 0.10, 0.16, segs=8, color="#e66a2c")
    # 正面エアロック扉＋観測窓
    ac.add_box(bm, (-0.86, -1.66, 1.50), (1.20, 0.24, 1.88), color="#3a4c62")
    ac.add_box(bm, (-0.86, -1.78, 1.68), (0.68, 0.08, 0.58), color="#78e2ff")
    add_arched_window(bm, (0.98, -1.62, 1.72), 1.28, 0.80, frame_col="#3a4c62", glass_col="#78e2ff")
    bb.add_stone_steps(bm, -0.86, -1.95, 1.38, n_steps=2, step_h=0.22, step_d=0.30, col="#6e7a88")
    return export_clean_building("bld_research_outpost", bm)


# ── 10. ヌシの古祭壇（大型ボス戦アリーナ建造物） ──
def build_boss_altar():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.30), 5.25, 4.95, 0.60, segs=16, color="#787c76")
    add_cyl(bm, (0, 0, 0.78), 3.95, 3.75, 0.36, segs=16, color="#989c92")
    # 中央の二重発光紋章ディスク
    add_cyl(bm, (0, 0, 0.99), 1.72, 1.72, 0.07, segs=16, color="#48565a")
    add_cyl(bm, (0, 0, 1.02), 1.52, 1.52, 0.06, segs=16, color="#56e8dc")
    add_cyl(bm, (0, 0, 1.04), 0.78, 0.78, 0.06, segs=12, color="#b8fff8")
    # 6 本の古代石柱＋ルーン発光帯＋柱頭
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        if abs(math.sin(a) + 1.0) < 0.25:
            continue
        px, py = math.cos(a) * 4.25, math.sin(a) * 4.25
        h = 4.45 if math.sin(a) > 0.7 else (2.75 if i % 2 == 0 else 3.60)
        rm = Matrix.Rotation(a, 4, "Z")
        ac.add_box(bm, (px, py, 0.60 + 0.16), (0.98, 0.98, 0.32), color="#68726a", rot_mat=rm)
        ac.add_box(bm, (px, py, 0.60 + h * 0.5), (0.72, 0.72, h), color="#8e948c", rot_mat=rm)
        ac.add_box(bm, (px, py, 0.60 + h + 0.16), (1.02, 1.02, 0.30), color="#68726a", rot_mat=rm)
        ac.add_box(bm, (px, py, 0.60 + h * 0.72), (0.80, 0.80, 0.24), color="#56e8dc", rot_mat=rm)
        ac.add_box(bm, (px, py, 0.60 + h * 0.40), (0.76, 0.76, 0.12), color="#56e8dc", rot_mat=rm)
    # 背面の大アーチ結界石＋浮遊クリスタル核
    for sx in (-1.48, 1.48):
        ac.add_box(bm, (sx, 3.85, 2.85), (0.76, 0.76, 4.45), color="#8e948c")
        ac.add_box(bm, (sx, 3.85, 3.85), (0.82, 0.82, 0.26), color="#56e8dc")
    ac.add_box(bm, (0, 3.85, 5.18), (3.95, 0.80, 0.68), color="#788078")
    ac.add_box(bm, (0, 3.85, 5.56), (2.25, 0.58, 0.22), color="#68726a")
    ac.add_crystal_prism(bm, (0, 3.85, 5.65), (0, 0, 1), 1.40, 0.42, color="#66f4e8")
    add_brazier(bm, -2.10, -4.65, 0.0, scale=1.05, flame_col="#4ae6dc", core_col="#e0ffff")
    add_brazier(bm, 2.10, -4.65, 0.0, scale=1.05, flame_col="#4ae6dc", core_col="#e0ffff")
    bb.add_stone_steps(bm, 0.0, -4.95, 2.85, n_steps=3, step_h=0.22, step_d=0.38, col="#8e948c")
    return export_clean_building("bld_boss_altar", bm)


def render_preview(glbs):
    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 320
    scene.render.resolution_y = 260
    scene.render.film_transparent = False
    scene.world = bpy.data.worlds.new("W")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.91, 0.96, 1.0)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 2.6
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = Euler((math.radians(48), math.radians(-18), math.radians(32)), "XYZ")
    scene.collection.objects.link(so)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.type = "ORTHO"
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    cols = 5
    rows = (len(glbs) + cols - 1) // cols
    W, H = 320, 260
    canvas = Image.new("RGB", (cols * W, 42 + rows * (H + 26)), (235, 240, 248))
    draw = ImageDraw.Draw(canvas)
    draw.text((12, 12), "v2 Overhaul — 10 Landmark & Facility Buildings", fill=(25, 28, 36))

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
            cam_d.ortho_scale = span * 1.28
            v = Vector((0.68, -0.78, 0.44)).normalized()
            cam_o.location = ctr + v * (span * 3.0)
            cam_o.rotation_euler = (ctr - cam_o.location).to_track_quat("-Z", "Y").to_euler()
            out_p = os.path.join(tmp, f"{name}.png")
            scene.render.filepath = out_p
            bpy.ops.render.render(write_still=True)
            r, c = idx // cols, idx % cols
            ox, oy = c * W, 42 + r * (H + 26)
            draw.text((ox + 8, oy + 4), name, fill=(25, 28, 36))
            canvas.paste(Image.open(out_p).convert("RGB"), (ox, oy + 22))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] {PREVIEW_PNG} ({canvas.size})", flush=True)


def main():
    builders = [
        ("bld_arena_colosseum", build_arena_colosseum),
        ("bld_crystal_sanctum", build_crystal_sanctum),
        ("bld_sky_observatory", build_sky_observatory),
        ("bld_bamboo_teahouse", build_bamboo_teahouse),
        ("bld_onsen_ryokan", build_onsen_ryokan),
        ("bld_wind_mill", build_wind_mill),
        ("bld_port_market", build_port_market),
        ("bld_ancient_pyramid", build_ancient_pyramid),
        ("bld_research_outpost", build_research_outpost),
        ("bld_boss_altar", build_boss_altar),
    ]
    glbs = [(n, fn()) for n, fn in builders]
    render_preview(glbs)


if __name__ == "__main__":
    main()
