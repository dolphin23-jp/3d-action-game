"""
ツムジドリ（tsumujidori）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/tsumujidori/build_tsumujidori.py
  blender --background --python art/src/tsumujidori/build_tsumujidori.py -- --compare

仕様:
  - 発注書: art/jobs/mon_tsumujidori.yaml
  - 出力先: public/models/monster/tsumujidori.glb
  - サイズクラス: M（上限 5,000 tris）、高さ: 1.250m（地面に立つ）
  - 部位: body, head, wing_L, wing_R, leg_L, leg_R, tail_01
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "tsumujidori.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "tsumujidori", "tsumujidori_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "tsumujidori", "tsumujidori_compare.png")

COL_FEATHER = "#e2b778"
COL_FEATHER_DARK = "#c29258"
COL_CREAM = "#f6e5bd"
COL_WHITE = "#f8f1d6"
COL_BEAK = "#e88b3a"
COL_EYE_IRIS = "#80342e"
COL_DARK = "#451436"
COL_PURE_WHITE = "#ffffff"


def build_body_mesh():
    """身軽でふっくらした鳥の胴（黄土色の背中・クリーム色の胸）。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, 0.22, -0.14), "rx": 0.115, "rz": 0.100, "white_frac": 0.25, "white_dir": (0.0, -0.5, -0.85)},
        {"pos": (0.0, 0.10, -0.09), "rx": 0.195, "rz": 0.175, "white_frac": 0.42, "white_dir": (0.0, -0.75, -0.65)},
        {"pos": (0.0, -0.02, 0.02), "rx": 0.210, "rz": 0.188, "white_frac": 0.46, "white_dir": (0.0, -0.92, -0.35)},
        {"pos": (0.0, -0.08, 0.15), "rx": 0.185, "rz": 0.168, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.10, 0.26), "rx": 0.135, "rz": 0.125, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_FEATHER, bottom_color=COL_CREAM)

    # 胸元のふわふわ羽毛房（3 つ）
    tufts = [
        ((0.0, -0.255, 0.06), (0.0, -0.4, -0.9)),
        ((-0.075, -0.240, 0.08), (-0.2, -0.4, -0.9)),
        ((0.075, -0.240, 0.08), (0.2, -0.4, -0.9)),
    ]
    ac.add_tuft_spikes(bm, tufts, base_r=0.042, height=0.052, color=COL_CREAM, smooth=True, segs=4)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """鳥の頭＋するどい目＋橙のくちばし＋頭上の白いうずまき冠羽（立体で左右厚みあり）。"""
    bm = ac.new_bmesh()
    # 頭本体（背中〜頭頂は黄土色、ほお〜顔面はクリーム色）
    head_sections = [
        {"pos": (0.0, 0.00, 0.00), "rx": 0.132, "rz": 0.122, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.02, 0.11), "rx": 0.165, "rz": 0.158, "white_frac": 0.48, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.01, 0.21), "rx": 0.150, "rz": 0.145, "white_frac": 0.30, "white_dir": (0.0, -1.0, -0.2)},
        {"pos": (0.0, 0.01, 0.27), "rx": 0.100, "rz": 0.095, "white_frac": 0.0},
    ]
    ac.add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FEATHER, bottom_color=COL_CREAM)

    # 橙の短く鋭いくちばし（上くちばし＋下くちばし）
    ac.add_cone_cyl(bm, (0.0, -0.14, 0.135), (0.0, -0.285, 0.112), 0.056, 0.006, segments=7, color=COL_BEAK, smooth=True)
    ac.add_cone_cyl(bm, (0.0, -0.135, 0.102), (0.0, -0.242, 0.098), 0.044, 0.008, segments=6, color="#cc6f28", smooth=True)

    # するどい目つき（左右）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(26), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.088, -0.122, 0.158), (0.048, 0.022, 0.036), u_seg=10, v_seg=6, color=COL_PURE_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.084, -0.136, 0.156), (0.030, 0.016, 0.030), u_seg=8, v_seg=5, color=COL_EYE_IRIS, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.082, -0.144, 0.156), (0.017, 0.012, 0.019), u_seg=6, v_seg=4, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.074, -0.150, 0.168), (0.009, 0.007, 0.009), u_seg=6, v_seg=4, color=COL_PURE_WHITE, smooth=True, rot_mat=rot_e)
        # 鋭い眉まぶた
        rot_b = Matrix.Rotation(sx * math.radians(-26), 3, "Y") @ rot_e
        ac.add_box(bm, (sx * 0.090, -0.132, 0.186), (0.100, 0.036, 0.022), color=COL_DARK, smooth=False, rot_mat=rot_b)

    # 頭上の白いうずまき冠羽（厚みのあるふっくらカール＋後ろへ跳ねる風羽で前後左右から立体的に映える！）
    crest_pts = [
        (0.0, -0.145, 0.215),
        (0.0, -0.115, 0.285),
        (0.0, -0.020, 0.345),
        (0.0, 0.065, 0.425),
        (0.0, 0.045, 0.515),
        (0.0, -0.030, 0.545),
        (0.0, -0.088, 0.500),
        (0.0, -0.072, 0.440),
        (0.0, -0.015, 0.432),
        (0.0, 0.005, 0.468),
    ]
    crest_rads = [
        (0.036, 0.024),
        (0.078, 0.044),
        (0.092, 0.056),
        (0.082, 0.062),
        (0.068, 0.058),
        (0.058, 0.054),
        (0.048, 0.046),
        (0.040, 0.038),
        (0.034, 0.032),
        (0.026, 0.026),
    ]
    ac.add_curved_tube(bm, crest_pts, crest_rads, segments=9, color=COL_WHITE, smooth=True)
    # 冠羽の後ろ跳ね飾り羽（左右へ少し開く 2 本）
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(sx * 0.055, -0.04, 0.28), (sx * 0.085, 0.08, 0.31), (sx * 0.065, 0.19, 0.37)],
            [(0.032, 0.028), (0.026, 0.024), (0.008, 0.008)], segments=6, color=COL_WHITE, smooth=True,
        )

    return ac.finalize_bmesh(bm)


