"""
P3 オールインワン Wave 1：残りバイオーム・施設用の建物 6 棟を Blender 4.0.2 で生成するスクリプト。
すべて単一材質・頂点カラー（COLOR_0、sRGB 直接記載）・足もと原点・正面 +Z（Blender -Y）。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p3_buildings/build_p3_buildings.py

出力（public/models/building/）:
  - bld_dojo.glb           (和風道場)
  - bld_inn_desert.glb     (砂漠の宿・オアシス館)
  - bld_forge_volcano.glb  (火山の鍛冶屋・研究砦)
  - bld_mansion_ruin.glb   (古びた洋館・幽霊屋敷)
  - bld_temple_dragon.glb  (竜の祭壇神殿)
  - bld_camp_gate.glb      (探検キャンプの櫓門)
  - art/concept/p3_buildings/p3_buildings_preview.png
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "p1_buildings")))
import art_common as ac
import build_buildings as bb

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "building")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p3_buildings", "p3_buildings_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=12, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r_bot, radius2=r_top, depth=height
    )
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


def add_hip_roof(bm, cx, cy, z_base, w_bot, d_bot, w_top, d_top, height, color="#3B4D6B"):
    """寄棟・入母屋風の台形屋根プリズムを追加。"""
    hb_x, hb_y = w_bot * 0.5, d_bot * 0.5
    ht_x, ht_y = w_top * 0.5, d_top * 0.5
    z_top = z_base + height
    v0 = bm.verts.new((cx - hb_x, cy - hb_y, z_base))
    v1 = bm.verts.new((cx + hb_x, cy - hb_y, z_base))
    v2 = bm.verts.new((cx + hb_x, cy + hb_y, z_base))
    v3 = bm.verts.new((cx - hb_x, cy + hb_y, z_base))
    v4 = bm.verts.new((cx - ht_x, cy - ht_y, z_top))
    v5 = bm.verts.new((cx + ht_x, cy - ht_y, z_top))
    v6 = bm.verts.new((cx + ht_x, cy + ht_y, z_top))
    v7 = bm.verts.new((cx - ht_x, cy + ht_y, z_top))
    faces = [
        bm.faces.new((v0, v1, v5, v4)),
        bm.faces.new((v1, v2, v6, v5)),
        bm.faces.new((v2, v3, v7, v6)),
        bm.faces.new((v3, v0, v4, v7)),
        bm.faces.new((v4, v5, v6, v7)),
        bm.faces.new((v3, v2, v1, v0)),
    ]
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    ac.paint_faces(bm, faces, color)
    return faces


def export_bld(name, bm):
    return bb.export_building(name, bm, os.path.join(OUT_DIR, f"{name}.glb"))


# =========================================================================
# 1) bld_dojo: 和風道場（入母屋瓦屋根・漆喰壁・木柱・格子引戸・金装飾）
# =========================================================================
def build_dojo():
    bm = ac.new_bmesh()
    W, D, H = 7.4, 5.4, 3.2
    # 石垣基壇＋正面石段
    ac.add_box(bm, (0, 0, 0.25), (W + 0.6, D + 0.6, 0.50), color="#7A7F86")
    ac.add_box(bm, (0, -D * 0.5 - 0.55, 0.14), (2.6, 0.70, 0.28), color="#92979E")
    ac.add_box(bm, (0, -D * 0.5 - 0.38, 0.34), (2.3, 0.45, 0.16), color="#A4A9B0")
    # 縁側（木デッキ）
    ac.add_box(bm, (0, -D * 0.5 - 0.15, 0.52), (W + 0.2, 0.65, 0.08), color="#9B6E44")
    # 本体漆喰壁＋腰板（濃茶）
    ac.add_box(bm, (0, 0, 0.50 + H * 0.5), (W, D, H), color="#F2ECE0")
    ac.add_box(bm, (0, 0, 0.92), (W + 0.06, D + 0.06, 0.84), color="#6B4A2E")
    # 四隅＋正面の木柱
    for sx in (-W * 0.5, -1.65, 1.65, W * 0.5):
        ac.add_box(bm, (sx, -D * 0.5, 0.50 + H * 0.5), (0.24, 0.24, H), color="#593B22")
    for sx in (-W * 0.5, W * 0.5):
        ac.add_box(bm, (sx, D * 0.5, 0.50 + H * 0.5), (0.24, 0.24, H), color="#593B22")
    # 正面障子引戸＋木枠
    ac.add_box(bm, (0, -D * 0.5 - 0.04, 1.55), (2.20, 0.12, 2.05), color="#593B22")
    for dx in (-0.52, 0.52):
        ac.add_box(bm, (dx, -D * 0.5 - 0.07, 1.55), (0.94, 0.08, 1.88), color="#EFE7D2")
        ac.add_box(bm, (dx, -D * 0.5 - 0.09, 1.55), (0.94, 0.04, 0.06), color="#6B4A2E")
        ac.add_box(bm, (dx, -D * 0.5 - 0.09, 2.05), (0.94, 0.04, 0.06), color="#6B4A2E")
    # 左右の格子窓（暖色障子）
    for sx in (-2.65, 2.65):
        ac.add_box(bm, (sx, -D * 0.5 - 0.04, 2.10), (1.30, 0.10, 1.05), color="#593B22")
        ac.add_box(bm, (sx, -D * 0.5 - 0.07, 2.10), (1.12, 0.06, 0.88), color="#F5DC93")
        for gx in (-0.28, 0.0, 0.28):
            ac.add_box(bm, (sx + gx, -D * 0.5 - 0.09, 2.10), (0.05, 0.04, 0.88), color="#6B4A2E")
    # 道場看板（金の縁＋濃紺板）
    ac.add_box(bm, (0, -D * 0.5 - 0.14, 3.12), (1.65, 0.12, 0.62), color="#D9A83B")
    ac.add_box(bm, (0, -D * 0.5 - 0.17, 3.12), (1.46, 0.08, 0.46), color="#2A364F")
    # 紅白の懸垂幕（左右）
    for sx in (-1.65, 1.65):
        ac.add_box(bm, (sx, -D * 0.5 - 0.16, 2.30), (0.36, 0.05, 1.25), color="#C93B36")
        ac.add_box(bm, (sx, -D * 0.5 - 0.18, 2.30), (0.14, 0.04, 0.90), color="#F2C85B")
    # 背面窓 3 つ
    for bx in (-2.2, 0.0, 2.2):
        ac.add_box(bm, (bx, D * 0.5 + 0.04, 2.15), (1.15, 0.10, 0.95), color="#593B22")
        ac.add_box(bm, (bx, D * 0.5 + 0.07, 2.15), (0.98, 0.06, 0.78), color="#F2DA8E")
    # 入母屋二段瓦屋根（濃紺瓦＋金大棟）
    add_hip_roof(bm, 0, 0, 3.65, W + 1.4, D + 1.3, W - 0.6, D - 1.2, 1.05, color="#2D3E5E")
    add_hip_roof(bm, 0, 0, 4.65, W - 0.2, D - 0.8, 3.4, 0.35, 1.35, color="#24334F")
    # 大棟と金の鬼瓦・鯱アクセント
    ac.add_box(bm, (0, 0, 6.08), (3.8, 0.42, 0.24), color="#3A4E74")
    for sx in (-1.95, 1.95):
        ac.add_box(bm, (sx, 0, 6.26), (0.32, 0.38, 0.48), color="#E6B945")
    # 正面千鳥破風（庇）
    add_hip_roof(bm, 0, -D * 0.5 - 0.55, 3.35, 3.0, 1.2, 1.4, 0.20, 0.62, color="#2D3E5E")
    return export_bld("bld_dojo", bm)


# =========================================================================
# 2) bld_inn_desert: 砂漠の宿・オアシス館（砂岩日干し壁・ターコイズ丸屋根・日除け幕）
# =========================================================================
def build_inn_desert():
    bm = ac.new_bmesh()
    W, D, H = 6.6, 5.4, 3.5
    # 砂岩基礎段
    ac.add_box(bm, (0, 0, 0.20), (W + 0.5, D + 0.5, 0.40), color="#C99B62")
    ac.add_box(bm, (0, -D * 0.5 - 0.45, 0.12), (2.4, 0.65, 0.24), color="#D9B077")
    # 本体（暖かい砂岩クリーム壁＋角の丸控え壁）
    ac.add_box(bm, (0, 0, 0.40 + H * 0.5), (W, D, H), color="#EED5A4")
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, (sx * (W * 0.5 - 0.1), sy * (D * 0.5 - 0.1), 0.40 + H * 0.5), 0.36, 0.30, H + 0.3, segs=8, color="#DFBF88")
    # 屋上パラペット（胸壁＋装飾帯）
    ac.add_box(bm, (0, 0, 3.98), (W + 0.26, D + 0.26, 0.36), color="#D4A76A")
    ac.add_box(bm, (0, 0, 3.82), (W + 0.32, D + 0.32, 0.12), color="#2B9DA6")
    # 屋上ターコイズ丸ドーム＋金尖塔
    ac.add_ellipsoid(bm, (0, 0.1, 4.18), (1.75, 1.65, 1.45), u_seg=12, v_seg=8, color="#2EA8B2", smooth=False)
    add_cyl(bm, (0, 0.1, 5.82), 0.18, 0.04, 0.55, segs=8, color="#E8BC44")
    ac.add_ellipsoid(bm, (0, 0.1, 5.65), (0.24, 0.24, 0.22), u_seg=8, v_seg=5, color="#F2CA52")
    # サイド小ドーム（右側）
    ac.add_ellipsoid(bm, (2.1, -0.3, 4.15), (0.95, 0.90, 0.85), u_seg=10, v_seg=6, color="#37B8C2", smooth=False)
    # 正面アーチ扉
    ac.add_box(bm, (0, -D * 0.5 - 0.06, 1.45), (1.85, 0.16, 2.10), color="#B87E46")
    ac.add_box(bm, (0, -D * 0.5 - 0.10, 1.40), (1.50, 0.10, 1.92), color="#6E4427")
    ac.add_ellipsoid(bm, (0, -D * 0.5 - 0.08, 2.38), (0.85, 0.12, 0.52), u_seg=10, v_seg=5, color="#B87E46")
    # 正面ストライプ日除けオーニング（オレンジ×白、手前下向き傾斜）
    rot_awn = Euler((math.radians(24), 0, 0), "XYZ").to_matrix()
    for i in range(6):
        ax = -2.25 + i * 0.90
        col = "#E06D32" if i % 2 == 0 else "#FFF5E2"
        ac.add_box(bm, (ax, -D * 0.5 - 0.60, 2.65), (0.88, 1.25, 0.10), color=col, rot_mat=rot_awn)
    # 左右のアーチ窓＋ターコイズ枠
    for sx in (-2.20, 2.20):
        ac.add_box(bm, (sx, -D * 0.5 - 0.05, 1.75), (1.05, 0.10, 1.15), color="#2B9DA6")
        ac.add_box(bm, (sx, -D * 0.5 - 0.08, 1.75), (0.84, 0.06, 0.94), color="#F5DE93")
    # 背面窓 2 つ
    for sx in (-1.8, 1.8):
        ac.add_box(bm, (sx, D * 0.5 + 0.05, 2.10), (1.10, 0.10, 1.05), color="#2B9DA6")
        ac.add_box(bm, (sx, D * 0.5 + 0.08, 2.10), (0.88, 0.06, 0.84), color="#F5DE93")
    # 玄関脇のテラコッタ壺
    for sx in (-1.35, 1.35):
        ac.add_ellipsoid(bm, (sx, -D * 0.5 - 0.36, 0.62), (0.28, 0.28, 0.34), u_seg=8, v_seg=5, color="#C9643B")
        add_cyl(bm, (sx, -D * 0.5 - 0.36, 0.96), 0.16, 0.20, 0.12, segs=8, color="#B25430")
    return export_bld("bld_inn_desert", bm)


# =========================================================================
# 3) bld_forge_volcano: 火山の鍛冶屋・研究砦（黒玄武岩・赤銅屋根・大煙突・炉の明かり）
# =========================================================================
def build_forge_volcano():
    bm = ac.new_bmesh()
    W, D, H = 6.8, 5.2, 3.2
    # 黒玄武岩基礎
    ac.add_box(bm, (0, 0, 0.25), (W + 0.6, D + 0.6, 0.50), color="#3A3D47")
    # 頑丈な玄武岩壁＋鉄補強バンド
    ac.add_box(bm, (0, 0, 0.50 + H * 0.5), (W, D, H), color="#525663")
    ac.add_box(bm, (0, 0, 1.95), (W + 0.12, D + 0.12, 0.22), color="#32353E")
    # コーナー重装甲柱
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * W * 0.5, sy * D * 0.5, 0.50 + H * 0.5), (0.55, 0.55, H + 0.2), color="#3D404B")
    # 大型溶鉱煙突（右奥から高く立ち上がる）
    add_cyl(bm, (2.2, 1.2, 3.90), 0.95, 0.72, 4.80, segs=10, color="#434754")
    add_cyl(bm, (2.2, 1.2, 6.32), 0.86, 0.86, 0.28, segs=10, color="#2D303A")
    add_cyl(bm, (2.2, 1.2, 6.46), 0.62, 0.62, 0.08, segs=10, color="#FF7B29")  # 炉火の照り返し
    # 赤銅色の重厚な切妻屋根
    add_hip_roof(bm, 0, 0, 3.68, W + 0.9, D + 0.9, W - 0.8, 0.45, 1.65, color="#8C3B2B")
    ac.add_box(bm, (0, 0, 5.38), (W - 0.6, 0.48, 0.22), color="#C98A3E")
    # 正面溶鉱アーチ開口＋鉄扉
    ac.add_box(bm, (-0.5, -D * 0.5 - 0.08, 1.55), (2.40, 0.22, 2.10), color="#2F323B")
    ac.add_box(bm, (-0.5, -D * 0.5 - 0.14, 1.50), (1.95, 0.10, 1.85), color="#FF8C32")  # 鍛冶炉の暖光
    # 鉄格子
    for dx in (-1.05, -0.50, 0.05):
        ac.add_box(bm, (dx, -D * 0.5 - 0.18, 1.50), (0.10, 0.06, 1.85), color="#2B2E36")
    # 右側作業カウンター＆金床
    ac.add_box(bm, (2.05, -D * 0.5 - 0.35, 0.75), (1.35, 0.70, 0.50), color="#464A57")
    ac.add_box(bm, (2.05, -D * 0.5 - 0.35, 1.15), (0.85, 0.42, 0.30), color="#262930")
    # 正面右窓・背面窓（橙光）
    ac.add_box(bm, (2.05, -D * 0.5 - 0.05, 2.45), (1.15, 0.10, 0.95), color="#2F323B")
    ac.add_box(bm, (2.05, -D * 0.5 - 0.08, 2.45), (0.94, 0.06, 0.74), color="#FFA347")
    for bx in (-1.8, 1.4):
        ac.add_box(bm, (bx, D * 0.5 + 0.05, 2.10), (1.20, 0.10, 0.95), color="#2F323B")
        ac.add_box(bm, (bx, D * 0.5 + 0.08, 2.10), (0.98, 0.06, 0.74), color="#FF9638")
    return export_bld("bld_forge_volcano", bm)


# =========================================================================
# 4) bld_mansion_ruin: 古びた洋館・幽霊屋敷（深紫屋根・石造2階・尖塔・妖光窓）
# =========================================================================
def build_mansion_ruin():
    bm = ac.new_bmesh()
    W, D, H = 7.2, 5.2, 4.4
    # 石基礎＋正面階段
    ac.add_box(bm, (0, 0, 0.28), (W + 0.6, D + 0.6, 0.56), color="#565564")
    ac.add_box(bm, (0, -D * 0.5 - 0.50, 0.16), (2.5, 0.75, 0.32), color="#686678")
    # 2階建て灰紫石壁＋中帯
    ac.add_box(bm, (0, 0, 0.56 + H * 0.5), (W, D, H), color="#87849A")
    ac.add_box(bm, (0, 0, 2.85), (W + 0.18, D + 0.18, 0.22), color="#646176")
    # 深紫の急勾配屋根
    add_hip_roof(bm, 0, 0, 4.96, W + 0.8, D + 0.8, W - 1.6, 0.40, 2.10, color="#3E2D59")
    # 左角に突き出すゴシック尖塔
    add_cyl(bm, (-2.8, -1.6, 3.60), 1.05, 0.98, 5.80, segs=8, color="#78758C")
    add_cyl(bm, (-2.8, -1.6, 7.65), 1.25, 0.04, 2.40, segs=8, color="#32234A")
    add_cyl(bm, (-2.8, -1.6, 8.95), 0.06, 0.02, 0.45, segs=6, color="#D4B858")
    # 正面ポーチ＋重厚木扉
    ac.add_box(bm, (0, -D * 0.5 - 0.35, 1.75), (2.25, 0.70, 2.38), color="#6A677C")
    add_hip_roof(bm, 0, -D * 0.5 - 0.35, 2.94, 2.65, 1.05, 1.20, 0.20, 0.65, color="#3E2D59")
    ac.add_box(bm, (0, -D * 0.5 - 0.72, 1.62), (1.35, 0.10, 2.05), color="#3B2A38")
    # 怪しく淡く光る青紫/薄緑の縦長ゴシック窓（1F & 2F & 背面）
    for wz in (1.75, 3.85):
        for wx in (-2.25, 2.25):
            ac.add_box(bm, (wx, -D * 0.5 - 0.05, wz), (0.92, 0.10, 1.28), color="#3A3548")
            ac.add_box(bm, (wx, -D * 0.5 - 0.08, wz), (0.72, 0.06, 1.08), color="#9BE6D8" if wz > 3.0 else "#B29BE8")
    ac.add_box(bm, (0, -D * 0.5 - 0.05, 4.05), (1.05, 0.10, 1.20), color="#3A3548")
    ac.add_box(bm, (0, -D * 0.5 - 0.08, 4.05), (0.84, 0.06, 0.98), color="#B29BE8")
    for wx in (-2.0, 0.0, 2.0):
        ac.add_box(bm, (wx, D * 0.5 + 0.05, 3.70), (0.95, 0.10, 1.20), color="#3A3548")
        ac.add_box(bm, (wx, D * 0.5 + 0.08, 3.70), (0.75, 0.06, 1.00), color="#9BE6D8")
    return export_bld("bld_mansion_ruin", bm)


# =========================================================================
# 5) bld_temple_dragon: 竜の祭壇神殿（白大理石段・列柱・蒼金大屋根・中央竜宝珠）
# =========================================================================
def build_temple_dragon():
    bm = ac.new_bmesh()
    W, D = 8.0, 6.2
    # 三段の大理石基壇
    ac.add_box(bm, (0, 0, 0.18), (W + 1.0, D + 1.0, 0.36), color="#B8B6AE")
    ac.add_box(bm, (0, 0, 0.50), (W + 0.4, D + 0.4, 0.28), color="#CFCBC2")
    ac.add_box(bm, (0, 0, 0.78), (W - 0.2, D - 0.2, 0.28), color="#E6E2D8")
    # 正面大階段
    for i in range(3):
        ac.add_box(bm, (0, -D * 0.5 - 0.70 + i * 0.22, 0.14 + i * 0.28), (3.2 - i * 0.2, 0.42, 0.28), color="#DDD9CE")
    # 6 本の白金列柱（正面 4 本・奥 4 本）
    col_x = (-3.1, -1.3, 1.3, 3.1)
    for sx in col_x:
        for sy in (-2.35, 2.35):
            add_cyl(bm, (sx, sy, 2.90), 0.34, 0.29, 3.96, segs=10, color="#EDE9DF")
            add_cyl(bm, (sx, sy, 4.78), 0.42, 0.42, 0.24, segs=10, color="#E2B646")
            add_cyl(bm, (sx, sy, 1.04), 0.42, 0.36, 0.24, segs=10, color="#D8D3C8")
    # 奥の聖堂内壁（半開神殿）
    ac.add_box(bm, (0, 1.25, 2.90), (5.2, 2.2, 3.96), color="#E2DDD2")
    # 中央祭壇＋光る蒼い竜宝珠
    ac.add_box(bm, (0, -0.35, 1.35), (1.8, 1.3, 0.86), color="#D0CCC0")
    ac.add_box(bm, (0, -0.35, 1.84), (1.95, 1.45, 0.14), color="#E2B646")
    ac.add_icosphere(bm, (0, -0.35, 2.55), (0.52, 0.52, 0.58), subdivisions=2, color="#4FD8F5", smooth=True)
    # 軒桁と神殿大屋根（深いロイヤルブルー＋金の破風装飾）
    ac.add_box(bm, (0, 0, 5.05), (W + 0.1, D + 0.1, 0.36), color="#E6E2D8")
    ac.add_box(bm, (0, 0, 5.28), (W + 0.3, D + 0.3, 0.16), color="#E2B646")
    add_hip_roof(bm, 0, 0, 5.36, W + 0.9, D + 0.9, W - 2.2, 0.45, 2.05, color="#234A96")
    ac.add_box(bm, (0, 0, 7.46), (W - 2.0, 0.46, 0.24), color="#E8BC44")
    # 正面金色エンブレム
    add_cyl(bm, (0, -D * 0.5 - 0.12, 5.95), 0.65, 0.65, 0.18, segs=12, color="#E8BC44",
            rot_mat=Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    add_cyl(bm, (0, -D * 0.5 - 0.18, 5.95), 0.45, 0.45, 0.12, segs=12, color="#4FD8F5",
            rot_mat=Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    return export_bld("bld_temple_dragon", bm)


# =========================================================================
# 6) bld_camp_gate: 探検キャンプの櫓門（丸太組み・オレンジ帆布屋根・旗・ランタン）
# =========================================================================
def build_camp_gate():
    bm = ac.new_bmesh()
    # 左右の丸太櫓脚（幅 6.2m、中央通行口 3.4m）
    for sx in (-2.4, 2.4):
        ac.add_box(bm, (sx, 0, 0.22), (1.55, 1.55, 0.44), color="#8A8478")
        for px in (-0.45, 0.45):
            for py in (-0.45, 0.45):
                add_cyl(bm, (sx + px, py, 2.20), 0.16, 0.14, 3.80, segs=8, color="#7A5230")
        # 櫓の中段手すり板
        ac.add_box(bm, (sx, 0, 3.35), (1.42, 1.42, 0.18), color="#9B6E42")
        ac.add_box(bm, (sx, -0.62, 3.82), (1.36, 0.12, 0.72), color="#8B5E36")
        ac.add_box(bm, (sx, 0.62, 3.82), (1.36, 0.12, 0.72), color="#8B5E36")
        # 旗竿＋赤い探検旗
        add_cyl(bm, (sx, 0, 4.95), 0.05, 0.04, 1.90, segs=6, color="#5C3B20")
        ac.add_box(bm, (sx + 0.42, 0, 5.55), (0.85, 0.05, 0.48), color="#E04B3E")
        ac.add_box(bm, (sx + 0.42, 0, 5.55), (0.35, 0.06, 0.18), color="#F5D35E")
    # 中央をまたぐ丸太横梁＋渡り廊下
    ac.add_box(bm, (0, 0, 3.38), (5.80, 1.45, 0.24), color="#9B6E42")
    ac.add_box(bm, (0, -0.66, 3.80), (3.80, 0.12, 0.65), color="#7A5230")
    ac.add_box(bm, (0, 0.66, 3.80), (3.80, 0.12, 0.65), color="#7A5230")
    # 探検テント屋根（オレンジ帆布＋クリーム大棟＋金宝珠）
    add_hip_roof(bm, 0, 0, 4.25, 6.60, 2.25, 4.40, 0.30, 1.15, color="#E38232")
    ac.add_box(bm, (0, 0, 5.42), (4.55, 0.38, 0.14), color="#FFF3DA")
    for sx in (-2.25, 2.25):
        ac.add_ellipsoid(bm, (sx, 0, 5.56), (0.16, 0.16, 0.16), u_seg=8, v_seg=5, color="#F2C84B", smooth=True)
    # 正面ランタン 2 つ＋木製看板
    ac.add_box(bm, (0, -0.76, 3.82), (1.65, 0.10, 0.56), color="#6B4628")
    ac.add_box(bm, (0, -0.80, 3.82), (1.42, 0.06, 0.38), color="#E6C27A")
    for sx in (-1.45, 1.45):
        add_cyl(bm, (sx, -0.74, 2.95), 0.16, 0.16, 0.32, segs=8, color="#FFE37A")
        add_cyl(bm, (sx, -0.74, 3.16), 0.20, 0.08, 0.12, segs=8, color="#3A3F4B")
    return export_bld("bld_camp_gate", bm)


def render_preview(glb_list):
    from PIL import Image, ImageDraw

    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 340
    scene.render.resolution_y = 320
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("PrevWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.90, 0.93, 1.0)
        bg.inputs["Strength"].default_value = 0.78

    for name, rot, energy in (("Key", (50, 0, -30), 2.3), ("Fill", (35, 0, 145), 1.0)):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    tmp_dir = "/tmp/p3_buildings_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols, rows = 3, 2
    W, H = 340, 320
    cell_w = W * 2 + 12
    canvas = Image.new("RGB", (cols * cell_w + 16, 40 + rows * (H + 28)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "P3 Wave 1 Buildings (6 GLB models re-imported — Left 3/4 Front | Right 3/4 Back)", fill=(28, 30, 36))

    for idx, (label, path) in enumerate(glb_list):
        for o in list(bpy.data.objects):
            if o.type == "MESH":
                bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.import_scene.gltf(filepath=path)
        bpy.context.view_layer.update()
        mn = Vector((1e9, 1e9, 1e9))
        mx = Vector((-1e9, -1e9, -1e9))
        for o in bpy.data.objects:
            if o.type == "MESH":
                for v in o.data.vertices:
                    w = o.matrix_world @ v.co
                    mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
                    mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
        ctr = (mn + mx) * 0.5
        span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
        cam_data.ortho_scale = span * 1.24
        dist = span * 3.0

        r, c = idx // cols, idx % cols
        ox, oy = 8 + c * cell_w, 40 + r * (H + 28)
        draw.text((ox + 6, oy + 4), label, fill=(25, 28, 35))
        for vi, vec in enumerate((Vector((0.68, -0.76, 0.44)), Vector((-0.68, 0.76, 0.44)))):
            v = vec.normalized()
            cam_obj.location = ctr + v * dist
            cam_obj.rotation_euler = (ctr - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            out_p = os.path.join(tmp_dir, f"{label}_{vi}.png")
            scene.render.filepath = out_p
            bpy.ops.render.render(write_still=True)
            canvas.paste(Image.open(out_p).convert("RGB"), (ox + vi * W, oy + 24))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({canvas.size})")


def main():
    builders = [
        ("bld_dojo", build_dojo),
        ("bld_inn_desert", build_inn_desert),
        ("bld_forge_volcano", build_forge_volcano),
        ("bld_mansion_ruin", build_mansion_ruin),
        ("bld_temple_dragon", build_temple_dragon),
        ("bld_camp_gate", build_camp_gate),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview(glbs)


if __name__ == "__main__":
    main()
