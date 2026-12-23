"""
複数種族の三面図（in/<id>_{front,left,back}.png）を conditioner 1 回の読込で一括エンコードし、
in/<id>_cond.pt に保存するスクリプト（1 体ごとの再読込 100 秒を削減）。

実行例（~/gen3d 作業フォルダから）:
  python <repo>/art/src/gen3d/encode_cond.py hiitachi bakedanu namihashi kanoko moushishi tsumujidori
"""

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

IDS = sys.argv[1:]
if not IDS:
    raise SystemExit("Usage: encode_cond.py <id1> [id2 ...]")

torch.set_num_threads(4)
T0 = time.time()
def log(m): print(f"[{time.time() - T0:6.1f}s] {m}", flush=True)

todo = [i for i in IDS if not os.path.exists(f"in/{i}_cond.pt")]
if not todo:
    log("All cond.pt already cached.")
    raise SystemExit(0)

W = "weights/hunyuan3d-dit-v2-mv-turbo"
config = yaml.safe_load(open(f"{W}/config.yaml"))
sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
cond_sd = {k[len("conditioner."):]: v for k, v in sd.items() if k.startswith("conditioner.")}
del sd
gc.collect()

conditioner = instantiate_from_config(config["conditioner"])
conditioner.load_state_dict(cond_sd)
del cond_sd
gc.collect()
conditioner = conditioner.float().eval()
log("conditioner loaded")

class Dummy(torch.nn.Module):
    guidance_embed = True

pipe = Hunyuan3DDiTFlowMatchingPipeline(
    vae=Dummy(),
    model=Dummy(),
    scheduler=instantiate_from_config(config["scheduler"]),
    conditioner=conditioner,
    image_processor=instantiate_from_config(config["image_processor"]),
    device="cpu",
    dtype=torch.float32,
)

with torch.no_grad():
    for mid in todo:
        image = {t: Image.open(f"in/{mid}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
        ci = pipe.prepare_image(image)
        img = ci.pop("image")
        cond = pipe.encode_cond(image=img, additional_cond_inputs=ci, do_classifier_free_guidance=False, dual_guidance=False)
        torch.save(cond, f"in/{mid}_cond.pt")
        log(f"encoded {mid} -> in/{mid}_cond.pt")

log("done")
