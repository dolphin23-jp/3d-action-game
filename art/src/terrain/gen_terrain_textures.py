#!/usr/bin/env python3
"""
P4 大規模拡張 Wave 1：アニメ調トゥーン 512×512 シームレス地面テクスチャ 8 バイオームを生成。
AGENTS.md §6 準拠：光と影を焼き込まず、はっきりした色分け・平らな塗り・完全タイリング。

出力（public/textures/terrain/）:
  ground_grass, ground_dirt, ground_rock, ground_sand,
  ground_snow, ground_volcano, ground_crystal, ground_cobble
プレビュー: art/concept/p4_terrain_preview.png
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "terrain")
PREVIEW_PNG = os.path.join(REPO_ROOT, "art", "concept", "p4_terrain_preview.png")
N = 512


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32)


def periodic_fbm(seed, freqs=(2, 4, 8), amps=(0.55, 0.30, 0.15)):
    """トーラス周期の滑らかな 2D ノイズ（0〜1、完全シームレス）。"""
    rng = np.random.default_rng(seed)
    u = np.linspace(0, 2 * np.pi, N, endpoint=False)
    v = np.linspace(0, 2 * np.pi, N, endpoint=False)
    uu, vv = np.meshgrid(u, v)
    acc = np.zeros((N, N), dtype=np.float32)
    for f, a in zip(freqs, amps):
        for _ in range(4):
            kx = int(rng.integers(1, f + 1)) * int(rng.choice([-1, 1]))
            ky = int(rng.integers(0, f + 1)) * int(rng.choice([-1, 1]))
            ph = float(rng.uniform(0, 2 * np.pi))
            acc += a * 0.25 * np.sin(kx * uu + ky * vv + ph)
    acc = (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)
    return acc


def tile_voronoi(seed, n_pts=24):
    """周期ボロノイ距離場（石畳・ひび割れ・結晶モザイク用）。"""
    rng = np.random.default_rng(seed)
    pts = rng.uniform(0, 1, size=(n_pts, 2)).astype(np.float32)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    d1 = np.full((N, N), 1e9, dtype=np.float32)
    d2 = np.full((N, N), 1e9, dtype=np.float32)
    cid = np.zeros((N, N), dtype=np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx - px)
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(yy - py)
        dy = np.minimum(dy, 1.0 - dy)
        dist = np.sqrt(dx * dx + dy * dy)
        m1 = dist < d1
        d2 = np.where(m1, d1, np.minimum(d2, dist))
        cid = np.where(m1, i, cid)
        d1 = np.where(m1, dist, d1)
    edge = d2 - d1
    return d1, edge, cid


def quantize_3(n, c0, c1, c2, t1=0.38, t2=0.72):
    out = np.zeros((N, N, 3), dtype=np.float32)
    out[:] = c1
    out[n < t1] = c0
    out[n > t2] = c2
    return out


def gen_grass():
    f = periodic_fbm(11, (3, 6, 12))
    img = quantize_3(f, hex_rgb("#4ea848"), hex_rgb("#62be54"), hex_rgb("#7cd466"), 0.32, 0.72)
    # 草原の小さな葉アクセント（周期スタンプ）
    rng = np.random.default_rng(12)
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    for _ in range(95):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        col = (60, 146, 56) if rng.random() < 0.65 else (142, 224, 114)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if -20 <= x + ox <= N + 20 and -20 <= y + oy <= N + 20:
                    d.polygon([(x+ox, y+oy-8), (x+ox+5, y+oy+5), (x+ox-5, y+oy+5)], fill=col)
    return im


def gen_dirt():
    f = periodic_fbm(21, (2, 5, 10))
    img = quantize_3(f, hex_rgb("#a88254"), hex_rgb("#be9866"), hex_rgb("#d2ae7a"), 0.34, 0.70)
    rng = np.random.default_rng(22)
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    for _ in range(70):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        r = int(rng.integers(4, 10))
        col = (146, 112, 72) if rng.random() < 0.5 else (218, 186, 136)
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if -20 <= x + ox <= N + 20 and -20 <= y + oy <= N + 20:
                    d.ellipse([x+ox-r, y+oy-r, x+ox+r, y+oy+r], fill=col)
    return im


def gen_rock():
    _, edge, cid = tile_voronoi(31, 20)
    pal = [hex_rgb("#7e848c"), hex_rgb("#8e949c"), hex_rgb("#9ea4ac")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(20):
        img[cid == i] = pal[i % 3]
    img[edge < 0.014] = hex_rgb("#5e646c")
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_sand():
    u = np.linspace(0, 2 * np.pi, N, endpoint=False)
    v = np.linspace(0, 2 * np.pi, N, endpoint=False)
    uu, vv = np.meshgrid(u, v)
    w = 0.5 + 0.5 * np.sin(5 * vv + 1.4 * np.sin(2 * uu) + 0.6 * np.cos(3 * uu - vv))
    img = quantize_3(w, hex_rgb("#d8b674"), hex_rgb("#e8ca8a"), hex_rgb("#f4dca0"), 0.32, 0.72)
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_snow():
    f = periodic_fbm(51, (2, 4, 8))
    img = quantize_3(f, hex_rgb("#cfe6f6"), hex_rgb("#e4f2fc"), hex_rgb("#f6fbff"), 0.30, 0.68)
    rng = np.random.default_rng(52)
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    for _ in range(55):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if -12 <= x + ox <= N + 12 and -12 <= y + oy <= N + 12:
                    d.polygon([(x+ox, y+oy-5), (x+ox+5, y+oy), (x+ox, y+oy+5), (x+ox-5, y+oy)], fill=(184, 224, 248))
    return im


def gen_volcano():
    _, edge, cid = tile_voronoi(61, 18)
    pal = [hex_rgb("#484246"), hex_rgb("#585054"), hex_rgb("#3c363a")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(18):
        img[cid == i] = pal[i % 3]
    img[edge < 0.018] = hex_rgb("#e86228")
    img[edge < 0.007] = hex_rgb("#ffd056")
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_crystal():
    _, edge, cid = tile_voronoi(71, 22)
    pal = [hex_rgb("#545c96"), hex_rgb("#6870b2"), hex_rgb("#7c78c8"), hex_rgb("#4c82b8")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(22):
        img[cid == i] = pal[i % 4]
    img[edge < 0.014] = hex_rgb("#96f2ff")
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_cobble():
    # 町の明るい石畳（完全シームレス格子＋互い違いレンガ）
    im = Image.new("RGB", (N, N), (146, 142, 134))
    d = ImageDraw.Draw(im)
    rows, cols = 8, 4
    rh, cw = N // rows, N // cols
    cols_pal = [(210, 204, 190), (198, 192, 178), (220, 214, 200)]
    for r in range(rows):
        off = (cw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0, y0 = c * cw + off + 4, r * rh + 4
            x1, y1 = x0 + cw - 8, y0 + rh - 8
            col = cols_pal[(r * 3 + c) % 3]
            d.rounded_rectangle([x0, y0, x1, y1], radius=10, fill=col)
    return im


GENERATORS = [
    ("ground_grass", gen_grass),
    ("ground_dirt", gen_dirt),
    ("ground_rock", gen_rock),
    ("ground_sand", gen_sand),
    ("ground_snow", gen_snow),
    ("ground_volcano", gen_volcano),
    ("ground_crystal", gen_crystal),
    ("ground_cobble", gen_cobble),
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    thumbs = []
    for name, fn in GENERATORS:
        im = fn()
        p = os.path.join(OUT_DIR, f"{name}.png")
        im.save(p, "PNG", optimize=True)
        # 2×2 タイリング確認用サムネ
        tile2 = Image.new("RGB", (256, 256))
        s = im.resize((128, 128), Image.Resampling.LANCZOS)
        for ix in (0, 128):
            for iy in (0, 128):
                tile2.paste(s, (ix, iy))
        thumbs.append((name, tile2))
        print(f"○ {name:16s}: 512x512 seamless PNG ({os.path.getsize(p)//1024} KB)")

    cols, rows = 4, 2
    sheet = Image.new("RGB", (cols * 272, 44 + rows * 288), (236, 240, 246))
    d = ImageDraw.Draw(sheet)
    d.text((12, 12), "P4 Wave 1 — 8 Seamless Biome Ground Textures (2x2 Tile Audit)", fill=(25, 28, 36))
    for i, (name, im) in enumerate(thumbs):
        r, c = i // cols, i % cols
        ox, oy = c * 272 + 8, 44 + r * 288
        sheet.paste(im, (ox, oy))
        d.text((ox + 4, oy + 260), name, fill=(25, 28, 36))
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] {PREVIEW_PNG}")


if __name__ == "__main__":
    main()
