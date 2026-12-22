"""
ドンツク（dontsuku）を Blender でコード造形して .glb に書き出すスクリプト。
実行:
  blender --background --python art/src/dontsuku/build_dontsuku.py
  blender --background --python art/src/dontsuku/build_dontsuku.py -- --compare
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_GLB = os.path.join(ac.REPO_ROOT, "public", "models", "monster", "dontsuku.glb")
TURNAROUND = os.path.join(ac.REPO_ROOT, "art", "concept", "dontsuku", "dontsuku_turnaround.png")
COMPARE = os.path.join(ac.REPO_ROOT, "art", "concept", "dontsuku", "dontsuku_compare.png")

COL_SKIN_FRONT = "#f5e6be"
COL_SKIN_BACK = "#8e2c3e"   # 発注書: 背面はえんじ色の太鼓の皮
COL_RED = "#b8323e"
COL_RIM = "#e5c293"
COL_STUD = "#c98b5b"
COL_METAL = "#4e5058"
COL_LIMB = "#f1ddaf"
COL_STICK = "#ca866c"
COL_STICK_HEAD = "#d89c78"
COL_CHEEK = "#f29da8"
COL_MOUTH_IN = "#d95b66"
COL_DARK = "#451436"
COL_WHITE = "#ffffff"


def build_body():
    bm = ac.new_bmesh()
    import bmesh

    # 樽型の赤い漆太鼓胴（Y 軸方向が前後：-Y が正面、+Y が背面）
    # 中心 (0, 0, 0)、半径 R ≈ 0.44、奥行き D ≈ 0.72
    segs = 20
    y_rings = [
        (-0.34, 0.415, COL_RIM),
        (-0.28, 0.435, COL_RED),
        (-0.14, 0.462, COL_RED),
        (0.00, 0.470, COL_RED),
        (0.14, 0.462, COL_RED),
        (0.28, 0.435, COL_RED),
        (0.34, 0.415, COL_RIM),
    ]
    rings = []
    for y_pos, rad, col in y_rings:
        ring = []
        for s in range(segs):
            th = 2.0 * math.pi * s / segs
            ring.append(bm.verts.new(Vector((math.cos(th) * rad, y_pos, math.sin(th) * rad))))
        rings.append((ring, col))

    drum_faces = []
    for i in range(len(rings) - 1):
        r0, c0 = rings[i]
        r1, c1 = rings[i + 1]
        col = COL_RIM if (i == 0 or i == len(rings) - 2) else COL_RED
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            drum_faces.append(f)
            ac.paint_faces(bm, [f], col)

    # 正面の太鼓の皮（クリーム色 #f5e6be）と背面の太鼓の皮（えんじ色 #8e2c3e）
    v_fc = bm.verts.new(Vector((0.0, -0.355, 0.0)))
    v_bc = bm.verts.new(Vector((0.0, 0.355, 0.0)))
    front_ring = rings[0][0]
    back_ring = rings[-1][0]
    for s in range(segs):
        sn = (s + 1) % segs
        ff = bm.faces.new((front_ring[sn], front_ring[s], v_fc))
        bf = bm.faces.new((back_ring[s], back_ring[sn], v_bc))
        drum_faces.extend([ff, bf])
        ac.paint_faces(bm, [ff], COL_SKIN_FRONT)
        ac.paint_faces(bm, [bf], COL_SKIN_BACK)

    bmesh.ops.recalc_face_normals(bm, faces=drum_faces)
    for f in drum_faces:
        f.smooth = True

    # 前後のふちに並ぶ丸い鋲（12 個 × 2 周）
    for y_stud in (-0.315, 0.315):
        for k in range(12):
            th = 2.0 * math.pi * k / 12.0
            sx = math.cos(th) * 0.432
            sz = math.sin(th) * 0.432
            ac.add_ellipsoid(bm, (sx, y_stud, sz), (0.022, 0.022, 0.022), u_seg=6, v_seg=4, color=COL_STUD, smooth=True)

    # 左右側面の黒い金属の環取っ手
    for sx in (-1.0, 1.0):
        # 座金
        ac.add_ellipsoid(bm, (sx * 0.470, 0.0, 0.02), (0.022, 0.055, 0.055), u_seg=8, v_seg=6, color=COL_METAL, smooth=True)
        # ぶら下がる環
        ring_pts = []
        for k in range(10):
            ang = 2.0 * math.pi * k / 9.0
            ring_pts.append((sx * 0.495, math.cos(ang) * 0.048, -0.025 + math.sin(ang) * 0.052))
        ac.add_curved_tube(bm, ring_pts, [0.013] * len(ring_pts), segments=5, color=COL_METAL, smooth=True, cap_start=False, cap_end=False)

    # 正面の可愛い顔（表面 y ≈ -0.35 から 8〜12mm 浮かせて配置）
    # 大きな丸い目
    for sx in (-1.0, 1.0):
        ex, ez = sx * 0.155, 0.055
        ac.add_ellipsoid(bm, (ex, -0.362, ez), (0.058, 0.022, 0.068), u_seg=10, v_seg=7, color=COL_DARK, smooth=True)
        ac.add_ellipsoid(bm, (ex - 0.014, -0.382, ez + 0.022), (0.018, 0.010, 0.020), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True)
        # ほおの赤み
        ac.add_ellipsoid(bm, (sx * 0.235, -0.358, -0.045), (0.052, 0.014, 0.032), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True)

    # にっこり開いた口
    ac.add_ellipsoid(bm, (0.0, -0.360, -0.075), (0.062, 0.016, 0.050), u_seg=10, v_seg=6, color=COL_DARK, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.372, -0.084), (0.046, 0.012, 0.035), u_seg=8, v_seg=5, color=COL_MOUTH_IN, smooth=True)
    # 上唇の w カーブ
    lip_pts = [(-0.072, -0.370, -0.036), (-0.032, -0.375, -0.048), (0.0, -0.376, -0.034),
               (0.032, -0.375, -0.048), (0.072, -0.370, -0.036)]
    ac.add_curved_tube(bm, lip_pts, [0.008] * 5, segments=5, color=COL_DARK, smooth=True)

    return bm


def build_arm(side_sign):
    """肩の付け根が原点の細い腕＋丸い手＋ばち（丸い頭の棒）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 腕
    arm_pts = [
        (0.0, 0.0, 0.0),
        (s * 0.11, -0.05, -0.07),
        (s * 0.21, -0.10, -0.05),
    ]
    ac.add_curved_tube(bm, arm_pts, [0.040, 0.036, 0.042], segments=8, color=COL_LIMB, smooth=True)
    # 丸い手
    hand_pos = Vector((s * 0.22, -0.11, -0.045))
    ac.add_ellipsoid(bm, hand_pos, (0.050, 0.048, 0.048), u_seg=8, v_seg=6, color=COL_LIMB, smooth=True)

    # ばち（手から斜め上・外に構える）
    stick_bot = hand_pos + Vector((-s * 0.05, -0.01, -0.10))
    stick_top = hand_pos + Vector((s * 0.13, -0.04, 0.24))
    ac.add_cone_cyl(bm, stick_bot, stick_top, 0.020, 0.024, segments=8, color=COL_STICK, smooth=True)
    ac.add_ellipsoid(bm, stick_top, (0.058, 0.058, 0.058), u_seg=10, v_seg=7, color=COL_STICK_HEAD, smooth=True)
    return bm


