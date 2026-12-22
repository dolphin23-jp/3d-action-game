"""
ヌマピョン（numapyon）を Blender でコード造形して .glb に書き出すスクリプト。
実行:
  blender --background --python art/src/numapyon/build_numapyon.py
  blender --background --python art/src/numapyon/build_numapyon.py -- --compare
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_GLB = os.path.join(ac.REPO_ROOT, "public", "models", "monster", "numapyon.glb")
TURNAROUND = os.path.join(ac.REPO_ROOT, "art", "concept", "numapyon", "numapyon_turnaround.png")
COMPARE = os.path.join(ac.REPO_ROOT, "art", "concept", "numapyon", "numapyon_compare.png")

COL_GREEN = "#78bf51"
COL_BELLY = "#f4f0cc"
COL_PAD = "#4e9c52"
COL_VEIN = "#326e3c"
COL_CHEEK = "#f29da8"
COL_EYE_RING = "#f6f2d8"
COL_DARK = "#451436"
COL_WHITE = "#ffffff"


def build_body():
    bm = ac.new_bmesh()

    # しゃがんだ丸い緑のカエル胴＋頭ひと繋がり（後ろが丸くお尻、前斜め上に顔）
    sections = [
        {"pos": (0.0, 0.25, 0.14), "rx": 0.18, "rz": 0.14, "white_frac": 0.10, "white_dir": (0.0, -0.4, -0.9)},
        {"pos": (0.0, 0.15, 0.22), "rx": 0.28, "rz": 0.22, "white_frac": 0.28, "white_dir": (0.0, -0.5, -0.85)},
        {"pos": (0.0, 0.02, 0.28), "rx": 0.30, "rz": 0.24, "white_frac": 0.42, "white_dir": (0.0, -0.7, -0.7)},
        {"pos": (0.0, -0.11, 0.35), "rx": 0.27, "rz": 0.21, "white_frac": 0.44, "white_dir": (0.0, -0.85, -0.5)},
        {"pos": (0.0, -0.20, 0.43), "rx": 0.24, "rz": 0.17, "white_frac": 0.12, "white_dir": (0.0, -0.5, -0.85)},
        {"pos": (0.0, -0.26, 0.44), "rx": 0.16, "rz": 0.11, "white_frac": 0.00, "white_dir": (0.0, 0.0, -1.0)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=16, smooth=True, top_color=COL_GREEN, bottom_color=COL_BELLY)

    # 頭の上に飛び出した大きな丸い目（左右）
    for sx in (-1.0, 1.0):
        # 緑の眼窩ドーム
        ex, ey, ez = sx * 0.145, -0.175, 0.565
        ac.add_ellipsoid(bm, (ex, ey, ez), (0.090, 0.082, 0.088), u_seg=12, v_seg=8, color=COL_GREEN, smooth=True)
        # 大きな白目リング＋黒瞳＋白点（正面 -Y に張り出す）
        ac.add_ellipsoid(bm, (ex, ey - 0.056, ez - 0.004), (0.068, 0.036, 0.072), u_seg=10, v_seg=7, color=COL_EYE_RING, smooth=True)
        ac.add_ellipsoid(bm, (ex, ey - 0.078, ez - 0.004), (0.050, 0.026, 0.054), u_seg=10, v_seg=6, color=COL_DARK, smooth=True)
        ac.add_ellipsoid(bm, (ex - 0.014, ey - 0.098, ez + 0.018), (0.016, 0.012, 0.016), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True)
        # 桃色のほお
        ac.add_ellipsoid(bm, (sx * 0.205, -0.228, 0.445), (0.046, 0.024, 0.028), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True)

    # にっこり広い口線＋小さな鼻の穴 2 つ
    m_pts = [
        (-0.10, -0.295, 0.460),
        (-0.045, -0.320, 0.444),
        (0.0, -0.326, 0.440),
        (0.045, -0.320, 0.444),
        (0.10, -0.295, 0.460),
    ]
    ac.add_curved_tube(bm, m_pts, [0.007] * 5, segments=5, color=COL_DARK, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.035, -0.312, 0.492), (0.009, 0.008, 0.008), u_seg=6, v_seg=4, color=COL_VEIN, smooth=True)

    return bm


def build_lotus_hat():
    """ハスの葉の帽子（まん中の付け根が原点。V字の切り込みと放射状葉脈）。"""
    bm = ac.new_bmesh()
    import bmesh

    # V 字切り込みのある丸い皿状のハスの葉（中心がわずかにくぼみ、外縁がふんわり傘状）
    n_arc = 18
    # 切り込みを前左寄り（三面図どおり）に 28° 開ける
    notch_center = math.radians(-115.0)
    notch_half = math.radians(15.0)
    ang_start = notch_center + notch_half
    ang_span = 2.0 * math.pi - 2.0 * notch_half

    R_outer = 0.34
    R_mid = 0.19
    thick = 0.032

    top_center = bm.verts.new(Vector((0.0, 0.0, 0.015)))
    bot_center = bm.verts.new(Vector((0.0, 0.0, -0.018)))

    mid_top, mid_bot = [], []
    out_top, out_bot = [], []
    for i in range(n_arc + 1):
        a = ang_start + ang_span * (i / n_arc)
        # わずかに波打つ自然な葉の縁
        wave = 0.014 * math.sin(i * 1.4)
        ca, sa = math.cos(a), math.sin(a)
        mid_top.append(bm.verts.new(Vector((ca * R_mid, sa * R_mid, 0.040 + wave * 0.4))))
        mid_bot.append(bm.verts.new(Vector((ca * R_mid, sa * R_mid, 0.040 - thick + wave * 0.4))))
        out_top.append(bm.verts.new(Vector((ca * R_outer, sa * R_outer, -0.015 + wave))))
        out_bot.append(bm.verts.new(Vector((ca * R_outer, sa * R_outer, -0.015 - thick * 0.7 + wave))))

    faces = []
    for i in range(n_arc):
        faces.append(bm.faces.new((top_center, mid_top[i], mid_top[i + 1])))
        faces.append(bm.faces.new((mid_top[i], out_top[i], out_top[i + 1], mid_top[i + 1])))
        faces.append(bm.faces.new((bot_center, mid_bot[i + 1], mid_bot[i])))
        faces.append(bm.faces.new((mid_bot[i + 1], out_bot[i + 1], out_bot[i], mid_bot[i])))
        # 外縁の厚み側面
        faces.append(bm.faces.new((out_top[i], out_bot[i], out_bot[i + 1], out_top[i + 1])))

    # V 字切り込みの 2 つの切断面を閉じる
    for idx, flip in ((0, True), (n_arc, False)):
        if flip:
            faces.append(bm.faces.new((top_center, bot_center, mid_bot[idx], mid_top[idx])))
            faces.append(bm.faces.new((mid_top[idx], mid_bot[idx], out_bot[idx], out_top[idx])))
        else:
            faces.append(bm.faces.new((top_center, mid_top[idx], mid_bot[idx], bot_center)))
            faces.append(bm.faces.new((mid_top[idx], out_top[idx], out_bot[idx], mid_bot[idx])))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = True
    ac.paint_faces(bm, faces, COL_PAD)

    # 上面の放射状葉脈（6 本、表面から 4mm 浮かせ）
    for k in range(6):
        a = ang_start + ang_span * ((k + 0.5) / 6.0)
        ca, sa = math.cos(a), math.sin(a)
        v_pts = [
            (0.0, 0.0, 0.022),
            (ca * R_mid, sa * R_mid, 0.048),
            (ca * (R_outer * 0.88), sa * (R_outer * 0.88), 0.002),
        ]
        ac.add_curved_tube(bm, v_pts, [0.011, 0.009, 0.005], segments=4, color=COL_VEIN, smooth=True)

    return bm


def build_front_leg(side_sign):
    """体の前にそろえる前足（肩付け根原点、3 本の丸指先）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [(0.0, 0.0, 0.0), (-s * 0.03, -0.05, -0.12), (-s * 0.06, -0.09, -0.24)]
    ac.add_curved_tube(bm, pts, [0.050, 0.040, 0.038], segments=8, color=COL_GREEN, smooth=True)
    # 3 本の丸い指先
    foot_base = Vector((-s * 0.06, -0.09, -0.24))
    for ang_deg in (-32, 0, 32):
        rad = math.radians(ang_deg)
        tip = foot_base + Vector((math.sin(rad) * 0.075, -math.cos(rad) * 0.075, -0.012))
        ac.add_cone_cyl(bm, foot_base, tip, 0.022, 0.018, segments=6, color=COL_GREEN, smooth=True)
        ac.add_ellipsoid(bm, tip, 0.024, u_seg=6, v_seg=4, color=COL_GREEN, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.268:
            v.co.z = -0.268
    return bm


def build_back_leg(side_sign):
    """たたんで体の横に丸く沿うぷっくり後ろ足（腰付け根原点）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.0),
        (s * 0.085, 0.00, 0.055),
        (s * 0.105, 0.055, -0.055),
        (s * 0.065, -0.01, -0.145),
    ]
    rads = [(0.072, 0.086), (0.078, 0.094), (0.060, 0.066), (0.044, 0.038)]
    ac.add_curved_tube(bm, pts, rads, segments=9, color=COL_GREEN, smooth=True)
    foot_base = Vector((s * 0.070, -0.025, -0.155))
    for ang_deg in (-15, 18, 50):
        rad = math.radians(s * ang_deg)
        tip = foot_base + Vector((math.sin(rad) * 0.092, -math.cos(rad) * 0.085, -0.010))
        ac.add_cone_cyl(bm, foot_base, tip, 0.024, 0.019, segments=6, color=COL_GREEN, smooth=True)
        ac.add_ellipsoid(bm, tip, 0.026, u_seg=6, v_seg=4, color=COL_GREEN, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.180:
            v.co.z = -0.180
    return bm


def build():
    ac.reset_scene()
    parts = {
        "body": build_body(),
        "tuft": build_lotus_hat(),
        "leg_FL": build_front_leg(+1),
        "leg_FR": build_front_leg(-1),
        "leg_BL": build_back_leg(+1),
        "leg_BR": build_back_leg(-1),
    }
    pivots = {
        "body": (0.0, 0.0, 0.0),
        "tuft": (0.0, -0.04, 0.620),
        "leg_FL": (0.18, -0.14, 0.268),
        "leg_FR": (-0.18, -0.14, 0.268),
        "leg_BL": (0.21, 0.11, 0.180),
        "leg_BR": (-0.21, 0.11, 0.180),
    }
    sockets = {
        "mouth": (0.0, -0.36, 0.44),
        "overhead": (0.0, 0.0, 0.76),
        "hit_center": (0.0, 0.0, 0.30),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(parts, pivots, {}, sockets, "numapyon_mat", OUT_GLB, target_height=0.800)


if __name__ == "__main__":
    build()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND, COMPARE, "numapyon")
