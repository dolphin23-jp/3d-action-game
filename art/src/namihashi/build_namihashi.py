"""
ナミハシ（namihashi）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/namihashi/build_namihashi.py
  blender --background --python art/src/namihashi/build_namihashi.py -- --compare

仕様:
  - 発注書: art/jobs/mon_namihashi.yaml（最初の 3 匹系統・ていねいに）
  - 出力先: public/models/monster/namihashi.glb
  - サイズクラス: M（上限 5,000 tris）、高さ: 1.250m
  - 部位: body, head, arm_L, arm_R, leg_L, leg_R, tail_01
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "namihashi.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "namihashi", "namihashi_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "namihashi", "namihashi_compare.png")

COL_BLUE = "#0f6cb5"
COL_NAVY = "#074191"
COL_BELLY = "#5da8de"
COL_YELLOW = "#f5c23b"
COL_YELLOW_DARK = "#d69b22"
COL_DARK = "#1a2038"
COL_WHITE = "#ffffff"


def build_body_mesh():
    """深い青のすらりとした胴＋明るい水色の胸・腹＋背中の濃い青の波模様 3 本。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, 0.03, -0.26), "rx": 0.165, "rz": 0.160, "white_frac": 0.36, "white_dir": (0.0, -1.0, -0.2)},
        {"pos": (0.0, 0.01, -0.12), "rx": 0.235, "rz": 0.215, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.01, 0.04), "rx": 0.218, "rz": 0.195, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.02, 0.18), "rx": 0.185, "rz": 0.172, "white_frac": 0.42, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.02, 0.29), "rx": 0.148, "rz": 0.142, "white_frac": 0.36, "white_dir": (0.0, -1.0, 0.0)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_BLUE, bottom_color=COL_BELLY)

    # 背中の濃い青の波模様 3 本（背中にピタッと沿わせ、横から見ても滑らか＆後ろから鮮やか）
    for z_base, rad_x, y_back in [(0.15, 0.162, 0.154), (0.02, 0.192, 0.178), (-0.11, 0.200, 0.192)]:
        wave_pts = []
        for k in range(9):
            t = (k / 8.0) * 2.0 - 1.0  # -1 .. +1
            wx = t * rad_x
            wy = y_back * math.sqrt(max(0.15, 1.0 - (t * 0.85) ** 2))
            wz = z_base + math.sin(t * math.pi * 2.0) * 0.022
            wave_pts.append((wx, wy, wz))
        ac.add_curved_tube(bm, wave_pts, [(0.014, 0.011)] * len(wave_pts), segments=6, color=COL_NAVY, smooth=True)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """深い青の丸頭＋広くて平たい黄色のくちばし＋きりっといたずらっぽい目。"""
    bm = ac.new_bmesh()
    # 頭本体
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.175), (0.192, 0.202, 0.188), u_seg=14, v_seg=10, color=COL_BLUE, smooth=True)
    # ほお〜後頭部への丸み
    ac.add_ellipsoid(bm, (0.0, 0.01, 0.105), (0.202, 0.192, 0.125), u_seg=12, v_seg=8, color=COL_BLUE, smooth=True)

    # 広くて平たい黄色のくちばし（上くちばし＋下あご＋鼻穴＋ニヤリ口線）
    bill_sections = [
        {"pos": (0.0, -0.155, 0.120), "rx": 0.125, "rz": 0.056},
        {"pos": (0.0, -0.245, 0.112), "rx": 0.145, "rz": 0.044},
        {"pos": (0.0, -0.345, 0.104), "rx": 0.132, "rz": 0.032},
        {"pos": (0.0, -0.405, 0.106), "rx": 0.088, "rz": 0.022},
    ]
    ac.add_elliptic_loft(bm, bill_sections, segments=12, smooth=True, top_color=COL_YELLOW)
    # 下くちばしの濃い黄色エッジ
    ac.add_ellipsoid(bm, (0.0, -0.255, 0.082), (0.115, 0.118, 0.026), u_seg=10, v_seg=6, color=COL_YELLOW_DARK, smooth=True)
    # 鼻の穴 2 つ
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.042, -0.335, 0.134), (0.012, 0.014, 0.008), u_seg=6, v_seg=4, color=COL_DARK, smooth=True)
    # いたずらっぽいニヤリ口角ライン
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(0.0, -0.388, 0.084), (sx * 0.072, -0.352, 0.082), (sx * 0.132, -0.260, 0.095), (sx * 0.138, -0.200, 0.112)],
            [0.006, 0.006, 0.006, 0.005], segments=5, color=COL_DARK, smooth=True,
        )

    # きりっとしていたずらっぽい目（左右）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(24), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.098, -0.155, 0.210), (0.052, 0.026, 0.046), u_seg=10, v_seg=6, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.092, -0.172, 0.208), (0.032, 0.018, 0.036), u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.082, -0.184, 0.222), (0.011, 0.008, 0.012), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        # 鋭い青い眉まぶた
        rot_b = Matrix.Rotation(sx * math.radians(-22), 3, "Y") @ rot_e
        ac.add_box(bm, (sx * 0.098, -0.165, 0.246), (0.112, 0.044, 0.026), color=COL_NAVY, smooth=False, rot_mat=rot_b)

    return ac.finalize_bmesh(bm)


