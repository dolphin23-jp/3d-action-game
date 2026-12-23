"""
P1 縦切り（拠点の町 1）用の町小物 8 点を Blender 4.0.2 で生成するスクリプト。
すべて 1,500 三角形以下、単一材質・頂点カラー（COLOR_0、sRGB 直接記載）・足もと原点。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p1_town_props/build_town_props.py

出力（public/models/prop/）:
  - prop_well.glb         (石組の井戸)
  - prop_bench.glb        (木製ベンチ)
  - prop_streetlamp.glb   (町の街灯)
  - prop_bridge_wood.glb  (木の太鼓橋)
  - prop_stall.glb        (露店屋台)
  - prop_fountain.glb     (石の広場噴水)
  - prop_mailbox.glb      (赤い郵便ポスト)
  - prop_flowerbed.glb    (石枠の花壇)
  - art/concept/p1_town_props/p1_town_props_preview.png
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

OUT_DIR = os.path.join(ac.REPO_ROOT, "public", "models", "prop")
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p1_town_props", "p1_town_props_preview.png")


def add_cylinder(bm, center, radius_bot, radius_top, height, segs=10, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                                radius1=radius_bot, radius2=radius_top, depth=height)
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


def export_prop(name, bm, out_glb):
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
    print(f"[PROP] {name:16s} tris={tris:4d} size={kb:3d}KB dims=({w:.2f}w x {d:.2f}d x {h:.2f}h) -> {out_glb}")
    return tris


def build_well():
    bm = ac.new_bmesh()
    # 石組井戸枠（8 角×2 段＋縁石＋水面）
    add_cylinder(bm, (0, 0, 0.36), 0.72, 0.68, 0.72, segs=10, color="#928e88")
    add_cylinder(bm, (0, 0, 0.76), 0.78, 0.78, 0.14, segs=10, color="#b6b0a6")
    add_cylinder(bm, (0, 0, 0.835), 0.56, 0.56, 0.03, segs=10, color="#3a9ad8")  # 水面
    # 左右の柱＋横軸＋ロープ＋木桶
    for sx in (-0.64, 0.64):
        ac.add_box(bm, (sx, 0, 1.32), (0.14, 0.14, 1.38), color="#754c2e")
    add_cylinder(bm, (0, 0, 1.56), 0.07, 0.07, 1.36, segs=8, color="#8f623c",
                 rot_mat=Matrix.Rotation(math.radians(90), 4, "Y"))
    ac.add_box(bm, (0.76, 0, 1.56), (0.14, 0.06, 0.06), color="#50545a")
    ac.add_box(bm, (0.82, 0, 1.44), (0.06, 0.06, 0.28), color="#50545a")
    ac.add_box(bm, (0, 0, 1.32), (0.04, 0.04, 0.44), color="#d4b882")
    add_cylinder(bm, (0, 0, 1.00), 0.15, 0.19, 0.28, segs=8, color="#9e6d40")
    add_cylinder(bm, (0, 0, 1.06), 0.185, 0.185, 0.04, segs=8, color="#4c5058")
    # 切妻小屋根（A 型ピッチ・赤茶瓦）
    for side in (-1, 1):
        rot = Matrix.Rotation(math.radians(-side * 32), 4, "X")
        ac.add_box(bm, (0, side * 0.44, 2.02), (1.76, 1.08, 0.12), color="#c8582c", rot_mat=rot)
    ac.add_box(bm, (0, 0, 2.34), (1.82, 0.22, 0.16), color="#e2703c")
    return export_prop("prop_well", bm, os.path.join(OUT_DIR, "prop_well.glb"))


def build_bench():
    bm = ac.new_bmesh()
    # 座面木板 3 枚＋背もたれ木板 2 枚
    for dy in (-0.18, 0.0, 0.18):
        ac.add_box(bm, (0, dy, 0.46), (1.62, 0.15, 0.06), color="#a66e3c")
    rot_b = Matrix.Rotation(math.radians(-14), 4, "X")
    for dz, dy in ((0.70, 0.26), (0.86, 0.30)):
        ac.add_box(bm, (0, dy, dz), (1.62, 0.06, 0.14), color="#b87c46", rot_mat=rot_b)
    # 左右の鋳鉄脚＆アームレスト
    for sx in (-0.66, 0.66):
        ac.add_box(bm, (sx, -0.22, 0.23), (0.07, 0.07, 0.46), color="#3f4650")
        ac.add_box(bm, (sx,  0.22, 0.23), (0.07, 0.07, 0.46), color="#3f4650")
        ac.add_box(bm, (sx,  0.00, 0.42), (0.07, 0.54, 0.07), color="#3f4650")
        ac.add_box(bm, (sx,  0.27, 0.68), (0.06, 0.06, 0.52), color="#3f4650", rot_mat=rot_b)
        ac.add_box(bm, (sx, -0.20, 0.56), (0.06, 0.06, 0.24), color="#3f4650")
        ac.add_box(bm, (sx,  0.02, 0.66), (0.08, 0.52, 0.06), color="#3f4650")
    return export_prop("prop_bench", bm, os.path.join(OUT_DIR, "prop_bench.glb"))


def build_streetlamp():
    bm = ac.new_bmesh()
    # 鋳鉄台座＋細長いポール＋装飾アーム＋暖かい角ランタン
    add_cylinder(bm, (0, 0, 0.20), 0.24, 0.16, 0.40, segs=8, color="#3b424c")
    add_cylinder(bm, (0, 0, 1.62), 0.08, 0.06, 2.50, segs=8, color="#464e5a")
    add_cylinder(bm, (0, 0, 2.86), 0.11, 0.09, 0.10, segs=8, color="#3b424c")
    # アーム（正面 -Y へ突き出す）
    ac.add_box(bm, (0, -0.24, 2.88), (0.07, 0.56, 0.07), color="#3b424c")
    ac.add_box(bm, (0, -0.18, 2.74), (0.05, 0.36, 0.05), color="#3b424c",
               rot_mat=Matrix.Rotation(math.radians(38), 4, "X"))
    # 吊りランタン（屋根・光るガラス・底枠）
    ac.add_box(bm, (0, -0.46, 2.76), (0.05, 0.05, 0.20), color="#3b424c")
    add_cylinder(bm, (0, -0.46, 2.66), 0.24, 0.04, 0.18, segs=6, color="#323842")
    add_cylinder(bm, (0, -0.46, 2.44), 0.14, 0.18, 0.30, segs=6, color="#ffdf7a")
    add_cylinder(bm, (0, -0.46, 2.26), 0.06, 0.15, 0.10, segs=6, color="#323842")
    return export_prop("prop_streetlamp", bm, os.path.join(OUT_DIR, "prop_streetlamp.glb"))


def build_bridge_wood():
    bm = ac.new_bmesh()
    # 長さ 4.8m（Y 方向＝前後に渡る）、幅 2.4m（X 方向）、緩やかな太鼓アーチ
    n_planks = 14
    L = 4.8
    W = 2.4
    arch_h = 0.42
    for i in range(n_planks):
        t = (i + 0.5) / n_planks
        u = t * 2.0 - 1.0  # -1..1
        y = u * (L * 0.5)
        z = 0.08 + arch_h * (1.0 - u * u)
        slope = -2.0 * arch_h * u / (L * 0.5)
        rot = Matrix.Rotation(math.atan(slope), 4, "X")
        col = "#a8703e" if i % 2 == 0 else "#966134"
        ac.add_box(bm, (0, y, z), (W, L / n_planks * 0.90, 0.12), color=col, rot_mat=rot)
    # 左右の桁と欄干（柱 5 本×両側＋手すり）
    for sx in (-W * 0.5 + 0.10, W * 0.5 - 0.10):
        pts = []
        for k in range(5):
            u = (k / 4.0) * 2.0 - 1.0
            y = u * (L * 0.5 - 0.18)
            z = 0.08 + arch_h * (1.0 - u * u)
            ac.add_box(bm, (sx, y, z + 0.42), (0.14, 0.14, 0.86), color="#754928")
            ac.add_box(bm, (sx, y, z + 0.88), (0.19, 0.19, 0.10), color="#d8a246")  # 擬宝珠風キャップ
            pts.append((y, z + 0.78))
        for k in range(4):
            y0, z0 = pts[k]
            y1, z1 = pts[k + 1]
            dy, dz = y1 - y0, z1 - z0
            seg_len = math.hypot(dy, dz) + 0.06
            rot = Matrix.Rotation(math.atan2(dz, dy), 4, "X")
            ac.add_box(bm, (sx, 0.5 * (y0 + y1), 0.5 * (z0 + z1)), (0.11, seg_len, 0.09), color="#8c5830", rot_mat=rot)
            ac.add_box(bm, (sx, 0.5 * (y0 + y1), 0.5 * (z0 + z1) - 0.34), (0.08, seg_len, 0.07), color="#8c5830", rot_mat=rot)
    return export_prop("prop_bridge_wood", bm, os.path.join(OUT_DIR, "prop_bridge_wood.glb"))


def build_stall():
    bm = ac.new_bmesh()
    W, D = 2.4, 1.35
    # カウンター台（木板＋前垂れ布）
    ac.add_box(bm, (0, 0, 0.44), (W, D, 0.88), color="#9c6638")
    ac.add_box(bm, (0, 0, 0.90), (W + 0.12, D + 0.12, 0.10), color="#ba804c")
    ac.add_box(bm, (0, -D * 0.5 - 0.04, 0.44), (W - 0.16, 0.06, 0.76), color="#d94e3b")
    # 四隅の支柱
    for sx in (-W * 0.5 + 0.08, W * 0.5 - 0.08):
        for sy, h in ((-D * 0.5 + 0.08, 2.28), (D * 0.5 - 0.08, 2.52)):
            ac.add_box(bm, (sx, sy, h * 0.5), (0.11, 0.11, h), color="#704628")
    # 赤＆白ストライプ日よけ屋根（6 連）
    n = 6
    sw = (W + 0.32) / n
    rot = Matrix.Rotation(math.radians(14), 4, "X")
    for i in range(n):
        sx = -(W + 0.32) * 0.5 + (i + 0.5) * sw
        col = "#d94e3b" if i % 2 == 0 else "#f6f0e2"
        ac.add_box(bm, (sx, 0, 2.42), (sw + 0.01, D + 0.56, 0.10), color=col, rot_mat=rot)
        ac.add_box(bm, (sx, -D * 0.5 - 0.25, 2.18), (sw + 0.01, 0.06, 0.22), color=col)
    # 商品（左：木箱＋赤い実、中：青い実、右：壺 2 個）
    for bx, fcol in ((-0.74, "#e84c3d"), (0.0, "#f2b830")):
        ac.add_box(bm, (bx, -0.10, 1.04), (0.58, 0.48, 0.18), color="#7d5230")
        for fx in (-0.16, 0.0, 0.16):
            for fy in (-0.10, 0.08):
                ac.add_ellipsoid(bm, (bx + fx, -0.10 + fy, 1.18), (0.09, 0.09, 0.09), u_seg=7, v_seg=5, color=fcol, smooth=False)
    add_cylinder(bm, (0.68, -0.10, 1.16), 0.16, 0.12, 0.42, segs=8, color="#4a88c8")
    add_cylinder(bm, (0.94, 0.06, 1.12), 0.13, 0.10, 0.34, segs=8, color="#5cb058")
    return export_prop("prop_stall", bm, os.path.join(OUT_DIR, "prop_stall.glb"))


def build_fountain():
    bm = ac.new_bmesh()
    # 外周の大きな八角石鉢＋水面＋中央の柱＋2 段目鉢＋頂上オーブ
    add_cylinder(bm, (0, 0, 0.24), 1.55, 1.58, 0.48, segs=12, color="#9e9a92")
    add_cylinder(bm, (0, 0, 0.50), 1.66, 1.66, 0.12, segs=12, color="#bfb9ae")
    add_cylinder(bm, (0, 0, 0.575), 1.38, 1.38, 0.03, segs=12, color="#4ab4f0")  # 水面 1
    # 中央柱
    add_cylinder(bm, (0, 0, 0.90), 0.36, 0.26, 0.96, segs=10, color="#aba69e")
    # 2 段目鉢＋水面
    add_cylinder(bm, (0, 0, 1.40), 0.56, 0.82, 0.26, segs=12, color="#c2bcb0")
    add_cylinder(bm, (0, 0, 1.545), 0.70, 0.70, 0.03, segs=12, color="#66c8fa")  # 水面 2
    # 上段柱＋水しぶき玉
    add_cylinder(bm, (0, 0, 1.76), 0.18, 0.12, 0.50, segs=8, color="#aba69e")
    ac.add_ellipsoid(bm, (0, 0, 2.08), (0.18, 0.18, 0.20), u_seg=8, v_seg=6, color="#82dcff", smooth=False)
    # 4 方向の水流アーチ
    for ang_deg in (0, 90, 180, 270):
        ang = math.radians(ang_deg)
        for step in range(4):
            t = (step + 1) / 4.0
            r = 0.24 + t * 0.72
            z = 1.98 - t * t * 1.36
            ac.add_ellipsoid(bm, (math.cos(ang) * r, math.sin(ang) * r, z), (0.06, 0.06, 0.08),
                             u_seg=6, v_seg=4, color="#9ce6ff", smooth=False)
    return export_prop("prop_fountain", bm, os.path.join(OUT_DIR, "prop_fountain.glb"))


def build_mailbox():
    bm = ac.new_bmesh()
    # 石台座＋赤い丸ポスト本体＋丸い天蓋＋投函口
    add_cylinder(bm, (0, 0, 0.08), 0.28, 0.24, 0.16, segs=8, color="#8c8882")
    add_cylinder(bm, (0, 0, 0.36), 0.13, 0.13, 0.44, segs=10, color="#c2362a")
    add_cylinder(bm, (0, 0, 0.88), 0.22, 0.22, 0.66, segs=10, color="#de4234")
    ac.add_ellipsoid(bm, (0, 0, 1.22), (0.24, 0.24, 0.14), u_seg=10, v_seg=6, color="#de4234", smooth=False)
    # 投函口と白い手紙ライン（正面 -Y）
    ac.add_box(bm, (0, -0.22, 1.04), (0.26, 0.07, 0.07), color="#2a282c")
    ac.add_box(bm, (0, -0.23, 1.09), (0.28, 0.08, 0.04), color="#b82c22")
    ac.add_box(bm, (0, -0.22, 0.84), (0.18, 0.04, 0.12), color="#f6f2e8")
    return export_prop("prop_mailbox", bm, os.path.join(OUT_DIR, "prop_mailbox.glb"))


def build_flowerbed():
    bm = ac.new_bmesh()
    # 石枠（幅 2.2m × 奥行 1.0m、角の重なり Z ファイティングを回避）＋土＋緑の葉山＋花
    W, D = 2.2, 1.0
    ac.add_box(bm, (0, -D * 0.5 + 0.08, 0.16), (W, 0.16, 0.32), color="#a69e92")
    ac.add_box(bm, (0,  D * 0.5 - 0.08, 0.16), (W, 0.16, 0.32), color="#a69e92")
    ac.add_box(bm, (-W * 0.5 + 0.08, 0, 0.158), (0.158, D - 0.33, 0.316), color="#928a7e")
    ac.add_box(bm, ( W * 0.5 - 0.08, 0, 0.158), (0.158, D - 0.33, 0.316), color="#928a7e")
    ac.add_box(bm, (0, 0, 0.14), (W - 0.28, D - 0.28, 0.24), color="#68482e")
    # 緑の茂み
    for i, bx in enumerate((-0.72, -0.24, 0.24, 0.72)):
        col = "#4ea843" if i % 2 == 0 else "#5cb84e"
        ac.add_ellipsoid(bm, (bx, 0.0, 0.34), (0.32, 0.30, 0.18), u_seg=8, v_seg=5, color=col, smooth=False)
    # 色とりどりの花
    flowers = [
        (-0.82, -0.12, 0.52, "#f05656"), (-0.56,  0.14, 0.54, "#ffd24c"),
        (-0.30, -0.14, 0.55, "#faf6ec"), (-0.08,  0.12, 0.56, "#ff88a8"),
        ( 0.16, -0.12, 0.55, "#ffd24c"), ( 0.42,  0.14, 0.54, "#f05656"),
        ( 0.66, -0.14, 0.53, "#ff88a8"), ( 0.84,  0.10, 0.51, "#faf6ec"),
    ]
    for fx, fy, fz, fcol in flowers:
        ac.add_ellipsoid(bm, (fx, fy, fz), (0.11, 0.11, 0.09), u_seg=7, v_seg=5, color=fcol, smooth=False)
        ac.add_ellipsoid(bm, (fx, fy, fz + 0.06), (0.04, 0.04, 0.04), u_seg=6, v_seg=4, color="#ffe066", smooth=False)
    return export_prop("prop_flowerbed", bm, os.path.join(OUT_DIR, "prop_flowerbed.glb"))


def render_preview_grid(glb_list):
    from PIL import Image, ImageDraw
    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 340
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

    tmp_dir = "/tmp/p1_town_props_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols, rows = 4, 2
    W, H = 340, 320
    canvas = Image.new("RGB", (cols * W, 40 + rows * (H + 28)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "P1 Town Props (8 GLB models re-imported — 3/4 Front)", fill=(30, 32, 38))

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
        ox, oy = c * W, 40 + r * (H + 28)
        draw.text((ox + 10, oy + 4), label, fill=(25, 28, 35))
        v = Vector((0.68, -0.76, 0.44)).normalized()
        cam_obj.location = ctr + v * dist
        cam_obj.rotation_euler = (ctr - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        out_p = os.path.join(tmp_dir, f"{label}.png")
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        canvas.paste(Image.open(out_p).convert("RGB"), (ox, oy + 24))

    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    canvas.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({canvas.size})")


def main():
    builders = [
        ("prop_well", build_well),
        ("prop_bench", build_bench),
        ("prop_streetlamp", build_streetlamp),
        ("prop_bridge_wood", build_bridge_wood),
        ("prop_stall", build_stall),
        ("prop_fountain", build_fountain),
        ("prop_mailbox", build_mailbox),
        ("prop_flowerbed", build_flowerbed),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview_grid(glbs)


if __name__ == "__main__":
    main()
