"""
主人公（chr_player）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/chr_player/build_chr_player.py
  blender --background --python art/src/chr_player/build_chr_player.py -- --compare

仕様:
  - 発注書: art/jobs/chr_player.yaml
  - 出力先: public/models/character/chr_player.glb
  - 三角形上限: 3,000 tris、高さ: 1.500m（約 3 頭身）
  - 部位: body, head, arm_L, arm_R, leg_L, leg_R
  - 目印: overhead, ground
"""

import math
import os
import sys
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "character", "chr_player.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "chr_player", "chr_player_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "chr_player", "chr_player_compare.png")

COL_HAT = "#d9c08e"
COL_HAT_BAND = "#6e4a2e"
COL_EMBLEM = "#f5ebd0"
COL_EMBLEM_ACCENT = "#c94a38"
COL_HAIR = "#4a3426"
COL_SKIN = "#f2c9a0"
COL_CHEEK = "#eb9c8e"
COL_JACKET = "#2f3550"
COL_JACKET_DARK = "#22273c"
COL_SHORTS = "#b59565"
COL_BAG = "#8a5a34"
COL_BAG_DARK = "#663f22"
COL_MAP = "#ead8ad"
COL_BOOT = "#7a4c2a"
COL_BOOT_SOLE = "#472c18"
COL_WHITE = "#f4f1e8"
COL_EYE = "#2b1c1c"
COL_PURE_WHITE = "#ffffff"


