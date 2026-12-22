"""
コロリン（kororin）を Blender でコード造形して .glb に書き出すスクリプト。
実行:
  blender --background --python art/src/kororin/build_kororin.py
  blender --background --python art/src/kororin/build_kororin.py -- --compare
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_GLB = os.path.join(ac.REPO_ROOT, "public", "models", "monster", "kororin.glb")
TURNAROUND = os.path.join(ac.REPO_ROOT, "art", "concept", "kororin", "kororin_turnaround.png")
COMPARE = os.path.join(ac.REPO_ROOT, "art", "concept", "kororin", "kororin_compare.png")

COL_FUR = "#d8be8e"
COL_CREAM = "#f5efce"
COL_EAR_IN = "#d69e86"
COL_LID = "#c4a476"
COL_DARK = "#451436"
COL_RICE = "#ffffff"
COL_NORI = "#343238"
COL_PAW = "#d6a488"


def build_body():
    bm = ac.new_bmesh()

    # 頭と胴がひとつながりのぷっくり丸いヤマネ本体（おなかと顔下半分がクリーム色）
    sections = [
        {"pos": (0.0, 0.0, 0.03), "rx": 0.14, "rz": 0.13, "white_frac": 0.42, "white_dir": (0.0, -1.0, -0.3)},
        {"pos": (0.0, 0.0, 0.12), "rx": 0.25, "rz": 0.23, "white_frac": 0.44, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, 0.0, 0.23), "rx": 0.24, "rz": 0.22, "white_frac": 0.42, "white_dir": (0.0, -1.0, 0.0)},
        {"pos": (0.0, -0.01, 0.34), "rx": 0.26, "rz": 0.23, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.15)},
        {"pos": (0.0, -0.01, 0.44), "rx": 0.22, "rz": 0.20, "white_frac": 0.30, "white_dir": (0.0, -1.0, -0.3)},
        {"pos": (0.0, 0.0, 0.51), "rx": 0.13, "rz": 0.12, "white_frac": 0.00, "white_dir": (0.0, -1.0, 0.0)},
    ]
    # 垂直方向に積み上げるので専用ロフトの代わりに楕円リングで正確に構築
    import bmesh
    segs = 16
    rings = []
    for sec in sections:
        cx, cy, cz = sec["pos"]
        rx, ry = sec["rx"], sec["rz"]
        ring = []
        for s in range(segs):
            th = 2.0 * math.pi * s / segs
            ring.append(bm.verts.new(Vector((cx + math.cos(th) * rx, cy + math.sin(th) * ry, cz))))
        rings.append((ring, sec))

    body_faces = []
    for i in range(len(rings) - 1):
        r0, s0 = rings[i]
        r1, s1 = rings[i + 1]
        wf = 0.5 * (s0["white_frac"] + s1["white_frac"])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            body_faces.append(f)
            c = f.calc_center_median()
            # 正面 (-Y) 側をクリーム色に塗る
            ang = math.atan2(c.y, c.x)  # -pi/2 が正面
            dist = abs(((ang + math.pi * 0.5 + math.pi) % (2.0 * math.pi)) - math.pi)
            ac.paint_faces(bm, [f], COL_CREAM if (wf > 0 and dist < wf * math.pi * 0.85) else COL_FUR)

    v_bot = bm.verts.new(Vector((0.0, 0.0, 0.005)))
    v_top = bm.verts.new(Vector((0.0, 0.0, 0.54)))
    for s in range(segs):
        sn = (s + 1) % segs
        fb = bm.faces.new((rings[0][0][sn], rings[0][0][s], v_bot))
        ft = bm.faces.new((rings[-1][0][s], rings[-1][0][sn], v_top))
        body_faces.extend([fb, ft])
        ac.paint_faces(bm, [fb], COL_FUR)
        ac.paint_faces(bm, [ft], COL_FUR)

    bmesh.ops.recalc_face_normals(bm, faces=body_faces)
    for f in body_faces:
        f.smooth = True

    # 頭頂・両ほおの毛房とげ（パイロット教訓: 毛の輪郭を形で作る！）
    tufts = [
        ((0.0, -0.02, 0.53), (0.1, -0.1, 1.0)),
        ((-0.05, -0.01, 0.52), (-0.35, -0.1, 0.95)),
        ((0.06, -0.01, 0.52), (0.35, -0.1, 0.95)),
        ((-0.24, -0.04, 0.33), (-1.0, -0.1, -0.15)),
        ((-0.23, -0.02, 0.28), (-1.0, -0.1, -0.30)),
        ((0.24, -0.04, 0.33), (1.0, -0.1, -0.15)),
        ((0.23, -0.02, 0.28), (1.0, -0.1, -0.30)),
    ]
    ac.add_tuft_spikes(bm, tufts, base_r=0.036, height=0.058, color=COL_FUR, smooth=True, segs=4)

    # 眠そうな大きな目（三面図より大きめで愛らしく！）
    for sx in (-1.0, 1.0):
        ex, ey, ez = sx * 0.105, -0.215, 0.375
        ac.add_ellipsoid(bm, (ex, ey, ez - 0.008), (0.058, 0.024, 0.055), u_seg=10, v_seg=7, color=COL_RICE, smooth=True)
        ac.add_ellipsoid(bm, (ex, ey - 0.014, ez - 0.010), (0.038, 0.018, 0.036), u_seg=10, v_seg=6, color=COL_DARK, smooth=True)
        ac.add_ellipsoid(bm, (ex - 0.010, ey - 0.028, ez + 0.002), (0.011, 0.008, 0.011), u_seg=6, v_seg=4, color=COL_RICE, smooth=True)
        # 半開きの眠そうな上まぶた
        ac.add_ellipsoid(bm, (ex, ey - 0.006, ez + 0.024), (0.064, 0.028, 0.034), u_seg=10, v_seg=6, color=COL_LID, smooth=True)
        lid_pts = [(ex - 0.058, ey - 0.020, ez + 0.006), (ex, ey - 0.029, ez + 0.004), (ex + 0.058, ey - 0.020, ez + 0.006)]
        ac.add_curved_tube(bm, lid_pts, [0.006, 0.007, 0.006], segments=5, color=COL_DARK, smooth=True)

    # 小さな鼻と猫口
    ac.add_ellipsoid(bm, (0.0, -0.242, 0.340), (0.016, 0.012, 0.011), u_seg=6, v_seg=4, color=COL_EAR_IN, smooth=True)
    for sx in (-1.0, 1.0):
        mp = [(0.0, -0.240, 0.322), (sx * 0.018, -0.236, 0.312), (sx * 0.036, -0.228, 0.320)]
        ac.add_curved_tube(bm, mp, [0.005] * 3, segments=5, color=COL_DARK, smooth=True)

    # 胸の前でかかえる三角おむすび（白い三角＋黒いのり帯）
    # 丸みのある三角柱で立体おむすびを作る
    tri_pts = [
        Vector((0.0, -0.255, 0.255)),     # 頂点上
        Vector((-0.095, -0.255, 0.135)),  # 左下
        Vector((0.095, -0.255, 0.135)),   # 右下
    ]
    # 中心膨らみ楕円球 3 個＋丸み連結で可愛いおむすび
    ac.add_ellipsoid(bm, (0.0, -0.255, 0.220), (0.058, 0.052, 0.055), u_seg=10, v_seg=7, color=COL_RICE, smooth=True)
    ac.add_ellipsoid(bm, (-0.052, -0.255, 0.158), (0.056, 0.054, 0.050), u_seg=10, v_seg=7, color=COL_RICE, smooth=True)
    ac.add_ellipsoid(bm, (0.052, -0.255, 0.158), (0.056, 0.054, 0.050), u_seg=10, v_seg=7, color=COL_RICE, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.255, 0.172), (0.088, 0.058, 0.056), u_seg=10, v_seg=7, color=COL_RICE, smooth=True)
    # 黒いのり帯（下中央に巻く）
    ac.add_box(bm, (0.0, -0.258, 0.148), (0.088, 0.118, 0.072), color=COL_NORI, smooth=False)

    return bm


def build_ear(side_sign):
    """顔より大きい丸い耳（付け根が原点。外側ベージュ、内側桃茶）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 付け根 (0, 0, 0) から斜め上外へ大きな丸耳を展開
    ctr = Vector((s * 0.105, 0.01, 0.115))
    rot = Matrix.Rotation(s * math.radians(-18), 3, "Y") @ Matrix.Rotation(s * math.radians(12), 3, "Z")
    ac.add_ellipsoid(bm, ctr, (0.145, 0.048, 0.152), u_seg=12, v_seg=8, color=COL_FUR, smooth=True, rot_mat=rot)
    # 内側（正面 -Y 側に少し浮かせた桃茶）
    ac.add_ellipsoid(bm, ctr + Vector((0.0, -0.028, 0.0)), (0.102, 0.028, 0.108), u_seg=10, v_seg=6, color=COL_EAR_IN, smooth=True, rot_mat=rot)
    return bm


