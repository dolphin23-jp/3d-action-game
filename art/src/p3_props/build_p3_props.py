"""
P3 オールインワン Wave 1：探索・キャンプ・アイテム・火山・墓地用の小物 14 点を Blender 4.0.2 で生成するスクリプト。
すべて 1,500 三角形以下、単一材質・頂点カラー（COLOR_0、sRGB 直接記載）・足もと原点。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p3_props/build_p3_props.py

出力（public/models/prop/）:
  1. prop_campfire.glb      (焚き火)
  2. prop_tent.glb          (探検テント)
  3. prop_chest.glb         (宝箱)
  4. prop_capsule.glb       (フィールド配置カプセル)
  5. prop_potion.glb        (回復薬ボトル)
  6. prop_signpost_town.glb (町の大きな案内板)
  7. prop_lantern_stone.glb (石灯籠)
  8. prop_torii.glb         (朱塗りの鳥居)
  9. prop_volcano_rock.glb  (亀裂入り火山岩)
 10. prop_magma_pillar.glb  (溶岩柱)
 11. prop_dead_tree.glb     (荒野・墓地の枯れ木)
 12. prop_gravestone.glb    (苔むした古墓石)
 13. prop_barrel_stack.glb  (木樽の山)
 14. prop_crate_wood.glb    (補強付き補給木箱)
 プレビュー: art/concept/p3_props/p3_props_preview.png
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "prop")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p3_props", "p3_props_preview.png")


def add_cyl(bm, center, r_bot, r_top, height, segs=10, color="#888888", smooth=False, rot_mat=None):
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


def export_prop(name, bm):
    out_glb = os.path.join(OUT_DIR, f"{name}.glb")
    ac.reset_scene()
    ac.finalize_bmesh(bm)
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
    h, w, d = max_z - min_z, max_x - min_x, max_y - min_y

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
        filepath=out_glb, export_format="GLB", export_yup=True, export_apply=True,
        export_materials="EXPORT", export_colors=True, export_attributes=True,
        export_normals=True, export_texcoords=False,
    )
    kb = os.path.getsize(out_glb) // 1024
    print(f"[PROP] {name:20s} tris={tris:4d} size={kb:3d}KB dims=({w:.2f}w x {d:.2f}d x {h:.2f}h)")
    return tris


def build_campfire():
    bm = ac.new_bmesh()
    rng = random.Random(301)
    # 炭床＋灰リング
    add_cyl(bm, (0, 0, 0.04), 0.62, 0.56, 0.08, segs=12, color="#4A4548")
    add_cyl(bm, (0, 0, 0.08), 0.44, 0.36, 0.06, segs=10, color="#2D282A")
    # 囲み石 10 個（高低差・大小で自然な石炉に）
    for k in range(10):
        ang = k * 2 * math.pi / 10.0
        rad = 0.54 + (0.04 if k % 2 == 0 else -0.02)
        sc = (0.19, 0.16, 0.14 if k % 2 == 0 else 0.11)
        ac.add_icosphere(bm, (math.cos(ang) * rad, math.sin(ang) * rad, sc[2] * 0.85),
                         sc, subdivisions=1, noise=0.14, rng=rng,
                         color="#6E737D", top_color="#9AA0AA", top_thresh=0.45)
    # 赤熱した熾火（炭のかけら）
    for k in range(6):
        ang = k * 2 * math.pi / 6.0 + 0.3
        ac.add_icosphere(bm, (math.cos(ang) * 0.18, math.sin(ang) * 0.18, 0.12),
                         (0.10, 0.09, 0.06), subdivisions=1, noise=0.15, rng=rng,
                         color="#D94518" if k % 2 == 0 else "#FF7D24")
    # 組んだ薪 6 本（樹皮＋断面）
    for k in range(6):
        ang = k * 2 * math.pi / 6.0 + 0.2
        p0 = (math.cos(ang) * 0.46, math.sin(ang) * 0.46, 0.09)
        p1 = (math.cos(ang + 0.42) * 0.05, math.sin(ang + 0.42) * 0.05, 0.44)
        ac.add_cone_cyl(bm, p0, p1, 0.072, 0.054, segments=7, color="#6B4426" if k % 2 == 0 else "#5A3820", smooth=False)
    # 料理用の木製トライポッド＋吊り鉄鍋（キャンプ感を強化）
    pot_apex = Vector((0, 0, 1.05))
    for k in range(3):
        ang = k * 2 * math.pi / 3.0 + 0.52
        p0 = (math.cos(ang) * 0.72, math.sin(ang) * 0.72, 0.0)
        p1 = (math.cos(ang + math.pi) * 0.12, math.sin(ang + math.pi) * 0.12, 1.18)
        ac.add_cone_cyl(bm, p0, p1, 0.042, 0.028, segments=6, color="#7A5232")
    ac.add_cone_cyl(bm, (0, 0, 1.05), (0, 0, 0.76), 0.016, 0.016, segments=6, color="#3A3F4A")
    # 多層の炎舌
    for ox, oy, oz, rb, h, col in [
        (0.00, 0.00, 0.42, 0.25, 0.58, "#E8561C"),
        (0.09, -0.05, 0.40, 0.16, 0.46, "#FF8A22"),
        (-0.08, 0.06, 0.36, 0.14, 0.40, "#FFA82E"),
        (0.02, -0.02, 0.32, 0.11, 0.30, "#FFE868"),
    ]:
        add_cyl(bm, (ox, oy, oz), rb, 0.015, h, segs=7, color=col, smooth=True)
    # 吊り鍋
    add_cyl(bm, (0, 0, 0.70), 0.17, 0.20, 0.16, segs=10, color="#343842")
    add_cyl(bm, (0, 0, 0.78), 0.21, 0.21, 0.04, segs=10, color="#484E5A")
    return export_prop("prop_campfire_lit", bm)


def build_chest():
    bm = ac.new_bmesh()
    W, D, H = 1.08, 0.70, 0.50
    # 4隅の台足＋下部金枠
    for sx in (-1, 1):
        for sy in (-1, 1):
            ac.add_box(bm, (sx * W * 0.46, sy * D * 0.44, 0.04), (0.14, 0.14, 0.08), color="#A87A24")
    ac.add_box(bm, (0, 0, 0.06), (W + 0.05, D + 0.05, 0.06), color="#C9982E")
    # 板張り風の木箱下部
    ac.add_box(bm, (0, 0, H * 0.5 + 0.02), (W, D, H - 0.02), color="#7D4924")
    for z in (0.18, 0.34, 0.46):
        ac.add_box(bm, (0, 0, z), (W + 0.01, D + 0.012, 0.095), color="#985B2E" if int(z * 10) % 2 == 0 else "#874F26")
    # かまぼこ蓋（滑らかな16分割）＋両端木板
    add_cyl(bm, (0, 0, H), D * 0.49, D * 0.49, W - 0.02, segs=16, color="#A46230", smooth=True,
            rot_mat=Euler((0, math.radians(90), 0), "XYZ").to_matrix())
    # 金色補強バンド 3 本＋リベット鋲
    for sx in (-W * 0.43, 0.0, W * 0.43):
        ac.add_box(bm, (sx, 0, H * 0.52), (0.095, D + 0.046, H + 0.02), color="#E6B840")
        add_cyl(bm, (sx, 0, H), D * 0.525, D * 0.525, 0.095, segs=16, color="#E6B840", smooth=True,
                rot_mat=Euler((0, math.radians(90), 0), "XYZ").to_matrix())
        for ang in (0.35, 1.0, 1.57, 2.14, 2.79):
            ry, rz = math.cos(ang) * (D * 0.535), math.sin(ang) * (D * 0.535)
            ac.add_ellipsoid(bm, (sx, ry, H + rz), (0.028, 0.028, 0.028), u_seg=6, v_seg=4, color="#FFE082")
    # 側面の取っ手リング
    for sx in (-1, 1):
        ac.add_box(bm, (sx * (W * 0.5 + 0.025), 0, 0.30), (0.05, 0.22, 0.12), color="#B88B2B")
        add_cyl(bm, (sx * (W * 0.5 + 0.05), 0, 0.25), 0.09, 0.09, 0.035, segs=8, color="#E6B840",
                rot_mat=Euler((0, math.radians(90), 0), "XYZ").to_matrix())
    # 正面豪華錠前＋エメラルド装飾
    ac.add_box(bm, (0, -D * 0.5 - 0.04, H - 0.02), (0.26, 0.08, 0.28), color="#F2C84B")
    ac.add_box(bm, (0, -D * 0.5 - 0.07, H - 0.02), (0.18, 0.04, 0.20), color="#D9A830")
    ac.add_box(bm, (0, -D * 0.5 - 0.09, H - 0.03), (0.07, 0.03, 0.10), color="#2D241C")
    ac.add_crystal_prism(bm, (0, -D * 0.5 - 0.06, H + 0.10), (0, -1, 0), 0.08, 0.045, color="#3CE8B8")
    return export_prop("prop_chest", bm)


def build_capsule():
    """オリジナルの八角結晶捕獲カプセル（赤×白球を廃止。青緑・紺青・黄金フレームの結晶体）"""
    bm = ac.new_bmesh()
    # 小さな面取り台座
    add_cyl(bm, (0, 0, 0.05), 0.28, 0.24, 0.10, segs=8, color="#2E3D4D")
    add_cyl(bm, (0, 0, 0.11), 0.22, 0.18, 0.04, segs=8, color="#D8B044")
    # わずかに傾けた結晶カプセル本体（八角双錐の多面体）
    tilt = Euler((math.radians(8), math.radians(-10), math.radians(15)), "XYZ").to_matrix()
    ctr = Vector((0, 0, 0.42))
    # 下部ファセット（深い紺青ティール）
    add_cyl(bm, ctr + tilt @ Vector((0, 0, -0.14)), 0.10, 0.25, 0.22, segs=8, color="#1D5E78", smooth=False, rot_mat=tilt)
    add_cyl(bm, ctr + tilt @ Vector((0, 0, -0.28)), 0.015, 0.10, 0.08, segs=8, color="#134257", smooth=False, rot_mat=tilt)
    # 上部ファセット（鮮やかな翡翠アクア）
    add_cyl(bm, ctr + tilt @ Vector((0, 0, 0.14)), 0.25, 0.10, 0.22, segs=8, color="#2EC4B6", smooth=False, rot_mat=tilt)
    add_cyl(bm, ctr + tilt @ Vector((0, 0, 0.28)), 0.10, 0.015, 0.08, segs=8, color="#7BF1E6", smooth=False, rot_mat=tilt)
    # 中央の黄金フレーム帯＋エネルギー節
    add_cyl(bm, ctr, 0.275, 0.275, 0.068, segs=8, color="#E8BC48", smooth=False, rot_mat=tilt)
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        p_lo = ctr + tilt @ Vector((math.cos(ang) * 0.18, math.sin(ang) * 0.18, -0.15))
        p_hi = ctr + tilt @ Vector((math.cos(ang) * 0.18, math.sin(ang) * 0.18, 0.15))
        ac.add_cone_cyl(bm, tuple(p_lo), tuple(p_hi), 0.022, 0.022, segments=5, color="#D4A638")
    # 4面の輝くシアン・コア宝石
    for k in range(4):
        ang = k * math.pi * 0.5
        d_vec = (tilt @ Vector((math.cos(ang), math.sin(ang), 0))).normalized()
        c_pos = ctr + d_vec * 0.275
        ac.add_crystal_prism(bm, tuple(c_pos - d_vec * 0.02), tuple(d_vec), 0.075, 0.048, color="#8CF8FF")
    return export_prop("prop_capsule", bm)


def build_potion():
    bm = ac.new_bmesh()
    # 多面フラスコ＋革の保護ベルト＋泡＋コルク栓＋封蝋タグ
    add_cyl(bm, (0, 0, 0.03), 0.16, 0.18, 0.06, segs=14, color="#A8E8F5", smooth=True)
    ac.add_ellipsoid(bm, (0, 0, 0.23), (0.23, 0.23, 0.21), u_seg=16, v_seg=10, color="#2DC4E8", smooth=True)
    # 内部ハイライト泡
    ac.add_ellipsoid(bm, (0.09, -0.13, 0.30), (0.06, 0.04, 0.06), u_seg=8, v_seg=6, color="#AEF7FF", smooth=True)
    # 透明感のあるガラス肩・首・リム
    add_cyl(bm, (0, 0, 0.44), 0.13, 0.085, 0.14, segs=14, color="#D6F4FC", smooth=True)
    add_cyl(bm, (0, 0, 0.52), 0.115, 0.115, 0.048, segs=14, color="#EEFBFD", smooth=True)
    # 革ネックベルト＋結び紐＋封蝋メダル
    add_cyl(bm, (0, 0, 0.46), 0.105, 0.105, 0.042, segs=12, color="#6B4226")
    add_cyl(bm, (0.0, -0.11, 0.42), 0.045, 0.045, 0.025, segs=8, color="#D84A42",
            rot_mat=Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    # コルク栓（段付き）
    add_cyl(bm, (0, 0, 0.59), 0.072, 0.088, 0.11, segs=10, color="#C28C50", smooth=False)
    add_cyl(bm, (0, 0, 0.65), 0.088, 0.078, 0.025, segs=10, color="#A8743E", smooth=False)
    # 正面の紋章ラベル（菱形＋回復の葉マーク、十字不使用）
    ac.add_box(bm, (0, -0.222, 0.22), (0.17, 0.028, 0.17), color="#FFF6E0",
               rot_mat=Euler((0, math.radians(45), 0), "XYZ").to_matrix())
    ac.add_box(bm, (0, -0.238, 0.22), (0.095, 0.02, 0.095), color="#32C87A",
               rot_mat=Euler((0, math.radians(45), 0), "XYZ").to_matrix())
    return export_prop("prop_potion", bm)


def build_signpost_town():
    bm = ac.new_bmesh()
    # 石礎＋方杖付き木柱＋掲示板＋貼り紙＋瓦風切妻屋根＋吊りランタン
    for sx in (-0.72, 0.72):
        add_cyl(bm, (sx, 0, 0.11), 0.22, 0.18, 0.22, segs=6, color="#8A8E96")
        ac.add_box(bm, (sx, 0, 1.08), (0.14, 0.14, 1.78), color="#6B4628")
        # 方杖（斜め控え木）
        ac.add_cone_cyl(bm, (sx, 0, 1.56), (sx * 0.72, 0, 1.88), 0.045, 0.04, segments=5, color="#5A391E")
        ac.add_box(bm, (sx, 0, 0.24), (0.20, 0.20, 0.08), color="#4B311B")
    # 掲示板フレーム＋横棧
    ac.add_box(bm, (0, 0, 1.22), (1.42, 0.10, 0.92), color="#7B4E2A")
    ac.add_box(bm, (0, 0, 1.22), (1.24, 0.12, 0.74), color="#B8834E")
    ac.add_box(bm, (0, 0, 1.64), (1.46, 0.15, 0.08), color="#5D3B20")
    ac.add_box(bm, (0, 0, 0.78), (1.46, 0.15, 0.08), color="#5D3B20")
    # 貼り紙 4 枚＋画鋲
    for px, pz, pw, ph, tilt_a, col in (
        (-0.36, 1.28, 0.34, 0.42, -0.05, "#FFF6DE"),
        ( 0.06, 1.32, 0.32, 0.30,  0.04, "#F6E7C4"),
        ( 0.38, 1.18, 0.28, 0.38, -0.03, "#E4F2DA"),
        (-0.08, 0.99, 0.36, 0.20,  0.02, "#FCE8D4"),
    ):
        rm = Euler((0, tilt_a, 0), "XYZ").to_matrix()
        ac.add_box(bm, (px, -0.070, pz), (pw, 0.018, ph), color=col, rot_mat=rm)
        ac.add_box(bm, (px, -0.082, pz + ph * 0.38), (0.04, 0.02, 0.04), color="#C94238")
    # 瓦リブ付き切妻屋根
    for sy in (-1, 1):
        rot = Euler((math.radians(-sy * 28), 0, 0), "XYZ").to_matrix()
        ac.add_box(bm, (0, sy * 0.26, 1.98), (1.84, 0.62, 0.08), color="#3A5F8C", rot_mat=rot)
        for rx in (-0.72, -0.48, -0.24, 0.0, 0.24, 0.48, 0.72):
            ac.add_box(bm, (rx, sy * 0.26, 2.02), (0.06, 0.64, 0.05), color="#2D4C73", rot_mat=rot)
    ac.add_box(bm, (0, 0, 2.13), (1.92, 0.16, 0.11), color="#E6B848")
    # 右軒下の小さな提灯
    ac.add_cone_cyl(bm, (0.86, -0.34, 1.80), (0.86, -0.34, 1.66), 0.014, 0.014, segments=5, color="#3A2A1E")
    ac.add_ellipsoid(bm, (0.86, -0.34, 1.56), (0.09, 0.09, 0.12), u_seg=8, v_seg=5, color="#FFE082", smooth=True)
    return export_prop("prop_signpost_town", bm)


def build_lantern_stone():
    bm = ac.new_bmesh()
    rng = random.Random(307)
    # 苔付き台座（2段六角）＋蓮華受＋節入り竿＋中台＋格子火袋＋反り六角笠＋宝珠
    add_cyl(bm, (0, 0, 0.08), 0.48, 0.42, 0.16, segs=6, color="#787C82")
    add_cyl(bm, (0, 0, 0.20), 0.36, 0.28, 0.12, segs=6, color="#8E9298")
    add_cyl(bm, (0, 0, 0.56), 0.18, 0.15, 0.62, segs=10, color="#A2A6AC", smooth=True)
    add_cyl(bm, (0, 0, 0.56), 0.21, 0.21, 0.07, segs=10, color="#878B92")
    add_cyl(bm, (0, 0, 0.90), 0.19, 0.36, 0.14, segs=6, color="#7D8187")
    add_cyl(bm, (0, 0, 1.00), 0.38, 0.35, 0.08, segs=6, color="#93979E")
    # 火袋（暖かい光＋6本石柱＋上下枠）
    add_cyl(bm, (0, 0, 1.22), 0.22, 0.22, 0.34, segs=6, color="#FFE286")
    for k in range(6):
        ang = k * math.pi / 3.0
        ac.add_box(bm, (math.cos(ang) * 0.22, math.sin(ang) * 0.22, 1.22), (0.06, 0.06, 0.38), color="#82868C",
                   rot_mat=Euler((0, 0, ang), "XYZ").to_matrix())
    # 反り六角笠＋蕨手（隅飾り）
    add_cyl(bm, (0, 0, 1.48), 0.58, 0.28, 0.16, segs=6, color="#767A80")
    add_cyl(bm, (0, 0, 1.60), 0.30, 0.14, 0.14, segs=6, color="#888C92")
    for k in range(6):
        ang = k * math.pi / 3.0
        ac.add_ellipsoid(bm, (math.cos(ang) * 0.54, math.sin(ang) * 0.54, 1.44), (0.06, 0.06, 0.06), u_seg=6, v_seg=4, color="#92969C")
    # 宝珠
    ac.add_ellipsoid(bm, (0, 0, 1.72), (0.11, 0.11, 0.10), u_seg=8, v_seg=5, color="#9DA1A8", smooth=True)
    add_cyl(bm, (0, 0, 1.82), 0.06, 0.01, 0.12, segs=8, color="#9DA1A8", smooth=True)
    # 苔アクセント 3 か所
    for p, sc in (((0.26, -0.18, 1.54), (0.16, 0.12, 0.05)), ((-0.28, 0.10, 0.14), (0.14, 0.12, 0.06)), ((0.18, 0.24, 0.26), (0.10, 0.09, 0.05))):
        ac.add_icosphere(bm, p, sc, subdivisions=1, noise=0.14, rng=rng, color="#569844")
    return export_prop("prop_lantern_stone", bm)


def build_torii():
    bm = ac.new_bmesh()
    # 朱塗りの本格鳥居（高さ 3.6m、石礎・台輪・貫・楔・額束・反り笠木・島木）
    for sx in (-1.18, 1.18):
        add_cyl(bm, (sx, 0, 0.24), 0.36, 0.28, 0.48, segs=12, color="#3A3D45", smooth=True)
        add_cyl(bm, (sx, 0, 0.50), 0.27, 0.25, 0.09, segs=12, color="#252830")
        # わずかに内転びの朱柱
        tilt = Euler((0, math.radians(-2.2 if sx > 0 else 2.2), 0), "XYZ").to_matrix()
        add_cyl(bm, (sx * 0.98, 0, 1.78), 0.205, 0.17, 2.74, segs=12, color="#D9362E", smooth=True, rot_mat=tilt)
        # 柱上端の台輪
        add_cyl(bm, (sx * 0.95, 0, 3.04), 0.22, 0.22, 0.09, segs=12, color="#252830")
    # 貫（下横木）＋左右楔（くさび）
    ac.add_box(bm, (0, 0, 2.54), (3.24, 0.18, 0.22), color="#D9362E")
    for sx in (-1.14, 1.14):
        ac.add_box(bm, (sx, 0, 2.54), (0.36, 0.28, 0.10), color="#252830")
    # 額束（中央額）
    ac.add_box(bm, (0, 0, 2.86), (0.36, 0.26, 0.48), color="#252830")
    ac.add_box(bm, (0, -0.145, 2.86), (0.26, 0.04, 0.36), color="#E8B944")
    ac.add_box(bm, (0, -0.165, 2.86), (0.18, 0.025, 0.26), color="#D9362E")
    # 島木（下）＋笠木（上）＋反り上げ両端
    ac.add_box(bm, (0, 0, 3.16), (3.62, 0.34, 0.16), color="#D9362E")
    ac.add_box(bm, (0, 0, 3.32), (3.88, 0.42, 0.16), color="#252830")
    for sx in (-1, 1):
        rot = Euler((0, sx * math.radians(-18), 0), "XYZ").to_matrix()
        ac.add_box(bm, (sx * 1.98, 0, 3.24), (0.50, 0.34, 0.15), color="#D9362E", rot_mat=rot)
        ac.add_box(bm, (sx * 2.04, 0, 3.40), (0.56, 0.44, 0.16), color="#252830", rot_mat=rot)
        # 金の端キャップ
        ac.add_box(bm, (sx * 2.28, 0, 3.48), (0.08, 0.46, 0.18), color="#E8B944", rot_mat=rot)
    # 貫下を結ぶしめ縄風の装飾房（2本）
    ac.add_cone_cyl(bm, (-0.75, -0.12, 2.40), (0.0, -0.14, 2.34), 0.04, 0.055, segments=6, color="#D8BE7A")
    ac.add_cone_cyl(bm, (0.0, -0.14, 2.34), (0.75, -0.12, 2.40), 0.055, 0.04, segments=6, color="#D8BE7A")
    for px in (-0.42, 0.0, 0.42):
        ac.add_box(bm, (px, -0.14, 2.26), (0.06, 0.02, 0.16), color="#F6F4EC")
    return export_prop("prop_torii", bm)


def build_volcano_rock():
    bm = ac.new_bmesh()
    rng = random.Random(309)
    # 多層玄武岩＋鮮やかな赤熱溶岩脈＋噴気結晶片
    ac.add_icosphere(bm, (0, 0, 0.60), (0.86, 0.78, 0.72), subdivisions=2, noise=0.20, rng=rng,
                     color="#343640", top_color="#4E5260", top_thresh=0.52)
    ac.add_icosphere(bm, (-0.64, -0.26, 0.36), (0.48, 0.42, 0.40), subdivisions=2, noise=0.18, rng=rng, color="#2D2F38")
    ac.add_icosphere(bm, (0.64, 0.24, 0.34), (0.44, 0.38, 0.36), subdivisions=2, noise=0.18, rng=rng, color="#3C3F4B")
    # 溶岩の分岐亀裂（赤→橙→黄の多層。岩肌から確実に露出）
    for pos, sz, ang, col in [
        ((-0.18, -0.78, 0.46), (0.16, 0.16, 0.62), (0.12, 0.32, 0), "#FF5E14"),
        ((-0.18, -0.82, 0.44), (0.08, 0.12, 0.48), (0.12, 0.32, 0), "#FFC43C"),
        (( 0.28, -0.72, 0.56), (0.14, 0.15, 0.48), (0.12, -0.42, 0), "#FF741A"),
        (( 0.02, -0.34, 1.06), (0.16, 0.56, 0.12), (0.38, 0.10, 0.22), "#FF6A1A"),
        (( 0.06,  0.76, 0.50), (0.14, 0.15, 0.48), (-0.12, 0.24, 0), "#FF6A1A"),
    ]:
        ac.add_box(bm, pos, sz, color=col, rot_mat=Euler(ang, "XYZ").to_matrix())
    # 火熱結晶片
    ac.add_crystal_prism(bm, (0.34, -0.28, 0.62), (0.45, -0.2, 1.0), 0.36, 0.11, color="#FF7824")
    ac.add_crystal_prism(bm, (-0.38, 0.16, 0.58), (-0.35, 0.25, 1.0), 0.28, 0.09, color="#FFAC32")
    return export_prop("prop_volcano_rock", bm)


def build_magma_pillar():
    bm = ac.new_bmesh()
    rng = random.Random(310)
    # 溶岩溜まりベース＋六角柱状節理 6 本＋光る割れ目リング
    ac.add_icosphere(bm, (0, 0, 0.16), (0.86, 0.80, 0.22), subdivisions=2, noise=0.14, rng=rng, color="#2D2F38")
    add_cyl(bm, (0, 0, 0.14), 0.72, 0.66, 0.12, segs=10, color="#FF5A14")
    segs_info = [
        (( 0.00,  0.00, 1.02), 0.36, 0.31, 1.88, "#383B46", "#FF5E14", "#FFD24C"),
        ((-0.42, -0.14, 0.66), 0.25, 0.22, 1.18, "#434654", "#FF7E1E", "#FFE066"),
        (( 0.42,  0.14, 0.78), 0.27, 0.23, 1.42, "#343742", "#FF6B18", "#FFD858"),
        (( 0.08, -0.40, 0.48), 0.21, 0.18, 0.82, "#414452", "#FF8E24", "#FFE678"),
        ((-0.24,  0.34, 0.54), 0.22, 0.19, 0.94, "#3B3E4A", "#FF741A", "#FFD454"),
        (( 0.28, -0.26, 0.36), 0.16, 0.14, 0.58, "#464956", "#FF9A2C", "#FFEC88"),
    ]
    for (x, y, cz), rb, rt, h, rock_c, lava_c, core_c in segs_info:
        add_cyl(bm, (x, y, cz), rb, rt, h, segs=6, color=rock_c)
        add_cyl(bm, (x, y, cz - h * 0.18), rb * 0.99, rt * 1.03, 0.06, segs=6, color=lava_c)
        add_cyl(bm, (x, y, cz + h * 0.5 + 0.02), rt * 0.88, rt * 0.76, 0.08, segs=6, color=lava_c)
        add_cyl(bm, (x, y, cz + h * 0.5 + 0.05), rt * 0.48, rt * 0.40, 0.05, segs=6, color=core_c)
    return export_prop("prop_magma_pillar", bm)


def build_dead_tree():
    bm = ac.new_bmesh()
    rng = random.Random(311)
    # 荒野・墓地のねじれ古枯れ木＋根張り＋樹洞＋枝先の小枝
    trunk_pts = [
        (0.00,  0.00, 0.00, 0.38),
        (0.05, -0.03, 0.65, 0.27),
        (-0.04, 0.02, 1.35, 0.20),
        (-0.14, 0.06, 2.05, 0.14),
        (-0.10, 0.08, 2.68, 0.08),
        (-0.02, 0.05, 3.12, 0.03),
    ]
    for i in range(len(trunk_pts) - 1):
        p0, p1 = trunk_pts[i][:3], trunk_pts[i + 1][:3]
        ac.add_cone_cyl(bm, p0, p1, trunk_pts[i][3], trunk_pts[i + 1][3], segments=8, color="#5A4B42" if i % 2 == 0 else "#4F423A", smooth=False)
    # 樹洞（ダーク穴）
    ac.add_ellipsoid(bm, (0.04, -0.20, 1.05), (0.09, 0.06, 0.14), u_seg=7, v_seg=5, color="#261F1C")
    # 突き出た根 5 本
    for k in range(5):
        ang = k * 2 * math.pi / 5.0 + 0.25
        mid = (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 0.14)
        end = (math.cos(ang + 0.1) * 0.72, math.sin(ang + 0.1) * 0.72, 0.02)
        ac.add_cone_cyl(bm, (0, 0, 0.28), mid, 0.14, 0.08, segments=6, color="#4E4038")
        ac.add_cone_cyl(bm, mid, end, 0.08, 0.03, segments=5, color="#42362F")
    # 枯れ枝＋分岐小枝
    branches = [
        ((-0.04, 0.02, 1.42), (-0.88, -0.24, 2.12), 0.11, 0.04),
        ((-0.88, -0.24, 2.12), (-1.28, -0.05, 2.52), 0.04, 0.015),
        ((-0.56, -0.14, 1.84), (-0.82, 0.24, 2.38), 0.042, 0.015),
        ((-0.09, 0.04, 1.76), ( 0.80, -0.18, 2.48), 0.10, 0.038),
        (( 0.80, -0.18, 2.48), (1.16, 0.16, 2.86), 0.038, 0.014),
        (( 0.44, -0.09, 2.16), (0.68, -0.52, 2.62), 0.04, 0.015),
        ((-0.12, 0.06, 2.12), (-0.42, 0.64, 2.90), 0.082, 0.026),
        ((-0.28, 0.36, 2.52), (-0.12, 0.76, 3.06), 0.036, 0.014),
    ]
    for p0, p1, r0, r1 in branches:
        ac.add_cone_cyl(bm, p0, p1, r0, r1, segments=6, color="#66564C", smooth=False)
    # 根元の枯れ草石
    for k in range(3):
        a = k * 2.1 + 0.4
        ac.add_icosphere(bm, (math.cos(a) * 0.46, math.sin(a) * 0.46, 0.10), (0.14, 0.12, 0.09), subdivisions=1, noise=0.14, rng=rng, color="#6E7075")
    return export_prop("prop_dead_tree", bm)


def build_gravestone():
    """オリジナルの苔むした古代ルーン記念碑（十字不使用。階段状台座＋楔形石碑＋発光ルーン結晶帯）"""
    bm = ac.new_bmesh()
    rng = random.Random(312)
    # 2段の階段状台座
    ac.add_box(bm, (0, 0, 0.09), (1.12, 0.76, 0.18), color="#686C76")
    ac.add_box(bm, (0, 0, 0.24), (0.90, 0.56, 0.14), color="#7E828C")
    tilt = Euler((math.radians(3.5), math.radians(-5.0), math.radians(2.0)), "XYZ").to_matrix()
    # 楔形・面取りの記念石碑（六角柱を縦扁平に配置）
    ac.add_box(bm, (0, 0, 0.74), (0.68, 0.24, 0.88), color="#9296A0", rot_mat=tilt)
    add_cyl(bm, (0.04, 0, 1.24), 0.34, 0.18, 0.26, segs=6, color="#868A94", rot_mat=tilt)
    ac.add_box(bm, (0.05, 0, 1.40), (0.28, 0.18, 0.10), color="#A4A8B2", rot_mat=tilt)
    # 正面の幾何ルーン模様（菱形＋縦線＋横刻み。十字架にしない）
    ac.add_box(bm, (0.01, -0.125, 0.90), (0.24, 0.036, 0.24), color="#48505C",
               rot_mat=tilt @ Euler((0, math.radians(45), 0), "XYZ").to_matrix())
    ac.add_box(bm, (0.01, -0.138, 0.90), (0.14, 0.03, 0.14), color="#5CE2D6",
               rot_mat=tilt @ Euler((0, math.radians(45), 0), "XYZ").to_matrix())
    for lz in (0.60, 0.48):
        ac.add_box(bm, (0.0, -0.128, lz), (0.36 if lz > 0.5 else 0.22, 0.03, 0.042), color="#5CE2D6", rot_mat=tilt)
    # 側面の小さな石灯の欠片＋苔＋小石
    ac.add_crystal_prism(bm, (0.38, -0.16, 0.18), (0.18, -0.08, 1.0), 0.34, 0.09, color="#6EE8DC")
    for p, sc in (((-0.38, -0.22, 0.22), (0.18, 0.14, 0.10)), ((0.22, -0.10, 1.32), (0.14, 0.12, 0.07)), ((-0.26, 0.14, 0.86), (0.09, 0.08, 0.14))):
        ac.add_icosphere(bm, p, sc, subdivisions=1, noise=0.14, rng=rng, color="#569248")
    return export_prop("prop_gravestone", bm)


def build_barrel_stack():
    bm = ac.new_bmesh()
    def add_barrel(center, rot_mat=None):
        c = Vector(center)
        r = rot_mat if rot_mat is not None else Matrix.Identity(3)
        add_cyl(bm, c + r @ Vector((0, 0, -0.22)), 0.255, 0.315, 0.44, segs=14, color="#8E5B32", smooth=True, rot_mat=r)
        add_cyl(bm, c + r @ Vector((0, 0,  0.22)), 0.315, 0.255, 0.44, segs=14, color="#9F673A", smooth=True, rot_mat=r)
        # 天板・底板（少し窪んだ濃い木色）
        add_cyl(bm, c + r @ Vector((0, 0,  0.42)), 0.22, 0.22, 0.04, segs=14, color="#6B4223", rot_mat=r)
        add_cyl(bm, c + r @ Vector((0, 0, -0.42)), 0.22, 0.22, 0.04, segs=14, color="#6B4223", rot_mat=r)
        # 4 本の鉄タガ
        for z, rad in ((-0.34, 0.278), (-0.12, 0.312), (0.12, 0.312), (0.34, 0.278)):
            add_cyl(bm, c + r @ Vector((0, 0, z)), rad, rad, 0.048, segs=14, color="#3A404B", rot_mat=r)
        # 栓
        add_cyl(bm, c + r @ Vector((0, -0.318, 0.0)), 0.042, 0.036, 0.05, segs=7, color="#C89E68",
                rot_mat=r @ Euler((math.radians(90), 0, 0), "XYZ").to_matrix())

    add_barrel((-0.34,  0.00, 0.44))
    add_barrel(( 0.34, -0.06, 0.44))
    add_barrel(( 0.00, -0.03, 1.18), Euler((0, math.radians(90), math.radians(14)), "XYZ").to_matrix())
    # 転がり止めの木製くさび 2 個
    ac.add_box(bm, (-0.16, -0.26, 0.90), (0.10, 0.14, 0.09), color="#6E4628")
    ac.add_box(bm, ( 0.16,  0.20, 0.90), (0.10, 0.14, 0.09), color="#6E4628")
    return export_prop("prop_barrel_stack", bm)


def build_crate_wood():
    bm = ac.new_bmesh()
    def add_crate(center, s, rot_mat=None):
        c = Vector(center)
        r = rot_mat if rot_mat is not None else Matrix.Identity(3)
        ac.add_box(bm, c, (s * 0.90, s * 0.90, s * 0.90), color="#C49258", rot_mat=r)
        # 板目溝ストライプ（前後左右）
        for off in (-s * 0.22, 0.0, s * 0.22):
            ac.add_box(bm, c + r @ Vector((0, 0, off)), (s * 0.915, s * 0.915, s * 0.04), color="#9C6D3C", rot_mat=r)
        t = s * 0.105
        for sx in (-1, 1):
            for sy in (-1, 1):
                ac.add_box(bm, c + r @ Vector((sx * s * 0.45, sy * s * 0.45, 0)), (t, t, s), color="#80542E", rot_mat=r)
                # 金属コーナー金具
                for sz in (-1, 1):
                    ac.add_box(bm, c + r @ Vector((sx * s * 0.46, sy * s * 0.46, sz * s * 0.45)), (t * 1.12, t * 1.12, t * 0.95), color="#4A525E", rot_mat=r)
        inner_l = s - t * 2.02
        for sz in (-1, 1):
            for sy in (-1, 1):
                ac.add_box(bm, c + r @ Vector((0, sy * s * 0.45, sz * s * 0.45)), (inner_l, t * 0.96, t * 0.96), color="#8A5B32", rot_mat=r)
            for sx in (-1, 1):
                ac.add_box(bm, c + r @ Vector((sx * s * 0.45, 0, sz * s * 0.45)), (t * 0.96, inner_l, t * 0.96), color="#8A5B32", rot_mat=r)
        # 正面・背面の斜め筋交い＋荷札
        for sy in (-1, 1):
            diag_r = r @ Euler((0, math.radians(45 * sy), 0), "XYZ").to_matrix()
            ac.add_box(bm, c + r @ Vector((0, sy * s * 0.465, 0)), (s * 0.96, t * 0.48, t * 0.72), color="#724826", rot_mat=diag_r)
        ac.add_box(bm, c + r @ Vector((s * 0.14, -s * 0.475, s * 0.16)), (s * 0.24, t * 0.25, s * 0.18), color="#F2E4C2", rot_mat=r)

    add_crate((0.0, 0.0, 0.45), 0.90)
    add_crate((0.12, -0.05, 1.18), 0.56, Euler((0, 0, math.radians(22)), "XYZ").to_matrix())
    return export_prop("prop_crate_wood", bm)


def render_preview(glb_list):
    from PIL import Image, ImageDraw

    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 280
    scene.render.resolution_y = 260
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

    tmp_dir = "/tmp/p3_props_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols, rows = 5, 3
    W, H = 280, 260
    canvas = Image.new("RGB", (cols * W, 40 + rows * (H + 26)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "P3 v2 Exploration / Camp / Item Props (13 non-job GLB models — prop_tent protected)", fill=(28, 30, 36))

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
        cam_data.ortho_scale = span * 1.28
        dist = span * 3.0

        r, c = idx // cols, idx % cols
        ox, oy = c * W, 40 + r * (H + 26)
        draw.text((ox + 8, oy + 4), label, fill=(25, 28, 35))
        v = Vector((0.68, -0.76, 0.44)).normalized()
        cam_obj.location = ctr + v * dist
        cam_obj.rotation_euler = (ctr - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        out_p = os.path.join(tmp_dir, f"{label}.png")
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        canvas.paste(Image.open(out_p).convert("RGB"), (ox, oy + 22))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({canvas.size})")


def main():
    # 注: prop_tent は art/jobs/prop_field_set2.yaml が管理しているため上書きしない
    builders = [
        ("prop_campfire_lit", build_campfire),
        ("prop_chest", build_chest),
        ("prop_capsule", build_capsule),
        ("prop_potion", build_potion),
        ("prop_signpost_town", build_signpost_town),
        ("prop_lantern_stone", build_lantern_stone),
        ("prop_torii", build_torii),
        ("prop_volcano_rock", build_volcano_rock),
        ("prop_magma_pillar", build_magma_pillar),
        ("prop_dead_tree", build_dead_tree),
        ("prop_gravestone", build_gravestone),
        ("prop_barrel_stack", build_barrel_stack),
        ("prop_crate_wood", build_crate_wood),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview(glbs)


if __name__ == "__main__":
    main()
