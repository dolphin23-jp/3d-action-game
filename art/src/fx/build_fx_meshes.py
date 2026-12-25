#!/usr/bin/env python3
"""
アニメ調の精細 3D 技エフェクトメッシュ 14 種を Blender 4.0.2 で造形し、
public/models/fx/*.glb へ書き出すスクリプト（art/src/fx/ 専用・v2）。

v2 改善点:
  - 低ポリだった弾・斬撃・波動（60〜240 tris）を滑らかな多層アニメ造形（300〜1,100 tris）へ刷新
  - 内側白熱コア＋外側属性シェル＋螺旋／後流フィンの二層構造で、トゥーン戦場での視認性と迫力を強化

AGENTS.md §6 規格完全準拠:
  - glTF 2.0 .glb、1 メッシュ、頂点カラー（BYTE_COLOR sRGB）、法線マップなし
  - 三角形 200〜1,200（上限 1,500 以内）
  - 原点は発射/接地/中心基準、正面 +Z、回転・拡大縮小適用済み、英小文字名のみ
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "models", "fx")


def hex_to_rgba(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vcol_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85
    return mat


def paint_faces(bm, col_layer, faces, rgba):
    for f in faces:
        for loop in f.loops:
            loop[col_layer] = rgba


def add_ribbon(bm, col_layer, pts_inner, pts_outer, rgba_inner, rgba_outer, closed=False, thick=0.020):
    """内側・外側の頂点列から厚みのある表裏両面クリーンな 3D リボン帯（または閉じた筒）を作る。"""
    n = len(pts_inner)
    vi_top = [bm.verts.new(Vector(p)) for p in pts_inner]
    vo_top = [bm.verts.new(Vector(p)) for p in pts_outer]
    vi_bot = [bm.verts.new(Vector((p[0], p[1], p[2] - thick))) for p in pts_inner]
    vo_bot = [bm.verts.new(Vector((p[0], p[1], p[2] - thick))) for p in pts_outer]

    rng = range(n) if closed else range(n - 1)
    for i in rng:
        j = (i + 1) % n
        quads = [
            (vi_top[i], vo_top[i], vo_top[j], vi_top[j], [rgba_inner, rgba_outer, rgba_outer, rgba_inner]),
            (vo_bot[i], vi_bot[i], vi_bot[j], vo_bot[j], [rgba_outer, rgba_inner, rgba_inner, rgba_outer]),
            (vo_top[i], vo_bot[i], vo_bot[j], vo_top[j], [rgba_outer, rgba_outer, rgba_outer, rgba_outer]),
            (vi_bot[i], vi_top[i], vi_top[j], vi_bot[j], [rgba_inner, rgba_inner, rgba_inner, rgba_inner]),
        ]
        for v0, v1, v2, v3, cols in quads:
            try:
                f = bm.faces.new((v0, v1, v2, v3))
                for lp, c in zip(f.loops, cols):
                    lp[col_layer] = c
            except ValueError:
                pass


def add_prim(bm, col_layer, prim_fn, rgba, xform=None, **kwargs):
    ret = prim_fn(bm, **kwargs)
    verts = ret.get("verts", [])
    if xform is not None and verts:
        bmesh.ops.transform(bm, matrix=xform, verts=verts)
    bm.faces.ensure_lookup_table()
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    paint_faces(bm, col_layer, faces, rgba)
    return verts


def export_fx(name, build_fn, ground_zero=True):
    reset_scene()
    mesh = bpy.data.meshes.new(f"{name}_mesh")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj

    bm = bmesh.new()
    col_layer = bm.loops.layers.color.new("Col")
    build_fn(bm, col_layer)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)

    if ground_zero:
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        min_z = min(zs)
        for v in bm.verts:
            v.co.x -= cx
            v.co.y -= cy
            v.co.z -= min_z

    bm.to_mesh(mesh)
    bm.free()

    # BYTE_COLOR sRGB 頂点カラー層として書き出す（AGENTS.md §6 準拠）
    src = mesh.color_attributes["Col"]
    vals = [0.0] * (len(src.data) * 4)
    src.data.foreach_get("color", vals)
    mesh.color_attributes.remove(src)
    dst = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    dst.data.foreach_set("color_srgb", vals)
    mesh.color_attributes.active_color = dst

    mat = make_vcol_mat(f"{name}_mat")
    obj.data.materials.append(mat)

    for p in mesh.polygons:
        p.use_smooth = True

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_apply=True,
        export_normals=True,
        export_colors=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    tris = len(mesh.polygons)
    kb = os.path.getsize(out_path) // 1024
    print(f"○ {name:20s}: {tris:4d} tris, {kb:3d} KB", flush=True)


# ── 14 種の 3D エフェクト造形関数（Blender 座標: +Z 上, -Y 正面 → glTF +Y 上, +Z 正面）──

def build_slash_crescent(bm, cl):
    # 二重刃の滑らかアニメ斬撃波（主蒼刃＋追従する白熱インナートレイル）
    n = 28
    pts_in, pts_out = [], []
    for i in range(n):
        u = i / (n - 1)
        th = -1.42 + u * 2.84
        r_in = 0.62
        r_out = 0.65 + 0.64 * (math.sin(u * math.pi) ** 0.78)
        z_tilt = 0.34 + 0.24 * math.sin(th)
        pts_in.append((math.sin(th) * r_in, -math.cos(th) * r_in, z_tilt))
        pts_out.append((math.sin(th) * r_out, -math.cos(th) * r_out, z_tilt + 0.05))
    add_ribbon(bm, cl, pts_in, pts_out, hex_to_rgba("#38a8ff"), hex_to_rgba("#eefaff"), thick=0.022)
    # 追従する細身外縁ショック刃
    pts_i2, pts_o2 = [], []
    for i in range(22):
        u = i / 21.0
        th = -1.15 + u * 2.30
        r_in = 0.88 + 0.36 * (math.sin(u * math.pi) ** 0.85)
        r_out = r_in + 0.16 * (math.sin(u * math.pi) ** 0.75)
        z_tilt = 0.42 + 0.24 * math.sin(th)
        pts_i2.append((math.sin(th) * r_in, -math.cos(th) * r_in, z_tilt))
        pts_o2.append((math.sin(th) * r_out, -math.cos(th) * r_out, z_tilt + 0.04))
    add_ribbon(bm, cl, pts_i2, pts_o2, hex_to_rgba("#90e4ff"), hex_to_rgba("#ffffff"), thick=0.014)


def build_slash_twin(bm, cl):
    # X 字交差の二連強斬撃波＋中心閃光スター
    for tilt, col_in, col_out in [(0.56, "#ff5822", "#fff6c0"), (-0.56, "#ff9e2e", "#ffffff")]:
        n = 24
        pts_in, pts_out = [], []
        for i in range(n):
            u = i / (n - 1)
            th = -1.28 + u * 2.56
            r_in = 0.52
            r_out = 0.56 + 0.58 * (math.sin(u * math.pi) ** 0.78)
            x = math.sin(th) * r_in
            y = -math.cos(th) * r_in
            z = 0.56 + math.sin(th) * tilt
            pts_in.append((x, y, z))
            pts_out.append((math.sin(th) * r_out, -math.cos(th) * r_out, z + 0.05 * math.copysign(1, tilt)))
        add_ribbon(bm, cl, pts_in, pts_out, hex_to_rgba(col_in), hex_to_rgba(col_out), thick=0.022)
    # 交点フラッシュ
    for k in range(4):
        a = k * math.pi * 0.5
        M = Matrix.Translation((0, -0.68, 0.56)) @ Matrix.Rotation(a, 4, "Y")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffffff"), M,
                 cap_ends=True, cap_tris=False, segments=6, radius1=0.055, radius2=0.006, depth=0.52)


def build_beam_cannon(bm, cl):
    # 白熱コア円柱＋外殻シアン筒＋三重螺旋＋発射口衝撃リング
    M_core = Matrix.Translation((0, -1.6, 0.45)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffffff"), M_core,
             cap_ends=True, cap_tris=False, segments=18, radius1=0.22, radius2=0.17, depth=3.2)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#7ee8ff"),
             Matrix.Translation((0, -0.05, 0.45)), subdivisions=2, radius=0.44)
    # 発射口リング
    n_r = 24
    ri, ro = [], []
    for i in range(n_r):
        a = (i / n_r) * 2 * math.pi
        ri.append((math.cos(a) * 0.36, -0.18, 0.45 + math.sin(a) * 0.36))
        ro.append((math.cos(a) * 0.62, -0.05, 0.45 + math.sin(a) * 0.62))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#48c4ff"), hex_to_rgba("#ffffff"), closed=True)
    for ph0, col in [(0.0, "#38b8ff"), (2.09, "#88e6ff"), (4.19, "#c4f8ff")]:
        n = 26
        p_in, p_out = [], []
        for i in range(n):
            u = i / (n - 1)
            y = -0.15 - u * 3.0
            a = u * 4.5 * math.pi + ph0
            r1 = 0.28 + 0.16 * math.sin(u * math.pi)
            r2 = r1 + 0.13
            p_in.append((math.cos(a) * r1, y, 0.45 + math.sin(a) * r1))
            p_out.append((math.cos(a) * r2, y, 0.45 + math.sin(a) * r2))
        add_ribbon(bm, cl, p_in, p_out, hex_to_rgba(col), hex_to_rgba("#ffffff"), thick=0.018)


def build_shockwave_ring(bm, cl):
    # 地面から広がる二重立体フルート衝撃波リング＋上昇エネルギー歯冠
    n = 32
    p_in, p_out = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        wave = 0.10 * math.sin(a * 8.0)
        p_in.append((math.cos(a) * 0.64, math.sin(a) * 0.64, 0.04))
        p_out.append((math.cos(a) * (1.30 + wave), math.sin(a) * (1.30 + wave), 0.36 + 0.14 * math.sin(a * 8.0)))
    add_ribbon(bm, cl, p_in, p_out, hex_to_rgba("#ff8828"), hex_to_rgba("#fff6c8"), closed=True)
    p_in2, p_out2 = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        p_in2.append((math.cos(a) * 0.34, math.sin(a) * 0.34, 0.03))
        p_out2.append((math.cos(a) * 0.68, math.sin(a) * 0.68, 0.18 + 0.04 * math.cos(a * 6.0)))
    add_ribbon(bm, cl, p_in2, p_out2, hex_to_rgba("#ffffff"), hex_to_rgba("#ffcf58"), closed=True)
    for k in range(8):
        a = (k / 8.0) * 2 * math.pi
        M = Matrix.Translation((math.cos(a) * 0.96, math.sin(a) * 0.96, 0.24)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(0.55, 4, "Y")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffe47a"), M,
                 cap_ends=True, cap_tris=False, segments=5, radius1=0.075, radius2=0.008, depth=0.38)


def build_charge_aura(bm, cl):
    # 二重地面陣リング＋上昇する 4 本の螺旋オーラリボン
    n = 30
    for r0, r1, z, ci, co in [(0.68, 0.88, 0.03, "#44e298", "#f0fff0"), (0.94, 1.06, 0.06, "#86ffbc", "#ffffff")]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r0, math.sin(a) * r0, z))
            po.append((math.cos(a) * r1, math.sin(a) * r1, z + 0.02))
        add_ribbon(bm, cl, pi, po, hex_to_rgba(ci), hex_to_rgba(co), closed=True)
    for k in range(4):
        ph0 = k * 0.5 * math.pi
        ri, ro = [], []
        for i in range(18):
            u = i / 17.0
            a = ph0 + u * 2.5 * math.pi
            r = 0.86 - 0.34 * u
            z = 0.05 + u * 1.42
            w = 0.13 * math.sin(u * math.pi) + 0.03
            ri.append((math.cos(a) * r, math.sin(a) * r, z))
            ro.append((math.cos(a) * (r + w), math.sin(a) * (r + w), z + 0.16))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba("#3cd896"), hex_to_rgba("#ffffd4"))


def build_dash_cone(bm, cl):
    # キャラ本体を隠さない二重ソニックリング＋4 本の流線風切りリボン
    n = 28
    for y, r0, r1, c0, c1 in [(-0.46, 0.42, 0.66, "#ffffff", "#74e0ff"), (0.10, 0.60, 0.84, "#68d4ff", "#e8fbff")]:
        ri, ro = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            ri.append((math.cos(a) * r0, y, 0.55 + math.sin(a) * r0))
            ro.append((math.cos(a) * r1, y + 0.18, 0.55 + math.sin(a) * r1))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba(c0), hex_to_rgba(c1), closed=True)
    for k in range(4):
        ph0 = k * math.pi * 0.5
        si, so = [], []
        for i in range(16):
            u = i / 15.0
            y = -0.62 + u * 1.52
            a = ph0 + u * 1.75
            r = 0.24 + 0.54 * u
            w = 0.10 * math.sin(u * math.pi) + 0.025
            si.append((math.cos(a) * r, y, 0.55 + math.sin(a) * r))
            so.append((math.cos(a) * (r + w), y + 0.06, 0.55 + math.sin(a) * (r + w)))
        add_ribbon(bm, cl, si, so, hex_to_rgba("#4ec2ff"), hex_to_rgba("#ffffff"))


def build_proj_fireball(bm, cl):
    # 白熱コア＋中層黄金球＋深紅炎殻＋螺旋火炎リボン 3 本＋後流 5 舌
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#fffde0"),
             Matrix.Translation((0, -0.18, 0.34)), subdivisions=2, radius=0.22)
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ff5c18"),
             Matrix.Translation((0, 0.26, 0.34)) @ Matrix.Rotation(-math.pi / 2, 4, "X"),
             cap_ends=True, cap_tris=False, segments=16, radius1=0.30, radius2=0.02, depth=0.82)
    for k in range(5):
        a = k * (2 * math.pi / 5.0) + 0.25
        M = Matrix.Translation((math.cos(a) * 0.19, 0.24, 0.34 + math.sin(a) * 0.19)) @ Matrix.Rotation(-math.pi / 2, 4, "X")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffb82c" if k % 2 == 0 else "#ff7a18"), M,
                 cap_ends=True, cap_tris=False, segments=8, radius1=0.12, radius2=0.01, depth=0.62)
    for k in range(3):
        ph0 = k * 2 * math.pi / 3.0
        pi, po = [], []
        for i in range(14):
            u = i / 13.0
            a = ph0 + u * 3.8
            r = 0.28 * (1.0 - u * 0.45)
            y = -0.12 + u * 0.92
            pi.append((math.cos(a) * r, y, 0.34 + math.sin(a) * r))
            po.append((math.cos(a) * (r + 0.09), y + 0.04, 0.34 + math.sin(a) * (r + 0.09)))
        add_ribbon(bm, cl, pi, po, hex_to_rgba("#ff8224"), hex_to_rgba("#fff4a0"))


def build_proj_water_orb(bm, cl):
    # 深蒼核＋外殻ハイライト＋交差する水流リボン 3 本＋後流飛沫尾
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#2496f8"),
             Matrix.Translation((0, 0, 0.38)), subdivisions=2, radius=0.25)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#ccf4ff"),
             Matrix.Translation((0.06, -0.09, 0.45)), subdivisions=1, radius=0.13)
    for tilt, col in [(0.55, "#5cc8ff"), (-0.55, "#8eeaff"), (0.05, "#c4f8ff")]:
        n = 24
        ri, ro = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            ri.append((math.cos(a) * 0.31, math.sin(a) * 0.31, 0.38 + math.sin(a + tilt) * 0.14))
            ro.append((math.cos(a) * 0.45, math.sin(a) * 0.45, 0.38 + math.sin(a + tilt) * 0.20 + 0.03))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba(col), hex_to_rgba("#ffffff"), closed=True)


def build_proj_bolt(bm, cl):
    # 白熱稲妻コア＋枝分かれサブ放電＋周囲の電撃リング
    pts = [(0.0, -0.62, 0.34), (0.14, -0.32, 0.45), (-0.13, -0.04, 0.24), (0.14, 0.24, 0.42), (-0.08, 0.48, 0.28), (0.0, 0.68, 0.34)]
    for i in range(len(pts) - 1):
        p0, p1 = Vector(pts[i]), Vector(pts[i + 1])
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        col = "#ffffff" if i == 0 else ("#ffe844" if i % 2 else "#58dcff")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba(col), Matrix.Translation(mid) @ q,
                 cap_ends=True, cap_tris=False, segments=8, radius1=0.095, radius2=0.055, depth=d.length * 1.15)
    # 枝分かれ雷棘 4 本
    branches = [
        ((0.14, -0.32, 0.45), (0.34, -0.14, 0.56)),
        ((-0.13, -0.04, 0.24), (-0.36, 0.14, 0.16)),
        ((0.14, 0.24, 0.42), (0.36, 0.40, 0.52)),
        ((-0.08, 0.48, 0.28), (-0.30, 0.62, 0.20)),
    ]
    for a, b in branches:
        p0, p1 = Vector(a), Vector(b)
        d = p1 - p0
        q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#fffaaa"), Matrix.Translation((p0 + p1) * 0.5) @ q,
                 cap_ends=True, cap_tris=False, segments=6, radius1=0.05, radius2=0.008, depth=d.length * 1.1)
    # 電撃スパイラルリング
    ri, ro = [], []
    for i in range(20):
        a = (i / 20.0) * 2 * math.pi
        w = 0.05 * math.sin(a * 5.0)
        ri.append((math.cos(a) * (0.26 + w), -0.05, 0.34 + math.sin(a) * (0.26 + w)))
        ro.append((math.cos(a) * (0.34 + w), -0.05, 0.34 + math.sin(a) * (0.34 + w)))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#ffe438"), hex_to_rgba("#ffffff"), closed=True)


def build_proj_leaf_blade(bm, cl):
    # 光るエメラルドコア＋5 枚の鋭利な回転葉刃＋風切りトレイルリング
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#eaff9a"),
             Matrix.Translation((0, 0, 0.16)), subdivisions=2, radius=0.11)
    for k in range(5):
        a = k * (2.0 * math.pi / 5.0)
        M = (Matrix.Translation((math.cos(a) * 0.29, math.sin(a) * 0.29, 0.16))
             @ Matrix.Rotation(a + 0.42, 4, "Z")
             @ Matrix.Diagonal((0.32, 0.11, 0.032, 1.0)))
        col = "#36be4c" if k % 2 == 0 else "#86f060"
        add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba(col), M, subdivisions=1, radius=1.0)
    ri, ro = [], []
    for i in range(24):
        a = (i / 24.0) * 2 * math.pi
        ri.append((math.cos(a) * 0.44, math.sin(a) * 0.44, 0.16))
        ro.append((math.cos(a) * 0.56, math.sin(a) * 0.56, 0.19))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#64e870"), hex_to_rgba("#f0ffcf"), closed=True)


def build_proj_ice_lance(bm, cl):
    # 白芯付き鋭利多面体氷槍＋6 枚の結晶ガード＋凍結スパイラル
    M_main = Matrix.Translation((0, -0.05, 0.30)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#d8faff"), M_main,
             cap_ends=True, cap_tris=False, segments=8, radius1=0.15, radius2=0.008, depth=1.22)
    for k in range(6):
        a = k * (math.pi / 3.0)
        M_s = (Matrix.Translation((math.cos(a) * 0.16, 0.26, 0.30 + math.sin(a) * 0.16))
               @ Matrix.Rotation(math.pi / 2, 4, "X"))
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#46b8f5" if k % 2 == 0 else "#8ce6ff"), M_s,
                 cap_ends=True, cap_tris=False, segments=6, radius1=0.085, radius2=0.008, depth=0.58)
    ri, ro = [], []
    for i in range(24):
        a = (i / 24.0) * 2 * math.pi
        ri.append((math.cos(a) * 0.24, 0.18, 0.30 + math.sin(a) * 0.24))
        ro.append((math.cos(a) * 0.36, 0.32, 0.30 + math.sin(a) * 0.36))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#68d6ff"), hex_to_rgba("#ffffff"), closed=True)


def build_proj_boulder(bm, cl):
    # 重厚な岩塊＋露出鉱脈クリスタル＋周囲を回る砕石破片 5 個
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#8e7454"),
             Matrix.Translation((0, 0, 0.38)) @ Matrix.Diagonal((0.40, 0.36, 0.36, 1.0)), subdivisions=2, radius=1.0)
    for pos, col, r in [
        ((0.18, -0.14, 0.46), "#d8ba88", 0.19),
        ((-0.18, 0.12, 0.30), "#64503a", 0.21),
        ((0.02, 0.16, 0.54), "#e8c468", 0.12),
        ((-0.24, -0.10, 0.44), "#b6986c", 0.15),
    ]:
        add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba(col), Matrix.Translation(pos), subdivisions=1, radius=r)
    for k in range(5):
        a = k * (2 * math.pi / 5.0)
        p = (math.cos(a) * 0.52, 0.22 + math.sin(a * 2.0) * 0.12, 0.38 + math.sin(a) * 0.46)
        add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#b89a70"), Matrix.Translation(p), subdivisions=1, radius=0.075)


def build_proj_rune_orb(bm, cl):
    # エスパー・ゴースト用の二重幾何学ルーン球＋交差アストロラーベリング 3 本
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#f898f8"),
             Matrix.Translation((0, 0, 0.40)), subdivisions=2, radius=0.22)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#ffffff"),
             Matrix.Translation((0, -0.05, 0.40)), subdivisions=1, radius=0.12)
    for tilt_x, tilt_y, r0, r1, col in [
        (0.75, 0.35, 0.30, 0.39, "#9848e8"),
        (-0.75, -0.35, 0.32, 0.41, "#58f0e8"),
        (0.15, 1.25, 0.36, 0.43, "#ff90e0"),
    ]:
        n = 22
        ri, ro = [], []
        R = Matrix.Rotation(tilt_x, 4, "X") @ Matrix.Rotation(tilt_y, 4, "Y")
        for i in range(n):
            a = (i / n) * 2 * math.pi
            p1 = R @ Vector((math.cos(a) * r0, math.sin(a) * r0, 0))
            p2 = R @ Vector((math.cos(a) * r1, math.sin(a) * r1, 0))
            ri.append((p1.x, p1.y, p1.z + 0.40))
            ro.append((p2.x, p2.y, p2.z + 0.40))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba(col), hex_to_rgba("#ffffff"), closed=True)


def build_capture_capsule(bm, cl):
    # オリジナルの翡翠×黄金・八面体クリスタル捕獲器（上下双錐＋黄金護符リング＋四隅爪）
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#44e2c4"),
             Matrix.Translation((0, 0, 0.28)), cap_ends=True, cap_tris=False, segments=8, radius1=0.16, radius2=0.01, depth=0.24)
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#1e988e"),
             Matrix.Translation((0, 0, 0.08)) @ Matrix.Rotation(math.pi, 4, "X"),
             cap_ends=True, cap_tris=False, segments=8, radius1=0.16, radius2=0.01, depth=0.20)
    for k in range(4):
        a = k * math.pi * 0.5 + 0.4
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#f2c23c"),
                 Matrix.Translation((math.cos(a) * 0.17, math.sin(a) * 0.17, 0.19)) @ Matrix.Rotation(a, 4, "Z"),
                 cap_ends=True, cap_tris=False, segments=6, radius1=0.032, radius2=0.010, depth=0.16)
    n = 24
    ri, ro = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        ri.append((math.cos(a) * 0.17, math.sin(a) * 0.17, 0.18 + 0.03 * math.sin(a * 2.0)))
        ro.append((math.cos(a) * 0.24, math.sin(a) * 0.24, 0.18 + 0.04 * math.sin(a * 2.0)))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#f4c442"), hex_to_rgba("#fff6b8"), closed=True)


FX_SPECS = [
    ("fx_slash_crescent",  build_slash_crescent),
    ("fx_slash_twin",      build_slash_twin),
    ("fx_beam_cannon",     build_beam_cannon),
    ("fx_shockwave_ring",  build_shockwave_ring),
    ("fx_charge_aura",     build_charge_aura),
    ("fx_dash_cone",       build_dash_cone),
    ("fx_proj_fireball",   build_proj_fireball),
    ("fx_proj_water_orb",  build_proj_water_orb),
    ("fx_proj_bolt",       build_proj_bolt),
    ("fx_proj_leaf_blade", build_proj_leaf_blade),
    ("fx_proj_ice_lance",  build_proj_ice_lance),
    ("fx_proj_boulder",    build_proj_boulder),
    ("fx_proj_rune_orb",   build_proj_rune_orb),
    ("fx_capture_capsule", build_capture_capsule),
]


def main():
    for name, fn in FX_SPECS:
        export_fx(name, fn, ground_zero=True)
    print(f"DONE: {len(FX_SPECS)} 3D FX GLBs written to {OUT_DIR}")


if __name__ == "__main__":
    main()
