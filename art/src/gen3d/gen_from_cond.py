"""
事前エンコード済み特徴量（in/<id>_cond.pt）から 3D メッシュ（out/<id>_raw.glb）を生成するスクリプト。
conditioner を読み込まないため起動が速く（約 20 秒）、1 体あたり約 7 分・省メモリで完了する。

実行例（~/gen3d 作業フォルダから）:
  python <repo>/art/src/gen3d/gen_from_cond.py hiitachi 5 256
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

NAME = sys.argv[1]
STEPS = int(sys.argv[2]) if len(sys.argv) > 2 else 5
RES = int(sys.argv[3]) if len(sys.argv) > 3 else 256
SEED = int(sys.argv[4]) if len(sys.argv) > 4 else 12345

if os.path.exists(f"out/{NAME}_raw.glb"):
    print(f"[SKIP] out/{NAME}_raw.glb already exists", flush=True)
    raise SystemExit(0)

torch.set_num_threads(4)
T0 = time.time()
def log(m): print(f"[{time.time() - T0:6.1f}s] {m}", flush=True)

W = "weights/hunyuan3d-dit-v2-mv-turbo"
config = yaml.safe_load(open(f"{W}/config.yaml"))
sd = safetensors.torch.load_file(f"{W}/model.fp16.safetensors", device="cpu")
parts = {}
for k in list(sd.keys()):
    m = k.split(".")[0]
    if m in ("vae", "model"):
        parts.setdefault(m, {})[k[len(m) + 1:]] = sd.pop(k)
    else:
        sd.pop(k)
del sd
gc.collect()

def build(key):
    mod = instantiate_from_config(config[key])
    if key in parts:
        mod.load_state_dict(parts.pop(key))
    gc.collect()
    log(f"{key} loaded")
    return mod.float().eval()

class Dummy(torch.nn.Module):
    guidance_embed = True

vae = build("vae")
model = build("model")
cond = torch.load(f"in/{NAME}_cond.pt", map_location="cpu", weights_only=False)
log(f"loaded cond for {NAME}")

pipe = Hunyuan3DDiTFlowMatchingPipeline(
    vae=vae,
    model=model,
    scheduler=instantiate_from_config(config["scheduler"]),
    conditioner=Dummy(),
    image_processor=instantiate_from_config(config["image_processor"]),
    device="cpu",
    dtype=torch.float32,
)
pipe.encode_cond = lambda **kw: cond
pipe.kwargs = {"from_pretrained_kwargs": {"model_path": "tencent/Hunyuan3D-2mv", "use_safetensors": True}}
pipe.enable_flashvdm(mc_algo="mc")
pipe.vae.float()
log("flashvdm on")

image = {t: Image.open(f"in/{NAME}_{t}.png").convert("RGBA") for t in ("front", "left", "back")}
log(f"start generation ({NAME}, steps={STEPS}, res={RES}, seed={SEED})")
with torch.no_grad():
    mesh = pipe(
        image=image,
        num_inference_steps=STEPS,
        octree_resolution=RES,
        num_chunks=20000,
        generator=torch.manual_seed(SEED),
        output_type="trimesh",
        mc_algo="mc",
    )[0]
log(f"mesh: {len(mesh.vertices)} verts, {len(mesh.faces)} faces")
mesh.export(f"out/{NAME}_raw.glb")
log(f"saved out/{NAME}_raw.glb")
