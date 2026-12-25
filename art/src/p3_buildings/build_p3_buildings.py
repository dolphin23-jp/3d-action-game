"""
残りバイオーム・施設用の建物 6 棟（v2 建築ディテール刷新版）を Blender 4.0.2 で生成するスクリプト。
すべて単一材質・頂点カラー（COLOR_0、sRGB 直接記載）・足もと原点・正面 +Z（Blender -Y）。

v2 改善点:
  - 瓦リブ・軒垂木・隅棟・石積み目地・アーチ格子窓・提灯・篝火鉢・鍛冶金床/煙突帯・ゴシック尖塔飾り・丸太縛り紐を追加

出力（public/models/building/）:
  - bld_dojo.glb           (和風道場)
  - bld_inn_desert.glb     (砂漠の宿・オアシス館)
  - bld_forge_volcano.glb  (火山の鍛冶屋・研究砦)
  - bld_mansion_ruin.glb   (古びた洋館・幽霊屋敷)
  - bld_temple_dragon.glb  (竜の祭壇神殿)
  - bld_camp_gate.glb      (探検キャンプの櫓門)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "p1_buildings")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "p4_buildings")))
import art_common as ac
import build_buildings as bb
import build_p4_buildings as b4

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "building")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p3_buildings", "p3_buildings_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=12, color="#888888", smooth=False, rot_mat=None):
    return b4.add_cyl(bm, center, r_bot, r_top, height, segs=segs, color=color, smooth=smooth, rot_mat=rot_mat)


def add_hip_roof(bm, cx, cy, z_base, w_bot, d_bot, w_top, d_top, height, color="#3B4D6B"):
    return b4.add_hip_roof(bm, cx, cy, z_base, w_bot, d_bot, w_top, d_top, height, color=color)


def export_bld(name, bm):
    return bb.export_building(name, bm, os.path.join(OUT_DIR, f"{name}.glb"))


# =========================================================================
# 1) bld_dojo: 和風道場
# =========================================================================
def build_dojo():
    bm = ac.new_bmesh()
    W, D, H = 7.4, 5.4, 3.2
    b4.add_stone_course_band(bm, 0, 0, 0.0, W + 0.6, D + 0.6, 0.50, n_courses=2, col_a="#767b82", col_b="#8e949c")
    bb.add_stone_steps(bm, 0.0, -D * 0.5 - 0.30, 2.7, n_steps=2, step_h=0.22, step_d=0.34, col="#989da4", col_dark="#7c828a")
    ac.add_box(bm, (0, -D * 0.5 - 0.15, 0.52), (W + 0.25, 0.68, 0.10), color="#9B6E44")
    # 本体漆喰壁＋腰板
    ac.add_box(bm, (0, 0, 0.50 + H * 0.5), (W, D, H), color="#F4EEE2")
    ac.add_box(bm, (0, 0, 0.94), (W + 0.08, D + 0.08, 0.86), color="#6B4A2E")
    for sx in (-W * 0.5, -1.65, 1.65, W * 0.5):
        ac.add_box(bm, (sx, -D * 0.5, 0.50 + H * 0.5), (0.24, 0.24, H), color="#593B22")
        ac.add_box(bm, (sx, D * 0.5, 0.50 + H * 0.5), (0.24, 0.24, H), color="#593B22")
    # 正面障子引戸＋細かい木格子
    ac.add_box(bm, (0, -D * 0.5 - 0.04, 1.56), (2.26, 0.14, 2.08), color="#593B22")
    for dx in (-0.54, 0.54):
        ac.add_box(bm, (dx, -D * 0.5 - 0.07, 1.56), (0.96, 0.08, 1.90), color="#F2EAD5")
        for gx in (-0.28, 0.0, 0.28):
            ac.add_box(bm, (dx + gx, -D * 0.5 - 0.10, 1.56), (0.04, 0.04, 1.88), color="#6B4A2E")
        for gz in (1.05, 1.55, 2.05):
            ac.add_box(bm, (dx, -D * 0.5 - 0.10, gz), (0.94, 0.04, 0.05), color="#6B4A2E")
    # 左右格子窓＆背面窓
    for sx in (-2.65, 2.65):
        b4.add_arched_window(bm, (sx, -D * 0.5, 2.10), 1.24, 1.02, frame_col="#593B22", glass_col="#F5DC93")
    for bx in (-2.2, 0.0, 2.2):
        b4.add_arched_window(bm, (bx, D * 0.5, 2.12), 1.12, 0.94, frame_col="#593B22", glass_col="#F2DA8E", facing="+Y")
    # 金枠道場看板＋紅白懸垂幕＋提灯
    ac.add_box(bm, (0, -D * 0.5 - 0.16, 3.12), (1.72, 0.14, 0.66), color="#D9A83B")
    ac.add_box(bm, (0, -D * 0.5 - 0.20, 3.12), (1.50, 0.08, 0.48), color="#2A364F")
    for sx in (-1.65, 1.65):
        ac.add_box(bm, (sx, -D * 0.5 - 0.18, 2.30), (0.38, 0.05, 1.28), color="#C93B36")
        ac.add_box(bm, (sx, -D * 0.5 - 0.21, 2.30), (0.14, 0.04, 0.92), color="#F2C85B")
    b4.add_hanging_lantern(bm, -2.05, -D * 0.5 - 0.55, 3.35, color="#f2503c", glow="#ffea92")
    b4.add_hanging_lantern(bm, 2.05, -D * 0.5 - 0.55, 3.35, color="#f2503c", glow="#ffea92")
    # リブ付き入母屋二段瓦屋根＋千鳥破風
    b4.add_tiled_hip_roof(bm, 0, 0, 3.65, W + 1.4, D + 1.3, W - 0.6, D - 1.2, 1.05,
                          roof_col="#2D3E5E", rib_col="#1F2C44", ridge_col="#E6B945", n_tiers=2, n_ribs_x=10, n_ribs_y=6)
    b4.add_tiled_hip_roof(bm, 0, 0, 4.66, W - 0.2, D - 0.8, 3.4, 0.36, 1.38,
                          roof_col="#24334F", rib_col="#1A263C", ridge_col="#E6B945", n_tiers=3, n_ribs_x=8, n_ribs_y=5, finial=True)
    b4.add_tiled_hip_roof(bm, 0, -D * 0.5 - 0.55, 3.35, 3.05, 1.24, 1.45, 0.22, 0.62,
                          roof_col="#2D3E5E", rib_col="#1F2C44", ridge_col="#E6B945", rafter_col=None, n_tiers=2, n_ribs_x=5, n_ribs_y=1)
    return export_bld("bld_dojo", bm)


# =========================================================================
# 2) bld_inn_desert: 砂漠の宿・オアシス館
# =========================================================================
def build_inn_desert():
    bm = ac.new_bmesh()
    W, D, H = 6.6, 5.4, 3.5
    b4.add_stone_course_band(bm, 0, 0, 0.0, W + 0.5, D + 0.5, 0.42, n_courses=2, col_a="#C29258", col_b="#D6A86E")
    bb.add_stone_steps(bm, 0.0, -D * 0.5 - 0.25, 2.4, n_steps=2, step_h=0.18, step_d=0.34, col="#DFB578", col_dark="#C69658")
    ac.add_box(bm, (0, 0, 0.40 + H * 0.5), (W, D, H), color="#F0D8A8")
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, (sx * (W * 0.5 - 0.1), sy * (D * 0.5 - 0.1), 0.40 + H * 0.5), 0.38, 0.32, H + 0.36, segs=10, color="#DFBF88")
            add_cyl(bm, (sx * (W * 0.5 - 0.1), sy * (D * 0.5 - 0.1), 4.18), 0.40, 0.14, 0.36, segs=8, color="#2B9DA6")
    # 装飾胸壁＋鋸歯パラペット
    ac.add_box(bm, (0, 0, 3.98), (W + 0.28, D + 0.28, 0.36), color="#D4A76A")
    ac.add_box(bm, (0, 0, 3.82), (W + 0.34, D + 0.34, 0.14), color="#2B9DA6")
    for i in range(-3, 4):
        ac.add_box(bm, (i * 0.96, -D * 0.5 - 0.06, 4.24), (0.48, 0.20, 0.22), color="#E6C288")
        ac.add_box(bm, (i * 0.96, D * 0.5 + 0.06, 4.24), (0.48, 0.20, 0.22), color="#E6C288")
    # ターコイズリブ付き丸ドーム＋金尖塔
    ac.add_ellipsoid(bm, (0, 0.1, 4.20), (1.78, 1.68, 1.48), u_seg=16, v_seg=10, color="#2EA8B2", smooth=True)
    for k in range(6):
        a = (k / 6.0) * math.pi
        ac.add_box(bm, (0, 0.1, 4.95), (0.10, 3.32, 1.42), color="#E8BC44",
                   rot_mat=Matrix.Rotation(a, 4, "Z")) if False else None
        p0 = Vector((math.cos(a) * 1.72, 0.1 + math.sin(a) * 1.62, 4.22))
        p1 = Vector((math.cos(a) * 0.22, 0.1 + math.sin(a) * 0.22, 5.65))
        ac.add_cone_cyl(bm, p0, p1, 0.065, 0.04, segments=5, color="#f2cc5a", smooth=False)
    add_cyl(bm, (0, 0.1, 5.88), 0.18, 0.04, 0.58, segs=8, color="#E8BC44")
    ac.add_ellipsoid(bm, (0, 0.1, 5.68), (0.24, 0.24, 0.22), u_seg=10, v_seg=6, color="#F2CA52", smooth=True)
    ac.add_ellipsoid(bm, (2.1, -0.3, 4.18), (0.98, 0.92, 0.88), u_seg=12, v_seg=8, color="#37B8C2", smooth=True)
    add_cyl(bm, (2.1, -0.3, 5.14), 0.10, 0.03, 0.34, segs=6, color="#E8BC44")
    # 正面アーチ扉＋オーニング＋アーチ窓＋壺
    ac.add_box(bm, (0, -D * 0.5 - 0.06, 1.45), (1.92, 0.18, 2.15), color="#B87E46")
    ac.add_box(bm, (0, -D * 0.5 - 0.10, 1.40), (1.52, 0.10, 1.94), color="#6E4427")
    ac.add_ellipsoid(bm, (0, -D * 0.5 - 0.08, 2.40), (0.88, 0.12, 0.54), u_seg=12, v_seg=6, color="#B87E46", smooth=True)
    rot_awn = Euler((math.radians(24), 0, 0), "XYZ").to_matrix()
    for i in range(6):
        ax = -2.25 + i * 0.90
        col = "#E06D32" if i % 2 == 0 else "#FFF5E2"
        ac.add_box(bm, (ax, -D * 0.5 - 0.60, 2.66), (0.89, 1.28, 0.10), color=col, rot_mat=rot_awn)
        ac.add_box(bm, (ax, -D * 0.5 - 1.18, 2.34), (0.88, 0.06, 0.18), color=col)
    for sx in (-2.20, 2.20):
        b4.add_arched_window(bm, (sx, -D * 0.5, 1.75), 1.00, 1.06, frame_col="#2B9DA6", glass_col="#F5DE93")
    for sx in (-1.8, 1.8):
        b4.add_arched_window(bm, (sx, D * 0.5, 2.10), 1.04, 1.02, frame_col="#2B9DA6", glass_col="#F5DE93", facing="+Y")
    for sx in (-1.40, 1.40):
        ac.add_ellipsoid(bm, (sx, -D * 0.5 - 0.36, 0.62), (0.28, 0.28, 0.34), u_seg=10, v_seg=6, color="#C9643B", smooth=True)
        add_cyl(bm, (sx, -D * 0.5 - 0.36, 0.98), 0.16, 0.21, 0.14, segs=10, color="#B25430")
    return export_bld("bld_inn_desert", bm)


# =========================================================================
# 3) bld_forge_volcano: 火山の鍛冶屋・研究砦
# =========================================================================
def build_forge_volcano():
    bm = ac.new_bmesh()
    W, D, H = 6.8, 5.2, 3.2
    b4.add_stone_course_band(bm, 0, 0, 0.0, W + 0.6, D + 0.6, 0.52, n_courses=2, col_a="#353842", col_b="#4a4e5c")
    ac.add_box(bm, (0, 0, 0.50 + H * 0.5), (W, D, H), color="#525663")
    ac.add_box(bm, (0, 0, 1.96), (W + 0.14, D + 0.14, 0.22), color="#30333c")
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * W * 0.5, sy * D * 0.5, 0.50 + H * 0.5), (0.58, 0.58, H + 0.24), color="#3B3E49")
            ac.add_box(bm, (sx * W * 0.5, sy * D * 0.5, 3.60), (0.68, 0.68, 0.20), color="#C98A3E")
    # 大型溶鉱煙突＋鉄箍バンド＋火炎グロー
    add_cyl(bm, (2.2, 1.2, 3.95), 0.96, 0.72, 4.90, segs=12, color="#434754")
    for bz in (4.3, 5.3, 6.28):
        add_cyl(bm, (2.2, 1.2, bz), 0.88, 0.88, 0.18, segs=12, color="#2A2D36")
    add_cyl(bm, (2.2, 1.2, 6.46), 0.64, 0.64, 0.08, segs=12, color="#FF7B29")
    # 溶鉱赤銅リブ付き大屋根
    b4.add_tiled_hip_roof(bm, 0, 0, 3.68, W + 0.95, D + 0.95, W - 0.8, 0.45, 1.68,
                          roof_col="#8C3B2B", rib_col="#66281c", ridge_col="#C98A3E", rafter_col="#353842", n_tiers=3, n_ribs_x=9, n_ribs_y=5, finial=True)
    # 正面溶鉱アーチ開口＋鉄格子＋金床＆水桶＋篝火
    ac.add_box(bm, (-0.5, -D * 0.5 - 0.08, 1.56), (2.46, 0.24, 2.12), color="#2F323B")
    ac.add_box(bm, (-0.5, -D * 0.5 - 0.14, 1.52), (1.98, 0.10, 1.88), color="#FF8C32")
    ac.add_box(bm, (-0.5, -D * 0.5 - 0.16, 1.18), (1.35, 0.08, 0.96), color="#FFE068")
    for dx in (-1.08, -0.50, 0.08):
        ac.add_box(bm, (dx, -D * 0.5 - 0.20, 1.52), (0.10, 0.06, 1.88), color="#262930")
    ac.add_box(bm, (2.05, -D * 0.5 - 0.36, 0.72), (1.38, 0.74, 0.50), color="#464A57")
    ac.add_box(bm, (2.05, -D * 0.5 - 0.36, 1.14), (0.86, 0.44, 0.30), color="#262930")
    ac.add_box(bm, (2.38, -D * 0.5 - 0.36, 1.18), (0.36, 0.26, 0.16), color="#262930")
    b4.add_brazier(bm, -2.35, -D * 0.5 - 0.42, 0.0, scale=1.05)
    b4.add_arched_window(bm, (2.05, -D * 0.5, 2.46), 1.05, 0.88, frame_col="#2F323B", glass_col="#FFA347")
    for bx in (-1.8, 1.4):
        b4.add_arched_window(bm, (bx, D * 0.5, 2.12), 1.10, 0.90, frame_col="#2F323B", glass_col="#FF9638", facing="+Y")
    return export_bld("bld_forge_volcano", bm)


# =========================================================================
# 4) bld_mansion_ruin: 古びた洋館・幽霊屋敷
# =========================================================================
def build_mansion_ruin():
    bm = ac.new_bmesh()
    W, D, H = 7.2, 5.2, 4.4
    b4.add_stone_course_band(bm, 0, 0, 0.0, W + 0.6, D + 0.6, 0.56, n_courses=2, col_a="#4d4c5c", col_b="#626072")
    bb.add_stone_steps(bm, 0.0, -D * 0.5 - 0.35, 2.5, n_steps=2, step_h=0.22, step_d=0.38, col="#686678", col_dark="#525060")
    ac.add_box(bm, (0, 0, 0.56 + H * 0.5), (W, D, H), color="#87849A")
    ac.add_box(bm, (0, 0, 2.86), (W + 0.22, D + 0.22, 0.24), color="#625f76")
    # コーナー石積みクォイン
    for sx in (-1, 1):
        for sy in (-1, 1):
            for zi in range(5):
                ac.add_box(bm, (sx * (W * 0.5 - 0.14), sy * (D * 0.5 - 0.14), 1.05 + zi * 0.86),
                           (0.42 + (0.08 if zi % 2 == 0 else 0.0), 0.42, 0.42), color="#6c697e")
    # リブ付き深紫急勾配屋根
    b4.add_tiled_hip_roof(bm, 0, 0, 4.96, W + 0.85, D + 0.85, W - 1.6, 0.40, 2.15,
                          roof_col="#3E2D59", rib_col="#2c1f42", ridge_col="#d0b254", rafter_col="#342a40", n_tiers=3, n_ribs_x=9, n_ribs_y=5, finial=True)
    # 左角ゴシック尖塔＋リブ円錐帽
    add_cyl(bm, (-2.8, -1.6, 3.60), 1.06, 0.98, 5.80, segs=10, color="#78758C")
    add_cyl(bm, (-2.8, -1.6, 6.45), 1.18, 1.12, 0.22, segs=10, color="#565268")
    add_cyl(bm, (-2.8, -1.6, 7.72), 1.28, 0.04, 2.48, segs=10, color="#32234A")
    add_cyl(bm, (-2.8, -1.6, 9.05), 0.06, 0.02, 0.48, segs=6, color="#D4B858")
    # 正面ポーチ＋重厚扉＋怪しい紫篝火
    ac.add_box(bm, (0, -D * 0.5 - 0.35, 1.76), (2.28, 0.72, 2.40), color="#6A677C")
    b4.add_tiled_hip_roof(bm, 0, -D * 0.5 - 0.35, 2.94, 2.70, 1.10, 1.20, 0.20, 0.65,
                          roof_col="#3E2D59", rib_col="#2c1f42", ridge_col="#d0b254", rafter_col=None, n_tiers=2, n_ribs_x=4, n_ribs_y=1)
    ac.add_box(bm, (0, -D * 0.5 - 0.72, 1.62), (1.36, 0.12, 2.06), color="#3B2A38")
    b4.add_brazier(bm, -1.62, -D * 0.5 - 0.65, 0.0, scale=0.92, stone_col="#524f64", flame_col="#a858ff", core_col="#f0d4ff")
    b4.add_brazier(bm, 1.62, -D * 0.5 - 0.65, 0.0, scale=0.92, stone_col="#524f64", flame_col="#a858ff", core_col="#f0d4ff")
    # 怪しく光るゴシックアーチ窓
    for wz in (1.76, 3.86):
        for wx in (-2.25, 2.25):
            b4.add_arched_window(bm, (wx, -D * 0.5, wz), 0.88, 1.18, frame_col="#3A3548", glass_col="#9BE6D8" if wz > 3.0 else "#B29BE8")
    b4.add_arched_window(bm, (0, -D * 0.5, 4.05), 0.96, 1.12, frame_col="#3A3548", glass_col="#B29BE8")
    for wx in (-2.0, 0.0, 2.0):
        b4.add_arched_window(bm, (wx, D * 0.5, 3.72), 0.88, 1.10, frame_col="#3A3548", glass_col="#9BE6D8", facing="+Y")
    return export_bld("bld_mansion_ruin", bm)


# =========================================================================
# 5) bld_temple_dragon: 竜の祭壇神殿
# =========================================================================
def build_temple_dragon():
    bm = ac.new_bmesh()
    W, D = 8.0, 6.2
    b4.add_stone_course_band(bm, 0, 0, 0.0, W + 1.0, D + 1.0, 0.36, n_courses=1, col_a="#b6b2aa", col_b="#cbc6bc")
    b4.add_stone_course_band(bm, 0, 0, 0.36, W + 0.4, D + 0.4, 0.28, n_courses=1, col_a="#cfcbc2", col_b="#e2ddd4")
    b4.add_stone_course_band(bm, 0, 0, 0.64, W - 0.2, D - 0.2, 0.28, n_courses=1, col_a="#e6e2d8", col_b="#f2eee4")
    for i in range(3):
        ac.add_box(bm, (0, -D * 0.5 - 0.70 + i * 0.22, 0.14 + i * 0.28), (3.25 - i * 0.2, 0.42, 0.28), color="#DDD9CE")
    # 白金列柱（溝入り円柱＋二重金柱頭）
    for sx in (-3.1, -1.3, 1.3, 3.1):
        for sy in (-2.35, 2.35):
            add_cyl(bm, (sx, sy, 2.90), 0.34, 0.29, 3.96, segs=12, color="#EDE9DF")
            add_cyl(bm, (sx, sy, 4.78), 0.44, 0.44, 0.24, segs=10, color="#E2B646")
            add_cyl(bm, (sx, sy, 1.04), 0.44, 0.36, 0.24, segs=10, color="#D8D3C8")
    ac.add_box(bm, (0, 1.25, 2.90), (5.2, 2.2, 3.96), color="#E2DDD2")
    # 中央祭壇＋光る蒼い竜宝珠＋浮遊リング
    ac.add_box(bm, (0, -0.35, 1.35), (1.85, 1.35, 0.86), color="#D0CCC0")
    ac.add_box(bm, (0, -0.35, 1.84), (2.02, 1.50, 0.14), color="#E2B646")
    ac.add_icosphere(bm, (0, -0.35, 2.58), (0.52, 0.52, 0.58), subdivisions=2, color="#4FD8F5", smooth=True)
    for k in range(10):
        a = (k / 10.0) * 2 * math.pi
        ac.add_box(bm, (math.cos(a) * 0.78, -0.35 + math.sin(a) * 0.78, 2.58), (0.42, 0.08, 0.08),
                   color="#e8bc44", rot_mat=Matrix.Rotation(a + math.pi * 0.5, 4, "Z"))
    # 軒桁とリブ付き神殿大屋根
    ac.add_box(bm, (0, 0, 5.05), (W + 0.15, D + 0.15, 0.36), color="#E6E2D8")
    ac.add_box(bm, (0, 0, 5.28), (W + 0.35, D + 0.35, 0.16), color="#E2B646")
    b4.add_tiled_hip_roof(bm, 0, 0, 5.36, W + 0.95, D + 0.95, W - 2.2, 0.46, 2.08,
                          roof_col="#234A96", rib_col="#1a3772", ridge_col="#E8BC44", rafter_col="#c8c2b6", n_tiers=3, n_ribs_x=10, n_ribs_y=6, finial=True)
    add_cyl(bm, (0, -D * 0.5 - 0.12, 5.96), 0.68, 0.68, 0.18, segs=14, color="#E8BC44",
            rot_mat=Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    add_cyl(bm, (0, -D * 0.5 - 0.18, 5.96), 0.46, 0.46, 0.12, segs=14, color="#4FD8F5",
            rot_mat=Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    b4.add_brazier(bm, -2.35, -D * 0.5 - 0.35, 0.0, scale=1.0, flame_col="#4ed8ff", core_col="#e0ffff")
    b4.add_brazier(bm, 2.35, -D * 0.5 - 0.35, 0.0, scale=1.0, flame_col="#4ed8ff", core_col="#e0ffff")
    return export_bld("bld_temple_dragon", bm)


# =========================================================================
# 6) bld_camp_gate: 探検キャンプの櫓門
# =========================================================================
def build_camp_gate():
    bm = ac.new_bmesh()
    for sx in (-2.4, 2.4):
        b4.add_stone_course_band(bm, sx, 0, 0.0, 1.58, 1.58, 0.44, n_courses=2, col_a="#827c72", col_b="#9a9488")
        for px in (-0.45, 0.45):
            for py in (-0.45, 0.45):
                add_cyl(bm, (sx + px, py, 2.20), 0.16, 0.14, 3.80, segs=8, color="#7A5230")
                # 縄縛りリング
                for rz in (1.2, 2.4, 3.2):
                    add_cyl(bm, (sx + px, py, rz), 0.18, 0.18, 0.12, segs=8, color="#d2b678")
        # 櫓のX筋交い
        ac.add_cone_cyl(bm, (sx - 0.45, -0.45, 0.6), (sx + 0.45, -0.45, 3.1), 0.07, 0.07, segments=6, color="#8c6038", smooth=False)
        ac.add_cone_cyl(bm, (sx + 0.45, -0.45, 0.6), (sx - 0.45, -0.45, 3.1), 0.07, 0.07, segments=6, color="#8c6038", smooth=False)
        ac.add_box(bm, (sx, 0, 3.35), (1.46, 1.46, 0.18), color="#9B6E42")
        for sy in (-0.64, 0.64):
            ac.add_box(bm, (sx, sy, 3.82), (1.38, 0.12, 0.72), color="#8B5E36")
        add_cyl(bm, (sx, 0, 4.95), 0.055, 0.04, 1.92, segs=6, color="#5C3B20")
        ac.add_box(bm, (sx + 0.44, 0, 5.56), (0.88, 0.06, 0.50), color="#E04B3E")
        ac.add_box(bm, (sx + 0.44, 0, 5.56), (0.36, 0.08, 0.18), color="#F5D35E")
    ac.add_box(bm, (0, 0, 3.38), (5.84, 1.48, 0.24), color="#9B6E42")
    for sy in (-0.68, 0.68):
        ac.add_box(bm, (0, sy, 3.80), (3.82, 0.12, 0.66), color="#7A5230")
    b4.add_tiled_hip_roof(bm, 0, 0, 4.25, 6.65, 2.30, 4.42, 0.30, 1.18,
                          roof_col="#E38232", rib_col="#bd6620", ridge_col="#FFF3DA", rafter_col="#6b4628", n_tiers=2, n_ribs_x=9, n_ribs_y=2, finial=True)
    ac.add_box(bm, (0, -0.76, 3.82), (1.72, 0.12, 0.58), color="#6B4628")
    ac.add_box(bm, (0, -0.82, 3.82), (1.46, 0.06, 0.40), color="#E6C27A")
    b4.add_hanging_lantern(bm, -1.45, -0.78, 3.32, color="#f2a438", glow="#fff098")
    b4.add_hanging_lantern(bm, 1.45, -0.78, 3.32, color="#f2a438", glow="#fff098")
    return export_bld("bld_camp_gate", bm)


def render_preview(glb_list):
    from PIL import Image, ImageDraw

    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 340
    scene.render.resolution_y = 320
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("PrevWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.90, 0.93, 1.0)
        bg.inputs["Strength"].default_value = 0.78

    for name, rot, energy in (("Key", (50, 0, -30), 2.3), ("Fill", (35, 0, 145), 1.0)):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    tmp_dir = "/tmp/p3_buildings_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols, rows = 3, 2
    W, H = 340, 320
    cell_w = W * 2 + 12
    canvas = Image.new("RGB", (cols * cell_w + 16, 40 + rows * (H + 28)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "v2 Overhaul — 6 P3 Biome Buildings (Left 3/4 Front | Right 3/4 Back)", fill=(28, 30, 36))

    for idx, (label, path) in enumerate(glb_list):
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
                    mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
                    mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
        ctr = (mn + mx) * 0.5
        span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        cam_data.ortho_scale = span * 1.24
        dist = span * 3.0

        r, c = idx // cols, idx % cols
        ox, oy = 8 + c * cell_w, 40 + r * (H + 28)
        draw.text((ox + 6, oy + 4), label, fill=(25, 28, 35))
        for vi, vec in enumerate((Vector((0.68, -0.76, 0.44)), Vector((-0.68, 0.76, 0.44)))):
            v = vec.normalized()
            cam_obj.location = ctr + v * dist
            cam_obj.rotation_euler = (ctr - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            out_p = os.path.join(tmp_dir, f"{label}_{vi}.png")
            scene.render.filepath = out_p
            bpy.ops.render.render(write_still=True)
            canvas.paste(Image.open(out_p).convert("RGB"), (ox + vi * W, oy + 24))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({canvas.size})")


def main():
    builders = [
        ("bld_dojo", build_dojo),
        ("bld_inn_desert", build_inn_desert),
        ("bld_forge_volcano", build_forge_volcano),
        ("bld_mansion_ruin", build_mansion_ruin),
        ("bld_temple_dragon", build_temple_dragon),
        ("bld_camp_gate", build_camp_gate),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview(glbs)


if __name__ == "__main__":
    main()
