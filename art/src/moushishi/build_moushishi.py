"""
モウシシ（moushishi）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/moushishi/build_moushishi.py
  blender --background --python art/src/moushishi/build_moushishi.py -- --compare

仕様:
  - 発注書: art/jobs/mon_moushishi.yaml（ヌシ・XL）
  - 出力先: public/models/monster/moushishi.glb
  - サイズクラス: XL（ヌシ・目標 ~4,500〜5,500 tris）、高さ: 2.600m
  - 部位: body（たてがみ含む）, head（牙・鼻・耳含む）, jaw（head の子）, leg_FL, leg_FR, leg_BL, leg_BR, tail_01
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "moushishi.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "moushishi", "moushishi_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "moushishi", "moushishi_compare.png")

COL_FUR = "#6a4a3a"
COL_FUR_LIGHT = "#7f5947"
COL_MANE = "#472c29"
COL_STRIPE = "#d4bf9a"
COL_TUSK = "#efe4c6"
COL_SNOUT = "#d68b7e"
COL_SCAR = "#a83232"
COL_EYE_OUT = "#ff7b1c"
COL_EYE_IN = "#ffe85c"
COL_HOOF = "#c8b896"
COL_DARK = "#2c181a"
COL_MOUTH = "#521e26"


def build_body_mesh():
    """山のように巨大なイノシシの胴＋逆立つ厚いたてがみ＋わき腹のクリーム色しま模様。"""
    bm = ac.new_bmesh()
    # がっしり盛り上がった肩と大きな胴体
    sections = [
        {"pos": (0.0, 1.18, -0.08), "rx": 0.42, "rz": 0.42},
        {"pos": (0.0, 0.92, 0.08), "rx": 0.72, "rz": 0.68},
        {"pos": (0.0, 0.45, 0.22), "rx": 0.82, "rz": 0.78},
        {"pos": (0.0, -0.10, 0.34), "rx": 0.90, "rz": 0.88},
        {"pos": (0.0, -0.62, 0.36), "rx": 0.94, "rz": 0.92},
        {"pos": (0.0, -1.02, 0.24), "rx": 0.76, "rz": 0.76},
    ]
    ac.add_elliptic_loft(bm, sections, segments=16, smooth=True, top_color=COL_FUR)

    # 逆立つ厚く連続したたてがみ（太い尾根ロフト＋後ろへ流れる大きな毛房とげ）
    mane_ridge = [
        {"pos": (0.0, -0.94, 1.05), "rx": 0.24, "rz": 0.20},
        {"pos": (0.0, -0.52, 1.32), "rx": 0.34, "rz": 0.28},
        {"pos": (0.0, 0.02, 1.24), "rx": 0.32, "rz": 0.26},
        {"pos": (0.0, 0.54, 1.06), "rx": 0.24, "rz": 0.20},
        {"pos": (0.0, 0.92, 0.78), "rx": 0.14, "rz": 0.12},
    ]
    ac.add_elliptic_loft(bm, mane_ridge, segments=10, smooth=True, top_color=COL_MANE)

    mane_spikes = []
    for i in range(7):
        t = i / 6.0
        my = -0.82 + t * 1.56
        mz = 1.34 - (t - 0.25) ** 2 * 0.98
        h_scale = 1.05 - 0.32 * abs(t - 0.32)
        mane_spikes.append(((0.0, my, mz), (0.0, 0.68, 0.73), 0.32 * h_scale, 0.68 * h_scale))
        for sx in (-1.0, 1.0):
            mane_spikes.append(((sx * 0.24, my + 0.06, mz - 0.10), (sx * 0.42, 0.60, 0.68), 0.25 * h_scale, 0.50 * h_scale))
    for pos, nrm, br, ht in mane_spikes:
        ac.add_tuft_spikes(bm, [(pos, nrm)], base_r=br, height=ht, color=COL_MANE, smooth=True, segs=5)

    # わき腹のクリーム色しま模様（左右各 2 本の流線カーブ）
    for sx in (-1.0, 1.0):
        s1 = [
            (sx * 0.68, -0.45, 0.86),
            (sx * 0.78, 0.05, 0.82),
            (sx * 0.72, 0.55, 0.68),
            (sx * 0.58, 0.92, 0.52),
        ]
        s2 = [
            (sx * 0.78, -0.35, 0.58),
            (sx * 0.86, 0.15, 0.56),
            (sx * 0.78, 0.62, 0.44),
            (sx * 0.64, 0.94, 0.30),
        ]
        ac.add_curved_tube(bm, s1, [(0.04, 0.065), (0.045, 0.085), (0.04, 0.072), (0.02, 0.032)], segments=6, color=COL_STRIPE, smooth=True)
        ac.add_curved_tube(bm, s2, [(0.04, 0.060), (0.045, 0.078), (0.04, 0.065), (0.02, 0.028)], segments=6, color=COL_STRIPE, smooth=True)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """巨大なイノシシの頭＋逆立つ額たてがみ＋傷のある桃色鼻＋燃える橙の目＋巨大な象牙牙 2 本＋とがり耳。"""
    bm = ac.new_bmesh()
    # 頭蓋〜鼻づら
    head_sections = [
        {"pos": (0.0, 0.18, 0.15), "rx": 0.68, "rz": 0.66},
        {"pos": (0.0, -0.18, 0.12), "rx": 0.74, "rz": 0.68},
        {"pos": (0.0, -0.55, 0.02), "rx": 0.56, "rz": 0.50},
        {"pos": (0.0, -0.88, -0.06), "rx": 0.36, "rz": 0.34},
        {"pos": (0.0, -1.04, -0.08), "rx": 0.28, "rz": 0.26},
    ]
    ac.add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FUR)

    # 頭頂〜ほおの濃い茶たてがみ＆頬毛（大きく逆立つシルエット）
    head_tufts = [
        ((0.0, -0.08, 0.72), (0.0, 0.35, 0.94)),
        ((0.0, 0.16, 0.74), (0.0, 0.50, 0.86)),
        ((-0.24, 0.02, 0.66), (-0.36, 0.32, 0.87)),
        ((0.24, 0.02, 0.66), (0.36, 0.32, 0.87)),
        ((-0.66, -0.15, -0.08), (-0.90, -0.15, -0.35)),
        ((0.66, -0.15, -0.08), (0.90, -0.15, -0.35)),
    ]
    ac.add_tuft_spikes(bm, head_tufts, base_r=0.25, height=0.52, color=COL_MANE, smooth=True, segs=5)

    # 傷のある桃色の大きなイノシシ鼻＋鼻の穴 2 つ
    ac.add_ellipsoid(bm, (0.0, -1.08, -0.10), (0.28, 0.14, 0.22), u_seg=12, v_seg=8, color=COL_SNOUT, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.11, -1.21, -0.09), (0.056, 0.032, 0.072), u_seg=8, v_seg=5, color=COL_DARK, smooth=True)
    # 鼻の上の傷線 2 本
    for z_s in (0.12, 0.20):
        ac.add_curved_tube(bm, [(-0.18, -0.82, z_s), (0.0, -0.87, z_s + 0.02), (0.18, -0.82, z_s)], [0.022] * 3, segments=5, color=COL_SCAR, smooth=True)

    # 燃えるような橙の鋭い目（左右・しっかり前に出して威圧感を強調）＋左目（+X）を縦に横切る歴戦の傷跡
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(26), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.38, -0.66, 0.26), (0.20, 0.10, 0.13), u_seg=10, v_seg=6, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.39, -0.71, 0.25), (0.165, 0.08, 0.102), u_seg=8, v_seg=5, color=COL_EYE_OUT, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.38, -0.76, 0.25), (0.095, 0.05, 0.068), u_seg=8, v_seg=4, color=COL_EYE_IN, smooth=True, rot_mat=rot_e)
        # 怒った太い V 字眉骨
        rot_b = Matrix.Rotation(sx * math.radians(-26), 3, "Y") @ rot_e
        ac.add_box(bm, (sx * 0.37, -0.69, 0.39), (0.44, 0.18, 0.11), color=COL_MANE, smooth=False, rot_mat=rot_b)
    # 左目の斜め傷
    ac.add_curved_tube(bm, [(0.26, -0.62, 0.58), (0.40, -0.74, 0.26), (0.50, -0.68, -0.02)], [0.026, 0.036, 0.022], segments=5, color=COL_SCAR, smooth=True)

    # とがった大きな耳（左右）
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(sx * 0.50, 0.05, 0.50), (sx * 0.68, 0.06, 0.76), (sx * 0.78, 0.08, 0.96)],
            [(0.14, 0.08), (0.16, 0.08), (0.03, 0.02)], segments=7, color=COL_MANE, smooth=True,
        )

    # 上へ大きく曲がる象牙色の巨大な牙 2 本（正面・横・後ろからも飛び出して見える最強のボス象徴！）
    for sx in (-1.0, 1.0):
        tusk_pts = [
            (sx * 0.34, -0.78, -0.22),
            (sx * 0.66, -0.96, -0.24),
            (sx * 0.98, -1.04, -0.06),
            (sx * 1.15, -1.00, 0.28),
            (sx * 1.12, -0.92, 0.68),
            (sx * 0.98, -0.84, 0.95),
        ]
        tusk_rads = [0.145, 0.135, 0.120, 0.095, 0.058, 0.015]
        ac.add_curved_tube(bm, tusk_pts, tusk_rads, segments=9, color=COL_TUSK, smooth=True)
        # 付け根の小牙 2 本
        ac.add_cone_cyl(bm, (sx * 0.24, -0.90, -0.24), (sx * 0.30, -1.02, -0.06), 0.065, 0.015, segments=6, color=COL_TUSK, smooth=True)

    return ac.finalize_bmesh(bm)


def build_jaw_mesh():
    """下あご（head の子、あごの付け根が原点。ほえる・かみつき時に開く）。"""
    bm = ac.new_bmesh()
    ac.add_ellipsoid(bm, (0.0, -0.36, -0.06), (0.34, 0.42, 0.16), u_seg=10, v_seg=6, color=COL_MANE, smooth=True)
    # 口の内側（暗赤）
    ac.add_ellipsoid(bm, (0.0, -0.32, 0.04), (0.26, 0.34, 0.08), u_seg=8, v_seg=5, color=COL_MOUTH, smooth=True)
    # あご髭の毛房
    ac.add_tuft_spikes(bm, [((0.0, -0.45, -0.20), (0.0, -0.2, -0.98))], base_r=0.18, height=0.18, color=COL_MANE, smooth=True, segs=5)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign, is_front=True):
    """がっしり太く短い 4 本の脚＋うすい色のひづめ。"""
    bm = ac.new_bmesh()
    s = side_sign
    if is_front:
        pts = [(0.0, 0.0, 0.08), (s * 0.04, -0.02, -0.35), (s * 0.02, -0.04, -0.78), (s * 0.02, -0.06, -1.05)]
        rads = [0.34, 0.25, 0.19, 0.18]
    else:
        pts = [(0.0, 0.0, 0.08), (s * 0.04, 0.14, -0.38), (s * 0.04, 0.20, -0.78), (s * 0.04, 0.08, -1.06)]
        rads = [0.38, 0.26, 0.19, 0.18]
    ac.add_curved_tube(bm, pts, rads, segments=10, color=COL_FUR, smooth=True)
    # 濃い色の足首＋割れたひづめ 2 個
    ep = Vector(pts[-1])
    ac.add_cone_cyl(bm, ep + Vector((0, 0, 0.16)), ep + Vector((0, 0, -0.06)), 0.19, 0.17, segments=8, color=COL_MANE, smooth=True)
    for dx in (-0.075, 0.075):
        ac.add_cone_cyl(bm, ep + Vector((dx, -0.03, -0.02)), ep + Vector((dx * 1.1, -0.08, -0.18)), 0.095, 0.085, segments=6, color=COL_HOOF, smooth=True)
    for v in bm.verts:
        if v.co.z < ep.z - 0.18:
            v.co.z = ep.z - 0.18
    return ac.finalize_bmesh(bm)


def build_tail_mesh():
    """先がふさになった細いしっぽ（tail_01、付け根が原点）。"""
    bm = ac.new_bmesh()
    pts = [(0.0, 0.0, 0.0), (0.0, 0.26, -0.10), (0.0, 0.44, -0.38), (0.0, 0.50, -0.66)]
    ac.add_curved_tube(bm, pts, [0.065, 0.048, 0.040, 0.036], segments=7, color=COL_MANE, smooth=True)
    # 尻尾の先のふさ（丸み＋とげ房）
    ac.add_ellipsoid(bm, (0.0, 0.52, -0.78), (0.115, 0.115, 0.185), u_seg=8, v_seg=6, color=COL_MANE, smooth=True)
    ac.add_tuft_spikes(bm, [((0.0, 0.54, -0.92), (0.0, 0.2, -0.98))], base_r=0.09, height=0.16, color=COL_MANE, smooth=True, segs=5)
    return ac.finalize_bmesh(bm)


def build_moushishi():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "jaw": build_jaw_mesh(),
        "leg_FL": build_leg_mesh(+1, True),
        "leg_FR": build_leg_mesh(-1, True),
        "leg_BL": build_leg_mesh(+1, False),
        "leg_BR": build_leg_mesh(-1, False),
        "tail_01": build_tail_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 1.48)),
        "head": Vector((0.0, -1.04, 1.54)),
        "jaw": Vector((0.0, -1.46, 1.24)),
        "leg_FL": Vector((0.58, -0.68, 1.23)),
        "leg_FR": Vector((-0.58, -0.68, 1.23)),
        "leg_BL": Vector((0.56, 0.80, 1.24)),
        "leg_BR": Vector((-0.56, 0.80, 1.24)),
        "tail_01": Vector((0.0, 1.18, 1.56)),
    }
    parents = {"jaw": "head"}
    sockets_world = {
        "mouth": (0.0, -2.26, 1.42),
        "overhead": (0.0, 0.0, 3.15),
        "hit_center": (0.0, 0.0, 1.55),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, parents, sockets_world,
        mat_name="moushishi_mat",
        out_glb=OUT_GLB,
        target_height=2.600,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_moushishi()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "moushishi")
