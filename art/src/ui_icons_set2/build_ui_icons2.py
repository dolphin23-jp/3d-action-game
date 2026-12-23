"""
P3 オールインワン Wave 1：UI 拡張アイコン 16 種（システム/HUD 8 種＋道具 8 種）を
4 倍スーパーサンプリング（512×512 → 128×128 RGBA PNG）で生成するスクリプト。
既存の art/src/ui_icons/build_ui_icons.py と統一されたデザイン言語（濃色縁取り＋艶丸バッジ＋くっきりピクト）。

実行方法:
  python3 art/src/ui_icons_set2/build_ui_icons2.py

出力（public/textures/ui/）:
  システム/HUD (8): icon_boss, icon_badge, icon_bag, icon_dex, icon_map, icon_gear, icon_save, icon_talk
  道具 (8):         item_capsule, item_super_capsule, item_potion, item_full_heal, item_revive, item_berry, item_sun_stone, item_coin
  プレビュー:       art/src/ui_icons_set2/ui_icons_set2_preview.png
"""

import math
import os
import sys
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "ui_icons"))
import build_ui_icons as u1

OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "ui")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "ui_icons_set2_preview.png")

S, C, OUT_SIZE = u1.S, u1.C, u1.OUT_SIZE
W_FILL = (255, 255, 255, 255)
INK = (38, 34, 46, 255)


def star_pts(cx, cy, r_out, r_in, n=5, start=-math.pi / 2):
    pts = []
    for i in range(n * 2):
        r = r_out if i % 2 == 0 else r_in
        a = start + i * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def draw_icon_boss():
    # 威厳ある赤いヌシ・ボス王冠＋牙エンブレム
    im, d, _ = u1.draw_badge_base("#c83838")
    crown = [
        (C - 135, C + 65), (C - 155, C - 75), (C - 70, C - 10),
        (C, C - 125), (C + 70, C - 10), (C + 155, C - 75), (C + 135, C + 65),
    ]
    d.polygon(crown, fill=(255, 224, 92, 255), outline=INK, width=14)
    d.rounded_rectangle([C - 135, C + 65, C + 135, C + 120], radius=18, fill=(242, 182, 48, 255), outline=INK, width=14)
    for gx, col in ((C - 72, (255, 92, 92, 255)), (C, (92, 224, 255, 255)), (C + 72, (255, 92, 92, 255))):
        d.ellipse([gx - 18, C + 74, gx + 18, C + 110], fill=col, outline=INK, width=8)
    return im


def draw_icon_badge():
    # 試練の証（金の星メダル＋リボン）
    im, d, _ = u1.draw_badge_base("#2f78c8")
    d.polygon([(C - 70, C + 50), (C - 100, C + 165), (C - 42, C + 132), (C - 12, C + 165), (C - 10, C + 50)],
              fill=(235, 76, 68, 255), outline=INK, width=12)
    d.polygon([(C + 70, C + 50), (C + 100, C + 165), (C + 42, C + 132), (C + 12, C + 165), (C + 10, C + 50)],
              fill=(235, 76, 68, 255), outline=INK, width=12)
    d.ellipse([C - 115, C - 135, C + 115, C + 95], fill=(252, 206, 64, 255), outline=INK, width=14)
    d.polygon(star_pts(C, C - 20, 74, 32, 5), fill=W_FILL, outline=INK, width=10)
    return im


def draw_icon_bag():
    # 冒険者の道具リュック
    im, d, _ = u1.draw_badge_base("#d97e32")
    d.arc([C - 55, C - 155, C + 55, C - 65], 180, 360, fill=INK, width=22)
    d.rounded_rectangle([C - 125, C - 95, C + 125, C + 125], radius=42, fill=(255, 240, 204, 255), outline=INK, width=14)
    d.rounded_rectangle([C - 125, C - 95, C + 125, C + 10], radius=34, fill=(242, 162, 74, 255), outline=INK, width=14)
    d.rounded_rectangle([C - 26, C - 16, C + 26, C + 44], radius=12, fill=(255, 224, 88, 255), outline=INK, width=12)
    return im


