"""
進化系モンスター 8 種（portrait_set3）の顔の絵（256×256 透過 PNG）を三面図から切り出し・整形するスクリプト。

実行方法（リポジトリ直下から）:
  python3 art/src/portrait_set3/build_portraits3.py

出力:
  - public/textures/portrait/<id>.png（8 種）
  - art/src/portrait_set3/portrait_set3_preview.png
"""

from collections import deque
import os
import sys
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "portrait_set2"))
import build_portraits2 as p2

OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "portrait")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "portrait_set3_preview.png")

# (id, crop_bottom_frac, sym_x, fade_bottom_frac, clear_interior_holes)
MONSTER_CONFIGS = [
    ("watagumo",    1.00, False, 0.00, False),
    ("watahime",    0.66, True,  0.14, False),
    ("hikarimai",   0.54, True,  0.14, False),
    ("kazamidori",  0.64, True,  0.14, False),
    ("naridaiko",   0.58, True,  0.14, True),
    ("kamakenpou",  0.54, True,  0.14, False),
    ("sumougaeru",  0.64, True,  0.14, False),
    ("yuagari",     0.92, False, 0.10, False),
]


def auto_front_split_x(im_rgb):
    """三面図（2048px幅）の正面図と左側面図のあいだの背景ギャップ列を自動検出する。"""
    w, h = im_rgb.size
    br, bg, bb = p2.estimate_bg_rgb(im_rgb)
    px = im_rgb.load()
    x_start, x_end = int(w * 0.28), int(w * 0.44)
    col_empty = []
    for x in range(x_start, x_end):
        empty = True
        for y in range(20, h - 20, 4):
            r, g, b = px[x, y]
            if max(abs(r - br), abs(g - bg), abs(b - bb)) > 26:
                empty = False
                break
        col_empty.append((x, empty))
    best_len, best_mid = 0, int(w * 0.35)
    cur_len, cur_start = 0, x_start
    for x, empty in col_empty:
        if empty:
            if cur_len == 0:
                cur_start = x
            cur_len += 1
            if cur_len > best_len:
                best_len = cur_len
                best_mid = cur_start + cur_len // 2
        else:
            cur_len = 0
    return best_mid


def clear_interior_bg_holes(im_rgb, rgba, min_area=500, tol_bg=18, max_chroma=14):
    """太鼓リング等の閉ループ内側に残った背景色の大きな穴を透過化し、エッジをデフリンジする。"""
    w, h = rgba.size
    br, bg, bb = p2.estimate_bg_rgb(im_rgb)
    src = im_rgb.load()
    dst = rgba.load()

    visited = bytearray(w * h)
    hole_mask = bytearray(w * h)

    def is_bg_like(x, y):
        if dst[x, y][3] == 0:
            return False
        r, g, b = src[x, y]
        diff = max(abs(r - br), abs(g - bg), abs(b - bb))
        chroma = max(r, g, b) - min(r, g, b)
        return diff <= tol_bg and chroma <= max_chroma

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if visited[idx] or not is_bg_like(x, y):
                continue
            comp = []
            q = deque([(x, y)])
            visited[idx] = 1
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not visited[nidx] and is_bg_like(nx, ny):
                            visited[nidx] = 1
                            q.append((nx, ny))
            if len(comp) >= min_area:
                for cx, cy in comp:
                    hole_mask[cy * w + cx] = 1
                    dst[cx, cy] = (0, 0, 0, 0)

    # 1px de-fringe around newly cleared interior holes
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if hole_mask[y * w + x] or dst[x, y][3] == 0:
                continue
            adj = (
                hole_mask[(y - 1) * w + x] or hole_mask[(y + 1) * w + x]
                or hole_mask[y * w + x - 1] or hole_mask[y * w + x + 1]
            )
            if adj:
                r, g, b = src[x, y]
                diff = max(abs(r - br), abs(g - bg), abs(b - bb))
                chroma = max(r, g, b) - min(r, g, b)
                if diff <= 110 and chroma <= 36:
                    a_f = max(0.0, min(1.0, (diff - 14.0) / 96.0))
                    if a_f < 0.12:
                        dst[x, y] = (0, 0, 0, 0)
                    else:
                        denom = max(a_f, 0.35)
                        nr = int(max(0, min(255, (r - (1.0 - a_f) * br) / denom)))
                        ng = int(max(0, min(255, (g - (1.0 - a_f) * bg) / denom)))
                        nb = int(max(0, min(255, (b - (1.0 - a_f) * bb) / denom)))
                        dst[x, y] = (nr, ng, nb, int(round(a_f * 255)))
    return rgba


