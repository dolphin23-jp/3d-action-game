#!/usr/bin/env bash
# 三面図 1 枚から高精細 3D モデル（Hunyuan3D-2mv + 1024px 投影 + 骨リグ + 5 方向比較画像）を通しで作る。
# 使い方:
#   art/src/gen3d/run_one.sh <id> <三面図png> <高さm> <三角形数> <出力glb> [--inspect]
set -euo pipefail
ID="$1"
SRC="$(realpath "$2")"
H="$3"
TRIS="$4"
OUT_GLB="$(realpath -m "$5")"
EXTRA="${6:-}"

REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
WORK="${GEN3D_WORK:-$HOME/gen3d}"
cd "$WORK"

# 1) 三面図の切り分け & 輪郭線除去 & 特徴量エンコード（未キャッシュ時のみ）
if [ ! -f "in/${ID}_front_clean.png" ] || [ "$SRC" -nt "in/${ID}_front_clean.png" ]; then
  ( . venv/bin/activate
    python "$REPO/tools/gen3d/prep.py" "$SRC" "$ID"
    python "$REPO/tools/gen3d/clean.py" "$ID" > "in/${ID}_align.txt" )
fi
if [ ! -f "in/${ID}_cond.pt" ]; then
  ( . venv/bin/activate
    python "$REPO/art/src/gen3d/encode_cond.py" "$ID" )
fi

# 2) 形生成（CPU 約 7 分。out/<id>_raw.glb があればスキップ）
if [ ! -f "out/${ID}_raw.glb" ]; then
  ( . venv/bin/activate
    python "$REPO/art/src/gen3d/gen_from_cond.py" "$ID" 5 256 )
fi

# 3) 仕上げ（面数削減・1024px テクスチャ投影・骨と自動ウェイト・ソケット・書き出し）
#    venv の Python が Blender の system Python と衝突しないよう環境変数を分離して実行
env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
  blender --background --python "$REPO/art/src/gen3d/finish_highdef.py" -- \
  "out/${ID}_raw.glb" "$ID" "$H" "$TRIS" "$OUT_GLB" $EXTRA \
  | grep -E "COMPONENTS|WEIGHTS|RESULT|\[GRID\]|\[WARN\]|\[INSPECT|Error|Traceback" || true

# 4) --inspect でなければ 5 方向比較画像も生成
if [ "$EXTRA" != "--inspect" ]; then
  CMP_PNG="$REPO/art/concept/${ID}/${ID}_compare.png"
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python "$REPO/art/src/gen3d/render_compare_gen3d.py" -- \
    "$OUT_GLB" "$SRC" "$CMP_PNG" "$ID" \
    | grep -E "\[COMPARE\]|Error|Traceback" || true
fi
