#!/usr/bin/env python3
"""
P4 Wave 1：追加 3D 技・状態・設置・必殺エフェクトメッシュ 6 種を造形し、
public/models/fx/*.glb へ書き出すスクリプト（14 → 20 種へ拡張）。

出力:
  - fx_guard_dome.glb      (守る六角エネルギーバリアドーム)
  - fx_heal_ring.glb       (回復・バフの光の輪＋上昇リボン)
  - fx_trap_spikes.glb     (設置技マキビシ・岩棘トラップ)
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
    # 六角形フレーム＋半透明調の幾何学パネル帯（中が見えるオープン構造）
    n = 6
    for ring_z, r_in, r_out, col_i, col_o in [
        (0.08, 0.88, 0.96, f1.hex_to_rgba("#52e8ff"), f1.hex_to_rgba("#c8faff")),
        (0.58, 0.82, 0.90, f1.hex_to_rgba("#44c8ff"), f1.hex_to_rgba("#b4f6ff")),
        (1.06, 0.56, 0.64, f1.hex_to_rgba("#86f6ff"), f1.hex_to_rgba("#ffffff")),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r_in, math.sin(a) * r_in, ring_z))
            po.append((math.cos(a) * r_out, math.sin(a) * r_out, ring_z))
        f1.add_ribbon(bm, cl, pi, po, col_i, col_o, closed=True)
    # 6 本の斜め支柱リブ
    for i in range(n):
        a = (i / n) * 2 * math.pi
        p0 = (math.cos(a) * 0.92, math.sin(a) * 0.92, 0.08)
        p1 = (math.cos(a) * 0.60, math.sin(a) * 0.60, 1.06)
        mid = tuple((p0[k] + p1[k]) * 0.5 for k in range(3))
        dv = Vector(p1) - Vector(p0)
        q = dv.to_track_quat("Z", "Y").to_matrix().to_4x4()
        f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba("#8ef6ff"),
                    Matrix.Translation(mid) @ q,
                    cap_ends=True, cap_tris=False, segments=6, radius1=0.045, radius2=0.035, depth=dv.length)


def build_heal_ring(bm, cl):
    # 足もとの二重癒やしリング＋上昇する光の葉リボン 3 本
    n = 18
    for r0, r1, z, c0, c1 in [
        (0.62, 0.82, 0.06, f1.hex_to_rgba("#52f09a"), f1.hex_to_rgba("#d8ffe8")),
        (0.88, 0.98, 0.14, f1.hex_to_rgba("#88ffbc"), f1.hex_to_rgba("#ffffff")),
    ]:
        pi, po = [], []
        for i in range(n):
            a = (i / n) * 2 * math.pi
            pi.append((math.cos(a) * r0, math.sin(a) * r0, z))
            po.append((math.cos(a) * r1, math.sin(a) * r1, z))
        f1.add_ribbon(bm, cl, pi, po, c0, c1, closed=True)
    for k in range(3):
        base_a = k * 2 * math.pi / 3
        pi, po = [], []
        for i in range(12):
            u = i / 11.0
            a = base_a + u * 2.4
            r = 0.72 - u * 0.18
            z = 0.12 + u * 1.45
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + 0.12), math.sin(a) * (r + 0.12), z + 0.08))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#48e692"), f1.hex_to_rgba("#e2fff0"), closed=False)


def build_trap_spikes(bm, cl):
    # 設置技：地面から突き出す鋭利な岩・金属トゲ 7 本
    specs = [
        (0.0, 0.0, 0.85, 0.18, 0.0, 0.0, "#7c7288"),
        (0.36, 0.18, 0.62, 0.14, 0.28, -0.18, "#948aa2"),
        (-0.34, 0.22, 0.66, 0.14, -0.25, -0.22, "#948aa2"),
        (0.18, -0.36, 0.58, 0.13, 0.18, 0.30, "#686076"),
        (-0.26, -0.32, 0.56, 0.13, -0.22, 0.26, "#686076"),
        (0.52, -0.16, 0.44, 0.11, 0.36, 0.12, "#b4a8c4"),
        (-0.50, -0.06, 0.46, 0.11, -0.36, 0.06, "#b4a8c4"),
    ]
    for x, y, h, r, rx, ry, col in specs:
        rot = Matrix.Rotation(rx, 4, "Y") @ Matrix.Rotation(ry, 4, "X")
        f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba(col),
                    Matrix.Translation((x, y, h * 0.46)) @ rot,
                    cap_ends=True, cap_tris=False, segments=5, radius1=r, radius2=0.012, depth=h)


def build_ult_pillar(bm, cl):
    # 必殺技：空へ貫く細身コア光柱＋螺旋帯＋足もとリング
    f1.add_prim(bm, cl, bmesh.ops.create_cone, f1.hex_to_rgba("#fffce0"),
                Matrix.Translation((0, 0, 1.85)),
                cap_ends=True, cap_tris=False, segments=12, radius1=0.38, radius2=0.28, depth=3.6)
    for k in range(2):
        base_a = k * math.pi
        pi, po = [], []
        for i in range(18):
            u = i / 17.0
            a = base_a + u * 5.2
            r = 0.68 - u * 0.12
            z = 0.10 + u * 3.45
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + 0.18), math.sin(a) * (r + 0.18), z + 0.14))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#ff9e36"), f1.hex_to_rgba("#fff4a6"), closed=False)
    n = 16
    pi, po = [], []
    for i in range(n):
        a = (i / n) * 2 * math.pi
        pi.append((math.cos(a) * 0.72, math.sin(a) * 0.72, 0.08))
        po.append((math.cos(a) * 1.18, math.sin(a) * 1.18, 0.16))
    f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#ff6828"), f1.hex_to_rgba("#ffe478"), closed=True)


def build_tornado_funnel(bm, cl):
    # 螺旋状に広がる竜巻リボン 3 条（中心が透けてシルエットが軽快）
    for k in range(3):
        base_a = k * 2 * math.pi / 3
        pi, po = [], []
        for i in range(20):
            u = i / 19.0
            a = base_a + u * 6.0
            r = 0.18 + u * 0.85
            z = 0.05 + u * 2.15
            w = 0.10 + u * 0.14
            pi.append((math.cos(a) * r, math.sin(a) * r, z))
            po.append((math.cos(a) * (r + w), math.sin(a) * (r + w), z + 0.06))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#76e4e0"), f1.hex_to_rgba("#e8fffe"), closed=False)


def build_meteor_core(bm, cl):
    # 燃え盛る隕石弾コア＋火炎尾翼 4 枚
    f1.add_prim(bm, cl, bmesh.ops.create_icosphere, f1.hex_to_rgba("#52383a"),
                Matrix.Translation((0, 0, 0.42)), subdivisions=2, radius=0.38)
    f1.add_prim(bm, cl, bmesh.ops.create_icosphere, f1.hex_to_rgba("#ff8828"),
                Matrix.Translation((0, -0.10, 0.42)) @ Matrix.Diagonal((0.42, 0.46, 0.40, 1.0)),
                subdivisions=1, radius=1.0)
    # 後ろ（+Y）へ伸びる炎の流線 4 本
    for k in range(4):
        a = k * math.pi * 0.5 + 0.4
        pi, po = [], []
        for i in range(8):
            u = i / 7.0
            r = 0.34 * (1.0 - u * 0.72)
            y = 0.12 + u * 1.15
            pi.append((math.cos(a) * r, y, 0.42 + math.sin(a) * r))
            po.append((math.cos(a) * (r + 0.16 * (1.0 - u * 0.5)), y + 0.06, 0.42 + math.sin(a) * (r + 0.16 * (1.0 - u * 0.5))))
        f1.add_ribbon(bm, cl, pi, po, f1.hex_to_rgba("#ff5420"), f1.hex_to_rgba("#ffe466"), closed=False)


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
