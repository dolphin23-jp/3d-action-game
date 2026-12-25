#!/usr/bin/env python3
"""
追加 3D 没入・重厚戦闘エフェクトメッシュ 4 種（v3）を造形し、
public/models/fx/*.glb へ書き出すスクリプト（20 → 24 種、すべて 300〜1,100 tris）。

出力:
  - fx_ground_crater.glb  (衝撃クレーター外縁＋放射状の岩破片・エネルギー亀裂)
  - fx_slash_wave.glb     (広角の三層斬撃波動＋追従スピードリボン)
  - fx_roar_rings.glb     (咆哮・衝撃用の三重音圧リング＋鋸歯フィン)
  - fx_aura_enrage.glb    (怒り・必殺溜め用の螺旋炎刃＋内周渦巻き)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import build_fx_meshes as f1

PREVIEW_PATH = (
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/27f34f8c-ffa1-4d67-a9ec-8cf3056eb8a5/"
    "scratch/fx_pack3_preview.png"
)


def build_ground_crater(bm, cl):
    # 外周のギザギザな陥没リムリング＋内側の亀裂帯＋斜めに飛び散る岩破片 10 個
    n = 24
    pi, po = [], []
    for i in range(n):
        a = (i / n) * 2.0 * math.pi
        jag = 0.08 * math.sin(a * 5.0) + 0.05 * math.cos(a * 9.0)
        r_in = 0.50 + jag * 0.6
        r_out = 1.04 + jag
        z_in = 0.03
        z_out = 0.16 + 0.05 * abs(math.sin(a * 6.0))
        pi.append((math.cos(a) * r_in, math.sin(a) * r_in, z_in))
        po.append((math.cos(a) * r_out, math.sin(a) * r_out, z_out))
    f1.add_ribbon(
        bm, cl, pi, po,
        f1.hex_to_rgba("#3e3532"), f1.hex_to_rgba("#8e7a68"),
        closed=True, thick=0.05,
    )

    # 内側のエネルギー亀裂リング
    pi2, po2 = [], []
    for i in range(n):
        a = (i / n) * 2.0 * math.pi
        jag = 0.04 * math.cos(a * 7.0)
        r_in = 0.24 + jag
        r_out = 0.48 + jag
        pi2.append((math.cos(a) * r_in, math.sin(a) * r_in, 0.05))
        po2.append((math.cos(a) * r_out, math.sin(a) * r_out, 0.07))
    f1.add_ribbon(
        bm, cl, pi2, po2,
        f1.hex_to_rgba("#ff9a42"), f1.hex_to_rgba("#ffe894"),
        closed=True, thick=0.02,
    )

    # 放射状の岩破片・衝撃スパイク 10 個
    for i in range(10):
        a = (i / 10.0) * 2.0 * math.pi + 0.14
        r = 0.86 + 0.10 * (i % 2)
        h = 0.34 + 0.18 * ((i * 3) % 3) * 0.5
        rad = 0.12 + 0.04 * (i % 2)
        tilt = 0.48 + 0.18 * (i % 3)
        rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y")
        col = "#6e6058" if i % 2 == 0 else "#9e8874"
        f1.add_prim(
            bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba(col),
            Matrix.Translation((math.cos(a) * r, math.sin(a) * r, h * 0.42)) @ rot,
            cap_ends=True, cap_tris=False, segments=5,
            radius1=rad, radius2=0.02, depth=h,
        )


def build_slash_wave(bm, cl):
    # 主となる広角三日月波動（+Z 正面 = Blender -Y 方向へ飛ぶ形状）
    n = 26
    layers = [
        (1.62, 0.56, 0.82, 0.32, "#2e96ff", "#eefaff", 0.026),
        (1.38, 0.88, 0.34, 0.46, "#7ce2ff", "#ffffff", 0.018),
        (1.18, 0.38, 0.24, 0.20, "#ffde6a", "#fffbe0", 0.016),
    ]
    for span, r_base, width, z_off, c_in, c_out, thk in layers:
        pts_in, pts_out = [], []
        for i in range(n):
            u = i / (n - 1)
            th = -span + u * span * 2.0
            arch = math.sin(u * math.pi)
            r_in = r_base - 0.08 * arch
            r_out = r_base + width * (arch ** 0.72)
            z = z_off + 0.20 * math.sin(th) + 0.08 * arch
            pts_in.append((math.sin(th) * r_in, -math.cos(th) * r_in, z))
            pts_out.append((math.sin(th) * r_out, -math.cos(th) * r_out, z + 0.05))
        f1.add_ribbon(
            bm, cl, pts_in, pts_out,
            f1.hex_to_rgba(c_in), f1.hex_to_rgba(c_out),
            closed=False, thick=thk,
        )

    # 左右後方に伸びる細身のスピードトレイル 2 本
    for side in (-1.0, 1.0):
        pts_in, pts_out = [], []
        for i in range(10):
            u = i / 9.0
            x = side * (0.98 - u * 0.28)
            y = -0.05 + u * 0.78
            z = 0.26 + u * 0.14
            w = 0.14 * (1.0 - u * 0.75)
            pts_in.append((x, y, z))
            pts_out.append((x + side * w, y + 0.04, z + 0.03))
        f1.add_ribbon(
            bm, cl, pts_in, pts_out,
            f1.hex_to_rgba("#5cc6ff"), f1.hex_to_rgba("#ffffff"),
            closed=False, thick=0.012,
        )


def build_roar_rings(bm, cl):
    # 前方（Blender -Y = glTF +Z）へ広がる三重音圧リング＋外周の鋸歯ショックフィン
    ring_specs = [
        (0.00, 0.36, 0.50, 0.58, "#ff9238", "#fff0a8", 20),
        (-0.46, 0.56, 0.74, 0.62, "#ff6830", "#ffe47c", 22),
        (-0.96, 0.80, 1.02, 0.66, "#fff2c0", "#ffffff", 24),
    ]
    for y_pos, r_in, r_out, z_c, c_in, c_out, segs in ring_specs:
        pi, po = [], []
        for i in range(segs):
            a = (i / segs) * 2.0 * math.pi
            pi.append((math.cos(a) * r_in, y_pos, z_c + math.sin(a) * r_in))
            po.append((math.cos(a) * r_out, y_pos - 0.05, z_c + math.sin(a) * r_out))
        f1.add_ribbon(
            bm, cl, pi, po,
            f1.hex_to_rgba(c_in), f1.hex_to_rgba(c_out),
            closed=True, thick=0.030,
        )

    # 鋸歯ショックフィン 8 本（放射状に広がる音圧ライン）
    for k in range(8):
        a = (k / 8.0) * 2.0 * math.pi + 0.22
        pi, po = [], []
        for i in range(8):
            u = i / 7.0
            y = 0.06 - u * 1.12
            r = 0.34 + u * 0.72
            w = 0.09 + 0.06 * math.sin(u * math.pi)
            pi.append((math.cos(a) * r, y, 0.62 + math.sin(a) * r))
            po.append((math.cos(a) * (r + w), y - 0.04, 0.62 + math.sin(a) * (r + w)))
        f1.add_ribbon(
            bm, cl, pi, po,
            f1.hex_to_rgba("#ffba4a"), f1.hex_to_rgba("#ffffff"),
            closed=False, thick=0.016,
        )


def build_aura_enrage(bm, cl):
    # 足元の二重波動リング
    n = 24
    for r0, r1, z, c0, c1 in [
        (0.56, 0.96, 0.06, "#ff3a28", "#ff9e42"),
        (0.84, 1.16, 0.16, "#ff6e2a", "#fff2a8"),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2.0 * math.pi
            pi.append((math.cos(a) * r0, math.sin(a) * r0, z))
            po.append((math.cos(a) * r1, math.sin(a) * r1, z + 0.05))
        f1.add_ribbon(
            bm, cl, pi, po,
            f1.hex_to_rgba(c0), f1.hex_to_rgba(c1),
            closed=True, thick=0.025,
        )

    # 渦を巻いて立ち昇る炎刃 6 本（外周）＋鋭い内周スピラル 3 本
    for k in range(6):
        base_a = k * (math.pi / 3.0)
        pi, po = [], []
        for i in range(12):
            u = i / 11.0
            a = base_a + u * 1.45
            r = 0.72 + 0.24 * math.sin(u * math.pi)
            z = 0.08 + u * 2.10
            w = 0.26 * (1.0 - u * 0.72)
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a + 0.18) * (r + w), math.sin(a + 0.18) * (r + w), z + 0.08))
        f1.add_ribbon(
            bm, cl, pi, po,
            f1.hex_to_rgba("#ff2e22"), f1.hex_to_rgba("#ffe46e"),
            closed=False, thick=0.020,
        )

    for k in range(3):
        base_a = k * (2.0 * math.pi / 3.0) + 0.5
        pi, po = [], []
        for i in range(12):
            u = i / 11.0
            a = base_a - u * 2.6
            r = 0.42 + 0.14 * (1.0 - u)
            z = 0.15 + u * 1.85
            w = 0.16 * (1.0 - u * 0.55)
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + w), math.sin(a) * (r + w), z + 0.06))
        f1.add_ribbon(
            bm, cl, pi, po,
            f1.hex_to_rgba("#ffaa32"), f1.hex_to_rgba("#ffffff"),
            closed=False, thick=0.014,
        )


FX3_SPECS = [
    ("fx_ground_crater", build_ground_crater),
    ("fx_slash_wave", build_slash_wave),
    ("fx_roar_rings", build_roar_rings),
    ("fx_aura_enrage", build_aura_enrage),
]


def render_preview():
    """書き出した 4 種 GLB を 2x2 に並べて確認用画像をレンダリングする。"""
    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    f1.reset_scene()
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "FLAT"
    scn.display.shading.color_type = "VERTEX"
    scn.render.resolution_x = 960
    scn.render.resolution_y = 640
    scn.world = bpy.data.worlds.new("PrevWorld")
    scn.world.color = (0.11, 0.13, 0.18)

    offsets = [(-1.8, 0.0, 0.9), (1.8, 0.0, 0.9), (-1.8, 0.0, -1.5), (1.8, 0.0, -1.5)]
    for (name, _), (ox, oy, oz) in zip(FX3_SPECS, offsets):
        path = os.path.join(f1.OUT_DIR, f"{name}.glb")
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        for obj in bpy.data.objects:
            if obj not in before and obj.parent is None:
                obj.location = (ox, oy, oz)

    cam_data = bpy.data.cameras.new("PrevCam")
    cam_data.lens = 36
    cam = bpy.data.objects.new("PrevCam", cam_data)
    scn.collection.objects.link(cam)
    cam.location = (0.0, -6.8, 3.8)
    direction = Vector((0.0, 0.0, 0.2)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scn.camera = cam

    scn.render.filepath = PREVIEW_PATH
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW SAVED: {PREVIEW_PATH}")


def main():
    for name, fn in FX3_SPECS:
        f1.export_fx(name, fn, ground_zero=True)
    render_preview()
    print(f"DONE: {len(FX3_SPECS)} pack3 3D FX GLBs written to {f1.OUT_DIR}")


if __name__ == "__main__":
    main()