def build_arm(side_sign):
    """おむすびを左右から抱える短い丸腕（肩付け根が原点）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [(0.0, 0.0, 0.0), (s * 0.01, -0.08, -0.02), (-s * 0.05, -0.14, -0.025)]
    ac.add_curved_tube(bm, pts, [0.046, 0.042, 0.036], segments=8, color=COL_FUR, smooth=True)
    ac.add_ellipsoid(bm, (-s * 0.065, -0.15, -0.025), (0.038, 0.038, 0.034), u_seg=8, v_seg=5, color=COL_PAW, smooth=True)
    return bm


def build_leg():
    """小さな丸い足（付け根原点）。"""
    bm = ac.new_bmesh()
    ac.add_ellipsoid(bm, (0.0, -0.03, -0.025), (0.055, 0.075, 0.036), u_seg=8, v_seg=6, color=COL_PAW, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.052:
            v.co.z = -0.052
    return bm


def build_tail():
    """背中の後ろでくるんと巻いたふさふさのしっぽ（付け根原点、左右にも厚みたっぷり）。"""
    bm = ac.new_bmesh()
    # 付け根 (0,0,0) から後ろへ出て、大きく上・前へくるんと 1.25 回転（後ろの上からも丸くて可愛い！）
    pts = [
        (0.0, -0.01, 0.0),
        (0.0, 0.08, 0.01),
        (0.0, 0.18, 0.05),
        (0.0, 0.24, 0.14),
        (0.0, 0.22, 0.24),
        (0.0, 0.14, 0.30),
        (0.0, 0.04, 0.28),
        (0.0, 0.02, 0.20),
        (0.0, 0.09, 0.16),
    ]
    rads = [
        (0.048, 0.048), (0.062, 0.058), (0.082, 0.076), (0.096, 0.088),
        (0.100, 0.092), (0.094, 0.086), (0.082, 0.074), (0.066, 0.060), (0.050, 0.046),
    ]
    ac.add_curved_tube(bm, pts, rads, segments=10, color=COL_CREAM, smooth=True)
    # 尻尾の外周にふさふさ毛房とげ
    spikes = [
        ((0.0, 0.26, 0.08), (0.0, 0.9, -0.3)),
        ((0.0, 0.30, 0.18), (0.0, 0.9, 0.4)),
        ((0.0, 0.22, 0.32), (0.0, 0.4, 0.9)),
        ((0.06, 0.24, 0.22), (0.6, 0.7, 0.4)),
        ((-0.06, 0.24, 0.22), (-0.6, 0.7, 0.4)),
    ]
    ac.add_tuft_spikes(bm, spikes, base_r=0.045, height=0.065, color=COL_CREAM, smooth=True, segs=4)
    return bm


def build():
    ac.reset_scene()
    parts = {
        "body": build_body(),
        "tuft_L": build_ear(+1),
        "tuft_R": build_ear(-1),
        "arm_L": build_arm(+1),
        "arm_R": build_arm(-1),
        "leg_L": build_leg(),
        "leg_R": build_leg(),
        "tail_01": build_tail(),
    }
    pivots = {
        "body": (0.0, 0.0, 0.05),
        "tuft_L": (0.16, 0.0, 0.50),
        "tuft_R": (-0.16, 0.0, 0.50),
        "arm_L": (0.18, -0.14, 0.27),
        "arm_R": (-0.18, -0.14, 0.27),
        "leg_L": (0.12, -0.02, 0.052),
        "leg_R": (-0.12, -0.02, 0.052),
        "tail_01": (0.0, 0.20, 0.14),
    }
    sockets = {
        "mouth": (0.0, -0.28, 0.37),
        "overhead": (0.0, 0.0, 0.85),
        "hit_center": (0.0, 0.0, 0.34),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(parts, pivots, {}, sockets, "kororin_mat", OUT_GLB, target_height=0.800)


if __name__ == "__main__":
    build()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND, COMPARE, "kororin")
