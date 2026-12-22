"""
ヒイタチ（hiitachi）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/hiitachi/build_hiitachi.py
  blender --background --python art/src/hiitachi/build_hiitachi.py -- --compare

仕様:
  - 発注書: art/jobs/mon_hiitachi.yaml
  - 出力先: public/models/monster/hiitachi.glb
  - 比較画像: art/concept/hiitachi/hiitachi_compare.png（--compare 指定時）
  - 単位: 1 = 1m、glTF 出力時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面・+X 左）
  - 高さ: 0.900m（足もと Z=0.000m 〜 巻き上がった尾の炎の先 Z=0.900m）
  - 部位: body, head, leg_FL, leg_FR, leg_BL, leg_BR, tail_01 -> tail_02 -> tail_03（親子階層）
  - 目印: mouth, overhead, hit_center, ground
  - 色: 頂点カラー（COLOR_0、バイト層に sRGB 値を直接記載）、材質は全部位で 1 個共用
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "hiitachi.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "hiitachi", "hiitachi_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "hiitachi", "hiitachi_compare.png")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

# パレット（発注書・三面図より）
COL_FUR = "#ea5429"
COL_FUR_DARK = "#b93329"
COL_WHITE = "#f5f5f6"
COL_FLAME_OUT = "#f57e32"
COL_FLAME_IN = "#fac862"
COL_DARK = "#451436"
COL_EYE_IRIS = "#8c2328"
COL_PURE_WHITE = "#ffffff"


def add_flame_plume(bm, points, widths, thicknesses, segments=6, outer_col=COL_FLAME_OUT, inner_col=COL_FLAME_IN):
    """厚みのあるしずく形の炎（左右方向にも十分な厚みを持たせ、後ろから見ても細くならない）。"""
    radii_out = [(t, w) for w, t in zip(widths, thicknesses)]
    ac.add_curved_tube(bm, points, radii_out, segments=segments, color=outer_col, smooth=True, cap_start=True, cap_end=True)

    if len(points) >= 3:
        in_pts = []
        in_rads = []
        n = len(points)
        for i in range(n - 1):
            p = Vector(points[i])
            if i == n - 2:
                p = Vector(points[i]).lerp(Vector(points[i + 1]), 0.42)
            in_pts.append(p)
            in_rads.append((thicknesses[i] * 1.12 + 0.003, widths[i] * 0.58))
        ac.add_curved_tube(bm, in_pts, in_rads, segments=segments, color=inner_col, smooth=True, cap_start=True, cap_end=True)


# ───────────────────────── 1. body（幅を約 1.3 倍に広げた胴＋白い胸・腹＋腰） ─────────────────────────
def build_body_mesh():
    bm = ac.new_bmesh()
    # 体長約 0.66m に対し幅を約 0.30m（体長の約 45%）へ拡幅し、後ろ・上からの存在感を確保
    sections = [
        {"pos": (0.0, 0.36, -0.01), "rx": 0.068, "rz": 0.056, "white_frac": 0.00, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.30, 0.018), "rx": 0.142, "rz": 0.118, "white_frac": 0.16, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.20, 0.036), "rx": 0.152, "rz": 0.122, "white_frac": 0.28, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.08, 0.026), "rx": 0.138, "rz": 0.106, "white_frac": 0.32, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.04, 0.012), "rx": 0.130, "rz": 0.104, "white_frac": 0.34, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.16, 0.020), "rx": 0.146, "rz": 0.122, "white_frac": 0.45, "white_dir": (0.0, -0.55, -0.85)},
        {"pos": (0.0, -0.24, 0.054), "rx": 0.148, "rz": 0.126, "white_frac": 0.50, "white_dir": (0.0, -0.82, -0.55)},
        {"pos": (0.0, -0.29, 0.106), "rx": 0.122, "rz": 0.106, "white_frac": 0.48, "white_dir": (0.0, -0.95, -0.30)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)
    return ac.finalize_bmesh(bm)


# ───────────────────────── 2. head（1.3 倍の大きさ・幅広・短く丸い鼻先・大きな目と丸耳） ─────────────────────────
def build_head_mesh():
    bm = ac.new_bmesh()
    # 原点 (0, 0, 0) = 首の付け根

    # 1. しなやかで少し太めの首（喉側 -Y が真っ白、うなじ側 +Y が朱色）
    neck_sections = [
        {"pos": (0.0, 0.012, -0.028), "rx": 0.114, "rz": 0.102, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.018, 0.052), "rx": 0.106, "rz": 0.096, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.036, 0.126), "rx": 0.112, "rz": 0.098, "white_frac": 0.44, "white_dir": (0.0, -1.0, -0.2)},
    ]
    ac.add_elliptic_loft(bm, neck_sections, segments=12, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)

    # 2. 大きく丸みのある頭蓋＋短く丸い鼻づら（約 1.3 倍、幅も 1.25 倍以上で三面図の可愛さ＆きりっと感を再現）
    head_sections = [
        {"pos": (0.0, 0.088, 0.192), "rx": 0.115, "rz": 0.104, "white_frac": 0.00, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.005, 0.212), "rx": 0.156, "rz": 0.132, "white_frac": 0.34, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.085, 0.198), "rx": 0.146, "rz": 0.118, "white_frac": 0.44, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.162, 0.175), "rx": 0.108, "rz": 0.086, "white_frac": 0.48, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.212, 0.164), "rx": 0.068, "rz": 0.056, "white_frac": 0.50, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.232, 0.162), "rx": 0.038, "rz": 0.032, "white_frac": 0.46, "white_dir": (0.0, 0.0, -1.0)},
    ]
    ac.add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)

    # 3. 大きな丸耳（後ろからもくっきり見分けられるサイズ）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(-20), 3, "Y") @ Matrix.Rotation(sx * math.radians(14), 3, "Z")
        ac.add_ellipsoid(
            bm, center=(sx * 0.122, 0.018, 0.318), radii=(0.058, 0.034, 0.062),
            u_seg=10, v_seg=7, color=COL_FUR, smooth=True, rot_mat=rot_e,
        )
        ac.add_ellipsoid(
            bm, center=(sx * 0.118, -0.008, 0.314), radii=(0.038, 0.020, 0.042),
            u_seg=8, v_seg=5, color=COL_FUR_DARK, smooth=True, rot_mat=rot_e,
        )

    # 4. 大きく鋭い目（三面図サイズへ拡大）
    for sx in (-1.0, 1.0):
        eye_rot = Matrix.Rotation(sx * math.radians(36), 3, "Z") @ Matrix.Rotation(sx * math.radians(-14), 3, "Y")
        ac.add_ellipsoid(
            bm, center=(sx * 0.106, -0.146, 0.214), radii=(0.042, 0.024, 0.033),
            u_seg=10, v_seg=6, color=COL_DARK, smooth=True, rot_mat=eye_rot,
        )
        ac.add_ellipsoid(
            bm, center=(sx * 0.116, -0.149, 0.210), radii=(0.030, 0.020, 0.023),
            u_seg=8, v_seg=5, color=COL_PURE_WHITE, smooth=True, rot_mat=eye_rot,
        )
        ac.add_ellipsoid(
            bm, center=(sx * 0.104, -0.161, 0.214), radii=(0.024, 0.019, 0.027),
            u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=eye_rot,
        )
        ac.add_ellipsoid(
            bm, center=(sx * 0.105, -0.169, 0.207), radii=(0.013, 0.011, 0.014),
            u_seg=6, v_seg=4, color=COL_EYE_IRIS, smooth=True, rot_mat=eye_rot,
        )
        ac.add_ellipsoid(
            bm, center=(sx * 0.098, -0.174, 0.226), radii=(0.009, 0.008, 0.0095),
            u_seg=6, v_seg=4, color=COL_PURE_WHITE, smooth=True, rot_mat=eye_rot,
        )

    # 5. 丸い小さな黒い鼻先
    ac.add_ellipsoid(bm, center=(0.0, -0.252, 0.172), radii=(0.024, 0.017, 0.016), u_seg=8, v_seg=5, color=COL_DARK, smooth=True)

    # 6. きりっと微笑む口線（左右）
    for sx in (-1.0, 1.0):
        m_pts = [
            (0.0, -0.244, 0.144),
            (sx * 0.034, -0.225, 0.138),
            (sx * 0.068, -0.188, 0.148),
        ]
        ac.add_curved_tube(bm, m_pts, [(0.005, 0.005)] * 3, segments=5, color=COL_DARK, smooth=True)

    return ac.finalize_bmesh(bm)


# ───────────────────────── 3. 四つ足（1 割短く、丸くふくらんだ足先） ─────────────────────────
def build_front_leg_mesh(side_sign):
    """前脚。原点は肩の付け根 (0, 0, 0)。1 割短く、足先を丸くふくらませる。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.020),
        (s * 0.006, 0.004, -0.062),
        (s * 0.008, 0.002, -0.146),
        (s * 0.006, -0.010, -0.220),
        (s * 0.006, -0.026, -0.252),
    ]
    rads = [
        (0.054, 0.060),
        (0.044, 0.048),
        (0.036, 0.039),
        (0.033, 0.036),
        (0.038, 0.046),
    ]
    ac.add_curved_tube(bm, pts, rads, segments=10, color=COL_FUR, smooth=True)
    # 丸くふっくらした足先
    ac.add_ellipsoid(bm, center=(s * 0.006, -0.044, -0.250), radii=(0.044, 0.052, 0.030), u_seg=10, v_seg=6, color=COL_FUR, smooth=True)

    for v in bm.verts:
        if v.co.z < -0.274:
            v.co.z = -0.274

    return ac.finalize_bmesh(bm)


