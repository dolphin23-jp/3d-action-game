#!/usr/bin/env bash
# P4 新規モンスター・NPC 用の完全自動フルパイプライン（1体ずつ単独実行）:
#   1) gen_from_cond.py     (高精細 3D 形状生成)
#   2) finish_highdef.py    (1024px 投影・基本リグ・ソケット・向き正規化)
#   3) rebake_coherent.py   (斜め視点二重目・繋ぎ目根絶 360°整合テクスチャ)
#   4) upgrade_deep_rig_motion.py (多関節ディープリグ 14〜26 ボーン＋18〜22 細密モーション)
#   5) render_compare_gen3d.py    (5 方向比較レンダリング)
#   6) tools/art/check.mjs        (自動規格検品)
#
# 使い方:
#   bash art/src/gen3d/run_p4_wave.sh <id1> [id2 ...]
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
WORK="${GEN3D_WORK:-$HOME/gen3d}"
export PYTHONDONTWRITEBYTECODE=1

for ID in "$@"; do
  RIG_JSON="$REPO/art/src/gen3d/rigs/${ID}.json"
  SRC_PNG="$REPO/art/concept/${ID}/${ID}_turnaround.png"
  if [[ "$ID" == chr_* ]]; then
    OUT_GLB="$REPO/public/models/character/${ID}.glb"
  else
    OUT_GLB="$REPO/public/models/monster/${ID}.glb"
  fi
  CMP_PNG="$REPO/art/concept/${ID}/${ID}_compare.png"

  # Read height & tris from rig JSON
  read -r H TRIS < <(python3 -c "import json; d=json.load(open('$RIG_JSON')); print(d['height'], d['tris'])")

  echo "============================================================"
  echo "[P4 PIPELINE] START $ID (H=${H}m, tris=${TRIS}) -> $OUT_GLB"
  echo "============================================================"

  # 1) High-def 3D generation (1 body at a time, cached if already generated)
  (
    cd "$WORK"
    . venv/bin/activate
    if [ ! -f "out/${ID}_raw.glb" ]; then
      python "$REPO/art/src/gen3d/gen_from_cond.py" "$ID" 5 256
    else
      echo "[SKIP] out/${ID}_raw.glb already exists"
    fi
  )

  # 2) Finish highdef (decimate, 1024px bake, base armature, sockets) — must run from $WORK
  (
    cd "$WORK"
    env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
      blender --background --python "$REPO/art/src/gen3d/finish_highdef.py" -- \
      "out/${ID}_raw.glb" "$ID" "$H" "$TRIS" "$OUT_GLB" \
      | grep -E "COMPONENTS|WEIGHTS|RESULT|\[GRID\]|\[WARN\]|Error|Traceback" || true
  )

  # 3) Coherent 360° texture rebake (eliminates oblique double-eyes & multi-view seams)
  (
    cd "$REPO"
    . "$WORK/venv/bin/activate"
    python "$REPO/art/src/gen3d/rebake_coherent.py" "$OUT_GLB" --mode front_back
  )

  # 4) Deep multi-joint rig (14-26 bones) + 18-22 fine-grained animations
  (
    cd "$REPO"
    . "$WORK/venv/bin/activate"
    python "$REPO/art/src/gen3d/upgrade_deep_rig_motion.py" "$OUT_GLB"
  )

  # 5) 5-direction visual comparison sheet
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
    blender --background --python "$REPO/art/src/gen3d/render_compare_gen3d.py" -- \
    "$OUT_GLB" "$SRC_PNG" "$CMP_PNG" "$ID" \
    | grep -E "\[COMPARE\]|Error|Traceback" || true

  # 6) Automated spec check
  node "$REPO/tools/art/check.mjs" "$OUT_GLB" | tail -n 8
  echo "[P4 PIPELINE] DONE $ID"
done
