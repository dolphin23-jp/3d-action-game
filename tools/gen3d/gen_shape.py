# 三面図（in/<name>_front.png・_left.png・_back.png）から 形を 生成する（CPU で 動く。メモリ 12GB ほど、5〜6 分）
# 作業フォルダで 走らせる：python <この ファイル> <name> 5 256 flash  →  out/<name>_raw.glb
# 部品を 1 つずつ 読みこむ（画像を 読む 部品 → 形を 作る 部品）。まとめて 読むと 15GB では 足りない
import sys, time, gc, yaml, torch
sys.path.insert(0, 'space')
import safetensors.torch
from PIL import Image
from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline, instantiate_from_config
name, steps, res = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
flash = len(sys.argv) > 4 and sys.argv[4] == 'flash'
torch.set_num_threads(4)
T0 = time.time()
def log(m): print(f'[{time.time() - T0:7.1f}s] {m}', flush=True)
W = 'weights/hunyuan3d-dit-v2-mv-turbo'
config = yaml.safe_load(open(f'{W}/config.yaml'))
sd = safetensors.torch.load_file(f'{W}/model.fp16.safetensors', device='cpu')
parts = {}
for k in list(sd.keys()):
    m = k.split('.')[0]; parts.setdefault(m, {})[k[len(m) + 1:]] = sd.pop(k)
del sd
def build(key):
    mod = instantiate_from_config(config[key])
    if key in parts: mod.load_state_dict(parts.pop(key))   # 半精度の まま 渡す（読みこみで 単精度に 写される）
    gc.collect(); log(f'{key} loaded'); return mod.float().eval()
class Dummy(torch.nn.Module):
    guidance_embed = True
vae = build('vae'); conditioner = build('conditioner')
pipe = Hunyuan3DDiTFlowMatchingPipeline(vae=vae, model=Dummy(), scheduler=instantiate_from_config(config['scheduler']),
    conditioner=conditioner, image_processor=instantiate_from_config(config['image_processor']), device='cpu', dtype=torch.float32)
image = {t: Image.open(f'in/{name}_{t}.png').convert('RGBA') for t in ('front', 'left', 'back')}
with torch.no_grad():
    ci = pipe.prepare_image(image); img = ci.pop('image')
    cond = pipe.encode_cond(image=img, additional_cond_inputs=ci, do_classifier_free_guidance=False, dual_guidance=False)
log('images encoded')
del conditioner; pipe.conditioner = None; gc.collect()
pipe.model = build('model')
pipe.encode_cond = lambda **kw: cond
if flash:
    pipe.kwargs = {'from_pretrained_kwargs': {'model_path': 'tencent/Hunyuan3D-2mv', 'use_safetensors': True}}
    pipe.enable_flashvdm(mc_algo='mc'); pipe.vae.float(); log('flashvdm on')
log('start generation')
with torch.no_grad():
    mesh = pipe(image=image, num_inference_steps=steps, octree_resolution=res, num_chunks=20000,
                generator=torch.manual_seed(12345), output_type='trimesh', mc_algo='mc')[0]
log(f'mesh: {len(mesh.vertices)} verts, {len(mesh.faces)} faces')
mesh.export(f'out/{name}_raw.glb'); log('saved')
