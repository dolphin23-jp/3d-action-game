"""
前作未着手モンスター 8 種（portrait_set2）の顔の絵（256×256 透過 PNG）を三面図から切り出し・整形するスクリプト。

実行方法（リポジトリ直下から）:
  python3 art/src/portrait_set2/build_portraits2.py

仕様:
  - 出力先: public/textures/portrait/<id>.png（新規 8 種）
  - 確認用プレビュー: art/src/portrait_set2/portrait_set2_preview.png
  - サイズ: 256×256 RGBA PNG、背景透明、上下左右に約 8% の余白
  - 透過処理: 外周からの BFS 塗りつぶし＋エッジ色抜き（体の白やクリーム色を抜かず、背景の灰色のふちも残さない）
"""

from collections import deque
import os
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "textures", "portrait")
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), "portrait_set2_preview.png")

# (id, front_x_max, crop_bottom_frac, crop_x_pad_sym, fade_bottom_frac)
MONSTER_CONFIGS = [
    ("ponha",       585, 0.62, True,  0.14),
    ("oobake",      625, 0.62, True,  0.14),
    ("hokuchi",     568, 0.58, True,  0.14),
    ("hibanagiri",  545, 0.56, True,  0.14),
    ("pachahashi",  706, 0.66, True,  0.14),
    ("narukamo",    548, 0.58, True,  0.14),
    ("nishikimori", 660, 0.60, True,  0.14),
    ("urinbo",      669, 1.00, False, 0.00),
]

OUT_SIZE = 256
MARGIN_FRAC = 0.08


