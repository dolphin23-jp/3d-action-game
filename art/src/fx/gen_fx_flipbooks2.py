#!/usr/bin/env python3
"""
P4 Wave 1：追加 4×4（16 コマ）アニメ調 VFX フリップブック 8 種を生成し、
public/textures/fx/*.png（1024×1024 RGBA）へ書き出すスクリプト（18 → 26 種へ拡張）。

出力:
  fx_heal_sparkle, fx_capture_burst, fx_evolution_light,
  fx_status_burn, fx_status_freeze, fx_status_paralyze,
  fx_guard_hex, fx_ult_nova
プレビュー: art/concept/p4_vfx_pack2_sheet.png
"""

import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
import gen_fx_flipbooks as g1

OUT_DIR = g1.OUT_DIR
SHEET_PNG = os.path.join(g1.REPO_ROOT, "art", "concept", "p4_vfx_pack2_sheet.png")
CELL = 256


def render_grid(name, frame_fn):
    sheet = Image.new("RGBA", (CELL * 4, CELL * 4), (0, 0, 0, 0))
    frames = []
    for idx in range(16):
        t = idx / 15.0
        rgba = frame_fn(t)
        im = Image.fromarray(np.clip(rgba * 255.0, 0, 255).astype(np.uint8), "RGBA")
        sheet.paste(im, ((idx % 4) * CELL, (idx // 4) * CELL))
        frames.append(im)
    os.makedirs(OUT_DIR, exist_ok=True)
    p = os.path.join(OUT_DIR, f"{name}.png")
    sheet.save(p, "PNG", optimize=True)
    print(f"○ {name:22s}: 1024x1024 RGBA ({os.path.getsize(p)//1024} KB)")
    return frames


def coords():
    y, x = np.mgrid[0:CELL, 0:CELL].astype(np.float32)
    u = (x / (CELL - 1)) * 2.0 - 1.0
    v = (y / (CELL - 1)) * 2.0 - 1.0
    r = np.sqrt(u * u + v * v)
    th = np.arctan2(v, u)
    return u, v, r, th


U, V, R, TH = coords()


def cel3(val, c_outer, c_mid, c_core, alpha_scale=1.0):
    a = np.where(val > 0.18, 1.0, 0.0).astype(np.float32) * alpha_scale
    col = np.zeros((CELL, CELL, 3), dtype=np.float32)
    col[val > 0.18] = c_outer
    col[val > 0.48] = c_mid
    col[val > 0.78] = c_core
    return np.dstack([col, a])


def f_heal_sparkle(t):
    # 上昇する緑白の十字星＋癒やしの輪
    fade = g1.ss(0.0, 0.15, t) * g1.ss(1.0, 0.72, t)
    val = np.zeros((CELL, CELL), dtype=np.float32)
    # 広がる癒やし輪
    rr = 0.18 + t * 0.65
    val = np.maximum(val, np.exp(-((R - rr) / 0.08) ** 2) * 0.72)
    # 上昇する十字きらめき 5 個
    for k in range(5):
        px = math.sin(k * 2.1 + 0.4) * 0.48
        py = 0.55 - t * 1.05 + (k % 3 - 1) * 0.22
        du, dv = U - px, V - py
        star = np.exp(-np.abs(du) * 16 - np.abs(dv) * 3.8) + np.exp(-np.abs(dv) * 16 - np.abs(du) * 3.8)
        val = np.maximum(val, star * 0.95)
    return cel3(val * fade, (0.24, 0.88, 0.52), (0.64, 0.98, 0.78), (0.98, 1.0, 0.98))


def f_capture_burst(t):
    # 捕獲成功：翡翠と金の結晶光線＋六角リング弾け
    fade = g1.ss(0.0, 0.10, t) * g1.ss(1.0, 0.75, t)
    hex_r = R * np.cos((np.mod(TH + math.pi / 6, math.pi / 3) - math.pi / 6))
    ring = np.exp(-((hex_r - (0.14 + t * 0.68)) / 0.09) ** 2)
    rays = np.maximum(0.0, np.cos(TH * 6.0 + t * 2.2)) ** 3 * np.exp(-R * 2.2)
    val = np.maximum(ring, rays * 1.15)
    return cel3(val * fade, (0.16, 0.78, 0.68), (0.98, 0.82, 0.28), (1.0, 0.99, 0.88))


def f_evolution_light(t):
    # 進化・覚醒の収束→拡散する虹色黄金スパイラル
    fade = g1.ss(0.0, 0.12, t) * g1.ss(1.0, 0.78, t)
    spiral = np.maximum(0.0, np.sin(TH * 5.0 - R * 10.0 + t * 14.0)) ** 2 * np.exp(-((R - (0.15 + t * 0.6)) / 0.28) ** 2)
    core = np.exp(-R * (4.5 - 2.6 * math.sin(t * math.pi)))
    val = np.maximum(spiral * 0.95, core)
    return cel3(val * fade, (0.48, 0.76, 1.0), (1.0, 0.86, 0.42), (1.0, 1.0, 1.0))


def f_status_burn(t):
    # ゆらめくやけど炎（ループ風）
    fade = g1.ss(0.0, 0.12, t) * g1.ss(1.0, 0.75, t)
    wob = 0.12 * np.sin(V * 6.0 + t * 2 * math.pi)
    u2 = U + wob
    v2 = V + 0.18
    flame = np.exp(-(u2 ** 2 * 6.5 + np.maximum(0.0, -v2 + 0.55) * 1.4)) * (1.0 - g1.ss(0.45, 0.75, v2))
    flame *= g1.ss(-0.78, -0.32, v2)
    return cel3(flame * 1.35 * fade, (0.94, 0.26, 0.14), (1.0, 0.62, 0.18), (1.0, 0.96, 0.68))


def f_status_freeze(t):
    # 凍結の六角氷晶フラッシュ
    fade = g1.ss(0.0, 0.14, t) * g1.ss(1.0, 0.76, t)
    sp = np.maximum(0.0, np.cos(TH * 6.0)) ** 6 * np.exp(-R * (2.6 - t * 0.8))
    hex_r = R * np.cos((np.mod(TH, math.pi / 3) - math.pi / 6))
    crystal = g1.ss(0.55 * (0.45 + 0.55 * t), 0.20, hex_r) * 0.85
    val = np.maximum(sp * 1.15, crystal)
    return cel3(val * fade, (0.28, 0.74, 0.98), (0.68, 0.92, 1.0), (0.98, 1.0, 1.0))


def f_status_paralyze(t):
    # バチバチしびれ電撃アーク
    fade = g1.ss(0.0, 0.08, t) * g1.ss(1.0, 0.72, t)
    jig = 0.14 * np.sin(TH * 7.0 + t * 18.0) + 0.08 * np.cos(R * 18.0 - t * 12.0)
    arc = np.exp(-((R - (0.35 + 0.35 * math.sin(t * math.pi)) + jig) / 0.07) ** 2)
    bolt = np.exp(-np.abs(U + 0.16 * np.sin(V * 14.0 + t * 16.0)) * 12.0) * g1.ss(0.82, 0.55, np.abs(V))
    val = np.maximum(arc, bolt * 0.95)
    return cel3(val * fade, (0.96, 0.76, 0.12), (1.0, 0.94, 0.42), (1.0, 1.0, 0.96))


def f_guard_hex(t):
    # 守る技の六角ハニカム障壁波紋
    fade = g1.ss(0.0, 0.12, t) * g1.ss(1.0, 0.76, t)
    hex_r = R * np.cos((np.mod(TH, math.pi / 3) - math.pi / 6))
    r_wave = 0.22 + t * 0.58
    outer = np.exp(-((hex_r - r_wave) / 0.085) ** 2)
    inner = np.exp(-((hex_r - r_wave * 0.58) / 0.065) ** 2) * 0.75
    val = np.maximum(outer, inner)
    return cel3(val * fade, (0.22, 0.68, 0.98), (0.56, 0.92, 1.0), (0.96, 1.0, 1.0))


def f_ult_nova(t):
    # 必殺技フィニッシュ：超新星衝撃波＋放射光芒
    fade = g1.ss(0.0, 0.08, t) * g1.ss(1.0, 0.74, t)
    ring = np.exp(-((R - (0.12 + t * 0.78)) / 0.11) ** 2)
    rays = np.maximum(0.0, np.cos(TH * 12.0 - t * 3.0)) ** 4 * np.exp(-R * 1.45)
    core = np.exp(-R * (3.2 + t * 2.5))
    val = np.maximum(np.maximum(ring * 1.1, rays * 1.15), core)
    return cel3(val * fade, (0.98, 0.34, 0.24), (1.0, 0.78, 0.26), (1.0, 1.0, 0.94))


SPECS = [
    ("fx_heal_sparkle", f_heal_sparkle),
    ("fx_capture_burst", f_capture_burst),
    ("fx_evolution_light", f_evolution_light),
    ("fx_status_burn", f_status_burn),
    ("fx_status_freeze", f_status_freeze),
    ("fx_status_paralyze", f_status_paralyze),
    ("fx_guard_hex", f_guard_hex),
    ("fx_ult_nova", f_ult_nova),
]


def main():
    rows = []
    for name, fn in SPECS:
        frames = render_grid(name, fn)
        rows.append((name, [frames[2], frames[5], frames[9], frames[13]]))

    tw = 128
    sheet = Image.new("RGB", (220 + 4 * tw + 24, 44 + len(rows) * (tw + 8)), (22, 24, 34))
    d = ImageDraw.Draw(sheet)
    d.text((12, 12), "P4 Wave 1 — 8 Extra 4x4 Animated VFX Flipbooks (Frames 2 / 5 / 9 / 13)", fill=(235, 242, 255))
    for r, (name, sample) in enumerate(rows):
        oy = 44 + r * (tw + 8)
        d.text((12, oy + 52), name, fill=(220, 232, 250))
        for c, im in enumerate(sample):
            thumb = im.resize((tw, tw), Image.Resampling.LANCZOS)
            sheet.paste(thumb, (220 + c * (tw + 4), oy), thumb)
    os.makedirs(os.path.dirname(SHEET_PNG), exist_ok=True)
    sheet.save(SHEET_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] {SHEET_PNG}")


if __name__ == "__main__":
    main()
