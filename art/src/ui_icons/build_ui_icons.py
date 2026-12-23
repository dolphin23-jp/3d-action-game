"""
18 タイプアイコン（src/sim/types.ts 準拠）＋ HUD 基本操作アイコン 6 種を
4 倍スーパーサンプリング（512×512 → 128×128 RGBA PNG）で生成するスクリプト。

実行方法:
  python3 art/src/ui_icons/build_ui_icons.py

出力（public/textures/ui/）:
  - type_<type>.png (18 種, 128×128 RGBA)
  - icon_ball.png / icon_attack.png / icon_dodge.png / icon_lock.png / icon_pause.png / icon_heal.png (6 種)
  - art/src/ui_icons/ui_icons_preview.png (128px & 32px 視認性確認シート)
"""

import math
import os
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "ui")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "ui_icons_preview.png")

TYPE_COLORS = [
    ("normal",   "#a8a090"),
    ("fire",     "#f07838"),
    ("water",    "#4890e8"),
    ("grass",    "#58b858"),
    ("electric", "#f0c828"),
    ("ice",      "#78d0e0"),
    ("fighting", "#c04830"),
    ("poison",   "#a050b8"),
    ("ground",   "#d0a858"),
    ("flying",   "#90a8f0"),
    ("psychic",  "#f05888"),
    ("bug",      "#a0b828"),
    ("rock",     "#b8a058"),
    ("ghost",    "#6858a0"),
    ("dragon",   "#7058d8"),
    ("dark",     "#685848"),
    ("steel",    "#a8b0c0"),
    ("fairy",    "#f0a0d0"),
]

S = 512  # 4x supersampling canvas -> resized to 128x128
OUT_SIZE = 128
C = S // 2


