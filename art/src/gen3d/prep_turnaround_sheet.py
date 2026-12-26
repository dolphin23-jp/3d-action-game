#!/usr/bin/env python3
"""
4面図 (front, right, back, left) または 3面図 (front, left, back) のターンアラウンド画像を
背景除去・連結成分ノイズ除去・縦谷分割・高さ揃え正規化で切り出し、
  - ~/gen3d/in/<id>_{front,left,back,right}.png (512x512 RGBA)
  - ~/gen3d/in/<id>_align.txt
  - art/concept/<id>/<id>_sheet4.png (元シート保存)
  - art/concept/<id>/<id>_turnaround.png (rebake.py 用の均等 3面図: front | left | back)
  - public/textures/portrait/<id>.png (256x256 高精細RGBAポートレート)
を一括生成する。
"""

import argparse
import os
import shutil
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
DEFAULT_WORK = os.environ.get("GEN3D_WORK", os.path.expanduser("~/gen3d"))


def compute_fg_mask(rgb: np.ndarray, tol: float = 20.0) -> np.ndarray:
    """行ごとの外周中央値で背景色を推定し、外周フラッドフィルで内側の白塗り領域を保護する。"""
    h, w, _ = rgb.shape
    a = rgb.astype(np.float32)

    # 全体外周の上下左右端から背景色推定
    border_px = np.concatenate([
        a[:6, :, :].reshape(-1, 3),
        a[-6:, :, :].reshape(-1, 3),
        a[:, :6, :].reshape(-1, 3),
        a[:, -6:, :].reshape(-1, 3),
    ], axis=0)
    bg_global = np.median(border_px, axis=0)

    # 行ごとの左右端中央値（薄い縦グラデーションにも対応）
    row_border = np.concatenate([a[:, :6, :], a[:, -6:, :]], axis=1)
    bg_row = np.median(row_border, axis=1, keepdims=True)
    # 大きく外れた行はグローバル値にフォールバック
    row_drift = np.max(np.abs(bg_row - bg_global), axis=-1, keepdims=True)
    bg = np.where(row_drift < 18.0, bg_row, bg_global.reshape(1, 1, 3))

    diff = np.max(np.abs(a - bg), axis=2)
    is_bg_cand = diff <= tol

    # 外周から連結している背景候補だけを抜く（キャラ内部の白目を絶対に抜かない）
    seed = np.zeros((h, w), dtype=bool)
    seed[0, :] = is_bg_cand[0, :]
    seed[-1, :] = is_bg_cand[-1, :]
    seed[:, 0] = is_bg_cand[:, 0]
    seed[:, -1] = is_bg_cand[:, -1]
    bg_mask = ndi.binary_propagation(seed, mask=is_bg_cand)

    fg = ~bg_mask
    # ごく小さい孤立ゴミだけ除去（細かい角や尻尾は binary_opening で消さない）
    fg = ndi.binary_fill_holes(fg)
    return fg


