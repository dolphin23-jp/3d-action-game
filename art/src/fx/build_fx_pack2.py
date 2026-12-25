#!/usr/bin/env python3
"""
追加 3D 技・状態・設置・必殺エフェクトメッシュ 6 種（v2）を造形し、
public/models/fx/*.glb へ書き出すスクリプト（14 → 20 種、すべて 300〜1,200 tris）。

出力:
  - fx_guard_dome.glb      (守る六角エネルギーバリアドーム)
  - fx_heal_ring.glb       (回復・バフの光の輪＋上昇リボン)
  - fx_trap_spikes.glb     (設置技の岩棘トラップ)
  - fx_ult_pillar.glb      (必殺技・大爆発の貫通光柱)
  - fx_tornado_funnel.glb  (竜巻・渦潮の螺旋ファンネル)
  - fx_meteor_core.glb     (隕石・超エネルギー弾コア)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import build_fx_meshes as f1


def build_guard_dome(bm, cl):
    # 多層六角バリアリング＋斜めクリスタル支柱＋頂上キャップ
    n = 12
    for ring_z, r_in, r_out, col_i, col_o in [
        (0.06, 0.88, 0.98, f1.hex_to_rgba("#3ee2ff"), f1.hex_to_rgba("#d4faff")),
        (0.56, 0.80, 0.89, f1.hex_to_rgba("#34b8ff"), f1.hex_to_rgba("#b4f6ff")),
        (1.02, 0.56, 0.64, f1.hex_to_rgba("#76f0ff"), f1.hex_to_rgba("#ffffff")),
        (1.30, 0.24, 0.30, f1.hex_to_rgba("#ccfaff"), f1.hex_to_rgba("#ffffff")),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r_in, math.sin(a) * r_in, ring_z))
            po.append((math.cos(a) * r_out, math.sin(a) * r_out, ring_z))
        f1.add_ribbon(bm, cl, pi, po, col_i, col_o, closed=True)
    for i in range(6):
        a = (i / 6.0) * 2 * math.pi
        for p0, p1 in [
            ((math.cos(a) * 0.93, math.sin(a) * 0.93, 0.06), (math.cos(a) * 0.84, math.sin(a) * 0.84, 0.56)),
            ((math.cos(a) * 0.84, math.sin(a) * 0.84, 0.56), (math.cos(a) * 0.60, math.sin(a) * 0.60, 1.02)),
            ((math.cos(a) * 0.60, math.sin(a) * 0.60, 1.02), (math.cos(a) * 0.27, math.sin(a) * 0.27, 1.30)),
        ]:
            mid = tuple((p0[k] + p1[k]) * 0.5 for k in range(3))
            dv = Vector(p1) - Vector(p0)
            q = dv.to_track_quat("Z", "Y").to_matrix().to_4x4()
            f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba("#8ef6ff"),
                        Matrix.Translation(mid) @ q,
                        cap_ends=True, cap_tris=False, segments=6, radius1=0.042, radius2=0.032, depth=dv.length)


def build_heal_ring(bm, cl):
    # 足もとの二重癒やしリング＋上昇する光の葉リボン 4 本＋浮かぶ光粒ダイヤ
    n = 28
    for r0, r1, z, c0, c1 in [
        (0.58, 0.82, 0.05, f1.hex_to_rgba("#44ec92"), f1.hex_to_rgba("#d8ffe8")),
        (0.88, 1.00, 0.14, f1.hex_to_rgba("#86ffbc"), f1.hex_to_rgba("#ffffff")),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r0, math.sin(a) * r0, z))
            po.append((math.cos(a) * r1, math.sin(a) * r1, z))
        f1.add_ribbon(bm, cl, pi, po, c0, c1, closed=True)
    for k in range(4):
        base_a = k * math.pi * 0.5
        pi, po = [], []
        for i in range(14):
            u = i / 13.0
            a = base_a + u * 2.5
            r = 0.74 - u * 0.20
            z = 0.10 + u * 1.50
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + 0.13), math.sin(a) * (r + 0.13), z + 0.08))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#40e690"), f1.hex_to_rgba("#ecfff4"), closed=False)
        # 頂上の回復ダイヤ
        a_top = base_a + 2.5
        f1.add_prim(bm, cl, bmesh.ops.create_icosphere, f1.hex_to_rgba("#ffffff"),
                    Matrix.Translation((math.cos(a_top) * 0.54, math.sin(a_top) * 0.54, 1.62)) @ Matrix.Diagonal((0.06, 0.06, 0.11, 1.0)),
                    subdivisions=1, radius=1.0)


def build_trap_spikes(bm, cl):
    # 設置技：岩盤ベース＋鋭利な多面体岩・金属トゲ 9 本＋警告紫リング
    n = 20
    pi, po = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        pi.append((math.cos(a) * 0.56, math.sin(a) * 0.56, 0.04))
        po.append((math.cos(a) * 0.74, math.sin(a) * 0.74, 0.07))
    f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#a862ff"), f1.hex_to_rgba("#f0d8ff"), closed=True)
    specs = [
        (0.0, 0.0, 0.96, 0.19, 0.0, 0.0, "#6c627a"),
        (0.36, 0.18, 0.68, 0.15, 0.28, -0.18, "#8e829e"),
        (-0.34, 0.22, 0.72, 0.15, -0.25, -0.22, "#8e829e"),
        (0.18, -0.36, 0.62, 0.13, 0.18, 0.30, "#645c72"),
        (-0.26, -0.32, 0.60, 0.13, -0.22, 0.26, "#645c72"),
        (0.52, -0.16, 0.48, 0.11, 0.38, 0.12, "#b4a8c8"),
        (-0.50, -0.06, 0.50, 0.11, -0.38, 0.06, "#b4a8c8"),
        (0.06, 0.46, 0.52, 0.12, -0.10, -0.36, "#a498b8"),
        (-0.08, -0.48, 0.46, 0.11, 0.08, 0.38, "#a498b8"),
    ]
    for x, y, h, r, rx, ry, col in specs:
        rot = Matrix.Rotation(rx, 4, "Y") @ Matrix.Rotation(ry, 4, "X")
        f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba(col),
                    Matrix.Translation((x, y, h * 0.46)) @ rot,
                    cap_ends=True, cap_tris=False, segments=6, radius1=r, radius2=0.012, depth=h)


def build_ult_pillar(bm, cl):
    # 必殺技：空へ貫く太い白熱光柱＋三重螺旋エネルギー帯＋二重衝撃波リング
    f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba("#fffde4"),
                Matrix.Translation((0, 0, 1.85)),
                cap_ends=True, cap_tris=False, segments=20, radius1=0.40, radius2=0.28, depth=3.6)
    for k in range(3):
        base_a = k * (2 * math.pi / 3.0)
        pi, po = [], []
        for i in range(20):
            u = i / 19.0
            a = base_a + u * 5.2
            r = 0.72 - u * 0.14
            z = 0.08 + u * 3.48
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + 0.19), math.sin(a) * (r + 0.19), z + 0.14))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#ff962c"), f1.hex_to_rgba("#fff6ae"), closed=False)
    n = 28
    for r0, r1, z, c0, c1 in [
        (0.70, 1.24, 0.08, "#ff5822", "#ffe478"),
        (0.46, 0.74, 0.42, "#ffae36", "#ffffff"),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r0, math.sin(a) * r0, z))
            po.append((math.cos(a) * r1, math.sin(a) * r1, z + 0.10))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba(c0), f1.hex_to_rgba(c1), closed=True)


def build_tornado_funnel(bm, cl):
    # 4 条の滑らかな螺旋竜巻リボン＋頂上リング
    for k in range(4):
        base_a = k * math.pi * 0.5
        pi, po = [], []
        for i in range(22):
            u = i / 21.0
            a = base_a + u * 6.2
            r = 0.18 + u * 0.88
            z = 0.05 + u * 2.20
            w = 0.11 + u * 0.15
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + w), math.sin(a) * (r + w), z + 0.06))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#62dedc"), f1.hex_to_rgba("#ecfffe"), closed=False)


def build_meteor_core(bm, cl):
    # 燃え盛る隕石岩塊＋白熱先頭シェル＋火炎尾翼 6 枚
    f1.add_prim(bm, cl, bmesh.ops.create_icosphere, f1.hex_to_rgba("#4c3438"),
                Matrix.Translation((0, 0, 0.44)), subdivisions=2, radius=0.40)
    f1.add_prim(bm, cl, bmesh.ops.create_icosphere, hex_col := f1.hex_to_rgba("#ff9624"),
                Matrix.Translation((0, -0.14, 0.44)) @ Matrix.Diagonal((0.44, 0.46, 0.42, 1.0)),
                subdivisions=2, radius=1.0)
    f1.add_prim(bm, cl, bmesh.ops.create_icosphere, f1.hex_to_rgba("#fff6b8"),
                Matrix.Translation((0, -0.32, 0.44)), subdivisions=1, radius=0.22)
    for k in range(6):
        a = k * (math.pi / 3.0) + 0.2
        pi, po = [], []
        for i in range(10):
            u = i / 9.0
            r = 0.36 * (1.0 - u * 0.72)
            y = 0.12 + u * 1.24
            pi.append((math.cos(a) * r, y, 0.44 + math.sin(a) * r))
            po.append((math.cos(a) * (r + 0.18 * (1.0 - u * 0.45)), y + 0.06, 0.44 + math.sin(a) * (r + 0.18 * (1.0 - u * 0.45))))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#ff4e1c"), f1.hex_to_rgba("#ffe868"), closed=False)


FX2_SPECS = [
    ("fx_guard_dome", build_guard_dome),
    ("fx_heal_ring", build_heal_ring),
    ("fx_trap_spikes", build_trap_spikes),
    ("fx_ult_pillar", build_ult_pillar),
    ("fx_tornado_funnel", build_tornado_funnel),
    ("fx_meteor_core", build_meteor_core),
]


def main():
    for name, fn in FX2_SPECS:
        f1.export_fx(name, fn, ground_zero=True)
    print(f"DONE: {len(FX2_SPECS)} extra 3D FX GLBs written to {f1.OUT_DIR}")


if __name__ == "__main__":
    main()