def build_preview_sheet(portraits):
    cols, rows, cell = 4, 2, 280
    top_h = 44 + rows * cell
    bot_h = 44 + rows * 110
    sheet = Image.new("RGB", (cols * cell, top_h + bot_h + 24), (28, 32, 42))
    draw = ImageDraw.Draw(sheet)

    checker = Image.new("RGB", (p2.OUT_SIZE, p2.OUT_SIZE), (42, 68, 78))
    cd = ImageDraw.Draw(checker)
    sq = 16
    for y in range(0, p2.OUT_SIZE, sq):
        for x in range(0, p2.OUT_SIZE, sq):
            if ((x // sq) + (y // sq)) % 2 == 1:
                cd.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(56, 88, 98))

    draw.text((16, 12), "Portrait Set 3 (8 Evolution Monsters) — 256x256 RGBA on Checkerboard", fill=(240, 244, 248))
    for idx, (mid, im) in enumerate(portraits):
        cx = (idx % cols) * cell
        cy = 40 + (idx // cols) * cell
        tile = checker.copy().convert("RGBA")
        tile.alpha_composite(im)
        sheet.paste(tile.convert("RGB"), (cx + 12, cy + 20))
        m = int(round(p2.OUT_SIZE * p2.MARGIN_FRAC))
        draw.rectangle([cx + 12 + m, cy + 20 + m, cx + 12 + p2.OUT_SIZE - m, cy + 20 + p2.OUT_SIZE - m], outline=(140, 200, 210))
        draw.text((cx + 12, cy + 3), mid, fill=(255, 255, 255))

    y_bot = top_h + 16
    draw.text((16, y_bot), "64x64 Circular Switch Button Legibility Check (dark & light UI circles)", fill=(240, 244, 248))
    for idx, (mid, im) in enumerate(portraits):
        cx = (idx % cols) * cell
        cy = y_bot + 30 + (idx // cols) * 105
        sm = im.resize((64, 64), Image.LANCZOS)
        btn_d = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
        bd = ImageDraw.Draw(btn_d)
        bd.ellipse([2, 2, 69, 69], fill=(38, 44, 60, 255), outline=(230, 220, 195, 255), width=3)
        btn_d.alpha_composite(sm, (4, 4))
        sheet.paste(btn_d, (cx + 24, cy + 20), btn_d)

        btn_l = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
        bl = ImageDraw.Draw(btn_l)
        bl.ellipse([2, 2, 69, 69], fill=(246, 241, 228, 255), outline=(66, 42, 54, 255), width=3)
        btn_l.alpha_composite(sm, (4, 4))
        sheet.paste(btn_l, (cx + 116, cy + 20), btn_l)
        draw.text((cx + 24, cy + 2), f"{mid} (64px)", fill=(220, 226, 234))

    sheet.save(PREVIEW_PNG)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({sheet.size})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    portraits = []
    for mid, bottom_frac, sym_x, fade_frac, clear_holes in MONSTER_CONFIGS:
        src_path = os.path.join(REPO_ROOT, "art", "concept", mid, f"{mid}_turnaround.png")
        im = Image.open(src_path).convert("RGB")
        x_split = auto_front_split_x(im)
        front_slice = im.crop((0, 0, x_split, im.height))
        rgba = p2.remove_bg_exterior_bfs(front_slice)
        if clear_holes:
            rgba = clear_interior_bg_holes(front_slice, rgba)
        portrait = p2.crop_and_frame_portrait(rgba, bottom_frac, sym_x, fade_frac)
        out_path = os.path.join(OUT_DIR, f"{mid}.png")
        portrait.save(out_path, "PNG", optimize=True)
        kb = os.path.getsize(out_path) / 1024.0
        portraits.append((mid, portrait))
        print(f"[PORTRAIT] {mid:13s} split={x_split:4d} -> {out_path} ({portrait.size}, {portrait.mode}, {kb:.1f}KB)")
    build_preview_sheet(portraits)


if __name__ == "__main__":
    main()
