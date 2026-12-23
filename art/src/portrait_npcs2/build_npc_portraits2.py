"""
Wave 2 重要 NPC 4 体（chr_professor / chr_rival / chr_keeper / chr_sailor）の透過ポートレート（256×256 RGBA）を
三面図から切り出すスクリプト。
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
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "portrait_npcs2_preview.png")

CONFIGS = [
    ("chr_professor", 0.60, True, 0.14),
    ("chr_rival",     0.60, True, 0.14),
    ("chr_keeper",    0.60, True, 0.14),
    ("chr_sailor",    0.62, True, 0.14),
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    portraits = []
    for cid, bot, sym, fade in CONFIGS:
        src = os.path.join(REPO_ROOT, "art", "concept", cid, f"{cid}_turnaround.png")
        im = Image.open(src).convert("RGB")
        x_split = p3.auto_front_split_x(im)
        rgba = p2.remove_bg_exterior_bfs(im.crop((0, 0, x_split, im.height)))
        port = p2.crop_and_frame_portrait(rgba, bot, sym, fade)
        out_p = os.path.join(OUT_DIR, f"{cid}.png")
        port.save(out_p, "PNG", optimize=True)
        kb = os.path.getsize(out_p) / 1024.0
        portraits.append((cid, port))
        print(f"[PORTRAIT] {cid:15s} split={x_split:4d} -> {out_p} ({kb:.1f}KB)")

    # 4x1 preview sheet
    cols, cell = 4, 280
    sheet = Image.new("RGB", (cols * cell, 44 + cell + 140), (28, 32, 42))
    draw = ImageDraw.Draw(sheet)
    checker = Image.new("RGB", (256, 256), (42, 68, 78))
    cd = ImageDraw.Draw(checker)
    for y in range(0, 256, 16):
        for x in range(0, 256, 16):
            if ((x // 16) + (y // 16)) % 2 == 1:
                cd.rectangle([x, y, x + 15, y + 15], fill=(56, 88, 98))
    draw.text((16, 12), "P3 Wave 2 Key NPCs Portraits (4 x 256x256 RGBA + 64px circle check)", fill=(240, 244, 248))
    for idx, (cid, im) in enumerate(portraits):
        cx = idx * cell
        tile = checker.copy().convert("RGBA")
        tile.alpha_composite(im)
        sheet.paste(tile.convert("RGB"), (cx + 12, 58))
        draw.text((cx + 12, 40), cid, fill=(255, 255, 255))
        sm = im.resize((64, 64), Image.LANCZOS)
        for dx, bgc, rim in ((24, (38, 44, 60, 255), (230, 220, 195, 255)), (116, (246, 241, 228, 255), (66, 42, 54, 255))):
            btn = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
            bd = ImageDraw.Draw(btn)
            bd.ellipse([2, 2, 69, 69], fill=bgc, outline=rim, width=3)
            btn.alpha_composite(sm, (4, 4))
            sheet.paste(btn, (cx + dx, 340), btn)
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({sheet.size})")


if __name__ == "__main__":
    main()
