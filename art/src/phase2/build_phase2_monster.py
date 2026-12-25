#!/usr/bin/env python3
"""
Phase 2 高品質・高速 3D モンスター自動生成パイプライン（全 233 種対応）。

v2 品質改善:
  - 内部の白抜け穴（クラゲの傘のハイライト等）を自動補完してドーナツ穴をゼロ化
  - C1 連続・完全円形断面 3D SDF（z^2 + (R - d)^2 = R^2）でピロー状の尖り・段差を完全解消
  - 側面帯（|nz| が小さい面）は内側体色から滑らかに補間し、頬・口・輪郭線の横引き伸ばしをゼロ化
  - ポートレートは二重輪郭線なしの滑らか高精細アニメ調仕上げ
"""

import argparse
import io
import json
import math
import os
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage.measure import marching_cubes

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "gen3d"))

from pad_textures import write_glb  # noqa: E402
import upgrade_motion as um  # noqa: E402
import bake_rich_motions as brm  # noqa: E402
import upgrade_deep_rig_motion as udrm  # noqa: E402


# ──────────────────────────────────────────────────────────────────────
# 1. スプライトの滑らかアニメ調アップスケール・穴埋め・輪郭線除去・前後位置合わせ
# ──────────────────────────────────────────────────────────────────────

def crop_to_square(rgba: np.ndarray, pad_frac: float = 0.08):
    al = rgba[..., 3] > 64
    ys, xs = np.where(al)
    if len(ys) == 0:
        return rgba
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    sub = rgba[y0:y1, x0:x1]
    h, w = sub.shape[:2]
    side = max(h, w)
    pad = max(2, int(round(side * pad_frac)))
    canvas_size = side + 2 * pad
    out = np.zeros((canvas_size, canvas_size, 4), dtype=np.uint8)
    oy = (canvas_size - h) // 2
    ox = (canvas_size - w) // 2
    out[oy:oy + h, ox:ox + w] = sub
    return out


def fill_small_interior_holes(mask: np.ndarray, max_hole_frac: float = 0.045):
    """
    シルエット内部の閉じた小さな透過穴（白ハイライトが透過抜きされた箇所等）を埋める。
    脚の間や腕の輪など大きな開口部はそのまま保持する。
    """
    filled_all = ndi.binary_fill_holes(mask)
    holes = filled_all & ~mask
    if not holes.any():
        return mask, np.zeros_like(mask, dtype=bool)
    lbl, n = ndi.label(holes)
    total_area = max(int(mask.sum()), 1)
    max_px = max(12, int(total_area * max_hole_frac))
    out = mask.copy()
    filled_holes = np.zeros_like(mask, dtype=bool)
    for k in range(1, n + 1):
        comp = lbl == k
        if int(comp.sum()) <= max_px:
            out |= comp
            filled_holes |= comp
    return out, filled_holes


