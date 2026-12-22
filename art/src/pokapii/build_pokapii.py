"""
ポカピー（pokapii）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/pokapii/build_pokapii.py
  blender --background --python art/src/pokapii/build_pokapii.py -- --compare

仕様:
  - 発注書: art/jobs/mon_pokapii.yaml
  - 出力先: public/models/monster/pokapii.glb
  - サイズクラス: S（上限 3,000 tris）、高さ: 0.800m
  - 部位: body, head, tuft（head の子）, leg_FL, leg_FR, leg_BL, leg_BR
  - 目印: mouth, overhead, hit_center, ground
"""

import math
import os
import sys
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "pokapii.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "pokapii", "pokapii_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "pokapii", "pokapii_compare.png")

COL_FUR = "#da7e47"
COL_FUR_DARK = "#b55d35"
COL_SNOUT = "#9d393e"
COL_CREAM = "#edccc0"
COL_TOWEL = "#f5f7fa"
COL_TOWEL_FOLD = "#d0dae6"
COL_DARK = "#451436"
COL_WHITE = "#ffffff"


def build_body_mesh():
    bm = ac.new_bmesh()
    # ずんぐり丸いカピバラの胴体（おなか・胸クリーム色、おしりに丸いクリーム模様＋ちっちゃいしっぽ）
    sections = [
        {"pos": (0.0, 0.36, 0.01), "rx": 0.145, "rz": 0.138, "white_frac": 0.42, "white_dir": (0.0, 0.65, -0.75)},
        {"pos": (0.0, 0.25, 0.02), "rx": 0.245, "rz": 0.208, "white_frac": 0.34, "white_dir": (0.0, 0.15, -0.98)},
        {"pos": (0.0, 0.08, 0.025), "rx": 0.255, "rz": 0.215, "white_frac": 0.32, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.10, 0.018), "rx": 0.242, "rz": 0.205, "white_frac": 0.36, "white_dir": (0.0, -0.25, -0.96)},
        {"pos": (0.0, -0.24, 0.025), "rx": 0.215, "rz": 0.192, "white_frac": 0.48, "white_dir": (0.0, -0.78, -0.62)},
        {"pos": (0.0, -0.32, 0.055), "rx": 0.165, "rz": 0.155, "white_frac": 0.46, "white_dir": (0.0, -0.90, -0.42)},
    ]
    ac.add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # おしりの丸いクリーム模様パッチ（背面からも可愛く見分けられる）
    ac.add_ellipsoid(bm, (0.0, 0.388, -0.045), (0.115, 0.036, 0.095), u_seg=10, v_seg=6, color=COL_CREAM, smooth=True)
    # ちょこんとした小さな尾（しっぽはほとんどない程度）
    rot_t = Matrix.Rotation(math.radians(-30), 3, "X")
    ac.add_ellipsoid(bm, (0.0, 0.415, 0.018), (0.032, 0.028, 0.048), u_seg=8, v_seg=5, color=COL_FUR, smooth=True, rot_mat=rot_t)

    return ac.finalize_bmesh(bm)


def build_head_mesh():
    bm = ac.new_bmesh()
    # 原点 (0, 0, 0) = 首の付け根。四角ばった大きなカピバラ頭（丸みと高さを増して三面図に密着）
    head_sections = [
        {"pos": (0.0, 0.11, 0.125), "rx": 0.175, "rz": 0.172, "white_frac": 0.0},
        {"pos": (0.0, 0.00, 0.148), "rx": 0.228, "rz": 0.205, "white_frac": 0.22, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.13, 0.138), "rx": 0.214, "rz": 0.194, "white_frac": 0.20, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.24, 0.115), "rx": 0.178, "rz": 0.168, "white_frac": 0.15, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.32, 0.095), "rx": 0.135, "rz": 0.135, "white_frac": 0.0},
    ]
    ac.add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_CREAM)

    # 鼻先の赤茶パッチ（四角ばって丸い大きな鼻面）
    ac.add_ellipsoid(bm, (0.0, -0.358, 0.088), (0.112, 0.056, 0.114), u_seg=12, v_seg=8, color=COL_SNOUT, smooth=True)
    # 鼻の穴（左右）
    for sx in (-1.0, 1.0):
        ac.add_ellipsoid(bm, (sx * 0.038, -0.412, 0.132), (0.020, 0.011, 0.014), u_seg=6, v_seg=4, color=COL_DARK, smooth=True)
    # 縦線＋にっこり穏やかな口（Y/W 字）
    ac.add_curved_tube(bm, [(0.0, -0.414, 0.112), (0.0, -0.414, 0.038)], [0.0065, 0.0065], segments=5, color=COL_DARK, smooth=True)
    for sx in (-1.0, 1.0):
        ac.add_curved_tube(
            bm,
            [(0.0, -0.414, 0.038), (sx * 0.038, -0.402, 0.025), (sx * 0.072, -0.376, 0.040)],
            [0.006, 0.006, 0.0055], segments=5, color=COL_DARK, smooth=True,
        )

    # 半分とじたのんびりした大きめの目（白目＋濃い瞳＋上からかぶる橙まぶた）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(28), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.150, -0.228, 0.184), (0.062, 0.032, 0.045), u_seg=10, v_seg=6, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.146, -0.250, 0.184), (0.040, 0.024, 0.036), u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=rot_e)
        ac.add_ellipsoid(bm, (sx * 0.136, -0.266, 0.194), (0.013, 0.010, 0.013), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True, rot_mat=rot_e)
        # 上半分を覆う眠そうなまぶた（水平ライン）
        ac.add_box(bm, (sx * 0.152, -0.242, 0.214), (0.130, 0.056, 0.032), color=COL_FUR, smooth=True, rot_mat=rot_e)
        ac.add_box(bm, (sx * 0.152, -0.258, 0.198), (0.128, 0.026, 0.014), color=COL_DARK, smooth=False, rot_mat=rot_e)

    # 小さな丸い耳（左右上角）
    for sx in (-1.0, 1.0):
        rot_ear = Matrix.Rotation(sx * math.radians(-18), 3, "Y") @ Matrix.Rotation(sx * math.radians(15), 3, "Z")
        ac.add_ellipsoid(bm, (sx * 0.188, 0.032, 0.308), (0.050, 0.032, 0.060), u_seg=10, v_seg=6, color=COL_FUR, smooth=True, rot_mat=rot_ear)
        ac.add_ellipsoid(bm, (sx * 0.184, 0.008, 0.305), (0.030, 0.019, 0.039), u_seg=8, v_seg=5, color=COL_SNOUT, smooth=True, rot_mat=rot_ear)

    return ac.finalize_bmesh(bm)


