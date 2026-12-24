#!/usr/bin/env python3
"""
Hunyuan3D-2mv-turbo を「拡散推論（--diffuse）」と「VAE メッシュ復元（--decode）」の
2 段階に分離して実行する安全スクリプト。
  - --diffuse <id> [steps=4] [seed=12345]: DiT のみ読込→潜在表現 out/<id>_latents.pt を保存（約 8 分・安全圏）
  - --decode  <id1> [id2 ...] [--res 192]: VAE を 1 回だけ読込→複数体の out/<id>_raw.glb を一括生成（1 体約 1.5 分）
"""
import argparse
import gc
import os
import sys
import time
import yaml
import torch
import safetensors.torch
from PIL import Image

sys.path.insert(0, "space")
from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline, instantiate_from_config

torch.set_num_threads(4)
W = "weights/hunyuan3d-dit-v2-mv-turbo"


def run_diffuse(name: str, steps: int = 4, seed: int = 12345):
    lat_path = f"out/{name}_latents.pt"
    raw_path = f"out/{name}_raw.glb"
    if os.path.exists(lat_path) or os.path.exists(raw_path):
        print(f"[SKIP] {name} already has latents or raw.glb", flush=True)
        return

    t0 = time.time()
    def log(m): print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)

    config = yaml.safe_load(open(f"{W}/config.yaml"))
    sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
    model_sd = {k[len("model."):]: v for k, v in sd.items() if k.startswith("model.")}
    del sd
    gc.collect()

    model = instantiate_from_config(config["model"])
    model.load_state_dict(model_sd)
    del model_sd
    gc.collect()
    model = model.float().eval()
    log("model loaded (VAE skipped for speed)")

    cond = torch.load(f"in/{name}_cond.pt", map_location="cpu", weights_only=False)
    log(f"loaded cond for {name}")

    class DummyVae(torch.nn.Module):
        latent_shape = (3072, 64)

    class DummyCond(torch.nn.Module):
        guidance_embed = True

    pipe = Hunyuan3DDiTFlowMatchingPipeline(
        vae=DummyVae(),
        model=model,
        scheduler=instantiate_from_config(config["scheduler"]),
        conditioner=DummyCond(),
        image_processor=instantiate_from_config(config["image_processor"]),
        device="cpu",
        dtype=torch.float32,
    )
    pipe.encode_cond = lambda **kw: cond

    image = {t: Image.open(f"in/{name}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
    log(f"start diffusion ({name}, steps={steps}, seed={seed})")
    with torch.no_grad():
        latents = pipe(
            image=image,
            num_inference_steps=steps,
            generator=torch.manual_seed(seed),
            output_type="latent",
        )
    os.makedirs("out", exist_ok=True)
    torch.save(latents.cpu(), lat_path)
    log(f"saved {lat_path} (shape={tuple(latents.shape)})")


def run_decode(names: list[str], res: int = 192):
    todo = [n for n in names if not os.path.exists(f"out/{n}_raw.glb")]
    if not todo:
        print("[SKIP] all raw.glb already exist", flush=True)
        return

    t0 = time.time()
    def log(m): print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)

    config = yaml.safe_load(open(f"{W}/config.yaml"))
    sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
    vae_sd = {k[len("vae."):]: v for k, v in sd.items() if k.startswith("vae.")}
    del sd
    gc.collect()

    vae = instantiate_from_config(config["vae"])
    vae.load_state_dict(vae_sd)
    del vae_sd
    gc.collect()
    vae = vae.float().eval()
    log("vae loaded (DiT skipped for speed)")

    class Dummy(torch.nn.Module):
        guidance_embed = True

    pipe = Hunyuan3DDiTFlowMatchingPipeline(
        vae=vae,
        model=Dummy(),
        scheduler=instantiate_from_config(config["scheduler"]),
        conditioner=Dummy(),
        image_processor=instantiate_from_config(config["image_processor"]),
        device="cpu",
        dtype=torch.float32,
    )
    pipe.kwargs = {"from_pretrained_kwargs": {"model_path": "tencent/Hunyuan3D-2mv", "use_safetensors": True}}
    pipe.enable_flashvdm(mc_algo="mc")
    pipe.vae.float()
    log("flashvdm on")

    with torch.no_grad():
        for name in todo:
            lat_path = f"out/{name}_latents.pt"
            if not os.path.exists(lat_path):
                raise FileNotFoundError(f"Missing latents: {lat_path}")
            latents = torch.load(lat_path, map_location="cpu", weights_only=False).float()
            mesh = pipe._export(
                latents,
                output_type="trimesh",
                box_v=1.01,
                mc_level=0.0,
                num_chunks=20000,
                octree_resolution=res,
                mc_algo="mc",
                enable_pbar=True,
            )[0]
            mesh.export(f"out/{name}_raw.glb")
            log(f"saved out/{name}_raw.glb ({len(mesh.vertices)} verts, {len(mesh.faces)} faces)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--diffuse", help="1 species ID to diffuse")
    ap.add_argument("--decode", nargs="+", help="1+ species IDs to decode latents -> raw.glb")
    ap.add_argument("--steps", type=int, default=4)
    ap.add_argument("--res", type=int, default=192)
    ap.add_argument("--seed", type=int, default=12345)
    a = ap.parse_args()
    if a.diffuse:
        run_diffuse(a.diffuse, steps=a.steps, seed=a.seed)
    elif a.decode:
        run_decode(a.decode, res=a.res)
    else:
        raise SystemExit("Specify --diffuse <id> or --decode <id1> ...")


if __name__ == "__main__":
    main()