def build_body_mesh():
    """紺色の上着＋黄土色半ズボンの腰＋斜めがけ革かばん＆巻いた地図（body に含む）。"""
    bm = ac.new_bmesh()
    # 腰（半ズボンの骨盤部分）
    ac.add_ellipsoid(bm, (0.0, 0.0, -0.145), (0.148, 0.115, 0.088), u_seg=10, v_seg=6, color=COL_SHORTS, smooth=True)
    # 紺色の上着（胴体）
    jacket_sections = [
        {"pos": (0.0, 0.0, -0.105), "rx": 0.158, "rz": 0.122},
        {"pos": (0.0, 0.0, 0.045), "rx": 0.152, "rz": 0.116},
        {"pos": (0.0, 0.0, 0.195), "rx": 0.146, "rz": 0.108},
        {"pos": (0.0, 0.0, 0.255), "rx": 0.105, "rz": 0.088},
    ]
    ac.add_elliptic_loft(bm, jacket_sections, segments=10, smooth=True, top_color=COL_JACKET)
    # 襟＆インナーの V シャツ
    ac.add_ellipsoid(bm, (0.0, -0.045, 0.245), (0.068, 0.068, 0.042), u_seg=8, v_seg=5, color=COL_HAT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.255), (0.105, 0.095, 0.032), u_seg=8, v_seg=5, color=COL_JACKET_DARK, smooth=True)
    # 正面ボタンライン
    ac.add_box(bm, (0.0, -0.116, 0.06), (0.022, 0.014, 0.30), color=COL_JACKET_DARK, smooth=False)

    # ななめがけの革かばんベルト（右肩 -X → 左腰 +X へ前後にぐるり）
    strap_front = [(-0.105, -0.082, 0.245), (-0.01, -0.122, 0.08), (0.115, -0.098, -0.095), (0.175, -0.02, -0.145)]
    strap_back = [(-0.105, 0.082, 0.245), (-0.01, 0.120, 0.08), (0.115, 0.102, -0.095), (0.175, 0.03, -0.145)]
    ac.add_curved_tube(bm, strap_front, [(0.018, 0.012)] * 4, segments=4, color=COL_BAG, smooth=True)
    ac.add_curved_tube(bm, strap_back, [(0.018, 0.012)] * 4, segments=4, color=COL_BAG, smooth=True)

    # 左腰後ろの革かばん本体＋フラップ＋巻いた地図 2 本（後ろ・斜め後ろの上から目立つ探検家アイコン！）
    rot_bag = Matrix.Rotation(math.radians(14), 3, "Z")
    ac.add_box(bm, (0.165, 0.095, -0.105), (0.165, 0.095, 0.165), color=COL_BAG, smooth=False, rot_mat=rot_bag)
    ac.add_box(bm, (0.168, 0.135, -0.065), (0.155, 0.028, 0.088), color=COL_BAG_DARK, smooth=False, rot_mat=rot_bag)
    # 巻いた地図 2 本（かばんから斜め後ろ上にのぞく）
    ac.add_cone_cyl(bm, (0.140, 0.095, -0.02), (0.170, 0.135, 0.165), 0.028, 0.030, segments=6, color=COL_MAP, smooth=True)
    ac.add_cone_cyl(bm, (0.195, 0.085, -0.02), (0.245, 0.125, 0.145), 0.026, 0.028, segments=6, color=COL_MAP, smooth=True)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """3 頭身のかわいい頭（鼻なし・薄い板の目まゆ口）＋くせのある濃い茶髪＋広つば探検帽（紋章付き）。"""
    bm = ac.new_bmesh()
    # 首＋丸い顔
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.02), (0.0, 0.0, 0.06), 0.056, 0.052, segments=7, color=COL_SKIN, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.225), (0.205, 0.195, 0.198), u_seg=12, v_seg=8, color=COL_SKIN, smooth=True)
    # 左右の耳
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.205, 0.01, 0.205), (0.032, 0.028, 0.044), u_seg=6, v_seg=4, color=COL_SKIN, smooth=True)

    # 顔パーツ（2〜5mm 浮かせた薄い板・だ円、鼻は作らない）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(14), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.075, -0.186, 0.212), (0.032, 0.010, 0.040), u_seg=8, v_seg=5, color=COL_EYE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.066, -0.194, 0.226), (0.010, 0.006, 0.012), u_seg=6, v_seg=4, color=COL_PURE_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_box(bm, (sx * 0.076, -0.186, 0.268), (0.056, 0.010, 0.014), color=COL_HAIR, smooth=False, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.118, -0.168, 0.172), (0.026, 0.008, 0.016), u_seg=6, v_seg=4, color=COL_CHEEK, smooth=True, rot_mat=rot_e)

    # にっこり口（薄いカーブ線）
    ac.add_curved_tube(
        bm,
        [(-0.036, -0.188, 0.145), (0.0, -0.194, 0.132), (0.036, -0.188, 0.145)],
        [0.006, 0.006, 0.006], segments=4, color=COL_EYE, smooth=True,
    )

    # 濃い茶のくせ毛（後頭部・側頭部ベース＋前髪＆後ろ髪の毛束）
    ac.add_ellipsoid(bm, (0.0, 0.035, 0.265), (0.218, 0.205, 0.185), u_seg=10, v_seg=7, color=COL_HAIR, smooth=True)
    hair_spikes = [
        ((0.0, -0.165, 0.34), (0.0, -0.45, -0.90)),
        ((-0.075, -0.155, 0.34), (-0.25, -0.40, -0.88)),
        ((0.075, -0.155, 0.34), (0.25, -0.40, -0.88)),
        ((-0.145, -0.115, 0.32), (-0.50, -0.35, -0.80)),
        ((0.145, -0.115, 0.32), (0.50, -0.35, -0.80)),
        ((-0.205, 0.02, 0.20), (-0.75, 0.20, -0.60)),
        ((0.205, 0.02, 0.20), (0.75, 0.20, -0.60)),
        ((-0.135, 0.165, 0.15), (-0.35, 0.55, -0.75)),
        ((0.135, 0.165, 0.15), (0.35, 0.55, -0.75)),
        ((0.0, 0.195, 0.14), (0.0, 0.60, -0.80)),
    ]
    ac.add_tuft_spikes(bm, hair_spikes, base_r=0.056, height=0.095, color=COL_HAIR, smooth=True, segs=4)

    # つばの広い探検帽（うすい黄土色 #d9c08e＋茶帯＋正面コンパス紋章）
    ac.add_cone_cyl(bm, (0.0, 0.01, 0.335), (0.0, 0.01, 0.370), 0.385, 0.235, segments=14, color=COL_HAT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.01, 0.425), (0.235, 0.228, 0.165), u_seg=12, v_seg=7, color=COL_HAT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.01, 0.592), (0.028, 0.028, 0.018), u_seg=6, v_seg=4, color=COL_HAT_BAND, smooth=True)
    ac.add_cone_cyl(bm, (0.0, 0.01, 0.368), (0.0, 0.01, 0.425), 0.244, 0.236, segments=14, color=COL_HAT_BAND, smooth=True)
    rot_m = Matrix.Rotation(math.radians(-18), 3, "X")
    ac.add_ellipsoid(bm, (-0.075, -0.225, 0.445), (0.060, 0.022, 0.060), u_seg=8, v_seg=5, color=COL_HAT_BAND, smooth=True, rot_mat=rot_m)
    ac.add_ellipsoid(bm, (-0.075, -0.236, 0.445), (0.046, 0.016, 0.046), u_seg=8, v_seg=5, color=COL_EMBLEM, smooth=True, rot_mat=rot_m)
    ac.add_ellipsoid(bm, (-0.075, -0.246, 0.445), (0.018, 0.012, 0.032), u_seg=6, v_seg=4, color=COL_EMBLEM_ACCENT, smooth=True, rot_mat=rot_m)

    return ac.finalize_bmesh(bm)


