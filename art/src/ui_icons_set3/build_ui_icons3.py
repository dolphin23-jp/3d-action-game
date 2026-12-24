#!/usr/bin/env python3
"""
P4 大規模拡張 Wave 1：UI アイコン拡張第 3 弾（32 種）を
4 倍スーパーサンプリング（512×512 → 128×128 RGBA PNG）で生成するスクリプト。

出力（public/textures/ui/）:
  状態異常 (6):  status_burn, status_poison, status_paralyze, status_freeze, status_sleep, status_break
  天候/時間 (8): weather_sunny, weather_rain, weather_snow, weather_sandstorm, weather_fog, weather_wind, time_day, time_night
  調査道具 (4):  tool_ride, tool_surf, tool_climb, tool_glide
  試練の証 (8):  badge_meadow, badge_harbor, badge_volcano, badge_snow, badge_desert, badge_bamboo, badge_crystal, badge_sky
  追加HUD/道具 (6): item_elixir, item_great_capsule, item_ultra_capsule, item_crystal_shard, icon_tag_swap, icon_ult_ready
  プレビュー:    art/concept/p4_ui_icons_preview.png
"""

import math
import os
import sys
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "art", "src", "ui_icons"))
import build_ui_icons as u1

OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "ui")
PREVIEW_PNG = os.path.join(REPO_ROOT, "art", "concept", "p4_ui_icons_preview.png")

S, C, OUT_SIZE = u1.S, u1.C, u1.OUT_SIZE
W = (255, 255, 255, 255)
INK = (36, 32, 44, 255)
GOLD = (255, 218, 86, 255)
CYAN = (128, 240, 255, 255)


def star(cx, cy, r_out, r_in, n=5, start=-math.pi / 2):
    pts = []
    for i in range(n * 2):
        r = r_out if i % 2 == 0 else r_in
        a = start + i * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def poly_reg(cx, cy, r, n, start=-math.pi / 2):
    return [(cx + math.cos(start + 2 * math.pi * i / n) * r,
             cy + math.sin(start + 2 * math.pi * i / n) * r) for i in range(n)]


def draw_icon(name, bg_hex, fn):
    img, d, _ = u1.draw_badge_base(bg_hex)
    fn(d)
    out = img.resize((OUT_SIZE, OUT_SIZE), Image.Resampling.LANCZOS)
    os.makedirs(OUT_DIR, exist_ok=True)
    p = os.path.join(OUT_DIR, f"{name}.png")
    out.save(p, "PNG", optimize=True)
    return out


# ── 状態異常 (6) ──
def p_status_burn(d):
    d.polygon([u1.pt(0, -135), u1.pt(78, -22), u1.pt(102, 58), u1.pt(45, 128),
               u1.pt(-45, 128), u1.pt(-102, 58), u1.pt(-72, -28), u1.pt(-28, -58)],
              fill=(255, 236, 150, 255), outline=INK, width=10)
    d.polygon([u1.pt(0, -52), u1.pt(46, 38), u1.pt(0, 108), u1.pt(-46, 38)], fill=W)

def p_status_poison(d):
    for dx, dy, r in [(-54, 48, 52), (48, 54, 46), (0, -34, 62)]:
        d.ellipse([C + dx - r, C + dy - r, C + dx + r, C + dy + r], fill=(238, 196, 255, 255), outline=INK, width=10)
    for dx, dy, r in [(-20, -48, 14), (24, -18, 10), (-64, 34, 12)]:
        d.ellipse([C + dx - r, C + dy - r, C + dx + r, C + dy + r], fill=W)

def p_status_paralyze(d):
    pts = [u1.pt(28, -142), u1.pt(-68, 12), u1.pt(6, 12), u1.pt(-34, 142), u1.pt(72, -16), u1.pt(-4, -16)]
    d.polygon(pts, fill=GOLD, outline=INK, width=10)

