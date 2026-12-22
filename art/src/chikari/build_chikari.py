"""
チカリ（chikari）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/chikari/build_chikari.py
  blender --background --python art/src/chikari/build_chikari.py -- --compare

仕様:
  - 発注書: art/jobs/mon_chikari.yaml
  - 出力先: public/models/monster/chikari.glb
  - サイズクラス: S（上限 3,000 tris）、高さ: 0.450m、浮遊高さ hover_m: 0.350m（原点地面）
  - 部位: body, head, wing_L, wing_R, tail_01
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "chikari.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "chikari", "chikari_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "chikari", "chikari_compare.png")

COL_BLACK = "#3a3b3f"
COL_RED = "#b13f4b"
COL_WING = "#d8f2ee"
COL_WING_BASE = "#b4dad4"
COL_GLOW_IN = "#e9fb90"
COL_GLOW_OUT = "#bbea8c"
COL_DARK = "#241926"
COL_EYE_IRIS = "#6e2c52"
COL_CHEEK = "#f295a2"
COL_WHITE = "#ffffff"


def build_body_mesh():
    """小さな丸い黒い胴＋首元の赤い襟＋黄緑の帯＋体にそえた小さな手足。"""
    bm = ac.new_bmesh()
    # 黒い丸い胴体（下帯を黄緑に塗り分け）
    sections = [
        {"pos": (0.0, 0.0, -0.075), "rx": 0.078, "rz": 0.072, "color": COL_GLOW_IN},
        {"pos": (0.0, 0.0, -0.042), "rx": 0.095, "rz": 0.088, "color": COL_GLOW_IN},
        {"pos": (0.0, 0.0, -0.015), "rx": 0.098, "rz": 0.090, "color": COL_BLACK},
        {"pos": (0.0, 0.0, 0.045), "rx": 0.090, "rz": 0.084, "color": COL_BLACK},
        {"pos": (0.0, 0.0, 0.082), "rx": 0.076, "rz": 0.072, "color": COL_RED},
    ]
    ac.add_elliptic_loft(bm, sections, segments=12, smooth=True, top_color=COL_BLACK)

    # 首元の赤い襟飾り（前が少し V 字に垂れる可愛いマフラー風）
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.082), (0.095, 0.090, 0.032), u_seg=12, v_seg=6, color=COL_RED, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.068, 0.056), (0.058, 0.034, 0.038), u_seg=8, v_seg=5, color=COL_RED, smooth=True)

    # 体にそえた小さな黒い手足
    for sx in (-1.0, 1.0):
        # 小さな手（お腹の前にちょこんと添える）
        ac.add_curved_tube(
            bm,
            [(sx * 0.078, -0.02, 0.038), (sx * 0.068, -0.075, 0.006), (sx * 0.042, -0.085, -0.012)],
            [0.018, 0.016, 0.014], segments=6, color=COL_BLACK, smooth=True,
        )
        # 小さな足（下へちょこんと垂らす）
        ac.add_curved_tube(
            bm,
            [(sx * 0.048, -0.02, -0.065), (sx * 0.052, -0.035, -0.112), (sx * 0.048, -0.042, -0.135)],
            [0.022, 0.019, 0.016], segments=6, color=COL_BLACK, smooth=True,
        )

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """丸い黒い頭＋額の赤い仮面模様＆後頭部の赤丸＋大きなきらきら目＋短い触角 2 本。"""
    bm = ac.new_bmesh()
    R = 0.142
    # 黒い丸頭
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.118), (R, R * 0.96, R * 0.94), u_seg=14, v_seg=10, color=COL_BLACK, smooth=True)

    # 額〜目のまわりの赤い模様（正面）
    ac.add_ellipsoid(bm, (0.0, -0.042, 0.132), (R * 0.96, R * 0.72, R * 0.62), u_seg=12, v_seg=7, color=COL_RED, smooth=True)
    # 頭頂の黒いおでこ部分で赤模様の上をくり抜くように丸く被せる
    ac.add_ellipsoid(bm, (0.0, -0.028, 0.210), (R * 0.72, R * 0.62, R * 0.42), u_seg=10, v_seg=6, color=COL_BLACK, smooth=True)
    # 鼻〜口元の黒いほお下（赤マスクの下から黒い顔が出る）
    ac.add_ellipsoid(bm, (0.0, -0.068, 0.072), (R * 0.74, R * 0.68, R * 0.44), u_seg=10, v_seg=6, color=COL_BLACK, smooth=True)
    # 後頭部上の赤い丸模様（後ろ・斜め後ろの上から目立つチャームポイント）
    ac.add_ellipsoid(bm, (0.0, 0.056, 0.194), (0.076, 0.074, 0.058), u_seg=10, v_seg=6, color=COL_RED, smooth=True)

    # きらきら大きな目（左右）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(22), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.058, -0.125, 0.118), (0.036, 0.018, 0.042), u_seg=10, v_seg=6, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.058, -0.134, 0.106), (0.022, 0.012, 0.020), u_seg=8, v_seg=5, color=COL_EYE_IRIS, smooth=True, rot_mat=rot_e)
        # 大きな白ハイライト＋小さな下のハイライト
        ac.add_ellipsoid(bm, (sx * 0.048, -0.140, 0.132), (0.012, 0.008, 0.014), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.066, -0.139, 0.104), (0.006, 0.006, 0.006), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        # 桃色のほお
        ac.add_ellipsoid(bm, (sx * 0.088, -0.116, 0.084), (0.022, 0.010, 0.014), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True, rot_mat=rot_e)

    # 小さなにっこり口
    ac.add_curved_tube(
        bm,
        [(-0.024, -0.138, 0.082), (0.0, -0.142, 0.072), (0.024, -0.138, 0.082)],
        [0.0045, 0.0045, 0.0045], segments=5, color=COL_DARK, smooth=True,
    )

    # 短い触角 2 本
    for sx in (-1.0, 1.0):
        pts = [
            (sx * 0.042, -0.010, 0.242),
            (sx * 0.056, -0.025, 0.285),
            (sx * 0.088, -0.052, 0.318),
        ]
        ac.add_curved_tube(bm, pts, [0.010, 0.009, 0.011], segments=6, color=COL_BLACK, smooth=True)

    return ac.finalize_bmesh(bm)


def build_wing_mesh(side_sign):
    """うすい水色白の羽（背中の付け根が原点。上羽＋小さな下羽を 1 メッシュで立体造形）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 上羽（大きめの楕円板、厚み付きで裏表しっかり）
    rot_u = Matrix.Rotation(s * math.radians(24), 3, "Y") @ Matrix.Rotation(s * math.radians(-22), 3, "Z")
    ac.add_ellipsoid(bm, (s * 0.115, 0.055, 0.052), (0.125, 0.016, 0.044), u_seg=10, v_seg=6, color=COL_WING, smooth=True, rot_mat=rot_u)
    ac.add_ellipsoid(bm, (s * 0.050, 0.024, 0.024), (0.055, 0.018, 0.024), u_seg=8, v_seg=5, color=COL_WING_BASE, smooth=True, rot_mat=rot_u)
    # 下羽（小さめ楕円板）
    rot_l = Matrix.Rotation(s * math.radians(-16), 3, "Y") @ Matrix.Rotation(s * math.radians(-18), 3, "Z")
    ac.add_ellipsoid(bm, (s * 0.090, 0.048, -0.028), (0.092, 0.014, 0.032), u_seg=10, v_seg=6, color=COL_WING, smooth=True, rot_mat=rot_l)
    return ac.finalize_bmesh(bm)


