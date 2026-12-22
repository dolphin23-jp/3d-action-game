"""
バケダヌ（bakedanu）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/bakedanu/build_bakedanu.py
  blender --background --python art/src/bakedanu/build_bakedanu.py -- --compare

仕様:
  - 発注書: art/jobs/mon_bakedanu.yaml（最初の 3 匹系統・ていねいに）
  - 出力先: public/models/monster/bakedanu.glb
  - サイズクラス: M（上限 5,000 tris）、高さ: 1.250m
  - 部位: body, head, arm_L, arm_R, leg_L, leg_R, tail_01 -> tail_02（親子）
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "bakedanu.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "bakedanu", "bakedanu_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "bakedanu", "bakedanu_compare.png")

COL_FUR = "#b66337"
COL_FUR_DARK = "#6e3434"
COL_CREAM = "#eddfa8"
COL_LEAF = "#72b63d"
COL_LEAF_DARK = "#475f3b"
COL_DARK = "#361826"
COL_WHITE = "#ffffff"


def add_leaf_petal(bm, root_pos, direction, length, width, thick, col=COL_LEAF, vein_col=COL_LEAF_DARK):
    """厚みと中央葉脈のある 1 枚の葉（葉のかさ・葉のケープ用）。"""
    d = Vector(direction).normalized()
    p0 = Vector(root_pos)
    p1 = p0 + d * (length * 0.35)
    p2 = p0 + d * (length * 0.72)
    p3 = p0 + d * length
    ac.add_curved_tube(
        bm, [p0, p1, p2, p3],
        [(width * 0.35, thick * 0.8), (width, thick), (width * 0.82, thick * 0.85), (width * 0.08, thick * 0.35)],
        segments=6, color=col, smooth=True,
    )
    # 表面側の中央葉脈
    up_hint = Vector((0.0, 0.0, 1.0)) if abs(d.z) < 0.85 else Vector((0.0, -1.0, 0.0))
    side = d.cross(up_hint).normalized()
    nrm = side.cross(d).normalized()
    if nrm.z < 0 and abs(d.z) < 0.7:
        nrm = -nrm
    ac.add_curved_tube(
        bm, [p0 + nrm * thick, p1 + nrm * (thick * 1.15), p2 + nrm * (thick * 0.95)],
        [0.008, 0.007, 0.005], segments=4, color=vein_col, smooth=True, cap_start=False, cap_end=False,
    )


def build_body_mesh():
    """二足タヌキのふっくらした茶色の胴＋クリーム色のお腹＋首元の葉のケープ。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, 0.02, -0.22), "rx": 0.165, "rz": 0.155, "white_frac": 0.36, "white_dir": (0.0, -1.0, -0.2)},
        {"pos": (0.0, 0.00, -0.10), "rx": 0.245, "rz": 0.215, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.01, 0.04), "rx": 0.235, "rz": 0.205, "white_frac": 0.44, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.01, 0.16), "rx": 0.195, "rz": 0.175, "white_frac": 0.40, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, 0.00, 0.25), "rx": 0.145, "rz": 0.135, "white_frac": 0.30, "white_dir": (0.0, -1.0, 0.0)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # 首から肩・背中・胸へ重なり合う葉のケープ（8 枚の葉を放射状に重ね、胸の前にもきれいに垂らす）
    n_cape = 8
    for i in range(n_cape):
        ang = (2.0 * math.pi * i / n_cape) + math.radians(22.5)
        is_back = math.sin(ang) > 0.2
        is_front = math.sin(ang) < -0.3
        length = 0.34 if is_back else (0.24 if is_front else 0.28)
        width = 0.095 if is_back else (0.078 if is_front else 0.084)
        rx = math.cos(ang) * (0.145 if is_front else 0.12)
        ry = math.sin(ang) * (0.155 if is_front else 0.115)
        dx = math.cos(ang) * (0.76 if is_front else 0.72)
        dy = math.sin(ang) * (0.78 if is_front else 0.72)
        dz = -0.82 if is_back else (-0.64 if is_front else -0.68)
        col = COL_LEAF if i % 2 == 0 else "#65a635"
        add_leaf_petal(bm, (rx, ry, 0.242), (dx, dy, dz), length, width, 0.020, col=col, vein_col=COL_LEAF_DARK)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """タヌキの頭＋濃い茶のくまどり＋ずるそうな目＋丸耳＋重ね葉の広いかさ＆てっぺんの芽。"""
    bm = ac.new_bmesh()
    # 頭本体（ふっくら横広＋ほおの毛房）
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.18), (0.235, 0.205, 0.185), u_seg=14, v_seg=10, color=COL_FUR, smooth=True)
    # ほお左右の毛房（とげ 2 本ずつ）
    tufts = []
    for sx in (-1.0, 1.0):
        tufts.append(((sx * 0.215, -0.02, 0.145), (sx * 0.92, -0.1, -0.35)))
        tufts.append(((sx * 0.205, 0.02, 0.105), (sx * 0.88, 0.1, -0.45)))
    ac.add_tuft_spikes(bm, tufts, base_r=0.042, height=0.055, color=COL_FUR, smooth=True, segs=5)

    # クリーム色の口元（ふっくらマズル）＋黒い鼻＋ずるそうな笑顔
    ac.add_ellipsoid(bm, (0.0, -0.185, 0.115), (0.108, 0.072, 0.076), u_seg=12, v_seg=8, color=COL_CREAM, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.252, 0.148), (0.032, 0.020, 0.020), u_seg=8, v_seg=5, color=COL_DARK, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(0.0, -0.250, 0.112), (sx * 0.036, -0.244, 0.098), (sx * 0.076, -0.222, 0.118)],
            [0.007, 0.007, 0.006], segments=5, color=COL_DARK, smooth=True,
        )

    # 目のまわりの濃い茶のくまどり＋きりっとしたずるそうな目
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(18), 3, "Z")
        # 濃い茶のくまどりパッチ
        ac.add_ellipsoid(bm, (sx * 0.092, -0.168, 0.195), (0.088, 0.044, 0.068), u_seg=10, v_seg=6, color=COL_FUR_DARK, smooth=True, rot_mat=rot_e)
        # 白目
        ac.add_ellipsoid(bm, (sx * 0.092, -0.202, 0.194), (0.046, 0.020, 0.042), u_seg=10, v_seg=6, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        # 濃い瞳＋ハイライト
        ac.add_ellipsoid(bm, (sx * 0.086, -0.214, 0.192), (0.028, 0.015, 0.032), u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.078, -0.225, 0.205), (0.010, 0.008, 0.011), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        # ずるそうに斜めに下げた眉まぶた
        rot_b = Matrix.Rotation(sx * math.radians(-22), 3, "Y") @ rot_e
        ac.add_box(bm, (sx * 0.092, -0.208, 0.226), (0.098, 0.036, 0.022), color=COL_FUR_DARK, smooth=False, rot_mat=rot_b)

    # 小さな丸い濃い茶の耳（葉のかさの隙間からちょこんと覗く）
    for sx in (-1.0, 1.0):
        rot_ear = Matrix.Rotation(sx * math.radians(-16), 3, "Y")
        ac.add_ellipsoid(bm, (sx * 0.175, 0.015, 0.365), (0.064, 0.036, 0.072), u_seg=10, v_seg=6, color=COL_FUR_DARK, smooth=True, rot_mat=rot_ear)
        ac.add_ellipsoid(bm, (sx * 0.172, -0.008, 0.362), (0.038, 0.022, 0.044), u_seg=8, v_seg=5, color=COL_FUR, smooth=True, rot_mat=rot_ear)

    # 頭に重ねた広い緑の葉のかさ（6 枚の大きな葉を放射状に重ね＋てっぺんに小さな芽）
    hat_angles = [
        (math.radians(-90), 0.30, 0.135, -0.35),   # 正面ひさし
        (math.radians(-35), 0.37, 0.120, -0.42),   # 左前
        (math.radians(215), 0.37, 0.120, -0.42),   # 右前
        (math.radians(15), 0.38, 0.125, -0.45),    # 左横
        (math.radians(165), 0.38, 0.125, -0.45),   # 右横
        (math.radians(60), 0.34, 0.130, -0.52),    # 左後ろ
        (math.radians(120), 0.34, 0.130, -0.52),   # 右後ろ
        (math.radians(90), 0.33, 0.135, -0.55),    # 真後ろ
    ]
    for idx, (ang, length, width, dz) in enumerate(hat_angles):
        col = COL_LEAF if idx % 2 == 0 else "#63a334"
        add_leaf_petal(bm, (0.0, 0.0, 0.395), (math.cos(ang), math.sin(ang), dz), length, width, 0.022, col=col, vein_col=COL_LEAF_DARK)

    # てっぺんの小さな芽
    ac.add_curved_tube(
        bm,
        [(0.0, 0.0, 0.395), (0.006, 0.0, 0.455), (0.026, -0.01, 0.495)],
        [0.018, 0.015, 0.012], segments=6, color=COL_LEAF, smooth=True,
    )

    return ac.finalize_bmesh(bm)


def build_arm_mesh(side_sign):
    """二足タヌキの腕（上腕茶色＋手先濃い茶、おなかの前に構える）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [(0.0, 0.0, 0.02), (s * 0.055, -0.055, -0.095), (s * 0.035, -0.115, -0.185)]
    ac.add_curved_tube(bm, pts, [0.058, 0.050, 0.044], segments=8, color=COL_FUR, smooth=True)
    # 濃い茶の丸い手先
    ac.add_ellipsoid(bm, (s * 0.022, -0.135, -0.215), (0.050, 0.048, 0.056), u_seg=8, v_seg=6, color=COL_FUR_DARK, smooth=True)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """二足タヌキの脚（ふっくら太もも＋濃い茶の足先）。"""
    bm = ac.new_bmesh()
    s = side_sign
    ac.add_ellipsoid(bm, (s * 0.015, 0.00, -0.055), (0.088, 0.092, 0.105), u_seg=10, v_seg=7, color=COL_FUR, smooth=True)
    ac.add_cone_cyl(bm, (s * 0.015, 0.00, -0.11), (s * 0.020, -0.012, -0.235), 0.056, 0.044, segments=8, color=COL_FUR_DARK, smooth=True)
    ac.add_ellipsoid(bm, (s * 0.024, -0.058, -0.242), (0.056, 0.085, 0.032), u_seg=10, v_seg=6, color=COL_FUR_DARK, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.265:
            v.co.z = -0.265
    return ac.finalize_bmesh(bm)


def build_tail_01_mesh():
    """ふさふさしま模様しっぽの根元節（tail_01、茶と濃い茶のしま模様）。"""
    bm = ac.new_bmesh()
    # 4 断面を色分けしてしま模様をくっきり表現
    sections = [
        {"pos": (0.0, -0.02, 0.00), "rx": 0.072, "rz": 0.072, "color": COL_FUR},
        {"pos": (0.0, 0.11, -0.03), "rx": 0.112, "rz": 0.108, "color": COL_FUR_DARK},
        {"pos": (0.0, 0.25, 0.00), "rx": 0.145, "rz": 0.140, "color": COL_FUR},
        {"pos": (0.0, 0.37, 0.08), "rx": 0.168, "rz": 0.162, "color": COL_FUR_DARK},
    ]
    ac.add_elliptic_loft(bm, sections, segments=12, smooth=True, top_color=COL_FUR)
    return ac.finalize_bmesh(bm), Vector((0.0, 0.37, 0.08))


def build_tail_02_mesh():
    """ふさふさしま模様しっぽの先端節（tail_01 の子、丸くふくらんだしま尾の先）。"""
    bm = ac.new_bmesh()
    sections = [
        {"pos": (0.0, -0.045, -0.025), "rx": 0.168, "rz": 0.162, "color": COL_FUR_DARK},
        {"pos": (0.0, 0.075, 0.095), "rx": 0.185, "rz": 0.178, "color": COL_FUR},
        {"pos": (0.0, 0.155, 0.240), "rx": 0.175, "rz": 0.168, "color": COL_FUR_DARK},
        {"pos": (0.0, 0.185, 0.370), "rx": 0.120, "rz": 0.115, "color": COL_FUR_DARK},
    ]
    ac.add_elliptic_loft(bm, sections, segments=12, smooth=True, top_color=COL_FUR_DARK)
    return ac.finalize_bmesh(bm)


def build_bakedanu():
    ac.reset_scene()
    t1_bm, t2_rel = build_tail_01_mesh()
    t2_bm = build_tail_02_mesh()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "arm_L": build_arm_mesh(+1),
        "arm_R": build_arm_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
        "tail_01": t1_bm,
        "tail_02": t2_bm,
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.45)),
        "head": Vector((0.0, -0.01, 0.69)),
        "arm_L": Vector((0.185, -0.04, 0.56)),
        "arm_R": Vector((-0.185, -0.04, 0.56)),
        "leg_L": Vector((0.125, 0.00, 0.265)),
        "leg_R": Vector((-0.125, 0.00, 0.265)),
        "tail_01": Vector((0.0, 0.20, 0.31)),
    }
    pivots["tail_02"] = pivots["tail_01"] + t2_rel
    parents = {"tail_02": "tail_01"}

    sockets_world = {
        "mouth": (0.0, -0.28, 0.80),
        "overhead": (0.0, 0.0, 1.32),
        "hit_center": (0.0, 0.0, 0.52),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, parents, sockets_world,
        mat_name="bakedanu_mat",
        out_glb=OUT_GLB,
        target_height=1.250,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_bakedanu()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "bakedanu")