def build_back_leg_mesh(side_sign):
    """後ろ脚。原点は腰の付け根 (0, 0, 0)。1 割短く、足先を丸くふくらませる。"""
    bm = ac.new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.020),
        (s * 0.008, 0.018, -0.068),
        (s * 0.010, 0.050, -0.148),
        (s * 0.008, 0.032, -0.228),
        (s * 0.008, 0.010, -0.262),
    ]
    rads = [
        (0.064, 0.078),
        (0.050, 0.060),
        (0.036, 0.040),
        (0.033, 0.036),
        (0.038, 0.046),
    ]
    ac.add_curved_tube(bm, pts, rads, segments=10, color=COL_FUR, smooth=True)
    ac.add_ellipsoid(bm, center=(s * 0.008, -0.010, -0.260), radii=(0.044, 0.052, 0.030), u_seg=10, v_seg=6, color=COL_FUR, smooth=True)

    for v in bm.verts:
        if v.co.z < -0.285:
            v.co.z = -0.285

    return ac.finalize_bmesh(bm)


# ───────────────────────── 4. 炎尾 3 節（左右の厚み＋左右に開く炎ひれで後ろ姿も華やかに） ─────────────────────────
def build_tail_01_mesh():
    """尾の付け根節：朱色の尾芯＋左右にも立体的に広がる炎の房。"""
    bm = ac.new_bmesh()
    core_pts = [
        (0.0, -0.02, 0.00),
        (0.0, 0.10, -0.038),
        (0.0, 0.22, -0.015),
        (0.0, 0.30, 0.068),
        (0.0, 0.30, 0.165),
    ]
    core_rads = [
        (0.046, 0.046),
        (0.038, 0.038),
        (0.036, 0.038),
        (0.038, 0.042),
        (0.040, 0.044),
    ]
    ac.add_curved_tube(bm, core_pts, core_rads, segments=8, color=COL_FUR, smooth=True)

    # 中央主炎（左右幅も十分に確保）
    add_flame_plume(
        bm,
        points=[(0.0, 0.18, -0.01), (0.0, 0.30, 0.02), (0.0, 0.39, 0.10), (0.0, 0.40, 0.17)],
        widths=[0.040, 0.058, 0.044, 0.008],
        thicknesses=[0.046, 0.062, 0.044, 0.008],
    )
    # 左右に少し外へ開く炎ひれ（後ろ・上から見て立体的な十字・房になる）
    for sx in (-1.0, 1.0):
        add_flame_plume(
            bm,
            points=[
                (sx * 0.022, 0.25, 0.04),
                (sx * 0.062, 0.34, 0.12),
                (sx * 0.072, 0.36, 0.22),
                (sx * 0.048, 0.33, 0.28),
            ],
            widths=[0.034, 0.048, 0.034, 0.007],
            thicknesses=[0.032, 0.044, 0.030, 0.007],
            segments=6,
        )

    return ac.finalize_bmesh(bm), Vector((0.0, 0.30, 0.165))