def draw_icon_dex():
    # モンスター図鑑（開いた本＋レンズ）
    im, d, _ = u1.draw_badge_base("#d64848")
    d.rounded_rectangle([C - 115, C - 130, C + 115, C + 130], radius=26, fill=(255, 248, 232, 255), outline=INK, width=14)
    d.rectangle([C - 115, C - 130, C - 75, C + 130], fill=(182, 46, 46, 255), outline=INK, width=14)
    d.ellipse([C - 35, C - 82, C + 65, C + 18], fill=(92, 214, 245, 255), outline=INK, width=12)
    d.ellipse([C - 15, C - 64, C + 12, C - 37], fill=W_FILL)
    for ly in (C + 46, C + 82):
        d.line([(C - 40, ly), (C + 72, ly)], fill=INK, width=14)
    return im


def draw_icon_map():
    # 三つ折り冒険マップ＋赤いピン
    im, d, _ = u1.draw_badge_base("#44a068")
    d.polygon([(C - 135, C - 75), (C - 45, C - 105), (C - 45, C + 95), (C - 135, C + 125)], fill=(252, 242, 206, 255), outline=INK, width=12)
    d.polygon([(C - 45, C - 105), (C + 45, C - 75), (C + 45, C + 125), (C - 45, C + 95)], fill=(236, 222, 178, 255), outline=INK, width=12)
    d.polygon([(C + 45, C - 75), (C + 135, C - 105), (C + 135, C + 95), (C + 45, C + 125)], fill=(252, 242, 206, 255), outline=INK, width=12)
    # 赤ピン
    d.polygon([(C, C + 45), (C - 36, C - 22), (C + 36, C - 22)], fill=(232, 64, 58, 255), outline=INK, width=10)
    d.ellipse([C - 42, C - 88, C + 42, C - 4], fill=(232, 64, 58, 255), outline=INK, width=12)
    d.ellipse([C - 16, C - 62, C + 16, C - 30], fill=W_FILL)
    return im


def draw_icon_gear():
    # 設定歯車
    im, d, _ = u1.draw_badge_base("#6c7a8e")
    n = 8
    for i in range(n):
        a = i * 2 * math.pi / n
        cx, cy = C + math.cos(a) * 112, C + math.sin(a) * 112
        d.ellipse([cx - 32, cy - 32, cx + 32, cy + 32], fill=W_FILL, outline=INK, width=12)
    d.ellipse([C - 104, C - 104, C + 104, C + 104], fill=W_FILL, outline=INK, width=14)
    d.ellipse([C - 48, C - 48, C + 48, C + 48], fill=(108, 122, 142, 255), outline=INK, width=14)
    return im


def draw_icon_save():
    # 記録ノート＆羽ペン / ディスクアイコン
    im, d, _ = u1.draw_badge_base("#4488c8")
    d.polygon([(C - 115, C - 115), (C + 75, C - 115), (C + 115, C - 75), (C + 115, C + 115), (C - 115, C + 115)],
              fill=(242, 246, 252, 255), outline=INK, width=14)
    d.rectangle([C - 68, C - 115, C + 54, C - 38], fill=(176, 194, 214, 255), outline=INK, width=12)
    d.rectangle([C + 12, C - 98, C + 36, C - 54], fill=INK)
    d.rounded_rectangle([C - 78, C + 10, C + 78, C + 115], radius=12, fill=(255, 224, 112, 255), outline=INK, width=12)
    return im


def draw_icon_talk():
    # 吹き出しアイコン
    im, d, _ = u1.draw_badge_base("#4ea84e")
    d.polygon([(C - 65, C + 55), (C - 105, C + 135), (C - 5, C + 78)], fill=W_FILL, outline=INK, width=14)
    d.ellipse([C - 135, C - 115, C + 135, C + 85], fill=W_FILL, outline=INK, width=14)
    for dx in (-58, 0, 58):
        d.ellipse([C + dx - 16, C - 31, C + dx + 16, C + 1], fill=(78, 168, 78, 255))
    return im


