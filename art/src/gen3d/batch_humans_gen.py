#!/usr/bin/env python3
"""
9 体の高頭身化（5.3〜6.4 頭身）人間キャラクター三面図から:
  1) 2048x1152 PNG 三面図として art/concept/<id>/<id>_turnaround.png へ保存
  2) 外周 4 近傍 BFS フラッドフィル（白衣・白シャツ・白帽子が絶対に抜けない方式）＋
     RGB 外周色拡張（LANCZOS 白フリンジ完全ゼロ化）で ~/gen3d/in/<id>_{front,left,back}.png と
     ~/gen3d/in/<id>_align.txt を生成
  3) 上半身・バストアップの 256x256 透過ポートレート（public/textures/portrait/<id>.png）を更新
  4) conditioner を 1 回だけロードして全 9 体の cond.pt を一括エンコード
  5) vae + model を 1 回だけロードして全 9 体の out/<id>_raw.glb を連続生成（モデル再読込オーバーヘッドゼロ）
"""

import argparse
import gc
import os
import sys
import time
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def extract_exterior_fg(rgb_u8: np.ndarray, tol: int = 24) -> np.ndarray:
    """
    画像外周から背景色に近いピクセルだけを BFS ラベリングで背景と判定する。
    輪郭線で閉じられた白衣・白シャツ・白スニーカー・白スカーフ内部は 100% 前景として保護される。
    """
    a = rgb_u8.astype(np.int16)
    border = np.concatenate([a[0, :], a[-1, :], a[:, 0], a[:, -1]], axis=0)
    bg = np.median(border, axis=0)
    near_bg = np.abs(a - bg).max(axis=2) <= tol

    # 外周と連結している near_bg のみを背景とする
    lbl, _ = ndi.label(near_bg)
    edge_labels = np.unique(
        np.concatenate([lbl[0, :], lbl[-1, :], lbl[:, 0], lbl[:, -1]])
    )
    edge_labels = edge_labels[edge_labels > 0]
    is_bg = np.isin(lbl, edge_labels)

    # 脇の下や脚の間の背景穴（外周から細い隙間、または完全に閉じた灰色背景領域）も除去:
    # 背景色とほぼ完全一致（差 <= 10）かつ一定面積以上の灰色領域で、周囲に輪郭線がある穴を判定
    fg = ~is_bg
    fg = ndi.binary_opening(fg, iterations=1)

    # 腕と胴体・鞄ベルトの間に閉じた背景色ループがある場合（#dcdcdc とほぼ一致する塊）も抜く
    exact_bg = (np.abs(a - bg).max(axis=2) <= 13) & fg
    if exact_bg.any():
        hlbl, hn = ndi.label(exact_bg)
        for k in range(1, hn + 1):
            comp = hlbl == k
            # 白衣（#f5f5f5, bg=#dcdcdc との差 ~25）は exact_bg に入らないため安全！
            if int(comp.sum()) >= 28:
                # 周囲が暗い輪郭線で囲まれているか確認
                ring = ndi.binary_dilation(comp, iterations=3) & ~comp
                if ring.any():
                    lum = (a[ring][:, 0] * 0.3 + a[ring][:, 1] * 0.59 + a[ring][:, 2] * 0.11).mean()
                    if lum < 125:
                        fg[comp] = False

    # 境界 1px のアンチエイリアス灰色フリンジを軽く収縮
    fg_eroded = ndi.binary_erosion(fg, iterations=1)
    fringe = fg & ~fg_eroded
    fringe_near_bg = fringe & (np.abs(a - bg).max(axis=2) <= 42)
    fg = fg & ~fringe_near_bg
    return fg