def build_tail_02_mesh():
    """尾の中節（tail_01 の子）：S 字にうねりつつ左右へねじれ・開く立体炎。"""
    bm = ac.new_bmesh()
    core_pts = [
        (0.0, 0.01, -0.01),
        (0.012, -0.04, 0.075),
        (-0.010, -0.14, 0.138),
        (0.0, -0.25, 0.192),
    ]
    core_rads = [
        (0.044, 0.044),
        (0.050, 0.048),
        (0.056, 0.054),
        (0.064, 0.060),
    ]
    ac.add_curved_tube(bm, core_pts, core_rads, segments=8, color=COL_FLAME_OUT, smooth=True)

    ac.add_curved_tube(
        bm,
        [(0.0, 0.01, -0.01), (0.0, -0.04, 0.065), (0.0, -0.10, 0.110)],
        [(0.034, 0.034), (0.028, 0.028), (0.018, 0.020)],
        segments=7, color=COL_FUR, smooth=True,
    )

    # 左右 2 方向＋中央へ開く 3 枚の炎ひれ（120 度風の立体ボリューム）
    add_flame_plume(
        bm,
        points=[(0.0, -0.02, 0.05), (0.0, -0.09, 0.14), (0.0, -0.11, 0.24), (0.0, -0.08, 0.29)],
        widths=[0.042, 0.060, 0.042, 0.008],
        thicknesses=[0.050, 0.068, 0.046, 0.008],
    )
    for sx in (-1.0, 1.0):
        add_flame_plume(
            bm,
            points=[
                (sx * 0.026, -0.10, 0.11),
                (sx * 0.074, -0.19, 0.18),
                (sx * 0.086, -0.25, 0.25),
                (sx * 0.058, -0.24, 0.30),
            ],
            widths=[0.036, 0.052, 0.036, 0.007],
            thicknesses=[0.036, 0.048, 0.032, 0.007],
            segments=6,
        )

    return ac.finalize_bmesh(bm), Vector((0.0, -0.25, 0.192))


