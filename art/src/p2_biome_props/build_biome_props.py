"""
P2 拡張：別バイオーム（雪原・砂漠・港海岸・洞窟遺跡）の小物 12 点を Blender 4.0.2 で生成するスクリプト。
すべて 1,500 三角形以下、単一材質・頂点カラー（COLOR_0、sRGB 直接記載）・足もと原点。

実行方法:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python art/src/p2_biome_props/build_biome_props.py

出力（public/models/prop/）:
  雪原 (3): prop_tree_snow_pine.glb, prop_snowman.glb, prop_ice_crystal.glb
  砂漠 (3): prop_cactus.glb, prop_desert_rock.glb, prop_oasis_palm.glb
  港湾 (3): prop_anchor.glb, prop_boat_wood.glb, prop_pier_post.glb
  洞窟 (3): prop_crystal_cluster.glb, prop_ruin_pillar.glb, prop_stalagmite.glb
  プレビュー: art/concept/p2_biome_props/p2_biome_props_preview.png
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
PREVIEW_PNG = os.path.join(ac.REPO_ROOT, "art", "concept", "p2_biome_props", "p2_biome_props_preview.png")


def add_cylinder(bm, center, radius_bot, radius_top, height, segs=10, color="#888888", smooth=False, rot_mat=None):
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=radius_bot, radius2=radius_top, depth=height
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


def add_crystal_spire(bm, base, tilt_euler, radius, height, tip_h, segs=6, color_body="#7FD8FF", color_tip="#DDF6FF"):
    """六角柱＋尖頭クリスタルを 1 本追加。"""
    rot = Euler(tilt_euler, "XYZ").to_matrix()
    b = Vector(base)
    body_h = max(0.05, height - tip_h)
    # Body prism
    add_cylinder(bm, b + rot @ Vector((0, 0, body_h * 0.5)), radius, radius * 0.88, body_h,
                 segs=segs, color=color_body, smooth=False, rot_mat=rot)
    # Pointed tip
    add_cylinder(bm, b + rot @ Vector((0, 0, body_h + tip_h * 0.5)), radius * 0.88, 0.0, tip_h,
                 segs=segs, color=color_tip, smooth=False, rot_mat=rot)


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
    print(f"[PROP] {name:20s} tris={tris:4d} size={kb:3d}KB dims=({w:.2f}w x {d:.2f}d x {h:.2f}h) -> {out_glb}")
    return tris


# ============================================================
# Snow Biome (3)
# ============================================================

def build_tree_snow_pine():
    """1. 雪積もる針葉樹（雪原）"""
    bm = ac.new_bmesh()
    # Snowy root mound
    ac.add_ellipsoid(bm, (0, 0, 0.10), (0.68, 0.65, 0.16), u_seg=10, v_seg=5, color="#EEF5FA", smooth=False)
    # Trunk
    add_cylinder(bm, (0, 0, 0.55), 0.24, 0.17, 1.10, segs=8, color="#6B4830", smooth=False)
    # 4 tiered pine foliage cones + white snow cap cones
    tiers = [
        # (z_bot, r_bot, r_top, h, pine_col)
        (0.85, 1.12, 0.30, 1.05, "#265848"),
        (1.55, 0.90, 0.24, 0.92, "#2D6854"),
        (2.18, 0.68, 0.16, 0.80, "#347660"),
        (2.72, 0.44, 0.02, 0.72, "#3C846C"),
    ]
    for idx, (zb, rb, rt, h, col) in enumerate(tiers):
        rot = Matrix.Rotation(idx * 0.35, 3, "Z")
        add_cylinder(bm, (0, 0, zb + h * 0.5), rb, rt, h, segs=9, color=col, smooth=False, rot_mat=rot)
        # Snow blanket slightly offset upward along upper 62% of tier
        sh = h * 0.66
        sb = zb + h * 0.38
        sr_bot = rb * 0.74
        sr_top = max(0.01, rt * 1.02)
        add_cylinder(bm, (0, 0, sb + sh * 0.5), sr_bot, sr_top, sh, segs=9, color="#F3F8FD", smooth=False, rot_mat=rot)
    # Tiny snow puff at apex
    ac.add_ellipsoid(bm, (0, 0, 3.45), (0.09, 0.09, 0.08), u_seg=8, v_seg=5, color="#FFFFFF", smooth=True)
    return export_prop("prop_tree_snow_pine", bm, os.path.join(OUT_DIR, "prop_tree_snow_pine.glb"))


def build_snowman():
    """2. 雪だるま（雪原）"""
    bm = ac.new_bmesh()
    # Base snow skirt
    ac.add_ellipsoid(bm, (0, 0, 0.06), (0.62, 0.60, 0.10), u_seg=10, v_seg=4, color="#E4EFF8", smooth=False)
    # Lower body sphere
    ac.add_ellipsoid(bm, (0, 0, 0.44), (0.46, 0.44, 0.42), u_seg=12, v_seg=8, color="#F4F9FD", smooth=True)
    # Head sphere
    ac.add_ellipsoid(bm, (0, 0, 1.02), (0.31, 0.30, 0.29), u_seg=12, v_seg=8, color="#F9FCFF", smooth=True)
    # Red scarf ring around neck
    add_cylinder(bm, (0, 0, 0.78), 0.33, 0.32, 0.12, segs=12, color="#D93B3B", smooth=False)
    # Cream scarf stripe
    add_cylinder(bm, (0, 0, 0.78), 0.335, 0.325, 0.035, segs=12, color="#FFF1D0", smooth=False)
    # Scarf tail hanging down front-right
    rot_sc = Euler((math.radians(-16), math.radians(10), math.radians(-12)), "XYZ").to_matrix()
    ac.add_box(bm, (0.20, -0.35, 0.60), (0.14, 0.05, 0.34), color="#D93B3B", rot_mat=rot_sc)
    ac.add_box(bm, (0.21, -0.36, 0.50), (0.145, 0.055, 0.05), color="#FFF1D0", rot_mat=rot_sc)
    # Coal buttons on chest
    for bz, by in ((0.57, -0.43), (0.42, -0.46), (0.27, -0.43)):
        ac.add_ellipsoid(bm, (0, by, bz), (0.04, 0.035, 0.04), u_seg=6, v_seg=4, color="#2C2E35", smooth=True)
    # Coal eyes
    for sx in (-1, 1):
        ac.add_ellipsoid(bm, (sx * 0.11, -0.28, 1.08), (0.038, 0.032, 0.042), u_seg=6, v_seg=4, color="#22252C", smooth=True)
    # Rosy cheeks
    for sx in (-1, 1):
        ac.add_ellipsoid(bm, (sx * 0.18, -0.24, 1.00), (0.045, 0.025, 0.032), u_seg=6, v_seg=4, color="#F6A5B0", smooth=True)
    # Orange carrot nose pointing -Y (front)
    ac.add_cone_cyl(bm, (0, -0.28, 1.01), (0, -0.50, 0.99), 0.045, 0.008, segments=7, color="#F07A22", smooth=True)
    # Red knit beanie cap + white brim + pom-pom
    cap_rot = Euler((math.radians(12), math.radians(-8), 0), "XYZ").to_matrix()
    add_cylinder(bm, (0.02, 0.02, 1.24), 0.29, 0.27, 0.09, segs=12, color="#FFF3DC", smooth=False, rot_mat=cap_rot)
    add_cylinder(bm, (0.03, 0.04, 1.37), 0.26, 0.10, 0.20, segs=12, color="#D93B3B", smooth=False, rot_mat=cap_rot)
    ac.add_ellipsoid(bm, (0.05, 0.07, 1.50), (0.085, 0.085, 0.085), u_seg=8, v_seg=5, color="#FFF7E8", smooth=True)
    # Twig arms
    for sx in (-1, 1):
        ac.add_cone_cyl(bm, (sx * 0.38, -0.02, 0.60), (sx * 0.78, -0.10, 0.80), 0.028, 0.016, segments=6, color="#5E3E26", smooth=False)
        ac.add_cone_cyl(bm, (sx * 0.64, -0.07, 0.73), (sx * 0.76, -0.12, 0.90), 0.016, 0.010, segments=5, color="#5E3E26", smooth=False)
    return export_prop("prop_snowman", bm, os.path.join(OUT_DIR, "prop_snowman.glb"))


def build_ice_crystal():
    """3. 氷の結晶クラスター（雪原・氷洞）"""
    bm = ac.new_bmesh()
    rng = random.Random(203)
    # Snow-crusted stone base
    ac.add_icosphere(bm, (0, 0, 0.16), (0.68, 0.62, 0.24), subdivisions=1, noise=0.14, rng=rng,
                     color="#8EA8BE", top_color="#EDF6FC", top_thresh=0.45, smooth=False)
    ac.add_icosphere(bm, (0.34, -0.22, 0.12), (0.32, 0.28, 0.16), subdivisions=1, noise=0.12, rng=rng,
                     color="#88A2B8", top_color="#E8F3FA", top_thresh=0.45, smooth=False)
    # 5 faceted hexagonal ice crystal spires
    spires = [
        ((0.00,  0.02, 0.18), (0.04, -0.05, 0.15), 0.24, 1.55, 0.38, "#6BC8F2", "#DDF7FF"),
        ((-0.26, -0.10, 0.14), (0.24, -0.28, 0.55), 0.17, 1.08, 0.28, "#7DD6FA", "#E8FAFF"),
        ((0.28, -0.08, 0.15), (0.20,  0.32, 0.25), 0.18, 1.16, 0.30, "#5BB8E8", "#D0F2FF"),
        ((-0.14,  0.24, 0.14), (-0.28, -0.18, 0.40), 0.15, 0.92, 0.24, "#85DCFF", "#EEF9FF"),
        ((0.18,  0.22, 0.12), (-0.24,  0.26, 0.10), 0.13, 0.74, 0.20, "#6AC4EE", "#DCF5FF"),
    ]
    for base, tilt, r, h, th, cb, ct in spires:
        add_crystal_spire(bm, base, tilt, r, h, th, segs=6, color_body=cb, color_tip=ct)
    return export_prop("prop_ice_crystal", bm, os.path.join(OUT_DIR, "prop_ice_crystal.glb"))


# ============================================================
# Desert / Canyon Biome (3)
# ============================================================

def build_cactus():
    """4. サボテン（砂漠・峡谷）"""
    bm = ac.new_bmesh()
    rng = random.Random(204)
    # Sandy mound + small pebbles
    ac.add_ellipsoid(bm, (0, 0, 0.08), (0.58, 0.55, 0.13), u_seg=10, v_seg=4, color="#E4C68E", smooth=False)
    ac.add_icosphere(bm, (-0.32, -0.20, 0.09), (0.14, 0.12, 0.09), subdivisions=1, noise=0.12, rng=rng, color="#C29668")
    ac.add_icosphere(bm, (0.35, 0.16, 0.08), (0.12, 0.10, 0.08), subdivisions=1, noise=0.12, rng=rng, color="#B88B5E")

    # Main vertical trunk (ribbed silhouette via 10-gon + alternating slight highlight)
    add_cylinder(bm, (0, 0, 0.98), 0.24, 0.23, 1.80, segs=10, color="#4C9A4A", smooth=True)
    ac.add_ellipsoid(bm, (0, 0, 1.88), (0.23, 0.23, 0.22), u_seg=10, v_seg=6, color="#56A852", smooth=True)
    # Vertical rib strips along trunk
    for i in range(6):
        ang = i * math.pi / 3.0
        rx, ry = math.cos(ang) * 0.22, math.sin(ang) * 0.22
        add_cylinder(bm, (rx, ry, 0.98), 0.042, 0.040, 1.72, segs=5, color="#3A7E3A", smooth=False)

    # Left arm (goes -X then up)
    ac.add_cone_cyl(bm, (-0.18, 0, 0.88), (-0.58, 0, 0.92), 0.15, 0.14, segments=8, color="#4C9A4A", smooth=True)
    ac.add_ellipsoid(bm, (-0.58, 0, 0.93), (0.145, 0.145, 0.145), u_seg=8, v_seg=5, color="#4C9A4A", smooth=True)
    ac.add_cone_cyl(bm, (-0.58, 0, 0.93), (-0.58, 0, 1.56), 0.14, 0.13, segments=8, color="#52A24E", smooth=True)
    ac.add_ellipsoid(bm, (-0.58, 0, 1.56), (0.13, 0.13, 0.13), u_seg=8, v_seg=5, color="#58AA54", smooth=True)

    # Right arm (higher, goes +X then up)
    ac.add_cone_cyl(bm, (0.18, 0, 1.12), (0.54, 0, 1.16), 0.14, 0.13, segments=8, color="#4C9A4A", smooth=True)
    ac.add_ellipsoid(bm, (0.54, 0, 1.17), (0.135, 0.135, 0.135), u_seg=8, v_seg=5, color="#4C9A4A", smooth=True)
    ac.add_cone_cyl(bm, (0.54, 0, 1.17), (0.54, 0, 1.72), 0.13, 0.12, segments=8, color="#52A24E", smooth=True)
    ac.add_ellipsoid(bm, (0.54, 0, 1.72), (0.12, 0.12, 0.12), u_seg=8, v_seg=5, color="#58AA54", smooth=True)

    # Pink/yellow desert flowers on top of main stem and left arm
    for fx, fy, fz, sc in ((0.0, 0.0, 2.09, 1.0), (-0.58, 0.0, 1.69, 0.78)):
        for k in range(5):
            ang = k * 2.0 * math.pi / 5.0
            px, py = fx + math.cos(ang) * 0.075 * sc, fy + math.sin(ang) * 0.075 * sc
            ac.add_ellipsoid(bm, (px, py, fz), (0.055 * sc, 0.055 * sc, 0.04 * sc), u_seg=6, v_seg=4, color="#F26B8A", smooth=True)
        ac.add_ellipsoid(bm, (fx, fy, fz + 0.02 * sc), (0.045 * sc, 0.045 * sc, 0.04 * sc), u_seg=6, v_seg=4, color="#F7D547", smooth=True)

    return export_prop("prop_cactus", bm, os.path.join(OUT_DIR, "prop_cactus.glb"))


def build_desert_rock():
    """5. 赤土の段丘岩（砂漠・峡谷）"""
    bm = ac.new_bmesh()
    rng = random.Random(205)
    # Stratified canyon sandstone tiers (flat-topped mesa rock formation)
    tiers = [
        ((0.0, 0.0, 0.24), 1.05, 0.96, 0.48, "#B85D3B"),
        ((0.04, 0.02, 0.66), 0.94, 0.84, 0.38, "#CE7248"),
        ((-0.02, -0.02, 1.04), 0.82, 0.74, 0.40, "#DC8658"),
        ((0.02, 0.03, 1.38), 0.72, 0.66, 0.30, "#C76B44"),
        ((0.00, 0.00, 1.62), 0.64, 0.56, 0.20, "#E49C68"),
    ]
    for idx, (ctr, rb, rt, h, col) in enumerate(tiers):
        rot = Matrix.Rotation(idx * 0.25, 3, "Z")
        verts, _ = add_cylinder(bm, ctr, rb, rt, h, segs=9, color=col, smooth=False, rot_mat=rot)
        for v in verts:
            v.co.x += rng.uniform(-0.04, 0.04)
            v.co.y += rng.uniform(-0.04, 0.04)
    # Side boulders in terracotta tones
    ac.add_icosphere(bm, (-0.88, -0.42, 0.26), (0.42, 0.36, 0.30), subdivisions=1, noise=0.14, rng=rng,
                     color="#BA603E", top_color="#DF8E5C", top_thresh=0.5)
    ac.add_icosphere(bm, (0.84, -0.30, 0.20), (0.34, 0.30, 0.24), subdivisions=1, noise=0.14, rng=rng,
                     color="#C96D46", top_color="#E69E6C", top_thresh=0.5)
    ac.add_icosphere(bm, (0.42, 0.76, 0.18), (0.32, 0.26, 0.22), subdivisions=1, noise=0.12, rng=rng,
                     color="#AD5434", top_color="#D88254", top_thresh=0.5)
    return export_prop("prop_desert_rock", bm, os.path.join(OUT_DIR, "prop_desert_rock.glb"))


def build_oasis_palm():
    """6. オアシスのヤシの木（砂漠・海岸）"""
    bm = ac.new_bmesh()
    # Small sandy root mound
    ac.add_ellipsoid(bm, (0, 0, 0.10), (0.62, 0.58, 0.16), u_seg=10, v_seg=4, color="#E8CC92", smooth=False)
    # Gently curved segmented trunk (7 stacked tapered segments)
    segs_pts = [
        (0.00, 0.00, 0.05, 0.25),
        (0.06, -0.03, 0.58, 0.22),
        (0.16, -0.07, 1.12, 0.19),
        (0.28, -0.10, 1.66, 0.17),
        (0.38, -0.12, 2.20, 0.15),
        (0.44, -0.12, 2.72, 0.13),
        (0.46, -0.10, 3.22, 0.115),
        (0.46, -0.08, 3.60, 0.10),
    ]
    for i in range(len(segs_pts) - 1):
        x0, y0, z0, r0 = segs_pts[i]
        x1, y1, z1, r1 = segs_pts[i + 1]
        col = "#9A6B40" if i % 2 == 0 else "#865A34"
        ac.add_cone_cyl(bm, (x0, y0, z0), (x1, y1, z1), r0, r1 * 1.06, segments=8, color=col, smooth=False)

    top = Vector((0.46, -0.08, 3.60))
    # 3 coconuts nestled beneath crown
    for k in range(3):
        ang = k * 2.0 * math.pi / 3.0 + 0.4
        cp = top + Vector((math.cos(ang) * 0.14, math.sin(ang) * 0.14, -0.12))
        ac.add_ellipsoid(bm, cp, (0.10, 0.10, 0.11), u_seg=7, v_seg=5, color="#5C3A20", smooth=True)

    # 8 arched lush continuous palm fronds radiating from crown (overlapping segments, zero gaps)
    n_fronds = 8
    for k in range(n_fronds):
        yaw = k * 2.0 * math.pi / n_fronds + 0.20
        dir_xy = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        arc_pts = [
            (0.24,  0.14, 0.34, 0.58, 0.065, math.radians(24), "#4BA640"),
            (0.68,  0.22, 0.44, 0.58, 0.058, math.radians(-6), "#57B848"),
            (1.10,  0.07, 0.36, 0.54, 0.050, math.radians(-32), "#479E3B"),
            (1.42, -0.20, 0.22, 0.44, 0.042, math.radians(-52), "#3D8A34"),
            (1.62, -0.46, 0.10, 0.28, 0.032, math.radians(-66), "#357A2E"),
        ]
        for dist, dz, wid, lng, thk, pitch, col in arc_pts:
            center = top + dir_xy * dist + Vector((0, 0, dz))
            rot = Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(-pitch, 3, "Y")
            ac.add_box(bm, center, (lng, wid, thk), color=col, rot_mat=rot)
    # Crown center bud
    ac.add_ellipsoid(bm, top + Vector((0, 0, 0.08)), (0.16, 0.16, 0.12), u_seg=8, v_seg=4, color="#3F8D38", smooth=True)
    return export_prop("prop_oasis_palm", bm, os.path.join(OUT_DIR, "prop_oasis_palm.glb"))


# ============================================================
# Coast / Harbor Biome (3)
# ============================================================

def build_anchor():
    """7. 鉄のいかり（港・海岸）"""
    bm = ac.new_bmesh()
    rng = random.Random(207)
    # Small coastal pebble base
    ac.add_icosphere(bm, (0.0, 0.08, 0.10), (0.48, 0.38, 0.14), subdivisions=1, noise=0.12, rng=rng, color="#A8A49B")
    ac.add_icosphere(bm, (0.36, -0.10, 0.08), (0.20, 0.18, 0.10), subdivisions=1, noise=0.10, rng=rng, color="#969289")

    # Anchor tilted back slightly (15 deg) for nice hero silhouette
    tilt = Euler((math.radians(14), math.radians(-6), 0), "XYZ").to_matrix()
    base = Vector((0.0, 0.0, 0.16))

    def tpos(p):
        return base + tilt @ Vector(p)

    # Central iron shank
    add_cylinder(bm, tpos((0, 0, 0.64)), 0.095, 0.070, 1.18, segs=8, color="#3E4B5A", smooth=False, rot_mat=tilt)
    # Bottom crown block
    ac.add_box(bm, tpos((0, 0, 0.08)), (0.24, 0.18, 0.16), color="#323D4A", rot_mat=tilt)
    # Cross-stock near top (warm weathered oak wood + iron end caps)
    ac.add_box(bm, tpos((0, 0, 1.06)), (0.78, 0.13, 0.13), color="#8A5C38", rot_mat=tilt)
    for sx in (-1, 1):
        ac.add_box(bm, tpos((sx * 0.37, 0, 1.06)), (0.07, 0.145, 0.145), color="#323D4A", rot_mat=tilt)
    # Top iron shackle ring (8-segment torus ring built from cylinders)
    ring_c = Vector((0, 0, 1.32))
    ring_r = 0.14
    for i in range(8):
        a0 = i * 2.0 * math.pi / 8.0
        a1 = (i + 1) * 2.0 * math.pi / 8.0
        p0 = tpos((ring_c.x + math.cos(a0) * ring_r, 0, ring_c.z + math.sin(a0) * ring_r))
        p1 = tpos((ring_c.x + math.cos(a1) * ring_r, 0, ring_c.z + math.sin(a1) * ring_r))
        ac.add_cone_cyl(bm, p0, p1, 0.032, 0.032, segments=6, color="#4D5C6E", smooth=False)

    # Curved left & right fluke arms + pointed arrowhead palms
    for sx in (-1, 1):
        arm_pts = [
            (sx * 0.08, 0, 0.10),
            (sx * 0.32, 0, 0.16),
            (sx * 0.50, 0, 0.34),
            (sx * 0.58, 0, 0.58),
        ]
        for i in range(len(arm_pts) - 1):
            ac.add_cone_cyl(bm, tpos(arm_pts[i]), tpos(arm_pts[i + 1]), 0.072 - i * 0.008, 0.064 - i * 0.008,
                            segments=8, color="#3E4B5A", smooth=False)
        # Fluke palm (broad diamond tip)
        palm_rot = tilt @ Matrix.Rotation(math.radians(-sx * 24), 3, "Y")
        add_cylinder(bm, tpos((sx * 0.57, 0, 0.56)), 0.14, 0.015, 0.26, segs=4, color="#526375", smooth=False, rot_mat=palm_rot)

    # Hemp rope loop draped over shank and stock
    for rz in (0.76, 0.83, 0.90):
        add_cylinder(bm, tpos((0, 0, rz)), 0.11, 0.11, 0.055, segs=10, color="#C8A26A", smooth=True, rot_mat=tilt)
    return export_prop("prop_anchor", bm, os.path.join(OUT_DIR, "prop_anchor.glb"))


def build_boat_wood():
    """8. 木の小舟（港・海岸）"""
    bm = ac.new_bmesh()
    # Boat oriented along X (length ~2.7m, width ~1.18m, height ~0.68m)
    # Build curved hull ribs from bow (+X) to stern (-X) with outer hull planks & inner cavity
    # Outer hull bottom keel + curved lower hull
    stations = [
        # (x, half_w_bot, half_w_top, z_bot, z_top)
        (-1.32, 0.18, 0.34, 0.14, 0.54),  # stern transom
        (-0.90, 0.36, 0.54, 0.04, 0.50),
        (-0.30, 0.44, 0.60, 0.00, 0.48),
        ( 0.35, 0.42, 0.58, 0.00, 0.48),
        ( 0.92, 0.26, 0.44, 0.06, 0.52),
        ( 1.38, 0.03, 0.05, 0.18, 0.60),  # sharp bow
    ]
    # Build solid outer hull shell (thickened plank walls so interior is open!)
    wall_t = 0.07
    for i in range(len(stations) - 1):
        x0, wb0, wt0, zb0, zt0 = stations[i]
        x1, wb1, wt1, zb1, zt1 = stations[i + 1]
        # Bottom hull floor slab
        cx = 0.5 * (x0 + x1)
        dx = x1 - x0 + 0.02
        wb = 0.5 * (wb0 + wb1) * 2.0
        zb = 0.5 * (zb0 + zb1)
        pitch = math.atan2(zb1 - zb0, x1 - x0)
        ac.add_box(bm, (cx, 0.0, zb + 0.045), (dx, max(0.12, wb), 0.09),
                   color="#9B6A3E", rot_mat=Matrix.Rotation(-pitch, 3, "Y"))
        # Left & right side walls (slanted outward from wb to wt)
        for sy in (-1, 1):
            y_bot0, y_top0 = sy * wb0, sy * wt0
            y_bot1, y_top1 = sy * wb1, sy * wt1
            v0 = bm.verts.new((x0, y_bot0, zb0))
            v1 = bm.verts.new((x1, y_bot1, zb1))
            v2 = bm.verts.new((x1, y_top1, zt1))
            v3 = bm.verts.new((x0, y_top0, zt0))
            # Inner verts shifted inward toward Y=0
            vi0 = bm.verts.new((x0, y_bot0 - sy * wall_t, zb0 + 0.06))
            vi1 = bm.verts.new((x1, y_bot1 - sy * wall_t, zb1 + 0.06))
            vi2 = bm.verts.new((x1, y_top1 - sy * wall_t, zt1))
            vi3 = bm.verts.new((x0, y_top0 - sy * wall_t, zt0))
            outer_f = bm.faces.new((v0, v1, v2, v3) if sy < 0 else (v1, v0, v3, v2))
            inner_f = bm.faces.new((vi1, vi0, vi3, vi2) if sy < 0 else (vi0, vi1, vi2, vi3))
            top_f = bm.faces.new((v3, v2, vi2, vi3) if sy < 0 else (v2, v3, vi3, vi2))
            ac.paint_faces(bm, [outer_f], "#8A5B34" if i % 2 == 0 else "#9A683C")
            ac.paint_faces(bm, [inner_f], "#C49562")
            ac.paint_faces(bm, [top_f], "#5B3B20")  # dark gunwale rail
    # Stern transom wall
    ac.add_box(bm, (-1.30, 0.0, 0.34), (0.08, 0.64, 0.40), color="#7A4F2C")
    # Bow post & blue coastal accent stripe along gunwale
    ac.add_box(bm, (1.36, 0.0, 0.40), (0.10, 0.12, 0.44), color="#5B3B20")
    for sy in (-1, 1):
        ac.add_box(bm, (0.02, sy * 0.59, 0.43), (1.42, 0.035, 0.065), color="#3A7AB8")

    # 3 interior wooden bench seats (thwarts)
    ac.add_box(bm, (-0.75, 0.0, 0.34), (0.28, 0.96, 0.055), color="#B88652")
    ac.add_box(bm, ( 0.02, 0.0, 0.34), (0.30, 1.06, 0.055), color="#B88652")
    ac.add_box(bm, ( 0.78, 0.0, 0.36), (0.36, 0.78, 0.055), color="#B88652")

    # Pair of wooden oars resting across seats
    for oy, yaw in ((-0.20, 0.06), (0.20, -0.06)):
        p_handle = Vector((-0.95, oy, 0.41))
        p_blade = Vector((0.72, oy * 0.7, 0.42))
        ac.add_cone_cyl(bm, p_handle, p_blade, 0.025, 0.025, segments=6, color="#D4A972", smooth=False)
        ac.add_box(bm, (0.86, oy * 0.65, 0.42), (0.38, 0.13, 0.028),
                   color="#D94B3D", rot_mat=Matrix.Rotation(yaw, 3, "Z"))
    return export_prop("prop_boat_wood", bm, os.path.join(OUT_DIR, "prop_boat_wood.glb"))


def build_pier_post():
    """9. 桟橋の係留柱（港・海岸）"""
    bm = ac.new_bmesh()
    # Wooden dock plank base pad
    for k in range(3):
        ac.add_box(bm, (0.0, (k - 1) * 0.30, 0.04), (1.02, 0.27, 0.08),
                   color="#8A6444" if k % 2 == 0 else "#7D583B")
    # Tall main mooring piling (slightly weathered timber)
    add_cylinder(bm, (-0.12, 0.0, 0.68), 0.18, 0.165, 1.24, segs=10, color="#6B4C34", smooth=False)
    # Domed top cap + dark iron band
    ac.add_ellipsoid(bm, (-0.12, 0.0, 1.30), (0.165, 0.165, 0.05), u_seg=10, v_seg=4, color="#7D5C42", smooth=False)
    add_cylinder(bm, (-0.12, 0.0, 1.18), 0.175, 0.175, 0.07, segs=10, color="#3A4552", smooth=False)

    # Shorter companion piling
    add_cylinder(bm, (0.26, -0.08, 0.46), 0.145, 0.135, 0.80, segs=10, color="#76553B", smooth=False)
    ac.add_ellipsoid(bm, (0.26, -0.08, 0.86), (0.135, 0.135, 0.04), u_seg=10, v_seg=4, color="#89664A", smooth=False)
    add_cylinder(bm, (0.26, -0.08, 0.76), 0.144, 0.144, 0.06, segs=10, color="#3A4552", smooth=False)

    # Thick coiled hemp rope wrapped around main piling & looped to companion piling
    for rz in (0.58, 0.65, 0.72, 0.79):
        add_cylinder(bm, (-0.12, 0.0, rz), 0.205, 0.205, 0.058, segs=10, color="#CFA96E", smooth=True)
    for rz in (0.48, 0.55):
        add_cylinder(bm, (0.26, -0.08, rz), 0.170, 0.170, 0.056, segs=10, color="#C79E63", smooth=True)
    # Connecting rope strands
    ac.add_cone_cyl(bm, (-0.02, -0.14, 0.72), (0.22, -0.20, 0.54), 0.032, 0.032, segments=6, color="#CFA96E", smooth=True)
    ac.add_cone_cyl(bm, (-0.02,  0.14, 0.65), (0.24,  0.06, 0.52), 0.032, 0.032, segments=6, color="#C79E63", smooth=True)
    # Coiled rope pile resting on planks
    for rz, r in ((0.11, 0.22), (0.16, 0.16)):
        add_cylinder(bm, (-0.18, -0.28, rz), r, r * 0.92, 0.055, segs=10, color="#C9A268", smooth=True)
    return export_prop("prop_pier_post", bm, os.path.join(OUT_DIR, "prop_pier_post.glb"))


# ============================================================
# Cave / Ruins Biome (3)
# ============================================================

def build_crystal_cluster():
    """10. 光る水晶クラスター（洞窟）"""
    bm = ac.new_bmesh()
    rng = random.Random(210)
    # Dark basalt cave rock base
    ac.add_icosphere(bm, (0.0, 0.0, 0.18), (0.64, 0.58, 0.24), subdivisions=1, noise=0.16, rng=rng,
                     color="#464A58", top_color="#5B6072", top_thresh=0.5)
    ac.add_icosphere(bm, (-0.36, -0.18, 0.12), (0.28, 0.25, 0.16), subdivisions=1, noise=0.14, rng=rng, color="#3E4250")
    # 6 amethyst & magenta glowing hexagonal crystal spires
    spires = [
        (( 0.00,  0.00, 0.18), ( 0.05, -0.04, 0.20), 0.22, 1.48, 0.36, "#9B4CE6", "#E7B8FF"),
        ((-0.25, -0.08, 0.14), ( 0.22, -0.32, 0.50), 0.16, 1.06, 0.26, "#B458F2", "#F2C6FF"),
        (( 0.26, -0.10, 0.15), ( 0.24,  0.30, 0.10), 0.17, 1.12, 0.28, "#823ED4", "#D8A4FF"),
        ((-0.12,  0.25, 0.14), (-0.28, -0.16, 0.35), 0.14, 0.88, 0.22, "#C862F0", "#F8D2FF"),
        (( 0.20,  0.22, 0.12), (-0.24,  0.26, 0.60), 0.13, 0.72, 0.18, "#9348DE", "#E2B2FF"),
        (( 0.02, -0.28, 0.12), ( 0.38,  0.04, 0.00), 0.11, 0.62, 0.16, "#DF68D8", "#FFD4F8"),
    ]
    for base, tilt, r, h, th, cb, ct in spires:
        add_crystal_spire(bm, base, tilt, r, h, th, segs=6, color_body=cb, color_tip=ct)
    return export_prop("prop_crystal_cluster", bm, os.path.join(OUT_DIR, "prop_crystal_cluster.glb"))


def build_ruin_pillar():
    """11. 古代遺跡の石柱（遺跡・洞窟）"""
    bm = ac.new_bmesh()
    rng = random.Random(211)
    # Stepped ancient stone plinth
    ac.add_box(bm, (0, 0, 0.12), (1.06, 1.06, 0.24), color="#9E9A8E")
    ac.add_box(bm, (0, 0, 0.30), (0.86, 0.86, 0.14), color="#B2AEA2")
    # Lower intact fluted column shaft
    add_cylinder(bm, (0, 0, 1.24), 0.34, 0.31, 1.76, segs=12, color="#C8C3B6", smooth=False)
    # Recessed decorative gold rune ring mid-shaft
    add_cylinder(bm, (0, 0, 1.18), 0.355, 0.355, 0.14, segs=12, color="#D9A842", smooth=False)
    add_cylinder(bm, (0, 0, 1.18), 0.362, 0.362, 0.045, segs=12, color="#52A8D4", smooth=False)
    # Upper fractured column top (diagonally broken silhouette using angled segments)
    add_cylinder(bm, (-0.06, 0.02, 2.34), 0.30, 0.24, 0.56, segs=8, color="#BDB8AA", smooth=False,
                 rot_mat=Euler((0.08, -0.18, 0.2), "XYZ").to_matrix())
    ac.add_icosphere(bm, (-0.12, 0.04, 2.60), (0.22, 0.20, 0.18), subdivisions=1, noise=0.18, rng=rng,
                     color="#B4AFA2", top_color="#67A450", top_thresh=0.55)
    # Moss patches creeping up plinth and shaft
    ac.add_icosphere(bm, (0.32, -0.34, 0.24), (0.20, 0.16, 0.12), subdivisions=1, noise=0.14, rng=rng, color="#5B9848")
    ac.add_icosphere(bm, (-0.30, -0.24, 0.38), (0.16, 0.14, 0.10), subdivisions=1, noise=0.14, rng=rng, color="#67A652")
    # Fallen broken drum lying beside the base
    drum_rot = Euler((math.radians(82), math.radians(12), math.radians(32)), "XYZ").to_matrix()
    add_cylinder(bm, (0.68, -0.34, 0.22), 0.24, 0.23, 0.44, segs=10, color="#BAB5A7", smooth=False, rot_mat=drum_rot)
    ac.add_icosphere(bm, (0.58, -0.52, 0.10), (0.14, 0.12, 0.09), subdivisions=1, noise=0.14, rng=rng, color="#A8A396")
    return export_prop("prop_ruin_pillar", bm, os.path.join(OUT_DIR, "prop_ruin_pillar.glb"))


def build_stalagmite():
    """12. 鍾乳石・石筍クラスター（洞窟）"""
    bm = ac.new_bmesh()
    rng = random.Random(212)
    # Broad limestone base apron
    ac.add_icosphere(bm, (0, 0, 0.16), (0.76, 0.70, 0.24), subdivisions=1, noise=0.16, rng=rng,
                     color="#7C7064", top_color="#948779", top_thresh=0.5)
    # Central tall layered stalagmite spire (stacked bumpy cones for mineral drip bands)
    main_layers = [
        (0.18, 0.44, 0.35, 0.42, "#8B7D6E"),
        (0.56, 0.34, 0.26, 0.44, "#9A8C7C"),
        (0.96, 0.25, 0.17, 0.44, "#A99B89"),
        (1.36, 0.16, 0.08, 0.40, "#B7A996"),
        (1.70, 0.08, 0.015, 0.26, "#C4B7A4"),
    ]
    for idx, (zb, rb, rt, h, col) in enumerate(main_layers):
        verts, _ = add_cylinder(bm, (0, 0, zb + h * 0.5), rb, rt, h, segs=8, color=col, smooth=False,
                                rot_mat=Matrix.Rotation(idx * 0.3, 3, "Z"))
        for v in verts:
            v.co.x += rng.uniform(-0.025, 0.025)
            v.co.y += rng.uniform(-0.025, 0.025)
    # 3 flanking smaller stalagmite spikes
    flanks = [
        ((-0.40, -0.18, 0.12), ( 0.06, -0.10, 0.2), 0.24, 0.02, 1.06, "#887B6C"),
        (( 0.42, -0.12, 0.12), ( 0.04,  0.12, 0.5), 0.22, 0.02, 0.92, "#958777"),
        (( 0.06,  0.38, 0.10), (-0.10,  0.04, 0.1), 0.20, 0.02, 0.78, "#7E7163"),
    ]
    for base, tilt, rb, rt, h, col in flanks:
        rot = Euler(tilt, "XYZ").to_matrix()
        c = Vector(base) + rot @ Vector((0, 0, h * 0.5))
        add_cylinder(bm, c, rb, rt, h, segs=7, color=col, smooth=False, rot_mat=rot)
    return export_prop("prop_stalagmite", bm, os.path.join(OUT_DIR, "prop_stalagmite.glb"))


# ============================================================
# Preview sheet (4x3 grid of re-imported GLBs)
# ============================================================

def render_preview_grid(glb_list):
    from PIL import Image, ImageDraw

    ac.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 320
    scene.render.resolution_y = 300
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.90, 0.93, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    for name, rot, energy in (
        ("Key", (52, 0, -32), 2.3),
        ("Fill", (35, 0, 145), 1.0),
    ):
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

    tmp_dir = "/tmp/p2_biome_props_prev"
    os.makedirs(tmp_dir, exist_ok=True)
    cols, rows = 4, 3
    W, H = 320, 300
    canvas = Image.new("RGB", (cols * W, 40 + rows * (H + 28)), (236, 238, 242))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 12), "P2 Biome Props (12 GLB models re-imported — Snow / Desert / Coast / Cave)", fill=(30, 32, 38))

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
        # Snow
        ("prop_tree_snow_pine", build_tree_snow_pine),
        ("prop_snowman", build_snowman),
        ("prop_ice_crystal", build_ice_crystal),
        # Desert
        ("prop_cactus", build_cactus),
        ("prop_desert_rock", build_desert_rock),
        ("prop_oasis_palm", build_oasis_palm),
        # Coast
        ("prop_anchor", build_anchor),
        ("prop_boat_wood", build_boat_wood),
        ("prop_pier_post", build_pier_post),
        # Cave / Ruins
        ("prop_crystal_cluster", build_crystal_cluster),
        ("prop_ruin_pillar", build_ruin_pillar),
        ("prop_stalagmite", build_stalagmite),
    ]
    glbs = []
    for name, fn in builders:
        fn()
        glbs.append((name, os.path.join(OUT_DIR, f"{name}.glb")))
    render_preview_grid(glbs)


if __name__ == "__main__":
    main()