def build_tail_lantern_mesh():
    """おしりの黄緑に光る丸い明かり（tail_01、付け根が原点）。"""
    bm = ac.new_bmesh()
    # 外輪（やや濃い黄緑）＋中央（明るいレモン黄緑）の 2 層丸明かり
    ac.add_ellipsoid(bm, (0.0, 0.065, -0.055), (0.088, 0.098, 0.088), u_seg=12, v_seg=8, color=COL_GLOW_OUT, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.085, -0.062), (0.068, 0.084, 0.068), u_seg=10, v_seg=6, color=COL_GLOW_IN, smooth=True)
    return ac.finalize_bmesh(bm)


def build_chikari():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "wing_L": build_wing_mesh(+1),
        "wing_R": build_wing_mesh(-1),
        "tail_01": build_tail_lantern_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.16)),
        "head": Vector((0.0, -0.01, 0.24)),
        "wing_L": Vector((0.055, 0.068, 0.20)),
        "wing_R": Vector((-0.055, 0.068, 0.20)),
        "tail_01": Vector((0.0, 0.045, 0.11)),
    }
    sockets_world = {
        "mouth": (0.0, -0.17, 0.31),
        "overhead": (0.0, 0.0, 0.62),
        "hit_center": (0.0, 0.0, 0.22),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="chikari_mat",
        out_glb=OUT_GLB,
        target_height=0.450,
        hover_m=0.350,
        recenter_xy="bbox",
    )


if __name__ == "__main__":
    build_chikari()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "chikari")
