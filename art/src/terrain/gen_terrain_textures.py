#!/usr/bin/env python3
"""
アニメ調トゥーン 1024×1024 完全シームレス地面テクスチャ 8 バイオーム生成スクリプト（v2）。
AGENTS.md §6 準拠：光と影を焼き込まず、はっきりした色分け・平らな塗り・完全トーラス周期タイリング。

v2 改善点:
  - 512×512 → 1024×1024 に高解像度化（iPad/iPhone 近接カメラでもくっきり）
  - ground_cobble の縦シーム（色パレット周期不一致）を完全修正し、大小石畳＋ハイライト縁＋苔アクセントを追加
  - ground_rock / ground_volcano / ground_crystal に周期ドメインワープを導入し、自然な有機プレート曲線化
  - 全 8 バイオームを 4 階調＋周期アクセント（クローバー・小石・結晶ルーン・雪結晶・砂紋）に強化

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
N = 1024


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32)


def hex_tuple(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def periodic_fbm(seed, freqs=(2, 4, 8, 16), amps=(0.45, 0.28, 0.17, 0.10)):
    """トーラス周期の滑らかな 2D ノイズ（0〜1、完全シームレス）。"""
    rng = np.random.default_rng(seed)
    u = np.linspace(0, 2 * np.pi, N, endpoint=False, dtype=np.float32)
    v = np.linspace(0, 2 * np.pi, N, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)
    acc = np.zeros((N, N), dtype=np.float32)
    for f, a in zip(freqs, amps):
        for _ in range(4):
            kx = int(rng.integers(1, f + 1)) * int(rng.choice([-1, 1]))
            ky = int(rng.integers(0, f + 1)) * int(rng.choice([-1, 1]))
            ph = float(rng.uniform(0, 2 * np.pi))
            acc += a * 0.25 * np.sin(kx * uu + ky * vv + ph)
    acc = (acc - acc.min()) / max(float(acc.max() - acc.min()), 1e-6)
    return acc


def tile_voronoi(seed, n_pts=26, warp_amp=0.0, warp_freq=2):
    """周期ドメインワープ付きボロノイ距離場（自然な曲線岩盤・溶岩・結晶プレート用）。"""
    rng = np.random.default_rng(seed)
    pts = rng.uniform(0, 1, size=(n_pts, 2)).astype(np.float32)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / float(N)
    if warp_amp > 0.0:
        ph1 = float(rng.uniform(0, 2 * np.pi))
        ph2 = float(rng.uniform(0, 2 * np.pi))
        xx_w = (xx + warp_amp * np.sin(2.0 * np.pi * yy * warp_freq + ph1)
                + warp_amp * 0.45 * np.cos(2.0 * np.pi * (xx + yy) * (warp_freq + 1) + ph2)) % 1.0
        yy_w = (yy + warp_amp * np.cos(2.0 * np.pi * xx * warp_freq + ph2)
                + warp_amp * 0.45 * np.sin(2.0 * np.pi * (xx - yy) * (warp_freq + 1) + ph1)) % 1.0
    else:
        xx_w, yy_w = xx, yy

    d1 = np.full((N, N), 1e9, dtype=np.float32)
    d2 = np.full((N, N), 1e9, dtype=np.float32)
    cid = np.zeros((N, N), dtype=np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx_w - px)
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(yy_w - py)
        dy = np.minimum(dy, 1.0 - dy)
        dist = np.sqrt(dx * dx + dy * dy)
        m1 = dist < d1
        d2 = np.where(m1, d1, np.minimum(d2, dist))
        cid = np.where(m1, i, cid)
        d1 = np.where(m1, dist, d1)
    edge = d2 - d1
    return d1, edge, cid


def quantize_4(n, cols, cuts=(0.24, 0.52, 0.78)):
    out = np.zeros((N, N, 3), dtype=np.float32)
    out[:] = cols[0]
    for ci, t in enumerate(cuts, 1):
        out[n >= t] = cols[ci]
    return out


def wrap_draw(draw_fn):
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            draw_fn(ox, oy)


def gen_grass():
    f = periodic_fbm(101, (3, 6, 12, 20), (0.42, 0.30, 0.18, 0.10))
    cols = [hex_rgb("#489e42"), hex_rgb("#5eb850"), hex_rgb("#76cf62"), hex_rgb("#92e078")]
    img = quantize_4(f, cols, (0.24, 0.54, 0.80))
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(102)
    # 曲線状の草ブレード群
    for _ in range(180):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        col = hex_tuple("#3a863a") if rng.random() < 0.58 else hex_tuple("#a2ec84")
        sc = float(rng.uniform(0.85, 1.35))
        def _blade(ox, oy, x=x, y=y, col=col, sc=sc):
            cx, cy = x + ox, y + oy
            if -32 <= cx <= N + 32 and -32 <= cy <= N + 32:
                d.polygon([(cx, cy - int(16 * sc)), (cx + int(6 * sc), cy + int(7 * sc)), (cx - int(3 * sc), cy + int(7 * sc))], fill=col)
                d.polygon([(cx + int(9 * sc), cy - int(11 * sc)), (cx + int(14 * sc), cy + int(8 * sc)), (cx + int(4 * sc), cy + int(8 * sc))], fill=col)
        wrap_draw(_blade)
    # クローバーの小斑点
    for _ in range(42):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        r = int(rng.integers(5, 8))
        col = hex_tuple("#4ca84a")
        def _clover(ox, oy, x=x, y=y, r=r, col=col):
            cx, cy = x + ox, y + oy
            if -24 <= cx <= N + 24 and -24 <= cy <= N + 24:
                for dx, dy in ((0, -r), (-r, r // 2), (r, r // 2)):
                    d.ellipse([cx + dx - r, cy + dy - r, cx + dx + r, cy + dy + r], fill=col)
        wrap_draw(_clover)
    # ごく小さな野花ドット（白・黄）
    for _ in range(28):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        fcol = hex_tuple("#fff8e6") if rng.random() < 0.6 else hex_tuple("#ffe066")
        def _flw(ox, oy, x=x, y=y, fcol=fcol):
            cx, cy = x + ox, y + oy
            if -16 <= cx <= N + 16 and -16 <= cy <= N + 16:
                d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=fcol)
                d.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=hex_tuple("#f4a438"))
        wrap_draw(_flw)
    return im


def gen_dirt():
    f = periodic_fbm(201, (2, 5, 10, 18), (0.42, 0.30, 0.18, 0.10))
    cols = [hex_rgb("#9b764a"), hex_rgb("#b48e5e"), hex_rgb("#caa472"), hex_rgb("#dab888")]
    img = quantize_4(f, cols, (0.24, 0.52, 0.78))
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(202)
    # 丸みのある小石・踏み石パッチ
    for _ in range(130):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        rx, ry = int(rng.integers(7, 17)), int(rng.integers(5, 12))
        c_base = hex_tuple("#886640") if rng.random() < 0.45 else hex_tuple("#c4a87c")
        c_hi = hex_tuple("#dfc69e") if c_base == hex_tuple("#c4a87c") else hex_tuple("#a07a52")
        def _peb(ox, oy, x=x, y=y, rx=rx, ry=ry, cb=c_base, ch=c_hi):
            cx, cy = x + ox, y + oy
            if -28 <= cx <= N + 28 and -28 <= cy <= N + 28:
                d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=cb)
                d.ellipse([cx - rx + 3, cy - ry + 2, cx + rx - 5, cy + ry - 5], fill=ch)
        wrap_draw(_peb)
    return im


def gen_rock():
    _, edge, cid = tile_voronoi(301, n_pts=24, warp_amp=0.036, warp_freq=2)
    pal = [hex_rgb("#747c86"), hex_rgb("#868e98"), hex_rgb("#969ea8"), hex_rgb("#a6aeb8")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(24):
        img[cid == i] = pal[(i * 5) % len(pal)]
    # プレート内側の明るいトゥーンハイライト縁
    rim = (edge >= 0.011) & (edge < 0.022)
    img[rim] = np.minimum(255.0, img[rim] + 18.0)
    img[edge < 0.011] = hex_rgb("#525862")
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_sand():
    u = np.linspace(0, 2 * np.pi, N, endpoint=False, dtype=np.float32)
    v = np.linspace(0, 2 * np.pi, N, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)
    w = (
        0.48
        + 0.30 * np.sin(5 * vv + 1.3 * np.sin(2 * uu) + 0.55 * np.cos(3 * uu - vv))
        + 0.14 * np.sin(10 * vv + 0.8 * np.cos(2 * uu + vv))
        + 0.08 * np.sin(3 * uu - 2 * vv)
    )
    w = (w - w.min()) / max(float(w.max() - w.min()), 1e-6)
    cols = [hex_rgb("#cfa866"), hex_rgb("#e2c07e"), hex_rgb("#f0d496"), hex_rgb("#fae4ae")]
    img = quantize_4(w, cols, (0.25, 0.52, 0.78))
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(402)
    for _ in range(110):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        r = int(rng.integers(3, 7))
        col = hex_tuple("#b88e50") if rng.random() < 0.55 else hex_tuple("#fff0c6")
        def _dot(ox, oy, x=x, y=y, r=r, col=col):
            cx, cy = x + ox, y + oy
            if -16 <= cx <= N + 16 and -16 <= cy <= N + 16:
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
        wrap_draw(_dot)
    return im


def gen_snow():
    f = periodic_fbm(501, (2, 4, 8, 16), (0.45, 0.28, 0.17, 0.10))
    cols = [hex_rgb("#bedcf2"), hex_rgb("#d4eaf8"), hex_rgb("#e8f4fc"), hex_rgb("#f8fcff")]
    img = quantize_4(f, cols, (0.22, 0.50, 0.76))
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(502)
    for _ in range(95):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        s = int(rng.integers(6, 13))
        col = hex_tuple("#9fd4f5") if rng.random() < 0.55 else hex_tuple("#ffffff")
        def _star(ox, oy, x=x, y=y, s=s, col=col):
            cx, cy = x + ox, y + oy
            if -20 <= cx <= N + 20 and -20 <= cy <= N + 20:
                d.polygon([(cx, cy - s), (cx + s // 3, cy - s // 3), (cx + s, cy),
                           (cx + s // 3, cy + s // 3), (cx, cy + s), (cx - s // 3, cy + s // 3),
                           (cx - s, cy), (cx - s // 3, cy - s // 3)], fill=col)
        wrap_draw(_star)
    return im


def gen_volcano():
    _, edge, cid = tile_voronoi(601, n_pts=20, warp_amp=0.042, warp_freq=2)
    pal = [hex_rgb("#342e34"), hex_rgb("#443c42"), hex_rgb("#52484e"), hex_rgb("#3c343a")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(20):
        img[cid == i] = pal[(i * 7) % len(pal)]
    # プレート縁の焦げハイライト
    img[(edge >= 0.017) & (edge < 0.025)] = hex_rgb("#684840")
    # 3 段発光のマグマ亀裂
    img[edge < 0.017] = hex_rgb("#c83e18")
    img[edge < 0.011] = hex_rgb("#ff7a24")
    img[edge < 0.0055] = hex_rgb("#ffe066")
    return Image.fromarray(img.astype(np.uint8), "RGB")


def gen_crystal():
    _, edge, cid = tile_voronoi(701, n_pts=24, warp_amp=0.028, warp_freq=3)
    pal = [hex_rgb("#48548e"), hex_rgb("#5c68aa"), hex_rgb("#7270c4"), hex_rgb("#487cb4")]
    img = np.zeros((N, N, 3), dtype=np.float32)
    for i in range(24):
        img[cid == i] = pal[(i * 3) % len(pal)]
    # 結晶内縁のラベンダー光沢ファセット
    img[(edge >= 0.014) & (edge < 0.025)] = hex_rgb("#8e94e2")
    # 二重シアン／ラベンダールーン脈
    img[edge < 0.014] = hex_rgb("#68e2ff")
    img[edge < 0.006] = hex_rgb("#e0c8ff")
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(702)
    for _ in range(44):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        s = int(rng.integers(7, 14))
        def _gem(ox, oy, x=x, y=y, s=s):
            cx, cy = x + ox, y + oy
            if -20 <= cx <= N + 20 and -20 <= cy <= N + 20:
                d.polygon([(cx, cy - s), (cx + s // 2, cy), (cx, cy + s), (cx - s // 2, cy)], fill=hex_tuple("#b8f8ff"))
        wrap_draw(_gem)
    return im


def gen_cobble():
    # 完全シームレスな町石畳（c_mod = c % cols で縦シームを完全排除！）
    im = Image.new("RGB", (N, N), hex_tuple("#8e8a80"))
    d = ImageDraw.Draw(im)
    rows, cols = 8, 6
    rh, cw = N // rows, N // cols
    # N=1024 が 6 で割り切れないので、浮動小数境界で正確にタイリング
    rh_f = N / float(rows)
    cw_f = N / float(cols)
    cols_pal = [
        hex_tuple("#d6cfc0"),
        hex_tuple("#c8c0b0"),
        hex_tuple("#e0d8c8"),
        hex_tuple("#d0c8b6"),
    ]
    hi_pal = [
        hex_tuple("#eae4d6"),
        hex_tuple("#dcd6c8"),
        hex_tuple("#f0eadc"),
        hex_tuple("#e4decf"),
    ]
    for r in range(rows):
        off = (cw_f * 0.5) if (r % 2 == 1) else 0.0
        for c in range(-1, cols + 2):
            c_mod = c % cols
            p_idx = ((r * 7) + (c_mod * 13)) % len(cols_pal)
            x0 = int(round(c * cw_f + off)) + 6
            y0 = int(round(r * rh_f)) + 6
            x1 = int(round((c + 1) * cw_f + off)) - 6
            y1 = int(round((r + 1) * rh_f)) - 6
            d.rounded_rectangle([x0, y0, x1, y1], radius=16, fill=cols_pal[p_idx])
            d.rounded_rectangle([x0 + 8, y0 + 7, x1 - 10, y1 - 14], radius=10, fill=hi_pal[p_idx])
    # 周期的な目地の小さな苔アクセント
    rng = np.random.default_rng(802)
    for _ in range(36):
        r = int(rng.integers(0, rows))
        c = int(rng.integers(0, cols))
        off = (cw_f * 0.5) if (r % 2 == 1) else 0.0
        x = int(round(c * cw_f + off)) % N
        y = int(round(r * rh_f)) % N
        def _moss(ox, oy, x=x, y=y):
            cx, cy = x + ox, y + oy
            if -18 <= cx <= N + 18 and -18 <= cy <= N + 18:
                d.ellipse([cx - 10, cy - 6, cx + 10, cy + 6], fill=hex_tuple("#6ca856"))
                d.ellipse([cx + 4, cy - 4, cx + 13, cy + 5], fill=hex_tuple("#84c068"))
        wrap_draw(_moss)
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


def check_seamless_error(arr):
    # 左右端・上下端の平均画素差（シーム検証用）
    lr = float(np.abs(arr[:, 0].astype(np.float32) - arr[:, -1].astype(np.float32)).mean())
    tb = float(np.abs(arr[0, :].astype(np.float32) - arr[-1, :].astype(np.float32)).mean())
    return lr, tb


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    thumbs = []
    for name, fn in GENERATORS:
        im = fn()
        p = os.path.join(OUT_DIR, f"{name}.png")
        im.save(p, "PNG", optimize=True)
        lr, tb = check_seamless_error(np.asarray(im))
        # 2×2 タイリング確認用サムネ
        tile2 = Image.new("RGB", (256, 256))
        s = im.resize((128, 128), Image.Resampling.LANCZOS)
        for ix in (0, 128):
            for iy in (0, 128):
                tile2.paste(s, (ix, iy))
        thumbs.append((name, tile2))
        print(f"○ {name:16s}: 1024x1024 seamless PNG ({os.path.getsize(p)//1024:3d} KB, seam LR={lr:.1f} TB={tb:.1f})")

    cols, rows = 4, 2
    sheet = Image.new("RGB", (cols * 272, 44 + rows * 288), (236, 240, 246))
    d = ImageDraw.Draw(sheet)
    d.text((12, 12), "v2 — 8 Seamless 1024x1024 Biome Ground Textures (2x2 Tile Audit)", fill=(25, 28, 36))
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
