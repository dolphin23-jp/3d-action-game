"""
P1 町の NPC 3 体（chr_shopkeeper / chr_healer / chr_trial_leader）の 256×256 透過ポートレートを生成するスクリプト。
"""

import os
import sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "portrait_set2")))
import build_portraits2 as bp

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "portrait")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "portrait_npcs_preview.png")

NPC_CONFIGS = [
    ("chr_shopkeeper",   740, 0.56, True, 0.14),
    ("chr_healer",       740, 0.56, True, 0.14),
    ("chr_trial_leader", 740, 0.56, True, 0.14),
]


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    portraits = []
    for cid, x_split, bottom_frac, sym_x, fade_frac in NPC_CONFIGS:
        src = os.path.join(REPO_ROOT, "art", "concept", cid, f"{cid}_turnaround.png")
        im = Image.open(src).convert("RGB")
        rgba = bp.remove_bg_exterior_bfs(im.crop((0, 0, x_split, im.height)))
        p_im = bp.crop_and_frame_portrait(rgba, bottom_frac, sym_x, fade_frac)
        out = os.path.join(OUT_DIR, f"{cid}.png")
        p_im.save(out, "PNG", optimize=True)
        portraits.append((cid, p_im))
        print(f"[PORTRAIT] {cid:16s} -> {out} ({p_im.size}, {os.path.getsize(out)/1024:.1f}KB)")

    # プレビュー（256px + 64px 丸ボタン）
    cell = 280
    sheet = Image.new("RGB", (3 * cell, 44 + cell + 130), (28, 32, 42))
    draw = ImageDraw.Draw(sheet)
    checker = Image.new("RGB", (256, 256), (42, 68, 78))
    cd = ImageDraw.Draw(checker)
    for y in range(0, 256, 16):
        for x in range(0, 256, 16):
            if ((x // 16) + (y // 16)) % 2 == 1:
                cd.rectangle([x, y, x + 15, y + 15], fill=(56, 88, 98))
    draw.text((16, 12), "P1 Town NPC Portraits (3 x 256x256 RGBA + 64px circle checks)", fill=(240, 244, 248))
    for idx, (cid, im) in enumerate(portraits):
        cx = idx * cell
        tile = checker.copy().convert("RGBA")
        tile.alpha_composite(im)
        sheet.paste(tile.convert("RGB"), (cx + 12, 44 + 18))
        draw.text((cx + 12, 44), cid, fill=(255, 255, 255))
        sm = im.resize((64, 64), Image.LANCZOS)
        yb = 44 + cell + 28
        for bx, bg, rim in ((cx + 32, (38, 44, 60, 255), (230, 220, 195, 255)),
                            (cx + 124, (246, 241, 228, 255), (66, 42, 54, 255))):
            btn = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
            bd = ImageDraw.Draw(btn)
            bd.ellipse([2, 2, 69, 69], fill=bg, outline=rim, width=3)
            btn.alpha_composite(sm, (4, 4))
            sheet.paste(btn, (bx, yb), btn)
    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({sheet.size})")


if __name__ == "__main__":
    main()
