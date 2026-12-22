# 設定画の 3 枚から、描かれた 輪郭線を 消し、絵の 外がわまで 近くの 色を 広げる（色を 立体に 写す 前の 下ごしらえ）
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
name = sys.argv[1]
for tag in ('front', 'left', 'back'):
    a = np.asarray(Image.open(f'in/{name}_{tag}.png').convert('RGBA')).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3] > 128
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    dark = (lum < 95) & al
    thick = ndi.binary_dilation(ndi.binary_opening(dark, iterations=6), iterations=9)   # 太い 暗い 所（目・鼻）は 残す
    line = dark & ~thick
    line = ndi.binary_dilation(line, iterations=2)                                      # 線の ふちの にじみも 消す
    edge = al & ~ndi.binary_erosion(al, iterations=4)                                   # 絵の ふち
    bad = ~al | ((line | edge) & ~thick)
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    out = rgb[idx[0], idx[1]]
    out = np.where(thick[..., None] & al[..., None], rgb, out)
    Image.fromarray(np.dstack([out, np.where(al, 255, 0)]).astype(np.uint8)).save(f'in/{name}_{tag}_clean.png')
    ys, xs = np.where(al); h = ys.max() - ys.min()
    low = al.copy(); low[: ys.max() - int(h * 0.25)] = False
    print(tag, 'bbox', xs.min(), ys.min(), xs.max() + 1, ys.max() + 1, 'legs_cx', round(float(np.where(low)[1].mean()), 1))