def p_status_freeze(d):
    for i in range(3):
        a = i * math.pi / 3
        dx, dy = math.cos(a) * 120, math.sin(a) * 120
        d.line([u1.pt(-dx, -dy), u1.pt(dx, dy)], fill=W, width=22)
    d.polygon(poly_reg(C, C, 46, 6), fill=CYAN, outline=INK, width=8)

def p_status_sleep(d):
    # Z Z Z 階段
    for ox, oy, sc in [(-68, 52, 0.55), (0, -4, 0.75), (68, -66, 0.92)]:
        w, h = 42 * sc, 46 * sc
        p1, p2, p3, p4 = (C+ox-w, C+oy-h), (C+ox+w, C+oy-h), (C+ox-w, C+oy+h), (C+ox+w, C+oy+h)
        d.line([p1, p2, p3, p4], fill=W, width=int(20 * sc), joint="curve")

def p_status_break(d):
    # 砕けた盾・星
    d.polygon(star(C, C, 128, 56, 7), fill=GOLD, outline=INK, width=10)
    d.line([u1.pt(-48, -96), u1.pt(14, -10), u1.pt(-22, 16), u1.pt(44, 102)], fill=INK, width=16)


# ── 天候/時間 (8) ──
def p_weather_sunny(d):
    d.polygon(star(C, C, 134, 92, 10), fill=GOLD, outline=INK, width=8)
    d.ellipse([C-72, C-72, C+72, C+72], fill=W, outline=INK, width=8)

def p_weather_rain(d):
    for dx, dy, r in [(-56, -24, 52), (0, -50, 62), (56, -22, 48)]:
        d.ellipse([C+dx-r, C+dy-r, C+dx+r, C+dy+r], fill=W)
    d.rectangle([C-62, C-24, C+62, C+26], fill=W)
    for x in (-62, 0, 62):
        d.line([u1.pt(x+12, 48), u1.pt(x-16, 124)], fill=CYAN, width=18)

def p_weather_snow(d):
    p_status_freeze(d)
    for dx, dy in [(-84, -84), (84, -76), (-76, 82), (82, 82)]:
        d.ellipse([C+dx-14, C+dy-14, C+dx+14, C+dy+14], fill=W)

def p_weather_sandstorm(d):
    for y, w in [(-66, 118), (0, 136), (66, 102)]:
        d.line([u1.pt(-w, y), u1.pt(w*0.7, y)], fill=(255, 232, 174, 255), width=22)
        d.arc([C+int(w*0.35), C+y-38, C+int(w*0.35)+72, C+y+22], 240, 120, fill=(255, 232, 174, 255), width=18)

def p_weather_fog(d):
    for y, o in [(-72, -16), (-18, 18), (36, -12), (90, 14)]:
        d.rounded_rectangle([C-118+o, C+y-14, C+118+o, C+y+14], radius=14, fill=(240, 248, 255, 235))

def p_weather_wind(d):
    for y, r in [(-48, 42), (34, 50)]:
        d.line([u1.pt(-120, y+22), u1.pt(56, y+22)], fill=W, width=22)
        d.arc([C+26, C+y-r, C+26+r*2, C+y+r], 220, 110, fill=W, width=22)

def p_time_day(d):
    d.ellipse([C-84, C-84, C+84, C+84], fill=GOLD, outline=INK, width=10)
    for i in range(8):
        a = i * math.pi / 4
        d.line([u1.pt(math.cos(a)*104, math.sin(a)*104), u1.pt(math.cos(a)*136, math.sin(a)*136)], fill=W, width=16)

def p_time_night(d):
    d.pieslice([C-105, C-105, C+105, C+105], 40, 320, fill=GOLD, outline=INK, width=10)
    d.ellipse([C-44, C-96, C+118, C+66], fill=u1.hex_rgb("#2c3468") + (255,))
    d.polygon(star(C+62, C-56, 36, 15, 4), fill=W)