def smooth_upscale_sprite(path: str, size: int = 512):
    """
    ドット絵スプライトを滑らかな高精細アニメ調 RGBA（size x size）へ変換する (v3)。
    - 内部の白抜け穴を先に検出して明るい白〜近傍色で補完
    - エッジ保持バイラテラル平滑 + 軽いアンシャープマスクで輪郭・目・模様を鮮明化
    - アルファは SDF（符号付き距離場）をガウス平滑してジャギーを完全解消
    """
    raw = np.asarray(Image.open(path).convert("RGBA"))
    sq = crop_to_square(raw, pad_frac=0.08)

    al_raw = sq[..., 3] > 128
    al_filled, small_holes = fill_small_interior_holes(al_raw, max_hole_frac=0.012)

    rgb_raw = sq[..., :3].copy()
    if small_holes.any():
        idx_h = ndi.distance_transform_edt(~al_raw, return_distances=False, return_indices=True)
        near_col = rgb_raw[idx_h[0], idx_h[1]].astype(np.float32)
        lum_h = near_col[..., 0] * 0.3 + near_col[..., 1] * 0.59 + near_col[..., 2] * 0.11
        hi_col = np.where(lum_h[..., None] < 160, np.array([238.0, 244.0, 250.0]), np.minimum(255.0, near_col * 0.5 + 128.0))
        rgb_raw[small_holes] = np.clip(hi_col[small_holes], 0, 255).astype(np.uint8)

    if al_filled.any() and (~al_filled).any():
        idx = ndi.distance_transform_edt(~al_filled, return_distances=False, return_indices=True)
        rgb_bleed = rgb_raw[idx[0], idx[1]]
    else:
        rgb_bleed = rgb_raw

    # v3: 高精細アップスケール + 適度なエッジ保持平滑 + 微細セル鮮鋭化
    rgb_up = np.asarray(Image.fromarray(rgb_bleed).resize((size, size), Image.LANCZOS))
    rgb_smooth = cv2.bilateralFilter(rgb_up, d=7, sigmaColor=28, sigmaSpace=max(5, size // 85))
    blur = cv2.GaussianBlur(rgb_smooth, (0, 0), sigmaX=max(1.0, size / 256.0))
    rgb_sharp = cv2.addWeighted(rgb_smooth, 1.18, blur, -0.18, 0)

    al_up_nn = np.asarray(
        Image.fromarray((al_filled.astype(np.uint8) * 255)).resize((size, size), Image.NEAREST)
    ) > 128
    d_in = ndi.distance_transform_edt(al_up_nn)
    d_out = ndi.distance_transform_edt(~al_up_nn)
    sdf = d_in - d_out
    sdf_smooth = ndi.gaussian_filter(sdf.astype(np.float32), sigma=max(2.0, size / 110.0))
    mask = sdf_smooth >= 0.0

    return np.clip(rgb_sharp, 0, 255).astype(np.float32), mask, sdf_smooth


def strip_outer_outline(rgb: np.ndarray, mask: np.ndarray, size: int = 256):
    """
    シルエット外周の暗い輪郭線を確実に除去し、内側の純粋な体色を外周へ滑らかに拡散する。
    目・口・濃い模様（内側にある暗い塊）はしっかり保持する。
    """
    dist_in = ndi.distance_transform_edt(mask)
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    rim_w = max(5.5, size * 0.034)

    outer_edge = mask & (dist_in <= max(3.0, size * 0.016))
    rim_dark = mask & (dist_in <= rim_w) & (lum < 105.0)

    inner_dark = mask & (dist_in > rim_w) & (dist_in <= rim_w * 2.1) & (lum < 62.0)
    thick_dark = ndi.binary_dilation(ndi.binary_erosion(inner_dark, iterations=2), iterations=3)
    thin_near_rim = inner_dark & ~thick_dark

    bad = (~mask) | outer_edge | rim_dark | thin_near_rim
    good = mask & ~bad
    if good.sum() < 24:
        good = mask
        bad = ~mask

    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    clean = rgb[idx[0], idx[1]].copy()
    return clean


def compute_smooth_body_fill(clean_rgb: np.ndarray, mask: np.ndarray, size: int = 256):
    """
    側面帯（|nz| が小さい面）に使う「目・口・輪郭を完全に除外した滑らかな体色マップ」を作る。
    これにより横から見たときに頬の影・口・目が側面へ引き伸ばされる現象をゼロにする。
    """
    dist_in = ndi.distance_transform_edt(mask)
    lum = clean_rgb[..., 0] * 0.299 + clean_rgb[..., 1] * 0.587 + clean_rgb[..., 2] * 0.114
    # 側面帯の元色候補: 極端に暗い線・目（lum < 55）を外し、やや内側の体色を広めにぼかす
    body_good = mask & (dist_in >= max(3.0, size * 0.018)) & (lum >= 45.0)
    if body_good.sum() < 32:
        body_good = mask
    idx = ndi.distance_transform_edt(~body_good, return_distances=False, return_indices=True)
    filled = clean_rgb[idx[0], idx[1]].copy()
    # 広めのガウス平滑で側面帯を均一で滑らかな毛皮・肌色に
    for c in range(3):
        filled[..., c] = ndi.gaussian_filter(filled[..., c], sigma=max(5.0, size * 0.032))
    return filled


def align_back_to_front(rgb_b: np.ndarray, mask_b: np.ndarray, mask_f: np.ndarray):
    """3D 空間 (x_world, y_world) 上で back 画像が front シルエットと最大一致するよう自動整列する。"""
    def mask_iou(a, b):
        return (a & b).sum() / max((a | b).sum(), 1)

    if mask_iou(mask_f, mask_b[:, ::-1]) > mask_iou(mask_f, mask_b):
        mask_b = mask_b[:, ::-1].copy()
        rgb_b = rgb_b[:, ::-1, :].copy()

    yf, xf = np.where(mask_f)
    yb, xb = np.where(mask_b)
    if len(yf) > 0 and len(yb) > 0:
        dy = int(np.clip(round(yf.mean() - yb.mean()), -18, 18))
        dx = int(np.clip(round(xf.mean() - xb.mean()), -18, 18))
        if dy != 0 or dx != 0:
            rgb_b = ndi.shift(rgb_b, (dy, dx, 0), order=1, mode="nearest")
            mask_b = ndi.shift(mask_b.astype(np.float32), (dy, dx), order=0, mode="constant", cval=0.0) > 0.5
    return rgb_b, mask_b


# ──────────────────────────────────────────────────────────────────────
# 2. C1 連続・完全円形断面 3D SDF スカルプト & Marching Cubes 水密メッシュ生成
# ──────────────────────────────────────────────────────────────────────

def build_volumetric_mesh(mask_f: np.ndarray, sdf_f: np.ndarray, shape: str, rig_arch: str, target_h: float, max_tris: int = 6800):
    """
    C1 連続な円形・楕円断面 3D SDF:
      d >= 0: g(d) = R_eff^2 - max(0, R_eff - d)^2
      d <  0: g(d) = 2 * R_eff * d
      F(y, x, z) = g(d(y, x)) - ((z - z_center) / depth_scale)^2
    シルエット境界 d = 0 で法線が完全に Z に垂直（丸い円柱/球面）になり、
    ピロー状の尖りエッジが一切発生しない本格的な立体 3D メッシュを生成する。
    """
    depth_map = {
        "blob":      0.92,
        "floater":   0.85,
        "quadruped": 0.84,
        "biped":     0.78,
        "bird":      0.80,
        "serpent":   0.82,
    }
    depth_mult = depth_map.get(shape, 0.80)
    if rig_arch == "insect_fairy":
        depth_mult = 0.72
    elif rig_arch in ("quadruped_heavy", "biped_heavy"):
        depth_mult += 0.08

    H_img, W_img = mask_f.shape
    D_in = ndi.distance_transform_edt(mask_f).astype(np.float32)
    D_out = ndi.distance_transform_edt(~mask_f).astype(np.float32)
    d_signed = D_in - D_out
    R_max = float(max(D_in.max(), 1.0))

    # 局所半径 R_eff: 細い脚・腕・耳・尻尾は自分の幅に合った丸い円柱、太い胴体はふっくらした立体に
    # v4: 縦長・横長・翼付きのシルエットでも胴体がペラペラにならないよう最小立体半径を保証
    R_floor = max(0.14 * R_max, 0.048 * max(H_img, W_img))
    R_local = ndi.gaussian_filter(D_in, sigma=9.0) * 1.42 + 0.18 * R_max
    R_eff = np.clip(np.maximum(D_in * 1.12, R_local), R_floor, R_max * 1.25)
    R_eff = ndi.gaussian_filter(R_eff, sigma=3.0)

    ys_m, xs_m = np.where(mask_f)
    y0, y1 = int(ys_m.min()), int(ys_m.max())
    x0, x1 = int(xs_m.min()), int(xs_m.max())
    bh = max(y1 - y0, 1)
    bw = max(x1 - x0, 1)
    yy, xx = np.mgrid[0:H_img, 0:W_img].astype(np.float32)
    ny = np.clip((y1 - yy) / bh, 0.0, 1.0)
    nx = np.clip((xx - (x0 + x1) * 0.5) / (bw * 0.5 + 1e-5), -1.0, 1.0)

    # 体型固有の 3D 中央面カーブ z_center(y, x) と厚み変調 depth_field(y, x)
    z_center_2d = np.zeros((H_img, W_img), dtype=np.float32)
    depth_field = np.full((H_img, W_img), depth_mult, dtype=np.float32)

    if shape == "bird" or rig_arch in ("winged_dragon", "insect_fairy"):
        wing_zone = np.clip((np.abs(nx) - 0.36) / 0.52, 0.0, 1.0) * np.clip((ny - 0.22) / 0.45, 0.0, 1.0)
        depth_field *= (1.0 - 0.34 * wing_zone)
        z_center_2d -= wing_zone * (0.28 * R_max)
        chest_bulge = np.exp(-((nx / 0.40) ** 2) - (((ny - 0.56) / 0.26) ** 2))
        z_center_2d += chest_bulge * (0.22 * R_max)
        depth_field += chest_bulge * 0.24
    elif shape == "serpent":
        z_center_2d += np.sin(ny * math.pi * 2.2) * (0.34 * R_max)
    elif shape == "quadruped":
        head_bulge = np.exp(-(((ny - 0.72) / 0.24) ** 2)) * (1.0 - 0.32 * np.abs(nx))
        z_center_2d += head_bulge * (0.18 * R_max)
        leg_zone = np.clip((0.32 - ny) / 0.26, 0.0, 1.0)
        z_center_2d += leg_zone * np.sin(nx * math.pi * 1.5) * (0.16 * R_max)
        body_bulge = np.exp(-((nx / 0.58) ** 2) - (((ny - 0.52) / 0.30) ** 2))
        depth_field += body_bulge * 0.20
    elif shape == "biped":
        torso_curve = np.exp(-((nx / 0.42) ** 2) - (((ny - 0.62) / 0.26) ** 2))
        z_center_2d += torso_curve * (0.16 * R_max)
        head_curve = np.exp(-((nx / 0.30) ** 2) - (((ny - 0.84) / 0.16) ** 2))
        z_center_2d += head_curve * (0.12 * R_max)
        depth_field += torso_curve * 0.20
    elif shape in ("floater", "blob"):
        tent_zone = np.clip((0.38 - ny) / 0.34, 0.0, 1.0)
        z_center_2d += tent_zone * np.cos(nx * math.pi * 2.0) * (0.16 * R_max)
        core_bulge = np.exp(-((nx / 0.48) ** 2) - (((ny - 0.56) / 0.30) ** 2))
        z_center_2d += core_bulge * (0.14 * R_max)
        depth_field += core_bulge * 0.22

    z_center_2d = ndi.gaussian_filter(z_center_2d, sigma=max(4.0, H_img / 64.0)) * mask_f.astype(np.float32)

    # 最大 Z 半径（ボリュームの Z 範囲決定用）
    z_peak = float((R_eff * depth_field + np.abs(z_center_2d))[mask_f].max())

    verts = faces = None
    for n_xy in (72, 64, 56, 48):
        pad_c = 3
        inner = n_xy - 2 * pad_c
        px_per_cell = float(H_img) / float(inner)

        # リサンプル（単位をセル単位へ変換）
        d_small = np.full((n_xy, n_xy), -4.0, dtype=np.float32)
        r_small = np.full((n_xy, n_xy), (0.18 * R_max) / px_per_cell, dtype=np.float32)
        zc_small = np.zeros((n_xy, n_xy), dtype=np.float32)
        df_small = np.full((n_xy, n_xy), depth_mult, dtype=np.float32)

        d_small[pad_c:-pad_c, pad_c:-pad_c] = cv2.resize(d_signed, (inner, inner), interpolation=cv2.INTER_AREA) / px_per_cell
        r_small[pad_c:-pad_c, pad_c:-pad_c] = cv2.resize(R_eff, (inner, inner), interpolation=cv2.INTER_AREA) / px_per_cell
        zc_small[pad_c:-pad_c, pad_c:-pad_c] = cv2.resize(z_center_2d, (inner, inner), interpolation=cv2.INTER_AREA) / px_per_cell
        df_small[pad_c:-pad_c, pad_c:-pad_c] = cv2.resize(depth_field, (inner, inner), interpolation=cv2.INTER_AREA)

        r_small = np.maximum(r_small, 0.85)
        z_span_c = (z_peak / px_per_cell) * 1.15 + 2.5
        n_z = max(32, min(n_xy, int(round(z_span_c * 2.15))))
        z_vals = np.linspace(-z_span_c, z_span_c, n_z, dtype=np.float32)
        dz = float(z_vals[1] - z_vals[0])

        g_pos = r_small ** 2 - np.maximum(0.0, r_small - np.maximum(0.0, d_signed_c := d_small)) ** 2
        g_neg = 2.0 * r_small * np.minimum(0.0, d_signed_c)
        g_xy = np.where(d_signed_c >= 0.0, g_pos, g_neg)

        z_scaled = (z_vals[None, None, :] - zc_small[:, :, None]) / np.maximum(df_small[:, :, None], 0.25)
        vol = (g_xy[:, :, None] - z_scaled ** 2) / (2.0 * r_small[:, :, None])

        vol[:, :, 0] = -2.0
        vol[:, :, -1] = -2.0
        vol[0, :, :] = -2.0
        vol[-1, :, :] = -2.0
        vol[:, 0, :] = -2.0
        vol[:, -1, :] = -2.0

        vol_smooth = ndi.gaussian_filter(vol.astype(np.float32), sigma=(0.72, 0.72, 0.72))
        if vol_smooth.max() <= 0.02:
            continue

        mc_v, mc_f, _, _ = marching_cubes(vol_smooth, level=0.0, spacing=(1.0, 1.0, dz))
        mc_v[:, 2] -= z_span_c

        if len(mc_f) <= max_tris or n_xy == 48:
            verts = mc_v
            faces = mc_f
            break

    if verts is None or len(faces) == 0:
        raise RuntimeError("Marching cubes produced empty mesh")

    v_game = np.stack([verts[:, 1], -verts[:, 0], verts[:, 2]], axis=1).astype(np.float64)
    f_arr = faces.astype(np.int64)

    v_game, f_arr = keep_significant_components(v_game, f_arr, min_frac=0.08)

    v0, v1, v2 = v_game[f_arr[:, 0]], v_game[f_arr[:, 1]], v_game[f_arr[:, 2]]
    signed_vol = float(np.sum(np.einsum("ij,ij->i", v0, np.cross(v1, v2))) / 6.0)
    if signed_vol < 0.0:
        f_arr = f_arr[:, [0, 2, 1]]

    # 3 回 Taubin 体積保存平滑
    v_game = taubin_smooth(v_game, f_arr, iters=3, lam=0.40, mu=-0.42)

    # 正規化: minY = 0, height = target_h, XZ 中心 = (0, 0)
    mn = v_game.min(axis=0)
    mx = v_game.max(axis=0)
    cur_h = max(mx[1] - mn[1], 1e-6)
    scale = target_h / cur_h
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    v_game[:, 0] = (v_game[:, 0] - cx) * scale
    v_game[:, 1] = (v_game[:, 1] - mn[1]) * scale
    v_game[:, 2] = (v_game[:, 2] - cz) * scale

    # v4 立体厚みガード: 板状・紙状に見える極薄モデル (dz/dy < 0.44) を中心軸から滑らかにふくらませる
    cur_dz = float(v_game[:, 2].max() - v_game[:, 2].min())
    dz_ratio = cur_dz / max(target_h, 1e-6)
    if dz_ratio < 0.44:
        z_boost = min(2.05, 0.46 / max(dz_ratio, 0.12))
        v_game[:, 2] *= z_boost
        v_game[:, 2] -= 0.5 * (v_game[:, 2].min() + v_game[:, 2].max())

    return v_game, f_arr


def keep_significant_components(verts: np.ndarray, faces: np.ndarray, min_frac: float = 0.03):
    n = len(verts)
    parent = np.arange(n, dtype=np.int32)

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for f in faces:
        union(int(f[0]), int(f[1]))
        union(int(f[1]), int(f[2]))

    roots = np.array([find(i) for i in range(n)], dtype=np.int32)
    f_roots = roots[faces[:, 0]]
    uniq, counts = np.unique(f_roots, return_counts=True)
    max_c = int(counts.max())
    keep_roots = set(uniq[counts >= max(12, int(max_c * min_frac))].tolist())
    keep_f = np.array([r in keep_roots for r in f_roots], dtype=bool)
    f_new = faces[keep_f]
    used_v, inv = np.unique(f_new.reshape(-1), return_inverse=True)
    return verts[used_v], inv.reshape(-1, 3)


def taubin_smooth(verts: np.ndarray, faces: np.ndarray, iters: int = 3, lam: float = 0.40, mu: float = -0.42):
    n = len(verts)
    e0 = np.concatenate([faces[:, 0], faces[:, 1], faces[:, 2], faces[:, 1], faces[:, 2], faces[:, 0]])
    e1 = np.concatenate([faces[:, 1], faces[:, 2], faces[:, 0], faces[:, 0], faces[:, 1], faces[:, 2]])
    deg = np.bincount(e0, minlength=n).astype(np.float64)
    deg_safe = np.maximum(deg, 1.0)[:, None]

    v = verts.copy()
    for _ in range(iters):
        for w in (lam, mu):
            acc = np.zeros_like(v)
            np.add.at(acc, e0, v[e1])
            avg = acc / deg_safe
            v = v + w * (avg - v)
    return v


# ──────────────────────────────────────────────────────────────────────
# 3. 360° 破綻ゼロ・デュアル半球アトラス UV & 側面体色調和 512x512 テクスチャ
# ──────────────────────────────────────────────────────────────────────

def build_dual_hemisphere_uv_and_texture(
    verts: np.ndarray,
    faces: np.ndarray,
    rgb_f: np.ndarray,
    mask_f: np.ndarray,
    rgb_b: np.ndarray,
    mask_b: np.ndarray,
    tex_size: int = 512,
):
    """
    前面半球 (face_nz >= 0) を左半分、背面半球 (face_nz < 0) を右半分へ展開。
    さらにシルエット外周付近（側面壁にあたる領域）では、目・口・頬影を除いた滑らかな体色へ
    自然に移行させることで、3/4 視点・真横視点でも「伸び」「二重目」「黒スジ」を完全に防ぐ。
    """
    v0, v1, v2 = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = fn / np.maximum(fn_len, 1e-12)

    is_front = fn[:, 2] >= 0.0

    ys_m, xs_m = np.where(mask_f)
    H_img, W_img = mask_f.shape
    u_min_im = xs_m.min() / float(W_img - 1)
    u_max_im = xs_m.max() / float(W_img - 1)
    v_min_im = ys_m.min() / float(H_img - 1)
    v_max_im = ys_m.max() / float(H_img - 1)

    vx_min, vx_max = float(verts[:, 0].min()), float(verts[:, 0].max())
    vy_min, vy_max = float(verts[:, 1].min()), float(verts[:, 1].max())

    u_norm = (verts[:, 0] - vx_min) / max(vx_max - vx_min, 1e-6)
    v_norm = (vy_max - verts[:, 1]) / max(vy_max - vy_min, 1e-6)

    u_im = u_min_im + u_norm * (u_max_im - u_min_im)
    v_im = v_min_im + v_norm * (v_max_im - v_min_im)

    f_front = faces[is_front]
    f_back = faces[~is_front]

    uf_v, inv_f = np.unique(f_front.reshape(-1), return_inverse=True)
    ub_v, inv_b = np.unique(f_back.reshape(-1), return_inverse=True)

    new_verts = np.vstack([verts[uf_v], verts[ub_v]])
    new_faces = np.vstack([inv_f.reshape(-1, 3), (inv_b + len(uf_v)).reshape(-1, 3)])

    pad_u = 0.02
    pad_v = 0.02
    uv_front = np.stack([
        pad_u + u_im[uf_v] * 0.46,
        pad_v + v_im[uf_v] * 0.96,
    ], axis=1)
    uv_back = np.stack([
        0.52 + u_im[ub_v] * 0.46,
        pad_v + v_im[ub_v] * 0.96,
    ], axis=1)
    new_uv = np.vstack([uv_front, uv_back]).astype(np.float32)

    # 輪郭線除去済み front / back + 側面用の滑らか体色マップ
    clean_f = strip_outer_outline(rgb_f, mask_f, size=H_img)
    clean_b = strip_outer_outline(rgb_b, mask_b, size=H_img)
    body_f = compute_smooth_body_fill(clean_f, mask_f, size=H_img)
    body_b = compute_smooth_body_fill(clean_b, mask_b, size=H_img)
    side_body = 0.50 * body_f + 0.50 * body_b

    # シルエット外縁に近いほど滑らかに side_body へ移行（正面の目・顔は内側なので 100% 鮮明維持！）
    dist_f = ndi.distance_transform_edt(mask_f)
    side_band = max(7.0, H_img * 0.052)
    t_edge = np.clip(1.0 - dist_f / side_band, 0.0, 1.0)
    # 滑らかな S 字カーブ（最外縁で 100% 滑らか体色に収束させて前後半球の継ぎ目をゼロ化）
    w_side = (t_edge * t_edge * (3.0 - 2.0 * t_edge))[..., None]

    final_f = clean_f * (1.0 - w_side) + side_body * w_side
    final_b = clean_b * (1.0 - w_side) + side_body * w_side

    half = tex_size // 2
    inner_w = int(round(tex_size * 0.46))
    inner_h = int(round(tex_size * 0.96))
    ox_f = int(round(tex_size * pad_u))
    ox_b = int(round(tex_size * 0.52))
    oy = int(round(tex_size * pad_v))

    f_img = cv2.resize(np.clip(final_f, 0, 255).astype(np.uint8), (inner_w, inner_h), interpolation=cv2.INTER_LANCZOS4)
    b_img = cv2.resize(np.clip(final_b, 0, 255).astype(np.uint8), (inner_w, inner_h), interpolation=cv2.INTER_LANCZOS4)

    atlas = np.zeros((tex_size, tex_size, 3), dtype=np.uint8)
    atlas[:, :half] = cv2.copyMakeBorder(
        f_img, oy, tex_size - oy - inner_h, ox_f, half - ox_f - inner_w, cv2.BORDER_REPLICATE
    )
    atlas[:, half:] = cv2.copyMakeBorder(
        b_img, oy, tex_size - oy - inner_h, ox_b - half, tex_size - ox_b - inner_w, cv2.BORDER_REPLICATE
    )

    buf = io.BytesIO()
    Image.fromarray(atlas).save(buf, format="PNG", optimize=True)
    png_bytes = buf.getvalue()

    return new_verts, new_faces, new_uv, png_bytes


# ──────────────────────────────────────────────────────────────────────
# 4. 解剖学的ベースリグ構築（upgrade_deep_rig_motion.py と 100% 互換）
# ──────────────────────────────────────────────────────────────────────

def build_base_rig_and_weights(verts: np.ndarray, shape: str, rig_arch: str):
    mn = verts.min(axis=0)
    mx = verts.max(axis=0)
    h = max(float(mx[1] - mn[1]), 0.1)
    w = max(float(mx[0] - mn[0]), 0.1)
    d = max(float(mx[2] - mn[2]), 0.1)

    y_frac = (verts[:, 1] - mn[1]) / h
    x_frac = verts[:, 0] / (w * 0.5 + 1e-6)

    if rig_arch == "hopper_blob":
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.36, 0.0])),
            ("head", "body", np.array([0.0, h * 0.72, d * 0.08])),
        ]
        if w > h * 0.85:
            joints_spec.append(("arm_L", "body", np.array([w * 0.30, h * 0.50, 0.0])))
            joints_spec.append(("arm_R", "body", np.array([-w * 0.30, h * 0.50, 0.0])))
    elif rig_arch == "spirit_floater":
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.56, 0.0])),
            ("head", "body", np.array([0.0, h * 0.76, d * 0.06])),
        ]
        if (y_frac < 0.42).sum() >= len(verts) * 0.16:
            joints_spec += [
                ("tuft_1", "body", np.array([w * 0.22, h * 0.40, d * 0.08])),
                ("tuft_2", "body", np.array([-w * 0.22, h * 0.40, d * 0.08])),
                ("tuft_3", "body", np.array([w * 0.12, h * 0.38, -d * 0.10])),
                ("tuft_4", "body", np.array([-w * 0.12, h * 0.38, -d * 0.10])),
            ]
        else:
            joints_spec += [
                ("arm_L", "body", np.array([w * 0.28, h * 0.56, 0.0])),
                ("arm_R", "body", np.array([-w * 0.28, h * 0.56, 0.0])),
            ]
    elif rig_arch == "insect_fairy":
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.46, 0.0])),
            ("head", "body", np.array([0.0, h * 0.74, d * 0.08])),
            ("wing_L", "body", np.array([w * 0.18, h * 0.60, -d * 0.08])),
            ("wing_R", "body", np.array([-w * 0.18, h * 0.60, -d * 0.08])),
            ("wing_lower_L", "body", np.array([w * 0.16, h * 0.40, -d * 0.08])),
            ("wing_lower_R", "body", np.array([-w * 0.16, h * 0.40, -d * 0.08])),
        ]
    elif rig_arch in ("bird", "winged_dragon"):
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.42, 0.0])),
            ("head", "body", np.array([0.0, h * 0.74, d * 0.10])),
            ("wing_L", "body", np.array([w * 0.18, h * 0.56, -d * 0.04])),
            ("wing_R", "body", np.array([-w * 0.18, h * 0.56, -d * 0.04])),
            ("leg_L", "body", np.array([w * 0.14, h * 0.26, 0.0])),
            ("leg_R", "body", np.array([-w * 0.14, h * 0.26, 0.0])),
            ("tail_01", "body", np.array([0.0, h * 0.30, -d * 0.22])),
        ]
    elif rig_arch == "serpent_dragon":
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.46, 0.0])),
            ("head", "body", np.array([0.0, h * 0.78, d * 0.12])),
            ("tail_01", "body", np.array([0.0, h * 0.34, -d * 0.14])),
        ]
    elif rig_arch.startswith("quadruped"):
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.46, 0.0])),
            ("head", "body", np.array([0.0, h * 0.72, d * 0.12])),
            ("leg_FL", "body", np.array([w * 0.18, h * 0.32, d * 0.14])),
            ("leg_FR", "body", np.array([-w * 0.18, h * 0.32, d * 0.14])),
            ("leg_BL", "body", np.array([w * 0.20, h * 0.32, -d * 0.14])),
            ("leg_BR", "body", np.array([-w * 0.20, h * 0.32, -d * 0.14])),
            ("tail_01", "body", np.array([0.0, h * 0.48, -d * 0.24])),
        ]
    else:
        joints_spec = [
            ("root", None, np.array([0.0, 0.0, 0.0])),
            ("body", "root", np.array([0.0, h * 0.42, 0.0])),
            ("head", "body", np.array([0.0, h * 0.76, d * 0.06])),
            ("arm_L", "body", np.array([w * 0.24, h * 0.62, 0.0])),
            ("arm_R", "body", np.array([-w * 0.24, h * 0.62, 0.0])),
            ("leg_L", "body", np.array([w * 0.14, h * 0.30, 0.0])),
            ("leg_R", "body", np.array([-w * 0.14, h * 0.30, 0.0])),
        ]
        if ((verts[:, 2] < -d * 0.25) & (y_frac < 0.55)).sum() >= 24:
            joints_spec.append(("tail_01", "body", np.array([0.0, h * 0.34, -d * 0.20])))

    n_v = len(verts)
    n_j = len(joints_spec)
    j_idx = {name: i for i, (name, _, _) in enumerate(joints_spec)}
    W = np.zeros((n_v, n_j), dtype=np.float64)

    def ss(e0, e1, val):
        t = np.clip((val - e0) / max(e1 - e0, 1e-6), 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)

    W[:, j_idx["body"]] = 1.0

    if "head" in j_idx:
        hw = ss(0.66, 0.80, y_frac) * (1.0 - 0.65 * ss(0.55, 0.85, np.abs(x_frac)))
        W[:, j_idx["head"]] = hw
        W[:, j_idx["body"]] = np.maximum(0.0, 1.0 - hw)

    if "wing_L" in j_idx and "wing_R" in j_idx:
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            if f"wing_lower_{side}" in j_idx:
                wu = ss(0.32, 0.56, x_frac * sgn) * ss(0.46, 0.62, y_frac) * (1.0 - ss(0.86, 0.98, y_frac))
                wl = ss(0.30, 0.54, x_frac * sgn) * (1.0 - ss(0.44, 0.56, y_frac)) * ss(0.14, 0.28, y_frac)
                W[:, j_idx[f"wing_{side}"]] = wu
                W[:, j_idx[f"wing_lower_{side}"]] = wl
                rem = np.clip(wu + wl, 0.0, 1.0)
                W[:, j_idx["body"]] *= (1.0 - rem)
                if "head" in j_idx:
                    W[:, j_idx["head"]] *= (1.0 - rem)
            else:
                wu = ss(0.34, 0.58, x_frac * sgn) * ss(0.32, 0.52, y_frac) * (1.0 - ss(0.88, 0.98, y_frac))
                W[:, j_idx[f"wing_{side}"]] = wu
                W[:, j_idx["body"]] *= (1.0 - wu)
                if "head" in j_idx:
                    W[:, j_idx["head"]] *= (1.0 - wu)

    if "arm_L" in j_idx and "arm_R" in j_idx:
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            aw = ss(0.42, 0.68, x_frac * sgn) * ss(0.38, 0.54, y_frac) * (1.0 - ss(0.76, 0.90, y_frac))
            W[:, j_idx[f"arm_{side}"]] = aw
            W[:, j_idx["body"]] *= (1.0 - aw)
            if "head" in j_idx:
                W[:, j_idx["head"]] *= (1.0 - aw)

    if "leg_L" in j_idx and "leg_R" in j_idx:
        low = 1.0 - ss(0.24, 0.38, y_frac)
        l_side = ss(-0.08, 0.14, x_frac)
        W[:, j_idx["leg_L"]] = low * l_side
        W[:, j_idx["leg_R"]] = low * (1.0 - l_side)
        W[:, j_idx["body"]] *= (1.0 - low)

    if "leg_FL" in j_idx:
        low = 1.0 - ss(0.26, 0.40, y_frac)
        l_side = ss(-0.08, 0.12, x_frac)
        f_side = ss(-0.06, 0.12, verts[:, 2] / (d * 0.5 + 1e-6))
        W[:, j_idx["leg_FL"]] = low * l_side * f_side
        W[:, j_idx["leg_FR"]] = low * (1.0 - l_side) * f_side
        W[:, j_idx["leg_BL"]] = low * l_side * (1.0 - f_side)
        W[:, j_idx["leg_BR"]] = low * (1.0 - l_side) * (1.0 - f_side)
        W[:, j_idx["body"]] *= (1.0 - low)

    if "tail_01" in j_idx:
        if rig_arch == "serpent_dragon":
            tw = 1.0 - ss(0.26, 0.48, y_frac)
        else:
            tw = ss(-0.18, -0.36, verts[:, 2] / (d * 0.5 + 1e-6)) * ss(0.18, 0.34, y_frac) * (1.0 - ss(0.68, 0.84, y_frac))
        W[:, j_idx["tail_01"]] = tw
        for k in range(n_j):
            if k != j_idx["tail_01"]:
                W[:, k] *= (1.0 - tw)

    if "tuft_1" in j_idx:
        low = 1.0 - ss(0.32, 0.48, y_frac)
        l_side = ss(-0.08, 0.12, x_frac)
        f_side = ss(-0.08, 0.12, verts[:, 2] / (d * 0.5 + 1e-6))
        W[:, j_idx["tuft_1"]] = low * l_side * f_side
        W[:, j_idx["tuft_2"]] = low * (1.0 - l_side) * f_side
        W[:, j_idx["tuft_3"]] = low * l_side * (1.0 - f_side)
        W[:, j_idx["tuft_4"]] = low * (1.0 - l_side) * (1.0 - f_side)
        W[:, j_idx["body"]] *= (1.0 - low)

    s = W.sum(axis=1, keepdims=True)
    W[s[:, 0] < 1e-8, j_idx["body"]] = 1.0
    W /= W.sum(axis=1, keepdims=True)

    return joints_spec, W