def estimate_bg_rgb(im_rgb):
    w, h = im_rgb.size
    px = im_rgb.load()
    rs, gs, bs = [], [], []
    for sx, sy in ((4, 4), (w - 5, 4), (4, h - 5), (w - 5, h - 5), (w // 2, 4), (4, h // 2)):
        r, g, b = px[sx, sy]
        rs.append(r)
        gs.append(g)
        bs.append(b)
    rs.sort()
    gs.sort()
    bs.sort()
    m = len(rs) // 2
    return rs[m], gs[m], bs[m]


def remove_bg_exterior_bfs(im_rgb, tol_bg=28, max_chroma=24):
    w, h = im_rgb.size
    br, bg, bb = estimate_bg_rgb(im_rgb)
    src = im_rgb.load()

    is_bg = bytearray(w * h)
    q = deque()

    def try_seed(x, y):
        idx = y * w + x
        if is_bg[idx]:
            return
        r, g, b = src[x, y]
        diff = max(abs(r - br), abs(g - bg), abs(b - bb))
        chroma = max(r, g, b) - min(r, g, b)
        if diff <= tol_bg and chroma <= max_chroma:
            is_bg[idx] = 1
            q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        cx, cy = q.popleft()
        if cx > 0:
            try_seed(cx - 1, cy)
        if cx + 1 < w:
            try_seed(cx + 1, cy)
        if cy > 0:
            try_seed(cx, cy - 1)
        if cy + 1 < h:
            try_seed(cx, cy + 1)

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = out.load()

    border1 = set()
    for y in range(h):
        row = y * w
        for x in range(w):
            if is_bg[row + x]:
                continue
            r, g, b = src[x, y]
            dst[x, y] = (r, g, b, 255)
            adj = False
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                nrow = ny * w
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if 0 <= nx < w and is_bg[nrow + nx]:
                        adj = True
                        break
                if adj:
                    break
            if adj:
                border1.add((x, y))

    for x, y in border1:
        r, g, b = src[x, y]
        diff = max(abs(r - br), abs(g - bg), abs(b - bb))
        chroma = max(r, g, b) - min(r, g, b)
        if diff <= 110 and chroma <= 36:
            a_f = max(0.0, min(1.0, (diff - 14.0) / 96.0))
            if a_f < 0.08:
                dst[x, y] = (0, 0, 0, 0)
            else:
                denom = max(a_f, 0.35)
                nr = int(max(0, min(255, (r - (1.0 - a_f) * br) / denom)))
                ng = int(max(0, min(255, (g - (1.0 - a_f) * bg) / denom)))
                nb = int(max(0, min(255, (b - (1.0 - a_f) * bb) / denom)))
                dst[x, y] = (nr, ng, nb, int(round(a_f * 255)))

    for x, y in list(border1):
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not is_bg[ny * w + nx] and (nx, ny) not in border1:
                r, g, b, a = dst[nx, ny]
                if a == 255:
                    diff = max(abs(r - br), abs(g - bg), abs(b - bb))
                    chroma = max(r, g, b) - min(r, g, b)
                    if diff <= 52 and chroma <= 24:
                        a_f = max(0.0, min(1.0, (diff - 10.0) / 42.0))
                        if a_f < 0.15:
                            dst[nx, ny] = (0, 0, 0, 0)
                        else:
                            denom = max(a_f, 0.45)
                            nr = int(max(0, min(255, (r - (1.0 - a_f) * br) / denom)))
                            ng = int(max(0, min(255, (g - (1.0 - a_f) * bg) / denom)))
                            nb = int(max(0, min(255, (b - (1.0 - a_f) * bb) / denom)))
                            dst[nx, ny] = (nr, ng, nb, int(round(a_f * 255)))

    return out


def crop_and_frame_portrait(rgba, crop_bottom_frac, sym_x, fade_bottom_frac):
    alpha = rgba.getchannel("A")
    mask = alpha.point(lambda v: 255 if v >= 32 else 0)
    bbox = mask.getbbox()
    if not bbox:
        raise RuntimeError("Empty foreground after background removal!")
    x0, y0, x1, y1 = bbox
    fig_h = y1 - y0

    cut_y1 = y0 + int(round(fig_h * crop_bottom_frac))
    cut_y1 = min(y1, max(y0 + 16, cut_y1))
    sub = rgba.crop((x0, y0, x1, cut_y1)).copy()

    if fade_bottom_frac > 0.0 and crop_bottom_frac < 0.99:
        sw, sh = sub.size
        fade_h = max(8, int(round(sh * fade_bottom_frac)))
        spx = sub.load()
        for y in range(sh - fade_h, sh):
            t = (sh - 1 - y) / float(max(1, fade_h - 1))
            factor = t * t * (3.0 - 2.0 * t)
            for x in range(sw):
                r, g, b, a = spx[x, y]
                if a > 0:
                    spx[x, y] = (r, g, b, int(round(a * factor)))

    sub_mask = sub.getchannel("A").point(lambda v: 255 if v >= 24 else 0)
    sb = sub_mask.getbbox()
    if sb:
        sub = sub.crop(sb)

    inner = int(round(OUT_SIZE * (1.0 - 2.0 * MARGIN_FRAC)))
    sw, sh = sub.size
    scale = min(inner / float(sw), inner / float(sh))
    nw = max(1, int(round(sw * scale)))
    nh = max(1, int(round(sh * scale)))
    resized = sub.resize((nw, nh), Image.LANCZOS)

    canvas = Image.new("RGBA", (OUT_SIZE, OUT_SIZE), (0, 0, 0, 0))
    px = (OUT_SIZE - nw) // 2
    py = (OUT_SIZE - nh) // 2
    canvas.paste(resized, (px, py), resized)
    return canvas


def build_preview_sheet(portraits):
    cols = 4
    rows = 2
    cell = 280
    top_h = 44 + rows * cell
    bot_h = 44 + rows * 110
    total_w = cols * cell
    total_h = top_h + bot_h + 24

    sheet = Image.new("RGB", (total_w, total_h), (28, 32, 42))
    draw = ImageDraw.Draw(sheet)

    checker = Image.new("RGB", (OUT_SIZE, OUT_SIZE), (42, 68, 78))
    cd = ImageDraw.Draw(checker)
    sq = 16
    for y in range(0, OUT_SIZE, sq):
        for x in range(0, OUT_SIZE, sq):
            if ((x // sq) + (y // sq)) % 2 == 1:
                cd.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(56, 88, 98))

    draw.text((16, 12), "Portrait Set 2 (8 New Samplegame Monsters) — 256x256 RGBA on Checkerboard", fill=(240, 244, 248))
    for idx, (mid, im) in enumerate(portraits):
        cx = (idx % cols) * cell
        cy = 40 + (idx // cols) * cell
        tile = checker.copy().convert("RGBA")
        tile.alpha_composite(im)
        sheet.paste(tile.convert("RGB"), (cx + 12, cy + 20))
        m = int(round(OUT_SIZE * MARGIN_FRAC))
        draw.rectangle([cx + 12 + m, cy + 20 + m, cx + 12 + OUT_SIZE - m, cy + 20 + OUT_SIZE - m], outline=(140, 200, 210))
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
    for mid, x_split, bottom_frac, sym_x, fade_frac in MONSTER_CONFIGS:
        src_path = os.path.join(REPO_ROOT, "art", "concept", mid, f"{mid}_turnaround.png")
        im = Image.open(src_path).convert("RGB")
        front_slice = im.crop((0, 0, x_split, im.height))
        rgba = remove_bg_exterior_bfs(front_slice)
        portrait = crop_and_frame_portrait(rgba, bottom_frac, sym_x, fade_frac)
        out_path = os.path.join(OUT_DIR, f"{mid}.png")
        portrait.save(out_path, "PNG", optimize=True)
        kb = os.path.getsize(out_path) / 1024.0
        portraits.append((mid, portrait))
        print(f"[PORTRAIT] {mid:13s} -> {out_path} ({portrait.size}, {portrait.mode}, {kb:.1f}KB)")
    build_preview_sheet(portraits)


if __name__ == "__main__":
    main()
