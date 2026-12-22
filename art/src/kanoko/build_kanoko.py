"""
カノコ（kanoko）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/kanoko/build_kanoko.py
  blender --background --python art/src/kanoko/build_kanoko.py -- --compare

仕様:
  - 発注書: art/jobs/mon_kanoko.yaml
  - 出力先: public/models/monster/kanoko.glb
  - サイズクラス: M（上限 5,000 tris）、高さ: 1.250m
  - 部位: body（首もふくむ）, head（耳と角もふくむ・首の先が原点）, leg_FL, leg_FR, leg_BL, leg_BR, tail_01
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "kanoko.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "kanoko", "kanoko_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "kanoko", "kanoko_compare.png")

COL_FUR = "#b46a3c"
COL_CREAM = "#edc391"
COL_SPOT = "#f6e0b8"
COL_ANTLER = "#6e3b2c"
COL_HOOF = "#522922"
COL_DARK = "#361822"
COL_EYE_IRIS = "#6e3328"
COL_CHEEK = "#e89f8a"
COL_WHITE = "#ffffff"


def build_body_mesh():
    """子ジカの胴＋すらりと伸びる首＋クリームの胸・腹・尻＋背中の葉形クリーム斑点。"""
    bm = ac.new_bmesh()
    # 胴体（体長約 0.68m に対し幅約 0.32m＝体長の 47% で後ろ姿も安心のボリューム）
    body_sections = [
        {"pos": (0.0, 0.34, 0.02), "rx": 0.118, "rz": 0.125, "white_frac": 0.42, "white_dir": (0.0, 0.55, -0.82)},
        {"pos": (0.0, 0.24, 0.03), "rx": 0.162, "rz": 0.158, "white_frac": 0.30, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.06, 0.01), "rx": 0.155, "rz": 0.145, "white_frac": 0.30, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.12, 0.02), "rx": 0.160, "rz": 0.155, "white_frac": 0.42, "white_dir": (0.0, -0.45, -0.88)},
        {"pos": (0.0, -0.24, 0.06), "rx": 0.142, "rz": 0.148, "white_frac": 0.48, "white_dir": (0.0, -0.85, -0.50)},
    ]
    ac.add_elliptic_loft(bm, body_sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # すらりと立つ首（body に含む。前側 -Y がクリーム。頭との境目を滑らかに接続）
    neck_sections = [
        {"pos": (0.0, -0.23, 0.09), "rx": 0.118, "rz": 0.118, "white_frac": 0.48, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.26, 0.22), "rx": 0.098, "rz": 0.098, "white_frac": 0.48, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.28, 0.37), "rx": 0.092, "rz": 0.092, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
    ]
    ac.add_elliptic_loft(bm, neck_sections, segments=12, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # 背中の葉形クリーム斑点（左右対称に配置。後ろ・斜め後ろの上カメラから最高にかわいい！）
    spots = [
        (0.082, 0.02, 0.132, 0.032, 0.044),
        (0.098, 0.13, 0.145, 0.036, 0.048),
        (0.088, 0.24, 0.142, 0.030, 0.042),
        (0.142, 0.07, 0.092, 0.024, 0.034),
        (0.148, 0.19, 0.098, 0.026, 0.036),
    ]
    for sx in (-1.0, 1.0):
        for x, y, z, rw, rl in spots:
            rot_s = Matrix.Rotation(sx * math.radians(28), 3, "Y")
            ac.add_ellipsoid(bm, (sx * x, y, z), (rw, rl, 0.012), u_seg=7, v_seg=4, color=COL_SPOT, smooth=True, rot_mat=rot_s)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """子ジカの大きなやさしい頭＋大きな耳＋芽ぶいた小さな分岐角（原点は首の先）。"""
    bm = ac.new_bmesh()
    # 丸みのある大きな子ジカ頭＋短いクリームマズル
    head_sections = [
        {"pos": (0.0, 0.105, 0.125), "rx": 0.132, "rz": 0.130, "white_frac": 0.0},
        {"pos": (0.0, 0.000, 0.145), "rx": 0.175, "rz": 0.165, "white_frac": 0.36, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.105, 0.118), "rx": 0.155, "rz": 0.138, "white_frac": 0.44, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.195, 0.088), "rx": 0.092, "rz": 0.082, "white_frac": 0.54, "white_dir": (0.0, -0.3, -0.95)},
        {"pos": (0.0, -0.245, 0.078), "rx": 0.048, "rz": 0.044, "white_frac": 0.60, "white_dir": (0.0, -0.3, -0.95)},
    ]
    ac.add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # 大きなやさしい目（左右・表面にしっかり浮かせて正面・ななめから愛らしく見える）＋桃色ほお
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(32), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.108, -0.140, 0.142), (0.056, 0.030, 0.064), u_seg=10, v_seg=6, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.112, -0.156, 0.132), (0.038, 0.020, 0.042), u_seg=8, v_seg=5, color=COL_EYE_IRIS, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.098, -0.166, 0.160), (0.017, 0.012, 0.020), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.136, -0.118, 0.084), (0.032, 0.016, 0.022), u_seg=6, v_seg=4, color=COL_CHEEK, smooth=True, rot_mat=rot_e)

    # 小さな濃い鼻＋やさしい笑顔
    ac.add_ellipsoid(bm, (0.0, -0.262, 0.092), (0.028, 0.018, 0.018), u_seg=8, v_seg=5, color=COL_DARK, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(0.0, -0.256, 0.062), (sx * 0.032, -0.242, 0.052), (sx * 0.065, -0.212, 0.064)],
            [0.005, 0.005, 0.0045], segments=5, color=COL_DARK, smooth=True,
        )

    # 大きなとがり耳（外側茶・内側クリーム）
    for sx in (-1.0, 1.0):
        pts_e = [(sx * 0.115, 0.025, 0.215), (sx * 0.225, 0.035, 0.275), (sx * 0.305, 0.045, 0.325)]
        ac.add_curved_tube(bm, pts_e, [(0.046, 0.024), (0.068, 0.026), (0.014, 0.010)], segments=7, color=COL_FUR, smooth=True)
        pts_in = [(sx * 0.130, 0.005, 0.215), (sx * 0.225, 0.012, 0.272), (sx * 0.282, 0.022, 0.312)]
        ac.add_curved_tube(bm, pts_in, [(0.028, 0.014), (0.042, 0.014), (0.008, 0.006)], segments=6, color=COL_CREAM, smooth=True)

    # 芽ぶいたばかりの小さな分岐角 2 本
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(sx * 0.058, 0.005, 0.265), (sx * 0.088, 0.015, 0.355), (sx * 0.112, 0.025, 0.425)],
            [0.020, 0.017, 0.012], segments=6, color=COL_ANTLER, smooth=True,
        )
        # 小枝 1 本
        ac.add_curved_tube(
            bm,
            [(sx * 0.078, 0.010, 0.325), (sx * 0.042, -0.020, 0.382)],
            [0.014, 0.010], segments=5, color=COL_ANTLER, smooth=True,
        )

    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign, is_front=True):
    """細長い 4 本のシカの脚（折れないよう適度な太さ＋濃い茶のひづめ）。"""
    bm = ac.new_bmesh()
    s = side_sign
    if is_front:
        pts = [(0.0, 0.0, 0.03), (s * 0.005, 0.005, -0.14), (s * 0.005, -0.005, -0.32), (s * 0.005, -0.012, -0.44)]
        rads = [0.056, 0.044, 0.034, 0.032]
    else:
        pts = [(0.0, 0.0, 0.03), (s * 0.008, 0.038, -0.15), (s * 0.008, 0.072, -0.30), (s * 0.008, 0.042, -0.45)]
        rads = [0.068, 0.050, 0.036, 0.032]
    ac.add_curved_tube(bm, pts, rads, segments=8, color=COL_FUR, smooth=True)
    # 濃い茶の丸みあるひづめ
    end_p = Vector(pts[-1])
    ac.add_cone_cyl(bm, end_p + Vector((0, 0, 0.02)), end_p + Vector((0, -0.012, -0.058)), 0.033, 0.036, segments=8, color=COL_HOOF, smooth=True)
    for v in bm.verts:
        if v.co.z < end_p.z - 0.058:
            v.co.z = end_p.z - 0.058
    return ac.finalize_bmesh(bm)


def build_tail_mesh():
    """短いしっぽ（表茶・裏白クリーム）。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, 0.00, 0.00), "rx": 0.044, "rz": 0.040, "white_frac": 0.48, "white_dir": (0.0, 0.3, -0.95)},
        {"pos": (0.0, 0.065, 0.055), "rx": 0.058, "rz": 0.052, "white_frac": 0.50, "white_dir": (0.0, 0.4, -0.92)},
        {"pos": (0.0, 0.115, 0.135), "rx": 0.038, "rz": 0.034, "white_frac": 0.50, "white_dir": (0.0, 0.5, -0.86)},
        {"pos": (0.0, 0.125, 0.195), "rx": 0.012, "rz": 0.012, "white_frac": 0.45, "white_dir": (0.0, 0.5, -0.86)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=10, smooth=True, top_color=COL_FUR, bottom_color=COL_SPOT)
    return ac.finalize_bmesh(bm)


def build_kanoko():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "leg_FL": build_leg_mesh(+1, True),
        "leg_FR": build_leg_mesh(-1, True),
        "leg_BL": build_leg_mesh(+1, False),
        "leg_BR": build_leg_mesh(-1, False),
        "tail_01": build_tail_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.53)),
        "head": Vector((0.0, -0.28, 0.84)),
        "leg_FL": Vector((0.105, -0.18, 0.498)),
        "leg_FR": Vector((-0.105, -0.18, 0.498)),
        "leg_BL": Vector((0.110, 0.22, 0.508)),
        "leg_BR": Vector((-0.110, 0.22, 0.508)),
        "tail_01": Vector((0.0, 0.34, 0.58)),
    }
    sockets_world = {
        "mouth": (0.0, -0.54, 0.91),
        "overhead": (0.0, 0.0, 1.35),
        "hit_center": (0.0, 0.0, 0.55),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="kanoko_mat",
        out_glb=OUT_GLB,
        target_height=1.250,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_kanoko()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "kanoko")
