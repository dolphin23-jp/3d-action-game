#!/usr/bin/env python3
"""
三面図の 色を、できあがった モデル（.glb）へ 写しなおす。形・UV・骨は 変えず、テクスチャだけを 作りなおす。

はじめの 写し方（finish.py）は、正面・横・後ろの 絵を「面の 向き」だけで まぜて いた。その ため、
  - 手前の 部位の 色が、かくれて いる 奥の 面まで 突きぬけて 写る（腕の 線が 胴に 出る、など）
  - 正面と 横の 絵が ずれた まま まざり、目や もようが 二重に なる
  - 絵の 輪郭線が、ふちの 面に 引きのばされて 黒い すじに なる
  - 絵が 小さい（1 体 330 画素ほど）まま 写るので、近くで ぼやける
この 道具は、
  1. 絵を 3 倍に 大きく してから 使う
  2. 絵と 形の りんかくを 重ねて、位置と 大きさを 合わせなおす（図ごと）
  3. 図ごとに 奥行きを 調べ、その 図から 見えて いる 面だけに 写す
  4. ななめに 見える 面（約 60 度より 寝た 面）には 写さない。写せなかった 面は、近くの 写せた 面の 色で うめる
  5. 正面の 絵を 優先し、まざる 幅を せまく する。頭は、ななめの 面まで 正面の 絵を 使う（目が 二重に ならない）
  6. 細い 線は、線の 少ない 絵では 顔だけに 残す。線で 形を 見せる 絵（よろい・羽 など）では、りんかく・段差の 所だけ 消す
  7. うすい 板（葉・羽）は 面の 向きで 判断し、あとから 付けた 部位（テクスチャの 色見本を 指す 三角形）は 元の 色を 残す

  python3 tools/gen3d/rebake.py public/models/monster/hiitachi.glb            # 絵は art/concept/<id>/<id>_turnaround.png
  python3 tools/gen3d/rebake.py --out /tmp/x public/models/monster/*.glb     # 書きかえずに、別の 場所へ 出す

numpy・Pillow・scipy が 要る（Blender は 要らない）。同じ 入力からは 同じ 結果に なる。
"""
import argparse
import io
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
from scipy import signal
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'art'))
from pad_textures import accessor, fill, read_glb, write_glb  # noqa: E402

UPSCALE = 3
CANVAS = 960          # 図を 写す 作業用の 絵の、体の 長い 辺の 画素
MARGIN = 24
LINE_HEAVY = 0.115     # 細い 線が これより 多い 絵は「線で 形を 見せる 絵」と みなす
# 図：u = 絵の 右に あたる 向き、d = カメラの ある 向き（モデルは Y が 上、+Z が 正面）
VIEWS = {
    'front': {'u': (1, 0, 0), 'd': (0, 0, 1), 'img': 'front', 'pri': 3.0},
    'back': {'u': (-1, 0, 0), 'd': (0, 0, -1), 'img': 'back', 'pri': 1.5},
    'left': {'u': (0, 0, -1), 'd': (1, 0, 0), 'img': 'left', 'pri': 1.0},
    'right': {'u': (0, 0, -1), 'd': (-1, 0, 0), 'img': 'left', 'pri': 1.0},   # 横の 絵は、反対がわにも 使う
}


def split_views(path):
    """三面図を 正面・横・後ろに 切り分ける（prep.py と 同じ 考え方。大きさは 元の まま）"""
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.int16)
    bg = np.median(a[:8].reshape(-1, 3), axis=0)
    fg = np.abs(a - bg).max(axis=2) > 22
    fg = ndi.binary_fill_holes(ndi.binary_closing(fg, iterations=2))
    lab, n = ndi.label(fg)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:8] if sizes[i] > 0.002 * fg.size]
    objs = ndi.find_objects(lab)
    boxes = sorted(((objs[k - 1], k) for k in keep), key=lambda b: -sizes[b[1] - 1])
    main = sorted(boxes[:3], key=lambda b: b[0][1].start)
    if len(main) < 3:
        raise ValueError('三面図から 3 つの 図を 見つけられない')
    groups = [[b] for b in main]
    for b in boxes[3:]:
        cx = (b[0][1].start + b[0][1].stop) / 2
        j = int(np.argmin([abs(cx - (m[0][1].start + m[0][1].stop) / 2) for m in main]))
        groups[j].append(b)
    out = {}
    for tag, g in zip(('front', 'left', 'back'), groups):
        mask = np.isin(lab, [b[1] for b in g])
        ys, xs = np.where(mask)
        p = 6
        y0, y1, x0, x1 = max(0, ys.min() - p), min(a.shape[0], ys.max() + 1 + p), max(0, xs.min() - p), min(a.shape[1], xs.max() + 1 + p)
        rgb = Image.fromarray(np.asarray(im)[y0:y1, x0:x1])
        al = Image.fromarray((mask[y0:y1, x0:x1] * 255).astype(np.uint8))
        size = (rgb.width * UPSCALE, rgb.height * UPSCALE)
        rgb = rgb.resize(size, Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.5, percent=90, threshold=2))
        al = al.resize(size, Image.BICUBIC)
        out[tag] = (np.asarray(rgb).astype(np.float32), np.asarray(al) > 127)
    return out


