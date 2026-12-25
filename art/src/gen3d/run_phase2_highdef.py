#!/usr/bin/env python3
"""
Phase 2 厳選 24 種を初期 61 体と同等の完全品質（Hunyuan3D 3D 造形＋メッシュ実測個別リグ JSON＋
Blender finish_highdef 1024px＋rebake_coherent 360°整合テクスチャ＋upgrade_deep_rig_motion
多関節ディープリグ＆モーション＋高精細アニメ調ポートレート＋5方向比較レンダリング＋check.mjs）
で一気通貫ビルドするパイプライン。
"""

import argparse
import json
import math
import os
import subprocess
import sys
import time
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
WORK_DIR = os.environ.get("GEN3D_WORK", os.path.expanduser("~/gen3d"))
GEN3D_DIR = os.path.join(REPO_ROOT, "art", "src", "gen3d")
RIGS_DIR = os.path.join(GEN3D_DIR, "rigs")

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, GEN3D_DIR)

# 24 体の正確な種族別設定（元ドット絵目視確認済み）:
# arch: upgrade_motion / upgrade_deep_rig_motion のアーキタイプ
# rebake: front_back | body_side_head_fb | quadruped_side_eye
# hover: 浮遊高さ (m)
# rig_style: メッシュ実測リグの骨格型
# uniques: bake_rich_motions の種族固有モーション
SPECIES_SPEC = {
    # ── Wave 1A: 古代神・遺跡四伝説 (6) ──
    "tsuchinomiya": dict(height=2.40, tris=8600, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "hitoyojima":   dict(height=2.30, tris=8400, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "ishibumi":     dict(height=2.40, tris=8600, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp"]),
    "kakehashi":    dict(height=1.95, tris=8200, arch="spirit_floater",  rig_style="floater_arms", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "amanoseki":    dict(height=2.20, tris=8600, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "earth_stomp"]),
    "hoshiyomi":    dict(height=2.10, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    # ── Wave 1B: ダンジョン＆バイオームヌシ＋看板種 (6) ──
    "wadatsumi":    dict(height=2.15, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "kurageno":     dict(height=1.80, tris=8200, arch="spirit_floater",  rig_style="floater_tuft", rebake="front_back",         hover=0.0, uniques=["pulse_rise", "swim_dash"]),
    "noroshigami":  dict(height=2.10, tris=8400, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "earth_stomp"]),
    "ikariika":     dict(height=1.85, tris=8200, arch="spirit_floater",  rig_style="floater_tuft", rebake="front_back",         hover=0.0, uniques=["swim_dash", "pulse_rise"]),
    "shidenka":     dict(height=2.05, tris=8400, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce"]),
    "horewan":      dict(height=0.88, tris=7800, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "joy_twirl"]),
    # ── Wave 2A: 600 族伝説 (6) ──
    "shinkaiou":    dict(height=2.30, tris=8600, arch="spirit_floater",  rig_style="whale",        rebake="body_side_head_fb",  hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "gurenou":      dict(height=2.35, tris=8600, arch="winged_dragon",   rig_style="quad_winged",  rebake="body_side_head_fb",  hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "mukuroryu":    dict(height=2.25, tris=8600, arch="winged_dragon",   rig_style="winged_dragon",rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "kokuyou":      dict(height=2.35, tris=8600, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["chest_drum", "earth_stomp"]),
    "nuegami":      dict(height=2.05, tris=8400, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "joy_twirl"]),
    "chisouryuu":   dict(height=2.30, tris=8600, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp"]),
    # ── Wave 2B: 主力ライド＆人気エース (6) ──
    "kumoei":       dict(height=1.75, tris=8200, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "shimakujira":  dict(height=2.30, tris=8600, arch="spirit_floater",  rig_style="whale",        rebake="quadruped_side_eye", hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "akemiko":      dict(height=1.60, tris=8200, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl"]),
    "borudogu":     dict(height=1.45, tris=8000, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "tsundora":     dict(height=2.25, tris=8400, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp"]),
    "yabusame":     dict(height=1.85, tris=8200, arch="biped_agile",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo"]),
    # ── Batch 2 Wave 3A: 飛行・水上ライド上位 (6) ──
    "niegama":      dict(height=1.80, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="front_back",         hover=0.0, uniques=["earth_stomp", "splash_shake"]),
    "yatatori":     dict(height=1.85, tris=8200, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "irodori":      dict(height=1.70, tris=8200, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "joy_twirl"]),
    "arashiwashi":  dict(height=1.95, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "minasoko":     dict(height=1.55, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "shiokaze":     dict(height=2.15, tris=8500, arch="winged_dragon",   rig_style="winged_dragon",rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    # ── Batch 2 Wave 3B: 飛行・水上ライド中堅 (6) ──
    "sunahayate":   dict(height=1.85, tris=8200, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "nagiuta":      dict(height=1.65, tris=8000, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise", "joy_twirl"]),
    "tekkougyo":    dict(height=1.85, tris=8400, arch="spirit_floater",  rig_style="whale",        rebake="quadruped_side_eye", hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "birisuzume":   dict(height=1.35, tris=7800, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "hauchiwa":     dict(height=1.95, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "blade_combo"]),
    "kazebukuro":   dict(height=1.70, tris=8200, arch="spirit_floater",  rig_style="floater_arms", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise", "joy_twirl"]),
    # ── Batch 2 Wave 4A: 飛行・水上ライド多様骨格 (6) ──
    "koumorigasa":  dict(height=1.65, tris=8200, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "spirit_glide"]),
    "mizusashi":    dict(height=1.55, tris=8000, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "raiun":        dict(height=1.70, tris=8200, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "pulse_rise"]),
    "tamategame":   dict(height=1.65, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "tenkuuki":     dict(height=1.75, tris=8200, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "tsuruhashigi": dict(height=1.90, tris=8200, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    # ── Batch 2 Wave 4B: 飛行・水上ライド完遂＋マホロバ (6) ──
    "fuuriri":      dict(height=1.60, tris=8000, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise", "joy_twirl"]),
    "hanzaki":      dict(height=1.50, tris=8000, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "namitobi":     dict(height=1.65, tris=8200, arch="bird",            rig_style="manta_wing",   rebake="body_side_head_fb",  hover=0.0, uniques=["takeoff", "fly_loop", "land", "swim_dash"]),
    "orifune":      dict(height=1.70, tris=8200, arch="spirit_floater",  rig_style="whale",        rebake="quadruped_side_eye", hover=0.0, uniques=["swim_dash", "spirit_glide"]),
    "senbazuru":    dict(height=1.95, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "joy_twirl"]),
    "mahoroba":     dict(height=1.85, tris=8400, arch="spirit_floater",  rig_style="floater_tuft", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    # ── Batch 3 Wave 5A: Tier 2 上位エリート・陸上ライド (6) ──
    "ougonki":      dict(height=1.85, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo", "spirit_glide"]),
    "bakugan":      dict(height=2.20, tris=8500, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "banjaku":      dict(height=2.15, tris=8500, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "ruribana":     dict(height=1.65, tris=8200, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl", "spirit_glide"]),
    "sakamaki":     dict(height=2.15, tris=8500, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "sasorion":     dict(height=1.65, tris=8400, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "earth_stomp"]),
    # ── Batch 3 Wave 5B: Tier 2 陸上ライド・人気進化形 (6) ──
    "torikabu":     dict(height=1.70, tris=8200, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce"]),
    "tsuchihime":   dict(height=1.65, tris=8200, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl"]),
    "kagurabi":     dict(height=1.60, tris=8200, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "joy_twirl"]),
    "reppuu":       dict(height=1.80, tris=8400, arch="winged_dragon",   rig_style="winged_dragon",rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "aogane":       dict(height=2.10, tris=8500, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "mochihime":    dict(height=1.45, tris=7800, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl"]),
    # ── Batch 3 Wave 6A: Tier 2 巨獣・妖怪・霊獣 (6) ──
    "himeikazuchi": dict(height=1.65, tris=8200, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl", "pounce"]),
    "sazaeki":      dict(height=1.70, tris=8200, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "splash_shake"]),
    "ichimatsu":    dict(height=1.65, tris=8200, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "joy_twirl"]),
    "kenkadako":    dict(height=1.90, tris=8400, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "blade_combo"]),
    "kitaboshi":    dict(height=1.90, tris=8400, arch="spirit_floater",  rig_style="whale",        rebake="quadruped_side_eye", hover=0.0, uniques=["swim_dash", "splash_shake"]),
    "kokeyama":     dict(height=2.25, tris=8500, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp"]),
    # ── Batch 3 Wave 6B: Tier 2 鬼・城霊・舞竜・大鷲 (6) ──
    "shikkui":      dict(height=2.05, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "jaodori":      dict(height=2.05, tris=8400, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "taniwatari":   dict(height=1.95, tris=8400, arch="bird",            rig_style="bird",         rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "tsukumobina":  dict(height=1.60, tris=8000, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["joy_twirl", "spirit_glide"]),
    "gokousou":     dict(height=1.75, tris=8200, arch="spirit_floater",  rig_style="floater_arms", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "gouriki":      dict(height=1.90, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["chest_drum", "earth_stomp"]),
    # ── Batch 4 Wave 7A: Tier 2 陸上ライド上位 (6) ──
    "hibanryu":     dict(height=2.25, tris=8500, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp", "pounce"]),
    "kirizou":      dict(height=1.50, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "earth_stomp"]),
    "kodairyu":     dict(height=2.40, tris=8600, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp"]),
    "ayatori":      dict(height=1.50, tris=8400, arch="quadruped_agile", rig_style="quadruped",    rebake="front_back",         hover=0.0, uniques=["pounce"]),
    "kanabou":      dict(height=2.00, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "renbuki":      dict(height=1.50, tris=8200, arch="biped_agile",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo", "pounce"]),
    # ── Batch 4 Wave 7B: Tier 2 陸上ライド中堅 (6) ──
    "torokkon":     dict(height=1.50, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="front_back",         hover=0.0, uniques=["earth_stomp", "pounce"]),
    "tsukimidango": dict(height=1.50, tris=8000, arch="spirit_floater",  rig_style="floater_tuft", rebake="front_back",         hover=0.0, uniques=["joy_twirl", "pulse_rise"]),
    "henoheno":     dict(height=1.60, tris=8200, arch="biped_cute",      rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["spirit_glide", "joy_twirl"]),
    "hikeri":       dict(height=1.80, tris=8200, arch="bird",            rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["pounce", "blade_combo"]),
    "tonboryu":     dict(height=1.80, tris=8400, arch="winged_dragon",   rig_style="winged_dragon",rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "hibasami":     dict(height=1.55, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    # ── Batch 4 Wave 8A: Tier 2 陸上ライド多様種 (6) ──
    "houkiboshi":   dict(height=1.55, tris=8200, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "pulse_rise"]),
    "kineusa":      dict(height=1.60, tris=8200, arch="biped_agile",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo", "pounce"]),
    "kiraboshi":    dict(height=1.50, tris=8000, arch="spirit_floater",  rig_style="floater_arms", rebake="front_back",         hover=0.0, uniques=["spirit_glide", "joy_twirl", "pulse_rise"]),
    "kohakubane":   dict(height=1.65, tris=8400, arch="bird",            rig_style="manta_wing",   rebake="front_back",         hover=0.0, uniques=["takeoff", "fly_loop", "land", "dive_attack"]),
    "okibi":        dict(height=1.75, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["earth_stomp", "chest_drum"]),
    "uwabami":      dict(height=1.80, tris=8400, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["pounce", "earth_stomp"]),
    # ── Batch 4 Wave 8B: Tier 2 陸上ライド完遂＋上位510+ (6) ──
    "maruuroko":    dict(height=1.50, tris=8200, arch="quadruped_heavy", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["earth_stomp", "pounce"]),
    "hanasakainu":  dict(height=1.15, tris=8000, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["pounce", "joy_twirl"]),
    "nagakubi":     dict(height=1.20, tris=7800, arch="quadruped_agile", rig_style="quadruped",    rebake="body_side_head_fb",  hover=0.0, uniques=["joy_twirl", "pounce"]),
    "matsuryu":     dict(height=1.60, tris=8400, arch="spirit_floater",  rig_style="floater_tail", rebake="front_back",         hover=0.0, uniques=["earth_stomp", "pulse_rise"]),
    "tsurugiuo":    dict(height=1.95, tris=8200, arch="biped_agile",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo", "swim_dash"]),
    "karakurimaru": dict(height=1.65, tris=8400, arch="biped_heavy",     rig_style="biped_tail",   rebake="front_back",         hover=0.0, uniques=["blade_combo", "earth_stomp"]),
}


def run_cmd(cmd, cwd=None, env=None):
    print(f"[CMD] {' '.join(cmd)}", flush=True)
    r = subprocess.run(cmd, cwd=cwd, env=env)
    if r.returncode != 0:
        raise RuntimeError(f"Command failed ({r.returncode}): {' '.join(cmd)}")


def clean_blender_env():
    env = os.environ.copy()
    env.pop("VIRTUAL_ENV", None)
    env.pop("PYTHONPATH", None)
    env["PATH"] = "/usr/local/bin:/usr/bin:/bin"
    return env


def venv_python():
    return os.path.join(WORK_DIR, "venv", "bin", "python")


def save_highdef_portrait(sid: str):
    """~/gen3d/in/<id>_front.png（高精細透過アニメ正面図）から 256x256 ポートレートを生成。"""
    src = os.path.join(WORK_DIR, "in", f"{sid}_front.png")
    dst = os.path.join(REPO_ROOT, "public", "textures", "portrait", f"{sid}.png")
    im = Image.open(src).convert("RGBA")
    arr = np.asarray(im)
    al = arr[..., 3] > 24
    ys, xs = np.where(al)
    if len(ys) > 0:
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        sub = im.crop((x0, y0, x1, y1))
        w, h = sub.size
        s = int(max(w, h) * 1.12)
        canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        canvas.paste(sub, ((s - w) // 2, (s - h) // 2), sub)
        im = canvas
    im = im.resize((256, 256), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, format="PNG", optimize=True)
    print(f"[PORTRAIT] Saved crisp 256x256 anime portrait -> {dst}", flush=True)


def ensure_align_txt(sid: str):
    """finish_highdef.py が参照する in/<id>_align.txt を front/left/back RGBA から生成する。"""
    out_txt = os.path.join(WORK_DIR, "in", f"{sid}_align.txt")
    lines = []
    for tag in ("front", "left", "back"):
        im = Image.open(os.path.join(WORK_DIR, "in", f"{sid}_{tag}.png")).convert("RGBA")
        al = np.asarray(im)[..., 3] > 64
        ys, xs = np.where(al)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
        y_cut = y0 + int((y1 - y0) * 0.75)
        low_xs = xs[ys >= y_cut]
        lcx = float(low_xs.mean()) if len(low_xs) > 0 else 0.5 * (x0 + x1)
        lines.append(f"{tag} bbox {x0} {y0} {x1} {y1} legs_cx {lcx:.1f}")
    with open(out_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"[ALIGN] Wrote {out_txt}", flush=True)


def measure_raw_mesh_game_coords(raw_glb: str, target_h: float, hover: float):
    """
    Hunyuan3D 出力 raw.glb を trimesh で読み込み、finish_highdef.py と同一の座標変換
    （+Z 正面、minY=hover、height=target_h、XZ 中心=0）後の頂点群を返す。
    """
    import trimesh
    scene = trimesh.load(raw_glb, force="scene")
    meshes = list(scene.geometry.values()) if isinstance(scene, trimesh.Scene) else [scene]
    m = trimesh.util.concatenate(meshes)
    # 最大連結成分（>=2%）のみ残す
    parts = m.split(only_watertight=False)
    if parts:
        mx_f = max(len(p.faces) for p in parts)
        keep = [p for p in parts if len(p.faces) >= max(30, int(mx_f * 0.02))]
        if keep:
            m = trimesh.util.concatenate(keep)
    v = np.asarray(m.vertices, dtype=np.float64)
    # Hunyuan3D raw.glb はすでに glTF (+Y 上, +Z 正面)
    # ただし finish_highdef.py は Blender インポート後に (x, y_up=z, z_front=-y) → glTF と一致
    mn = v.min(axis=0)
    mx = v.max(axis=0)
    h = max(float(mx[1] - mn[1]), 1e-6)
    sc = target_h / h
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    vg = np.empty_like(v)
    vg[:, 0] = (v[:, 0] - cx) * sc
    vg[:, 1] = (v[:, 1] - mn[1]) * sc + hover
    vg[:, 2] = (v[:, 2] - cz) * sc
    return vg


def generate_fitted_rig_json(sid: str, force: bool = False):
    """
    実測 3D メッシュ頂点群から解剖学的に正確な art/src/gen3d/rigs/<id>.json を生成する。
    """
    rig_path = os.path.join(RIGS_DIR, f"{sid}.json")
    if os.path.exists(rig_path) and not force:
        print(f"[RIG] Keeping existing {rig_path}", flush=True)
        return rig_path

    spec = SPECIES_SPEC[sid]
    H = float(spec["height"])
    hover = float(spec["hover"])
    style = spec["rig_style"]
    raw_glb = os.path.join(WORK_DIR, "out", f"{sid}_raw.glb")
    v = measure_raw_mesh_game_coords(raw_glb, H, hover)

    mn = v.min(axis=0)
    mx = v.max(axis=0)
    W = max(float(mx[0] - mn[0]), 0.2)
    D = max(float(mx[2] - mn[2]), 0.2)
    y0 = hover
    yf = (v[:, 1] - y0) / H

    def band_stat(y_lo, y_hi, mask_extra=None):
        m = (yf >= y_lo) & (yf <= y_hi)
        if mask_extra is not None:
            m &= mask_extra
        if m.sum() >= 10:
            return v[m]
        return None

    def r3(a):
        return [round(float(a[0]), 4), round(float(a[1]), 4), round(float(a[2]), 4)]

    bones = []

    if style in ("biped", "biped_tail"):
        # 体幹中心
        torso = band_stat(0.32, 0.72, np.abs(v[:, 0]) < W * 0.28)
        cz_t = float(torso[:, 2].mean()) if torso is not None else 0.0
        head_pts = band_stat(0.70, 0.96, np.abs(v[:, 0]) < W * 0.30)
        hz = float(head_pts[:, 2].mean()) if head_pts is not None else cz_t + D * 0.08
        # 腕の先端計測
        arm_L_pts = band_stat(0.30, 0.76, v[:, 0] > W * 0.22)
        arm_R_pts = band_stat(0.30, 0.76, v[:, 0] < -W * 0.22)
        ax_tip = float(np.percentile(arm_L_pts[:, 0], 92)) if arm_L_pts is not None else W * 0.44
        ax_tip = max(ax_tip, W * 0.34)
        ay_tip = float(np.percentile(arm_L_pts[:, 1], 20)) if arm_L_pts is not None else y0 + H * 0.34
        az_tip = float(arm_L_pts[:, 2].mean()) if arm_L_pts is not None else cz_t + D * 0.06
        if arm_R_pts is not None:
            ax_tip = 0.5 * (ax_tip + float(np.percentile(-arm_R_pts[:, 0], 92)))
        # 脚の重心計測
        leg_L_pts = band_stat(0.02, 0.34, v[:, 0] > W * 0.04)
        leg_R_pts = band_stat(0.02, 0.34, v[:, 0] < -W * 0.04)
        lx = 0.5 * (
            (float(leg_L_pts[:, 0].mean()) if leg_L_pts is not None else W * 0.16)
            + (float(-leg_R_pts[:, 0].mean()) if leg_R_pts is not None else W * 0.16)
        )
        lx = max(W * 0.10, min(W * 0.26, lx))
        lz = float(leg_L_pts[:, 2].mean()) if leg_L_pts is not None else cz_t

        bones += [
            {"name": "body",  "head": r3([0, y0 + H * 0.30, cz_t]),         "tail": r3([0, y0 + H * 0.68, cz_t + D * 0.02])},
            {"name": "head",  "parent": "body", "head": r3([0, y0 + H * 0.70, hz]),       "tail": r3([0, y0 + H * 0.96, hz + D * 0.06])},
            {"name": "arm_L", "parent": "body", "head": r3([W * 0.20, y0 + H * 0.62, cz_t + D * 0.02]), "tail": r3([ax_tip, ay_tip, az_tip])},
            {"name": "arm_R", "parent": "body", "head": r3([-W * 0.20, y0 + H * 0.62, cz_t + D * 0.02]), "tail": r3([-ax_tip, ay_tip, az_tip])},
            {"name": "leg_L", "parent": "body", "head": r3([lx, y0 + H * 0.32, lz]),      "tail": r3([lx, y0 + H * 0.02, lz])},
            {"name": "leg_R", "parent": "body", "head": r3([-lx, y0 + H * 0.32, lz]),     "tail": r3([-lx, y0 + H * 0.02, lz])},
        ]
        if style == "biped_tail":
            tail_pts = band_stat(0.05, 0.45, v[:, 2] < cz_t - D * 0.16)
            tz_end = float(np.percentile(tail_pts[:, 2], 8)) if tail_pts is not None else mn[2] * 0.92
            ty_end = float(tail_pts[:, 1].mean()) if tail_pts is not None else y0 + H * 0.16
            tz_mid = 0.5 * (cz_t - D * 0.12 + tz_end)
            bones += [
                {"name": "tail_01", "parent": "body",    "head": r3([0, y0 + H * 0.28, cz_t - D * 0.10]), "tail": r3([0, 0.5 * (y0 + H * 0.24 + ty_end), tz_mid])},
                {"name": "tail_02", "parent": "tail_01", "head": r3([0, 0.5 * (y0 + H * 0.24 + ty_end), tz_mid]), "tail": r3([0, ty_end, tz_end])},
            ]

    elif style in ("quadruped", "quad_winged"):
        # 四足の前後・左右の脚位置を実測
        low_f = band_stat(0.02, 0.34, v[:, 2] > 0.0)
        low_b = band_stat(0.02, 0.34, v[:, 2] < 0.0)
        fz = float(np.percentile(low_f[:, 2], 65)) if low_f is not None else D * 0.26
        bz = float(np.percentile(low_b[:, 2], 35)) if low_b is not None else -D * 0.26
        fx = float(np.percentile(np.abs(low_f[:, 0]), 65)) if low_f is not None else W * 0.22
        bx = float(np.percentile(np.abs(low_b[:, 0]), 65)) if low_b is not None else W * 0.22
        fx = max(W * 0.12, min(W * 0.34, fx))
        bx = max(W * 0.12, min(W * 0.34, bx))
        head_pts = band_stat(0.45, 0.94, v[:, 2] > D * 0.12)
        hy_base = float(np.percentile(head_pts[:, 1], 25)) if head_pts is not None else y0 + H * 0.52
        hy_top  = float(np.percentile(head_pts[:, 1], 88)) if head_pts is not None else y0 + H * 0.88
        hz_base = float(np.percentile(head_pts[:, 2], 30)) if head_pts is not None else D * 0.24
        hz_tip  = float(np.percentile(head_pts[:, 2], 90)) if head_pts is not None else mx[2] * 0.92
        tail_pts = band_stat(0.18, 0.88, v[:, 2] < bz - D * 0.06)
        tz_end = float(np.percentile(tail_pts[:, 2], 8)) if tail_pts is not None else mn[2] * 0.94
        ty_end = float(np.percentile(tail_pts[:, 1], 75)) if tail_pts is not None else y0 + H * 0.62
        by = y0 + H * 0.42
        bones += [
            {"name": "body",    "head": r3([0, by, bz * 0.85]),              "tail": r3([0, by + H * 0.06, fz * 0.85])},
            {"name": "head",    "parent": "body", "head": r3([0, hy_base, hz_base]), "tail": r3([0, hy_top, hz_tip])},
            {"name": "leg_FL",  "parent": "body", "head": r3([fx, by - H * 0.04, fz]),  "tail": r3([fx, y0 + H * 0.02, fz])},
            {"name": "leg_FR",  "parent": "body", "head": r3([-fx, by - H * 0.04, fz]), "tail": r3([-fx, y0 + H * 0.02, fz])},
            {"name": "leg_BL",  "parent": "body", "head": r3([bx, by - H * 0.04, bz]),  "tail": r3([bx, y0 + H * 0.02, bz])},
            {"name": "leg_BR",  "parent": "body", "head": r3([-bx, by - H * 0.04, bz]), "tail": r3([-bx, y0 + H * 0.02, bz])},
            {"name": "tail_01", "parent": "body", "head": r3([0, by, bz * 0.95]),       "tail": r3([0, 0.5 * (by + ty_end), 0.5 * (bz + tz_end)])},
            {"name": "tail_02", "parent": "tail_01", "head": r3([0, 0.5 * (by + ty_end), 0.5 * (bz + tz_end)]), "tail": r3([0, ty_end, tz_end])},
        ]
        if style == "quad_winged":
            wL = band_stat(0.32, 0.95, v[:, 0] > W * 0.18)
            wx_tip = float(np.percentile(wL[:, 0], 95)) if wL is not None else W * 0.48
            wy_tip = float(np.percentile(wL[:, 1], 75)) if wL is not None else y0 + H * 0.78
            wz_tip = float(wL[:, 2].mean()) if wL is not None else -D * 0.16
            bones += [
                {"name": "wing_L", "parent": "body", "head": r3([W * 0.12, by + H * 0.14, 0.0]),  "tail": r3([wx_tip, wy_tip, wz_tip])},
                {"name": "wing_R", "parent": "body", "head": r3([-W * 0.12, by + H * 0.14, 0.0]), "tail": r3([-wx_tip, wy_tip, wz_tip])},
            ]

    elif style in ("bird", "manta_wing"):
        torso = band_stat(0.28, 0.68, np.abs(v[:, 0]) < W * 0.22)
        cz_t = float(torso[:, 2].mean()) if torso is not None else 0.0
        head_pts = band_stat(0.68, 0.98, np.abs(v[:, 0]) < W * 0.24)
        hz = float(head_pts[:, 2].mean()) if head_pts is not None else cz_t + D * 0.10
        wL = band_stat(0.20, 0.85, v[:, 0] > W * 0.20)
        wx_tip = float(np.percentile(wL[:, 0], 95)) if wL is not None else W * 0.46
        wy_root = y0 + H * 0.56
        wy_tip = float(wL[:, 1].mean()) if wL is not None else y0 + H * 0.48
        wz_tip = float(wL[:, 2].mean()) if wL is not None else cz_t - D * 0.08
        bones += [
            {"name": "body",   "head": r3([0, y0 + H * 0.30, cz_t]),         "tail": r3([0, y0 + H * 0.64, cz_t + D * 0.05])},
            {"name": "head",   "parent": "body", "head": r3([0, y0 + H * 0.68, hz]),       "tail": r3([0, y0 + H * 0.96, hz + D * 0.14])},
            {"name": "wing_L", "parent": "body", "head": r3([W * 0.12, wy_root, cz_t]),    "tail": r3([wx_tip, wy_tip, wz_tip])},
            {"name": "wing_R", "parent": "body", "head": r3([-W * 0.12, wy_root, cz_t]),   "tail": r3([-wx_tip, wy_tip, wz_tip])},
        ]
        if style == "bird":
            leg_L = band_stat(0.02, 0.28, v[:, 0] > 0.0)
            lx = float(leg_L[:, 0].mean()) if leg_L is not None else W * 0.10
            lx = max(W * 0.06, min(W * 0.20, lx))
            bones += [
                {"name": "leg_L",   "parent": "body", "head": r3([lx, y0 + H * 0.28, cz_t]),  "tail": r3([lx, y0 + H * 0.02, cz_t])},
                {"name": "leg_R",   "parent": "body", "head": r3([-lx, y0 + H * 0.28, cz_t]), "tail": r3([-lx, y0 + H * 0.02, cz_t])},
                {"name": "tail_01", "parent": "body", "head": r3([0, y0 + H * 0.28, cz_t - D * 0.10]), "tail": r3([0, y0 + H * 0.16, mn[2] * 0.92])},
            ]
        else:
            bones += [
                {"name": "tail_01", "parent": "body", "head": r3([0, y0 + H * 0.34, cz_t - D * 0.12]), "tail": r3([0, y0 + H * 0.26, mn[2] * 0.62])},
                {"name": "tail_02", "parent": "tail_01", "head": r3([0, y0 + H * 0.26, mn[2] * 0.62]), "tail": r3([0, y0 + H * 0.20, mn[2] * 0.95])},
            ]

    elif style == "winged_dragon":
        torso = band_stat(0.30, 0.70, np.abs(v[:, 0]) < W * 0.22)
        cz_t = float(torso[:, 2].mean()) if torso is not None else 0.0
        wL = band_stat(0.30, 0.92, v[:, 0] > W * 0.20)
        wx_tip = float(np.percentile(wL[:, 0], 95)) if wL is not None else W * 0.46
        wy_tip = float(np.percentile(wL[:, 1], 75)) if wL is not None else y0 + H * 0.74
        bones += [
            {"name": "body",    "head": r3([0, y0 + H * 0.28, cz_t]), "tail": r3([0, y0 + H * 0.64, cz_t + D * 0.04])},
            {"name": "head",    "parent": "body", "head": r3([0, y0 + H * 0.66, cz_t + D * 0.06]), "tail": r3([0, y0 + H * 0.95, cz_t + D * 0.18])},
            {"name": "arm_L",   "parent": "body", "head": r3([W * 0.16, y0 + H * 0.56, cz_t + D * 0.08]), "tail": r3([W * 0.32, y0 + H * 0.36, cz_t + D * 0.16])},
            {"name": "arm_R",   "parent": "body", "head": r3([-W * 0.16, y0 + H * 0.56, cz_t + D * 0.08]), "tail": r3([-W * 0.32, y0 + H * 0.36, cz_t + D * 0.16])},
            {"name": "wing_L",  "parent": "body", "head": r3([W * 0.15, y0 + H * 0.60, cz_t - D * 0.08]), "tail": r3([wx_tip, wy_tip, cz_t - D * 0.22])},
            {"name": "wing_R",  "parent": "body", "head": r3([-W * 0.15, y0 + H * 0.60, cz_t - D * 0.08]), "tail": r3([-wx_tip, wy_tip, cz_t - D * 0.22])},
            {"name": "leg_L",   "parent": "body", "head": r3([W * 0.14, y0 + H * 0.28, cz_t]), "tail": r3([W * 0.15, y0 + H * 0.02, cz_t])},
            {"name": "leg_R",   "parent": "body", "head": r3([-W * 0.14, y0 + H * 0.28, cz_t]), "tail": r3([-W * 0.15, y0 + H * 0.02, cz_t])},
            {"name": "tail_01", "parent": "body", "head": r3([0, y0 + H * 0.26, cz_t - D * 0.10]), "tail": r3([0, y0 + H * 0.18, mn[2] * 0.62])},
            {"name": "tail_02", "parent": "tail_01", "head": r3([0, y0 + H * 0.18, mn[2] * 0.62]), "tail": r3([0, y0 + H * 0.14, mn[2] * 0.94])},
        ]

    elif style == "serpent":
        bones += [
            {"name": "body",    "head": r3([0, y0 + H * 0.42, 0.0]),         "tail": r3([0, y0 + H * 0.70, D * 0.12])},
            {"name": "head",    "parent": "body",    "head": r3([0, y0 + H * 0.72, D * 0.14]), "tail": r3([0, y0 + H * 0.96, mx[2] * 0.92])},
            {"name": "tail_01", "parent": "body",    "head": r3([0, y0 + H * 0.40, -D * 0.05]), "tail": r3([0, y0 + H * 0.24, mn[2] * 0.48])},
            {"name": "tail_02", "parent": "tail_01", "head": r3([0, y0 + H * 0.24, mn[2] * 0.48]), "tail": r3([0, y0 + H * 0.12, mn[2] * 0.76])},
            {"name": "tail_03", "parent": "tail_02", "head": r3([0, y0 + H * 0.12, mn[2] * 0.76]), "tail": r3([0, y0 + H * 0.06, mn[2] * 0.96])},
        ]

    elif style == "whale":
        # 長胴体クジラ（体幹＋胸ビレ＋尾ビレ）
        fL = band_stat(0.10, 0.55, v[:, 0] > W * 0.22)
        fx_tip = float(np.percentile(fL[:, 0], 92)) if fL is not None else W * 0.46
        bones += [
            {"name": "body",    "head": r3([0, y0 + H * 0.36, -D * 0.12]), "tail": r3([0, y0 + H * 0.42, D * 0.22])},
            {"name": "head",    "parent": "body",    "head": r3([0, y0 + H * 0.42, D * 0.24]), "tail": r3([0, y0 + H * 0.44, mx[2] * 0.92])},
            {"name": "arm_L",   "parent": "body",    "head": r3([W * 0.20, y0 + H * 0.28, D * 0.06]), "tail": r3([fx_tip, y0 + H * 0.18, -D * 0.06])},
            {"name": "arm_R",   "parent": "body",    "head": r3([-W * 0.20, y0 + H * 0.28, D * 0.06]), "tail": r3([-fx_tip, y0 + H * 0.18, -D * 0.06])},
            {"name": "tail_01", "parent": "body",    "head": r3([0, y0 + H * 0.34, -D * 0.14]), "tail": r3([0, y0 + H * 0.34, mn[2] * 0.65])},
            {"name": "tail_02", "parent": "tail_01", "head": r3([0, y0 + H * 0.34, mn[2] * 0.65]), "tail": r3([0, y0 + H * 0.40, mn[2] * 0.96])},
        ]

    elif style == "floater_arms":
        bones += [
            {"name": "body",  "head": r3([0, y0 + H * 0.14, 0.0]), "tail": r3([0, y0 + H * 0.52, 0.0])},
            {"name": "head",  "parent": "body", "head": r3([0, y0 + H * 0.54, 0.0]), "tail": r3([0, y0 + H * 0.94, D * 0.05])},
            {"name": "arm_L", "parent": "body", "head": r3([W * 0.16, y0 + H * 0.44, 0.0]), "tail": r3([W * 0.44, y0 + H * 0.26, D * 0.05])},
            {"name": "arm_R", "parent": "body", "head": r3([-W * 0.16, y0 + H * 0.44, 0.0]), "tail": r3([-W * 0.44, y0 + H * 0.26, D * 0.05])},
        ]

    elif style == "floater_tail":
        bones += [
            {"name": "body",    "head": r3([0, y0 + H * 0.36, 0.0]), "tail": r3([0, y0 + H * 0.72, 0.0])},
            {"name": "head",    "parent": "body",    "head": r3([0, y0 + H * 0.74, 0.0]), "tail": r3([0, y0 + H * 0.96, D * 0.06])},
            {"name": "tail_01", "parent": "body",    "head": r3([0, y0 + H * 0.32, 0.0]), "tail": r3([0, y0 + H * 0.14, -D * 0.14])},
            {"name": "tail_02", "parent": "tail_01", "head": r3([0, y0 + H * 0.14, -D * 0.14]), "tail": r3([0, y0 + H * 0.04, -D * 0.28])},
        ]

    elif style == "floater_tuft":
        bones += [
            {"name": "body",   "head": r3([0, y0 + H * 0.48, 0.0]), "tail": r3([0, y0 + H * 0.78, 0.0])},
            {"name": "head",   "parent": "body", "head": r3([0, y0 + H * 0.78, 0.0]), "tail": r3([0, y0 + H * 0.97, D * 0.04])},
            {"name": "tuft_1", "parent": "body", "head": r3([W * 0.18, y0 + H * 0.44, D * 0.12]),  "tail": r3([W * 0.24, y0 + H * 0.04, D * 0.16])},
            {"name": "tuft_2", "parent": "body", "head": r3([-W * 0.18, y0 + H * 0.44, D * 0.12]), "tail": r3([-W * 0.24, y0 + H * 0.04, D * 0.16])},
            {"name": "tuft_3", "parent": "body", "head": r3([W * 0.14, y0 + H * 0.44, -D * 0.14]), "tail": r3([W * 0.18, y0 + H * 0.04, -D * 0.18])},
            {"name": "tuft_4", "parent": "body", "head": r3([-W * 0.14, y0 + H * 0.44, -D * 0.14]), "tail": r3([-W * 0.18, y0 + H * 0.04, -D * 0.18])},
        ]

    sockets = {
        "mouth":      r3([0, y0 + H * 0.68, mx[2] + max(0.04, D * 0.06)]),
        "overhead":   r3([0, y0 + H + max(0.12, H * 0.10), 0]),
        "hit_center": r3([0, y0 + H * 0.48, 0]),
        "ground":     [0.0, 0.0, 0.0],
    }

    rig_data = {
        "comment": f"{sid} メッシュ実測ハイデフリグ (H={H}m, style={style}, arch={spec['arch']})",
        "height": H,
        "tris": int(spec["tris"]),
        "tex_size": 1024,
        "hover": hover,
        "keep_min_frac": 0.02,
        "bones": bones,
        "sockets": sockets,
    }
    os.makedirs(RIGS_DIR, exist_ok=True)
    with open(rig_path, "w", encoding="utf-8") as f:
        json.dump(rig_data, f, ensure_ascii=False, indent=2)
    print(f"[RIG] Generated mesh-fitted rig JSON -> {rig_path} ({len(bones)} base bones, W={W:.2f} D={D:.2f} H={H:.2f})", flush=True)
    return rig_path


def run_deep_upgrade_for(sid: str, glb_path: str):
    """upgrade_deep_rig_motion.py を SPECIES_SPEC 注入付きで実行する。"""
    import upgrade_motion as um
    import bake_rich_motions as brm
    import upgrade_deep_rig_motion as udrm

    spec = SPECIES_SPEC[sid]
    arch = spec["arch"]
    params = {"energy": 1.08}
    if arch in ("biped_heavy", "quadruped_heavy"):
        params["heavy"] = 1.15
    elif arch == "biped_agile":
        params["martial"] = 1.0
    um.ARCHETYPE_MAP[sid] = (arch, params)
    brm.SPECIES_UNIQUE_MAP[sid] = list(spec["uniques"])
    if "fly_loop" in spec["uniques"]:
        brm.AERIAL_SPECIES.add(sid)

    stem, arch_out, n_old, n_new, jnames, cnames, kb = udrm.upgrade_deep_one(glb_path, glb_path)
    print(f"[DEEP RIG] {stem}: arch={arch_out}, bones {n_old}->{n_new}, clips={len(cnames)}, {kb} KB", flush=True)
    return n_new, len(cnames), kb


def process_wave(ids: list[str], skip_prep: bool = False, force_rig: bool = False, stage: str = "all"):
    vpy = venv_python()
    benv = clean_blender_env()

    if stage in ("all", "prep"):
        # 1) 三面図を front/left/back へ切り出し & 高精細 256px ポートレート生成
        if not skip_prep:
            for sid in ids:
                art_png = os.path.join(REPO_ROOT, "art", "concept", sid, f"{sid}_turnaround.png")
                if not os.path.exists(art_png):
                    raise FileNotFoundError(f"Missing turnaround: {art_png}")
                run_cmd([vpy, os.path.join(REPO_ROOT, "tools", "gen3d", "prep.py"), art_png, sid], cwd=WORK_DIR)
                save_highdef_portrait(sid)

        # 2) conditioner 1 回の読込で Wave 全員の特徴量を一括エンコード（100秒×N-1 節約）
        run_cmd([vpy, os.path.join(GEN3D_DIR, "encode_cond.py"), *ids], cwd=WORK_DIR)
        if stage == "prep":
            return

    # 3) 1 体ずつ単独で Hunyuan3D → メッシュ実測リグ → Blender 1024px → 360°整合リベイク → 多関節ディープリグ → 5方向比較 → 検品
    for idx, sid in enumerate(ids, 1):
        t0 = time.time()
        spec = SPECIES_SPEC[sid]
        out_glb = os.path.join(REPO_ROOT, "public", "models", "monster", f"{sid}.glb")
        art_png = os.path.join(REPO_ROOT, "art", "concept", sid, f"{sid}_turnaround.png")
        cmp_png = os.path.join(REPO_ROOT, "art", "concept", sid, f"{sid}_compare.png")
        raw_glb = os.path.join(WORK_DIR, "out", f"{sid}_raw.glb")

        print("=" * 68, flush=True)
        print(f"[WAVE {idx}/{len(ids)}] START {sid} (stage={stage}, H={spec['height']}m, tris={spec['tris']}, arch={spec['arch']}, rebake={spec['rebake']})", flush=True)
        print("=" * 68, flush=True)

        if stage in ("all", "gen"):
            # 3a) Hunyuan3D 1体単独実行（キャッシュがあればスキップ。turbo 4ステップで約8.4分）
            if not os.path.exists(raw_glb):
                run_cmd([vpy, os.path.join(GEN3D_DIR, "gen_from_cond.py"), sid, "4", "192"], cwd=WORK_DIR)
            else:
                print(f"[SKIP] {raw_glb} already exists", flush=True)
            if stage == "gen":
                print(f"[GEN {idx}/{len(ids)}] DONE {sid} in {time.time() - t0:.1f}s", flush=True)
                continue

        if stage in ("all", "finish"):
            # 3b) 実測メッシュに合わせて個別リグ JSON ＆ align.txt 生成
            ensure_align_txt(sid)
            generate_fitted_rig_json(sid, force=force_rig)

            # 3c) Blender finish_highdef.py (1024px UV/テクスチャ・基本リグ・ウェイト・ソケット)
            run_cmd([
                "blender", "--background", "--python-exit-code", "1",
                "--python", os.path.join(GEN3D_DIR, "finish_highdef.py"), "--",
                f"out/{sid}_raw.glb", sid, str(spec["height"]), str(spec["tris"]), out_glb,
            ], cwd=WORK_DIR, env=benv)

            # 3d) 360°整合 1024px テクスチャ再ベイク（斜め視点の二重目・継ぎ目根絶）
            run_cmd([
                vpy, os.path.join(GEN3D_DIR, "rebake_coherent.py"),
                "--mode", spec["rebake"], out_glb,
            ], cwd=REPO_ROOT)

            # 3e) 多関節ディープリグ（16〜30 ボーン）＋18〜22 細密モーション
            run_deep_upgrade_for(sid, out_glb)

            # 3f) 5 方向比較レンダリング
            run_cmd([
                "blender", "--background", "--python-exit-code", "1",
                "--python", os.path.join(GEN3D_DIR, "render_compare_gen3d.py"), "--",
                out_glb, art_png, cmp_png, sid,
            ], cwd=REPO_ROOT, env=benv)

            # 3g) 自動規格検品
            run_cmd(["node", os.path.join(REPO_ROOT, "tools", "art", "check.mjs"), out_glb], cwd=REPO_ROOT)

            print(f"[WAVE {idx}/{len(ids)}] DONE {sid} in {time.time() - t0:.1f}s", flush=True)


def main():
    ap = argparse.ArgumentParser(description="Phase 2 厳選 24 種の完全ハイデフ 3D 化パイプライン")
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--skip-prep", action="store_true")
    ap.add_argument("--force-rig", action="store_true")
    ap.add_argument("--stage", choices=("all", "prep", "gen", "finish"), default="all")
    a = ap.parse_args()
    process_wave(a.ids, skip_prep=a.skip_prep, force_rig=a.force_rig, stage=a.stage)


if __name__ == "__main__":
    main()