def build_wing_mesh(side_sign):
    """たたんだ先のとがった長い翼（肩の付け根が原点。付け根で開ける）。うずまき模様付き。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 翼の本体（肩から後ろ斜め下へ鋭く伸びる流線形の羽）
    wing_pts = [
        (0.0, 0.0, 0.02),
        (s * 0.078, 0.07, -0.06),
        (s * 0.088, 0.21, -0.18),
        (s * 0.062, 0.38, -0.30),
        (s * 0.025, 0.54, -0.40),
    ]
    wing_rads = [
        (0.045, 0.085),
        (0.055, 0.125),
        (0.048, 0.115),
        (0.032, 0.078),
        (0.012, 0.025),
    ]
    ac.add_curved_tube(bm, wing_pts, wing_rads, segments=8, color=COL_FEATHER, smooth=True)
    # 翼先の明るいクリーム色風切り羽（段差表現）
    tip_pts = [
        (s * 0.082, 0.22, -0.22),
        (s * 0.060, 0.39, -0.32),
        (s * 0.022, 0.56, -0.415),
    ]
    ac.add_curved_tube(bm, tip_pts, [(0.028, 0.068), (0.022, 0.052), (0.008, 0.016)], segments=6, color=COL_CREAM, smooth=True)

    # 肩のうずまき模様（外側面に立体浮き出しスパイラル）
    swirl_pts = []
    for k in range(11):
        t = k / 10.0
        ang = t * 2.0 * math.pi * 1.45
        r = 0.062 * (1.0 - 0.78 * t)
        sy = 0.095 + math.cos(ang) * r
        sz = -0.065 + math.sin(ang) * r
        sx_pos = s * (0.124 + 0.010 * (1.0 - t * 0.3))
        swirl_pts.append((sx_pos, sy, sz))
    ac.add_curved_tube(bm, swirl_pts, [0.009] * len(swirl_pts), segments=5, color=COL_WHITE, smooth=True)

    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """橙の鳥の足（折れないよう適度な太さ＋3 本前指・1 本後ろ指）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 羽毛の太もも付け根
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.03), (0.0, 0.0, -0.075), 0.058, 0.036, segments=8, color=COL_FEATHER, smooth=True)
    # 橙のすね
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.065), (0.0, -0.02, -0.235), 0.026, 0.022, segments=7, color=COL_BEAK, smooth=True)
    # 足指（前 3 本＋後 1 本）
    base = Vector((0.0, -0.02, -0.232))
    for dx, dy in [(-0.055, -0.105), (0.0, -0.128), (0.055, -0.105), (0.0, 0.078)]:
        ac.add_cone_cyl(bm, base, base + Vector((dx, dy, -0.012)), 0.020, 0.008, segments=5, color=COL_BEAK, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.252:
            v.co.z = -0.252
    return ac.finalize_bmesh(bm)


def build_tail_mesh():
    """扇状に広がる 3 枚の尾羽（tail_01、付け根が原点）。"""
    bm = ac.new_bmesh()
    for ang_deg, length, col in [(-22, 0.36, COL_FEATHER_DARK), (0, 0.42, COL_FEATHER), (22, 0.36, COL_FEATHER_DARK)]:
        rad = math.radians(ang_deg)
        dx = math.sin(rad)
        dy = math.cos(rad)
        pts = [
            (0.0, 0.0, 0.0),
            (dx * length * 0.5, dy * length * 0.5, -0.11),
            (dx * length, dy * length, -0.21),
        ]
        ac.add_curved_tube(bm, pts, [(0.042, 0.018), (0.056, 0.018), (0.032, 0.010)], segments=6, color=col, smooth=True)
        # 尾羽先のクリーム色アクセント
        ac.add_ellipsoid(bm, (dx * length * 0.94, dy * length * 0.94, -0.198), (0.038, 0.045, 0.014), u_seg=6, v_seg=4, color=COL_CREAM, smooth=True)
    return ac.finalize_bmesh(bm)


def build_tsumujidori():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "wing_L": build_wing_mesh(+1),
        "wing_R": build_wing_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
        "tail_01": build_tail_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.42)),
        "head": Vector((0.0, -0.09, 0.66)),
        "wing_L": Vector((0.165, -0.02, 0.54)),
        "wing_R": Vector((-0.165, -0.02, 0.54)),
        "leg_L": Vector((0.095, 0.02, 0.252)),
        "leg_R": Vector((-0.095, 0.02, 0.252)),
        "tail_01": Vector((0.0, 0.21, 0.29)),
    }
    sockets_world = {
        "mouth": (0.0, -0.39, 0.77),
        "overhead": (0.0, 0.0, 1.32),
        "hit_center": (0.0, 0.0, 0.48),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="tsumujidori_mat",
        out_glb=OUT_GLB,
        target_height=1.250,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_tsumujidori()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "tsumujidori")
