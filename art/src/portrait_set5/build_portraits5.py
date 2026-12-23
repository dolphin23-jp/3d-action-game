"""
Wave 4 ヌシ・伝説級モンスター 6 種（portrait_set5）の顔の絵（256×256 透過 PNG）を三面図から切り出し・整形するスクリプト。

実行方法（リポジトリ直下から）:
  python3 art/src/portrait_set5/build_portraits5.py

出力:
  - public/textures/portrait/<id>.png（6 種）
  - art/src/portrait_set5/portrait_set5_preview.png
"""

import os
import sys
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "portrait_set2"))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "portrait_set3"))
import build_portraits2 as p2
import build_portraits3 as p3

OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "portrait")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "portrait_set5_preview.png")

# (id, crop_bottom_frac, sym_x, fade_bottom_frac, clear_interior_holes)
MONSTER_CONFIGS = [
    ("ginsetsu",   0.60, True,  0.14, False),
    ("enzan",      0.78, True,  0.12, False),
    ("oboromusha", 0.56, True,  0.14, False),
    ("unryu",      0.66, True,  0.14, False),
    ("amakakeru",  0.62, True,  0.14, False),
    ("kagamimori", 0.66, True,  0.14, False),
]


def build_preview_sheet(portraits):
    cols, rows, cell = 3, 2, 280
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

    draw.text((16, 12), "Portrait Set 5 (Wave 4: 6 Nushi & Legendary Monsters) — 256x256 RGBA", fill=(240, 244, 248))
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


def auto_front_split_x_wide(im_rgb):
    w, h = im_rgb.size
    br, bg, bb = p2.estimate_bg_rgb(im_rgb)
    px = im_rgb.load()
    x_start, x_end = int(w * 0.24), int(w * 0.42)
    best_len, best_mid = 0, int(w * 0.34)
    cur_len, cur_start = 0, x_start
    for x in range(x_start, x_end):
        empty = True
        for y in range(20, h - 20, 4):
            r, g, b = px[x, y]
            if max(abs(r - br), abs(g - bg), abs(b - bb)) > 26:
                empty = False
                break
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


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    portraits = []
    for mid, bottom_frac, sym_x, fade_frac, clear_holes in MONSTER_CONFIGS:
        src_path = os.path.join(REPO_ROOT, "art", "concept", mid, f"{mid}_turnaround.png")
        im = Image.open(src_path).convert("RGB")
        x_split = auto_front_split_x_wide(im)
        front_slice = im.crop((0, 0, x_split, im.height))
        rgba = p2.remove_bg_exterior_bfs(front_slice)
        if clear_holes:
            rgba = p3.clear_interior_bg_holes(front_slice, rgba, min_area=180)
        portrait = p2.crop_and_frame_portrait(rgba, bottom_frac, sym_x, fade_frac)
        out_path = os.path.join(OUT_DIR, f"{mid}.png")
        portrait.save(out_path, "PNG", optimize=True)
        kb = os.path.getsize(out_path) / 1024.0
        portraits.append((mid, portrait))
        print(f"[PORTRAIT] {mid:15s} split={x_split:4d} -> {out_path} ({portrait.size}, {portrait.mode}, {kb:.1f}KB)")
    build_preview_sheet(portraits)


if __name__ == "__main__":
    main()