def write_base_glb(
    out_path: str,
    stem: str,
    verts: np.ndarray,
    faces: np.ndarray,
    uv: np.ndarray,
    png_bytes: bytes,
    joints_spec: list,
    W: np.ndarray,
):
    norms = um.smooth_normals_welded(verts, faces).astype(np.float32)
    jn, jw = um.pack_weights_top4(W)

    verts_f32 = np.ascontiguousarray(verts, dtype=np.float32)
    uv_f32 = np.ascontiguousarray(uv, dtype=np.float32)
    idx_u32 = np.ascontiguousarray(faces.reshape(-1), dtype=np.uint32)

    views = []
    bv_defs = []
    accessors = []

    def add_bv(raw: bytes, target=None):
        i = len(views)
        views.append(raw)
        d = {"buffer": 0, "byteLength": len(raw)}
        if target is not None:
            d["target"] = target
        bv_defs.append(d)
        return i

    def add_acc(bv, comp, count, typ, mn=None, mx=None):
        i = len(accessors)
        d = {"bufferView": bv, "componentType": comp, "count": int(count), "type": typ}
        if mn is not None: d["min"] = mn
        if mx is not None: d["max"] = mx
        accessors.append(d)
        return i

    bv_pos = add_bv(verts_f32.tobytes(), 34962)
    bv_nrm = add_bv(norms.tobytes(), 34962)
    bv_uv  = add_bv(uv_f32.tobytes(), 34962)
    bv_jn  = add_bv(np.ascontiguousarray(jn).tobytes(), 34962)
    bv_jw  = add_bv(np.ascontiguousarray(jw, dtype=np.float32).tobytes(), 34962)
    bv_idx = add_bv(idx_u32.tobytes(), 34963)
    bv_img = add_bv(png_bytes)

    acc_pos = add_acc(bv_pos, 5126, len(verts_f32), "VEC3",
                      verts_f32.min(axis=0).tolist(), verts_f32.max(axis=0).tolist())
    acc_nrm = add_acc(bv_nrm, 5126, len(norms), "VEC3")
    acc_uv  = add_acc(bv_uv,  5126, len(uv_f32), "VEC2")
    acc_jn  = add_acc(bv_jn,  5121 if jn.dtype == np.uint8 else 5123, len(jn), "VEC4")
    acc_jw  = add_acc(bv_jw,  5126, len(jw), "VEC4")
    acc_idx = add_acc(bv_idx, 5125, len(idx_u32), "SCALAR", [0], [int(len(verts_f32) - 1)])

    nodes = [{"name": f"{stem}_mesh", "mesh": 0, "skin": 0}]
    name_to_ni = {}
    world_pos = {}
    joint_indices = []

    for jname, pname, wpos in joints_spec:
        ni = len(nodes)
        name_to_ni[jname] = ni
        world_pos[jname] = np.asarray(wpos, dtype=np.float64)
        joint_indices.append(ni)
        if pname is None:
            lt = world_pos[jname]
        else:
            lt = world_pos[jname] - world_pos[pname]
            nodes[name_to_ni[pname]].setdefault("children", []).append(ni)
        nd = {"name": jname}
        if np.linalg.norm(lt) > 1e-6:
            nd["translation"] = [float(lt[0]), float(lt[1]), float(lt[2])]
        nodes.append(nd)

    ibms = np.zeros((len(joints_spec), 16), dtype=np.float32)
    for idx, (jname, _, _) in enumerate(joints_spec):
        m = np.eye(4, dtype=np.float32)
        p = world_pos[jname]
        m[0, 3] = -float(p[0])
        m[1, 3] = -float(p[1])
        m[2, 3] = -float(p[2])
        ibms[idx] = m.T.reshape(16)
    bv_ibm = add_bv(ibms.tobytes())
    acc_ibm = add_acc(bv_ibm, 5126, len(joints_spec), "MAT4")

    mn = verts.min(axis=0)
    mx = verts.max(axis=0)
    h = float(mx[1] - mn[1])
    d = float(mx[2] - mn[2])
    mouth_pos = [0.0, float(mn[1] + h * 0.72), float(mx[2] + max(0.03, d * 0.08))]
    overhead_pos = [0.0, float(mx[1] + max(0.10, h * 0.14)), 0.0]
    hit_pos = [0.0, float(mn[1] + h * 0.50), 0.0]
    ground_pos = [0.0, 0.0, 0.0]

    socket_nis = []
    for sname, spos in (("mouth", mouth_pos), ("overhead", overhead_pos), ("hit_center", hit_pos), ("ground", ground_pos)):
        ni = len(nodes)
        socket_nis.append(ni)
        nd = {"name": sname}
        if any(abs(v) > 1e-6 for v in spos):
            nd["translation"] = spos
        nodes.append(nd)

    root_ni = name_to_ni["root"]
    scene_nodes = [0, root_ni] + socket_nis

    gltf = {
        "asset": {"version": "2.0", "generator": "phase2-sculpt-rig-pipeline"},
        "scene": 0,
        "scenes": [{"name": stem, "nodes": scene_nodes}],
        "nodes": nodes,
        "meshes": [{
            "name": f"{stem}_mesh",
            "primitives": [{
                "attributes": {
                    "POSITION": acc_pos,
                    "NORMAL": acc_nrm,
                    "TEXCOORD_0": acc_uv,
                    "JOINTS_0": acc_jn,
                    "WEIGHTS_0": acc_jw,
                },
                "indices": acc_idx,
                "material": 0,
            }],
        }],
        "skins": [{"name": f"{stem}_armature", "joints": joint_indices, "inverseBindMatrices": acc_ibm, "skeleton": root_ni}],
        "materials": [{
            "name": f"{stem}_mat",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "metallicFactor": 0.0,
                "roughnessFactor": 0.9,
            },
        }],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"name": f"{stem}_basecolor", "mimeType": "image/png", "bufferView": bv_img}],
        "accessors": accessors,
        "bufferViews": bv_defs,
        "buffers": [{"byteLength": 0}],
    }
    write_glb(out_path, gltf, views)