def build_arm_mesh(side_sign):
    """水かきのある黄色い前足（肩の付け根が原点）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [(0.0, 0.0, 0.02), (s * 0.085, -0.035, -0.095), (s * 0.135, -0.065, -0.215)]
    ac.add_curved_tube(bm, pts, [0.058, 0.050, 0.044], segments=8, color=COL_BLUE, smooth=True)
    # 黄色い水かき手（手のひら＋3 本の指と水かき）
    hand_c = Vector((s * 0.145, -0.072, -0.248))
    rot_h = Matrix.Rotation(s * math.radians(20), 3, "Y")
    ac.add_ellipsoid(bm, hand_c, (0.042, 0.058, 0.062), u_seg=8, v_seg=6, color=COL_YELLOW, smooth=True, rot_mat=rot_h)
    for dy, dz in [(-0.045, -0.052), (0.0, -0.068), (0.042, -0.048)]:
        ac.add_cone_cyl(bm, hand_c, hand_c + Vector((s * 0.022, dy, dz)), 0.022, 0.006, segments=5, color=COL_YELLOW, smooth=True)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """後ろ足＋水かきのある大きな黄色い足。"""
    bm = ac.new_bmesh()
    s = side_sign
    ac.add_ellipsoid(bm, (s * 0.015, 0.00, -0.055), (0.092, 0.096, 0.108), u_seg=10, v_seg=7, color=COL_BLUE, smooth=True)
    ac.add_cone_cyl(bm, (s * 0.015, 0.00, -0.115), (s * 0.022, -0.012, -0.235), 0.056, 0.044, segments=8, color=COL_BLUE, smooth=True)
    # 広い水かき足（3 本指＋水かき面）
    foot_c = Vector((s * 0.030, -0.068, -0.244))
    ac.add_ellipsoid(bm, foot_c, (0.088, 0.098, 0.026), u_seg=10, v_seg=6, color=COL_YELLOW, smooth=True)
    for dx in (-0.058, 0.0, 0.058):
        ac.add_cone_cyl(bm, foot_c + Vector((0, 0.02, 0)), foot_c + Vector((dx, -0.115, -0.005)), 0.024, 0.008, segments=5, color=COL_YELLOW, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.268:
            v.co.z = -0.268
    return ac.finalize_bmesh(bm)


def build_tail_mesh():
    """幅の広い平たいカモノハシのしっぽ（tail_01、濃い青の波模様 3 本付き）。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, -0.02, 0.00), "rx": 0.095, "rz": 0.060},
        {"pos": (0.0, 0.12, -0.045), "rx": 0.135, "rz": 0.052},
        {"pos": (0.0, 0.28, -0.080), "rx": 0.158, "rz": 0.044},
        {"pos": (0.0, 0.44, -0.092), "rx": 0.148, "rz": 0.036},
        {"pos": (0.0, 0.54, -0.095), "rx": 0.088, "rz": 0.024},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_BLUE)

    # しっぽ上面の濃い青の波模様 3 本
    for y_pos, z_top, rx_w in [(0.14, -0.002, 0.125), (0.28, -0.040, 0.148), (0.41, -0.058, 0.135)]:
        pts = []
        for k in range(9):
            t = (k / 8.0) * 2.0 - 1.0
            px = t * rx_w
            py = y_pos + math.sin(t * math.pi * 2.0) * 0.024
            pz = z_top - (t * t) * 0.012
            pts.append((px, py, pz))
        ac.add_curved_tube(bm, pts, [(0.014, 0.014)] * len(pts), segments=6, color=COL_NAVY, smooth=True)

    return ac.finalize_bmesh(bm)


def build_namihashi():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "arm_L": build_arm_mesh(+1),
        "arm_R": build_arm_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
        "tail_01": build_tail_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.48)),
        "head": Vector((0.0, -0.02, 0.74)),
        "arm_L": Vector((0.185, -0.02, 0.62)),
        "arm_R": Vector((-0.185, -0.02, 0.62)),
        "leg_L": Vector((0.135, 0.00, 0.268)),
        "leg_R": Vector((-0.135, 0.00, 0.268)),
        "tail_01": Vector((0.0, 0.18, 0.30)),
    }
    sockets_world = {
        "mouth": (0.0, -0.44, 0.84),
        "overhead": (0.0, 0.0, 1.32),
        "hit_center": (0.0, 0.0, 0.54),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="namihashi_mat",
        out_glb=OUT_GLB,
        target_height=1.250,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_namihashi()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "namihashi")
