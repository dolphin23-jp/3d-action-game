"""
ジャリコ（jariko）を Blender でコード造形して .glb に書き出すスクリプト。
実行:
  blender --background --python art/src/jariko/build_jariko.py
  blender --background --python art/src/jariko/build_jariko.py -- --compare
"""

import math
import os
import random
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_GLB = os.path.join(ac.REPO_ROOT, "public", "models", "monster", "jariko.glb")
TURNAROUND = os.path.join(ac.REPO_ROOT, "art", "concept", "jariko", "jariko_turnaround.png")
COMPARE = os.path.join(ac.REPO_ROOT, "art", "concept", "jariko", "jariko_compare.png")

COL_STONE = "#8d9c9e"
COL_STONE_TOP = "#7e7b72"
COL_STONE_LID = "#768689"
COL_CRYSTAL = "#7ce8f0"
COL_CRYSTAL_HI = "#baf6fa"
COL_EYE_WHITE = "#f5f2e6"
COL_DARK = "#451436"


def build_body():
    bm = ac.new_bmesh()
    rng = random.Random(1001)

    # 卵形の丸い灰色の小石本体（幅広めでふっくら、足もと安定）
    import bmesh
    ret = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=12, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]

    RX, RY, RZ = 0.34, 0.30, 0.35
    for v in verts:
        p = v.co.copy()
        # 下がふっくら・上がやや丸くすぼむ可愛い卵形
        taper = 1.0 - 0.14 * max(0.0, p.z) + 0.06 * max(0.0, -p.z)
        # ほんのり石らしい有機ゆらぎ
        bump = 1.0 + 0.025 * (math.sin(p.x * 5.0 + 0.3) * math.cos(p.y * 4.5) + math.sin(p.z * 6.0) * 0.4)
        v.co = Vector((p.x * RX * taper * bump, p.y * RY * taper * bump, p.z * RZ * bump))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = True
        c = f.calc_center_median()
        # 頭頂の少し茶灰色の斑点（三面図どおり）
        if c.z > 0.27 and (c.x + 0.05) ** 2 + (c.y - 0.02) ** 2 < 0.032:
            ac.paint_faces(bm, [f], COL_STONE_TOP)
        else:
            ac.paint_faces(bm, [f], COL_STONE)

    # 足のでっぱり 2 本（body に含む。丸くふくらませる）
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.14, -0.01, -0.35), (0.082, 0.095, 0.065), u_seg=10, v_seg=6, color=COL_STONE, smooth=True)
    # 足裏をフラットに
    for v in bm.verts:
        if v.co.z < -0.40:
            v.co.z = -0.40

    def front_y(x, z):
        taper = 1.0 - 0.14 * max(0.0, z / RZ) + 0.06 * max(0.0, -z / RZ)
        rx = RX * taper
        ry = RY * taper
        t = 1.0 - (x / rx) ** 2 - (z / RZ) ** 2
        return -ry * math.sqrt(max(0.05, t))

    # 眠そうな半開きの大きな目（迷ったら大きめ！）
    for sx in (-1.0, 1.0):
        ex, ez = sx * 0.115, 0.025
        ey = front_y(ex, ez) - 0.008
        # 白目（下半分）
        ac.add_ellipsoid(bm, (ex, ey, ez - 0.006), (0.066, 0.022, 0.048), u_seg=12, v_seg=7, color=COL_EYE_WHITE, smooth=True)
        # 濃い黒瞳
        ac.add_ellipsoid(bm, (ex, ey - 0.014, ez - 0.008), (0.038, 0.016, 0.028), u_seg=10, v_seg=6, color=COL_DARK, smooth=True)
        # 上まぶた（眠そうに半分覆う）
        ac.add_ellipsoid(bm, (ex, ey - 0.006, ez + 0.022), (0.072, 0.026, 0.034), u_seg=12, v_seg=6, color=COL_STONE_LID, smooth=True)
        # まぶたの濃い境界線
        lid_pts = [
            (ex - 0.066, ey - 0.020, ez + 0.003),
            (ex, ey - 0.028, ez + 0.001),
            (ex + 0.066, ey - 0.020, ez + 0.003),
        ]
        ac.add_curved_tube(bm, lid_pts, [0.007, 0.008, 0.007], segments=5, color=COL_DARK, smooth=True)

    # 小さなにっこり口
    m_pts = [
        (-0.045, front_y(-0.045, -0.065) - 0.008, -0.062),
        (0.0, front_y(0.0, -0.075) - 0.010, -0.074),
        (0.045, front_y(0.045, -0.065) - 0.008, -0.062),
    ]
    ac.add_curved_tube(bm, m_pts, [0.006, 0.007, 0.006], segments=5, color=COL_DARK, smooth=True)

    # 水色の小さな結晶のつぶ（正面・側面・背面に立体配置。後ろの上からも輝く！）
    crystals = [
        # (dir_vec, length, radius, color)
        ((-0.24, -0.82, 0.52), 0.065, 0.032, COL_CRYSTAL),
        ((0.58, -0.68, 0.45), 0.075, 0.036, COL_CRYSTAL_HI),
        ((-0.72, -0.62, -0.25), 0.070, 0.035, COL_CRYSTAL),
        ((0.46, -0.78, -0.45), 0.062, 0.030, COL_CRYSTAL),
        ((0.68, -0.52, -0.52), 0.068, 0.034, COL_CRYSTAL_HI),
        ((-0.55, -0.60, -0.58), 0.055, 0.026, COL_CRYSTAL),
        # 側面・背面（後ろの上から見て一目でジャリコと分かる配置）
        ((0.85, 0.25, 0.48), 0.078, 0.038, COL_CRYSTAL_HI),
        ((-0.78, 0.48, 0.12), 0.075, 0.036, COL_CRYSTAL),
        ((0.48, 0.78, 0.46), 0.082, 0.040, COL_CRYSTAL_HI),
        ((-0.42, 0.76, -0.48), 0.070, 0.034, COL_CRYSTAL),
        ((0.12, 0.88, 0.22), 0.065, 0.032, COL_CRYSTAL),
    ]
    for dvec, clen, crad, col in crystals:
        d = Vector(dvec).normalized()
        taper = 1.0 - 0.14 * max(0.0, d.z) + 0.06 * max(0.0, -d.z)
        surf_p = Vector((d.x * RX * taper * 0.94, d.y * RY * taper * 0.94, d.z * RZ * 0.94))
        ac.add_crystal_prism(bm, surf_p, d, clen, crad, color=col, smooth=False)

    return bm


def build_arm(side_sign):
    """ずんぐり短い丸い小石の腕（原点は体との付け根）。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.0),
        (s * 0.065, -0.010, -0.040),
        (s * 0.125, -0.015, -0.088),
    ]
    rads = [(0.060, 0.062), (0.056, 0.058), (0.044, 0.044)]
    ac.add_curved_tube(bm, pts, rads, segments=8, color=COL_STONE, smooth=True)
    return bm


def build():
    ac.reset_scene()
    parts = {
        "body": build_body(),
        "arm_L": build_arm(+1),
        "arm_R": build_arm(-1),
    }
    pivots = {
        "body": (0.0, 0.0, 0.40),
        "arm_L": (0.31, -0.01, 0.37),
        "arm_R": (-0.31, -0.01, 0.37),
    }
    sockets = {
        "mouth": (0.0, -0.34, 0.33),
        "overhead": (0.0, 0.0, 0.84),
        "hit_center": (0.0, 0.0, 0.40),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(parts, pivots, {}, sockets, "jariko_mat", OUT_GLB, target_height=0.800)


if __name__ == "__main__":
    build()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND, COMPARE, "jariko")