# ──────────────────────────────────────────────────────────────────────
# 5. 透過 256x256 ポートレート生成（二重輪郭なし・滑らかアニメ調）
# ──────────────────────────────────────────────────────────────────────

def build_portrait(rgb_f: np.ndarray, mask_f: np.ndarray, sdf_f: np.ndarray, out_png: str, size: int = 256):
    """二重輪郭なし・くっきり滑らかな 256x256 透過アニメ調ポートレートを生成する。"""
    alpha_f = np.clip((sdf_f + 1.1) / 2.2, 0.0, 1.0)
    H, W = mask_f.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) / float(H)
    shade = 1.05 - 0.09 * yy - 0.04 * xx
    col = np.clip(rgb_f * shade[..., None], 0, 255)

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., :3] = col.astype(np.uint8)
    rgba[..., 3] = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)

    im = Image.fromarray(rgba)
    if H != size:
        im = im.resize((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    im.save(out_png, format="PNG", optimize=True)


# ──────────────────────────────────────────────────────────────────────
# 6. 種族 1 体まるごとビルド
# ──────────────────────────────────────────────────────────────────────

def unique_clips_for(entry: dict):
    arch = entry["rig_arch"]
    types = set(entry["types"])
    if arch in ("bird", "winged_dragon", "insect_fairy"):
        return ["takeoff", "fly_loop", "land", "dive_attack"]
    if arch == "serpent_dragon":
        return ["takeoff", "fly_loop", "land", "dive_attack"] if ("flying" in types or "dragon" in types) else ["pounce"]
    if "water" in types and arch in ("spirit_floater", "quadruped_agile"):
        return ["swim_dash", "splash_shake"]
    if arch == "spirit_floater":
        return ["pulse_rise"] if ("electric" in types or "poison" in types) else ["spirit_glide"]
    if arch == "hopper_blob":
        return ["roll_tackle"] if ("rock" in types or "ground" in types or "steel" in types) else ["super_hop"]
    if arch == "quadruped_heavy":
        return ["earth_stomp"]
    if arch == "quadruped_agile":
        return ["pounce"]
    if arch == "biped_heavy":
        return ["chest_drum"]
    if arch == "biped_agile":
        return ["blade_combo"]
    return ["joy_twirl"]


def _glb_has_highdef_tex(glb_path: str, min_dim: int = 1024) -> bool:
    """既存 GLB がすでに 1024px 以上の埋め込み画像を持つか判定する（Hunyuan3D モデル保護用）。"""
    import struct
    try:
        with open(glb_path, "rb") as f:
            hdr = f.read(12)
            if len(hdr) < 12 or hdr[:4] != b"glTF":
                return False
            clen, ctype = struct.unpack("<II", f.read(8))
            if ctype != 0x4E4F534A:
                return False
            gltf = json.loads(f.read(clen).decode("utf-8"))
            blen, btype = struct.unpack("<II", f.read(8))
            if btype != 0x004E4942:
                return False
            blob = f.read(blen)
        bvs = gltf.get("bufferViews", [])
        for img in gltf.get("images", []):
            bv = bvs[img["bufferView"]]
            off = bv.get("byteOffset", 0)
            raw = blob[off:off + bv["byteLength"]]
            with Image.open(io.BytesIO(raw)) as im:
                if max(im.size) >= min_dim:
                    return True
    except Exception:
        return False
    return False


def build_one(entry: dict, out_models_dir: str, out_portraits_dir: str, overwrite: bool = False):
    t0 = time.time()
    sid = entry["id"]
    out_glb = os.path.join(out_models_dir, f"{sid}.glb")
    out_port = os.path.join(out_portraits_dir, f"{sid}.png")

    if not overwrite and os.path.exists(out_glb) and os.path.exists(out_port):
        kb = os.path.getsize(out_glb) // 1024
        return (sid, "SKIP", 0, 0, kb, time.time() - t0)

    rgb_f, mask_f, sdf_f = smooth_upscale_sprite(entry["frontSprite"], size=512)
    rgb_b, mask_b, _ = smooth_upscale_sprite(entry["backSprite"], size=512)
    rgb_b, mask_b = align_back_to_front(rgb_b, mask_b, mask_f)

    sz = entry.get("size", "M")
    max_tris = 10600 if sz in ("XL", "XXL") else (9200 if sz == "L" else 7600)
    verts, faces = build_volumetric_mesh(
        mask_f, sdf_f, entry["shape"], entry["rig_arch"], float(entry["height_m"]), max_tris=max_tris
    )

    verts_uv, faces_uv, uv, png_bytes = build_dual_hemisphere_uv_and_texture(
        verts, faces, rgb_f, mask_f, rgb_b, mask_b, tex_size=1024
    )

    joints_spec, W = build_base_rig_and_weights(verts_uv, entry["shape"], entry["rig_arch"])

    with tempfile.TemporaryDirectory(prefix=f"p2_{sid}_") as td:
        base_glb = os.path.join(td, f"{sid}.glb")
        write_base_glb(base_glb, sid, verts_uv, faces_uv, uv, png_bytes, joints_spec, W)

        arch = entry["rig_arch"]
        bst = sum(entry["base"])
        energy = 1.12 if entry["base"][5] >= 90 else (0.90 if entry["base"][5] <= 45 else 1.02)
        params = {"energy": energy}
        if arch in ("biped_heavy", "quadruped_heavy"):
            params["heavy"] = 1.15 if bst >= 500 else 0.95
        elif arch == "biped_agile":
            params["martial"] = 1.0

        um.ARCHETYPE_MAP[sid] = (arch, params)
        uniques = unique_clips_for(entry)
        brm.SPECIES_UNIQUE_MAP[sid] = uniques
        if "fly_loop" in uniques:
            brm.AERIAL_SPECIES.add(sid)

        os.makedirs(out_models_dir, exist_ok=True)
        _, _, n_old, n_new, _, cnames, kb = udrm.upgrade_deep_one(base_glb, out_glb)

    build_portrait(rgb_f, mask_f, sdf_f, out_port, size=256)

    dt = time.time() - t0
    return (sid, f"OK({len(faces_uv)}t)", n_new, len(cnames), kb, dt)


def main():
    ap = argparse.ArgumentParser(description="Phase 2 全 233 種 3D モンスター高速量産エンジン (v3 1024px)")
    ap.add_argument("--catalog", default=os.path.join(REPO_ROOT, "art/src/phase2/catalog_233.json"))
    ap.add_argument("--ids", nargs="*", help="特定 ID のみ生成（省略時は全件または --start/--count）")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--count", type=int, default=999)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--overwrite", action="store_true")
    ap.add_argument("--only-sdf", action="store_true", help="既存の Hunyuan3D 1024px モデルおよび SPECIES_SPEC 掲載種を絶対に上書きしない")
    a = ap.parse_args()

    catalog = json.load(open(a.catalog, encoding="utf-8"))
    if a.ids:
        want = set(a.ids)
        targets = [c for c in catalog if c["id"] in want]
    else:
        targets = catalog[a.start:a.start + a.count]

    out_models = os.path.join(REPO_ROOT, "public/models/monster")
    out_ports = os.path.join(REPO_ROOT, "public/textures/portrait")

    if a.only_sdf:
        import run_phase2_highdef as rph
        protected = set(rph.SPECIES_SPEC.keys())
        kept = []
        skipped = 0
        for e in targets:
            sid = e["id"]
            gp = os.path.join(out_models, f"{sid}.glb")
            if sid in protected or (os.path.exists(gp) and _glb_has_highdef_tex(gp, 1024)):
                skipped += 1
            else:
                kept.append(e)
        print(f"[Phase2 --only-sdf] Protected {skipped} Hunyuan3D/1024px species; rebuilding {len(kept)} SDF species...", flush=True)
        targets = kept

    t_all = time.time()
    print(f"[Phase2] Building {len(targets)} monsters with {a.workers} workers...", flush=True)

    failed = []
    if a.workers <= 1 or len(targets) <= 1:
        for entry in targets:
            try:
                sid, st, nb, nc, kb, dt = build_one(entry, out_models, out_ports, a.overwrite)
                print(f"  ○ {sid:18s} {st:14s} bones={nb:2d} clips={nc:2d} {kb:4d}KB ({dt:.2f}s)", flush=True)
            except Exception as e:
                import traceback
                traceback.print_exc()
                print(f"  × {entry['id']}: {e}", flush=True)
                failed.append(entry["id"])
    else:
        with ProcessPoolExecutor(max_workers=a.workers) as ex:
            futs = {ex.submit(build_one, e, out_models, out_ports, a.overwrite): e["id"] for e in targets}
            done = 0
            for fut in as_completed(futs):
                sid_req = futs[fut]
                done += 1
                try:
                    sid, st, nb, nc, kb, dt = fut.result()
                    print(f"  [{done:3d}/{len(targets)}] ○ {sid:18s} {st:14s} bones={nb:2d} clips={nc:2d} {kb:4d}KB ({dt:.2f}s)", flush=True)
                except Exception as e:
                    print(f"  [{done:3d}/{len(targets)}] × {sid_req}: {e}", flush=True)
                    failed.append(sid_req)

    print(f"[Phase2] Done {len(targets) - len(failed)}/{len(targets)} in {time.time() - t_all:.1f}s (failed={len(failed)})", flush=True)
    if failed:
        print("FAILED:", failed)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