def build_leg():
    """短い丸い足（付け根が原点、足先を丸くふくらませる）。"""
    bm = ac.new_bmesh()
    pts = [(0.0, 0.0, 0.02), (0.0, 0.0, -0.08), (0.0, -0.02, -0.16)]
    ac.add_curved_tube(bm, pts, [0.056, 0.050, 0.052], segments=8, color=COL_LIMB, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.045, -0.175), (0.058, 0.076, 0.042), u_seg=8, v_seg=6, color=COL_LIMB, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.21:
            v.co.z = -0.21
    return bm


def build():
    ac.reset_scene()
    parts = {
        "body": build_body(),
        "arm_L": build_arm(+1),
        "arm_R": build_arm(-1),
        "leg_L": build_leg(),
        "leg_R": build_leg(),
    }
    pivots = {
        "body": (0.0, 0.0, 0.61),
        "arm_L": (0.44, -0.04, 0.48),
        "arm_R": (-0.44, -0.04, 0.48),
        "leg_L": (0.18, 0.0, 0.21),
        "leg_R": (-0.18, 0.0, 0.21),
    }
    sockets = {
        "mouth": (0.0, -0.40, 0.54),
        "overhead": (0.0, 0.0, 1.18),
        "hit_center": (0.0, 0.0, 0.61),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(parts, pivots, {}, sockets, "dontsuku_mat", OUT_GLB, target_height=1.250)


if __name__ == "__main__":
    build()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND, COMPARE, "dontsuku")