def line_density(rgb, alpha):
    """絵の 中で、細い 線が しめる 割合（ふちの 線は 数えない）"""
    ys = np.where(alpha)[0]
    hpx = max(1, ys.max() - ys.min())
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    r = max(5, int(hpx * 0.022))
    inner = ndi.binary_erosion(alpha, iterations=max(3, int(hpx * 0.02)))
    line = ((ndi.grey_closing(lum, size=(r, r)) - lum) > 34) & inner
    return line.sum() / max(1, inner.sum())


def raster(xy, tris, w, h, z=None, pad=0.0):
    """三角形を 画素へ。画素ごとの 三角形の 番号と 重心座標（と、z が あれば 手前の 奥行き）を 返す"""
    tid = np.full((h, w), -1, np.int32)
    bary = np.zeros((h, w, 3), np.float32)
    zb = np.full((h, w), -np.inf, np.float32) if z is not None else None
    tri_xy = xy[tris]
    lo = np.floor(tri_xy.min(axis=1)).astype(int) - 1
    hi = np.ceil(tri_xy.max(axis=1)).astype(int) + 1
    for t in range(len(tris)):
        x0, y0 = max(lo[t, 0], 0), max(lo[t, 1], 0)
        x1, y1 = min(hi[t, 0], w - 1), min(hi[t, 1], h - 1)
        if x1 < x0 or y1 < y0:
            continue
        a, b, c = tri_xy[t]
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        w0 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        w1 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        w2 = 1 - w0 - w1
        inside = (w0 >= -pad) & (w1 >= -pad) & (w2 >= -pad)
        if z is not None:
            zz = w0 * z[tris[t, 0]] + w1 * z[tris[t, 1]] + w2 * z[tris[t, 2]]
            sub = zb[y0:y1 + 1, x0:x1 + 1]
            inside &= zz > sub
            sub[inside] = zz[inside]
        if not inside.any():
            continue
        tid[y0:y1 + 1, x0:x1 + 1][inside] = t
        bary[y0:y1 + 1, x0:x1 + 1][inside] = np.stack([w0, w1, w2], -1)[inside]
    return tid, bary, zb


def best_fit(mesh_mask, img_mask, s0):
    """絵の りんかくを、形の りんかくに いちばん 重なる 大きさ・位置へ 合わせる。返す 値：(倍率, tx, ty)（作業用の 絵 = 倍率 × 絵 + t）"""
    f = 5                                                    # 粗く して 探す
    mm = mesh_mask[::f, ::f].astype(np.float32)
    best = (-1.0, s0, 0.0, 0.0)
    my, mx = np.where(mesh_mask)
    for ds in (0.9, 0.93, 0.96, 0.98, 1.0, 1.02, 1.04, 1.07, 1.1):
        s = s0 * ds
        hh, ww = mm.shape
        # 絵を 倍率 s で 作業用の 絵の 大きさへ（左上を そろえる）。そのあと ずらして 重なりを 見る
        yy, xx = np.mgrid[0:hh, 0:ww]
        src = ndi.map_coordinates(img_mask.astype(np.float32), [(yy * f + f / 2) / s, (xx * f + f / 2) / s], order=1, cval=0)
        src = (src > 0.5).astype(np.float32)
        if src.sum() < 10:
            continue
        inter = signal.fftconvolve(mm, src[::-1, ::-1], mode='full')      # ずらし (dy, dx) ごとの 重なり
        union = mm.sum() + src.sum() - inter
        iou = inter / np.maximum(union, 1)
        k = np.unravel_index(np.argmax(iou), iou.shape)
        if iou[k] > best[0]:
            best = (float(iou[k]), s, float((k[1] - (ww - 1)) * f), float((k[0] - (hh - 1)) * f))
    return best