# ── 調査道具 (4) ──
def p_tool_ride(d):
    # 鞍＋疾走矢印
    d.polygon([u1.pt(-102, 22), u1.pt(-44, -62), u1.pt(46, -62), u1.pt(104, 22), u1.pt(54, 92), u1.pt(-54, 92)],
              fill=(255, 224, 168, 255), outline=INK, width=10)
    d.polygon([u1.pt(-12, -18), u1.pt(48, 22), u1.pt(-12, 62)], fill=W)

def p_tool_surf(d):
    d.polygon([u1.pt(0, -130), u1.pt(62, -26), u1.pt(48, 108), u1.pt(-48, 108), u1.pt(-62, -26)],
              fill=CYAN, outline=INK, width=10)
    d.line([u1.pt(0, -116), u1.pt(0, 96)], fill=W, width=16)
    d.arc([C-124, C+54, C+124, C+158], 180, 360, fill=W, width=18)

def p_tool_climb(d):
    # ピッケル
    d.line([u1.pt(-68, 114), u1.pt(68, -76)], fill=(255, 224, 168, 255), width=26)
    d.polygon([u1.pt(-24, -108), u1.pt(112, -32), u1.pt(76, -10), u1.pt(-12, -72)], fill=W, outline=INK, width=10)

def p_tool_glide(d):
    d.polygon([u1.pt(0, -104), u1.pt(138, 36), u1.pt(0, 6), u1.pt(-138, 36)], fill=W, outline=INK, width=10)
    d.line([u1.pt(0, -92), u1.pt(0, 88)], fill=INK, width=14)
    d.line([u1.pt(-56, 88), u1.pt(56, 88)], fill=GOLD, width=18)


# ── 試練の証 8 種 (badge_*) ──
def make_badge_drawer(shape_n, inner_col, accent_fn=None):
    def _fn(d):
        d.polygon(poly_reg(C, C, 128, shape_n), fill=GOLD, outline=INK, width=10)
        d.polygon(poly_reg(C, C, 92, shape_n), fill=inner_col, outline=INK, width=8)
        d.polygon(star(C, C, 56, 26, 4), fill=W)
        if accent_fn:
            accent_fn(d)
    return _fn


# ── 追加道具・HUD (6) ──
def p_item_elixir(d):
    d.rounded_rectangle([C-36, C-122, C+36, C-72], radius=10, fill=GOLD, outline=INK, width=8)
    d.ellipse([C-84, C-62, C+84, C+116], fill=(255, 126, 212, 255), outline=INK, width=10)
    d.ellipse([C-44, C-22, C-12, C+14], fill=W)

def p_item_capsule_tier(col_top, col_ring):
    def _fn(d):
        d.polygon(poly_reg(C, C, 114, 6), fill=col_top, outline=INK, width=10)
        d.polygon(poly_reg(C, C, 68, 6), fill=W, outline=INK, width=8)
        d.ellipse([C-30, C-30, C+30, C+30], fill=col_ring, outline=INK, width=8)
    return _fn

def p_item_crystal_shard(d):
    d.polygon([u1.pt(0, -134), u1.pt(76, -18), u1.pt(36, 126), u1.pt(-46, 118), u1.pt(-82, -8)],
              fill=CYAN, outline=INK, width=10)
    d.line([u1.pt(0, -124), u1.pt(-12, 114)], fill=W, width=14)

def p_icon_tag_swap(d):
    # 双方向交代矢印
    d.line([u1.pt(-98, -42), u1.pt(74, -42)], fill=W, width=26)
    d.polygon([u1.pt(54, -92), u1.pt(124, -42), u1.pt(54, 8)], fill=W)
    d.line([u1.pt(98, 42), u1.pt(-74, 42)], fill=GOLD, width=26)
    d.polygon([u1.pt(-54, -8), u1.pt(-124, 42), u1.pt(-54, 92)], fill=GOLD)

