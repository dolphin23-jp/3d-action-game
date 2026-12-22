#!/usr/bin/env bash
# 手元で 動かす 3D 生成（Hunyuan3D-2mv の 形の 生成。CPU で 動く）の 準備。作業フォルダ（既定 ~/gen3d）に 入れる。
# 重み（約 5GB）と コードは Hugging Face から 取る。リポジトリには 入れない。
# 使う 前に、モデルの 利用条件を 読む（docs/ART_PIPELINE.md §10）。
set -euo pipefail
WORK="${GEN3D_WORK:-$HOME/gen3d}"
mkdir -p "$WORK/in" "$WORK/out" && cd "$WORK"
uv venv -q --python 3.12 venv
. venv/bin/activate
uv pip install -q --index-url https://download.pytorch.org/whl/cpu torch torchvision
uv pip install -q "transformers==4.48.3" "diffusers==0.32.2" huggingface_hub accelerate einops omegaconf trimesh \
  scikit-image safetensors pyyaml tqdm opencv-python-headless pymeshlab numpy pillow scipy
python - <<'PY'
from huggingface_hub import hf_hub_download, snapshot_download
snapshot_download('tencent/Hunyuan3D-2mv', repo_type='space', local_dir='space',
                  allow_patterns=['hy3dgen/shapegen/**', 'hy3dgen/__init__.py', 'hy3dgen/rembg.py'])
for f in ('config.yaml', 'model.fp16.safetensors'):
    hf_hub_download('tencent/Hunyuan3D-2mv', f'hunyuan3d-dit-v2-mv-turbo/{f}', local_dir='weights')
PY
echo "準備が できた: $WORK"
