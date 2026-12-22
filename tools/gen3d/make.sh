#!/usr/bin/env bash
# 三面図 1 枚から、ゲーム用の モデルまでを 通しで 作る。
#   tools/gen3d/make.sh <id> <三面図の png> <高さ m> <三角形の 数>
# 例: tools/gen3d/make.sh hiitachi art/concept/hiitachi/hiitachi_turnaround.png 0.9 8000
# できる 物: <作業フォルダ>/out/<id>_gen.glb（骨は tools/gen3d/rigs/<id>.json が あれば 入る）
set -euo pipefail
ID="$1"; SRC="$(realpath "$2")"; H="$3"; TRIS="$4"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${GEN3D_WORK:-$HOME/gen3d}"
cd "$WORK" && . venv/bin/activate
python "$HERE/prep.py" "$SRC" "$ID"                       # 三面図を 3 枚に 切り分ける
python "$HERE/clean.py" "$ID" > "in/${ID}_align.txt"      # 輪郭線を 消し、色を 広げる
[ -f "out/${ID}_raw.glb" ] || python "$HERE/gen_shape.py" "$ID" 5 256 flash   # 形の 生成（5〜6 分）
blender --background --python "$HERE/finish.py" -- "out/${ID}_raw.glb" "$ID" "$H" "$TRIS" "out/${ID}_gen.glb" \
  | grep -E "COMPONENTS|WEIGHTS|RESULT|Error|Traceback" || true
echo "できた: $WORK/out/${ID}_gen.glb"