def build_arm_mesh(side_sign):
    """紺色の上着の袖（左腕に白い腕章）＋丸い手（肩が原点、少し外に開いて下ろす）。"""
    bm = ac.new_bmesh()
    s = side_sign
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.01), (s * 0.115, 0.0, -0.255), 0.062, 0.052, segments=8, color=COL_JACKET, smooth=True)
    ac.add_cone_cyl(bm, (s * 0.095, 0.0, -0.215), (s * 0.118, 0.0, -0.262), 0.058, 0.056, segments=8, color=COL_JACKET_DARK, smooth=True)
    if side_sign > 0:
        ac.add_cone_cyl(bm, (s * 0.028, 0.0, -0.055), (s * 0.068, 0.0, -0.145), 0.064, 0.060, segments=8, color=COL_WHITE, smooth=True)
    ac.add_ellipsoid(bm, (s * 0.128, -0.005, -0.295), (0.044, 0.038, 0.048), u_seg=8, v_seg=5, color=COL_SKIN, smooth=True)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """黄土色の半ズボン脚＋すね＋茶色の編みあげ靴（股の付け根が原点）。"""
    bm = ac.new_bmesh()
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.02), (0.0, 0.0, -0.135), 0.072, 0.078, segments=8, color=COL_SHORTS, smooth=True)
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.125), (0.0, 0.0, -0.225), 0.052, 0.048, segments=7, color=COL_SKIN, smooth=True)
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.205), (0.0, 0.0, -0.255), 0.052, 0.052, segments=7, color=COL_WHITE, smooth=True)
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.245), (0.0, 0.0, -0.345), 0.058, 0.062, segments=8, color=COL_BOOT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.045, -0.345), (0.064, 0.095, 0.045), u_seg=8, v_seg=5, color=COL_BOOT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.045, -0.380), (0.066, 0.098, 0.020), u_seg=8, v_seg=4, color=COL_BOOT_SOLE, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.392:
            v.co.z = -0.392
    return ac.finalize_bmesh(bm)


def build_chr_player():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "arm_L": build_arm_mesh(+1),
        "arm_R": build_arm_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.56)),
        "head": Vector((0.0, 0.0, 0.80)),
        "arm_L": Vector((0.150, 0.0, 0.745)),
        "arm_R": Vector((-0.150, 0.0, 0.745)),
        "leg_L": Vector((0.088, 0.0, 0.392)),
        "leg_R": Vector((-0.088, 0.0, 0.392)),
    }
    sockets_world = {
        "overhead": (0.0, 0.0, 1.52),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="chr_player_mat",
        out_glb=OUT_GLB,
        target_height=1.500,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_chr_player()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "chr_player")
