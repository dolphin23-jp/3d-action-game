#!/usr/bin/env python3
"""
Hunyuan3D-2mv / Hunyuan3D-2mini を永続ロードでバッチ実行する高速スカルプト生成スクリプト。
  - Phase A: conditioner を 1 回だけロードし、未エンコード種族の cond.pt を一括生成して解放
  - Phase B: VAE + DiT を 1 回だけロードし、全対象種族の _raw.glb を連続生成（再読込ゼロ）
  - CPU AVX-512 向けの --dtype fp32 / bf16 / bf16_native を選択可能

実行例（~/gen3d から）:
  /home/antigravity/gen3d/venv/bin/python <repo>/art/src/gen3d/batch_gen_sculpt.py \
    --engine mv --dtype bf16 --steps 4 --res 192 kodairyu pachibi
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


ENGINE_WEIGHTS = {
    "mv": "weights/hunyuan3d-dit-v2-mv-turbo",
    "mini": "weights/hunyuan3d-dit-v2-mini-turbo",
}


class Dummy(torch.nn.Module):
    guidance_embed = True


def make_logger(t0):
    def log(msg):
        print(f"[{time.time() - t0:7.1f}s] {msg}", flush=True)
    return log


def load_image_for_engine(sid: str, engine: str):
    if engine == "mv":
        return {t: Image.open(f"in/{sid}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
    return Image.open(f"in/{sid}_front.png").convert("RGBA")


def run_encode_phase(ids: list[str], engine: str, config: dict, weights_dir: str,
                     cond_tag: str, image_size_override: int | None, dtype_mode: str,
                     t0: float, max_seconds: float, log):
    todo = [sid for sid in ids if not os.path.exists(f"in/{sid}_cond{cond_tag}.pt")]
    if not todo:
        log(f"All cond{cond_tag}.pt already cached for {len(ids)} species.")
        return

    log(f"Phase A: loading conditioner ({engine}) for {len(todo)} species...")
    sd = safetensors.torch.load_file(f"{weights_dir}/model.fp16.safetensors", device="cpu")
    cond_sd = {k[len("conditioner."):]: v for k, v in sd.items() if k.startswith("conditioner.")}
    del sd
    gc.collect()

    cond_cfg = config["conditioner"]
    ip_cfg = config["image_processor"]
    if image_size_override is not None and engine == "mini":
        import copy
        cond_cfg = copy.deepcopy(cond_cfg)
        ip_cfg = copy.deepcopy(ip_cfg)
        cond_cfg["params"]["main_image_encoder"]["kwargs"]["image_size"] = image_size_override
        ip_cfg["params"]["size"] = image_size_override

    conditioner = instantiate_from_config(cond_cfg)
    conditioner.load_state_dict(cond_sd)
    del cond_sd
    gc.collect()

    use_autocast = dtype_mode in ("bf16", "bf16_dit")
    if dtype_mode == "bf16_native":
        conditioner = conditioner.to(torch.bfloat16).eval()
    else:
        conditioner = conditioner.float().eval()

    pipe = Hunyuan3DDiTFlowMatchingPipeline(
        vae=Dummy(),
        model=Dummy(),
        scheduler=instantiate_from_config(config["scheduler"]),
        conditioner=conditioner,
        image_processor=instantiate_from_config(ip_cfg),
        device="cpu",
        dtype=torch.bfloat16 if dtype_mode == "bf16_native" else torch.float32,
    )
    log("conditioner loaded")

    enc_times = []
    with torch.no_grad():
        for i, sid in enumerate(todo, 1):
            elapsed = time.time() - t0
            est = (sum(enc_times) / len(enc_times)) if enc_times else 65.0
            if max_seconds > 0 and i > 1 and (elapsed + est * 1.15) > max_seconds:
                rem = todo[i - 1:]
                log(f"BUDGET GUARD (elapsed={elapsed:.1f}s, est={est:.1f}s, max={max_seconds:.0f}s)")
                print("REMAINING: " + " ".join(rem), flush=True)
                del pipe, conditioner
                gc.collect()
                return rem
            ts = time.time()
            img_in = load_image_for_engine(sid, engine)
            ci = pipe.prepare_image(img_in)
            img = ci.pop("image")
            if use_autocast:
                with torch.autocast("cpu", dtype=torch.bfloat16):
                    cond = pipe.encode_cond(
                        image=img,
                        additional_cond_inputs=ci,
                        do_classifier_free_guidance=False,
                        dual_guidance=False,
                    )
            else:
                if dtype_mode == "bf16_native":
                    img = img.to(torch.bfloat16)
                    ci = {k: (v.to(torch.bfloat16) if torch.is_tensor(v) and v.is_floating_point() else v) for k, v in ci.items()}
                cond = pipe.encode_cond(
                    image=img,
                    additional_cond_inputs=ci,
                    do_classifier_free_guidance=False,
                    dual_guidance=False,
                )
            # Save in float32 for universal compatibility with Phase B
            def _to_f32(x):
                if torch.is_tensor(x) and x.is_floating_point():
                    return x.float()
                if isinstance(x, dict):
                    return {k: _to_f32(v) for k, v in x.items()}
                if isinstance(x, (list, tuple)):
                    return type(x)(_to_f32(v) for v in x)
                return x
            cond = _to_f32(cond)
            out_pt = f"in/{sid}_cond{cond_tag}.pt"
            torch.save(cond, out_pt)
            dt = time.time() - ts
            enc_times.append(dt)
            log(f"  [ENC {i}/{len(todo)}] {sid} -> {out_pt} ({dt:.1f}s)")

    del pipe, conditioner
    gc.collect()
    return []


def run_generate_phase(ids: list[str], engine: str, config: dict, weights_dir: str,
                       cond_tag: str, out_suffix: str, steps: int, res: int, seed: int,
                       dtype_mode: str, num_chunks: int, force: bool,
                       t0: float, max_seconds: float, log):
    todo = [sid for sid in ids if force or not os.path.exists(f"out/{sid}{out_suffix}_raw.glb")]
    if not todo:
        log(f"All {len(ids)} outputs already exist (suffix='{out_suffix}').")
        return []

    log(f"Phase B: loading vae + dit ({engine}, dtype={dtype_mode}) for {len(todo)} species...")
    sd = safetensors.torch.load_file(f"{weights_dir}/model.fp16.safetensors", device="cpu")
    parts = {}
    for k in list(sd.keys()):
        m = k.split(".")[0]
        if m == "model":
            parts.setdefault(m, {})[k[len(m) + 1:]] = sd.pop(k)
        else:
            sd.pop(k)
    del sd
    gc.collect()

    vae = Dummy()
    log("skipping base vae (turbo vae loads via flashvdm)")

    model = instantiate_from_config(config["model"])
    model.load_state_dict(parts.pop("model"))
    gc.collect()
    if dtype_mode == "bf16_native":
        model = model.to(torch.bfloat16).eval()
    else:
        model = model.float().eval()
    log(f"dit loaded ({dtype_mode})")

    orig_model_forward = model.forward
    if dtype_mode in ("bf16", "bf16_dit"):
        def _bf16_forward(*args, **kwargs):
            with torch.autocast("cpu", dtype=torch.bfloat16):
                out = orig_model_forward(*args, **kwargs)
            return out.float() if torch.is_tensor(out) else out
        model.forward = _bf16_forward
    elif dtype_mode == "bf16_native":
        def _bf16_native_forward(x, t, contexts, **kwargs):
            x_bf = x.to(torch.bfloat16)
            t_bf = t.to(torch.bfloat16) if torch.is_tensor(t) and t.is_floating_point() else t
            ctx_bf = {k: (v.to(torch.bfloat16) if torch.is_tensor(v) and v.is_floating_point() else v) for k, v in contexts.items()}
            kw_bf = {k: (v.to(torch.bfloat16) if torch.is_tensor(v) and v.is_floating_point() else v) for k, v in kwargs.items()}
            out = orig_model_forward(x_bf, t_bf, ctx_bf, **kw_bf)
            return out.float() if torch.is_tensor(out) else out
        model.forward = _bf16_native_forward

    # Skip heavy image_processor init in Phase B since cond is pre-encoded
    pipe = Hunyuan3DDiTFlowMatchingPipeline(
        vae=vae,
        model=model,
        scheduler=instantiate_from_config(config["scheduler"]),
        conditioner=Dummy(),
        image_processor=instantiate_from_config(config["image_processor"]),
        device="cpu",
        dtype=torch.float32,
    )
    hf_repo = "tencent/Hunyuan3D-2mv" if engine == "mv" else "tencent/Hunyuan3D-2mini"
    pipe.kwargs = {"from_pretrained_kwargs": {"model_path": hf_repo, "use_safetensors": True}}
    pipe.enable_flashvdm(mc_algo="mc", replace_vae=True)
    pipe.vae.float()
    log("flashvdm on (replace_vae=True)")

    os.makedirs("out", exist_ok=True)
    gen_times = []
    for i, sid in enumerate(todo, 1):
        elapsed = time.time() - t0
        est = (sum(gen_times) / len(gen_times)) if gen_times else (175.0 if res <= 128 else 340.0)
        if max_seconds > 0 and i > 1 and (elapsed + est * 1.15) > max_seconds:
            rem = todo[i - 1:]
            log(f"BUDGET GUARD (elapsed={elapsed:.1f}s, est={est:.1f}s, max={max_seconds:.0f}s)")
            print("REMAINING: " + " ".join(rem), flush=True)
            return rem
        ts = time.time()
        cond_path = f"in/{sid}_cond{cond_tag}.pt"
        if not os.path.exists(cond_path):
            log(f"  [SKIP] Missing {cond_path}")
            continue
        cond = torch.load(cond_path, map_location="cpu", weights_only=False)
        pipe.encode_cond = lambda _c=cond, **kw: _c
        # Dummy image (unused because encode_cond is overridden)
        img_in = load_image_for_engine(sid, engine)
        log(f"  [GEN {i}/{len(todo)}] START {sid} (engine={engine}, dtype={dtype_mode}, steps={steps}, res={res})")
        with torch.no_grad():
            mesh = pipe(
                image=img_in,
                num_inference_steps=steps,
                octree_resolution=res,
                num_chunks=num_chunks,
                generator=torch.manual_seed(seed),
                output_type="trimesh",
                mc_algo="mc",
            )[0]
        out_glb = f"out/{sid}{out_suffix}_raw.glb"
        mesh.export(out_glb)
        dt = time.time() - ts
        gen_times.append(dt)
        log(f"  [GEN {i}/{len(todo)}] DONE {sid}: {len(mesh.vertices)} verts, {len(mesh.faces)} faces -> {out_glb} ({dt:.1f}s)")
    return []


def main():
    ap = argparse.ArgumentParser(description="Persistent-loader batch Hunyuan3D sculpt generator")
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--engine", choices=("mv", "mini"), default="mv")
    ap.add_argument("--dtype", choices=("fp32", "bf16", "bf16_dit", "bf16_native"), default="fp32")
    ap.add_argument("--steps", type=int, default=4)
    ap.add_argument("--res", type=int, default=128)
    ap.add_argument("--seed", type=int, default=12345)
    ap.add_argument("--num-chunks", type=int, default=20000)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--image-size", type=int, default=518, help="Override DinoImageEncoder size for mini")
    ap.add_argument("--cond-tag", default="", help="Extra suffix for cond cache (auto-set for mini)")
    ap.add_argument("--out-suffix", default="", help="Extra suffix before _raw.glb (for benchmarks)")
    ap.add_argument("--max-seconds", type=float, default=470.0, help="Graceful budget guard before 600s kill ceiling (0=disable)")
    ap.add_argument("--cond-only", action="store_true")
    ap.add_argument("--skip-encode", action="store_true")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    torch.set_num_threads(a.threads)
    t0 = time.time()
    log = make_logger(t0)

    weights_dir = ENGINE_WEIGHTS[a.engine]
    if not os.path.exists(f"{weights_dir}/model.fp16.safetensors"):
        raise FileNotFoundError(f"Missing weights: {weights_dir}/model.fp16.safetensors")
    config = yaml.safe_load(open(f"{weights_dir}/config.yaml"))

    cond_tag = a.cond_tag
    if not cond_tag:
        if a.engine == "mini":
            sz = a.image_size if a.image_size is not None else 1022
            cond_tag = f"_mini{sz}"

    if not a.skip_encode:
        rem = run_encode_phase(a.ids, a.engine, config, weights_dir, cond_tag, a.image_size, a.dtype, t0, a.max_seconds, log)
        if rem and a.cond_only:
            log("PARTIAL ENCODE DONE")
            return
    if not a.cond_only:
        run_generate_phase(
            a.ids, a.engine, config, weights_dir, cond_tag,
            a.out_suffix, a.steps, a.res, a.seed, a.dtype, a.num_chunks, a.force, t0, a.max_seconds, log,
        )
    log("ALL DONE")


if __name__ == "__main__":
    main()