def draw_item_capsule_base(top_col, stripe_col=None):
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = 175
    d.ellipse([C - r, C - r, C + r, C + r], fill=(246, 248, 252, 255), outline=INK, width=20)
    d.pieslice([C - r, C - r, C + r, C + r], 180, 360, fill=top_col, outline=INK, width=20)
    if stripe_col:
        d.polygon([(C - 120, C - 128), (C - 68, C - 155), (C - 48, C - 35), (C - 98, C - 35)], fill=stripe_col)
        d.polygon([(C + 120, C - 128), (C + 68, C - 155), (C + 48, C - 35), (C + 98, C - 35)], fill=stripe_col)
    d.rectangle([C - r + 8, C - 18, C + r - 8, C + 18], fill=INK)
    d.ellipse([C - 56, C - 56, C + 56, C + 56], fill=W_FILL, outline=INK, width=18)
    d.ellipse([C - 26, C - 26, C + 26, C + 26], fill=(230, 238, 248, 255), outline=INK, width=10)
    # 艶ハイライト
    d.ellipse([C - 115, C - 125, C - 48, C - 78], fill=(255, 255, 255, 175))
    return im


def draw_item_potion(liquid_col, cross_col):
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # コルク＋首
    d.rounded_rectangle([C - 44, C - 188, C + 44, C - 112], radius=14, fill=(188, 134, 78, 255), outline=INK, width=16)
    d.rounded_rectangle([C - 62, C - 134, C + 62, C - 96], radius=16, fill=(230, 246, 252, 255), outline=INK, width=16)
    # フラスコ本体
    d.ellipse([C - 148, C - 98, C + 148, C + 184], fill=(232, 248, 255, 255), outline=INK, width=18)
    d.pieslice([C - 132, C - 82, C + 132, C + 168], 0, 180, fill=liquid_col)
    d.ellipse([C - 124, C - 32, C + 124, C + 166], fill=liquid_col)
    # 十字マーク
    d.rounded_rectangle([C - 56, C + 26, C + 56, C + 64], radius=10, fill=cross_col, outline=INK, width=10)
    d.rounded_rectangle([C - 19, C - 12, C + 19, C + 102], radius=10, fill=cross_col, outline=INK, width=10)
    d.ellipse([C - 98, C - 42, C - 48, C + 22], fill=(255, 255, 255, 160))
    return im


def draw_item_revive():
    # 黄金の復活クリスタル（八芒星）
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon(star_pts(C, C, 185, 76, 4, start=-math.pi / 2), fill=(255, 212, 64, 255), outline=INK, width=18)
    d.polygon(star_pts(C, C, 125, 52, 4, start=-math.pi / 4), fill=(255, 240, 132, 255), outline=INK, width=14)
    d.ellipse([C - 40, C - 40, C + 40, C + 40], fill=W_FILL, outline=INK, width=10)
    return im


def draw_item_berry():
    # 甘い回復木の実（桃色フルーツ＋緑葉）
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([C - 135, C - 78, C + 135, C + 178], fill=(242, 92, 118, 255), outline=INK, width=18)
    d.ellipse([C - 82, C - 42, C - 18, C + 28], fill=(255, 182, 198, 220))
    # 葉と茎
    d.line([(C, C - 72), (C + 8, C - 155)], fill=(108, 72, 44, 255), width=22)
    d.polygon([(C + 8, C - 110), (C + 115, C - 158), (C + 105, C - 72), (C + 16, C - 72)], fill=(96, 196, 86, 255), outline=INK, width=14)
    d.polygon([(C - 8, C - 102), (C - 105, C - 136), (C - 92, C - 62), (C - 14, C - 68)], fill=(82, 178, 74, 255), outline=INK, width=14)
    return im


