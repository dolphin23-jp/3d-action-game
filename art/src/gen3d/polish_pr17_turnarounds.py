"""
PR #17 引き継ぎ：
  1. hibanagiri_turnaround.png の背面図パネルを左右反転し、しっぽ位置を 3D モデル・正面図（+X 左側）と一致させる
  2. hokuchi_turnaround.png 背面首元の 2D 浮遊炎をオレンジ毛色で完全除去（炎は partfx.ts で描画）
  3. pachahashi.glb / kamakko.glb のリベイク後、頭頂ドーム（normal.y > 0.65）に残った輪郭暗線・白テカリだけを
     UV テクスチャ上で地色に整える（三面図の目やコンセプト絵には一切触らない）

実行方法（リポジトリ直下から）:
  . /home/antigravity/gen3d/venv/bin/activate
  python3 art/src/gen3d/polish_pr17_turnarounds.py --turnarounds
  # finish_highdef + rebake の後に:
  python3 art/src/gen3d/polish_pr17_turnarounds.py --crowns
"""

import argparse
import io
import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO, "tools", "art"))
from pad_textures import accessor, read_glb, write_glb  # noqa: E402


def find_3_panels(arr):
    bg = np.median(arr[:10].reshape(-1, 3), axis=0)
    fg = np.abs(arr.astype(np.int16) - bg).max(axis=2) > 22
    fg = ndi.binary_fill_holes(ndi.binary_closing(fg, iterations=2))
    lab, n = ndi.label(fg)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:10] if sizes[i] > 0.0015 * fg.size]
    objs = ndi.find_objects(lab)
    boxes = sorted(((objs[k - 1], k) for k in keep), key=lambda b: -sizes[b[1] - 1])
    main = sorted(boxes[:3], key=lambda b: b[0][1].start)
    groups = [[b] for b in main]
    for b in boxes[3:]:
        cx = 0.5 * (b[0][1].start + b[0][1].stop)
        j = int(np.argmin([abs(cx - 0.5 * (m[0][1].start + m[0][1].stop)) for m in main]))
        groups[j].append(b)
    panels = []
    for g in groups:
        m = np.isin(lab, [b[1] for b in g])
        ys, xs = np.where(m)
        panels.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, m))
    return panels, bg


