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
    # 炭床
    add_cyl(bm, (0, 0, 0.04), 0.54, 0.48, 0.08, segs=10, color="#3A3538")
    # 囲み石 8 個
    for k in range(8):
        ang = k * 2 * math.pi / 8.0
        ac.add_icosphere(bm, (math.cos(ang) * 0.54, math.sin(ang) * 0.54, 0.13),
                         (0.18, 0.15, 0.13), subdivisions=1, noise=0.14, rng=rng, color="#7D8088")
    # 組んだ薪 5 本
    for k in range(5):
        ang = k * 2 * math.pi / 5.0 + 0.2
        p0 = (math.cos(ang) * 0.42, math.sin(ang) * 0.42, 0.08)
        p1 = (math.cos(ang + 0.4) * 0.06, math.sin(ang + 0.4) * 0.06, 0.42)
        ac.add_cone_cyl(bm, p0, p1, 0.07, 0.055, segments=6, color="#6B4426", smooth=False)
    # 中央の燃える薪・炎の芯（トゥーン火柱）
    add_cyl(bm, (0, 0, 0.46), 0.24, 0.02, 0.62, segs=7, color="#F26A21", smooth=False)
    add_cyl(bm, (0.06, -0.04, 0.42), 0.15, 0.01, 0.44, segs=6, color="#FFA72B", smooth=False)
    add_cyl(bm, (-0.04, 0.03, 0.34), 0.11, 0.01, 0.30, segs=6, color="#FFE666", smooth=False)
    return export_prop("prop_campfire_lit", bm)


def build_tent():
    bm = ac.new_bmesh()
    # Aフレーム探検テント（オレンジ×クリーム、正面 -Y に三角入口）
    W, D, H = 2.2, 2.6, 1.65
    # 地面シート
    ac.add_box(bm, (0, 0, 0.03), (W + 0.16, D + 0.16, 0.06), color="#5B6948")
    # 三角プリズム本体（前後端面＋左右斜面）
    v0 = bm.verts.new((-W * 0.5, -D * 0.5, 0.06))
    v1 = bm.verts.new(( W * 0.5, -D * 0.5, 0.06))
    v2 = bm.verts.new(( 0.0,     -D * 0.5, H))
    v3 = bm.verts.new((-W * 0.5,  D * 0.5, 0.06))
    v4 = bm.verts.new(( W * 0.5,  D * 0.5, 0.06))
    v5 = bm.verts.new(( 0.0,      D * 0.5, H))
    f_l = bm.faces.new((v3, v0, v2, v5))
    f_r = bm.faces.new((v1, v4, v5, v2))
    f_b = bm.faces.new((v4, v3, v5))
    f_f = bm.faces.new((v0, v1, v2))
    f_bot = bm.faces.new((v0, v3, v4, v1))
    bmesh.ops.recalc_face_normals(bm, faces=[f_l, f_r, f_b, f_f, f_bot])
    ac.paint_faces(bm, [f_l, f_r, f_b], "#E07D32")
    ac.paint_faces(bm, [f_f], "#F5E8C8")
    ac.paint_faces(bm, [f_bot], "#5B6948")
    # クリームの棟カバー＋両サイドのストライプ帯
    ac.add_box(bm, (0, 0, H - 0.02), (0.28, D + 0.08, 0.14), color="#FFF2D6")
    # 正面入口の暗い開口＋巻き上げフラップ
    ac.add_box(bm, (0, -D * 0.5 - 0.02, 0.62), (0.86, 0.06, 1.06), color="#2D2C36")
    for sx in (-1, 1):
        add_cyl(bm, (sx * 0.50, -D * 0.5 - 0.05, 0.66), 0.08, 0.07, 1.02, segs=7, color="#D46C24",
                rot_mat=Euler((0, sx * math.radians(-16), 0), "XYZ").to_matrix())
    # 前後の木製支柱＋ペグ 4 本
    for sy in (-1, 1):
        add_cyl(bm, (0, sy * (D * 0.5 + 0.04), H * 0.52), 0.045, 0.04, H + 0.08, segs=6, color="#6B4626")
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, (sx * (W * 0.5 + 0.22), sy * (D * 0.5 - 0.15), 0.12), 0.03, 0.015, 0.24, segs=5, color="#8C6239")
    return export_prop("prop_tent", bm)


