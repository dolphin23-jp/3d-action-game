"""
P1 縦切り（拠点の町 1・試練入口・遺跡入口）用の建物 6 点を Blender 4.0.2 で生成するスクリプト。
前作（Samplegame）の建物シート（sheet_b1 / b2 / b6）のデザインと配色を 3D トゥーン調で忠実に立体化する。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p1_buildings/build_buildings.py

出力:
  - public/models/building/bld_lab.glb          (調査研究所)
  - public/models/building/bld_heal_center.glb  (回復所)
  - public/models/building/bld_shop.glb         (道具屋)
  - public/models/building/bld_house_a.glb      (ログ民家)
  - public/models/building/bld_shrine.glb       (試練の社)
  - public/models/building/bld_ruin_gate.glb    (遺跡の石門・通り抜け可能)
  - art/concept/p1_buildings/p1_buildings_preview.png (6 棟の 3/4＋正面＋背面一覧レンダ)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "building")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p1_buildings", "p1_buildings_preview.png")

# Blender 座標: +Z 上, -Y 正面 (glTF 書き出し時に +Y 上, +Z 正面), +X 左


def add_prism_roof(bm, cx, cy, z_base, width, depth, ridge_h, overhang_x=0.38, overhang_y=0.36,
                   thickness=0.22, roof_col="#d8682c", roof_dark="#b54d1b", trim_col="#5a3c28",
                   ridge_col="#e87c3c", curve_eaves=False):
    """切妻屋根（正確な三角プリズム妻壁＋滑らかな連続屋根板＋瓦バンド＋棟瓦）を造形する。"""
    hw = width * 0.5 + overhang_x
    hd = depth * 0.5 + overhang_y

    # 1) 正確な三角プリズムの妻壁（隙間ゼロ）
    gw = width * 0.495
    gd = depth * 0.495
    v_fl = bm.verts.new((cx - gw, cy - gd, z_base))
    v_fr = bm.verts.new((cx + gw, cy - gd, z_base))
    v_ft = bm.verts.new((cx,      cy - gd, z_base + ridge_h))
    v_bl = bm.verts.new((cx - gw, cy + gd, z_base))
    v_br = bm.verts.new((cx + gw, cy + gd, z_base))
    v_bt = bm.verts.new((cx,      cy + gd, z_base + ridge_h))
    gfaces = [
        bm.faces.new((v_fl, v_fr, v_ft)),
        bm.faces.new((v_br, v_bl, v_bt)),
        bm.faces.new((v_fl, v_ft, v_bt, v_bl)),
        bm.faces.new((v_fr, v_br, v_bt, v_ft)),
        bm.faces.new((v_fl, v_bl, v_br, v_fr)),
    ]
    bmesh.ops.recalc_face_normals(bm, faces=gfaces)
    ac.paint_faces(bm, gfaces, trim_col)

    # 2) 左右の屋根板（反りあり／なし）をすき間なく連結
    steps = 3 if curve_eaves else 1
    for side in (-1.0, 1.0):
        for i in range(steps):
            t0 = i / float(steps)
            t1 = (i + 1) / float(steps)
            x0 = side * hw * (1.0 - t0)
            x1 = side * hw * (1.0 - t1)
            if curve_eaves:
                z0 = z_base - 0.14 + (ridge_h + 0.14) * (t0 ** 1.32)
                z1 = z_base - 0.14 + (ridge_h + 0.14) * (t1 ** 1.32)
            else:
                z0 = z_base - 0.18 + (ridge_h + 0.18) * t0
                z1 = z_base - 0.18 + (ridge_h + 0.18) * t1
            dx = x1 - x0
            dz = z1 - z0
            seg_len = math.hypot(dx, dz) + 0.12
            ang = math.atan2(dz, dx)
            mx = (x0 + x1) * 0.5
            mz = (z0 + z1) * 0.5
            rot = Matrix.Rotation(-ang, 4, "Y")
            ac.add_box(bm, (cx + mx, cy, mz + thickness * 0.45), (seg_len, hd * 2.0, thickness), color=roof_col, rot_mat=rot)
            # 瓦の段（横に 2〜3 本の立体瓦リブ）
            n_ribs = 2 if curve_eaves else 4
            for ri in range(n_ribs):
                rt = (ri + 0.5) / n_ribs
                rx = x0 + dx * rt
                rz = z0 + dz * rt
                ac.add_box(bm, (cx + rx, cy, rz + thickness * 0.92), (seg_len / n_ribs * 0.55, hd * 2.0 + 0.04, 0.08),
                           color=roof_dark if ri % 2 == 0 else ridge_col, rot_mat=rot)

    # 3) 棟瓦（頂上の太い丸棒／角棒）
    ac.add_box(bm, (cx, cy, z_base + ridge_h + thickness * 0.72), (0.38, hd * 2.0 + 0.16, 0.30), color=ridge_col)


def add_window(bm, pos, w, h, frame_col="#6b472c", glass_col="#6ec5f0", cross=True, flower_box=False,
               flower_col="#ff9e66", leaf_col="#4ea843", facing="-Y"):
    """窓枠＋水色ガラス＋桟＋任意の花箱を壁面に設置する。"""
    x, y, z = pos
    if facing == "-Y":
        ac.add_box(bm, (x, y - 0.04, z), (w + 0.14, 0.10, h + 0.14), color=frame_col)
        ac.add_box(bm, (x, y - 0.07, z), (w, 0.06, h), color=glass_col)
        if cross:
            ac.add_box(bm, (x, y - 0.10, z), (0.06, 0.04, h + 0.04), color=frame_col)
            ac.add_box(bm, (x, y - 0.10, z), (w + 0.04, 0.04, 0.06), color=frame_col)
        if flower_box:
            by = y - 0.18
            bz = z - h * 0.5 - 0.10
            ac.add_box(bm, (x, by, bz), (w + 0.22, 0.26, 0.18), color=frame_col)
            ac.add_box(bm, (x, by - 0.01, bz + 0.13), (w + 0.16, 0.22, 0.14), color=leaf_col)
            for fx in (-w * 0.30, 0.0, w * 0.30):
                ac.add_ellipsoid(bm, (x + fx, by - 0.04, bz + 0.22), (0.09, 0.09, 0.08), u_seg=7, v_seg=5, color=flower_col, smooth=False)
    elif facing == "+Y":
        ac.add_box(bm, (x, y + 0.04, z), (w + 0.14, 0.10, h + 0.14), color=frame_col)
        ac.add_box(bm, (x, y + 0.07, z), (w, 0.06, h), color=glass_col)
        if cross:
            ac.add_box(bm, (x, y + 0.10, z), (0.06, 0.04, h + 0.04), color=frame_col)
            ac.add_box(bm, (x, y + 0.10, z), (w + 0.04, 0.04, 0.06), color=frame_col)
    elif facing in ("+X", "-X"):
        sx = 1.0 if facing == "+X" else -1.0
        ac.add_box(bm, (x + sx * 0.04, y, z), (0.10, w + 0.14, h + 0.14), color=frame_col)
        ac.add_box(bm, (x + sx * 0.07, y, z), (0.06, w, h), color=glass_col)
        if cross:
            ac.add_box(bm, (x + sx * 0.10, y, z), (0.04, 0.06, h + 0.04), color=frame_col)
            ac.add_box(bm, (x + sx * 0.10, y, z), (0.04, w + 0.04, 0.06), color=frame_col)


def add_stone_steps(bm, cx, y_front, w, n_steps=2, step_h=0.16, step_d=0.28, col="#b8b2a6", col_dark="#8f897e"):
    for i in range(n_steps):
        z = (i + 0.5) * step_h
        d = step_d * (n_steps - i)
        y = y_front - d * 0.5
        ac.add_box(bm, (cx, y, z), (w + 0.10 * (n_steps - 1 - i), d, step_h), color=col if i % 2 == 0 else col_dark)


def add_chimney(bm, x, y, z_bot, z_top, col="#8c7a6b", cap_col="#cfc4b4"):
    h = z_top - z_bot
    ac.add_box(bm, (x, y, z_bot + h * 0.5), (0.64, 0.64, h), color=col)
    ac.add_box(bm, (x, y, z_top + 0.08), (0.80, 0.80, 0.18), color=cap_col)
    ac.add_box(bm, (x, y, z_top + 0.18), (0.42, 0.42, 0.04), color="#3a332d")


def export_building(name, bm, out_glb):
    ac.reset_scene()
    ac.finalize_bmesh(bm)
    # 足もと z=0 に揃え、XY を中央化
    min_x = min(v.co.x for v in bm.verts)
    max_x = max(v.co.x for v in bm.verts)
    min_y = min(v.co.y for v in bm.verts)
    max_y = max(v.co.y for v in bm.verts)
    min_z = min(v.co.z for v in bm.verts)
    max_z = max(v.co.z for v in bm.verts)
    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    for v in bm.verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= min_z
    h = max_z - min_z
    w = max_x - min_x
    d = max_y - min_y

    mat = ac.create_shared_material(f"{name}_mat")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.calc_loop_triangles()
    tris = len(mesh.loop_triangles)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_colors=True,
        export_attributes=True,
        export_normals=True,
        export_texcoords=False,
    )
    kb = os.path.getsize(out_glb) // 1024
    print(f"[BLD] {name:16s} tris={tris:4d} size={kb:3d}KB dims=({w:.2f}w x {d:.2f}d x {h:.2f}h) -> {out_glb}")
    return tris, h


# =========================================================================
# 1) bld_lab: 調査研究所（sheet_b1 左: 白壁・ティール帯・パラボラ・通気口・大窓）
# =========================================================================
def build_lab():
    bm = ac.new_bmesh()
    W, D, H = 6.2, 4.6, 3.8
    # 石基礎
    ac.add_box(bm, (0, 0, 0.25), (W + 0.16, D + 0.16, 0.50), color="#8c8e94")
    # 本体白壁
    ac.add_box(bm, (0, 0, 0.50 + (H - 0.50) * 0.5), (W, D, H - 0.50), color="#f2f1ec")
    # コーナー柱＋ティール帯（上帯・中帯・下帯）
    ac.add_box(bm, (0, 0, H - 0.22), (W + 0.14, D + 0.14, 0.30), color="#289c98")
    ac.add_box(bm, (0, 0, H + 0.10), (W + 0.20, D + 0.20, 0.34), color="#f2f1ec")
    ac.add_box(bm, (0, 0, H + 0.14), (W - 0.28, D - 0.28, 0.30), color="#686d76")  # 屋上床
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * (W * 0.5 - 0.14), sy * (D * 0.5 - 0.14)
            ac.add_box(bm, (px, py, 2.05), (0.46, 0.46, 3.10), color="#e8e7e0")
            ac.add_box(bm, (px, py, 1.95), (0.50, 0.50, 0.24), color="#289c98")
            ac.add_box(bm, (px, py, 0.62), (0.50, 0.50, 0.24), color="#289c98")

    # 正面（-Y）2F ワイド窓列
    yf = -D * 0.5
    ac.add_box(bm, (0, yf - 0.04, 2.95), (W - 0.90, 0.10, 0.86), color="#4a586b")
    for i in range(6):
        wx = -2.25 + i * 0.90
        ac.add_box(bm, (wx, yf - 0.08, 2.95), (0.76, 0.06, 0.72), color="#68bcf0")
    # 1F 両側窓＋緑のプランター
    for sx in (-1, 1):
        add_window(bm, (sx * 2.05, yf, 1.48), 1.15, 0.92, frame_col="#4a586b", glass_col="#68bcf0", cross=False)
        ac.add_box(bm, (sx * 2.05, yf - 0.22, 0.72), (1.30, 0.36, 0.30), color="#d8d6ce")
        ac.add_box(bm, (sx * 2.05, yf - 0.22, 0.96), (1.22, 0.34, 0.28), color="#4ea843")
    # 中央ガラス両開き扉＋ティール庇＋階段
    ac.add_box(bm, (0, yf - 0.04, 1.25), (1.85, 0.12, 1.78), color="#4a586b")
    ac.add_box(bm, (-0.43, yf - 0.09, 1.24), (0.80, 0.06, 1.62), color="#78cef8")
    ac.add_box(bm, (0.43, yf - 0.09, 1.24), (0.80, 0.06, 1.62), color="#78cef8")
    ac.add_box(bm, (-0.10, yf - 0.13, 1.22), (0.07, 0.06, 0.26), color="#d4d8dc")
    ac.add_box(bm, (0.10, yf - 0.13, 1.22), (0.07, 0.06, 0.26), color="#d4d8dc")
    ac.add_box(bm, (0, yf - 0.38, 2.24), (2.25, 0.78, 0.26), color="#289c98")
    add_stone_steps(bm, 0, yf, 1.90, n_steps=2, step_h=0.18, step_d=0.30, col="#d8d4ca", col_dark="#b2aea4")

    # 正面上部の研究所エンブレム看板（ティールアーチ＋フラスコ）
    ac.add_box(bm, (0, yf - 0.08, H + 0.34), (1.60, 0.24, 0.92), color="#289c98")
    ac.add_box(bm, (0, yf - 0.14, H + 0.32), (1.32, 0.18, 0.70), color="#f6f7f8")
    # フラスコ模様（三角錐台＋液）
    ac.add_box(bm, (0, yf - 0.22, H + 0.48), (0.18, 0.06, 0.24), color="#4a586b")
    ac.add_box(bm, (0, yf - 0.22, H + 0.22), (0.50, 0.06, 0.28), color="#3ac4bd")

    # 側面＆背面の窓
    for sx, face in ((-1, "-X"), (1, "+X")):
        add_window(bm, (sx * W * 0.5, -0.7, 2.90), 1.0, 0.72, frame_col="#4a586b", glass_col="#68bcf0", facing=face)
        add_window(bm, (sx * W * 0.5, 0.9, 2.90), 1.0, 0.72, frame_col="#4a586b", glass_col="#68bcf0", facing=face)
    for bx in (-1.7, 0.0, 1.7):
        add_window(bm, (bx, D * 0.5, 2.90), 1.1, 0.72, frame_col="#4a586b", glass_col="#68bcf0", facing="+Y")

    # 屋上: パラボラアンテナ（左）＋空調ユニット（右）
    ac.add_box(bm, (-1.65, -0.35, H + 0.35), (1.05, 1.05, 0.22), color="#b4b8be")
    ac.add_box(bm, (-1.65, -0.35, H + 0.68), (0.28, 0.28, 0.52), color="#68707a")
    dish_rot = Matrix.Rotation(math.radians(-38), 4, "X") @ Matrix.Rotation(math.radians(22), 4, "Y")
    ac.add_ellipsoid(bm, (-1.65, -0.45, H + 1.15), (0.64, 0.64, 0.24), u_seg=12, v_seg=6, color="#eaedf0", smooth=False, rot_mat=dish_rot)
    ac.add_ellipsoid(bm, (-1.45, -0.72, H + 1.42), (0.12, 0.12, 0.12), u_seg=8, v_seg=5, color="#30c2b8", smooth=False)
    # 右の空調ダクト
    ac.add_box(bm, (1.55, 0.15, H + 0.56), (1.28, 1.05, 0.68), color="#d2cfc6")
    for vz in (H + 0.40, H + 0.54, H + 0.68):
        ac.add_box(bm, (1.55, -0.38, vz), (0.94, 0.08, 0.07), color="#5c5a56")

    return export_building("bld_lab", bm, os.path.join(OUT_DIR, "bld_lab.glb"))


# =========================================================================
# 2) bld_heal_center: 回復所（sheet_b1 右: クリーム壁・オレンジ瓦・緑の双葉印）
# =========================================================================
def build_heal_center():
    bm = ac.new_bmesh()
    W, D, H = 5.4, 4.6, 3.2
    # 石基礎
    ac.add_box(bm, (0, 0, 0.28), (W + 0.16, D + 0.16, 0.56), color="#8c867e")
    # クリーム壁
    ac.add_box(bm, (0, 0, 0.56 + (H - 0.56) * 0.5), (W, D, H - 0.56), color="#f6ecd4")
    # 木柱＆梁
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * (W * 0.5 - 0.10), sy * (D * 0.5 - 0.10), 1.85), (0.34, 0.34, 2.75), color="#754c2e")
    ac.add_box(bm, (0, -D * 0.5 - 0.04, H - 0.05), (W + 0.24, 0.28, 0.24), color="#754c2e")

    # オレンジ瓦切妻屋根＋煙突
    add_prism_roof(bm, 0, 0, H, W, D, ridge_h=2.15, overhang_x=0.45, overhang_y=0.42,
                   roof_col="#ea762e", roof_dark="#cc5b1e", trim_col="#f6ecd4", ridge_col="#f59042")
    add_chimney(bm, 1.45, 0.75, H + 0.80, H + 2.45, col="#9c7e68", cap_col="#e0d4be")

    # 正面妻壁の丸い双葉エンブレム
    yf = -D * 0.5
    ac.add_ellipsoid(bm, (0, yf - 0.14, H + 0.65), (0.68, 0.14, 0.68), u_seg=12, v_seg=6, color="#754c2e", smooth=False)
    ac.add_ellipsoid(bm, (0, yf - 0.19, H + 0.65), (0.54, 0.12, 0.54), u_seg=12, v_seg=6, color="#f6f0dc", smooth=False)
    # 緑の双葉（左右 2 枚＋茎）
    ac.add_box(bm, (0, yf - 0.25, H + 0.54), (0.09, 0.08, 0.36), color="#4a8c38")
    ac.add_ellipsoid(bm, (-0.18, yf - 0.25, H + 0.70), (0.20, 0.08, 0.14), u_seg=8, v_seg=5, color="#6cc44e", smooth=False,
                     rot_mat=Matrix.Rotation(math.radians(-30), 4, "Y"))
    ac.add_ellipsoid(bm, (0.18, yf - 0.25, H + 0.70), (0.20, 0.08, 0.14), u_seg=8, v_seg=5, color="#6cc44e", smooth=False,
                     rot_mat=Matrix.Rotation(math.radians(30), 4, "Y"))

    # 正面入口（オレンジ庇＋広いガラス両開き扉＋階段）
    ac.add_box(bm, (0, yf - 0.04, 1.32), (1.76, 0.12, 1.88), color="#754c2e")
    ac.add_box(bm, (-0.40, yf - 0.09, 1.30), (0.74, 0.06, 1.70), color="#74ccf8")
    ac.add_box(bm, (0.40, yf - 0.09, 1.30), (0.74, 0.06, 1.70), color="#74ccf8")
    ac.add_box(bm, (0, yf - 0.34, 2.34), (2.05, 0.66, 0.28), color="#ea762e")
    add_stone_steps(bm, 0, yf, 1.85, n_steps=2, step_h=0.18, step_d=0.30, col="#ded6c6", col_dark="#b8b0a0")

    # 両側の花箱窓
    for sx in (-1, 1):
        add_window(bm, (sx * 1.75, yf, 1.65), 0.90, 0.92, frame_col="#754c2e", glass_col="#6ec2f0",
                   cross=True, flower_box=True, flower_col="#ff9c66", leaf_col="#54ad42")
    # 側面・背面窓
    for sx, face in ((-1, "-X"), (1, "+X")):
        add_window(bm, (sx * W * 0.5, -0.75, 1.75), 0.92, 0.88, frame_col="#754c2e", glass_col="#6ec2f0", facing=face)
        add_window(bm, (sx * W * 0.5, 0.85, 1.75), 0.92, 0.88, frame_col="#754c2e", glass_col="#6ec2f0", facing=face)
    for bx in (-1.3, 1.3):
        add_window(bm, (bx, D * 0.5, 1.75), 0.96, 0.88, frame_col="#754c2e", glass_col="#6ec2f0", facing="+Y")

    return export_building("bld_heal_center", bm, os.path.join(OUT_DIR, "bld_heal_center.glb"))


# =========================================================================
# 3) bld_shop: 道具屋（sheet_b2 左: 青瓦屋根・緑白ストライプ日よけ・吊り看板）
# =========================================================================
def build_shop():
    bm = ac.new_bmesh()
    W, D, H = 5.2, 4.4, 3.1
    ac.add_box(bm, (0, 0, 0.26), (W + 0.16, D + 0.16, 0.52), color="#8e887f")
    ac.add_box(bm, (0, 0, 0.52 + (H - 0.52) * 0.5), (W, D, H - 0.52), color="#f0dfc0")
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * (W * 0.5 - 0.10), sy * (D * 0.5 - 0.10), 1.80), (0.34, 0.34, 2.66), color="#6e482b")
    add_prism_roof(bm, 0, 0, H, W, D, ridge_h=1.95, overhang_x=0.44, overhang_y=0.40,
                   roof_col="#3476b8", roof_dark="#265d96", trim_col="#f0dfc0", ridge_col="#4a8fd4")

    yf = -D * 0.5
    # 緑＆白ストライプの日よけテント（7 連パネル）
    n_stripes = 7
    sw = (W - 0.24) / n_stripes
    aw_rot = Matrix.Rotation(math.radians(22), 4, "X")
    for i in range(n_stripes):
        sx = -(W - 0.24) * 0.5 + (i + 0.5) * sw
        col = "#4a9e46" if i % 2 == 0 else "#f6f2e4"
        ac.add_box(bm, (sx, yf - 0.44, 2.52), (sw + 0.01, 0.92, 0.12), color=col, rot_mat=aw_rot)
        ac.add_box(bm, (sx, yf - 0.86, 2.26), (sw + 0.01, 0.08, 0.24), color=col)

    # 妻壁の吊り看板（買い物かごエンブレム）
    ac.add_box(bm, (0, yf - 0.16, H + 0.58), (1.38, 0.18, 0.86), color="#6e482b")
    ac.add_box(bm, (0, yf - 0.22, H + 0.58), (1.16, 0.14, 0.68), color="#a67244")
    # かばんピクトグラム
    ac.add_box(bm, (0, yf - 0.28, H + 0.52), (0.48, 0.08, 0.40), color="#f2dfc0")
    ac.add_box(bm, (0, yf - 0.28, H + 0.76), (0.28, 0.07, 0.14), color="#f2dfc0")
    ac.add_box(bm, (0, yf - 0.30, H + 0.52), (0.14, 0.06, 0.14), color="#d94e3b")

    # 中央ガラスドア＋両側陳列窓＋花箱
    ac.add_box(bm, (0, yf - 0.04, 1.30), (1.22, 0.12, 1.72), color="#6e482b")
    ac.add_box(bm, (0, yf - 0.09, 1.30), (0.96, 0.06, 1.50), color="#6cc4f2")
    add_stone_steps(bm, 0, yf, 1.48, n_steps=2, step_h=0.16, step_d=0.28, col="#dad2c4", col_dark="#b6aea0")
    for sx in (-1, 1):
        add_window(bm, (sx * 1.56, yf, 1.55), 1.15, 0.90, frame_col="#6e482b", glass_col="#3c5268",
                   cross=False, flower_box=True, flower_col="#ff9e66", leaf_col="#4fa842")
        # 陳列棚の商品シルエット（左：赤青ボトル、右：木箱＆ボール）
        if sx < 0:
            ac.add_ellipsoid(bm, (sx * 1.56 - 0.22, yf - 0.11, 1.42), (0.14, 0.08, 0.18), u_seg=7, v_seg=5, color="#e84c3d", smooth=False)
            ac.add_ellipsoid(bm, (sx * 1.56 + 0.22, yf - 0.11, 1.42), (0.14, 0.08, 0.18), u_seg=7, v_seg=5, color="#40a4f0", smooth=False)
        else:
            ac.add_box(bm, (sx * 1.56 - 0.22, yf - 0.11, 1.44), (0.30, 0.12, 0.30), color="#e29c46")
            ac.add_ellipsoid(bm, (sx * 1.56 + 0.24, yf - 0.11, 1.42), (0.15, 0.08, 0.15), u_seg=7, v_seg=5, color="#e84c3d", smooth=False)

    for sx, face in ((-1, "-X"), (1, "+X")):
        add_window(bm, (sx * W * 0.5, 0.0, 1.65), 1.10, 0.88, frame_col="#6e482b", glass_col="#6cc4f2", facing=face)
    for bx in (-1.2, 1.2):
        add_window(bm, (bx, D * 0.5, 1.65), 0.96, 0.88, frame_col="#6e482b", glass_col="#6cc4f2", facing="+Y")

    return export_building("bld_shop", bm, os.path.join(OUT_DIR, "bld_shop.glb"))


# =========================================================================
# 4) bld_house_a: 民家（ログハウス・緑瓦、sheet_b2 中央）
# =========================================================================
def build_house_a():
    bm = ac.new_bmesh()
    W, D, H = 4.6, 4.4, 3.0
    ac.add_box(bm, (0, 0, 0.26), (W + 0.16, D + 0.16, 0.52), color="#8c867c")
    # 丸太壁（段重ねの温かみある木壁）
    n_logs = 7
    lh = (H - 0.52) / n_logs
    for i in range(n_logs):
        z = 0.52 + (i + 0.5) * lh
        col = "#9c6638" if i % 2 == 0 else "#87542c"
        ac.add_box(bm, (0, 0, z), (W, D, lh + 0.01), color=col)
        # 四隅から突き出す丸太小口
        for sx in (-1, 1):
            for sy in (-1, 1):
                ac.add_box(bm, (sx * (W * 0.5 + 0.08), sy * (D * 0.5 - 0.16), z), (0.18, 0.26, lh * 0.88), color="#d8b482")

    # 急勾配の緑瓦屋根＋石煙突
    add_prism_roof(bm, 0, 0, H, W, D, ridge_h=2.25, overhang_x=0.44, overhang_y=0.42,
                   roof_col="#4a8c3a", roof_dark="#39702c", trim_col="#d8b684", ridge_col="#5ca848")
    add_chimney(bm, 1.25, 0.55, H + 0.90, H + 2.55, col="#8e847a", cap_col="#ccc4b6")

    yf = -D * 0.5
    # 妻壁の筋交い木骨
    ac.add_box(bm, (0, yf - 0.04, H + 0.85), (0.20, 0.12, 1.55), color="#6e4526")
    ac.add_box(bm, (-0.65, yf - 0.04, H + 0.55), (0.16, 0.12, 1.05), color="#6e4526",
               rot_mat=Matrix.Rotation(math.radians(-35), 4, "Y"))
    ac.add_box(bm, (0.65, yf - 0.04, H + 0.55), (0.16, 0.12, 1.05), color="#6e4526",
               rot_mat=Matrix.Rotation(math.radians(35), 4, "Y"))

    # 丸頭の木製ドア＋鉄バンド＋階段
    ac.add_box(bm, (0, yf - 0.05, 1.32), (1.16, 0.14, 1.72), color="#664024")
    ac.add_box(bm, (0, yf - 0.09, 1.28), (0.94, 0.08, 1.56), color="#a67042")
    ac.add_box(bm, (0, yf - 0.14, 1.55), (0.90, 0.04, 0.10), color="#42444a")
    ac.add_box(bm, (0, yf - 0.14, 0.92), (0.90, 0.04, 0.10), color="#42444a")
    ac.add_ellipsoid(bm, (0.28, yf - 0.16, 1.24), (0.09, 0.05, 0.09), u_seg=7, v_seg=5, color="#d8a246", smooth=False)
    add_stone_steps(bm, 0, yf, 1.45, n_steps=2, step_h=0.16, step_d=0.28, col="#cfc8bc", col_dark="#aba498")

    # 鎧戸付き窓＋花箱
    for sx in (-1, 1):
        add_window(bm, (sx * 1.48, yf, 1.62), 0.72, 0.82, frame_col="#664024", glass_col="#68bcf0",
                   cross=True, flower_box=True, flower_col="#ff9e66", leaf_col="#52ad42")
        # 左右鎧戸
        for sh in (-1, 1):
            ac.add_box(bm, (sx * 1.48 + sh * 0.50, yf - 0.07, 1.62), (0.24, 0.07, 0.86), color="#8c5832")

    for sx, face in ((-1, "-X"), (1, "+X")):
        add_window(bm, (sx * W * 0.5, 0.0, 1.68), 0.86, 0.82, frame_col="#664024", glass_col="#68bcf0", facing=face)
    add_window(bm, (0.0, D * 0.5, 1.68), 0.96, 0.82, frame_col="#664024", glass_col="#68bcf0", facing="+Y")

    return export_building("bld_house_a", bm, os.path.join(OUT_DIR, "bld_house_a.glb"))


# =========================================================================
# 5) bld_shrine: 試練の社（sheet_b6 左: 濃灰反り瓦・朱柱・しめ縄・障子扉）
# =========================================================================
def build_shrine():
    bm = ac.new_bmesh()
    W, D, H = 5.6, 4.6, 3.3
    # 石基壇
    ac.add_box(bm, (0, 0, 0.30), (W + 0.30, D + 0.30, 0.60), color="#88888e")
    # 白壁本体
    ac.add_box(bm, (0, 0, 0.60 + (H - 0.60) * 0.5), (W - 0.20, D - 0.20, H - 0.60), color="#f5f0e2")
    # 朱塗りの柱（前後左右）＆貫
    for px in (-W * 0.5 + 0.14, -1.15, 1.15, W * 0.5 - 0.14):
        ac.add_box(bm, (px, -D * 0.5 + 0.06, 1.95), (0.34, 0.34, 2.75), color="#d43c2a")
        ac.add_box(bm, (px, D * 0.5 - 0.06, 1.95), (0.34, 0.34, 2.75), color="#d43c2a")
    ac.add_box(bm, (0, -D * 0.5 + 0.04, 2.88), (W + 0.16, 0.38, 0.24), color="#d43c2a")
    ac.add_box(bm, (0, -D * 0.5 - 0.02, 3.24), (W + 0.30, 0.42, 0.28), color="#d43c2a")

    # 濃灰反り瓦の大屋根（curve_eaves=True）＋金の飾り鬼瓦
    add_prism_roof(bm, 0, 0, H, W, D, ridge_h=2.15, overhang_x=0.68, overhang_y=0.52,
                   roof_col="#5a606e", roof_dark="#464c58", trim_col="#d43c2a", ridge_col="#6e7686", curve_eaves=True)
    # 棟両端と中央の金の飾り
    ac.add_ellipsoid(bm, (0, 0, H + 2.52), (0.38, 0.24, 0.38), u_seg=10, v_seg=6, color="#e8b434", smooth=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * (W * 0.5 + 0.62), sy * (D * 0.5 + 0.44), H + 0.12), (0.28, 0.28, 0.22), color="#e8b434")

    # 正面の唐破風庇＋金の紋＋しめ縄＆紙垂
    yf = -D * 0.5
    ac.add_box(bm, (0, yf - 0.32, H + 0.36), (2.40, 0.85, 0.26), color="#5a606e")
    ac.add_box(bm, (0, yf - 0.36, H + 0.46), (2.48, 0.90, 0.14), color="#e8b434")
    ac.add_ellipsoid(bm, (0, yf - 0.32, H + 0.02), (0.24, 0.12, 0.24), u_seg=8, v_seg=5, color="#e8b434", smooth=False)
    # しめ縄（曲線状の金藁ロール）＋紙垂 2 枚＋中央房
    for i in range(7):
        t = (i / 6.0) * 2.0 - 1.0
        rx = t * 1.15
        rz = 2.66 - (1.0 - t * t) * 0.26
        rad = 0.18 - abs(t) * 0.05
        ac.add_ellipsoid(bm, (rx, yf - 0.28, rz), (0.24, rad, rad), u_seg=8, v_seg=5, color="#e0b854", smooth=False)
    ac.add_ellipsoid(bm, (0, yf - 0.30, 2.22), (0.14, 0.12, 0.22), u_seg=7, v_seg=5, color="#d4a63c", smooth=False)
    for sx in (-0.68, 0.68):
        ac.add_box(bm, (sx, yf - 0.30, 2.26), (0.16, 0.06, 0.38), color="#faf8f2")

    # 障子風木製両開き扉＋木の階段（金縁）
    ac.add_box(bm, (0, yf - 0.02, 1.48), (1.90, 0.14, 1.88), color="#754c2e")
    for sx in (-0.44, 0.44):
        ac.add_box(bm, (sx, yf - 0.07, 1.48), (0.80, 0.08, 1.72), color="#9e6d42")
        ac.add_box(bm, (sx, yf - 0.10, 1.82), (0.64, 0.05, 0.86), color="#f2ead6")
        ac.add_box(bm, (sx, yf - 0.12, 1.82), (0.05, 0.04, 0.88), color="#754c2e")
        ac.add_box(bm, (sx, yf - 0.12, 1.82), (0.66, 0.04, 0.05), color="#754c2e")
    add_stone_steps(bm, 0, yf, 2.00, n_steps=3, step_h=0.18, step_d=0.28, col="#9c6a3e", col_dark="#7c522e")

    # 左右窓＋花箱
    for sx in (-1, 1):
        add_window(bm, (sx * 1.92, yf + 0.05, 1.72), 0.78, 0.82, frame_col="#754c2e", glass_col="#68bcf0",
                   cross=True, flower_box=True, flower_col="#ff9e66", leaf_col="#4fa842")
    for sx, face in ((-1, "-X"), (1, "+X")):
        add_window(bm, (sx * (W - 0.20) * 0.5, 0.0, 1.75), 1.0, 0.82, frame_col="#754c2e", glass_col="#68bcf0", facing=face)

    return export_building("bld_shrine", bm, os.path.join(OUT_DIR, "bld_shrine.glb"))


# =========================================================================
# 6) bld_ruin_gate: 古代遺跡の石門（sheet_b6 右: 通り抜け可能・水色ルーン・蔦）
# =========================================================================
def build_ruin_gate():
    bm = ac.new_bmesh()
    # 左右の太い石柱（中央 2.2m × 高さ 3.2m の通り抜け空間を確保）
    for sx in (-1, 1):
        px = sx * 1.85
        # 台座
        ac.add_box(bm, (px, 0, 0.26), (1.75, 1.85, 0.52), color="#92887a")
        # 柱本体
        ac.add_box(bm, (px, 0, 1.85), (1.42, 1.50, 2.75), color="#b6aa96")
        # 柱頭
        ac.add_box(bm, (px, 0, 3.36), (1.70, 1.76, 0.34), color="#9e9280")
        # 柱の前後面に光る水色ひし形ルーン（5mm 浮かせ）
        for sy in (-1, 1):
            ry = sy * 0.78
            rot45 = Matrix.Rotation(math.radians(45), 4, "Y")
            ac.add_box(bm, (px, ry, 1.85), (0.56, 0.08, 0.56), color="#3ed8ff", rot_mat=rot45)
            ac.add_box(bm, (px, ry + sy * 0.03, 1.85), (0.30, 0.06, 0.30), color="#b6aa96", rot_mat=rot45)
            ac.add_box(bm, (px, ry + sy * 0.05, 1.85), (0.14, 0.06, 0.14), color="#7ef0ff", rot_mat=rot45)
            ac.add_box(bm, (px, ry, 2.52), (0.10, 0.07, 0.42), color="#3ed8ff")
            ac.add_box(bm, (px, ry, 1.18), (0.10, 0.07, 0.42), color="#3ed8ff")

    # 頭上の重厚な石まぐさ（リンテル）
    ac.add_box(bm, (0, 0, 3.98), (5.50, 1.86, 0.96), color="#aba08c")
    ac.add_box(bm, (0, 0, 4.66), (4.60, 1.66, 0.46), color="#bfb39e")
    ac.add_box(bm, (0, 0, 4.96), (2.20, 1.50, 0.24), color="#b6aa96")

    # 中央の円形星ルーン紋（前後両面）
    for sy in (-1, 1):
        ry = sy * 0.95
        ac.add_ellipsoid(bm, (0, ry, 4.18), (0.64, 0.10, 0.64), u_seg=12, v_seg=6, color="#867d70", smooth=False)
        ac.add_ellipsoid(bm, (0, ry + sy * 0.04, 4.18), (0.52, 0.08, 0.52), u_seg=12, v_seg=6, color="#3ed8ff", smooth=False)
        ac.add_ellipsoid(bm, (0, ry + sy * 0.07, 4.18), (0.32, 0.08, 0.32), u_seg=10, v_seg=5, color="#9e9280", smooth=False)
        rot45 = Matrix.Rotation(math.radians(45), 4, "Y")
        ac.add_box(bm, (0, ry + sy * 0.10, 4.18), (0.32, 0.06, 0.32), color="#8ef4ff", rot_mat=rot45)
        # 横に伸びる光線溝
        for sx in (-1, 1):
            ac.add_box(bm, (sx * 1.45, ry + sy * 0.02, 4.18), (1.65, 0.06, 0.12), color="#3ed8ff")

    # 垂れ下がる緑の蔦と苔（左右＋中央左上）
    vine_clusters = [
        (-2.20, -0.94, 4.55, 6), (-2.25, -0.82, 3.85, 5), (-0.98, -0.94, 3.90, 5),
        (2.10, -0.94, 4.50, 6),  (2.22, -0.82, 3.65, 5),  (2.15, 0.90, 4.30, 5),
        (-2.15, 0.90, 4.40, 5),
    ]
    for vx, vy, vz, n in vine_clusters:
        for i in range(n):
            dz = i * 0.26
            dx = math.sin(i * 1.1 + vx) * 0.10
            col = "#64b238" if i % 2 == 0 else "#4a8e2a"
            ac.add_ellipsoid(bm, (vx + dx, vy, vz - dz), (0.20, 0.14, 0.18), u_seg=7, v_seg=5, color=col, smooth=False)

    return export_building("bld_ruin_gate", bm, os.path.join(OUT_DIR, "bld_ruin_gate.glb"))


def render_preview_grid(glb_list):
    """6 棟の書き出し済み .glb を再読込し、3/4 Front と Back-Top を 2 行 6 列で一覧プレビュー保存する。"""
    from PIL import Image, ImageDraw
    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 360
    scene.render.resolution_y = 320
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.76, 0.80, 0.86, 1.0)
    bg.inputs[1].default_value = 0.95

    for name, energy, rot in [("Key", 2.2, (42, 10, -32)), ("Fill", 1.1, (55, 0, 145))]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    tmp_dir = "/tmp/p1_buildings_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols = 3
    W, H = 360, 320
    rows = 2
    canvas = Image.new("RGB", (cols * W * 2, 40 + rows * (H + 28)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "P1 Town Buildings (6 GLB models re-imported) — Left: 3/4 Front | Right: 3/4 Back", fill=(30, 32, 38))

    for idx, (label, path) in enumerate(glb_list):
        # 前のメッシュを削除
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
        cam_data.ortho_scale = span * 1.28
        dist = span * 3.0

        r = idx // cols
        c = idx % cols
        ox = c * W * 2
        oy = 40 + r * (H + 28)
        draw.text((ox + 10, oy + 4), label, fill=(25, 28, 35))
        for vi, dvec in enumerate([(0.65, -0.78, 0.42), (-0.58, 0.80, 0.46)]):
            v = Vector(dvec).normalized()
            cam_obj.location = ctr + v * dist
            cam_obj.rotation_euler = (ctr - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
            out_p = os.path.join(tmp_dir, f"{label}_{vi}.png")
            scene.render.filepath = out_p
            bpy.ops.render.render(write_still=True)
            im = Image.open(out_p).convert("RGB")
            canvas.paste(im, (ox + vi * W, oy + 24))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({canvas.size})")


def main():
    builders = [
        ("bld_lab", build_lab),
        ("bld_heal_center", build_heal_center),
        ("bld_shop", build_shop),
        ("bld_house_a", build_house_a),
        ("bld_shrine", build_shrine),
        ("bld_ruin_gate", build_ruin_gate),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview_grid(glbs)


if __name__ == "__main__":
    main()