def p_icon_ult_ready(d):
    d.polygon(star(C, C, 138, 54, 8), fill=GOLD, outline=INK, width=10)
    d.polygon(star(C, C, 84, 34, 4), fill=W)


ICONS = [
    ("status_burn", "#d84830", p_status_burn),
    ("status_poison", "#8a42b8", p_status_poison),
    ("status_paralyze", "#d6a422", p_status_paralyze),
    ("status_freeze", "#36a6d8", p_status_freeze),
    ("status_sleep", "#5868a8", p_status_sleep),
    ("status_break", "#b83648", p_status_break),
    ("weather_sunny", "#e89228", p_weather_sunny),
    ("weather_rain", "#3678c4", p_weather_rain),
    ("weather_snow", "#5cb8e2", p_weather_snow),
    ("weather_sandstorm", "#c48e44", p_weather_sandstorm),
    ("weather_fog", "#7c8ea0", p_weather_fog),
    ("weather_wind", "#3ea88e", p_weather_wind),
    ("time_day", "#4aa6e8", p_time_day),
    ("time_night", "#2c3468", p_time_night),
    ("tool_ride", "#b85c34", p_tool_ride),
    ("tool_surf", "#2886c8", p_tool_surf),
    ("tool_climb", "#7a6852", p_tool_climb),
    ("tool_glide", "#38a6d0", p_tool_glide),
    ("badge_meadow", "#3ca254", make_badge_drawer(6, (104, 224, 128, 255))),
    ("badge_harbor", "#2c7ec8", make_badge_drawer(8, (96, 198, 255, 255))),
    ("badge_volcano", "#d64830", make_badge_drawer(5, (255, 134, 88, 255))),
    ("badge_snow", "#4cb8e6", make_badge_drawer(6, (176, 242, 255, 255))),
    ("badge_desert", "#c89036", make_badge_drawer(4, (248, 212, 118, 255))),
    ("badge_bamboo", "#2e7e56", make_badge_drawer(8, (124, 224, 168, 255))),
    ("badge_crystal", "#784ce0", make_badge_drawer(6, (194, 148, 255, 255))),
    ("badge_sky", "#3a88e0", make_badge_drawer(7, (148, 222, 255, 255))),
    ("item_elixir", "#b83c92", p_item_elixir),
    ("item_great_capsule", "#2c82d0", p_item_capsule_tier((84, 196, 255, 255), GOLD)),
    ("item_ultra_capsule", "#3a384c", p_item_capsule_tier((248, 206, 68, 255), (236, 72, 92, 255))),
    ("item_crystal_shard", "#4e62c8", p_item_crystal_shard),
    ("icon_tag_swap", "#2e8c7a", p_icon_tag_swap),
    ("icon_ult_ready", "#d6442c", p_icon_ult_ready),
]


def main():
    imgs = [(name, draw_icon(name, col, fn)) for name, col, fn in ICONS]
    cols = 8
    rows = (len(imgs) + cols - 1) // cols
    cw, ch = 152, 174
    sheet = Image.new("RGB", (cols * cw, 44 + rows * ch), (238, 242, 248))
    d = ImageDraw.Draw(sheet)
    d.text((12, 12), f"P4 Wave 1 — 32 Extended UI Icons (Status / Weather / Tools / Badges / HUD)", fill=(25, 28, 36))
    for i, (name, im) in enumerate(imgs):
        r, c = i // cols, i % cols
        ox, oy = c * cw, 44 + r * ch
        sheet.paste(im, (ox + 12, oy + 4), im)
        d.text((ox + 6, oy + 138), name[:18], fill=(32, 36, 48))
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    sheet.save(PREVIEW_PNG, "PNG", optimize=True)
    print(f"DONE: {len(imgs)} UI icons -> {OUT_DIR}, preview -> {PREVIEW_PNG}")


if __name__ == "__main__":
    main()