def build_tuft_towel_mesh():
    """頭の上のたたんだ白い手ぬぐい（head の子、原点は底面中央）。"""
    bm = ac.new_bmesh()
    # 2 枚重ねにたたんだふっくら長方形タオル（丸みのある 2 層＋わずかな折り返し段差）
    ac.add_ellipsoid(bm, (0.0, 0.0, 0.024), (0.148, 0.102, 0.026), u_seg=12, v_seg=6, color=COL_TOWEL_FOLD, smooth=True)
    ac.add_ellipsoid(bm, (0.0, -0.004, 0.056), (0.144, 0.098, 0.028), u_seg=12, v_seg=6, color=COL_TOWEL, smooth=True)
    # 折り目ライン（横から見てたたみ目が分かる濃い縁）
    ac.add_curved_tube(
        bm,
        [(-0.125, -0.092, 0.038), (0.0, -0.098, 0.036), (0.125, -0.092, 0.038)],
        [0.006, 0.006, 0.006], segments=5, color=COL_TOWEL_FOLD, smooth=True,
    )
    return ac.finalize_bmesh(bm)


def build_leg_mesh(is_front=True):
    """短い 4 本の足（原点は付け根）。足先は少し濃い赤茶。"""
    bm = ac.new_bmesh()
    h = 0.175 if is_front else 0.185
    # 太く短い脚部
    ac.add_cone_cyl(bm, (0.0, 0.0, 0.025), (0.0, -0.006, -h + 0.052), 0.068, 0.054, segments=10, color=COL_FUR, smooth=True)
    # 濃い色の足先（丸くふっくら）
    ac.add_ellipsoid(bm, (0.0, -0.022, -h + 0.032), (0.058, 0.068, 0.038), u_seg=10, v_seg=6, color=COL_SNOUT, smooth=True)
    for v in bm.verts:
        if v.co.z < -h:
            v.co.z = -h
    return ac.finalize_bmesh(bm)


def build_pokapii():
    ac.reset_scene()
    bms = {
        "body": build_body_mesh(),
        "head": build_head_mesh(),
        "tuft": build_tuft_towel_mesh(),
        "leg_FL": build_leg_mesh(True),
        "leg_FR": build_leg_mesh(True),
        "leg_BL": build_leg_mesh(False),
        "leg_BR": build_leg_mesh(False),
    }
    pivots = {
        "body": Vector((0.0, 0.04, 0.30)),
        "head": Vector((0.0, -0.25, 0.36)),
        "tuft": Vector((0.0, -0.25, 0.700)),
        "leg_FL": Vector((0.125, -0.17, 0.175)),
        "leg_FR": Vector((-0.125, -0.17, 0.175)),
        "leg_BL": Vector((0.135, 0.22, 0.185)),
        "leg_BR": Vector((-0.135, 0.22, 0.185)),
    }
    parents = {"tuft": "head"}
    sockets_world = {
        "mouth": (0.0, -0.68, 0.42),
        "overhead": (0.0, 0.0, 0.85),
        "hit_center": (0.0, 0.0, 0.33),
        "ground": (0.0, 0.0, 0.0),
    }
    ac.normalize_and_export(
        bms, pivots, parents, sockets_world,
        mat_name="pokapii_mat",
        out_glb=OUT_GLB,
        target_height=0.800,
        hover_m=0.0,
        recenter_xy="bbox",
    )


if __name__ == "__main__":
    build_pokapii()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "pokapii")