def hex_rgb(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def shade(rgb, factor):
    return tuple(max(0, min(255, int(round(v * factor)))) for v in rgb)


def tint(rgb, amt):
    return tuple(max(0, min(255, int(round(v + (255 - v) * amt)))) for v in rgb)


def draw_badge_base(color_hex):
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rgb = hex_rgb(color_hex)
    dark_rim = shade(rgb, 0.45) + (255,)
    base_col = rgb + (255,)
    hi_col = tint(rgb, 0.28) + (255,)
    # 外周ダーク輪郭＋本体丸バッジ＋上部ハイライト弧
    pad = 24
    d.ellipse([pad, pad, S - pad, S - pad], fill=dark_rim)
    pad2 = 42
    d.ellipse([pad2, pad2, S - pad2, S - pad2], fill=base_col)
    # 柔らかな上部トゥーン艶（半月弧）
    d.pieslice([pad2 + 12, pad2 + 10, S - pad2 - 12, S - pad2 - 70], 200, 340, fill=hi_col)
    return im, d, rgb


def pt(dx, dy):
    return (C + dx, C + dy)


def draw_type_emblem(tid, d, rgb):
    W = (255, 255, 255, 255)
    D = shade(rgb, 0.55) + (255,)
    B = rgb + (255,)

    if tid == "normal":
        # 二重リング＋中央ダイヤ
        d.ellipse([C - 118, C - 118, C + 118, C + 118], fill=W)
        d.ellipse([C - 74, C - 74, C + 74, C + 74], fill=B)
        d.ellipse([C - 40, C - 40, C + 40, C + 40], fill=W)

    elif tid == "fire":
        # 炎（外炎＋内くり抜き）
        outer = [
            pt(0, -145), pt(58, -72), pt(108, -10), pt(104, 62),
            pt(62, 122), pt(0, 138), pt(-66, 120), pt(-106, 56),
            pt(-96, -24), pt(-46, -68), pt(-56, -24), pt(-22, -92),
        ]
        d.polygon(outer, fill=W)
        inner = [pt(0, -18), pt(44, 48), pt(34, 102), pt(0, 118), pt(-34, 102), pt(-44, 48)]
        d.polygon(inner, fill=B)

    elif tid == "water":
        # 水滴＋しずくの艶
        d.polygon([pt(0, -142), pt(98, 28), pt(-98, 28)], fill=W)
        d.ellipse([C - 102, C - 40, C + 102, C + 140], fill=W)
        d.arc([C - 68, C - 4, C + 68, C + 112], 125, 195, fill=B, width=22)

    elif tid == "grass":
        # 葉＋中央葉脈
        leaf = [
            pt(85, -126), pt(112, -32), pt(84, 58), pt(16, 108),
            pt(-62, 108), pt(-102, 56), pt(-84, -36), pt(-16, -98),
        ]
        d.polygon(leaf, fill=W)
        d.line([pt(-110, 122), pt(42, -56)], fill=B, width=22)
        d.line([pt(-12, 16), pt(42, 16)], fill=B, width=16)
        d.line([pt(-34, 42), pt(-34, -14)], fill=B, width=16)
        d.line([pt(-114, 126), pt(-70, 82)], fill=W, width=24)

    elif tid == "electric":
        # 鋭い稲妻
        bolt = [
            pt(22, -144), pt(-86, 10), pt(-8, 10), pt(-44, 146),
            pt(92, -16), pt(12, -16),
        ]
        d.polygon(bolt, fill=W)

    elif tid == "ice":
        # 6 本枝の雪結晶
        for k in range(6):
            ang = math.radians(k * 60 - 90)
            ca, sa = math.cos(ang), math.sin(ang)
            d.line([pt(0, 0), pt(ca * 130, sa * 130)], fill=W, width=22)
            for sgn in (-1, 1):
                ba = ang + sgn * math.radians(48)
                bx, by = ca * 72, sa * 72
                d.line([pt(bx, by), pt(bx + math.cos(ba) * 44, by + math.sin(ba) * 44)], fill=W, width=16)
        d.ellipse([C - 28, C - 28, C + 28, C + 28], fill=W)

    elif tid == "fighting":
        # 握りこぶし（指 4 本＋親指＋拳本体）
        d.rounded_rectangle([C - 98, C - 32, C + 98, C + 104], radius=38, fill=W)
        for i, fx in enumerate((-74, -26, 22, 70)):
            h = 74 if i in (1, 2) else 62
            d.rounded_rectangle([C + fx - 21, C - 40 - h, C + fx + 21, C - 24], radius=18, fill=W)
        d.rounded_rectangle([C - 116, C - 10, C - 40, C + 44], radius=18, fill=W)
        d.rectangle([C - 68, C + 92, C + 68, C + 132], fill=W)
        # 指区切り線
        for sx in (-50, -2, 46):
            d.line([pt(sx, -104), pt(sx, -26)], fill=B, width=10)

    elif tid == "poison":
        # 毒つぼ／泡立つドクロ風毒滴（大円＋泡 3 つ）
        d.ellipse([C - 94, C - 54, C + 94, C + 126], fill=W)
        d.ellipse([C - 56, C - 12, C - 16, C + 32], fill=B)
        d.ellipse([C + 16, C - 12, C + 56, C + 32], fill=B)
        d.ellipse([C - 24, C + 52, C + 24, C + 86], fill=B)
        d.ellipse([C - 106, C - 118, C - 52, C - 64], fill=W)
        d.ellipse([C + 54, C - 134, C + 114, C - 74], fill=W)
        d.ellipse([C - 14, C - 144, C + 26, C - 104], fill=W)

    elif tid == "ground":
        # 連なる大地・山脈（大峰＋小峰＋地平線）
        d.polygon([pt(-140, 88), pt(-48, -106), pt(54, 88)], fill=W)
        d.polygon([pt(-12, 88), pt(68, -68), pt(142, 88)], fill=W)
        d.line([pt(-48, -106), pt(-8, 88)], fill=B, width=14)
        d.rounded_rectangle([C - 144, C + 96, C + 144, C + 124], radius=12, fill=W)

    elif tid == "flying":
        # 3 段羽根の翼
        wing = [
            pt(-124, 92), pt(-96, -34), pt(-18, -104), pt(132, -118),
            pt(76, -36), pt(124, -22), pt(54, 34), pt(96, 48),
            pt(12, 92), pt(-66, 110),
        ]
        d.polygon(wing, fill=W)
        d.line([pt(-74, 56), pt(58, -56)], fill=B, width=16)

    elif tid == "psychic":
        # 神秘の瞳＆同心波紋
        d.ellipse([C - 132, C - 78, C + 132, C + 78], fill=W)
        d.ellipse([C - 66, C - 66, C + 66, C + 66], fill=B)
        d.ellipse([C - 34, C - 34, C + 34, C + 34], fill=W)
        d.arc([C - 108, C - 132, C + 108, C - 54], 200, 340, fill=W, width=16)
        d.arc([C - 108, C + 54, C + 108, C + 132], 20, 160, fill=W, width=16)

    elif tid == "bug":
        # カブトムシ風シンプル昆虫（胴・左右羽根・触角）
        d.ellipse([C - 86, C - 44, C + 86, C + 126], fill=W)
        d.ellipse([C - 56, C - 104, C + 56, C - 12], fill=W)
        d.line([pt(0, -40), pt(0, 128)], fill=B, width=14)
        d.line([pt(-86, -24), pt(86, -24)], fill=B, width=14)
        # 触角
        d.line([pt(-34, -92), pt(-78, -138)], fill=W, width=18)
        d.line([pt(34, -92), pt(78, -138)], fill=W, width=18)

    elif tid == "rock":
        # 多面体の岩（大岩＋小岩＋切子面ライン）
        rock1 = [pt(-126, 66), pt(-94, -76), pt(8, -118), pt(102, -48), pt(124, 88), pt(-62, 114)]
        d.polygon(rock1, fill=W)
        d.line([pt(-94, -76), pt(8, 12), pt(102, -48)], fill=B, width=14)
        d.line([pt(8, 12), pt(-62, 114)], fill=B, width=14)
        d.line([pt(8, 12), pt(124, 88)], fill=B, width=14)

    elif tid == "ghost":
        # ゆらめく霊魂（丸頭＋波裾＋にやり目）
        d.ellipse([C - 98, C - 126, C + 98, C + 56], fill=W)
        d.polygon([
            pt(-98, -28), pt(98, -28), pt(108, 118), pt(56, 78),
            pt(0, 128), pt(-56, 78), pt(-108, 118),
        ], fill=W)
        d.polygon([pt(-60, -44), pt(-14, -22), pt(-48, 4)], fill=B)
        d.polygon([pt(60, -44), pt(14, -22), pt(48, 4)], fill=B)

    elif tid == "dragon":
        # 竜の横顔＋角＋牙
        drag = [
            pt(-114, 114), pt(-96, -18), pt(-124, -92), pt(-52, -62),
            pt(-30, -134), pt(22, -68), pt(124, -44), pt(110, 14),
            pt(42, 24), pt(104, 62), pt(38, 108), pt(-36, 92),
        ]
        d.polygon(drag, fill=W)
        d.polygon([pt(-14, -24), pt(24, -14), pt(4, 10)], fill=B)

    elif tid == "dark":
        # 三日月＋鋭い星
        d.ellipse([C - 118, C - 118, C + 118, C + 118], fill=W)
        d.ellipse([C - 66, C - 126, C + 134, C + 74], fill=B)
        star = [
            pt(62, -78), pt(76, -42), pt(112, -28), pt(76, -14),
            pt(62, 22), pt(48, -14), pt(12, -28), pt(48, -42),
        ]
        d.polygon(star, fill=W)

    elif tid == "steel":
        # 六角ボルト／鋼シールド
        pts_o = []
        for k in range(6):
            a = math.radians(k * 60 - 30)
            pts_o.append(pt(math.cos(a) * 130, math.sin(a) * 130))
        d.polygon(pts_o, fill=W)
        d.ellipse([C - 56, C - 56, C + 56, C + 56], fill=B)
        d.ellipse([C - 26, C - 26, C + 26, C + 26], fill=W)

    elif tid == "fairy":
        # 大きな 4 芒星＋周囲のきらめき 2 つ
        def sparkle(cx, cy, r_out, r_in):
            p = []
            for k in range(8):
                a = math.radians(k * 45 - 90)
                r = r_out if k % 2 == 0 else r_in
                p.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
            d.polygon(p, fill=W)
        sparkle(C - 10, C + 6, 134, 40)
        sparkle(C + 88, C - 84, 48, 15)
        sparkle(C - 96, C - 82, 34, 11)


def build_hud_icon(name):
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    OUTLINE = (44, 34, 46, 255)
    WHITE = (252, 250, 245, 255)

    if name == "icon_ball":
        # 本作オリジナルの捕獲オーブ（ティール＆金枠の八角クリスタル球＋中央ひし形コア）
        d.ellipse([28, 28, S - 28, S - 28], fill=(34, 148, 144, 255), outline=OUTLINE, width=18)
        # 金の帯リング（縦横の装飾バンド）
        d.rectangle([C - 22, 46, C + 22, S - 46], fill=(238, 192, 74, 255))
        d.rectangle([46, C - 22, S - 46, C + 22], fill=(238, 192, 74, 255))
        # 中央の水色ひし形ルーンコア（遺跡門・研究所と同系色）
        outer_d = [pt(0, -106), pt(106, 0), pt(0, 106), pt(-106, 0)]
        mid_d = [pt(0, -82), pt(82, 0), pt(0, 82), pt(-82, 0)]
        core_d = [pt(0, -44), pt(44, 0), pt(0, 44), pt(-44, 0)]
        d.polygon(outer_d, fill=OUTLINE)
        d.polygon(mid_d, fill=(246, 206, 86, 255))
        d.polygon(core_d, fill=(110, 240, 248, 255))
        d.ellipse([C - 110, C - 122, C - 58, C - 84], fill=(142, 232, 224, 255))

    elif name == "icon_attack":
        # 交差する斬撃・衝撃バースト
        d.ellipse([28, 28, S - 28, S - 28], fill=(224, 90, 52, 255), outline=OUTLINE, width=18)
        # 鋭い星型ヒット＋斬撃弧
        p = []
        for k in range(12):
            a = math.radians(k * 30 - 90)
            r = 148 if k % 2 == 0 else 64
            p.append(pt(math.cos(a) * r, math.sin(a) * r))
        d.polygon(p, fill=WHITE)

    elif name == "icon_dodge":
        # 素早い回避ダッシュ（二重シェブロン＋風線）
        d.ellipse([28, 28, S - 28, S - 28], fill=(64, 168, 224, 255), outline=OUTLINE, width=18)
        for ox in (-42, 48):
            chev = [
                pt(ox - 40, -96), pt(ox + 16, -96), pt(ox + 92, 0),
                pt(ox + 16, 96), pt(ox - 40, 96), pt(ox + 34, 0),
            ]
            d.polygon(chev, fill=WHITE)

    elif name == "icon_lock":
        # ターゲットロックオン照準
        d.ellipse([28, 28, S - 28, S - 28], fill=(238, 178, 44, 255), outline=OUTLINE, width=18)
        d.ellipse([C - 112, C - 112, C + 112, C + 112], outline=WHITE, width=24)
        for ang in (0, 90, 180, 270):
            a = math.radians(ang)
            ca, sa = math.cos(a), math.sin(a)
            d.line([pt(ca * 62, sa * 62), pt(ca * 144, sa * 144)], fill=WHITE, width=24)
        d.ellipse([C - 26, C - 26, C + 26, C + 26], fill=WHITE)

    elif name == "icon_pause":
        # 一時停止（角丸の二本縦棒）
        d.ellipse([28, 28, S - 28, S - 28], fill=(82, 92, 114, 255), outline=OUTLINE, width=18)
        d.rounded_rectangle([C - 86, C - 102, C - 24, C + 102], radius=22, fill=WHITE)
        d.rounded_rectangle([C + 24, C - 102, C + 86, C + 102], radius=22, fill=WHITE)

    elif name == "icon_heal":
        # 回復所の双葉マーク＋十字
        d.ellipse([28, 28, S - 28, S - 28], fill=(84, 186, 86, 255), outline=OUTLINE, width=18)
        d.rounded_rectangle([C - 38, C - 116, C + 38, C + 116], radius=22, fill=WHITE)
        d.rounded_rectangle([C - 116, C - 38, C + 116, C + 38], radius=22, fill=WHITE)

    return im.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    items = []
    for tid, col in TYPE_COLORS:
        im, d, rgb = draw_badge_base(col)
        draw_type_emblem(tid, d, rgb)
        out = im.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)
        p = os.path.join(OUT_DIR, f"type_{tid}.png")
        out.save(p, "PNG", optimize=True)
        items.append((f"type_{tid}", out))
        print(f"[UI] type_{tid:9s} -> {p} ({os.path.getsize(p)/1024:.1f}KB)")

    hud_names = ["icon_ball", "icon_attack", "icon_dodge", "icon_lock", "icon_pause", "icon_heal"]
    for hn in hud_names:
        out = build_hud_icon(hn)
        p = os.path.join(OUT_DIR, f"{hn}.png")
        out.save(p, "PNG", optimize=True)
        items.append((hn, out))
        print(f"[UI] {hn:14s} -> {p} ({os.path.getsize(p)/1024:.1f}KB)")

    # プレビューシート（128px + 32px 実寸確認）
    cols = 6
    rows = 4
    cell = 160
    sheet = Image.new("RGB", (cols * cell, 44 + rows * cell + 140), (32, 36, 46))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 12), "18 Type Icons + 6 HUD Action Icons (128x128 RGBA) — Bottom: 32px HUD Legibility", fill=(242, 244, 248))

    for idx, (lbl, im) in enumerate(items):
        r, c = idx // cols, idx % cols
        ox, oy = c * cell, 40 + r * cell
        sheet.paste(im, (ox + 16, oy + 22), im)
        draw.text((ox + 16, oy + 4), lbl, fill=(224, 228, 236))

    # 下段 32px 実寸帯（暗背景＋明背景）
    yb = 44 + rows * cell + 16
    draw.rectangle([16, yb, cols * cell - 16, yb + 48], fill=(24, 28, 36))
    draw.rectangle([16, yb + 56, cols * cell - 16, yb + 104], fill=(242, 238, 228))
    for idx, (lbl, im) in enumerate(items):
        sm = im.resize((32, 32), Image.LANCZOS)
        x = 24 + idx * 38
        sheet.paste(sm, (x, yb + 8), sm)
        sheet.paste(sm, (x, yb + 64), sm)

    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"[PREVIEW] Saved {PREVIEW_PNG} ({sheet.size})")


if __name__ == "__main__":
    main()