def prep_three_views_clean(turnaround_png: str, name: str, work_dir: str):
    """
    三面図を front / left / back の 768x768 RGBA に切り分け（白フリンジゼロ）、
    align.txt と 256x256 バストアップ透過ポートレートも出力する。
    """
    im = Image.open(turnaround_png).convert("RGB")
    rgb = np.asarray(im)
    fg = extract_exterior_fg(rgb, tol=24)

    lab, n = ndi.label(fg)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:12] if sizes[i] > 0.0015 * fg.size]
    boxes = [(ndi.find_objects((lab == k).astype(np.int32))[0], k) for k in keep]
    boxes.sort(key=lambda b: -sizes[b[1] - 1])
    if len(boxes) < 3:
        raise RuntimeError(f"{name}: 3 視点の分離に失敗 (found {len(boxes)} components)")
    main = sorted(boxes[:3], key=lambda b: b[0][1].start)
    groups = [[b] for b in main]
    for b in boxes[3:]:
        cx = (b[0][1].start + b[0][1].stop) / 2.0
        j = int(np.argmin([abs(cx - (m[0][1].start + m[0][1].stop) / 2.0) for m in main]))
        groups[j].append(b)

    in_dir = os.path.join(work_dir, "in")
    os.makedirs(in_dir, exist_ok=True)
    align_lines = []
    front_crop_rgba = None

    for tag, g in zip(("front", "left", "back"), groups):
        mask = np.isin(lab, [b[1] for b in g])
        ys, xs = np.where(mask)
        y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
        sub_rgb = rgb[y0:y1, x0:x1].copy()
        sub_m = mask[y0:y1, x0:x1]

        # RGB を前景外へ EDT で引き伸ばしてから LANCZOS リサイズ（白透明フリンジを物理的にゼロ化！）
        idx = ndi.distance_transform_edt(~sub_m, return_distances=False, return_indices=True)
        bleed_rgb = sub_rgb[idx[0], idx[1]]

        h, w = sub_m.shape
        s = int(max(h, w) * 1.15)
        ox, oy = (s - w) // 2, (s - h) // 2

        can_rgb = np.zeros((s, s, 3), dtype=np.uint8)
        can_al = np.zeros((s, s), dtype=np.uint8)
        # 背景キャンバス全体にも端の色を敷いておく
        can_rgb[:] = bleed_rgb[0, 0]
        can_rgb[oy:oy + h, ox:ox + w] = bleed_rgb
        # 上下左右のパディング帯をエッジ複製で埋める
        can_rgb[:oy, ox:ox + w] = bleed_rgb[0:1, :]
        can_rgb[oy + h:, ox:ox + w] = bleed_rgb[-1:, :]
        can_rgb[:, :ox] = can_rgb[:, ox:ox + 1]
        can_rgb[:, ox + w:] = can_rgb[:, ox + w - 1:ox + w]
        can_al[oy:oy + h, ox:ox + w] = (sub_m.astype(np.uint8) * 255)

        rgb_768 = np.asarray(Image.fromarray(can_rgb, "RGB").resize((768, 768), Image.LANCZOS))
        al_768 = np.asarray(Image.fromarray(can_al, "L").resize((768, 768), Image.LANCZOS))
        out_rgba = np.dstack([rgb_768, al_768])
        Image.fromarray(out_rgba, "RGBA").save(os.path.join(in_dir, f"{name}_{tag}.png"))

        al_b = al_768 > 128
        ays, axs = np.where(al_b)
        ah = ays.max() - ays.min()
        low = al_b.copy()
        low[: ays.max() - int(ah * 0.25)] = False
        lcx = round(float(np.where(low)[1].mean()), 1)
        align_lines.append(f"{tag} bbox {axs.min()} {ays.min()} {axs.max() + 1} {ays.max() + 1} legs_cx {lcx}")

        if tag == "front":
            front_crop_rgba = np.dstack([bleed_rgb, (sub_m.astype(np.uint8) * 255)])

    with open(os.path.join(in_dir, f"{name}_align.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(align_lines) + "\n")

    # 256x256 透過バストアップ顔アイコン出力（高頭身に合わせ上 46% をフレーミング）
    if front_crop_rgba is not None:
        fh, fw = front_crop_rgba.shape[:2]
        cut_h = min(fh, max(int(fh * 0.46), 64))
        bust_rgb = front_crop_rgba[:cut_h, :, :3]
        bust_al = front_crop_rgba[:cut_h, :, 3]
        bys, bxs = np.where(bust_al > 32)
        if len(bys) > 0:
            bx0, bx1 = max(0, int(bxs.min()) - 4), min(fw, int(bxs.max()) + 5)
            by0, by1 = max(0, int(bys.min()) - 4), cut_h
            b_rgb = bust_rgb[by0:by1, bx0:bx1]
            b_al = bust_al[by0:by1, bx0:bx1]
            bh, bw = b_al.shape
            side = int(max(bh, bw) * 1.10)
            px = (side - bw) // 2
            py = side - bh  # 下端合わせで胸元が綺麗に切れる
            p_rgb = np.zeros((side, side, 3), dtype=np.uint8)
            p_al = np.zeros((side, side), dtype=np.uint8)
            p_rgb[py:py + bh, px:px + bw] = b_rgb
            p_rgb[:py, px:px + bw] = b_rgb[0:1, :]
            p_rgb[:, :px] = p_rgb[:, px:px + 1]
            p_rgb[:, px + bw:] = p_rgb[:, px + bw - 1:px + bw]
            p_al[py:py + bh, px:px + bw] = b_al
            prgb_256 = np.asarray(Image.fromarray(p_rgb, "RGB").resize((256, 256), Image.LANCZOS))
            pal_256 = np.asarray(Image.fromarray(p_al, "L").resize((256, 256), Image.LANCZOS))
            port_dir = os.path.join(REPO_ROOT, "public", "textures", "portrait")
            os.makedirs(port_dir, exist_ok=True)
            Image.fromarray(np.dstack([prgb_256, pal_256]), "RGBA").save(
                os.path.join(port_dir, f"{name}.png"), optimize=True
            )
    print(f"[PREP] {name}: " + " | ".join(align_lines), flush=True)


def run_batch_3d(names: list[str], work_dir: str, steps: int = 4, res: int = 224, seed: int = 12345, force: bool = False):
    import yaml
    import torch
    import safetensors.torch

    os.chdir(work_dir)
    sys.path.insert(0, os.path.join(work_dir, "space"))
    from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline, instantiate_from_config

    torch.set_num_threads(4)
    W = "weights/hunyuan3d-dit-v2-mv-turbo"
    config = yaml.safe_load(open(f"{W}/config.yaml"))
    os.makedirs("out", exist_ok=True)

    t0 = time.time()
    def log(m):
        print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)

    if force:
        for n in names:
            for p in (f"in/{n}_cond.pt", f"out/{n}_raw.glb", f"out/{n}_latents.pt"):
                if os.path.exists(p):
                    os.remove(p)

    # Phase 1: Encode conditioning for all characters in 1 pass
    todo_cond = [n for n in names if not os.path.exists(f"in/{n}_cond.pt")]
    if todo_cond:
        sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
        cond_sd = {k[len("conditioner."):]: v for k, v in sd.items() if k.startswith("conditioner.")}
        del sd
        gc.collect()
        conditioner = instantiate_from_config(config["conditioner"])
        conditioner.load_state_dict(cond_sd)
        del cond_sd
        gc.collect()
        conditioner = conditioner.float().eval()

        class Dummy(torch.nn.Module):
            guidance_embed = True

        c_pipe = Hunyuan3DDiTFlowMatchingPipeline(
            vae=Dummy(),
            model=Dummy(),
            scheduler=instantiate_from_config(config["scheduler"]),
            conditioner=conditioner,
            image_processor=instantiate_from_config(config["image_processor"]),
            device="cpu",
            dtype=torch.float32,
        )
        log(f"Conditioner loaded; encoding {len(todo_cond)} characters...")
        with torch.no_grad():
            for mid in todo_cond:
                image = {t: Image.open(f"in/{mid}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
                ci = c_pipe.prepare_image(image)
                img = ci.pop("image")
                cond = c_pipe.encode_cond(
                    image=img, additional_cond_inputs=ci,
                    do_classifier_free_guidance=False, dual_guidance=False,
                )
                torch.save(cond, f"in/{mid}_cond.pt")
                log(f"Encoded {mid} -> in/{mid}_cond.pt")
        del c_pipe, conditioner
        gc.collect()

    # Phase 2A: Load ONLY DiT (DummyVae, ~6.5GB RAM) in an isolated subprocess to diffuse all latents.pt
    todo_lat = [n for n in names if not os.path.exists(f"out/{n}_latents.pt") and not os.path.exists(f"out/{n}_raw.glb")]
    if todo_lat:
        import subprocess
        code_diffuse = """
import gc, os, sys, time, yaml, torch, safetensors.torch
from PIL import Image
sys.path.insert(0, "space")
from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline, instantiate_from_config
torch.set_num_threads(4)
names = sys.argv[1:-2]
steps = int(sys.argv[-2])
seed = int(sys.argv[-1])
t0 = time.time()
def log(m): print(f"[{time.time()-t0:6.1f}s] {m}", flush=True)
W = "weights/hunyuan3d-dit-v2-mv-turbo"
config = yaml.safe_load(open(f"{W}/config.yaml"))
sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
mod_sd = {k[len("model."):]: v for k, v in sd.items() if k.startswith("model.")}
del sd; gc.collect()
model = instantiate_from_config(config["model"])
model.load_state_dict(mod_sd)
del mod_sd; gc.collect()
model = model.float().eval()
class DummyVae(torch.nn.Module):
    latent_shape = (3072, 64)
class DummyCond(torch.nn.Module):
    guidance_embed = True
pipe = Hunyuan3DDiTFlowMatchingPipeline(
    vae=DummyVae(), model=model,
    scheduler=instantiate_from_config(config["scheduler"]),
    conditioner=DummyCond(),
    image_processor=instantiate_from_config(config["image_processor"]),
    device="cpu", dtype=torch.float32,
)
log(f"DiT-only loaded (~6.5GB RAM); diffusing {len(names)} characters (steps={steps})...")
os.makedirs("out", exist_ok=True)
for idx, name in enumerate(names, 1):
    t1 = time.time()
    cond = torch.load(f"in/{name}_cond.pt", map_location="cpu", weights_only=False)
    pipe.encode_cond = (lambda c: (lambda **kw: c))(cond)
    image = {t: Image.open(f"in/{name}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
    with torch.no_grad():
        lat = pipe(image=image, num_inference_steps=steps, generator=torch.manual_seed(seed), output_type="latent")
    torch.save(lat.cpu(), f"out/{name}_latents.pt")
    log(f"[{idx}/{len(names)}] Saved out/{name}_latents.pt in {time.time()-t1:.1f}s")
    del lat, cond; gc.collect()
"""
        subprocess.run([sys.executable, "-c", code_diffuse, *todo_lat, str(steps), str(seed)], cwd=work_dir, check=True)

    # Phase 2B: Load ONLY FlashVDM VAE (~4GB RAM) in an isolated subprocess to decode all raw.glb
    todo_dec = [n for n in names if not os.path.exists(f"out/{n}_raw.glb")]
    if todo_dec:
        import subprocess
        gen_split = os.path.join(REPO_ROOT, "art", "src", "gen3d", "gen_split.py")
        subprocess.run([sys.executable, gen_split, "--decode", *todo_dec, "--res", str(res)], cwd=work_dir, check=True)



def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=os.path.expanduser("~/gen3d"))
    ap.add_argument("--install-map", help="JSON mapping id -> generated jpg path")
    ap.add_argument("--ids", nargs="+", required=True)
    ap.add_argument("--steps", type=int, default=4)
    ap.add_argument("--res", type=int, default=224)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--prep-only", action="store_true")
    a = ap.parse_args()

    if a.install_map:
        import json
        mp = json.loads(a.install_map)
        for cid, src_jpg in mp.items():
            dst_dir = os.path.join(REPO_ROOT, "art", "concept", cid)
            os.makedirs(dst_dir, exist_ok=True)
            dst_png = os.path.join(dst_dir, f"{cid}_turnaround.png")
            im = Image.open(src_jpg).convert("RGB").resize((2048, 1152), Image.LANCZOS)
            im.save(dst_png, "PNG", optimize=True)
            print(f"[TURNAROUND] Installed 2048x1152 -> {dst_png}", flush=True)

    for cid in a.ids:
        t_png = os.path.join(REPO_ROOT, "art", "concept", cid, f"{cid}_turnaround.png")
        prep_three_views_clean(t_png, cid, a.work)

    if not a.prep_only:
        run_batch_3d(a.ids, a.work, steps=a.steps, res=a.res, force=a.force)


if __name__ == "__main__":
    main()
