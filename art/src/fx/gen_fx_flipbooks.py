#!/usr/bin/env python3
"""
アニメ調（トゥーン 3 段塗り＋白熱コア＋鮮明アルファ）の 4×4（16 コマ）連番技エフェクト
フリップブック 18 種を public/textures/fx/ へ生成するスクリプト（art/src/fx/ 専用）。

各シートは 1024×1024 RGBA PNG（1 コマ 256×256、左→右・上→下の 16 コマ）。
同時にフレーム [2, 6, 10, 14] を並べた確認シート art/concept/vfx_flipbooks_sheet.png を出力する。
"""

import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "fx")
AUDIT_PNG = os.path.join(REPO_ROOT, "art", "concept", "vfx_flipbooks_sheet.png")

CELL = 256
GRID = 4
SIZE = CELL * GRID


def make_grid():
    lin = np.linspace(-1.0, 1.0, CELL, dtype=np.float32)
    yy, xx = np.meshgrid(lin, lin, indexing="ij")
    rr = np.sqrt(xx * xx + yy * yy)
    ang = np.arctan2(yy, xx)
    return xx, yy, rr, ang


XX, YY, RR, ANG = make_grid()


def ss(e0, e1, x):
    d = e1 - e0
    if abs(d) < 1e-6:
        return np.zeros_like(x, dtype=np.float32) if isinstance(x, np.ndarray) else 0.0
    t = np.clip((x - e0) / d, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fbm_polar(ang, r, t, seed=0.0, freqs=(3, 7, 13)):
    out = np.zeros_like(r)
    amp = 0.55
    for k, f in enumerate(freqs):
        ph = seed * 3.7 + k * 2.1 + t * (2.5 + k * 1.4)
        out += amp * np.sin(ang * f + r * (3.0 + k * 2.5) - ph)
        amp *= 0.52
    return out


def toon_compose(density, c_outer, c_mid, c_core, alpha_mul=1.0):
    """3 段トゥーン塗り（外縁色 → 中間色 → 白熱コア）の RGBA (CELL, CELL, 4) uint8 を返す。"""
    a = ss(0.14, 0.24, density) * alpha_mul
    m1 = ss(0.38, 0.48, density)
    m2 = ss(0.70, 0.80, density)

    co = np.array(c_outer, dtype=np.float32)
    cm = np.array(c_mid, dtype=np.float32)
    cc = np.array(c_core, dtype=np.float32)

    rgb = co[None, None, :] * (1.0 - m1[..., None]) + cm[None, None, :] * m1[..., None]
    rgb = rgb * (1.0 - m2[..., None]) + cc[None, None, :] * m2[..., None]

    out = np.zeros((CELL, CELL, 4), dtype=np.uint8)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(a * 255.0, 0, 255).astype(np.uint8)
    return out


def alpha_over(dst, src):
    sa = src[..., 3:4].astype(np.float32) / 255.0
    da = dst[..., 3:4].astype(np.float32) / 255.0
    oa = sa + da * (1.0 - sa)
    rgb = (src[..., :3].astype(np.float32) * sa + dst[..., :3].astype(np.float32) * da * (1.0 - sa)) / np.maximum(oa, 1e-5)
    out = np.zeros_like(dst)
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[..., 3:4] = np.clip(oa * 255.0, 0, 255).astype(np.uint8)
    return out


def draw_sparks(t, count, seed, c_outer, c_core, radius_scale=0.88, stretch=2.4):
    rng = np.random.default_rng(seed)
    d = np.zeros((CELL, CELL), dtype=np.float32)
    for _ in range(count):
        th = rng.uniform(0, 2.0 * math.pi)
        spd = rng.uniform(0.35, radius_scale)
        sz = rng.uniform(0.035, 0.085) * (1.0 - 0.55 * t)
        if sz < 0.01:
            continue
        r0 = spd * (0.15 + 0.85 * (1.0 - (1.0 - t) ** 2))
        cx, cy = math.cos(th) * r0, math.sin(th) * r0
        dx, dy = XX - cx, YY - cy
        ca, sa = math.cos(-th), math.sin(-th)
        lx = dx * ca - dy * sa
        ly = dx * sa + dy * ca
        dist = np.sqrt((lx / (sz * stretch)) ** 2 + (ly / sz) ** 2)
        d = np.maximum(d, np.clip(1.0 - dist, 0.0, 1.0))
    fade = math.sin(min(1.0, t) * math.pi)
    return toon_compose(d * fade, c_outer, c_outer, c_core)


# ── 各 18 種エフェクトのフレーム関数 f(t in [0, 1]) -> (CELL, CELL, 4) uint8 ──

def fx_slash_arc(t):
    # 鋭い三日月斬撃が左から右へ弧を描いて走り消える
    head = -2.2 + t * 4.4
    tail = head - (0.9 + 1.1 * math.sin(t * math.pi))
    in_arc = ss(-0.15, 0.05, ANG - tail) * ss(0.15, -0.05, ANG - head)
    # 中心半径 0.58、先端ほど鋭く尖る三日月幅
    prog = np.clip((ANG - tail) / max(head - tail, 0.2), 0.0, 1.0)
    rad = 0.56 + 0.14 * t + 0.06 * np.sin(prog * math.pi)
    thick = (0.04 + 0.20 * np.maximum(0.0, np.sin(prog * math.pi)) ** 1.3) * (1.0 - 0.45 * t)
    d = (1.0 - np.abs(RR - rad) / np.maximum(thick, 0.02)) * in_arc
    d += 0.22 * fbm_polar(ANG, RR, t, 1.1) * in_arc * ss(0.35, 0.65, RR) * ss(0.95, 0.72, RR)
    fade = ss(0.0, 0.12, t) * ss(1.0, 0.72, t)
    base = toon_compose(d * fade, (80, 195, 255), (185, 240, 255), (255, 255, 255))
    sp = draw_sparks(t, 12, 11, (140, 225, 255), (255, 255, 255), 0.90, 3.0)
    return alpha_over(base, sp)


def fx_slash_cross(t):
    # X 字交差二連斬撃（1 閃目 t=0..0.75, 2 閃目 t=0.18..1.0）
    def one_blade(u, rot):
        if u <= 0.0 or u >= 1.0:
            return np.zeros((CELL, CELL), dtype=np.float32)
        c, s = math.cos(rot), math.sin(rot)
        lx = XX * c - YY * s
        ly = XX * s + YY * c
        sweep = -0.85 + u * 1.7
        curve = ly - 0.18 * (lx * lx - 0.35)
        w = (0.18 * math.sin(u * math.pi)) * np.clip(1.0 - np.abs(lx) * 0.85, 0.15, 1.0)
        head_mask = ss(-0.4, 0.1, sweep - lx) * ss(-0.5, 0.0, lx - (sweep - 1.35))
        return np.clip(1.0 - np.abs(curve) / np.maximum(w, 0.02), 0.0, 1.0) * head_mask * math.sin(u * math.pi)

    d = np.maximum(one_blade(min(1.0, t * 1.3), 0.68), one_blade(max(0.0, (t - 0.18) * 1.25), -0.68))
    core_flash = np.clip(1.0 - RR / (0.38 * math.sin(t * math.pi) + 0.01), 0.0, 1.0) * 0.95
    base = toon_compose(np.maximum(d, core_flash), (255, 120, 45), (255, 215, 95), (255, 255, 255))
    sp = draw_sparks(t, 16, 17, (255, 185, 70), (255, 255, 255), 0.92, 3.2)
    return alpha_over(base, sp)


def fx_impact_hit(t):
    # 軽被弾：鋭い十字閃光＋衝撃リング＋火花
    grow = ss(0.0, 0.25, t)
    fade = ss(1.0, 0.45, t)
    ring_r = 0.18 + 0.66 * (1.0 - (1.0 - t) ** 2)
    ring = np.clip(1.0 - np.abs(RR - ring_r) / (0.10 * (1.0 - 0.65 * t) + 0.02), 0.0, 1.0) * fade
    rays = np.abs(np.cos(ANG * 4.0 + 0.3)) ** 6
    star = np.clip(1.0 - RR / (0.28 + 0.60 * rays * grow), 0.0, 1.0) * ss(1.0, 0.30, t)
    base = toon_compose(np.maximum(ring * 0.9, star), (255, 150, 45), (255, 232, 110), (255, 255, 255))
    sp = draw_sparks(t, 14, 23, (255, 210, 90), (255, 255, 255), 0.92, 2.8)
    return alpha_over(base, sp)


def fx_impact_heavy(t):
    # 強被弾・急所：ギザギザ集中線スター＋二重衝撃波＋破片
    fade = ss(1.0, 0.50, t)
    spikes = 0.5 + 0.5 * np.sin(ANG * 10.0 + 0.4) * np.cos(ANG * 5.0 - t * 2.0)
    r_max = (0.35 + 0.58 * spikes) * ss(0.0, 0.18, t)
    burst = np.clip(1.0 - RR / np.maximum(r_max, 0.02), 0.0, 1.0) * ss(1.0, 0.38, t)
    ring1 = np.clip(1.0 - np.abs(RR - (0.20 + 0.72 * t)) / (0.12 * (1.0 - 0.55 * t)), 0.0, 1.0) * fade
    ring2 = np.clip(1.0 - np.abs(RR - (0.10 + 0.52 * t)) / (0.07 * (1.0 - 0.5 * t)), 0.0, 1.0) * fade
    base = toon_compose(np.maximum(burst, np.maximum(ring1, ring2 * 0.85)), (240, 48, 42), (255, 178, 52), (255, 255, 235))
    sp = draw_sparks(t, 24, 31, (255, 115, 50), (255, 255, 220), 0.96, 3.6)
    return alpha_over(base, sp)


def fx_break_stars(t):
    # ブレイク状態：ループする回転めまい星＋ぐるぐるリング
    ph = 2.0 * math.pi * t
    d = np.zeros((CELL, CELL), dtype=np.float32)
    # 楕円軌道上の 4 つの星
    for k in range(4):
        th = ph + k * math.pi * 0.5
        cx, cy = math.cos(th) * 0.64, math.sin(th) * 0.30
        dx, dy = XX - cx, YY - cy
        r = np.sqrt(dx * dx + dy * dy)
        a = np.arctan2(dy, dx) + ph * 2.0
        star_r = 0.14 + 0.09 * np.cos(5.0 * a)
        d = np.maximum(d, np.clip(1.0 - r / star_r, 0.0, 1.0))
    # 軌道リング
    ell = np.sqrt((XX / 0.64) ** 2 + (YY / 0.30) ** 2)
    trail = np.clip(1.0 - np.abs(ell - 1.0) / 0.09, 0.0, 1.0) * 0.55
    return toon_compose(np.maximum(d, trail), (235, 145, 20), (255, 228, 70), (255, 255, 235))


def fx_fire_burst(t):
    # 3 段トゥーン炎爆発＋火の粉
    n = fbm_polar(ANG, RR, t * 2.2, 4.1, (4, 9, 15))
    rad = (0.18 + 0.72 * ss(0.0, 0.38, t)) * (0.82 + 0.24 * n)
    hollow = ss(0.0, 0.55, RR - max(0.0, t - 0.35) * 0.95)
    d = np.clip(1.0 - RR / np.maximum(rad, 0.05), 0.0, 1.0) * hollow * ss(1.0, 0.65, t) * 1.45
    base = toon_compose(d, (230, 52, 18), (255, 156, 28), (255, 248, 175))
    sp = draw_sparks(t, 20, 41, (255, 110, 24), (255, 245, 160), 0.94, 2.2)
    return alpha_over(base, sp)


def fx_water_splash(t):
    # 波しぶきリング＋飛び散る水滴
    n = fbm_polar(ANG, RR, t * 1.8, 7.2, (5, 11, 17))
    ring_r = 0.14 + 0.72 * ss(0.0, 0.75, t) + 0.08 * n
    w = 0.22 * (1.0 - 0.55 * t) + 0.06 * np.abs(n)
    d = np.clip(1.0 - np.abs(RR - ring_r) / np.maximum(w, 0.03), 0.0, 1.0) * ss(1.0, 0.58, t) * 1.35
    foam = np.clip(1.0 - RR / (0.42 * ss(1.0, 0.35, t) + 0.02), 0.0, 1.0) * 0.9
    base = toon_compose(np.maximum(d, foam), (28, 128, 232), (105, 212, 255), (242, 252, 255))
    sp = draw_sparks(t, 22, 53, (70, 190, 255), (245, 255, 255), 0.96, 1.6)
    return alpha_over(base, sp)


def fx_electric_bolt(t):
    # ギザギザ稲妻＋放電スパーク
    d = np.zeros((CELL, CELL), dtype=np.float32)
    fade = ss(0.0, 0.08, t) * ss(1.0, 0.52, t)
    # 3 本の分岐稲妻（フレームごとにランダム位相でビリビリ変化）
    step = int(t * 15)
    for bi, base_ang in enumerate([0.0, 2.1, -2.1, 1.05, -1.05]):
        ang_j = base_ang + math.sin(step * 4.7 + bi * 2.3) * 0.35
        c, s = math.cos(ang_j), math.sin(ang_j)
        lx = XX * c - YY * s
        ly = XX * s + YY * c
        zig = 0.10 * np.sin(lx * 14.0 + step * 3.1 + bi) + 0.05 * np.cos(lx * 29.0 - step * 5.0)
        in_len = ss(-0.05, 0.05, lx) * ss(0.92 * ss(0.0, 0.25, t), 0.72 * ss(0.0, 0.25, t), lx)
        bolt = np.clip(1.0 - np.abs(ly - zig) / (0.055 * (1.0 - 0.4 * lx)), 0.0, 1.0) * in_len
        d = np.maximum(d, bolt)
    core = np.clip(1.0 - RR / (0.34 * fade + 0.01), 0.0, 1.0)
    return toon_compose(np.maximum(d * fade * 1.25, core), (55, 195, 255), (255, 232, 65), (255, 255, 255))


def fx_grass_leaves(t):
    # 渦巻く木の葉＆エメラルド烈風
    swirl = ANG + RR * 3.2 - t * 6.5
    ribbons = (np.sin(swirl * 3.0) * 0.5 + 0.5) ** 2.2
    ring = np.clip(1.0 - np.abs(RR - (0.20 + 0.60 * t)) / 0.24, 0.0, 1.0)
    d = ribbons * ring * ss(1.0, 0.62, t) * 1.4
    base = toon_compose(d, (38, 152, 66), (115, 224, 98), (228, 255, 195))
    # 回転する木の葉 16 枚
    rng = np.random.default_rng(71)
    ld = np.zeros((CELL, CELL), dtype=np.float32)
    for _ in range(16):
        th0 = rng.uniform(0, 2 * math.pi)
        th = th0 + t * rng.uniform(2.5, 4.5)
        r0 = rng.uniform(0.22, 0.88) * (0.2 + 0.8 * t)
        cx, cy = math.cos(th) * r0, math.sin(th) * r0
        rot = th + 1.1
        dx, dy = XX - cx, YY - cy
        lx = dx * math.cos(rot) - dy * math.sin(rot)
        ly = dx * math.sin(rot) + dy * math.cos(rot)
        leaf = 1.0 - np.sqrt((lx / 0.11) ** 2 + (ly / 0.05) ** 2)
        ld = np.maximum(ld, np.clip(leaf, 0.0, 1.0))
    leaves = toon_compose(ld * ss(1.0, 0.65, t), (28, 132, 52), (82, 206, 86), (195, 252, 145))
    return alpha_over(base, leaves)


def fx_ice_shatter(t):
    # 六角氷晶＆飛び散る氷柱破片
    hex_r = np.maximum(np.abs(XX), np.abs(XX) * 0.5 + np.abs(YY) * 0.866)
    grow = ss(0.0, 0.28, t)
    fade = ss(1.0, 0.55, t)
    crys = np.clip(1.0 - np.abs(hex_r - (0.18 + 0.56 * grow)) / 0.10, 0.0, 1.0) * fade
    rays = (np.abs(np.cos(ANG * 3.0)) ** 7) * np.clip(1.0 - RR / (0.85 * grow + 0.05), 0.0, 1.0) * fade
    base = toon_compose(np.maximum(crys, rays) * 1.25, (62, 178, 238), (168, 238, 255), (250, 255, 255))
    sp = draw_sparks(t, 18, 83, (110, 222, 255), (255, 255, 255), 0.94, 2.5)
    return alpha_over(base, sp)


def fx_wind_vortex(t):
    # 螺旋の風刃＆気流リング（鳥型の離陸・急降下・つむじかぜ用）
    ph = t * 8.0
    spiral = np.sin(ANG * 3.0 + RR * 6.0 - ph)
    band = np.clip(1.0 - np.abs(RR - (0.25 + 0.55 * t)) / 0.28, 0.0, 1.0)
    d = np.clip((spiral * 0.5 + 0.5) ** 1.6 * band * 1.5, 0.0, 1.0) * ss(0.0, 0.15, t) * ss(1.0, 0.65, t)
    return toon_compose(d, (105, 198, 224), (192, 244, 252), (255, 255, 255), alpha_mul=0.92)


def fx_earth_quake(t):
    # 大地粉砕ダストクラウド＋岩片＋衝撃リング（四股・だいちうなり・いわおとし）
    n = fbm_polar(ANG, RR, t * 1.2, 9.4, (5, 10, 16))
    ring_r = 0.16 + 0.70 * ss(0.0, 0.72, t) + 0.07 * n
    plume = np.clip(1.0 - np.abs(RR - ring_r) / (0.26 * (1.0 - 0.35 * t)), 0.0, 1.0) * ss(1.0, 0.52, t) * 1.3
    base = toon_compose(plume, (148, 108, 68), (206, 174, 128), (244, 232, 204), alpha_mul=0.90)
    sp = draw_sparks(t, 20, 97, (120, 88, 56), (225, 198, 152), 0.94, 1.4)
    return alpha_over(base, sp)


def fx_psychic_rune(t):
    # 神秘的な念波ルーン同心円＆星芒
    r1 = 0.22 + 0.62 * t
    r2 = 0.12 + 0.44 * t
    fade = ss(0.0, 0.15, t) * ss(1.0, 0.58, t)
    ring1 = np.clip(1.0 - np.abs(RR - r1) / 0.07, 0.0, 1.0)
    ring2 = np.clip(1.0 - np.abs(RR - r2) / 0.06, 0.0, 1.0)
    runes = (np.sin(ANG * 8.0 + t * 5.0) > 0.15).astype(np.float32) * np.clip(1.0 - np.abs(RR - (r1 + r2) * 0.5) / 0.08, 0.0, 1.0)
    star = (np.abs(np.cos(ANG * 4.0 - t * 3.0)) ** 5) * np.clip(1.0 - RR / 0.70, 0.0, 1.0)
    d = np.maximum(np.maximum(ring1, ring2 * 0.9), np.maximum(runes * 0.95, star)) * fade * 1.25
    return toon_compose(d, (165, 58, 224), (242, 118, 230), (255, 240, 255))


def fx_dark_claw(t):
    # 3 本の闇の爪痕スラッシュ＋紫黒の瘴気
    c, s = math.cos(-0.62), math.sin(-0.62)
    lx = XX * c - YY * s
    ly = XX * s + YY * c
    sweep = -0.95 + t * 2.1
    d = np.zeros((CELL, CELL), dtype=np.float32)
    for off in (-0.28, 0.0, 0.28):
        curve = ly - off - 0.14 * (lx * lx - 0.25)
        w = 0.085 * np.clip(1.0 - np.abs(lx) * 0.9, 0.15, 1.0) * math.sin(t * math.pi)
        hm = ss(-0.3, 0.05, sweep - lx) * ss(-0.4, 0.05, lx - (sweep - 1.2))
        d = np.maximum(d, np.clip(1.0 - np.abs(curve) / np.maximum(w, 0.015), 0.0, 1.0) * hm)
    return toon_compose(d * 1.3, (56, 22, 92), (146, 54, 198), (248, 212, 255))


def fx_fairy_petals(t):
    # 舞い散る桜色の花びら＋黄金きらめき星
    rng = np.random.default_rng(113)
    d = np.zeros((CELL, CELL), dtype=np.float32)
    for _ in range(18):
        th = rng.uniform(0, 2 * math.pi) + t * rng.uniform(1.8, 3.6)
        r0 = rng.uniform(0.15, 0.88) * (0.25 + 0.75 * t)
        cx, cy = math.cos(th) * r0, math.sin(th) * r0
        rot = th + t * 5.0
        dx, dy = XX - cx, YY - cy
        lx = dx * math.cos(rot) - dy * math.sin(rot)
        ly = dx * math.sin(rot) + dy * math.cos(rot)
        pet = 1.0 - np.sqrt((lx / 0.095) ** 2 + (ly / 0.058) ** 2)
        d = np.maximum(d, np.clip(pet, 0.0, 1.0))
    glow = np.clip(1.0 - RR / (0.55 * math.sin(t * math.pi) + 0.02), 0.0, 1.0) * 0.75
    fade = ss(1.0, 0.65, t)
    base = toon_compose(np.maximum(d * fade * 1.2, glow), (242, 118, 178), (255, 192, 224), (255, 252, 242))
    sp = draw_sparks(t, 12, 127, (255, 222, 110), (255, 255, 255), 0.85, 1.8)
    return alpha_over(base, sp)


def fx_poison_spore(t):
    # 毒キノコ胞子＆弾ける紫毒バブル
    rng = np.random.default_rng(131)
    d = np.zeros((CELL, CELL), dtype=np.float32)
    for _ in range(15):
        th = rng.uniform(0, 2 * math.pi)
        r0 = rng.uniform(0.12, 0.75) * (0.2 + 0.8 * t)
        cx, cy = math.cos(th) * r0, math.sin(th) * r0 - 0.15 * t
        rad = rng.uniform(0.09, 0.18) * (0.6 + 0.6 * math.sin(t * math.pi))
        dist = np.sqrt((XX - cx) ** 2 + (YY - cy) ** 2)
        d = np.maximum(d, np.clip(1.0 - dist / rad, 0.0, 1.0))
    return toon_compose(d * ss(1.0, 0.58, t) * 1.2, (118, 38, 168), (186, 98, 240), (220, 255, 148), alpha_mul=0.92)


def fx_buff_aura(t):
    # 上昇する回復/強化の光柱リボン＋輝き
    d = np.zeros((CELL, CELL), dtype=np.float32)
    fade = ss(0.0, 0.18, t) * ss(1.0, 0.68, t)
    for k in range(5):
        cx = -0.60 + k * 0.30 + 0.08 * math.sin(t * 6.0 + k * 1.4)
        cy = 0.70 - t * 1.35 + (k % 2) * 0.25
        lx = (XX - cx) / 0.10
        ly = (YY - cy) / 0.42
        d = np.maximum(d, np.clip(1.0 - np.sqrt(lx * lx + ly * ly), 0.0, 1.0))
    ring = np.clip(1.0 - np.abs(np.sqrt((XX / 0.72) ** 2 + ((YY - (0.5 - t)) / 0.18) ** 2) - 1.0) / 0.18, 0.0, 1.0)
    return toon_compose(np.maximum(d, ring * 0.9) * fade * 1.25, (72, 214, 142), (175, 252, 168), (255, 255, 225))


def fx_dash_dust(t):
    # 回避・ダッシュ・離陸・着地の砂煙＆風リング
    rng = np.random.default_rng(149)
    d = np.zeros((CELL, CELL), dtype=np.float32)
    for _ in range(12):
        th = rng.uniform(0, 2 * math.pi)
        r0 = rng.uniform(0.15, 0.72) * (0.25 + 0.75 * t)
        cx, cy = math.cos(th) * r0, math.sin(th) * r0 * 0.65
        rad = rng.uniform(0.14, 0.26) * (0.7 + 0.5 * t)
        dist = np.sqrt((XX - cx) ** 2 + (YY - cy) ** 2)
        d = np.maximum(d, np.clip(1.0 - dist / rad, 0.0, 1.0))
    return toon_compose(d * ss(1.0, 0.50, t), (185, 178, 164), (230, 226, 214), (255, 255, 250), alpha_mul=0.85)


SPECS = [
    ("fx_slash_arc",    fx_slash_arc),
    ("fx_slash_cross",  fx_slash_cross),
    ("fx_impact_hit",   fx_impact_hit),
    ("fx_impact_heavy", fx_impact_heavy),
    ("fx_break_stars",  fx_break_stars),
    ("fx_fire_burst",   fx_fire_burst),
    ("fx_water_splash", fx_water_splash),
    ("fx_electric_bolt", fx_electric_bolt),
    ("fx_grass_leaves", fx_grass_leaves),
    ("fx_ice_shatter",  fx_ice_shatter),
    ("fx_wind_vortex",  fx_wind_vortex),
    ("fx_earth_quake",  fx_earth_quake),
    ("fx_psychic_rune", fx_psychic_rune),
    ("fx_dark_claw",    fx_dark_claw),
    ("fx_fairy_petals", fx_fairy_petals),
    ("fx_poison_spore", fx_poison_spore),
    ("fx_buff_aura",    fx_buff_aura),
    ("fx_dash_dust",    fx_dash_dust),
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    # 確認シート (9 rows x 8 cols: 2 effects per row, 4 sample frames each)
    th_w, th_h = 128, 128
    audit = Image.new("RGB", (8 * th_w, 9 * (th_h + 18) + 8), (22, 25, 34))
    adraw = ImageDraw.Draw(audit)

    for idx, (name, fn) in enumerate(SPECS):
        sheet = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
        sample_imgs = []
        for fi in range(16):
            t = fi / 15.0
            frame = fn(t)
            r, c = divmod(fi, GRID)
            sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = frame
            if fi in (2, 5, 9, 13):
                bg = Image.new("RGBA", (CELL, CELL), (26, 30, 42, 255))
                fg = Image.fromarray(frame, "RGBA")
                comp = Image.alpha_composite(bg, fg).convert("RGB").resize((th_w, th_h), Image.LANCZOS)
                sample_imgs.append(comp)

        out_path = os.path.join(OUT_DIR, f"{name}.png")
        Image.fromarray(sheet, "RGBA").save(out_path, optimize=True)
        kb = os.path.getsize(out_path) // 1024
        print(f"○ {name:18s}: 1024x1024 (4x4), {kb:4d} KB", flush=True)

        row_i = idx // 2
        col_grp = (idx % 2) * 4
        y0 = 6 + row_i * (th_h + 18)
        adraw.text((col_grp * th_w + 6, y0 + 2), name, fill=(255, 224, 128))
        for si, sim in enumerate(sample_imgs):
            audit.paste(sim, ((col_grp + si) * th_w, y0 + 18))

    os.makedirs(os.path.dirname(AUDIT_PNG), exist_ok=True)
    audit.save(AUDIT_PNG)
    print(f"SAVED {AUDIT_PNG}")


if __name__ == "__main__":
    main()
