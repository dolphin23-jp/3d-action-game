#!/usr/bin/env python3
"""
テクスチャの「島の すき間」を 埋める（納品された .glb の 仕上げ）。

絵から 作った モデルは、UV の 島が 細かく 分かれ、島の あいだが 黒い まま 納品される。
その まま 使うと、
  - 島の ふちで 黒が にじみ、体に 黒い 線が 出る
  - 小さく 映る とき（遠く）は、黒が まざって 全体が 暗く 汚れて 見える
ので、使って いない 画素を まわりの 色で 埋める（形・UV・絵の 中身は 変えない）。

  python3 tools/art/pad_textures.py public/models/monster/*.glb public/models/character/*.glb
  python3 tools/art/pad_textures.py --check public/models/monster/*.glb   # 書きかえずに、埋まって いない 物を 数える

何度 かけても 同じ 結果に なる。numpy と Pillow が 要る。
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    d = open(path, 'rb').read()
    if d[:4] != b'glTF':
        raise ValueError('glb では ない')
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    bo = 20 + jl
    bl = struct.unpack('<I', d[bo:bo + 4])[0]
    return j, d[bo + 8:bo + 8 + bl]


def write_glb(path, j, views):
    """views: bufferView ごとの 中身。並べ直して 書く"""
    parts, off = [], 0
    for i, data in enumerate(views):
        pad = (-off) % 4
        if pad:
            parts.append(b'\0' * pad)
            off += pad
        bv = j['bufferViews'][i]
        bv['byteOffset'] = off
        bv['byteLength'] = len(data)
        parts.append(data)
        off += len(data)
    binb = b''.join(parts)
    binb += b'\0' * ((-len(binb)) % 4)
    j['buffers'] = [{'byteLength': len(binb)}]
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    js += b' ' * ((-len(js)) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    with open(path, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(binb)) + b'BIN\0' + binb)


def accessor(j, b, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(COMP[a['componentType']])
    n = WIDTH[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride') or dt.itemsize * n
    if stride == dt.itemsize * n:
        arr = np.frombuffer(b, dt, a['count'] * n, off).reshape(a['count'], n)
    else:
        raw = np.frombuffer(b, np.uint8, stride * (a['count'] - 1) + dt.itemsize * n, off)
        arr = np.stack([np.frombuffer(raw[k * stride:k * stride + dt.itemsize * n].tobytes(), dt) for k in range(a['count'])])
    arr = arr.astype(np.float64)
    if a.get('normalized'):
        arr /= np.iinfo(dt).max
    return arr


def coverage(j, b, image_index, w, h):
    """その 絵を 使う 面の UV を 塗って、使って いる 画素の 地図を 作る"""
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    used = False
    for mesh in j.get('meshes', []):
        for p in mesh['primitives']:
            m = j['materials'][p['material']] if 'material' in p else None
            tex = (m or {}).get('pbrMetallicRoughness', {}).get('baseColorTexture')
            if not tex or j['textures'][tex['index']].get('source') != image_index:
                continue
            key = 'TEXCOORD_%d' % tex.get('texCoord', 0)
            if key not in p['attributes']:
                continue
            uv = accessor(j, b, p['attributes'][key])
            uv = uv - np.floor(uv.min(axis=0)) if uv.min() < 0 or uv.max() > 1.0001 else uv
            idx = accessor(j, b, p['indices']).astype(np.int64).ravel() if 'indices' in p else np.arange(len(uv))
            px = uv * [w, h]
            for t in range(0, len(idx) - 2, 3):
                a, c, e = px[idx[t]], px[idx[t + 1]], px[idx[t + 2]]
                draw.polygon([(a[0], a[1]), (c[0], c[1]), (e[0], e[1])], fill=255, outline=255)
            used = True
    return np.asarray(mask) > 0 if used else None


def box_sum(a):
    """3×3 の 合計（ふちは 0 あつかい）"""
    p = np.pad(a, [(1, 1), (1, 1)] + [(0, 0)] * (a.ndim - 2))
    h, w = a.shape[:2]
    out = np.zeros_like(a, dtype=np.float64)
    for dy in range(3):
        for dx in range(3):
            out += p[dy:dy + h, dx:dx + w]
    return out


def fill(rgb, valid):
    """使って いない 画素を 埋める：まず となりの 色を 数画素 のばし、残りは 粗い 絵から 引きのばす"""
    img = rgb.astype(np.float64)
    ok = valid.copy()
    for _ in range(12):
        if ok.all():
            break
        cnt = box_sum(ok.astype(np.float64))
        s = box_sum(img * ok[..., None])
        new = (~ok) & (cnt > 0)
        img[new] = s[new] / cnt[new][:, None]
        ok = ok | new
    if not ok.all():
        # 残り：半分ずつ 小さく した 絵（使って いる 画素だけの 平均）を 作り、大きい ほうへ もどす
        levels = [(img * ok[..., None], ok.astype(np.float64))]
        while levels[-1][0].shape[0] > 1 and levels[-1][0].shape[1] > 1:
            c, k = levels[-1]
            hh, ww = (c.shape[0] // 2) * 2, (c.shape[1] // 2) * 2
            c2 = c[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2, 3).sum(axis=(1, 3))
            k2 = k[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2).sum(axis=(1, 3))
            levels.append((c2, k2))
        c, k = levels[-1]
        cur = c / np.maximum(k, 1e-9)[..., None]
        for c, k in reversed(levels[:-1]):
            up = np.repeat(np.repeat(cur, 2, axis=0), 2, axis=1)
            full = np.zeros_like(c)
            full[:up.shape[0], :up.shape[1]] = up[:c.shape[0], :c.shape[1]]
            if up.shape[0] < c.shape[0]:
                full[up.shape[0]:] = full[up.shape[0] - 1:up.shape[0]]
            if up.shape[1] < c.shape[1]:
                full[:, up.shape[1]:] = full[:, up.shape[1] - 1:up.shape[1]]
            has = k > 0
            cur = np.where(has[..., None], c / np.maximum(k, 1e-9)[..., None], full)
        img = np.where(ok[..., None], img, cur)
    return np.clip(np.rint(img), 0, 255).astype(np.uint8)


def process(path, check):
    j, b = read_glb(path)
    views = [bytes(b[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in j.get('bufferViews', [])]
    changed, report = False, []
    for ii, im in enumerate(j.get('images', [])):
        if 'bufferView' not in im:
            continue
        src = Image.open(io.BytesIO(views[im['bufferView']]))
        has_alpha = src.mode in ('RGBA', 'LA')
        rgba = np.asarray(src.convert('RGBA'))
        rgb = rgba[..., :3]
        h, w = rgb.shape[:2]
        cov = coverage(j, b, ii, w, h)
        if cov is None:
            continue
        # 島の ふちに 残った 黒い 画素は、使って いない 物として 扱う（ふちから 2 画素まで。絵の 中の 黒い 瞳などは 残す）
        inner = box_sum(box_sum(cov.astype(np.float64))) >= 81 - 1e-6
        dark = rgb.max(axis=2) <= 10
        valid = cov & ~(dark & ~inner)
        empty = ~valid
        # 埋まって いない ＝ 使って いない 画素に、黒が 残って いる
        unfilled = int((empty & dark).sum())
        report.append((w, h, float(valid.mean()), unfilled))
        if check or unfilled == 0:
            continue
        out = fill(rgb, valid)
        res = Image.fromarray(np.dstack([out, rgba[..., 3]]) if has_alpha else out, 'RGBA' if has_alpha else 'RGB')
        buf = io.BytesIO()
        res.save(buf, 'PNG', optimize=True)
        views[im['bufferView']] = buf.getvalue()
        im['mimeType'] = 'image/png'
        changed = True
    if changed:
        write_glb(path, j, views)
    return changed, report


def main(argv):
    check = '--check' in argv
    paths = [a for a in argv if not a.startswith('--')]
    if not paths:
        print(__doc__)
        return 2
    todo = 0
    for path in paths:
        try:
            changed, report = process(path, check)
        except Exception as e:  # noqa: BLE001
            print(f'× {path}: {e}')
            todo += 1
            continue
        for w, h, used, unfilled in report:
            state = '埋めた' if changed else ('すき間が 黒い まま' if unfilled else 'そのまま（埋まって いる）')
            if unfilled and check:
                todo += 1
            print(f'{"○" if not (check and unfilled) else "×"} {path}: {w}×{h}、使って いる 画素 {used * 100:.0f}%、{state}')
        if not report:
            print(f'－ {path}: 絵を 使って いない')
    return 1 if (check and todo) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