def find_split_xs(fg: np.ndarray, n_views: int) -> list[int]:
    """前景の列投影から、ビュー境界の縦谷（空白ギャップ優先）を n_views-1 本見つける。"""
    h, w = fg.shape
    col = fg.sum(axis=0).astype(np.float32)

    # まず前景のある連続区間をまとめる
    active = col > max(2.0, h * 0.004)
    # 12px 未満の狭い隙間（細い脚の間など）は同一ビューとして橋渡し
    active_bridged = ndi.binary_closing(active, structure=np.ones(max(7, w // 120)))
    lab, n = ndi.label(active_bridged)
    spans = []
    for k in range(1, n + 1):
        xs = np.where(lab == k)[0]
        if len(xs) >= max(24, w // 35):
            spans.append((int(xs[0]), int(xs[-1]) + 1, int(col[xs[0]:xs[-1] + 1].sum())))

    # ぴったり n_views 個の独立シルエットが見つかったらその中点を採用
    if len(spans) == n_views:
        spans.sort(key=lambda s: s[0])
        return [int((spans[i][1] + spans[i + 1][0]) * 0.5) for i in range(n_views - 1)]

    # 過剰分割（離れすぎた翼や尾がある）なら、前景量が最大の n_views 個を主幹にする
    if len(spans) > n_views:
        top = sorted(sorted(spans, key=lambda s: -s[2])[:n_views], key=lambda s: s[0])
        cuts = []
        for i in range(n_views - 1):
            lo = top[i][1]
            hi = top[i + 1][0]
            if hi > lo:
                sub = col[lo:hi]
                cuts.append(lo + int(np.argmin(sub)))
            else:
                cuts.append(int((top[i][1] + top[i + 1][0]) * 0.5))
        return cuts

    # もし2体が接触していて少ない場合は、期待位置付近の最小列投影を探索
    cuts = []
    win = max(24, w // (n_views * 4))
    col_s = ndi.gaussian_filter1d(col, sigma=3.0)
    for i in range(1, n_views):
        est = int(w * i / n_views)
        lo = max(16, est - win)
        hi = min(w - 16, est + win)
        cuts.append(lo + int(np.argmin(col_s[lo:hi])))
    return cuts


def denoise_view_mask(mask: np.ndarray, min_frac: float = 0.015) -> np.ndarray:
    """最大連結成分＋一定面積以上の主要付属物（分離した炎や浮遊輪など）のみ残し、微小な火花線を落とす。"""
    if not mask.any():
        return mask
    # 小さなアンチエイリアス途切れだけ繋ぐための穏やかな判定用膨張
    grp = ndi.binary_dilation(mask, iterations=1)
    lab, n = ndi.label(grp)
    if n <= 1:
        return mask
    areas = ndi.sum(mask, lab, range(1, n + 1))
    max_area = float(areas.max())
    keep_ids = [i + 1 for i, ar in enumerate(areas) if ar >= max(40.0, max_area * min_frac)]
    keep = np.isin(lab, keep_ids) & mask
    return keep


def defringe_rgb(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """前景最外周の白フリンジ（背景色が薄く混ざった画素）を内側の色へ馴染ませる。"""
    out = rgb.astype(np.float32).copy()
    inner = ndi.binary_erosion(mask, iterations=2)
    if not inner.any():
        return np.clip(out, 0, 255).astype(np.uint8)
    edge = mask & ~inner
    lum = out[..., 0] * 0.299 + out[..., 1] * 0.587 + out[..., 2] * 0.114
    sat = out.max(axis=2) - out.min(axis=2)
    fringe = edge & (lum > 228.0) & (sat < 26.0)
    if not fringe.any():
        return np.clip(out, 0, 255).astype(np.uint8)
    _, idx = ndi.distance_transform_edt(~inner, return_indices=True)
    out[fringe] = out[idx[0][fringe], idx[1][fringe]]
    return np.clip(out, 0, 255).astype(np.uint8)


def place_on_square(rgb: np.ndarray, mask: np.ndarray, out_size: int = 512,
                    scale_override: float | None = None, pad_frac: float = 0.08,
                    align_bottom: bool = False) -> tuple[Image.Image, float]:
    ys, xs = np.where(mask)
    if len(ys) == 0:
        raise ValueError("Empty view mask")
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    sub_rgb = defringe_rgb(rgb[y0:y1, x0:x1], mask[y0:y1, x0:x1])
    sub_al = (mask[y0:y1, x0:x1].astype(np.uint8) * 255)
    sub = Image.fromarray(np.dstack([sub_rgb, sub_al]), mode="RGBA")
    cw, ch = sub.size
    target_span = out_size * (1.0 - 2.0 * pad_frac)
    if scale_override is not None:
        s = min(scale_override, target_span / max(cw, ch))
    else:
        s = target_span / max(cw, ch)
    nw = max(1, int(round(cw * s)))
    nh = max(1, int(round(ch * s)))
    sub_r = sub.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    px = (out_size - nw) // 2
    if align_bottom:
        py = int(out_size * (1.0 - pad_frac)) - nh
    else:
        py = (out_size - nh) // 2
    canvas.paste(sub_r, (px, py), sub_r)
    al_arr = np.asarray(canvas)[..., 3] > 64
    fg_frac = float(al_arr.mean())
    return canvas, fg_frac


def save_canonical_3view(views_rgba: dict[str, Image.Image], out_path: str):
    """rebake.py の split_views() が 100% 確実に front / left / back を切れる均等 3面図を保存。"""
    panel = 512
    gap = 96
    w = panel * 3 + gap * 2 + 64
    h = panel + 96
    sheet = Image.new("RGB", (w, h), (255, 255, 255))
    x = 32
    y = 48
    for tag in ("front", "left", "back"):
        im = views_rgba[tag]
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        comp = Image.alpha_composite(bg, im).convert("RGB")
        sheet.paste(comp, (x, y))
        x += panel + gap
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sheet.save(out_path, format="PNG")


def write_align_txt(in_dir: str, sid: str):
    lines = []
    for tag in ("front", "left", "back"):
        im = Image.open(os.path.join(in_dir, f"{sid}_{tag}.png")).convert("RGBA")
        al = np.asarray(im)[..., 3] > 64
        ys, xs = np.where(al)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
        y_cut = y0 + int((y1 - y0) * 0.75)
        low_xs = xs[ys >= y_cut]
        lcx = float(low_xs.mean()) if len(low_xs) > 0 else 0.5 * (x0 + x1)
        lines.append(f"{tag} bbox {x0} {y0} {x1} {y1} legs_cx {lcx:.1f}")
    out_txt = os.path.join(in_dir, f"{sid}_align.txt")
    with open(out_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def save_portrait(front_rgba: Image.Image, sid: str):
    arr = np.asarray(front_rgba)
    al = arr[..., 3] > 24
    ys, xs = np.where(al)
    if len(ys) > 0:
        sub = front_rgba.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        w, h = sub.size
        s = int(max(w, h) * 1.12)
        c = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        c.paste(sub, ((s - w) // 2, (s - h) // 2), sub)
        out = c.resize((256, 256), Image.LANCZOS)
    else:
        out = front_rgba.resize((256, 256), Image.LANCZOS)
    dst = os.path.join(REPO_ROOT, "public", "textures", "portrait", f"{sid}.png")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    out.save(dst, format="PNG", optimize=True)


def prep_one(src_path: str, sid: str, n_views: int = 4, work_dir: str = DEFAULT_WORK,
             tol: float = 20.0, min_frac: float = 0.015, pad_frac: float = 0.08):
    if not os.path.exists(src_path):
        raise FileNotFoundError(src_path)

    concept_dir = os.path.join(REPO_ROOT, "art", "concept", sid)
    in_dir = os.path.join(work_dir, "in")
    os.makedirs(concept_dir, exist_ok=True)
    os.makedirs(in_dir, exist_ok=True)

    im = Image.open(src_path).convert("RGB")
    # 元4面図/3面図をアーカイブ保存（src がすでに同じ場所ならスキップ）
    sheet4_dst = os.path.join(concept_dir, f"{sid}_sheet4.png")
    if os.path.abspath(src_path) != os.path.abspath(sheet4_dst):
        im.save(sheet4_dst, format="PNG")

    rgb = np.asarray(im)
    fg = compute_fg_mask(rgb, tol=tol)
    cuts = find_split_xs(fg, n_views)
    bounds = [0] + cuts + [rgb.shape[1]]

    tags = ("front", "right", "back", "left") if n_views == 4 else ("front", "left", "back")
    raw_crops = {}
    max_span = 1
    for i, tag in enumerate(tags):
        x0, x1 = bounds[i], bounds[i + 1]
        sub_rgb = rgb[:, x0:x1]
        sub_fg = denoise_view_mask(fg[:, x0:x1], min_frac=min_frac)
        ys, xs = np.where(sub_fg)
        if len(ys) == 0:
            raise ValueError(f"[{sid}] view '{tag}' (x={x0}..{x1}) is empty!")
        bh = int(ys.max() - ys.min() + 1)
        bw = int(xs.max() - xs.min() + 1)
        max_span = max(max_span, bh, bw)
        raw_crops[tag] = (sub_rgb, sub_fg, bw, bh)

    # 全ビューで同じ実寸スケール（最大高さ・幅に合わせる）を保ちつつ 512px に収める
    shared_scale = (512.0 * (1.0 - 2.0 * pad_frac)) / float(max_span)
    views_rgba = {}
    fracs = {}
    for tag, (sub_rgb, sub_fg, _, _) in raw_crops.items():
        canvas, frac = place_on_square(
            sub_rgb, sub_fg, out_size=512,
            scale_override=shared_scale, pad_frac=pad_frac,
            align_bottom=False,
        )
        out_p = os.path.join(in_dir, f"{sid}_{tag}.png")
        canvas.save(out_p, format="PNG")
        views_rgba[tag] = canvas
        fracs[tag] = frac
        if not (0.04 <= frac <= 0.85):
            print(f"[WARN] {sid} {tag} fg_frac={frac:.3f} outside 0.04..0.85!", flush=True)

    write_align_txt(in_dir, sid)
    save_canonical_3view(views_rgba, os.path.join(concept_dir, f"{sid}_turnaround.png"))
    save_portrait(views_rgba["front"], sid)

    fstr = " ".join(f"{t}={fracs[t]:.2f}" for t in ("front", "left", "back"))
    print(f"[PREP OK] {sid}: cuts={cuts} fg=({fstr})", flush=True)


def main():
    ap = argparse.ArgumentParser(description="Turnaround sheet cutter for Hunyuan3D + rebake_coherent")
    ap.add_argument("image")
    ap.add_argument("sid")
    ap.add_argument("--views", type=int, choices=(3, 4), default=4)
    ap.add_argument("--work-dir", default=DEFAULT_WORK)
    ap.add_argument("--tol", type=float, default=20.0)
    ap.add_argument("--min-frac", type=float, default=0.015)
    ap.add_argument("--pad-frac", type=float, default=0.08)
    a = ap.parse_args()
    prep_one(a.image, a.sid, n_views=a.views, work_dir=a.work_dir,
             tol=a.tol, min_frac=a.min_frac, pad_frac=a.pad_frac)


if __name__ == "__main__":
    main()
