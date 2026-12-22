"""
みならいトレーナー（chr_trainer_boy）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/chr_trainer_boy/build_chr_trainer_boy.py
  blender --background --python art/src/chr_trainer_boy/build_chr_trainer_boy.py -- --compare

仕様:
  - 発注書: art/jobs/chr_trainer_boy.yaml
  - 出力先: public/models/character/chr_trainer_boy.glb
  - 三角形上限: 3,000 tris、高さ: 1.400m（約 3 頭身）
  - 部位: body, head, arm_L, arm_R, leg_L, leg_R
  - 目印: overhead, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "character", "chr_trainer_boy.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "chr_trainer_boy", "chr_trainer_boy_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "chr_trainer_boy", "chr_trainer_boy_compare.png")

COL_HAIR = "#24252c"
COL_SKIN = "#f2c9a0"
COL_CHEEK = "#f09b92"
COL_SHIRT = "#3f9a4a"
COL_SHIRT_DARK = "#2d7537"
COL_SHORTS = "#3a5fa8"
COL_SHOE = "#f0f0f0"
COL_SOLE = "#b5bcc8"
COL_EYE = "#1e1a22"
COL_MOUTH = "#d95f6a"
COL_WHITE = "#ffffff"


def build_body_mesh():
    """緑の半そでシャツ＋青い半ズボンの腰。"""
    bm = ac.new_bmesh()
    # 青い半ズボン（骨盤部）
    ac.add_ellipsoid(bm, (0.0, 0.0, -0.140), (0.145, 0.112, 0.088), u_seg=12, v_seg=7, color=COL_SHORTS, smooth=True)
    # 緑の T シャツ胴体
    shirt_sections = [
        {"pos": (0.0, 0.0, -0.095), "rx": 0.155, "rz": 0.118},
        {"pos": (0.0, 0.0, 0.050), "rx": 0.148, "rz": 0.112},
        {"pos": (0.0, 0.0, 0.195), "rx": 0.142, "rz": 0.105},
        {"pos": (0.0, 0.0, 0.250), "rx": 0.098, "rz": 0.082},
    ]
    ac.add_elliptic_loft(bm, shirt_sections, segments=12, smooth=True, top_color=COL_SHIRT)
    # 首元リブ
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.252), (0.092, 0.086, 0.024), u_seg=10, v_seg=5, color=COL_SHIRT_DARK, smooth=True)
    return ac.finalize_bmesh(bm)


def build_head_mesh():
    """つんつんした短い黒髪＋明るい笑顔の顔（鼻なし・薄い板の目まゆ口）。"""
    bm = ac.new_bmesh()
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.02), (0.0, 0.0, 0.06), 0.054, 0.050, segments=8, color=COL_SKIN, smooth=True)
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.228), (0.205, 0.196, 0.198), u_seg=14, v_seg=10, color=COL_SKIN, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.205, 0.01, 0.205), (0.032, 0.028, 0.044), u_seg=8, v_seg=5, color=COL_SKIN, smooth=True)

    # 顔パーツ（2〜5mm 浮かせた薄い板、鼻なし）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(14), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.075, -0.188, 0.220), (0.034, 0.010, 0.044), u_seg=10, v_seg=6, color=COL_EYE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.066, -0.196, 0.235), (0.011, 0.006, 0.013), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_box(bm, (sx * 0.076, -0.188, 0.280), (0.056, 0.010, 0.014), color=COL_HAIR, smooth=False, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.122, -0.168, 0.178), (0.028, 0.008, 0.016), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True, rot_mat=rot_e)

    # 明るく大きく笑った口（D 字型のピンクの口）
    ac.add_ellipsoid(bm, (0.0, -0.190, 0.136), (0.046, 0.012, 0.030), u_seg=10, v_seg=6, color=COL_MOUTH, smooth=True)
    ac.add_box(bm, (0.0, -0.194, 0.156), (0.088, 0.012, 0.012), color=COL_EYE, smooth=False)

    # つんつんした短い黒髪（ヘルメットベース＋自然な流れの短めつんつん毛束）
    ac.add_ellipsoid(bm, (0.0, 0.028, 0.278), (0.232, 0.222, 0.205), u_seg=14, v_seg=10, color=COL_HAIR, smooth=True)
    spikes = [
        # 前髪
        ((0.0, -0.165, 0.345), (0.0, -0.40, -0.92)),
        ((-0.075, -0.155, 0.345), (-0.25, -0.35, -0.90)),
        ((0.075, -0.155, 0.345), (0.25, -0.35, -0.90)),
        ((-0.148, -0.115, 0.325), (-0.48, -0.30, -0.82)),
        ((0.148, -0.115, 0.325), (0.48, -0.30, -0.82)),
        # 頭頂＆サイド＆後頭部の元気な流れ毛束（とげとげしすぎない自然な長さ）
        ((0.03, 0.02, 0.455), (0.25, 0.45, 0.85)),
        ((-0.09, -0.02, 0.440), (-0.55, 0.25, 0.78)),
        ((0.12, -0.01, 0.430), (0.65, 0.25, 0.72)),
        ((-0.195, 0.02, 0.345), (-0.88, 0.20, 0.25)),
        ((0.195, 0.02, 0.345), (0.88, 0.20, 0.25)),
        ((-0.215, 0.04, 0.245), (-0.85, 0.25, -0.45)),
        ((0.215, 0.04, 0.245), (0.85, 0.25, -0.45)),
        ((0.0, 0.17, 0.395), (0.0, 0.78, 0.58)),
        ((-0.12, 0.18, 0.315), (-0.45, 0.82, 0.18)),
        ((0.12, 0.18, 0.315), (0.45, 0.82, 0.18)),
        ((0.0, 0.21, 0.215), (0.0, 0.75, -0.65)),
    ]
    ac.add_tuft_spikes(bm, spikes, base_r=0.068, height=0.068, color=COL_HAIR, smooth=True, segs=5)

    return ac.finalize_bmesh(bm)


def build_arm_mesh(side_sign):
    """緑の半そで＋肌色の腕と手（肩が原点、少し外へ開いて下ろす）。"""
    bm = ac.new_bmesh()
    s = side_sign
    # 緑の半そで
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.015), (s * 0.062, 0.0, -0.115), 0.065, 0.062, segments=10, color=COL_SHIRT, smooth=True)
    # 肌色の前腕＋丸い手
    ac.add_cone_cyl(bm, (s * 0.056, 0.0, -0.105), (s * 0.115, 0.0, -0.245), 0.044, 0.038, segments=8, color=COL_SKIN, smooth=True)
    ac.add_ellipsoid(bm, (s * 0.126, -0.004, -0.280), (0.042, 0.036, 0.046), u_seg=10, v_seg=6, color=COL_SKIN, smooth=True)
    return ac.finalize_bmesh(bm)


def build_leg_mesh(side_sign):
    """青い半ズボン脚＋肌色のすね＋白い運動靴（股の付け根が原点）。"""
    bm = ac.new_bmesh()
    # 青い半ズボン裾
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.02), (0.0, 0.0, -0.135), 0.070, 0.076, segments=10, color=COL_SHORTS, smooth=True)
    # 肌色のすね
    ac.add_cone_cyl(bm, (0.0, 0.0, -0.125), (0.0, 0.0, -0.285), 0.050, 0.045, segments=8, color=COL_SKIN, smooth=True)
    # 白い運動靴＋うす灰色の靴底
    ac.add_ellipsoid(bm, (0.0, -0.038, -0.320), (0.062, 0.095, 0.046), u_seg=10, v_seg=6, color=COL_SHOE, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.038, -0.358), (0.064, 0.098, 0.020), u_seg=10, v_seg=5, color=COL_SOLE, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.370:
            v.co.z = -0.370
    return ac.finalize_bmesh(bm)


def build_chr_trainer_boy():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "arm_L": build_arm_mesh(+1),
        "arm_R": build_arm_mesh(-1),
        "leg_L": build_leg_mesh(+1),
        "leg_R": build_leg_mesh(-1),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.535)),
        "head": Vector((0.0, 0.0, 0.775)),
        "arm_L": Vector((0.145, 0.0, 0.715)),
        "arm_R": Vector((-0.145, 0.0, 0.715)),
        "leg_L": Vector((0.086, 0.0, 0.370)),
        "leg_R": Vector((-0.086, 0.0, 0.370)),
    }
    sockets_world = {
        "overhead": (0.0, 0.0, 1.42),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="chr_trainer_boy_mat",
        out_glb=OUT_GLB,
        target_height=1.400,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


if __name__ == "__main__":
    build_chr_trainer_boy()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "chr_trainer_boy")
