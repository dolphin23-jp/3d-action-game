#!/usr/bin/env python3
"""
P4 大規模拡張 Wave 1：新バイオーム・バトル施設・探索拠点用の建物 10 棟を
Blender 4.0.2 で造形し、public/models/building/*.glb へ書き出すスクリプト。

すべて単一材質（拡張なし）・BYTE_COLOR sRGB 頂点カラー・足もと原点 (X/Z 中央寄せ)・正面 +Z。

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


def export_clean_building(name, bm):
    """原点 X/Y 中央・Z=0 接地、単一材質（拡張なし）・BYTE_COLOR sRGB 頂点カラーで GLB 書き出し。"""
    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, f"{name}.glb")
    bb.export_building(name, bm, out_glb)
    return out_glb


# ── 1. 闘技場 / バトルコロシアム ──
def build_arena_colosseum():
    bm = ac.new_bmesh()
    # 基壇と砂のフィールド
    add_cyl(bm, (0, 0, 0.35), 5.6, 5.4, 0.70, segs=16, color="#c4b8a0")
    add_cyl(bm, (0, 0, 0.72), 4.1, 4.1, 0.12, segs=16, color="#e6cfa0")
    add_cyl(bm, (0, 0, 0.80), 1.35, 1.35, 0.06, segs=16, color="#d85442")
    # 2層の外壁列柱（正面 -Y に大門スペース）
    n_seg = 12
    for i in range(n_seg):
        a = (i / n_seg) * 2 * math.pi
        # 正面 -Y (a ~ 3pi/2) は入場アーチ
        cx, cy = math.cos(a) * 4.85, math.sin(a) * 4.85
        if abs(math.sin(a) + 1.0) < 0.12:
            continue
        add_cyl(bm, (cx, cy, 2.0), 0.34, 0.30, 2.8, segs=8, color="#e8dec8")
        add_cyl(bm, (cx, cy, 3.65), 0.28, 0.26, 1.1, segs=8, color="#d6c8ae")
        # 紅白の観戦旗
        if i % 2 == 0:
            add_cyl(bm, (cx, cy, 4.75), 0.06, 0.05, 1.3, segs=6, color="#7a5436")
            ac.add_box(bm, (cx, cy, 5.05), (0.65, 0.08, 0.42),
                       color="#e0483e" if i % 4 == 0 else "#f2b838",
                       rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))
    # 上層リング帯
    for i in range(n_seg):
        a0 = (i / n_seg) * 2 * math.pi
        a1 = ((i + 1) / n_seg) * 2 * math.pi
        am = 0.5 * (a0 + a1)
        if abs(math.sin(am) + 1.0) < 0.22:
            continue
        mx, my = math.cos(am) * 4.85, math.sin(am) * 4.85
        ac.add_box(bm, (mx, my, 3.35), (2.55, 0.52, 0.58), color="#d4c4a6",
                   rot_mat=Matrix.Rotation(am + math.pi * 0.5, 4, "Z"))
        ac.add_box(bm, (mx, my, 4.18), (2.55, 0.48, 0.42), color="#b84238",
                   rot_mat=Matrix.Rotation(am + math.pi * 0.5, 4, "Z"))
    # 正面大門 (-Y)
    ac.add_box(bm, (-1.35, -4.85, 2.4), (0.85, 0.95, 3.6), color="#d6c8ae")
    ac.add_box(bm, (1.35, -4.85, 2.4), (0.85, 0.95, 3.6), color="#d6c8ae")
    ac.add_box(bm, (0.0, -4.85, 4.35), (3.85, 1.15, 0.85), color="#b84238")
    ac.add_box(bm, (0.0, -5.45, 4.38), (1.35, 0.14, 0.55), color="#f4c842")
    bb.add_stone_steps(bm, 0.0, -5.55, 2.6, n_steps=3, step_h=0.22, step_d=0.35)
    return export_clean_building("bld_arena_colosseum", bm)


# ── 2. 結晶聖堂（結晶洞窟ランドマーク） ──
def build_crystal_sanctum():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.35), 4.2, 3.9, 0.70, segs=6, color="#6c6e8a")
    add_cyl(bm, (0, 0, 2.4), 3.1, 2.7, 3.5, segs=6, color="#d6d8eb")
    # 尖塔屋根
    add_cyl(bm, (0, 0, 5.45), 3.35, 0.12, 2.8, segs=6, color="#4e58a8")
    # 周囲を囲む巨大クリスタル柱 6 本
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        if abs(math.sin(a) + 1.0) < 0.25:
            continue
        bx, by = math.cos(a) * 3.35, math.sin(a) * 3.35
        d = Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, 1.0)).normalized()
        col = "#72e8f8" if i % 2 == 0 else "#b486ff"
        ac.add_crystal_prism(bm, (bx, by, 0.65), d, 3.6 + (i % 2) * 0.7, 0.48, color=col)
    # 頂上の浮遊プリズム象徴
    ac.add_crystal_prism(bm, (0, 0, 6.75), (0, 0, 1), 1.65, 0.42, color="#86f6ff")
    # 正面神殿扉 (-Y)
    ac.add_box(bm, (0, -2.95, 1.85), (1.75, 0.75, 2.35), color="#565a86")
    ac.add_box(bm, (0, -3.35, 1.75), (1.15, 0.14, 1.95), color="#322e56")
    ac.add_crystal_prism(bm, (0, -3.35, 3.15), (0, -0.3, 1.0), 0.72, 0.24, color="#7ef4ff")
    bb.add_stone_steps(bm, 0.0, -3.85, 2.2, n_steps=3, step_h=0.22, step_d=0.35)
    return export_clean_building("bld_crystal_sanctum", bm)


# ── 3. 天空天文台（浮島・天空エリア） ──
def build_sky_observatory():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.40), 3.8, 3.5, 0.80, segs=12, color="#d8e2ec")
    add_cyl(bm, (0, 0, 2.45), 2.9, 2.7, 3.3, segs=12, color="#f2f6fa")
    # 金色の環状バルコニー
    add_cyl(bm, (0, 0, 4.15), 3.35, 3.25, 0.32, segs=16, color="#e6b84c")
    # 青い天文ドーム
    ac.add_ellipsoid(bm, (0, 0, 4.35), (2.65, 2.65, 2.35), u_seg=14, v_seg=8, color="#3a74c4", smooth=True)
    # ドームから突き出す大型望遠鏡（-Y 方向斜め上）
    rot_tel = Matrix.Rotation(-0.62, 4, "X")
    add_cyl(bm, (0, -1.75, 5.65), 0.42, 0.56, 2.6, segs=10, color="#e6b84c", smooth=True, rot_mat=rot_tel)
    add_cyl(bm, (0, -2.55, 6.22), 0.48, 0.48, 0.16, segs=10, color="#8ee8ff", smooth=True, rot_mat=rot_tel)
    # 翼状の天空装飾（左右）
    for s in (-1, 1):
        ac.add_box(bm, (s * 3.45, 0.0, 2.8), (1.35, 0.35, 0.45), color="#e6b84c",
                   rot_mat=Matrix.Rotation(s * 0.25, 4, "Y"))
        ac.add_box(bm, (s * 3.65, 0.0, 2.1), (0.95, 0.28, 0.35), color="#78c4f4",
                   rot_mat=Matrix.Rotation(s * 0.32, 4, "Y"))
    # 正面入口
    ac.add_box(bm, (0, -2.85, 1.75), (1.45, 0.65, 2.1), color="#3a74c4")
    ac.add_box(bm, (0, -3.20, 1.65), (0.95, 0.12, 1.75), color="#1f3458")
    bb.add_stone_steps(bm, 0.0, -3.55, 1.85, n_steps=3, step_h=0.24, step_d=0.32)
    return export_clean_building("bld_sky_observatory", bm)


# ── 4. 竹林の茶屋（霧の竹林エリア） ──
def build_bamboo_teahouse():
    bm = ac.new_bmesh()
    # 高床デッキ
    ac.add_box(bm, (0, 0, 0.28), (5.2, 4.2, 0.56), color="#785838")
    ac.add_box(bm, (0, 0, 0.60), (5.4, 4.4, 0.14), color="#b8905c")
    # 茶室本体（障子と漆喰壁）
    ac.add_box(bm, (0, 0.35, 1.95), (4.2, 3.0, 2.55), color="#f2ecda")
    # 竹の四隅柱
    for sx in (-2.2, 2.2):
        for sy in (-1.9, 1.9):
            add_cyl(bm, (sx, sy, 1.95), 0.14, 0.13, 2.65, segs=8, color="#5c9c46")
    # 正面の障子引き戸
    ac.add_box(bm, (-0.72, -1.18, 1.78), (1.18, 0.10, 1.95), color="#fffcf0")
    ac.add_box(bm, (0.72, -1.18, 1.78), (1.18, 0.10, 1.95), color="#fffcf0")
    for x in (-1.3, 0.0, 1.3):
        ac.add_box(bm, (x, -1.22, 1.78), (0.08, 0.12, 2.0), color="#68462a")
    # 緑がかった茅葺・竹瓦屋根（反り感のある二段寄棟）
    add_hip_roof(bm, 0, 0.0, 3.15, 6.2, 5.2, 3.6, 2.6, 1.25, color="#3b6e4c")
    add_hip_roof(bm, 0, 0.0, 4.35, 3.8, 2.8, 0.4, 0.25, 0.95, color="#2d563c")
    # 縁側の赤い茶席ベンチ＋提灯
    ac.add_box(bm, (-1.55, -1.68, 0.96), (1.25, 0.52, 0.38), color="#d44238")
    ac.add_box(bm, (1.55, -1.68, 0.96), (1.25, 0.52, 0.38), color="#d44238")
    for sx in (-1.95, 1.95):
        ac.add_ellipsoid(bm, (sx, -1.85, 2.85), (0.22, 0.22, 0.30), u_seg=8, v_seg=6, color="#ff6248")
    bb.add_stone_steps(bm, 0.0, -2.35, 1.7, n_steps=2, step_h=0.28, step_d=0.34)
    return export_clean_building("bld_bamboo_teahouse", bm)


# ── 5. 秘湯の宿（温泉郷の拠点） ──
def build_onsen_ryokan():
    bm = ac.new_bmesh()
    # 石垣土台
    ac.add_box(bm, (0, 0, 0.42), (6.4, 5.0, 0.84), color="#86827c")
    # 1階・2階木造本館
    ac.add_box(bm, (0, 0, 2.05), (5.8, 4.4, 2.45), color="#eee4cf")
    ac.add_box(bm, (0, 0, 4.20), (4.8, 3.6, 1.90), color="#f5ebd8")
    # 木格子の縦柱
    for x in (-2.85, -1.4, 1.4, 2.85):
        ac.add_box(bm, (x, -2.22, 2.05), (0.18, 0.14, 2.45), color="#5c3c24")
    # 二重入母屋屋根
    add_hip_roof(bm, 0, 0, 3.22, 6.7, 5.3, 4.9, 3.7, 0.85, color="#3a4456")
    add_hip_roof(bm, 0, 0, 5.10, 5.7, 4.5, 2.0, 0.35, 1.45, color="#2f3848")
    # 玄関のれん（温泉マーク風朱色暖簾）
    ac.add_box(bm, (0, -2.42, 2.55), (2.2, 0.85, 0.22), color="#3a4456")
    ac.add_box(bm, (0, -2.65, 2.02), (1.75, 0.08, 0.82), color="#c83c34")
    ac.add_box(bm, (0, -2.24, 1.55), (1.45, 0.12, 1.50), color="#4a301e")
    # 2階障子窓
    for x in (-1.35, 0.0, 1.35):
        bb.add_window(bm, (x, -1.82, 4.20), 0.85, 0.90, frame_col="#5c3c24", glass_col="#ffdc88")
    # 横に張り出した湯けむり用の木製煙突/湯気抜き
    ac.add_box(bm, (2.2, 1.2, 6.2), (0.65, 0.65, 1.1), color="#5c3c24")
    ac.add_ellipsoid(bm, (2.2, 1.2, 7.15), (0.55, 0.55, 0.45), u_seg=8, v_seg=6, color="#f0f6fc")
    bb.add_stone_steps(bm, 0.0, -2.75, 2.2, n_steps=3, step_h=0.26, step_d=0.34)
    return export_clean_building("bld_onsen_ryokan", bm)


# ── 6. 高原の風車（風の草原ランドマーク） ──
def build_wind_mill():
    bm = ac.new_bmesh()
    add_cyl(bm, (0, 0, 0.45), 2.55, 2.40, 0.90, segs=10, color="#9a948a")
    add_cyl(bm, (0, 0, 3.25), 2.25, 1.45, 4.75, segs=10, color="#f4ecd8")
    # 尖り円錐屋根
    add_cyl(bm, (0, 0, 6.65), 1.75, 0.10, 2.15, segs=10, color="#c8523c")
    # 正面 -Y の風車ハブと 4 枚羽根
    add_cyl(bm, (0, -1.85, 5.15), 0.34, 0.28, 0.95, segs=8, color="#68462c",
            rot_mat=Matrix.Rotation(math.pi * 0.5, 4, "X"))
    for i in range(4):
        ang = i * (math.pi * 0.5) + 0.35
        rm = Matrix.Rotation(ang, 4, "Y")
        # 羽軸
        dx, dz = math.sin(ang), math.cos(ang)
        ac.add_box(bm, (dx * 1.45, -2.28, 5.15 + dz * 1.45), (0.16, 0.12, 2.75), color="#68462c", rot_mat=rm)
        # 帆布パネル
        ac.add_box(bm, (dx * 1.65 + math.cos(ang) * 0.28, -2.30, 5.15 + dz * 1.65 - math.sin(ang) * 0.28),
                   (0.62, 0.06, 2.05), color="#fff6e0", rot_mat=rm)
    # 入口と小窓
    ac.add_box(bm, (0, -2.18, 1.55), (1.05, 0.30, 1.55), color="#68462c")
    bb.add_window(bm, (0, -1.85, 3.35), 0.72, 0.72, frame_col="#68462c", glass_col="#7ad0f8")
    bb.add_stone_steps(bm, 0.0, -2.55, 1.45, n_steps=3, step_h=0.25, step_d=0.30)
    return export_clean_building("bld_wind_mill", bm)


# ── 7. 港の青空市場（港町商業棟） ──
def build_port_market():
    bm = ac.new_bmesh()
    ac.add_box(bm, (0, 0, 0.22), (6.2, 4.2, 0.44), color="#9e988e")
    # 背面店舗棟
    ac.add_box(bm, (0, 0.65, 1.75), (5.6, 2.4, 2.65), color="#f6f2e8")
    bb.add_prism_roof(bm, 0, 0.65, 3.05, 5.8, 2.6, 1.15, roof_col="#2e6ea6", trim_col="#f2f6fa")
    # 正面 -Y のストライプ日除けオーニング（青白交互）
    for i in range(6):
        x = -2.25 + i * 0.90
        col = "#2e6ea6" if i % 2 == 0 else "#f6f8fc"
        ac.add_box(bm, (x, -1.25, 2.38), (0.88, 1.75, 0.14), color=col,
                   rot_mat=Matrix.Rotation(0.28, 4, "X"))
    # 陳列カウンター＋魚・果実クレート
    for sx in (-1.6, 1.6):
        ac.add_box(bm, (sx, -1.35, 0.86), (2.1, 0.95, 0.84), color="#9c6c3e")
        ac.add_box(bm, (sx - 0.45, -1.35, 1.44), (0.65, 0.55, 0.34), color="#e89438")
        ac.add_box(bm, (sx + 0.45, -1.35, 1.44), (0.65, 0.55, 0.34), color="#5cb8e6")
    # 両端の柱
    for sx in (-2.65, 2.65):
        add_cyl(bm, (sx, -1.85, 1.35), 0.12, 0.12, 1.85, segs=8, color="#6c4a2a")
    return export_clean_building("bld_port_market", bm)


# ── 8. 砂漠の古遺跡（ピラミッド型ダンジョン入口） ──
def build_ancient_pyramid():
    bm = ac.new_bmesh()
    # 階段状ピラミッド 4 段
    tiers = [
        (0.0, 6.4, 6.4, 1.25, "#d8b478"),
        (1.25, 5.0, 5.0, 1.25, "#e0be82"),
        (2.50, 3.6, 3.6, 1.25, "#d8b478"),
        (3.75, 2.2, 2.2, 1.20, "#e6c68a"),
    ]
    for z0, w, d, h, col in tiers:
        add_hip_roof(bm, 0, 0, z0, w, d, w * 0.86, d * 0.86, h, color=col)
    # 黄金の頂上ピラミディオン
    add_hip_roof(bm, 0, 0, 4.95, 1.75, 1.75, 0.12, 0.12, 1.35, color="#f2c438")
    # 正面 -Y の大門（黒い遺跡入口＋両脇オベリスク）
    ac.add_box(bm, (0, -3.05, 1.35), (2.4, 1.15, 2.70), color="#c89e5e")
    ac.add_box(bm, (0, -3.65, 1.15), (1.35, 0.16, 2.15), color="#261e1a")
    ac.add_box(bm, (0, -3.62, 2.48), (1.85, 0.20, 0.34), color="#f2c438")
    for sx in (-2.15, 2.15):
        add_hip_roof(bm, sx, -3.45, 0.0, 0.72, 0.72, 0.42, 0.42, 2.4, color="#c89e5e")
        add_hip_roof(bm, sx, -3.45, 2.4, 0.44, 0.44, 0.06, 0.06, 0.55, color="#f2c438")
    return export_clean_building("bld_ancient_pyramid", bm)


# ── 9. 前線調査基地（高地・雪原の観測キャンプ） ──
def build_research_outpost():
    bm = ac.new_bmesh()
    # 鉄骨ベース
    ac.add_box(bm, (0, 0, 0.25), (4.8, 3.6, 0.50), color="#586472")
    # かまぼこ型耐寒シェルター本体
    ac.add_box(bm, (0, 0, 1.55), (4.4, 3.2, 2.10), color="#e8edf2")
    ac.add_box(bm, (0, 0, 2.68), (4.6, 3.4, 0.32), color="#e66a2c")
    add_hip_roof(bm, 0, 0, 2.84, 4.6, 3.4, 3.2, 2.0, 0.85, color="#3a4c62")
    # 屋上パラボラアンテナ＋ソーラーパネル
    add_cyl(bm, (1.15, 0.2, 4.05), 0.12, 0.10, 0.90, segs=8, color="#7a8898")
    add_cyl(bm, (1.15, -0.15, 4.65), 0.75, 0.15, 0.32, segs=10, color="#f4f8fc",
            rot_mat=Matrix.Rotation(0.65, 4, "X"))
    ac.add_box(bm, (-1.05, 0.15, 3.85), (1.45, 1.15, 0.10), color="#2a4c8c",
               rot_mat=Matrix.Rotation(0.32, 4, "X"))
    # 正面エアロック扉＋観測窓
    ac.add_box(bm, (-0.85, -1.66, 1.48), (1.15, 0.20, 1.85), color="#3a4c62")
    ac.add_box(bm, (-0.85, -1.78, 1.65), (0.65, 0.08, 0.55), color="#78e2ff")
    bb.add_window(bm, (0.95, -1.62, 1.72), 1.25, 0.78, frame_col="#3a4c62", glass_col="#78e2ff")
    bb.add_stone_steps(bm, -0.85, -1.95, 1.35, n_steps=2, step_h=0.22, step_d=0.30, col="#6e7a88")
    return export_clean_building("bld_research_outpost", bm)


# ── 10. ヌシの古祭壇（大型ボス戦アリーナ建造物） ──
def build_boss_altar():
    bm = ac.new_bmesh()
    # 苔むした二重円形石舞台
    add_cyl(bm, (0, 0, 0.30), 5.2, 4.9, 0.60, segs=12, color="#7c807a")
    add_cyl(bm, (0, 0, 0.78), 3.9, 3.7, 0.36, segs=12, color="#989c92")
    # 中心の輝く紋章ディスク
    add_cyl(bm, (0, 0, 0.99), 1.65, 1.65, 0.08, segs=12, color="#56e8dc")
    # 周囲に立つ 6 本の古代石柱（うち 2 本は崩れかけの演出、背面最高柱に玉）
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi + math.pi / 6
        if abs(math.sin(a) + 1.0) < 0.25:
            continue
        px, py = math.cos(a) * 4.25, math.sin(a) * 4.25
        h = 4.4 if math.sin(a) > 0.7 else (2.6 if i % 2 == 0 else 3.5)
        ac.add_box(bm, (px, py, 0.60 + h * 0.5), (0.72, 0.72, h), color="#8e948c",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
        ac.add_box(bm, (px, py, 0.60 + h + 0.14), (0.95, 0.95, 0.28), color="#68726a",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
        # 発光ルーン帯
        ac.add_box(bm, (px, py, 0.60 + h * 0.72), (0.78, 0.78, 0.24), color="#56e8dc",
                   rot_mat=Matrix.Rotation(a, 4, "Z"))
    # 背面の大アーチ結界石（左右 2 本の支柱で支える）
    for sx in (-1.45, 1.45):
        ac.add_box(bm, (sx, 3.85, 2.85), (0.72, 0.72, 4.4), color="#8e948c")
        ac.add_box(bm, (sx, 3.85, 3.85), (0.78, 0.78, 0.26), color="#56e8dc")
    ac.add_box(bm, (0, 3.85, 5.15), (3.8, 0.75, 0.65), color="#7c847c")
    ac.add_crystal_prism(bm, (0, 3.85, 5.55), (0, 0, 1), 1.25, 0.38, color="#66f4e8")
    bb.add_stone_steps(bm, 0.0, -4.95, 2.8, n_steps=3, step_h=0.22, step_d=0.38, col="#8e948c")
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
    draw.text((12, 12), "P4 Wave 1 — 10 New Biome & Facility Buildings", fill=(25, 28, 36))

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
