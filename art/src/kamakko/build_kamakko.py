"""
カマッコ（kamakko）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/kamakko/build_kamakko.py
  blender --background --python art/src/kamakko/build_kamakko.py -- --compare

仕様:
  - 発注書: art/jobs/mon_kamakko.yaml
  - 出力先: public/models/monster/kamakko.glb
  - サイズクラス: M（上限 5,000 tris）、高さ: 1.250m
  - 部位: body, head, arm_L, arm_R, leg_L, leg_R, tuft（head の子）
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "kamakko.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "kamakko", "kamakko_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "kamakko", "kamakko_compare.png")

COL_GREEN = "#72d845"
COL_GREEN_DARK = "#3f9150"
COL_BELLY = "#ccf4b9"
COL_RED = "#d93b3b"
COL_RED_DARK = "#a82828"
COL_EYE_WHITE = "#eef8e8"
COL_EYE_IRIS = "#2b6b3a"
COL_DARK = "#1f2e24"
COL_WHITE = "#ffffff"


def build_body_mesh():
    """直立した細めかわいい胸＋後ろへ張り出す葉っぱ形のカマキリ腹。"""
    bm = ac.new_bmesh()
    # 胸（縦長、正面 -Y 側をうすい黄緑で塗る）
    chest_sections = [
        {"pos": (0.0, 0.02, -0.14), "rx": 0.125, "rz": 0.110, "white_frac": 0.45, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, 0.00, 0.00), "rx": 0.135, "rz": 0.118, "white_frac": 0.46, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.01, 0.14), "rx": 0.118, "rz": 0.102, "white_frac": 0.46, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.02, 0.24), "rx": 0.088, "rz": 0.082, "white_frac": 0.42, "white_dir": (0.0, -1.0, 0.0)},
    ]
    ac.add_elliptic_loft(bm, chest_sections, segments=12, smooth=True, top_color=COL_GREEN, bottom_color=COL_BELLY)

    # お腹の横縞ライン 3 本（立体リブ）
    for z_st in (-0.06, 0.02, 0.10):
        ac.add_curved_tube(
            bm,
            [(-0.085, -0.082, z_st), (0.0, -0.118, z_st - 0.012), (0.085, -0.082, z_st)],
            [0.008, 0.009, 0.008], segments=5, color=COL_GREEN_DARK, smooth=True,
        )

    # 後ろへ張り出すカマキリの葉形おしり（背中側濃い緑・腹側うす黄緑で後ろの上カメラから見分けやすい！）
    abd_sections = [
        {"pos": (0.0, 0.06, -0.10), "rx": 0.108, "rz": 0.085, "white_frac": 0.45, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.20, -0.12), "rx": 0.168, "rz": 0.115, "white_frac": 0.48, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.34, -0.09), "rx": 0.155, "rz": 0.102, "white_frac": 0.48, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.45, -0.02), "rx": 0.085, "rz": 0.056, "white_frac": 0.45, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.51, 0.02), "rx": 0.025, "rz": 0.018, "white_frac": 0.35, "white_dir": (0.0, 0.0, -1.0)},
    ]
    ac.add_elliptic_loft(bm, abd_sections, segments=12, smooth=True, top_color=COL_GREEN, bottom_color=COL_BELLY)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """逆三角形の大きな頭＋大きな丸い目＋短い触角 2 本＋額の赤いはちまきの輪。"""
    bm = ac.new_bmesh()
    # 逆三角形気味の丸い頭（上広・あご細め）
    sections = [
        {"pos": (0.0, -0.02, 0.02), "rx": 0.105, "rz": 0.092},
        {"pos": (0.0, -0.02, 0.10), "rx": 0.205, "rz": 0.165},
        {"pos": (0.0, -0.01, 0.21), "rx": 0.265, "rz": 0.205},
        {"pos": (0.0, 0.00, 0.31), "rx": 0.245, "rz": 0.195},
        {"pos": (0.0, 0.00, 0.38), "rx": 0.155, "rz": 0.135},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_GREEN)

    # とても大きな丸い目（左右）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(26), 3, "Z") @ Matrix.Rotation(sx * math.radians(-10), 3, "Y")
        ac.add_ellipsoid(bm, (sx * 0.145, -0.155, 0.205), (0.102, 0.062, 0.108), u_seg=12, v_seg=8, color=COL_EYE_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.138, -0.198, 0.200), (0.068, 0.036, 0.074), u_seg=10, v_seg=6, color=COL_EYE_IRIS, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.135, -0.218, 0.198), (0.044, 0.024, 0.048), u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=rot_e)
        # 大きな白ハイライト 2 点
        ac.add_ellipsoid(bm, (sx * 0.118, -0.232, 0.228), (0.022, 0.014, 0.024), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.155, -0.228, 0.175), (0.011, 0.010, 0.011), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)

    # にっこり口＋小さな牙/あご飾り
    ac.add_curved_tube(
        bm,
        [(-0.068, -0.155, 0.088), (-0.030, -0.168, 0.068), (0.0, -0.172, 0.082), (0.030, -0.168, 0.068), (0.068, -0.155, 0.088)],
        [0.008, 0.008, 0.008, 0.008, 0.008], segments=5, color=COL_DARK, smooth=True,
    )

    # 額に巻いた赤いはちまきの輪（頭ぐるり 1 周）
    band_pts = []
    segs_b = 16
    for k in range(segs_b + 1):
        th = 2.0 * math.pi * k / segs_b
        bx = math.cos(th) * 0.258
        by = math.sin(th) * 0.205
        bz = 0.305 - math.sin(th) * 0.032  # 後ろ側を少し低く結ぶ
        band_pts.append((bx, by, bz))
    ac.add_curved_tube(bm, band_pts, [(0.026, 0.036)] * len(band_pts), segments=6, color=COL_RED, smooth=True, cap_start=False, cap_end=False)

    # 短い触角 2 本
    for sx in (-1.0, 1.0):
        pts = [
            (sx * 0.068, -0.02, 0.38),
            (sx * 0.105, -0.04, 0.47),
            (sx * 0.172, -0.07, 0.54),
        ]
        ac.add_curved_tube(bm, pts, [0.018, 0.015, 0.013], segments=6, color=COL_GREEN, smooth=True)

    return ac.finalize_bmesh(bm)


def build_tuft_ribbon_mesh():
    """赤いはちまきの結び目＋後ろへなびく 2 本の帯（head の子、原点は結び目）。"""
    bm = ac.new_bmesh()
    # 結び目本体
    ac.add_ellipsoid(bm, (0.0, 0.015, 0.0), (0.046, 0.036, 0.042), u_seg=8, v_seg=6, color=COL_RED_DARK, smooth=True)
    # 後ろ左右へたなびく帯 2 本（厚み付きで後ろ・横からしっかり見える）
    r1_pts = [(0.02, 0.02, 0.01), (0.09, 0.09, 0.03), (0.16, 0.17, 0.01), (0.21, 0.23, 0.03)]
    ac.add_curved_tube(bm, r1_pts, [(0.020, 0.032), (0.024, 0.042), (0.022, 0.048), (0.010, 0.024)], segments=6, color=COL_RED, smooth=True)
    r2_pts = [(-0.02, 0.02, -0.01), (-0.09, 0.09, -0.06), (-0.15, 0.16, -0.12), (-0.18, 0.21, -0.16)]
    ac.add_curved_tube(bm, r2_pts, [(0.020, 0.030), (0.022, 0.040), (0.020, 0.044), (0.010, 0.022)], segments=6, color=COL_RED, smooth=True)
    return ac.finalize_bmesh(bm)


def build_scythe_arm_mesh(side_sign):
    """かま前足（肩の付け根が原点。構えるように持ち上げたカマキリのかま）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 上腕（肩から外前へ）
    pts_u = [(0.0, 0.0, 0.0), (s * 0.095, -0.045, -0.055), (s * 0.165, -0.085, 0.015)]
    ac.add_curved_tube(bm, pts_u, [0.036, 0.032, 0.034], segments=7, color=COL_GREEN, smooth=True)
    # 前腕（上へ持ち上げて構える厚めのかま部）
    pts_f = [(s * 0.165, -0.085, 0.015), (s * 0.215, -0.125, 0.125), (s * 0.255, -0.145, 0.165)]
    ac.add_curved_tube(bm, pts_f, [(0.030, 0.044), (0.034, 0.052), (0.026, 0.038)], segments=7, color=COL_GREEN, smooth=True)
    # 先端の濃い緑のかま刃（前下へ鋭くカーブ、厚みあり）
    pts_b = [(s * 0.255, -0.145, 0.165), (s * 0.305, -0.165, 0.075), (s * 0.315, -0.172, -0.045)]
    ac.add_curved_tube(bm, pts_b, [(0.022, 0.036), (0.018, 0.032), (0.008, 0.012)], segments=6, color=COL_GREEN_DARK, smooth=True)
    # かま内側のギザギザとげ 3 個
    for k, frac in enumerate((0.25, 0.55, 0.80)):
        bx = s * (0.18 + 0.06 * frac)
        by = -0.10 - 0.03 * frac
        bz = 0.03 + 0.11 * frac
        ac.add_cone_cyl(bm, (bx, by, bz), (bx + s * 0.035, by - 0.015, bz - 0.025), 0.015, 0.002, segments=4, color=COL_GREEN_DARK, smooth=False)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """後ろ足（折れないようにやや太め、しっかり接地）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.02),
        (s * 0.085, -0.045, -0.11),
        (s * 0.065, -0.015, -0.26),
        (s * 0.075, -0.035, -0.34),
    ]
    rads = [0.052, 0.044, 0.036, 0.038]
    ac.add_curved_tube(bm, pts, rads, segments=8, color=COL_GREEN, smooth=True)
    # 丸く安定した足先
    ac.add_ellipsoid(bm, (s * 0.082, -0.072, -0.345), (0.044, 0.062, 0.028), u_seg=8, v_seg=6, color=COL_GREEN_DARK, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.365:
            v.co.z = -0.365
    return ac.finalize_bmesh(bm)


def build_kamakko():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "tuft": build_tuft_ribbon_mesh(),
        "arm_L": build_scythe_arm_mesh(+1),
        "arm_R": build_scythe_arm_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.45)),
        "head": Vector((0.0, -0.02, 0.68)),
        "tuft": Vector((0.0, 0.19, 0.96)),
        "arm_L": Vector((0.115, -0.04, 0.56)),
        "arm_R": Vector((-0.115, -0.04, 0.56)),
        "leg_L": Vector((0.095, -0.01, 0.365)),
        "leg_R": Vector((-0.095, -0.01, 0.365)),
    }
    parents = {"tuft": "head"}
    sockets_world = {
        "mouth": (0.0, -0.22, 0.76),
        "overhead": (0.0, 0.0, 1.32),
        "hit_center": (0.0, 0.0, 0.52),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, parents, sockets_world,
        mat_name="kamakko_mat",
        out_glb=OUT_GLB,
        target_height=1.250,
        hover_m=0.0,
        recenter_xy="bbox",
    )


if __name__ == "__main__":
    build_kamakko()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "kamakko")