def prepare_view(rgb, alpha, cam, verts, tris, k, origin, size, face_w, keep_lines):
    """1 つの 図を、形に 合わせた 作業用の 絵に する。返す 値：色、見えて いる 奥行き、色の 確かさ"""
    w, h = size
    u = np.array(cam['u'], np.float64)
    d = np.array(cam['d'], np.float64)
    xy = np.stack([(verts @ u - origin[0]) * k + MARGIN, (origin[1] - verts[:, 1]) * k + MARGIN], 1)
    depth = verts @ d
    tid, bary, zb = raster(xy, tris, w, h, z=depth)
    sil = np.isfinite(zb)
    ys, xs = np.where(alpha)
    s0 = (np.where(sil)[0].max() - np.where(sil)[0].min() + 1) / (ys.max() - ys.min() + 1)
    iou, s, tx, ty = best_fit(sil, alpha, s0)
    yy, xx = np.mgrid[0:h, 0:w]
    coords = [(yy + 0.5 - ty) / s - 0.5, (xx + 0.5 - tx) / s - 0.5]
    img = np.stack([ndi.map_coordinates(rgb[..., c], coords, order=1, mode='nearest') for c in range(3)], -1)
    al = ndi.map_coordinates(alpha.astype(np.float32), coords, order=1, cval=0) > 0.5

    hpx = max(1, np.where(sil)[0].max() - np.where(sil)[0].min())
    lum = img @ np.array([0.299, 0.587, 0.114], np.float32)
    # 細くて 暗い 所 ＝ 線。太い 暗い 所（瞳・鼻）は 線に しない
    r = max(5, int(hpx * 0.022))
    closed = ndi.grey_closing(lum, size=(r, r))
    line = ((closed - lum) > 34) & al
    line = ndi.binary_dilation(line, iterations=2)
    # 形の りんかく・段差
    zf = np.where(sil, zb, zb[sil].min() - 1.0)
    step = (ndi.maximum_filter(zf, 3) - ndi.minimum_filter(zf, 3)) > 0.035 * hpx / k
    near_step = ndi.binary_dilation(step, iterations=max(3, int(hpx * 0.02)))
    ring = al & ~ndi.binary_erosion(al, iterations=max(3, int(hpx * 0.012)))     # 絵の ふちの 線
    # 顔（頭の 骨に 付いた 面を、正面から 見た 所）の 線だけ 残す
    face = np.zeros((h, w), bool)
    if face_w is not None:
        hit = tid >= 0
        face[hit] = (bary[hit] * face_w[tris[tid[hit]]]).sum(axis=1) > 0.5
        face = ndi.binary_erosion(face, iterations=max(2, int(hpx * 0.008)))
    bad = ~al | ring | (line & near_step) if keep_lines else ~al | ring | (line & (near_step | ~face))
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    img = img[idx[0], idx[1]]
    # 絵の 外へ はみ出た 所ほど、色は 当てに ならない
    out_dist = ndi.distance_transform_edt(~al)
    conf = np.clip(1.0 - out_dist / (0.05 * hpx), 0.05, 1.0).astype(np.float32)
    if os.environ.get('REBAKE_DEBUG'):
        # 確かめ用：合わせた 絵に、形の りんかく（赤）を 重ねて 出す
        dbg = img.copy()
        dbg[~al] = dbg[~al] * 0.4 + 150
        edge = sil ^ ndi.binary_erosion(sil, iterations=2)
        dbg[edge] = (255, 0, 0)
        Image.fromarray(np.clip(dbg, 0, 255).astype(np.uint8)).save(os.path.join(os.environ['REBAKE_DEBUG'], f"{os.environ.get('REBAKE_ID', 'x')}_{'_'.join(str(int(v)) for v in cam['d'])}.png"))
    return {'img': img, 'zb': ndi.maximum_filter(zb, 5), 'conf': conf, 'u': u, 'd': d, 'iou': iou, 'scale': s, 'lines': float((line & al).sum() / max(1, al.sum()))}