def build_tail_03_mesh():
    """尾の先端節（tail_02 の子）：左右にもふんわり広がる立体炎の穂先。"""
    bm = ac.new_bmesh()
    # 主穂先（左右厚みを大幅に強化）
    add_flame_plume(
        bm,
        points=[
            (0.0, 0.02, -0.01),
            (0.0, -0.03, 0.08),
            (0.0, 0.02, 0.17),
            (0.0, 0.11, 0.24),
            (0.0, 0.20, 0.29),
        ],
        widths=[0.062, 0.090, 0.084, 0.052, 0.009],
        thicknesses=[0.068, 0.094, 0.082, 0.050, 0.009],
        segments=8,
    )
    # 左右の炎ウィング（後ろの上カメラから見ても華やかな炎の形）
    for sx in (-1.0, 1.0):
        add_flame_plume(
            bm,
            points=[
                (sx * 0.032, -0.01, 0.04),
                (sx * 0.082, -0.07, 0.13),
                (sx * 0.094, -0.04, 0.21),
                (sx * 0.060, 0.04, 0.25),
            ],
            widths=[0.036, 0.048, 0.034, 0.007],
            thicknesses=[0.034, 0.044, 0.030, 0.007],
            segments=6,
        )

    return ac.finalize_bmesh(bm)


def build_hiitachi():
    ac.reset_scene()

    body_bm = build_body_mesh()
    head_bm = build_head_mesh()
    leg_fl_bm = build_front_leg_mesh(+1)
    leg_fr_bm = build_front_leg_mesh(-1)
    leg_bl_bm = build_back_leg_mesh(+1)
    leg_br_bm = build_back_leg_mesh(-1)
    tail1_bm, tail2_rel = build_tail_01_mesh()
    tail2_bm, tail3_rel = build_tail_02_mesh()
    tail3_bm = build_tail_03_mesh()

    # 世界座標での各付け根位置（脚 1 割短縮＋胴幅拡幅に合わせて配置）
    world_pivots = {
        "body": Vector((0.0, 0.00, 0.305)),
        "head": Vector((0.0, -0.27, 0.395)),
        "leg_FL": Vector((0.094, -0.20, 0.274)),
        "leg_FR": Vector((-0.094, -0.20, 0.274)),
        "leg_BL": Vector((0.102, 0.21, 0.285)),
        "leg_BR": Vector((-0.102, 0.21, 0.285)),
        "tail_01": Vector((0.0, 0.35, 0.305)),
    }
    world_pivots["tail_02"] = world_pivots["tail_01"] + tail2_rel
    world_pivots["tail_03"] = world_pivots["tail_02"] + tail3_rel

    bms = {
        "body": body_bm,
        "head": head_bm,
        "leg_FL": leg_fl_bm,
        "leg_FR": leg_fr_bm,
        "leg_BL": leg_bl_bm,
        "leg_BR": leg_br_bm,
        "tail_01": tail1_bm,
        "tail_02": tail2_bm,
        "tail_03": tail3_bm,
    }
    parents = {
        "tail_02": "tail_01",
        "tail_03": "tail_02",
    }

    # 4 本の足の中心 Y を原点に合わせる
    feet_cy = 0.25 * (world_pivots["leg_FL"].y + world_pivots["leg_FR"].y + world_pivots["leg_BL"].y + world_pivots["leg_BR"].y)
    head_p = world_pivots["head"]
    body_p = world_pivots["body"]
    sockets_world = {
        "mouth": (0.0, head_p.y - 0.245, head_p.z + 0.155),
        "overhead": (0.0, feet_cy, world_pivots["tail_03"].z + 0.36),
        "hit_center": (0.0, body_p.y, body_p.z + 0.02),
        "ground": (0.0, feet_cy, 0.0),
    }

    ac.normalize_and_export(
        bms, world_pivots, parents, sockets_world,
        mat_name="hiitachi_mat",
        out_glb=OUT_GLB,
        target_height=0.900,
        hover_m=0.0,
        recenter_xy=(0.0, feet_cy),
    )


if __name__ == "__main__":
    build_hiitachi()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "hiitachi")

