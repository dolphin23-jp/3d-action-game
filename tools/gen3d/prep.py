# 三面図を 正面・横・後ろの 3 枚に 切り分けて、背景を 透明に する
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
src, name = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(np.int16)
bg = np.median(a[:8].reshape(-1, 3), axis=0)
diff = np.abs(a - bg).max(axis=2)
fg = diff > 22
fg = ndi.binary_closing(fg, iterations=2)
fg = ndi.binary_fill_holes(fg)
lab, n = ndi.label(fg)
sizes = ndi.sum(fg, lab, range(1, n + 1))
keep = [i + 1 for i in np.argsort(sizes)[::-1][:8] if sizes[i] > 0.002 * fg.size]
# 列で 3 つに まとめる（手などの 離れた 部分も、近い 列の 図に 入れる）
boxes = [(ndi.find_objects((lab == k).astype(np.int32))[0], k) for k in keep]
boxes.sort(key=lambda b: -sizes[b[1] - 1])
main = sorted(boxes[:3], key=lambda b: b[0][1].start)
groups = [[b] for b in main]
for b in boxes[3:]:
    cx = (b[0][1].start + b[0][1].stop) / 2
    j = int(np.argmin([abs(cx - (m[0][1].start + m[0][1].stop) / 2) for m in main]))
    groups[j].append(b)
for tag, g in zip(['front', 'left', 'back'], groups):
    mask = np.isin(lab, [b[1] for b in g])
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([np.asarray(im)[y0:y1, x0:x1], (mask[y0:y1, x0:x1] * 255).astype(np.uint8)])
    h, w = rgba.shape[:2]; s = int(max(h, w) * 1.15)
    canvas = Image.new('RGBA', (s, s), (255, 255, 255, 0))
    canvas.paste(Image.fromarray(rgba), ((s - w) // 2, (s - h) // 2))
    canvas = canvas.resize((768, 768), Image.LANCZOS)
    canvas.save(f'in/{name}_{tag}.png'); print(tag, w, h)