def build_chest():
    bm = ac.new_bmesh()
    W, D, H = 1.05, 0.68, 0.50
    # 木箱下部
    ac.add_box(bm, (0, 0, H * 0.5), (W, D, H), color="#8C5328")
    # かまぼこ蓋（半円柱を X 軸沿いに）
    add_cyl(bm, (0, 0, H), D * 0.485, D * 0.485, W - 0.02, segs=12, color="#9E5E2E", smooth=False,
            rot_mat=Euler((0, math.radians(90), 0), "XYZ").to_matrix())
    # 金色補強バンド（左右＋中央、端面が木蓋と完全一致しないよう内側に配置）
    for sx in (-W * 0.41, 0.0, W * 0.41):
        ac.add_box(bm, (sx, 0, H * 0.5), (0.09, D + 0.04, H + 0.02), color="#E2B23E")
        add_cyl(bm, (sx, 0, H), D * 0.515, D * 0.515, 0.09, segs=12, color="#E2B23E", smooth=False,
                rot_mat=Euler((0, math.radians(90), 0), "XYZ").to_matrix())
    # 金色底縁＋正面鍵前プレート
    ac.add_box(bm, (0, 0, 0.04), (W + 0.06, D + 0.06, 0.08), color="#C9982E")
    ac.add_box(bm, (0, -D * 0.5 - 0.04, H - 0.02), (0.24, 0.08, 0.26), color="#F2C84B")
    ac.add_box(bm, (0, -D * 0.5 - 0.08, H - 0.02), (0.09, 0.04, 0.11), color="#3A2C1E")
    return export_prop("prop_chest", bm)