def fix_hibanagiri():
    path = os.path.join(REPO, "art/concept/hibanagiri/hibanagiri_turnaround.png")
    arr = np.array(Image.open(path).convert("RGB"))
    panels, _ = find_3_panels(arr)
    x0, y0, x1, y1, m = panels[2]
    _, upper_xs = np.where(m[y0:y0 + (y1 - y0) // 2, x0:x1])
    torso_cx = x0 + float(np.median(upper_xs))
    _, lower_xs = np.where(m[y0 + (y1 - y0) // 2:y1, x0:x1])
    lower_xs = lower_xs + x0
    right_ext = float(lower_xs.max()) - torso_cx
    left_ext = torso_cx - float(lower_xs.min())
    if right_ext > left_ext + 20:
        pad = 12
        bx0, by0 = max(0, x0 - pad), max(0, y0 - pad)
        bx1, by1 = min(arr.shape[1], x1 + pad), min(arr.shape[0], y1 + pad)
        arr[by0:by1, bx0:bx1] = arr[by0:by1, bx0:bx1][:, ::-1]
        Image.fromarray(arr).save(path, "PNG", optimize=True)
        print(f"[HIBANAGIRI] Flipped back panel horizontally")
    else:
        print(f"[HIBANAGIRI] Back panel already aligned")


def fix_hokuchi():
    path = os.path.join(REPO, "art/concept/hokuchi/hokuchi_turnaround.png")
    arr = np.array(Image.open(path).convert("RGB"))
    panels, _ = find_3_panels(arr)
    x0, y0, x1, y1, m = panels[2]
    w, h = x1 - x0, y1 - y0
    rx0, rx1 = x0 + int(w * 0.34), x0 + int(w * 0.66)
    ry0, ry1 = y0 + int(h * 0.30), y0 + int(h * 0.56)
    sub = arr[ry0:ry1, rx0:rx1].astype(np.float32)
    sub_m = m[ry0:ry1, rx0:rx1]
    fur_patch = arr[y0 + int(h * 0.16):y0 + int(h * 0.28), x0 + int(w * 0.38):x0 + int(w * 0.62)]
    fur_rgb = np.median(fur_patch.reshape(-1, 3), axis=0)
    r, g, b = sub[..., 0], sub[..., 1], sub[..., 2]
    flame_core = sub_m & (r > 210) & (g > 155) & (b < 140)
    if flame_core.sum() > 20:
        # Protect white tail tip below (strictly white pixels + their immediate dark border)
        white_tail = sub_m & (r > 220) & (g > 210) & (b > 200)
        white_guard = ndi.binary_dilation(white_tail, iterations=5)
        # Grow generously from yellow flame core so orange-red flame border is 100% swallowed too
        replace = ndi.binary_dilation(flame_core, iterations=18) & sub_m & ~white_guard
        replace = ndi.binary_fill_holes(replace) & ~white_guard
        alpha = np.clip(ndi.gaussian_filter(replace.astype(np.float32), sigma=1.8) * 1.6, 0.0, 1.0)
        blended = sub * (1.0 - alpha[..., None]) + fur_rgb[None, None, :] * alpha[..., None]
        arr[ry0:ry1, rx0:rx1] = np.clip(np.round(blended), 0, 255).astype(np.uint8)
        Image.fromarray(arr).save(path, "PNG", optimize=True)
        print(f"[HOKUCHI] Cleaned 2D back-neck flame ({int(replace.sum())} px) with fur={fur_rgb.round().astype(int).tolist()}")
    else:
        print("[HOKUCHI] Back-neck flame already clean")


def clean_glb_crown(glb_path, y_min_frac, norm_y_min, bad_fn, fill_rgb, tag):
    """指定 GLB の頭頂部（y >= y_min_frac * H かつ normal.y >= norm_y_min）の UV 画素のうち、
    bad_fn(rgb) に該当する暗線・白テカリだけを滑らかに fill_rgb へ整える。"""
    j, b = read_glb(glb_path)
    views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]
    prim = j["meshes"][0]["primitives"][0]
    verts = accessor(j, b, prim["attributes"]["POSITION"])
    norms = accessor(j, b, prim["attributes"]["NORMAL"])
    uv = accessor(j, b, prim["attributes"]["TEXCOORD_0"])
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)

    mat = j["materials"][prim["material"]]
    img_idx = j["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    bv_idx = j["images"][img_idx]["bufferView"]
    tex_im = Image.open(io.BytesIO(views[bv_idx])).convert("RGB")
    tex = np.array(tex_im, dtype=np.float32)
    tw, th = tex_im.size

    ymax = float(verts[:, 1].max())
    y_cut = ymax * y_min_frac
    # Find UV pixels covered by crown triangles
    crown_mask = np.zeros((th, tw), dtype=bool)
    for t in tris:
        vs = verts[t]
        ns = norms[t]
        if vs[:, 1].mean() < y_cut or ns[:, 1].mean() < norm_y_min:
            continue
        uvs = uv[t]
        xs = np.clip(uvs[:, 0] * (tw - 1), 0, tw - 1)
        ys = np.clip(uvs[:, 1] * (th - 1), 0, th - 1)
        x0, x1 = max(0, int(np.floor(xs.min())) - 2), min(tw - 1, int(np.ceil(xs.max())) + 2)
        y0, y1 = max(0, int(np.floor(ys.min())) - 2), min(th - 1, int(np.ceil(ys.max())) + 2)
        crown_mask[y0:y1 + 1, x0:x1 + 1] = True

    bad = crown_mask & bad_fn(tex)
    bad = ndi.binary_dilation(bad, iterations=2) & ndi.binary_dilation(crown_mask, iterations=2)
    if bad.sum() > 0:
        fill = np.array(fill_rgb, dtype=np.float32)
        alpha = np.clip(ndi.gaussian_filter(bad.astype(np.float32), sigma=1.2) * 1.5, 0.0, 1.0)
        tex = tex * (1.0 - alpha[..., None]) + fill[None, None, :] * alpha[..., None]
        out_im = Image.fromarray(np.clip(np.round(tex), 0, 255).astype(np.uint8), mode="RGB")
        buf = io.BytesIO()
        out_im.save(buf, "PNG", optimize=True)
        views[bv_idx] = buf.getvalue()
        write_glb(glb_path, j, views)
        print(f"[{tag}] Cleaned crown texels: {int(bad.sum())} px -> {fill_rgb}")
    else:
        print(f"[{tag}] Crown already clean")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--turnarounds", action="store_true")
    ap.add_argument("--crowns", action="store_true")
    args = ap.parse_args()
    if args.turnarounds:
        fix_hibanagiri()
        fix_hokuchi()
    if args.crowns:
        # pachahashi: remove dark navy crown outline cap (lum < 130 on top dome)
        clean_glb_crown(
            os.path.join(REPO, "public/models/monster/pachahashi.glb"),
            y_min_frac=0.76, norm_y_min=0.55,
            bad_fn=lambda rgb: (rgb @ np.array([0.299, 0.587, 0.114])) < 145,
            fill_rgb=(135, 203, 244),
            tag="PACHAHASHI",
        )
        # kamakko: remove dark outline & bright white specular highlight on green crown (strictly y in [0.76, 0.90], away from antennae)
        clean_glb_crown(
            os.path.join(REPO, "public/models/monster/kamakko.glb"),
            y_min_frac=0.74, norm_y_min=0.60,
            bad_fn=lambda rgb: (
                ((rgb @ np.array([0.299, 0.587, 0.114])) < 105) |
                ((rgb[..., 0] > 165) & (rgb[..., 1] > 210) & (rgb[..., 2] > 140))
            ),
            fill_rgb=(122, 211, 77),
            tag="KAMAKKO",
        )


if __name__ == "__main__":
    main()