def draw_item_sun_stone():
    # 太陽の進化石（燃える橙赤の多面宝石＋光輪）
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon(star_pts(C, C, 188, 128, 8), fill=(255, 176, 48, 255), outline=INK, width=16)
    d.ellipse([C - 115, C - 115, C + 115, C + 115], fill=(242, 98, 38, 255), outline=INK, width=16)
    d.polygon(star_pts(C, C, 78, 36, 4), fill=(255, 240, 140, 255), outline=INK, width=10)
    return im


def draw_item_coin():
    # 黄金のコイン
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([C - 168, C - 168, C + 168, C + 168], fill=(246, 192, 48, 255), outline=INK, width=20)
    d.ellipse([C - 126, C - 126, C + 126, C + 126], fill=(255, 224, 92, 255), outline=(186, 130, 24, 255), width=14)
    d.polygon(star_pts(C, C, 78, 34, 5), fill=(246, 182, 38, 255), outline=(156, 102, 16, 255), width=10)
    return im


def build_preview(items):
    cols, rows = 8, 2
    cell = 156
    sheet = Image.new("RGB", (cols * cell + 24, 52 + rows * (cell + 26) + 12), (28, 32, 42))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 14), "P3 Wave 1 UI Icons Set 2 (16 icons — 128x128 RGBA + 32px preview)", fill=(240, 244, 248))
    checker = Image.new("RGB", (OUT_SIZE, OUT_SIZE), (46, 62, 74))
    cd = ImageDraw.Draw(checker)
    for y in range(0, OUT_SIZE, 16):
        for x in range(0, OUT_SIZE, 16):
            if ((x // 16) + (y // 16)) % 2 == 1:
                cd.rectangle([x, y, x + 15, y + 15], fill=(60, 78, 92))
    for idx, (name, im) in enumerate(items):
        r, c = idx // cols, idx % cols
        ox, oy = 12 + c * cell, 44 + r * (cell + 26)
        tile = checker.copy().convert("RGBA")
        tile.alpha_composite(im)
        sheet.paste(tile.convert("RGB"), (ox + 14, oy + 20))
        sm = im.resize((32, 32), Image.LANCZOS)
        sheet.paste(sm, (ox + 108, oy + 114), sm)
        draw.text((ox + 10, oy + 2), name, fill=(235, 240, 248))
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({sheet.size})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    specs = [
        ("icon_boss", draw_icon_boss),
        ("icon_badge", draw_icon_badge),
        ("icon_bag", draw_icon_bag),
        ("icon_dex", draw_icon_dex),
        ("icon_map", draw_icon_map),
        ("icon_gear", draw_icon_gear),
        ("icon_save", draw_icon_save),
        ("icon_talk", draw_icon_talk),
        ("item_capsule", lambda: draw_item_capsule_base((228, 66, 56, 255))),
        ("item_super_capsule", lambda: draw_item_capsule_base((58, 128, 224, 255), (235, 68, 68, 255))),
        ("item_potion", lambda: draw_item_potion((64, 206, 232, 255), (255, 255, 255, 255))),
        ("item_full_heal", lambda: draw_item_potion((250, 204, 68, 255), (235, 76, 72, 255))),
        ("item_revive", draw_item_revive),
        ("item_berry", draw_item_berry),
        ("item_sun_stone", draw_item_sun_stone),
        ("item_coin", draw_item_coin),
    ]
    out_items = []
    for name, fn in specs:
        im = fn().resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)
        out_p = os.path.join(OUT_DIR, f"{name}.png")
        im.save(out_p, "PNG", optimize=True)
        kb = os.path.getsize(out_p) / 1024.0
        out_items.append((name, im))
        print(f"[UI] {name:20s} -> {out_p} ({im.size}, {kb:.1f}KB)")
    build_preview(out_items)


if __name__ == "__main__":
    main()