def bilinear(img, x, y):
    h, w = img.shape[:2]
    x = np.clip(x - 0.5, 0, w - 1.001)
    y = np.clip(y - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy


def rebake(glb_path, art_path, out_path, lines='auto'):
    j, b = read_glb(glb_path)
    views = [bytes(b[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in j['bufferViews']]
    prim = j['meshes'][0]['primitives'][0]
    if len(j['meshes']) != 1 or len(j['meshes'][0]['primitives']) != 1:
        raise ValueError('メッシュが 1 つの モデルだけ 扱える')
    verts = accessor(j, b, prim['attributes']['POSITION'])
    norms = accessor(j, b, prim['attributes']['NORMAL'])
    uv = accessor(j, b, prim['attributes']['TEXCOORD_0'])
    tris = accessor(j, b, prim['indices']).astype(np.int64).reshape(-1, 3)
    mat = j['materials'][prim['material']]
    image_index = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
    old = Image.open(io.BytesIO(views[j['images'][image_index]['bufferView']]))
    tex_w, tex_h = old.size

    # あとから 付けた 部位（コードで 造形した 葉・羽 など）は、テクスチャの すみの 色見本を 指して いる。
    # 面の 大きさに くらべて テクスチャの 上で ごく 小さい 三角形が それ。そこは 元の 色を 残し、写しなおさない
    uvp = uv * [tex_w, tex_h]
    e1, e2 = uvp[tris[:, 1]] - uvp[tris[:, 0]], uvp[tris[:, 2]] - uvp[tris[:, 0]]
    uv_area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    area = np.linalg.norm(np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]]), axis=1) / 2
    density = uv_area / np.maximum(area, 1e-12)
    swatch = density < 0.05 * np.median(density)
    all_tris = tris

    # 1) テクスチャの 画素ごとの 位置と 向き（写しなおす 三角形だけ）
    tris = tris[~swatch]
    tid, bary, _ = raster(uvp, tris, tex_w, tex_h, pad=0.02)
    cov = tid >= 0
    # 色見本の まわり（±20 画素）は、元の 色の まま 残す
    keep_cov = np.zeros((tex_h, tex_w), bool)
    for x, y in np.unique(np.floor(uvp[all_tris[swatch]].reshape(-1, 2)).astype(int), axis=0):
        keep_cov[max(0, y - 20):y + 21, max(0, x - 20):x + 21] = True
    keep_cov &= ~cov
    tt = tris[tid[cov]]
    wgt = bary[cov].astype(np.float64)
    pos = np.einsum('nk,nkc->nc', wgt, verts[tt])
    nrm = np.einsum('nk,nkc->nc', wgt, norms[tt])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
    # うすい 板（葉・羽）は、頂点の 向きが 当てに ならない（板の 面に 沿って しまう）。面の 向きと 大きく ちがう 所は、面の 向きを 使う
    fn = np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]])
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    fnt = fn[tid[cov]]
    off = (nrm * fnt).sum(axis=1) < 0.5
    nrm[off] = fnt[off]

    # 顔の 線を 残す ための、頭の 骨の 重み（頭の 骨が ない モデルは、全体を 顔と みなす）
    head_w = np.ones(len(verts))
    has_head = False
    if 'JOINTS_0' in prim['attributes'] and j.get('skins'):
        names = [j['nodes'][n].get('name', '') for n in j['skins'][0]['joints']]
        if 'head' in names:
            jn = accessor(j, b, prim['attributes']['JOINTS_0']).astype(int)
            jw = accessor(j, b, prim['attributes']['WEIGHTS_0'])
            head_w = (jw * (jn == names.index('head'))).sum(axis=1)
            has_head = True
    # 顔は 正面の 絵で 決まる。頭の 面は、ななめでも 正面の 絵を 優先する（横の 絵の 目と まざって 二重に なるのを ふせぐ）
    face_k = np.einsum('nk,nk->n', wgt, head_w[tt]) if has_head else np.zeros(len(pos))

    # 2) 図ごとの 下ごしらえ
    art = split_views(art_path)
    # 線の 多い 絵（よろい・羽・石の ひび など、線で 形を 見せて いる 絵）は、線を 残す。線の 少ない 絵は、顔だけに 残す
    density = float(np.mean([line_density(*art[t]) for t in ('front', 'left', 'back')]))
    keep_lines = lines == 'keep' or (lines == 'auto' and density > LINE_HEAVY)
    ext = verts.max(axis=0) - verts.min(axis=0)
    k = CANVAS / max(ext[1], ext[0], ext[2])
    eps = 0.02 * ext[1]
    acc = np.zeros((len(pos), 3), np.float64)
    wsum = np.zeros(len(pos), np.float64)
    seen = np.zeros(len(pos), bool)
    info = []
    cache = {}
    for name, cam in VIEWS.items():
        u = np.array(cam['u'], np.float64)
        origin = ((verts @ u).min(), verts[:, 1].max())
        size = (int(((verts @ u).max() - origin[0]) * k) + MARGIN * 2 + 1, int(ext[1] * k) + MARGIN * 2 + 1)
        rgb, alpha = art[cam['img']]
        v = prepare_view(rgb, alpha, cam, verts, all_tris, k, origin, size, head_w if name == 'front' else None, keep_lines)
        cache[name] = v
        info.append(f"{name} {v['iou']:.2f}")
        x = (pos @ u - origin[0]) * k + MARGIN
        y = (origin[1] - pos[:, 1]) * k + MARGIN
        xi = np.clip(x.astype(int), 0, size[0] - 1)
        yi = np.clip(y.astype(int), 0, size[1] - 1)
        facing = nrm @ v['d']
        vis = (pos @ v['d']) >= v['zb'][yi, xi] - eps
        conf = v['conf'][yi, xi]
        # ななめに 見える 面は、絵が 引きのばされる。正面に 近い 面ほど 信用する
        fk = face_k if name == 'front' else 0.0
        q = np.where(vis, np.clip((facing - (0.35 - 0.17 * fk)) / 0.25, 0, 1), 0) * conf
        wv = (np.maximum(facing, 0) ** 4 * cam['pri'] * (1 + 12 * fk) * q + 1e-9 * np.maximum(facing, 0)) ** 2    # 2 乗：まざる 幅を せまく する
        acc += bilinear(v['img'], x, y) * wv[:, None]
        wsum += wv
        seen |= q > 0.5
    col = acc / np.maximum(wsum, 1e-12)[:, None]

    # 3) どの 図からも よく 見えない 面は、近くの 見えて いる 面の 色で うめる
    if (~seen).any() and seen.any():
        src_pos, src_col = pos[seen], col[seen]
        if len(src_pos) > 250000:
            pick = np.linspace(0, len(src_pos) - 1, 250000).astype(int)
            src_pos, src_col = src_pos[pick], src_col[pick]
        dist, near = cKDTree(src_pos).query(pos[~seen], k=8)
        wn = 1.0 / (dist + 0.004 * ext[1]) ** 2
        col[~seen] = (src_col[near] * wn[..., None]).sum(axis=1) / wn.sum(axis=1, keepdims=True)

    tex = np.asarray(old.convert('RGB')).astype(np.float64)
    tex[cov] = col
    out = fill(tex, cov | keep_cov)
    buf = io.BytesIO()
    Image.fromarray(out, 'RGB').save(buf, 'PNG', optimize=True)
    views[j['images'][image_index]['bufferView']] = buf.getvalue()
    j['images'][image_index]['mimeType'] = 'image/png'
    write_glb(out_path, j, views)
    extra = f"色見本の 三角形 {int(swatch.sum())}、" if swatch.any() else ''
    return f"{os.path.basename(glb_path)}: {extra}線 {density * 100:.1f}%（{'残す' if keep_lines else '顔だけ'}）、重なり {' / '.join(info)}、見えない 面 {100 * (~seen).mean():.0f}%、{os.path.getsize(out_path) // 1024} KB"


def main():
    ap = argparse.ArgumentParser(description='三面図の 色を モデルへ 写しなおす')
    ap.add_argument('glb', nargs='+')
    ap.add_argument('--art', help='三面図（1 つの モデルの とき。省くと art/concept/<id>/<id>_turnaround.png）')
    ap.add_argument('--lines', choices=('auto', 'face', 'keep'), default='auto', help='細い 線の 扱い（auto：絵の 線の 多さで 決める）')
    ap.add_argument('--out', help='出す 先の フォルダ（省くと、その 場で 書きかえる）')
    a = ap.parse_args()
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
    bad = 0
    for path in a.glb:
        mid = os.path.splitext(os.path.basename(path))[0]
        art = a.art or os.path.join(root, 'art', 'concept', mid, f'{mid}_turnaround.png')
        if not os.path.exists(art):
            print(f'－ {mid}: 三面図が ない（{os.path.relpath(art, root)}）')
            continue
        out = os.path.join(a.out, os.path.basename(path)) if a.out else path
        try:
            print('○', rebake(path, art, out, a.lines), flush=True)
        except Exception as e:  # noqa: BLE001
            print(f'× {mid}: {e}', flush=True)
            bad += 1
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
