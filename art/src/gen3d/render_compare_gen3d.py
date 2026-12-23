"""
テクスチャ付き・骨付き .glb を再読み込みし、5 方向（正面・横・後ろ・ななめ前・後ろ上ゲームカメラ）を描画して
三面図と比較できる PNG（art/concept/<id>/<id>_compare.png）を出力するスクリプト。

実行例:
  blender --background --python art/src/gen3d/render_compare_gen3d.py -- \
    public/models/monster/hiitachi.glb art/concept/hiitachi/hiitachi_turnaround.png \
    art/concept/hiitachi/hiitachi_compare.png hiitachi
"""

import math
import os
import sys
import bpy
from mathutils import Vector
from PIL import Image, ImageDraw

ARGS = sys.argv[sys.argv.index("--") + 1:]
GLB_PATH, TURNAROUND_PNG, COMPARE_PNG, LABEL = ARGS[0], ARGS[1], ARGS[2], ARGS[3]


def render_compare():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)

    mesh_objs = [
        o for o in bpy.context.scene.objects
        if o.type == "MESH" and not o.hide_viewport and not o.hide_render and not o.name.startswith("Icosphere")
    ]
    if not mesh_objs:
        raise RuntimeError(f"No mesh objects in {GLB_PATH}")

    # 影のきつすぎないトゥーン確認用のフラット寄り照明＋テクスチャそのまま表示
    for o in mesh_objs:
        for mat in o.data.materials:
            if not mat or not mat.use_nodes:
                continue
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Roughness"].default_value = 0.95
                if "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.05

    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    bpy.context.view_layer.update()
    for o in mesh_objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
            mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
    ctr = (mn + mx) * 0.5
    span = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z, 0.2)

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 16
    sc.cycles.use_denoising = False
    sc.render.resolution_x = 420
    sc.render.resolution_y = 420
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("cmp_world")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.72, 0.72, 0.72, 1.0)
    bg.inputs[1].default_value = 0.95
    sc.world = world

    sun_data = bpy.data.lights.new("sun", "SUN")
    sun_data.energy = 1.6
    sun = bpy.data.objects.new("sun", sun_data)
    sc.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = span * 1.10
    cam = bpy.data.objects.new("cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    # Blender 座標: +Z 上, -Y 正面, +X 左
    views = [
        ("Front (+Z)",      (0.0, -1.0, 0.08)),
        ("Side (Left)",     (1.0,  0.0, 0.08)),
        ("Back (-Z)",       (0.0,  1.0, 0.08)),
        ("3/4 Front",       (0.68, -0.72, 0.26)),
        ("Back-Top (Cam)",  (-0.38, 0.80, 0.56)),
    ]
    tmp_dir = f"/tmp/cmp_gen3d_{LABEL}"
    os.makedirs(tmp_dir, exist_ok=True)
    rendered = []
    for idx, (title, d) in enumerate(views):
        v = Vector(d).normalized()
        cam.location = ctr + v * span * 3.2
        cam.rotation_euler = (ctr - cam.location).to_track_quat("-Z", "Y").to_euler()
        sun.rotation_euler = (Vector((0.25, -0.25, -1.0)) + (-v) * 0.6).to_track_quat("-Z", "Y").to_euler()
        p = os.path.join(tmp_dir, f"v{idx}.png")
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        rendered.append((title, Image.open(p).convert("RGB")))

    # 三面図を上段、5 方向レンダを下段に合成
    turn = Image.open(TURNAROUND_PNG).convert("RGB")
    total_w = 420 * 5
    turn_h = int(round(turn.height * (total_w / float(turn.width))))
    turn_resized = turn.resize((total_w, turn_h), Image.LANCZOS)

    out_h = 36 + turn_h + 36 + 420
    canvas = Image.new("RGB", (total_w, out_h), (235, 236, 238))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 10), f"Concept Turnaround ({LABEL})", fill=(30, 30, 35))
    canvas.paste(turn_resized, (0, 36))

    y_bot = 36 + turn_h
    draw.text((16, y_bot + 10), f"High-Def Gen3D Skinned GLB 5 Views ({os.path.basename(GLB_PATH)})", fill=(30, 30, 35))
    for idx, (title, img) in enumerate(rendered):
        x = idx * 420
        canvas.paste(img, (x, y_bot + 36))
        draw.rectangle([x + 6, y_bot + 42, x + 150, y_bot + 62], fill=(245, 245, 245))
        draw.text((x + 12, y_bot + 46), title, fill=(25, 25, 30))

    os.makedirs(os.path.dirname(os.path.abspath(COMPARE_PNG)), exist_ok=True)
    canvas.save(COMPARE_PNG)
    print(f"[COMPARE] Saved {COMPARE_PNG} ({canvas.size})")


if __name__ == "__main__":
    render_compare()
