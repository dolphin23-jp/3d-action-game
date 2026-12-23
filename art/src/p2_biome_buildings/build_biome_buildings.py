"""
P2 展開（雪山・港/海辺・聖域/高地・洞窟バイオーム）用の建物 6 棟を Blender 4.0.2 で生成するスクリプト。
前作（Samplegame）の建物シート（sheet_b2 / b3 / b5 / b7）の意匠・配色を 3D トゥーン調で忠実に立体化する。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p2_biome_buildings/build_biome_buildings.py

出力（public/models/building/）:
  - bld_hut_snow.glb     (雪山の山小屋)
  - bld_lighthouse.glb   (港の赤白灯台)
  - bld_harbor.glb       (港の倉庫・連絡船事務所)
  - bld_trial_hall.glb   (大試練場)
  - bld_tower.glb        (三層の聖塔)
  - bld_cave_mouth.glb   (苔むした洞窟入口)
  - art/concept/p2_biome_buildings/p2_biome_buildings_preview.png
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "p1_buildings")))
import art_common as ac
import build_buildings as bb

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "building")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p2_biome_buildings", "p2_biome_buildings_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=12, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                                radius1=r_bot, radius2=r_top, depth=height)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    for v in verts:
        p = v.co.copy()
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    ac.paint_faces(bm, faces, color)
    return verts, faces


def export_bld(name, bm):
    return bb.export_building(name, bm, os.path.join(OUT_DIR, f"{name}.glb"))


# =========================================================================
# 1) bld_hut_snow: 雪山の山小屋（sheet_b2 右: 厚い雪屋根・つらら・暖色窓）
# =========================================================================
def build_hut_snow():
    bm = ac.new_bmesh()
    W, D, H = 4.8, 4.4, 3.0
    # 石基礎＋雪だまり
    ac.add_box(bm, (0, 0, 0.26), (W + 0.16, D + 0.16, 0.52), color="#82868e")
    ac.add_box(bm, (0, 0, 0.52 + (H - 0.52) * 0.5), (W, D, H - 0.52), color="#8c5a32")
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * (W * 0.5 - 0.10), sy * (D * 0.5 - 0.10), 1.78), (0.34, 0.34, 2.60), color="#684122")

    # 厚い雪に覆われた切妻屋根（白＋うす青影の雪段）
    bb.add_prism_roof(bm, 0, 0, H, W, D, ridge_h=2.15, overhang_x=0.52, overhang_y=0.46,
                      thickness=0.34, roof_col="#f4f8ff", roof_dark="#d6e4f6", trim_col="#a87242", ridge_col="#ffffff")
    # 軒先から垂れる氷柱（つらら）
    yf = -D * 0.5
    for ix in (-2.5, -1.8, -1.1, 1.1, 1.8, 2.5):
        h_ic = 0.42 if abs(ix) > 2.0 else 0.30
        add_cyl(bm, (ix, yf - 0.44, H - 0.16 - h_ic * 0.5), 0.01, 0.09, h_ic, segs=6, color="#bce6ff")
    # 雪を被った石煙突
    bb.add_chimney(bm, 1.35, 0.55, H + 0.85, H + 2.45, col="#848286", cap_col="#f4f8ff")
    ac.add_ellipsoid(bm, (1.35, 0.55, H + 2.60), (0.46, 0.46, 0.16), u_seg=8, v_seg=5, color="#ffffff", smooth=False)

    # 妻壁木骨
    ac.add_box(bm, (0, yf - 0.04, H + 0.80), (0.18, 0.12, 1.45), color="#684122")
    ac.add_box(bm, (-0.62, yf - 0.04, H + 0.52), (0.15, 0.12, 0.96), color="#684122",
               rot_mat=Matrix.Rotation(math.radians(-35), 4, "Y"))
    ac.add_box(bm, (0.62, yf - 0.04, H + 0.52), (0.15, 0.12, 0.96), color="#684122",
               rot_mat=Matrix.Rotation(math.radians(35), 4, "Y"))

    # 木製ドア＋雪付き石段
    ac.add_box(bm, (0, yf - 0.05, 1.32), (1.16, 0.14, 1.72), color="#5e3a1e")
    ac.add_box(bm, (0, yf - 0.09, 1.28), (0.94, 0.08, 1.56), color="#9e6a3c")
    ac.add_box(bm, (0, yf - 0.14, 1.52), (0.90, 0.04, 0.10), color="#3c4048")
    ac.add_box(bm, (0, yf - 0.14, 0.92), (0.90, 0.04, 0.10), color="#3c4048")
    bb.add_stone_steps(bm, 0, yf, 1.45, n_steps=2, step_h=0.16, step_d=0.28, col="#eef4fc", col_dark="#a8b0bc")

    # 暖かく光る黄色窓＋雪の積もった窓台
    for sx in (-1, 1):
        bb.add_window(bm, (sx * 1.52, yf, 1.62), 0.78, 0.82, frame_col="#5e3a1e", glass_col="#ffdc72", cross=True)
        ac.add_ellipsoid(bm, (sx * 1.52, yf - 0.14, 1.14), (0.50, 0.14, 0.11), u_seg=8, v_seg=5, color="#f4f8ff", smooth=False)
    for sx, face in ((-1, "-X"), (1, "+X")):
        bb.add_window(bm, (sx * W * 0.5, 0.0, 1.65), 0.88, 0.82, frame_col="#5e3a1e", glass_col="#ffdc72", facing=face)
    bb.add_window(bm, (0.0, D * 0.5, 1.65), 0.96, 0.82, frame_col="#5e3a1e", glass_col="#ffdc72", facing="+Y")

    return export_bld("bld_hut_snow", bm)


# =========================================================================
# 2) bld_lighthouse: 港の赤白灯台（sheet_b5 右: 赤白縞円筒・灯室・バルコニー）
# =========================================================================
def build_lighthouse():
    bm = ac.new_bmesh()
    # 石基礎
    add_cyl(bm, (0, 0, 0.45), 1.92, 1.84, 0.90, segs=16, color="#928e88")
    # 5 段の赤白ストライプ円錐台（高さ 0.90..7.40m）
    bands = [
        (0.90, 2.20, 1.76, 1.62, "#f4f0e6"),
        (2.20, 3.50, 1.62, 1.48, "#d44234"),
        (3.50, 4.80, 1.48, 1.35, "#f4f0e6"),
        (4.80, 6.10, 1.35, 1.24, "#d44234"),
        (6.10, 7.40, 1.24, 1.14, "#f4f0e6"),
    ]
    for z0, z1, r0, r1, col in bands:
        add_cyl(bm, (0, 0, 0.5 * (z0 + z1)), r0, r1, z1 - z0 + 0.02, segs=16, color=col)

    # 正面（-Y）木製アーチ扉＋階段
    ac.add_box(bm, (0, -1.66, 1.56), (1.12, 0.28, 1.48), color="#d8d2c6")
    ac.add_box(bm, (0, -1.76, 1.52), (0.86, 0.14, 1.32), color="#8c5a32")
    ac.add_box(bm, (0, -1.82, 1.80), (0.80, 0.05, 0.08), color="#3a3e46")
    ac.add_box(bm, (0, -1.82, 1.22), (0.80, 0.05, 0.08), color="#3a3e46")
    bb.add_stone_steps(bm, 0, -1.82, 1.35, n_steps=2, step_h=0.22, step_d=0.32, col="#cfc8bc", col_dark="#9a948c")

    # 3 段の縦並び小窓（正面 -Y）
    for wz, wr in ((3.20, 1.54), (4.85, 1.38), (6.45, 1.22)):
        ac.add_box(bm, (0, -wr, wz), (0.62, 0.18, 0.78), color="#d8d2c6")
        ac.add_box(bm, (0, -wr - 0.06, wz), (0.44, 0.10, 0.60), color="#68bcf0")

    # バルコニー石台座＋暗灰の鉄柵
    add_cyl(bm, (0, 0, 7.62), 1.18, 1.52, 0.44, segs=16, color="#c8c2b6")
    add_cyl(bm, (0, 0, 7.90), 1.56, 1.56, 0.14, segs=16, color="#d8d2c6")
    # 鉄手すり（12 本柱＋リング）
    for k in range(12):
        a = 2.0 * math.pi * k / 12.0
        px, py = math.cos(a) * 1.46, math.sin(a) * 1.46
        ac.add_box(bm, (px, py, 8.30), (0.08, 0.08, 0.68), color="#383e48")
    for k in range(12):
        a0 = 2.0 * math.pi * k / 12.0
        a1 = 2.0 * math.pi * (k + 1) / 12.0
        mx, my = (math.cos(a0) + math.cos(a1)) * 0.73, (math.sin(a0) + math.sin(a1)) * 0.73
        seg = 2.0 * 1.46 * math.sin(math.pi / 12.0) + 0.04
        rot = Matrix.Rotation(0.5 * (a0 + a1) + math.pi * 0.5, 4, "Z")
        ac.add_box(bm, (mx, my, 8.62), (seg, 0.08, 0.08), color="#383e48", rot_mat=rot)

    # 灯室（光る金色ガラス＋黒い縦枠）＋赤い円錐屋根＋黒玉フィニアル
    add_cyl(bm, (0, 0, 8.62), 0.96, 0.96, 1.32, segs=12, color="#ffe070")
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0
        ac.add_box(bm, (math.cos(a) * 0.98, math.sin(a) * 0.98, 8.62), (0.10, 0.10, 1.36), color="#323842")
    add_cyl(bm, (0, 0, 9.34), 1.18, 1.18, 0.14, segs=12, color="#323842")
    add_cyl(bm, (0, 0, 9.88), 1.24, 0.16, 0.98, segs=12, color="#d44234")
    ac.add_ellipsoid(bm, (0, 0, 10.52), (0.22, 0.22, 0.24), u_seg=8, v_seg=6, color="#323842", smooth=False)

    return export_bld("bld_lighthouse", bm)


# =========================================================================
# 3) bld_harbor: 港の倉庫・連絡船事務所（sheet_b5 左: 青灰壁・赤屋根・シャッター・浮き輪）
# =========================================================================
def build_harbor():
    bm = ac.new_bmesh()
    W, D, H = 7.8, 4.6, 3.2
    # 石基礎
    ac.add_box(bm, (0, 0, 0.24), (W + 0.16, D + 0.16, 0.48), color="#8c8882")
    # 青灰の波板倉庫本体
    ac.add_box(bm, (0, 0, 0.48 + (H - 0.48) * 0.5), (W, D, H - 0.48), color="#68849e")
    # 縦リブ装飾
    for rx in (-3.6, -2.6, -1.5, 1.5, 2.6, 3.6):
        ac.add_box(bm, (rx, -D * 0.5 - 0.02, 1.84), (0.10, 0.06, 2.70), color="#567088")

    # 赤い大屋根（横向き切妻・中央に正面小切妻）
    hw, hd, rh = W * 0.5 + 0.36, D * 0.5 + 0.36, 1.85
    # 主屋根（Y 方向に前後へ傾斜）
    for side in (-1.0, 1.0):
        rot = Matrix.Rotation(math.radians(-side * 38), 4, "X")
        ac.add_box(bm, (0, side * hd * 0.52, H + rh * 0.48), (hw * 2.0, math.hypot(hd, rh) + 0.18, 0.22),
                   color="#d84e3c", rot_mat=rot)
    ac.add_box(bm, (0, 0, H + rh + 0.06), (hw * 2.0 + 0.10, 0.34, 0.24), color="#b83c2c")
    # 左右の妻三角
    for sx in (-1, 1):
        gx = sx * (W * 0.5 - 0.04)
        v1 = bm.verts.new((gx, -D * 0.49, H))
        v2 = bm.verts.new((gx,  D * 0.49, H))
        v3 = bm.verts.new((gx, 0, H + rh))
        v4 = bm.verts.new((gx - sx * 0.12, -D * 0.49, H))
        v5 = bm.verts.new((gx - sx * 0.12,  D * 0.49, H))
        v6 = bm.verts.new((gx - sx * 0.12, 0, H + rh))
        gf = [bm.faces.new((v1, v2, v3)), bm.faces.new((v5, v4, v6)),
              bm.faces.new((v1, v3, v6, v4)), bm.faces.new((v2, v5, v6, v3))]
        bmesh.ops.recalc_face_normals(bm, faces=gf)
        ac.paint_faces(bm, gf, "#68849e")
    # 屋根の換気ボックス 3 基
    for vx in (-2.2, 0.0, 2.2):
        ac.add_box(bm, (vx, -0.85, H + 1.15), (0.76, 0.64, 0.52), color="#cfc8bc")

    yf = -D * 0.5
    # 左: 巻き上げシャッター＋トラ模様バンパー
    ac.add_box(bm, (-2.40, yf - 0.05, 1.48), (2.20, 0.14, 1.98), color="#4a5460")
    for si in range(7):
        ac.add_box(bm, (-2.40, yf - 0.10, 0.62 + si * 0.26), (1.96, 0.08, 0.18),
                   color="#cfd4dc" if si % 2 == 0 else "#b4bcc6")
    for bx in (-3.48, -1.32):
        ac.add_box(bm, (bx, yf - 0.14, 0.92), (0.18, 0.16, 0.90), color="#f0bc2e")

    # 中央右寄り: 連絡船事務所のガラス両開き扉＋赤庇＋船の看板
    ox = 0.70
    ac.add_box(bm, (ox, yf - 0.05, 1.38), (1.66, 0.12, 1.78), color="#4a586b")
    ac.add_box(bm, (ox - 0.38, yf - 0.10, 1.36), (0.68, 0.06, 1.60), color="#74ccf8")
    ac.add_box(bm, (ox + 0.38, yf - 0.10, 1.36), (0.68, 0.06, 1.60), color="#74ccf8")
    ac.add_box(bm, (ox, yf - 0.34, 2.38), (1.96, 0.64, 0.22), color="#d84e3c")
    bb.add_stone_steps(bm, ox, yf, 1.78, n_steps=2, step_h=0.16, step_d=0.28, col="#dad4c8", col_dark="#b2aca2")
    # 船マークの白看板
    ac.add_box(bm, (ox, yf - 0.10, 3.06), (1.76, 0.12, 0.82), color="#f4f0e4")
    ac.add_box(bm, (ox, yf - 0.16, 2.98), (0.96, 0.06, 0.24), color="#2c66a4")
    ac.add_box(bm, (ox, yf - 0.16, 3.20), (0.58, 0.06, 0.22), color="#2c66a4")

    # 事務所の両側窓＋花箱
    bb.add_window(bm, (-0.65, yf, 1.68), 0.78, 0.78, frame_col="#6e482b", glass_col="#68bcf0", cross=True, flower_box=True)
    bb.add_window(bm, (2.05, yf, 1.68), 0.78, 0.78, frame_col="#6e482b", glass_col="#68bcf0", cross=True, flower_box=True)

    # 右端のオレンジ＆白救命浮き輪
    lx, lz = 3.20, 1.90
    for k in range(8):
        a = 2.0 * math.pi * k / 8.0
        col = "#ee6432" if k % 2 == 0 else "#f6f2e8"
        ac.add_ellipsoid(bm, (lx + math.cos(a) * 0.38, yf - 0.12, lz + math.sin(a) * 0.38),
                         (0.16, 0.12, 0.16), u_seg=7, v_seg=5, color=col, smooth=False)

    # 背面窓
    for bx in (-2.2, 0.0, 2.2):
        bb.add_window(bm, (bx, D * 0.5, 1.75), 1.10, 0.84, frame_col="#4a586b", glass_col="#68bcf0", facing="+Y")

    return export_bld("bld_harbor", bm)


# =========================================================================
# 4) bld_trial_hall: 大試練場（sheet_b3 左: 白石柱・ロイヤルブルー屋根・金の翼紋章）
# =========================================================================
def build_trial_hall():
    bm = ac.new_bmesh()
    W, D, H = 7.4, 5.2, 3.6
    # 石基壇
    ac.add_box(bm, (0, 0, 0.30), (W + 0.26, D + 0.26, 0.60), color="#929094")
    # 白石壁
    ac.add_box(bm, (0, 0, 0.60 + (H - 0.60) * 0.5), (W, D, H - 0.60), color="#f2efe8")
    # 上部コーニス帯
    ac.add_box(bm, (0, 0, H + 0.10), (W + 0.32, D + 0.32, 0.28), color="#e2ded4")

    # 正面の 4 本の白石円柱＋金の柱頭＆台座
    yf = -D * 0.5
    for cx in (-3.35, -1.35, 1.35, 3.35):
        add_cyl(bm, (cx, yf - 0.16, 2.08), 0.28, 0.26, 2.84, segs=10, color="#ece8df")
        add_cyl(bm, (cx, yf - 0.16, 0.72), 0.36, 0.32, 0.26, segs=10, color="#e8b83c")
        add_cyl(bm, (cx, yf - 0.16, 3.44), 0.32, 0.40, 0.28, segs=10, color="#e8b83c")

    # ロイヤルブルー大屋根（横切妻）＋両端の金玉フィニアル
    hw, hd, rh = W * 0.5 + 0.45, D * 0.5 + 0.42, 2.05
    for side in (-1.0, 1.0):
        rot = Matrix.Rotation(math.radians(-side * 36), 4, "X")
        ac.add_box(bm, (0, side * hd * 0.52, H + 0.22 + rh * 0.48), (hw * 2.0, math.hypot(hd, rh) + 0.18, 0.24),
                   color="#2c5ec4", rot_mat=rot)
    ac.add_box(bm, (0, 0, H + 0.28 + rh), (hw * 2.0 + 0.12, 0.38, 0.28), color="#4278e0")
    for sx in (-1, 1):
        ac.add_box(bm, (sx * (W * 0.5 - 0.45), yf - 0.08, H + 1.48), (0.48, 0.48, 0.36), color="#e8b83c")
        ac.add_ellipsoid(bm, (sx * (W * 0.5 - 0.45), yf - 0.08, H + 1.84), (0.24, 0.24, 0.24), u_seg=8, v_seg=6, color="#f4c848", smooth=False)

    # 正面ペディメント（三角破風＋金縁＋丸い交差剣と金の翼エンブレム）
    pw = 4.6
    v1 = bm.verts.new((-pw * 0.5, yf - 0.24, H + 0.20))
    v2 = bm.verts.new(( pw * 0.5, yf - 0.24, H + 0.20))
    v3 = bm.verts.new(( 0.0,      yf - 0.24, H + 1.55))
    v4 = bm.verts.new((-pw * 0.5, yf + 0.20, H + 0.20))
    v5 = bm.verts.new(( pw * 0.5, yf + 0.20, H + 0.20))
    v6 = bm.verts.new(( 0.0,      yf + 0.20, H + 1.55))
    pf = [bm.faces.new((v1, v2, v3)), bm.faces.new((v5, v4, v6)),
          bm.faces.new((v1, v3, v6, v4)), bm.faces.new((v2, v5, v6, v3))]
    bmesh.ops.recalc_face_normals(bm, faces=pf)
    ac.paint_faces(bm, pf, "#f2efe8")
    # 金の破風枠＆中央翼紋章
    for side in (-1.0, 1.0):
        rot = Matrix.Rotation(math.radians(-side * 30), 4, "Y")
        ac.add_box(bm, (side * 1.20, yf - 0.30, H + 0.90), (2.68, 0.18, 0.20), color="#e8b83c", rot_mat=rot)
    ac.add_ellipsoid(bm, (0, yf - 0.34, H + 0.68), (0.64, 0.14, 0.64), u_seg=12, v_seg=6, color="#e8b83c", smooth=False)
    ac.add_ellipsoid(bm, (0, yf - 0.39, H + 0.68), (0.50, 0.10, 0.50), u_seg=12, v_seg=6, color="#2c5ec4", smooth=False)
    # 交差剣＋左右の翼
    for sgn in (-1, 1):
        ac.add_box(bm, (0, yf - 0.45, H + 0.68), (0.12, 0.06, 0.68), color="#faf6e8",
                   rot_mat=Matrix.Rotation(math.radians(sgn * 42), 4, "Y"))
        ac.add_ellipsoid(bm, (sgn * 0.98, yf - 0.34, H + 0.80), (0.54, 0.10, 0.26), u_seg=8, v_seg=5, color="#f4c848", smooth=False,
                         rot_mat=Matrix.Rotation(math.radians(-sgn * 22), 4, "Y"))

    # 中央アーチ木製両開き扉＋金ノッカー＋階段
    ac.add_box(bm, (0, yf - 0.06, 1.62), (2.10, 0.16, 2.08), color="#e8b83c")
    ac.add_box(bm, (-0.48, yf - 0.12, 1.58), (0.88, 0.10, 1.88), color="#8c5a30")
    ac.add_box(bm, ( 0.48, yf - 0.12, 1.58), (0.88, 0.10, 1.88), color="#8c5a30")
    for sx in (-0.28, 0.28):
        ac.add_ellipsoid(bm, (sx, yf - 0.19, 1.54), (0.12, 0.06, 0.12), u_seg=7, v_seg=5, color="#f4c848", smooth=False)
    bb.add_stone_steps(bm, 0, yf, 2.30, n_steps=3, step_h=0.18, step_d=0.30, col="#e4e0d6", col_dark="#b8b4aa")

    # 左右窓＋花箱
    for sx in (-1, 1):
        bb.add_window(bm, (sx * 2.35, yf, 1.88), 0.92, 1.15, frame_col="#e8b83c", glass_col="#4a94f0",
                      cross=True, flower_box=True, flower_col="#ffa066", leaf_col="#4ea843")
    for sx, face in ((-1, "-X"), (1, "+X")):
        bb.add_window(bm, (sx * W * 0.5, 0.0, 1.95), 1.10, 1.10, frame_col="#e8b83c", glass_col="#4a94f0", facing=face)
    for bx in (-1.8, 1.8):
        bb.add_window(bm, (bx, D * 0.5, 1.95), 1.10, 1.10, frame_col="#e8b83c", glass_col="#4a94f0", facing="+Y")

    return export_bld("bld_trial_hall", bm)


# =========================================================================
# 5) bld_tower: 三層の聖塔（sheet_b3 右: 3 層白石＋金縁・バルコニー・青屋根＆金尖塔）
# =========================================================================
def build_tower():
    bm = ac.new_bmesh()
    # 基壇
    ac.add_box(bm, (0, 0, 0.30), (3.85, 3.85, 0.60), color="#929094")
    # 1F〜3F（高さ 0.60..8.10m、各層 2.50m）
    for tier in range(3):
        z0 = 0.60 + tier * 2.50
        w = 3.45 - tier * 0.14
        ac.add_box(bm, (0, 0, z0 + 1.25), (w, w, 2.50), color="#f2efe6")
        # 四隅の石柱＋金帯
        for sx in (-1, 1):
            for sy in (-1, 1):
                add_cyl(bm, (sx * w * 0.48, sy * w * 0.48, z0 + 1.25), 0.24, 0.24, 2.50, segs=8, color="#e6e2d8")
        # 層の境界の金コーニス＋小バルコニー欄干
        ac.add_box(bm, (0, 0, z0 + 2.48), (w + 0.46, w + 0.46, 0.24), color="#e8b83c")
        if tier > 0:
            # バルコニー手すり（前後左右）
            for sy in (-1, 1):
                ac.add_box(bm, (0, sy * (w * 0.5 + 0.14), z0 + 0.42), (w - 0.20, 0.12, 0.46), color="#dad6cc")
                ac.add_box(bm, (0, sy * (w * 0.5 + 0.20), z0 + 0.42), (0.38, 0.10, 0.38), color="#f0c040",
                           rot_mat=Matrix.Rotation(math.radians(45), 4, "Y"))
            # 各面の窓
            bb.add_window(bm, (0, -w * 0.5, z0 + 1.48), 0.82, 1.05, frame_col="#e8b83c", glass_col="#4a94f0", cross=True, facing="-Y")
            bb.add_window(bm, (0,  w * 0.5, z0 + 1.48), 0.82, 1.05, frame_col="#e8b83c", glass_col="#4a94f0", cross=True, facing="+Y")
            bb.add_window(bm, (-w * 0.5, 0, z0 + 1.48), 0.82, 1.05, frame_col="#e8b83c", glass_col="#4a94f0", cross=True, facing="-X")
            bb.add_window(bm, ( w * 0.5, 0, z0 + 1.48), 0.82, 1.05, frame_col="#e8b83c", glass_col="#4a94f0", cross=True, facing="+X")
        else:
            # 1F 正面木製両開き扉＋両側細窓＋階段
            yf = -w * 0.5
            ac.add_box(bm, (0, yf - 0.06, z0 + 0.96), (1.42, 0.14, 1.80), color="#e8b83c")
            ac.add_box(bm, (0, yf - 0.11, z0 + 0.92), (1.16, 0.10, 1.62), color="#8c5a30")
            bb.add_stone_steps(bm, 0, yf, 1.65, n_steps=2, step_h=0.20, step_d=0.30, col="#e4e0d6", col_dark="#b8b4aa")
            for sx in (-1.08, 1.08):
                bb.add_window(bm, (sx, yf, z0 + 0.95), 0.38, 0.92, frame_col="#e8b83c", glass_col="#4a94f0", cross=False, facing="-Y")

    # 青瓦の八角尖塔屋根＋金リブ＋金の尖塔フィニアル
    z_roof = 8.18
    add_cyl(bm, (0, 0, z_roof + 1.05), 2.15, 0.34, 2.10, segs=8, color="#2c5ec4")
    add_cyl(bm, (0, 0, z_roof + 2.24), 0.52, 0.42, 0.38, segs=10, color="#e8b83c")
    ac.add_ellipsoid(bm, (0, 0, z_roof + 2.66), (0.44, 0.44, 0.40), u_seg=10, v_seg=6, color="#f4c848", smooth=False)
    add_cyl(bm, (0, 0, z_roof + 3.45), 0.20, 0.03, 1.25, segs=8, color="#f4c848")

    return export_bld("bld_tower", bm)


# =========================================================================
# 6) bld_cave_mouth: 洞窟入口（sheet_b7 右: 苔むした岩山アーチ・通り抜け可能）
# =========================================================================
def build_cave_mouth():
    bm = ac.new_bmesh()
    rng = random.Random(2026)
    # 洞窟の奥行きある暗い内部シェル（幅 2.4m × 高さ 2.5m の通り抜け空間を囲む）
    # 左右の岩壁＋上部の岩アーチ＋背面の暗い影壁（洞窟入口として自然に奥へ続く造形）
    ac.add_box(bm, (0, 1.65, 1.45), (3.00, 0.40, 2.75), color="#241e1c")
    # アーチ状に岩塊を 24 個積む（左右柱〜天井〜背面岩山）
    arch_boulders = [
        # 手前アーチ輪（通り抜け口）
        (-2.05, -0.55, 0.65, (0.85, 0.95, 0.78), "#8f8274", None),
        (-1.85, -0.50, 1.65, (0.82, 0.92, 0.75), "#9c8e7e", None),
        (-1.45, -0.45, 2.55, (0.85, 0.90, 0.72), "#a69888", "#6aa838"),
        (-0.55, -0.42, 3.10, (0.95, 0.92, 0.72), "#9c8e7e", "#6aa838"),
        ( 0.55, -0.42, 3.10, (0.95, 0.92, 0.72), "#a69888", "#74b63e"),
        ( 1.45, -0.45, 2.55, (0.85, 0.90, 0.72), "#8f8274", "#6aa838"),
        ( 1.85, -0.50, 1.65, (0.82, 0.92, 0.75), "#9c8e7e", None),
        ( 2.05, -0.55, 0.65, (0.85, 0.95, 0.78), "#84786b", "#6aa838"),
        # 外側大岩山＆天井マウンド
        (-2.55,  0.35, 0.80, (1.05, 1.25, 0.95), "#7e7266", None),
        (-2.25,  0.55, 1.95, (1.05, 1.25, 0.98), "#8c7f72", "#6aa838"),
        (-1.55,  0.65, 3.05, (1.15, 1.35, 0.96), "#9a8c7c", "#74b63e"),
        ( 0.00,  0.55, 3.65, (1.55, 1.45, 0.98), "#a29484", "#74b63e"),
        ( 1.55,  0.65, 3.05, (1.15, 1.35, 0.96), "#8c7f72", "#6aa838"),
        ( 2.25,  0.55, 1.95, (1.05, 1.25, 0.98), "#968878", None),
        ( 2.55,  0.35, 0.80, (1.05, 1.25, 0.95), "#7e7266", "#6aa838"),
        # 背面ドーム
        (-1.45,  1.60, 1.20, (1.25, 1.15, 1.35), "#786c60", None),
        ( 0.00,  1.65, 1.85, (1.65, 1.25, 1.75), "#86796c", "#6aa838"),
        ( 1.45,  1.60, 1.20, (1.25, 1.15, 1.35), "#786c60", None),
        # 足もと手前の小石
        (-2.65, -0.95, 0.36, (0.55, 0.55, 0.42), "#9c8e7e", None),
        ( 2.65, -0.95, 0.36, (0.55, 0.55, 0.42), "#8c7f72", None),
    ]
    for x, y, z, rad, col, top_c in arch_boulders:
        ac.add_icosphere(bm, (x, y, z), rad, subdivisions=2, noise=0.12, rng=rng,
                         color=col, smooth=False, top_color=top_c, top_thresh=0.58)

    return export_bld("bld_cave_mouth", bm)


def main():
    builders = [
        ("bld_hut_snow", build_hut_snow),
        ("bld_lighthouse", build_lighthouse),
        ("bld_harbor", build_harbor),
        ("bld_trial_hall", build_trial_hall),
        ("bld_tower", build_tower),
        ("bld_cave_mouth", build_cave_mouth),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))

    # p1_buildings のプレビューレンダラを流用して保存先だけ差し替え
    bb.PREVIEW_PNG = PREVIEW_PNG
    bb.render_preview_grid(glbs)


if __name__ == "__main__":
    main()
