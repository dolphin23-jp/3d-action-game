#!/usr/bin/env python3
"""
アニメ調の軽量 3D 技エフェクトメッシュ 14 種を Blender 4.0.2 で造形し、
public/models/fx/*.glb へ書き出すスクリプト（art/src/fx/ 専用）。

AGENTS.md §6 規格完全準拠:
  - glTF 2.0 .glb、1 メッシュ、頂点カラー（BYTE_COLOR sRGB）、法線マップなし
  - 三角形 150〜1,200（上限 1,500 以内）、ファイルサイズ 8〜60 KB
  - 原点は発射/接地/中心基準、正面 +Z、回転・拡大縮小適用済み、英小文字名のみ

実行:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender -b -P art/src/fx/build_fx_meshes.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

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


def add_ribbon(bm, col_layer, pts_inner, pts_outer, rgba_inner, rgba_outer, closed=False):
    """内側・外側の頂点列から厚みのある表裏両面クリーンな 3D リボン帯（または閉じた筒）を作る。"""
    n = len(pts_inner)
    vi_top = [bm.verts.new(Vector(p)) for p in pts_inner]
    vo_top = [bm.verts.new(Vector(p)) for p in pts_outer]
    # わずかに厚みオフセットして裏返りゼロ・アウトライン映えする閉立体リボンにする
    thick = 0.018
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

    # 原点調整：足もと y=0 (Blender z=0) & X/Z 中央寄せ（ground_zero=True の場合）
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
    mesh.color_attributes.remove(mesh.color_attributes[0]) if False else None
    # Convert float color layer to BYTE_COLOR in sRGB directly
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
    # 弧を描く 3D アニメ斬撃波（正面 -Y 方向へ張り出す三日月刃）
    n = 18
    pts_in, pts_out = [], []
    for i in range(n):
        u = i / (n - 1)
        th = -1.35 + u * 2.70  # -Y 中心に扇状
        r_in = 0.65
        r_out = 0.68 + 0.58 * math.sin(u * math.pi) ** 0.85
        z_tilt = 0.35 + 0.25 * math.sin(th)
        pts_in.append((math.sin(th) * r_in, -math.cos(th) * r_in, z_tilt))
        pts_out.append((math.sin(th) * r_out, -math.cos(th) * r_out, z_tilt + 0.06))
    add_ribbon(bm, cl, pts_in, pts_out, hex_to_rgba("#48b8ff"), hex_to_rgba("#ffffff"))


def build_slash_twin(bm, cl):
    # X 字交差の二連強斬撃波
    for tilt, col_in, col_out in [(0.55, "#ff6828", "#fff6c0"), (-0.55, "#ff9a2e", "#ffffff")]:
        n = 16
        pts_in, pts_out = [], []
        for i in range(n):
            u = i / (n - 1)
            th = -1.2 + u * 2.4
            r_in = 0.55
            r_out = 0.58 + 0.52 * math.sin(u * math.pi) ** 0.85
            x = math.sin(th) * r_in
            y = -math.cos(th) * r_in
            z = 0.55 + math.sin(th) * tilt
            pts_in.append((x, y, z))
            pts_out.append((math.sin(th) * r_out, -math.cos(th) * r_out, z + 0.04 * math.copysign(1, tilt)))
        add_ribbon(bm, cl, pts_in, pts_out, hex_to_rgba(col_in), hex_to_rgba(col_out))


def build_beam_cannon(bm, cl):
    # 芯の太いビーム円柱＋周囲を巻き付く二重螺旋エネルギー帯＋発射口フレア
    M_core = Matrix.Translation((0, -1.6, 0.45)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffffff"), M_core,
             cap_ends=True, cap_tris=False, segments=12, radius1=0.20, radius2=0.16, depth=3.2)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#7ee8ff"),
             Matrix.Translation((0, -0.05, 0.45)), subdivisions=2, radius=0.40)
    for ph0, col in [(0.0, "#38b8ff"), (math.pi, "#b8f4ff")]:
        n = 28
        p_in, p_out = [], []
        for i in range(n):
            u = i / (n - 1)
            y = -0.15 - u * 3.0
            a = u * 4.5 * math.pi + ph0
            r1 = 0.30 + 0.14 * math.sin(u * math.pi)
            r2 = r1 + 0.12
            p_in.append((math.cos(a) * r1, y, 0.45 + math.sin(a) * r1))
            p_out.append((math.cos(a) * r2, y, 0.45 + math.sin(a) * r2))
        add_ribbon(bm, cl, p_in, p_out, hex_to_rgba(col), hex_to_rgba("#ffffff"))


def build_shockwave_ring(bm, cl):
    # 地面から広がる立体フルート衝撃波リング＋上向きエネルギー波冠
    n = 24
    p_in, p_out = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        wave = 0.08 * math.sin(a * 6.0)
        p_in.append((math.cos(a) * 0.65, math.sin(a) * 0.65, 0.05))
        p_out.append((math.cos(a) * (1.25 + wave), math.sin(a) * (1.25 + wave), 0.34 + 0.10 * math.sin(a * 8.0)))
    add_ribbon(bm, cl, p_in, p_out, hex_to_rgba("#ff9838"), hex_to_rgba("#fff6c8"), closed=True)
    p_in2, p_out2 = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        p_in2.append((math.cos(a) * 0.35, math.sin(a) * 0.35, 0.04))
        p_out2.append((math.cos(a) * 0.68, math.sin(a) * 0.68, 0.16))
    add_ribbon(bm, cl, p_in2, p_out2, hex_to_rgba("#ffffff"), hex_to_rgba("#ffcf58"), closed=True)


def build_charge_aura(bm, cl):
    # 地面の魔法陣リング＋上昇する 3 本の螺旋オーラリボン
    n = 24
    p_in, p_out = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        p_in.append((math.cos(a) * 0.72, math.sin(a) * 0.72, 0.03))
        p_out.append((math.cos(a) * 0.92, math.sin(a) * 0.92, 0.05))
    add_ribbon(bm, cl, p_in, p_out, hex_to_rgba("#60e8a8"), hex_to_rgba("#f0fff0"), closed=True)
    for k in range(3):
        ph0 = k * 2.0 * math.pi / 3.0
        ri, ro = [], []
        for i in range(20):
            u = i / 19.0
            a = ph0 + u * 2.6 * math.pi
            r = 0.82 - 0.32 * u
            z = 0.06 + u * 1.35
            w = 0.12 * math.sin(u * math.pi) + 0.03
            ri.append((math.cos(a) * r, math.sin(a) * r, z))
            ro.append((math.cos(a) * (r + w), math.sin(a) * (r + w), z + 0.16))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba("#48d898"), hex_to_rgba("#ffffd0"))


def build_dash_cone(bm, cl):
    # キャラ本体を隠さない中空ソニックリング＋4 本の螺旋風切りリボン（正面 -Y 先端）
    n = 20
    ri, ro = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        ri.append((math.cos(a) * 0.42, -0.45, 0.55 + math.sin(a) * 0.42))
        ro.append((math.cos(a) * 0.64, -0.22, 0.55 + math.sin(a) * 0.64))
    add_ribbon(bm, cl, ri, ro, hex_to_rgba("#ffffff"), hex_to_rgba("#7ee2ff"), closed=True)
    for k in range(4):
        ph0 = k * math.pi * 0.5
        si, so = [], []
        for i in range(16):
            u = i / 15.0
            y = -0.60 + u * 1.45
            a = ph0 + u * 1.65
            r = 0.22 + 0.52 * u
            w = 0.09 * math.sin(u * math.pi) + 0.02
            si.append((math.cos(a) * r, y, 0.55 + math.sin(a) * r))
            so.append((math.cos(a) * (r + w), y + 0.06, 0.55 + math.sin(a) * (r + w)))
        add_ribbon(bm, cl, si, so, hex_to_rgba("#58c8ff"), hex_to_rgba("#ffffff"))


def build_proj_fireball(bm, cl):
    # 白熱コア＋炎の尾 5 舌（正面 -Y 先端、+Y 側へ炎尾）
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#fff6b0"),
             Matrix.Translation((0, -0.14, 0.32)), subdivisions=2, radius=0.24)
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ff6818"),
             Matrix.Translation((0, 0.25, 0.32)) @ Matrix.Rotation(-math.pi / 2, 4, "X"),
             cap_ends=True, cap_tris=False, segments=10, radius1=0.28, radius2=0.03, depth=0.72)
    for k in range(4):
        a = k * math.pi * 0.5 + 0.35
        M = Matrix.Translation((math.cos(a) * 0.17, 0.22, 0.32 + math.sin(a) * 0.17)) @ Matrix.Rotation(-math.pi / 2, 4, "X")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#ffae28"), M,
                 cap_ends=True, cap_tris=False, segments=7, radius1=0.13, radius2=0.01, depth=0.55)


def build_proj_water_orb(bm, cl):
    # 鮮やかな水弾コア＋周囲を巻く水流リング 2 本
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#38a8ff"),
             Matrix.Translation((0, 0, 0.36)), subdivisions=2, radius=0.25)
    for tilt in (0.48, -0.48):
        n = 18
        ri, ro = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            ri.append((math.cos(a) * 0.30, math.sin(a) * 0.30, 0.36 + math.sin(a) * tilt * 0.25))
            ro.append((math.cos(a) * 0.44, math.sin(a) * 0.44, 0.36 + math.sin(a) * tilt * 0.35 + 0.04))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba("#8ce4ff"), hex_to_rgba("#ffffff"), closed=True)


def build_proj_bolt(bm, cl):
    # ジグザグ雷槍（-Y 先端）
    pts = [(0.0, -0.55, 0.32), (0.12, -0.22, 0.42), (-0.12, 0.05, 0.26), (0.10, 0.32, 0.38), (0.0, 0.58, 0.32)]
    for i in range(len(pts) - 1):
        p0, p1 = Vector(pts[i]), Vector(pts[i + 1])
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        M = Matrix.Translation(mid) @ q
        col = "#ffffff" if i == 0 else ("#ffe848" if i % 2 else "#58d8ff")
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba(col), M,
                 cap_ends=True, cap_tris=False, segments=6, radius1=0.09, radius2=0.05, depth=d.length * 1.12)


def build_proj_leaf_blade(bm, cl):
    # 3 枚の回転カッター葉っぱ（中央エメラルド核＋鋭い葉刃 3 枚）
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#d8ff88"),
             Matrix.Translation((0, 0, 0.14)), subdivisions=1, radius=0.10)
    for k in range(3):
        a = k * 2.0 * math.pi / 3.0
        M = (Matrix.Translation((math.cos(a) * 0.26, math.sin(a) * 0.26, 0.14))
             @ Matrix.Rotation(a + 0.45, 4, "Z")
             @ Matrix.Diagonal((0.32, 0.12, 0.035, 1.0)))
        col = "#3cc452" if k != 0 else "#8cf064"
        add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba(col), M, subdivisions=1, radius=1.0)


def build_proj_ice_lance(bm, cl):
    # 多面体の鋭い氷柱スピア＋結晶ガード
    M_main = Matrix.Translation((0, 0, 0.28)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#a8f0ff"), M_main,
             cap_ends=True, cap_tris=False, segments=6, radius1=0.14, radius2=0.01, depth=1.10)
    for k in range(3):
        a = k * 2.0 * math.pi / 3.0
        M_s = (Matrix.Translation((math.cos(a) * 0.14, 0.28, 0.28 + math.sin(a) * 0.14))
               @ Matrix.Rotation(math.pi / 2, 4, "X"))
        add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#52c4f5"), M_s,
                 cap_ends=True, cap_tris=False, segments=5, radius1=0.09, radius2=0.01, depth=0.52)


def build_proj_boulder(bm, cl):
    # ゴツゴツした多面体メテオ岩＋割れ目ハイライト
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#9c8464"),
             Matrix.Translation((0, 0, 0.36)) @ Matrix.Diagonal((0.38, 0.34, 0.35, 1.0)), subdivisions=1, radius=1.0)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#d2b486"),
             Matrix.Translation((0.14, -0.10, 0.44)), subdivisions=1, radius=0.22)
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#6e5a42"),
             Matrix.Translation((-0.15, 0.10, 0.28)), subdivisions=1, radius=0.20)


def build_proj_rune_orb(bm, cl):
    # エスパー・ゴースト用の幾何学ルーン球＋交差リング 2 本
    add_prim(bm, cl, bmesh.ops.create_icosphere, hex_to_rgba("#f898f8"),
             Matrix.Translation((0, 0, 0.38)), subdivisions=2, radius=0.21)
    for tilt_x, tilt_y, col in [(0.7, 0.3, "#9848e8"), (-0.7, -0.3, "#60f0e8")]:
        n = 16
        ri, ro = [], []
        R = Matrix.Rotation(tilt_x, 4, "X") @ Matrix.Rotation(tilt_y, 4, "Y")
        for i in range(n):
            a = (i / n) * 2 * math.pi
            p1 = R @ Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 0))
            p2 = R @ Vector((math.cos(a) * 0.40, math.sin(a) * 0.40, 0))
            ri.append((p1.x, p1.y, p1.z + 0.38))
            ro.append((p2.x, p2.y, p2.z + 0.38))
        add_ribbon(bm, cl, ri, ro, hex_to_rgba(col), hex_to_rgba("#ffffff"), closed=True)


def build_capture_capsule(bm, cl):
    # オリジナルの翡翠×黄金・八面体クリスタル捕獲器（上下双錐クリスタル＋黄金枠リング）
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#44e2c4"),
             Matrix.Translation((0, 0, 0.26)), cap_ends=True, cap_tris=False, segments=6, radius1=0.16, radius2=0.01, depth=0.22)
    add_prim(bm, cl, bmesh.ops.create_cone, hex_to_rgba("#24a898"),
             Matrix.Translation((0, 0, 0.08)) @ Matrix.Rotation(math.pi, 4, "X"),
             cap_ends=True, cap_tris=False, segments=6, radius1=0.16, radius2=0.01, depth=0.18)
    # 黄金の護符リング
    n = 18
    ri, ro = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        ri.append((math.cos(a) * 0.17, math.sin(a) * 0.17, 0.17 + 0.03 * math.sin(a * 2.0)))
        ro.append((math.cos(a) * 0.23, math.sin(a) * 0.23, 0.17 + 0.04 * math.sin(a * 2.0)))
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