def build_capsule():
    bm = ac.new_bmesh()
    # 赤×白の捕獲カプセル（少し傾けて置いて見栄え良く）
    tilt = Euler((math.radians(10), math.radians(-12), 0), "XYZ").to_matrix()
    ctr = Vector((0, 0, 0.28))
    ret = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.28)
    vset = set(ret["verts"])
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for v in ret["verts"]:
        v.co = tilt @ v.co + ctr
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = True
        local_z = (tilt.transposed() @ (f.calc_center_median() - ctr)).z
        if abs(local_z) < 0.052:
            ac.paint_faces(bm, [f], "#2C303A")
        elif local_z >= 0.052:
            ac.paint_faces(bm, [f], "#E34238")
        else:
            ac.paint_faces(bm, [f], "#F6F8FB")
    # 正面ボタン
    btn_c = ctr + tilt @ Vector((0, -0.275, 0))
    add_cyl(bm, btn_c, 0.075, 0.075, 0.04, segs=10, color="#2C303A",
            rot_mat=tilt @ Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    add_cyl(bm, ctr + tilt @ Vector((0, -0.292, 0)), 0.050, 0.050, 0.03, segs=10, color="#FFFFFF",
            rot_mat=tilt @ Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    return export_prop("prop_capsule", bm)


def build_potion():
    bm = ac.new_bmesh()
    # 丸フラスコ型の回復薬ボトル（青緑液・白ガラス縁・コルク栓・革帯）
    ac.add_ellipsoid(bm, (0, 0, 0.22), (0.22, 0.22, 0.21), u_seg=12, v_seg=8, color="#3EC8E8", smooth=True)
    # ガラス肩＋首
    add_cyl(bm, (0, 0, 0.44), 0.11, 0.085, 0.14, segs=10, color="#D8F3FA", smooth=True)
    add_cyl(bm, (0, 0, 0.52), 0.11, 0.11, 0.045, segs=10, color="#EBF9FD", smooth=False)
    # コルク栓
    add_cyl(bm, (0, 0, 0.59), 0.075, 0.085, 0.11, segs=8, color="#B8834B", smooth=False)
    # 十字回復ラベル（正面 -Y）
    ac.add_box(bm, (0, -0.215, 0.22), (0.16, 0.03, 0.16), color="#FFF9EC")
    ac.add_box(bm, (0, -0.230, 0.22), (0.10, 0.02, 0.035), color="#E64A4A")
    ac.add_box(bm, (0, -0.230, 0.22), (0.035, 0.02, 0.10), color="#E64A4A")
    return export_prop("prop_potion", bm)


def build_signpost_town():
    bm = ac.new_bmesh()
    # 屋根付きの町案内掲示板
    for sx in (-0.68, 0.68):
        ac.add_box(bm, (sx, 0, 0.10), (0.26, 0.26, 0.20), color="#8A8D94")
        ac.add_box(bm, (sx, 0, 1.02), (0.14, 0.14, 1.75), color="#6B4628")
    # 掲示板本体＋紙貼り紙 3 枚
    ac.add_box(bm, (0, 0, 1.18), (1.36, 0.10, 0.88), color="#8F5E34")
    ac.add_box(bm, (0, 0, 1.18), (1.20, 0.12, 0.72), color="#B8834E")
    for px, pz, pw, ph, col in (
        (-0.32, 1.24, 0.34, 0.42, "#FFF6DE"),
        ( 0.12, 1.28, 0.36, 0.32, "#F6E7C4"),
        ( 0.34, 1.02, 0.30, 0.24, "#E8F4DC"),
    ):
        ac.add_box(bm, (px, -0.068, pz), (pw, 0.02, ph), color=col)
    # 小さな切妻屋根（左右の斜面）
    for sy in (-1, 1):
        rot = Euler((math.radians(-sy * 26), 0, 0), "XYZ").to_matrix()
        ac.add_box(bm, (0, sy * 0.24, 1.90), (1.72, 0.56, 0.08), color="#3A5F8C", rot_mat=rot)
    ac.add_box(bm, (0, 0, 2.02), (1.76, 0.14, 0.10), color="#2B486B")
    return export_prop("prop_signpost_town", bm)


def build_lantern_stone():
    bm = ac.new_bmesh()
    # 日本庭園・参道の石灯籠（高さ約 1.75m）
    add_cyl(bm, (0, 0, 0.10), 0.42, 0.36, 0.20, segs=6, color="#8D9094")
    add_cyl(bm, (0, 0, 0.52), 0.17, 0.15, 0.68, segs=8, color="#A0A3A8")
    add_cyl(bm, (0, 0, 0.92), 0.20, 0.34, 0.16, segs=6, color="#8D9094")
    # 火袋（暖かい光＋4本角柱）
    ac.add_box(bm, (0, 0, 1.18), (0.34, 0.34, 0.34), color="#FFE082")
    for sx in (-0.16, 0.16):
        for sy in (-0.16, 0.16):
            ac.add_box(bm, (sx, sy, 1.18), (0.07, 0.07, 0.38), color="#8C8F94")
    # 笠（六角屋根）＋宝珠
    add_cyl(bm, (0, 0, 1.48), 0.52, 0.18, 0.26, segs=6, color="#7E8287")
    add_cyl(bm, (0, 0, 1.66), 0.12, 0.02, 0.18, segs=8, color="#989BA0")
    # 苔アクセント
    ac.add_ellipsoid(bm, (0.24, -0.14, 1.44), (0.14, 0.12, 0.05), u_seg=6, v_seg=4, color="#5C9948", smooth=False)
    return export_prop("prop_lantern_stone", bm)


def build_torii():
    bm = ac.new_bmesh()
    # 朱塗りの鳥居（高さ 3.5m、幅 3.6m）
    for sx in (-1.15, 1.15):
        # 亀腹（黒い石礎）
        add_cyl(bm, (sx, 0, 0.22), 0.32, 0.26, 0.44, segs=10, color="#3A3D45")
        # 朱柱
        add_cyl(bm, (sx, 0, 1.72), 0.20, 0.17, 2.76, segs=10, color="#D9362E")
    # 貫（下横木）＋額束（中央札）
    ac.add_box(bm, (0, 0, 2.52), (3.10, 0.22, 0.22), color="#D9362E")
    ac.add_box(bm, (0, 0, 2.86), (0.32, 0.26, 0.46), color="#2A2D36")
    ac.add_box(bm, (0, -0.14, 2.86), (0.22, 0.04, 0.34), color="#E6B945")
    # 笠木（上大横木：朱の下層＋黒の上層＋両端反り上げ）
    ac.add_box(bm, (0, 0, 3.12), (3.65, 0.36, 0.20), color="#D9362E")
    ac.add_box(bm, (0, 0, 3.28), (3.85, 0.42, 0.16), color="#282B34")
    for sx in (-1, 1):
        rot = Euler((0, sx * math.radians(-16), 0), "XYZ").to_matrix()
        ac.add_box(bm, (sx * 1.98, 0, 3.36), (0.48, 0.42, 0.16), color="#282B34", rot_mat=rot)
    return export_prop("prop_torii", bm)


def build_volcano_rock():
    bm = ac.new_bmesh()
    rng = random.Random(309)
    # 暗い黒玄武岩クラスター＋赤熱亀裂コア
    ac.add_icosphere(bm, (0, 0, 0.58), (0.85, 0.78, 0.68), subdivisions=2, noise=0.18, rng=rng,
                     color="#3B3D47", top_color="#4E515E", top_thresh=0.55)
    ac.add_icosphere(bm, (-0.64, -0.26, 0.34), (0.44, 0.38, 0.36), subdivisions=1, noise=0.16, rng=rng, color="#343640")
    ac.add_icosphere(bm, (0.62, 0.22, 0.30), (0.40, 0.36, 0.32), subdivisions=1, noise=0.16, rng=rng, color="#424552")
    # 溶岩の赤い光筋（岩の割れ目）
    ac.add_box(bm, (-0.18, -0.74, 0.42), (0.14, 0.12, 0.48), color="#FF6A1A",
               rot_mat=Euler((0, math.radians(18), 0), "XYZ").to_matrix())
    ac.add_box(bm, (0.28, -0.66, 0.55), (0.12, 0.12, 0.36), color="#FF9E2C",
               rot_mat=Euler((0, math.radians(-24), 0), "XYZ").to_matrix())
    return export_prop("prop_volcano_rock", bm)


def build_magma_pillar():
    bm = ac.new_bmesh()
    rng = random.Random(310)
    # 黒岩の台座＋六角柱状節理の溶岩柱（下から上へ赤橙の熱グラデーション）
    ac.add_icosphere(bm, (0, 0, 0.18), (0.76, 0.72, 0.24), subdivisions=1, noise=0.14, rng=rng, color="#32343D")
    segs_info = [
        ((0.00,  0.00, 0.95), 0.34, 0.30, 1.75, "#3E414C", "#FF6418"),
        ((-0.40, -0.14, 0.60), 0.24, 0.22, 1.05, "#464956", "#FF8A24"),
        (( 0.40,  0.12, 0.72), 0.26, 0.23, 1.30, "#383B45", "#FF761E"),
        (( 0.08, -0.38, 0.44), 0.20, 0.18, 0.72, "#444754", "#FFA834"),
    ]
    for (x, y, cz), rb, rt, h, rock_c, lava_c in segs_info:
        add_cyl(bm, (x, y, cz), rb, rt, h, segs=6, color=rock_c)
        # 柱の上端溶岩溜まり
        add_cyl(bm, (x, y, cz + h * 0.5 + 0.03), rt * 0.85, rt * 0.72, 0.08, segs=6, color=lava_c)
    return export_prop("prop_magma_pillar", bm)


def build_dead_tree():
    bm = ac.new_bmesh()
    # ねじれた荒野・墓地の枯れ木（高さ約 3.2m）
    trunk_pts = [
        (0.00,  0.00, 0.00, 0.34),
        (0.04, -0.02, 0.75, 0.24),
        (-0.06, 0.03, 1.55, 0.18),
        (-0.14, 0.06, 2.25, 0.12),
        (-0.08, 0.08, 2.85, 0.05),
    ]
    for i in range(len(trunk_pts) - 1):
        p0, p1 = trunk_pts[i][:3], trunk_pts[i + 1][:3]
        ac.add_cone_cyl(bm, p0, p1, trunk_pts[i][3], trunk_pts[i + 1][3], segments=7, color="#5A4B42", smooth=False)
    # 突き出た根 3 本
    for k in range(3):
        ang = k * 2 * math.pi / 3.0 + 0.3
        ac.add_cone_cyl(bm, (0, 0, 0.24), (math.cos(ang) * 0.65, math.sin(ang) * 0.65, 0.04), 0.14, 0.04, segments=6, color="#4E4038")
    # 枯れ枝 4 本＋小枝
    branches = [
        ((-0.05, 0.02, 1.48), (-0.92, -0.25, 2.20), 0.11, 0.03),
        ((-0.08, 0.04, 1.80), ( 0.82, -0.18, 2.55), 0.10, 0.028),
        ((-0.12, 0.05, 2.15), (-0.42,  0.65, 2.95), 0.08, 0.022),
        (( 0.42, -0.10, 2.22), (0.95,  0.32, 2.75), 0.05, 0.018),
        ((-0.52, -0.14, 1.88), (-1.05, 0.18, 2.48), 0.05, 0.018),
    ]
    for p0, p1, r0, r1 in branches:
        ac.add_cone_cyl(bm, p0, p1, r0, r1, segments=6, color="#66564C", smooth=False)
    return export_prop("prop_dead_tree", bm)


def build_gravestone():
    bm = ac.new_bmesh()
    rng = random.Random(312)
    # 苔むした古い洋風墓石（少し傾けて雰囲気を出す）
    ac.add_box(bm, (0, 0, 0.10), (0.96, 0.64, 0.20), color="#6E7078")
    tilt = Euler((math.radians(4), math.radians(-6), math.radians(3)), "XYZ").to_matrix()
    ac.add_box(bm, (0, 0, 0.64), (0.68, 0.22, 0.92), color="#92959E", rot_mat=tilt)
    add_cyl(bm, (0.04, 0, 1.10), 0.34, 0.34, 0.22, segs=12, color="#92959E",
            rot_mat=tilt @ Euler((math.radians(90), 0, 0), "XYZ").to_matrix())
    # 正面十字レリーフ
    ac.add_box(bm, (0.02, -0.12, 0.84), (0.08, 0.04, 0.36), color="#6B6E76", rot_mat=tilt)
    ac.add_box(bm, (0.02, -0.12, 0.92), (0.24, 0.04, 0.08), color="#6B6E76", rot_mat=tilt)
    # 苔と小石
    ac.add_icosphere(bm, (-0.34, -0.20, 0.18), (0.16, 0.14, 0.10), subdivisions=1, noise=0.14, rng=rng, color="#558C46")
    ac.add_icosphere(bm, (0.28, -0.10, 1.24), (0.14, 0.12, 0.07), subdivisions=1, noise=0.12, rng=rng, color="#5B944B")
    return export_prop("prop_gravestone", bm)


def build_barrel_stack():
    bm = ac.new_bmesh()
    # 木樽 3 個の積み上げ（下に 2 個立ち＋上に 1 個横置き）
    def add_barrel(center, rot_mat=None):
        c = Vector(center)
        r = rot_mat if rot_mat is not None else Matrix.Identity(3)
        add_cyl(bm, c + r @ Vector((0, 0, -0.22)), 0.26, 0.31, 0.44, segs=10, color="#8E5B32", rot_mat=r)
        add_cyl(bm, c + r @ Vector((0, 0,  0.22)), 0.31, 0.26, 0.44, segs=10, color="#9C6538", rot_mat=r)
        for z in (-0.28, 0.28):
            add_cyl(bm, c + r @ Vector((0, 0, z)), 0.30, 0.30, 0.06, segs=10, color="#3C424D", rot_mat=r)

    add_barrel((-0.34,  0.00, 0.44))
    add_barrel(( 0.34, -0.06, 0.44))
    add_barrel(( 0.00, -0.03, 1.18), Euler((0, math.radians(90), math.radians(14)), "XYZ").to_matrix())
    return export_prop("prop_barrel_stack", bm)


def build_crate_wood():
    bm = ac.new_bmesh()
    # 補強木枠と筋交い付き補給木箱（2 段：大箱＋斜め置き小箱）
    def add_crate(center, s, rot_mat=None):
        c = Vector(center)
        r = rot_mat if rot_mat is not None else Matrix.Identity(3)
        ac.add_box(bm, c, (s * 0.92, s * 0.92, s * 0.92), color="#C49258", rot_mat=r)
        t = s * 0.11
        # 12 本の外枠角材（横木を縦柱の内側に収めてコーナー Z-fighting を完全防止）
        for sx in (-1, 1):
            for sy in (-1, 1):
                ac.add_box(bm, c + r @ Vector((sx * s * 0.45, sy * s * 0.45, 0)), (t, t, s), color="#8A5B32", rot_mat=r)
        inner_l = s - t * 2.02
        for sz in (-1, 1):
            for sy in (-1, 1):
                ac.add_box(bm, c + r @ Vector((0, sy * s * 0.45, sz * s * 0.45)), (inner_l, t * 0.96, t * 0.96), color="#8A5B32", rot_mat=r)
            for sx in (-1, 1):
                ac.add_box(bm, c + r @ Vector((sx * s * 0.45, 0, sz * s * 0.45)), (t * 0.96, inner_l, t * 0.96), color="#8A5B32", rot_mat=r)
        # 正面斜め筋交い
        diag_r = r @ Euler((0, math.radians(45), 0), "XYZ").to_matrix()
        ac.add_box(bm, c + r @ Vector((0, -s * 0.47, 0)), (s * 0.98, t * 0.55, t * 0.80), color="#7A4E2A", rot_mat=diag_r)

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
    draw.text((16, 12), "P3 Wave 1 Exploration / Camp / Item Props (14 GLB models re-imported — 3/4 Front)", fill=(28, 30, 36))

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
    builders = [
        ("prop_campfire_lit", build_campfire),
        ("prop_tent", build_tent),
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
