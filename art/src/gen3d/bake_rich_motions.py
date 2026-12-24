#!/usr/bin/env python3
"""
全 56 体（人間 9 体・モンスター 47 体）へ、細分化された被弾・技カテゴリ別・種族固有（鳥型の離陸/飛行/着地 等）の
15〜21 本の glTF アニメーションクリップを一括焼き込みするツール（art/src/gen3d/ 専用）。

- 既存のメッシュ・テクスチャ・UV・ウェイト・法線・多関節ボーン階層は 1 ビットも劣化させず完全保持し、
  アニメーション配列（animations）とそのバッファのみをクリーンに再生成する。
- 全クリップのカタログ（ゲーム側状態・HitShape・種族固有アクションとの対応表）を
  art/src/gen3d/MOTION_CATALOG.json へ出力する。
"""

import argparse
import copy
import json
import math
import os
import sys

import numpy as np

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, os.path.dirname(__file__))

from pad_textures import accessor, read_glb, write_glb  # noqa: E402
import upgrade_motion as um  # noqa: E402


# ──────────────────────────────────────────────────────────────────────
# 1. 種族ごとの固有モーション割り当てテーブル（全 56 体）
# ──────────────────────────────────────────────────────────────────────

AERIAL_SPECIES = {
    "tsumujidori", "kazamidori", "amakakeru", "unryu",
    "chikari", "hikarimai", "watagumo", "furappe",
}

SPECIES_UNIQUE_MAP = {
    # 鳥型・翼龍・東洋龍・虫妖精：離陸 → 飛行ループ → 着地 ＋ 急降下攻撃
    "tsumujidori": ["takeoff", "fly_loop", "land", "dive_attack"],
    "kazamidori":  ["takeoff", "fly_loop", "land", "dive_attack"],
    "amakakeru":   ["takeoff", "fly_loop", "land", "dive_attack"],
    "unryu":       ["takeoff", "fly_loop", "land", "dive_attack"],
    "chikari":     ["takeoff", "fly_loop", "land", "dive_attack"],
    "hikarimai":   ["takeoff", "fly_loop", "land", "dive_attack"],
    "watagumo":    ["takeoff", "fly_loop", "land", "dive_attack"],
    "furappe":     ["takeoff", "fly_loop", "land", "dive_attack"],

    # 水鳥・カモノハシ系：腹ばい水上滑走＆水切りブルブル
    "pachahashi":  ["swim_dash", "splash_shake"],
    "namihashi":   ["swim_dash", "splash_shake"],
    "narukamo":    ["swim_dash", "splash_shake"],

    # 跳躍・力士・太鼓・転がり系
    "numapyon":    ["super_hop"],
    "sumougaeru":  ["shiko_stomp"],
    "dontsuku":    ["drum_beat"],
    "naridaiko":   ["drum_beat"],
    "watabo":      ["puff_float"],
    "jariko":      ["roll_tackle"],
    "kintsugi":    ["roll_tackle"],

    # 四足獣系（飛びかかり・鹿の立ち上がり・大地踏みつけ・温泉くつろぎ）
    "hiitachi":     ["pounce"],
    "kageegitsune": ["pounce"],
    "kanoko":       ["antler_rear"],
    "nishikimori":  ["antler_rear"],
    "ginsetsu":     ["antler_rear"],
    "urinbo":       ["earth_stomp"],
    "moushishi":    ["earth_stomp"],
    "enzan":        ["earth_stomp"],
    "pokapii":      ["onsen_relax"],
    "yuagari":      ["onsen_relax"],

    # 二足戦士・雪男・ゴーレム・狸・キノコ・精霊系
    "kamakko":       ["blade_combo"],
    "kamakenpou":    ["blade_combo"],
    "tsuraragi":     ["blade_combo"],
    "oboromusha":    ["blade_combo"],
    "hibanagiri":    ["blade_combo"],
    "fubukimashira": ["chest_drum"],
    "kagamimori":    ["mirror_guard"],
    "bakedanu":      ["belly_drum"],
    "ponha":         ["belly_drum"],
    "oobake":        ["belly_drum"],
    "dokugasa":      ["spore_spin"],
    "watahime":      ["joy_twirl"],
    "yunohana":      ["joy_twirl"],
    "kororin":       ["joy_twirl"],
    "hokuchi":       ["joy_twirl"],

    # 霊体・浮遊系
    "runemask":  ["orbit_cast"],
    "dengasa":   ["pulse_rise"],
    "tsukigane": ["bell_toll"],
    "yomiakari": ["spirit_glide"],

    # 人間 NPC 9 体
    "chr_player":       ["throw_ball", "command", "cheer", "talk"],
    "chr_rival":        ["throw_ball", "command", "cheer", "talk"],
    "chr_professor":    ["throw_ball", "command", "cheer", "talk"],
    "chr_keeper":       ["throw_ball", "command", "cheer", "talk"],
    "chr_sailor":       ["throw_ball", "command", "cheer", "talk"],
    "chr_healer":       ["throw_ball", "command", "cheer", "talk"],
    "chr_shopkeeper":   ["throw_ball", "command", "cheer", "talk"],
    "chr_trainer_boy":     ["throw_ball", "command", "cheer", "talk"],
    "chr_trial_leader":    ["throw_ball", "command", "cheer", "talk"],

    # ── P4 大規模拡張 18 体 ──
    "chr_fisher":          ["throw_ball", "command", "cheer", "talk"],
    "chr_hiker":           ["throw_ball", "command", "cheer", "talk"],
    "chr_trial_ice":       ["throw_ball", "command", "cheer", "talk"],
    "chr_antagonist_boss": ["throw_ball", "command", "cheer", "talk"],
    "kiraseki":            ["earth_stomp"],
    "iouseki":             ["earth_stomp"],
    "nebukuro":            ["onsen_relax"],
    "samidare":            ["super_hop"],
    "chunpi":              ["takeoff", "fly_loop", "land", "dive_attack"],
    "kumotatsu":           ["pounce"],
    "karamusha":           ["blade_combo"],
    "tekage":              ["pounce"],
    "bonbori":             ["spirit_glide"],
    "birikura":            ["pulse_rise"],
    "ryuugane":            ["takeoff", "fly_loop", "land", "dive_attack"],
    "hoshiryu":            ["takeoff", "fly_loop", "land", "dive_attack"],
    "kagegatana":          ["blade_combo"],
    "shiroganezuru":       ["takeoff", "fly_loop", "land", "dive_attack"],
}


# ──────────────────────────────────────────────────────────────────────
# 2. 拡張クリップ（被弾詳細・技別・種族固有）ポーズ生成
# ──────────────────────────────────────────────────────────────────────

def ss(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / max(e1 - e0, 1e-6)))
    return t * t * (3.0 - 2.0 * t)


def env(u, t0, t1, t2, t3):
    if u <= t0 or u >= t3:
        return 0.0
    if u < t1:
        return ss(t0, t1, u)
    if u <= t2:
        return 1.0
    return 1.0 - ss(t2, t3, u)


def make_extended_clips(stem, bone_names, height, arch, params):
    """
    基本 7 クリップ（upgrade_motion.py の高品質実装をそのまま継承）に加え、
    細分化された被弾/回避/登場・技カテゴリ別（dash/shot/beam/ring/spot/buff）・
    種族固有モーション（離陸/飛行/着地/急降下・四股・ドラミング・腹鼓・釣鐘打等）を生成する。
    """
    H = height
    has = set(bone_names)
    loose_arms = params.get("loose_arms", 0.0) > 0.5
    is_quad = arch in ("quadruped_agile", "quadruped_heavy")
    is_serp = arch == "serpent_dragon"
    is_bird = arch == "bird"
    is_wdrag = arch == "winged_dragon"
    is_insect = arch == "insect_fairy"
    is_float = arch == "spirit_floater"
    is_human = arch == "human"

    def add_rot(p, name, rx=0.0, ry=0.0, rz=0.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = (t0, (r0[0] + rx, r0[1] + ry, r0[2] + rz), s0)

    def add_tr(p, name, tx=0.0, ty=0.0, tz=0.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = ((t0[0] + tx, t0[1] + ty, t0[2] + tz), r0, s0)

    def mul_sc(p, name, sx=1.0, sy=1.0, sz=1.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = (t0, r0, (s0[0] * sx, s0[1] * sy, s0[2] * sz))

    def tail_wave(p, ph, amp_y=0.25, amp_x=0.10, lift=0.0):
        for idx, nm in enumerate([n for n in ("tail_01", "tail_02", "tail_03", "flame_tail") if n in has]):
            lag = idx * 0.8
            g = 1.0 + idx * 0.35
            add_rot(p, nm, lift * (0.6 if idx == 0 else 0.4) + math.sin(ph - lag) * amp_x * g,
                    math.sin(ph - lag) * amp_y * g, math.cos(ph - lag) * amp_y * 0.25 * g)

    def wing_beat(p, ph, amp=0.65, base=0.08, tip_amp=0.45):
        # +rz が左翼上げ、-rz が左翼下げ
        flap = base + math.sin(ph) * amp
        tip = math.sin(ph - 0.80) * tip_amp
        add_rot(p, "wing_L", 0.12 * math.cos(ph), 0.0, flap)
        add_rot(p, "wing_R", 0.12 * math.cos(ph), 0.0, -flap)
        add_rot(p, "wing_tip_L", 0.0, 0.0, tip)
        add_rot(p, "wing_tip_R", 0.0, 0.0, -tip)
        add_rot(p, "wing_lower_L", 0.0, 0.0, base * 0.7 + math.sin(ph - 0.5) * amp * 0.78)
        add_rot(p, "wing_lower_R", 0.0, 0.0, -(base * 0.7 + math.sin(ph - 0.5) * amp * 0.78))

    def secondary(p, ph, amp=1.0):
        for idx, nm in enumerate(["tuft", "tuft_L", "tuft_R", "tuft_1", "tuft_2", "tuft_3", "tuft_4",
                                  "ear_L", "ear_R", "crest", "crown_fx", "crystal_crown", "hat", "cap",
                                  "cape_fx", "mane_fx", "flame_01", "flame_back"]):
            if nm not in has:
                continue
            sgn = -1.0 if nm.endswith("_R") else 1.0
            add_rot(p, nm, math.sin(ph - idx * 0.5) * 0.14 * amp, 0.0, math.cos(ph - idx * 0.5) * 0.12 * amp * sgn)

    # ── A. 基本 7 クリップ（upgrade_motion.py から取得） ──
    clips = list(um.make_pose_fn_factory(bone_names, height, arch, params))

    # ── B. 細分化された被弾・体勢崩れ・回避・登場（全 56 体） ──

    # 1) hit_heavy: 強攻撃／急所被弾での大きな吹き飛びのけぞり＆着地踏ん張り
    def clip_hit_heavy(u):
        p = {}
        launch = env(u, 0.0, 0.16, 0.42, 0.72)
        land_sq = env(u, 0.62, 0.76, 0.84, 1.0)
        add_tr(p, "body", 0.0, 0.10 * H * launch - 0.07 * H * land_sq, -0.28 * H * launch - 0.12 * H * land_sq)
        mul_sc(p, "body", 1.0 - 0.04 * launch + 0.08 * land_sq, 1.0 + 0.06 * launch - 0.10 * land_sq, 1.0 - 0.04 * launch + 0.08 * land_sq)
        add_rot(p, "body", -0.58 * launch + 0.18 * land_sq, 0.25 * launch, -0.24 * launch)
        add_rot(p, "chest", -0.45 * launch + 0.20 * land_sq, 0.18 * launch, 0.0)
        add_rot(p, "head", -0.60 * launch + 0.28 * land_sq, -0.25 * launch, 0.22 * launch)
        if loose_arms:
            add_tr(p, "arm_L", 0.14 * H * launch, 0.14 * H * launch, -0.18 * H * launch)
            add_tr(p, "arm_R", -0.14 * H * launch, 0.14 * H * launch, -0.18 * H * launch)
        else:
            add_rot(p, "arm_L", -1.15 * launch + 0.25 * land_sq, 0.0, 0.85 * launch)
            add_rot(p, "arm_R", -1.15 * launch + 0.25 * land_sq, 0.0, -0.85 * launch)
            add_rot(p, "forearm_L", -0.35 * launch - 0.50 * land_sq)
            add_rot(p, "forearm_R", -0.35 * launch - 0.50 * land_sq)
        add_rot(p, "leg_L", -0.55 * launch - 0.25 * land_sq); add_rot(p, "shin_L", 0.45 * launch + 0.60 * land_sq)
        add_rot(p, "leg_R", -0.35 * launch + 0.20 * land_sq); add_rot(p, "shin_R", 0.35 * launch + 0.45 * land_sq)
        add_rot(p, "leg_FL", -0.65 * launch); add_rot(p, "leg_FR", -0.65 * launch)
        add_rot(p, "leg_BL", 0.45 * launch); add_rot(p, "leg_BR", 0.45 * launch)
        if "wing_L" in has:
            add_rot(p, "wing_L", -0.35 * launch, 0.0, 0.70 * launch)
            add_rot(p, "wing_R", -0.35 * launch, 0.0, -0.70 * launch)
        tail_wave(p, u * 9.42, amp_y=0.60 * launch, lift=-0.50 * launch)
        return p

    # 2) break_loop: ブレイク状態（体勢崩れ・めまいフラフラのシームレスループ）
    def clip_break_loop(u):
        p = {}
        ph = 2.0 * math.pi * u
        sw = math.sin(ph)
        cw = math.cos(ph)
        add_tr(p, "body", sw * 0.055 * H, -0.09 * H + abs(cw) * 0.025 * H, cw * 0.025 * H)
        add_rot(p, "body", 0.24 + cw * 0.09, sw * 0.14, sw * 0.22)
        add_rot(p, "chest", 0.22 + math.sin(ph - 0.5) * 0.08, -sw * 0.12, sw * 0.16)
        add_rot(p, "head", 0.38 + cw * 0.14, math.sin(ph - 0.7) * 0.34, math.cos(ph - 0.4) * 0.24)
        if loose_arms:
            add_tr(p, "arm_L", 0.0, -0.10 * H + sw * 0.03 * H, 0.0)
            add_tr(p, "arm_R", 0.0, -0.10 * H - sw * 0.03 * H, 0.0)
        else:
            add_rot(p, "arm_L", 0.28 + sw * 0.18, 0.0, 0.20 + cw * 0.12)
            add_rot(p, "arm_R", 0.28 - sw * 0.18, 0.0, -0.20 - cw * 0.12)
            add_rot(p, "forearm_L", -0.15); add_rot(p, "forearm_R", -0.15)
        add_rot(p, "leg_L", -0.22 + sw * 0.08); add_rot(p, "shin_L", 0.48)
        add_rot(p, "leg_R", -0.22 - sw * 0.08); add_rot(p, "shin_R", 0.48)
        add_rot(p, "leg_FL", -0.20 + sw * 0.10); add_rot(p, "shin_FL", 0.45)
        add_rot(p, "leg_FR", -0.20 - sw * 0.10); add_rot(p, "shin_FR", 0.45)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.20, 0.0, -0.45 + sw * 0.12)
            add_rot(p, "wing_R", 0.20, 0.0, +0.45 + sw * 0.12)
        tail_wave(p, ph, amp_y=0.10, lift=-0.40)
        secondary(p, ph, amp=0.8)
        return p

    # 3) dodge: 素早い緊急回避（低く身を沈めて一気にステップ／ロール／羽ばたきかわし）
    def clip_dodge(u):
        p = {}
        d = env(u, 0.0, 0.20, 0.55, 0.96)
        add_tr(p, "body", 0.0, -0.11 * H * d if not is_float else 0.08 * H * d, 0.16 * H * d)
        mul_sc(p, "body", 1.0 - 0.08 * d, 1.0 - 0.12 * d, 1.0 + 0.18 * d)
        add_rot(p, "body", 0.46 * d, 0.0, 0.22 * math.sin(u * math.pi))
        add_rot(p, "chest", 0.22 * d, 0.0, 0.0)
        add_rot(p, "head", -0.35 * d, 0.0, 0.0)
        if not loose_arms:
            add_rot(p, "arm_L", 0.65 * d, 0.0, 0.28 * d)
            add_rot(p, "arm_R", 0.65 * d, 0.0, -0.28 * d)
            add_rot(p, "forearm_L", -0.80 * d); add_rot(p, "forearm_R", -0.80 * d)
        add_rot(p, "leg_L", -0.55 * d); add_rot(p, "shin_L", 0.95 * d)
        add_rot(p, "leg_R", 0.55 * d); add_rot(p, "shin_R", 0.65 * d)
        add_rot(p, "leg_FL", -0.60 * d); add_rot(p, "leg_FR", -0.60 * d)
        add_rot(p, "leg_BL", 0.65 * d); add_rot(p, "leg_BR", 0.65 * d)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.45 * d, 0.35 * d, -0.40 * d)
            add_rot(p, "wing_R", 0.45 * d, -0.35 * d, +0.40 * d)
        tail_wave(p, u * 6.28, amp_y=0.20, lift=-0.30 * d)
        return p

    # 4) enter: 登場・着地＆威嚇ポーズ
    def clip_enter(u):
        p = {}
        drop = 1.0 - ss(0.0, 0.30, u)
        sq = env(u, 0.22, 0.35, 0.44, 0.62)
        pose = env(u, 0.48, 0.66, 0.84, 1.0)
        add_tr(p, "body", 0.0, 0.35 * H * drop - 0.10 * H * sq + 0.04 * H * pose, 0.0)
        mul_sc(p, "body", 1.0 - 0.06 * drop + 0.10 * sq, 1.0 + 0.10 * drop - 0.12 * sq + 0.04 * pose, 1.0 - 0.06 * drop + 0.10 * sq)
        add_rot(p, "body", 0.25 * sq - 0.12 * pose, 0.0, 0.0)
        add_rot(p, "chest", 0.20 * sq - 0.20 * pose, 0.0, 0.0)
        add_rot(p, "head", 0.20 * sq - 0.26 * pose, 0.0, 0.0)
        add_rot(p, "jaw", 0.60 * pose)
        if not loose_arms:
            add_rot(p, "arm_L", -0.50 * drop - 1.15 * pose, 0.0, 0.65 * pose + 0.40 * drop)
            add_rot(p, "arm_R", -0.50 * drop - 1.15 * pose, 0.0, -0.65 * pose - 0.40 * drop)
            add_rot(p, "forearm_L", -0.65 * pose); add_rot(p, "forearm_R", -0.65 * pose)
        add_rot(p, "leg_L", -0.35 * sq); add_rot(p, "shin_L", 0.70 * sq)
        add_rot(p, "leg_R", -0.35 * sq); add_rot(p, "shin_R", 0.70 * sq)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.0, 0.0, 0.55 * drop + 0.50 * pose)
            add_rot(p, "wing_R", 0.0, 0.0, -0.55 * drop - 0.50 * pose)
        tail_wave(p, u * 6.28, amp_y=0.35, lift=0.35 * pose)
        return p

    clips.extend([
        ("hit_heavy",  0.78, 17, clip_hit_heavy),
        ("break_loop", 1.60, 21, clip_break_loop),
        ("dodge",      0.45, 13, clip_dodge),
        ("enter",      0.85, 17, clip_enter),
    ])

    # ── C. 技カテゴリ別モーション（モンスター全 47 体：defs.ts の全 HitShape 対応） ──
    if not is_human:
        # 5) skill_dash: 突進技（低く身構え → 水平弾丸突撃 → 急ブレーキ）
        def clip_skill_dash(u):
            p = {}
            coil = env(u, 0.0, 0.22, 0.30, 0.42)
            rush = env(u, 0.30, 0.44, 0.74, 0.90)
            brk = env(u, 0.76, 0.86, 0.90, 1.0)
            add_tr(p, "body", 0.0, -0.09 * H * coil + 0.05 * H * rush - 0.03 * H * brk, -0.14 * H * coil + 0.30 * H * rush)
            mul_sc(p, "body", 1.0 + 0.08 * coil - 0.08 * rush, 1.0 - 0.10 * coil - 0.05 * rush, 1.0 - 0.06 * coil + 0.16 * rush)
            add_rot(p, "body", -0.18 * coil + 0.48 * rush - 0.22 * brk, 0.0, 0.0)
            add_rot(p, "chest", -0.14 * coil + 0.22 * rush, 0.0, 0.0)
            add_rot(p, "head", 0.15 * coil - 0.36 * rush, 0.0, 0.0)
            if not loose_arms:
                add_rot(p, "arm_L", -0.45 * coil + 0.85 * rush, 0.0, 0.28 * rush)
                add_rot(p, "arm_R", -0.45 * coil + 0.85 * rush, 0.0, -0.28 * rush)
                add_rot(p, "forearm_L", -0.60 * coil); add_rot(p, "forearm_R", -0.60 * coil)
            add_rot(p, "leg_L", -0.35 * coil + 0.65 * rush); add_rot(p, "shin_L", 0.70 * coil + 0.30 * rush)
            add_rot(p, "leg_R", -0.35 * coil + 0.35 * rush); add_rot(p, "shin_R", 0.70 * coil + 0.50 * rush)
            add_rot(p, "leg_FL", -0.50 * coil + 0.55 * rush); add_rot(p, "leg_FR", -0.50 * coil + 0.55 * rush)
            add_rot(p, "leg_BL", 0.45 * coil + 0.70 * rush); add_rot(p, "leg_BR", 0.45 * coil + 0.70 * rush)
            if "wing_L" in has:
                add_rot(p, "wing_L", 0.40 * rush, 0.45 * rush, -0.30 * rush)
                add_rot(p, "wing_R", 0.40 * rush, -0.45 * rush, +0.30 * rush)
            tail_wave(p, u * 12.56, amp_y=0.20, lift=-0.45 * rush)
            return p

        # 6) skill_shot: 弾発射技（息を吸い胸を張る → 口/手から鋭く射出＆反動）
        def clip_skill_shot(u):
            p = {}
            inh = env(u, 0.0, 0.28, 0.36, 0.48)
            fire = env(u, 0.38, 0.52, 0.68, 0.96)
            add_tr(p, "body", 0.0, 0.03 * H * inh, -0.09 * H * inh + 0.12 * H * fire)
            mul_sc(p, "chest" if "chest" in has else "body", 1.0 + 0.08 * inh, 1.0 + 0.06 * inh, 1.0 + 0.08 * inh)
            add_rot(p, "body", -0.22 * inh + 0.24 * fire, 0.0, 0.0)
            add_rot(p, "chest", -0.26 * inh + 0.28 * fire, 0.0, 0.0)
            add_rot(p, "neck", -0.25 * inh + 0.32 * fire, 0.0, 0.0)
            add_rot(p, "head", -0.34 * inh + 0.36 * fire, 0.0, 0.0)
            add_rot(p, "jaw", 0.18 * inh + 0.70 * fire)
            if loose_arms:
                add_tr(p, "arm_L", 0.0, 0.04 * H * inh, -0.08 * H * inh + 0.24 * H * fire)
                add_tr(p, "arm_R", 0.0, 0.04 * H * inh, -0.08 * H * inh + 0.24 * H * fire)
            else:
                add_rot(p, "arm_L", 0.35 * inh - 1.15 * fire, 0.0, 0.25 * inh + 0.10 * fire)
                add_rot(p, "arm_R", 0.35 * inh - 1.15 * fire, 0.0, -0.25 * inh - 0.10 * fire)
                add_rot(p, "forearm_L", -0.70 * inh - 0.10 * fire)
                add_rot(p, "forearm_R", -0.70 * inh - 0.10 * fire)
            tail_wave(p, u * 6.28, amp_y=0.25, lift=0.35 * inh - 0.25 * fire)
            return p

        # 7) skill_beam: ビーム技（深い踏ん張りチャージ → 口/胸から高圧連続照射＋反動微振動）
        def clip_skill_beam(u):
            p = {}
            chg = env(u, 0.0, 0.26, 0.34, 0.44)
            beam = env(u, 0.36, 0.46, 0.80, 0.98)
            vib = math.sin(u * 65.0) * 0.025 * beam
            add_tr(p, "body", vib * H * 0.4, -0.07 * H * chg - 0.03 * H * beam, -0.10 * H * chg - 0.06 * H * beam)
            mul_sc(p, "chest" if "chest" in has else "body", 1.0 + 0.08 * chg, 1.0 + 0.05 * beam, 1.0 + 0.08 * chg)
            add_rot(p, "body", -0.24 * chg - 0.12 * beam, 0.0, vib)
            add_rot(p, "chest", -0.32 * chg + 0.22 * beam, 0.0, -vib)
            add_rot(p, "neck", -0.30 * chg + 0.24 * beam, 0.0, 0.0)
            add_rot(p, "head", -0.38 * chg + 0.16 * beam + vib * 1.4, 0.0, 0.0)
            add_rot(p, "jaw", 0.88 * beam)
            if loose_arms:
                add_tr(p, "arm_L", 0.10 * H * beam, 0.06 * H * beam, 0.26 * H * beam)
                add_tr(p, "arm_R", -0.10 * H * beam, 0.06 * H * beam, 0.26 * H * beam)
            else:
                add_rot(p, "arm_L", -0.50 * chg - 1.35 * beam, 0.0, -0.20 * chg + 0.35 * beam)
                add_rot(p, "arm_R", -0.50 * chg - 1.35 * beam, 0.0, +0.20 * chg - 0.35 * beam)
                add_rot(p, "forearm_L", -0.85 * chg - 0.10 * beam)
                add_rot(p, "forearm_R", -0.85 * chg - 0.10 * beam)
            add_rot(p, "leg_L", -0.38 * beam); add_rot(p, "shin_L", 0.55 * beam)
            add_rot(p, "leg_R", 0.28 * beam); add_rot(p, "shin_R", 0.42 * beam)
            if "wing_L" in has:
                add_rot(p, "wing_L", 0.0, 0.0, -0.35 * chg + 0.55 * beam + vib * 3.0)
                add_rot(p, "wing_R", 0.0, 0.0, +0.35 * chg - 0.55 * beam - vib * 3.0)
            tail_wave(p, u * 18.84, amp_y=0.35, lift=0.30 * beam)
            return p

        # 8) skill_ring: 周囲衝撃波技（跳躍溜め → 地面へ叩きつけ／360°回転衝撃解放）
        def clip_skill_ring(u):
            p = {}
            up = env(u, 0.0, 0.28, 0.38, 0.52)
            slam = env(u, 0.44, 0.56, 0.74, 0.98)
            spin = ss(0.32, 0.78, u) * (2.0 * math.pi) if (is_float or arch in ("hopper_blob", "insect_fairy")) else 0.0
            add_tr(p, "body", 0.0, 0.22 * H * up - 0.10 * H * slam, 0.0)
            mul_sc(p, "body", 1.0 - 0.08 * up + 0.16 * slam, 1.0 + 0.12 * up - 0.18 * slam, 1.0 - 0.08 * up + 0.16 * slam)
            add_rot(p, "body", -0.20 * up + 0.28 * slam, spin, 0.0)
            add_rot(p, "chest", -0.22 * up + 0.26 * slam, 0.0, 0.0)
            add_rot(p, "head", -0.24 * up + 0.20 * slam, 0.0, 0.0)
            if loose_arms:
                add_tr(p, "arm_L", 0.22 * H * slam, 0.14 * H * up - 0.06 * H * slam, 0.0)
                add_tr(p, "arm_R", -0.22 * H * slam, 0.14 * H * up - 0.06 * H * slam, 0.0)
            else:
                add_rot(p, "arm_L", -1.90 * up - 0.35 * slam, 0.0, 0.35 * up + 0.85 * slam)
                add_rot(p, "arm_R", -1.90 * up - 0.35 * slam, 0.0, -0.35 * up - 0.85 * slam)
            add_rot(p, "leg_L", -0.35 * slam); add_rot(p, "shin_L", 0.70 * slam)
            add_rot(p, "leg_R", -0.35 * slam); add_rot(p, "shin_R", 0.70 * slam)
            add_rot(p, "leg_FL", -0.75 * up + 0.30 * slam); add_rot(p, "leg_FR", -0.75 * up + 0.30 * slam)
            if "wing_L" in has:
                add_rot(p, "wing_L", 0.0, 0.0, 0.65 * up - 0.50 * slam)
                add_rot(p, "wing_R", 0.0, 0.0, -0.65 * up + 0.50 * slam)
            tail_wave(p, u * 12.56, amp_y=0.50)
            secondary(p, u * 12.56, amp=2.2)
            return p

        # 9) skill_spot: 遠隔召喚技（天へ祈り/掲げ → 一気に振り下ろして雷・隕石・根を落とす）
        def clip_skill_spot(u):
            p = {}
            call = env(u, 0.0, 0.30, 0.44, 0.58)
            drop = env(u, 0.50, 0.62, 0.78, 0.98)
            add_tr(p, "body", 0.0, 0.06 * H * call - 0.05 * H * drop, 0.0)
            add_rot(p, "body", -0.18 * call + 0.22 * drop, 0.0, 0.0)
            add_rot(p, "chest", -0.24 * call + 0.24 * drop, 0.0, 0.0)
            add_rot(p, "head", -0.45 * call + 0.32 * drop, 0.0, 0.0)
            if loose_arms:
                add_tr(p, "arm_L", 0.06 * H * call, 0.20 * H * call - 0.10 * H * drop, 0.10 * H * drop)
                add_tr(p, "arm_R", -0.06 * H * call, 0.20 * H * call - 0.10 * H * drop, 0.10 * H * drop)
            else:
                add_rot(p, "arm_L", -2.35 * call - 0.70 * drop, 0.0, 0.35 * call)
                add_rot(p, "arm_R", -2.35 * call - 0.70 * drop, 0.0, -0.35 * call)
                add_rot(p, "forearm_L", -0.35 * call - 0.25 * drop)
                add_rot(p, "forearm_R", -0.35 * call - 0.25 * drop)
            if "wing_L" in has:
                add_rot(p, "wing_L", 0.0, 0.0, 0.70 * call - 0.35 * drop)
                add_rot(p, "wing_R", 0.0, 0.0, -0.70 * call + 0.35 * drop)
            secondary(p, u * 12.56, amp=2.0)
            return p

        # 10) skill_buff: 自己強化・回復技（優雅な深呼吸／力強いガッツ・舞い）
        def clip_skill_buff(u):
            p = {}
            ph = 2.0 * math.pi * u
            swell = env(u, 0.10, 0.38, 0.65, 0.96)
            add_tr(p, "body", 0.0, math.sin(u * math.pi) * 0.07 * H, 0.0)
            mul_sc(p, "chest" if "chest" in has else "body", 1.0 + 0.08 * swell, 1.0 + 0.10 * swell, 1.0 + 0.08 * swell)
            add_rot(p, "body", -0.14 * swell, math.sin(ph) * 0.22, 0.0)
            add_rot(p, "chest", -0.22 * swell, math.sin(ph) * 0.18, 0.0)
            add_rot(p, "head", -0.28 * swell, math.sin(ph * 2.0) * 0.16, 0.0)
            if not loose_arms:
                add_rot(p, "arm_L", -1.25 * swell, 0.0, 0.65 * swell)
                add_rot(p, "arm_R", -1.25 * swell, 0.0, -0.65 * swell)
                add_rot(p, "forearm_L", -0.85 * swell); add_rot(p, "forearm_R", -0.85 * swell)
            if "wing_L" in has:
                wing_beat(p, ph * 2.0, amp=0.45, base=0.25, tip_amp=0.30)
            tail_wave(p, ph * 2.0, amp_y=0.38, lift=0.35 * swell)
            secondary(p, ph * 2.0, amp=1.8)
            return p

        clips.extend([
            ("skill_dash", 0.90, 19, clip_skill_dash),
            ("skill_shot", 0.68, 15, clip_skill_shot),
            ("skill_beam", 1.28, 23, clip_skill_beam),
            ("skill_ring", 1.02, 19, clip_skill_ring),
            ("skill_spot", 1.08, 19, clip_skill_spot),
            ("skill_buff", 1.10, 19, clip_skill_buff),
        ])

    # ── D. 種族固有・生態モーション ──
    uniques = SPECIES_UNIQUE_MAP.get(stem, [])
    fly_h = 0.72 * H if (is_wdrag or is_serp) else (0.62 * H if is_bird else 0.48 * H)

    # 1) 飛行系 4 種：takeoff / fly_loop / land / dive_attack
    if "takeoff" in uniques:
        def clip_takeoff(u):
            p = {}
            crouch = env(u, 0.0, 0.18, 0.24, 0.36)
            rise = ss(0.24, 0.92, u)
            alt = -0.10 * H * crouch + fly_h * rise + math.sin(u * 4.0 * math.pi) * 0.05 * H * rise
            add_tr(p, "body", 0.0, alt, 0.05 * H * rise)
            if is_serp:
                # 東洋龍：とぐろを巻いて天へ昇る
                add_rot(p, "body", 0.22 * crouch - 0.30 * rise, math.sin(u * 2.0 * math.pi) * 0.45 * rise, math.cos(u * 2.0 * math.pi) * 0.15 * rise)
                add_rot(p, "chest", -0.25 * rise, math.sin(u * 2.0 * math.pi - 0.7) * 0.35 * rise, 0.0)
                add_rot(p, "neck", -0.20 * rise, math.sin(u * 2.0 * math.pi - 1.3) * 0.25 * rise, 0.0)
                add_rot(p, "head", -0.15 * rise, 0.0, 0.0)
                add_rot(p, "leg_FL", 0.55 * rise); add_rot(p, "leg_FR", 0.55 * rise)
                add_rot(p, "leg_BL", 0.65 * rise); add_rot(p, "leg_BR", 0.65 * rise)
                tail_wave(p, u * 4.0 * math.pi, amp_y=0.55, amp_x=0.25, lift=-0.25 * rise)
            else:
                add_rot(p, "body", 0.30 * crouch - 0.22 * rise + 0.18 * ss(0.65, 1.0, u), 0.0, 0.0)
                add_rot(p, "chest", 0.14 * crouch - 0.12 * rise, 0.0, 0.0)
                add_rot(p, "head", -0.20 * crouch - 0.10 * rise, 0.0, 0.0)
                # 強い羽ばたき 3 回で一気に飛び立つ！
                wing_beat(p, u * 6.0 * math.pi - 0.6, amp=0.82 * (0.3 + 0.7 * rise), base=0.10, tip_amp=0.52)
                # 蹴り出し → 空中で脚を後ろへ格納
                add_rot(p, "leg_L", -0.45 * crouch + 0.65 * rise); add_rot(p, "shin_L", 0.85 * crouch + 0.55 * rise)
                add_rot(p, "leg_R", -0.45 * crouch + 0.65 * rise); add_rot(p, "shin_R", 0.85 * crouch + 0.55 * rise)
                tail_wave(p, u * 6.0 * math.pi, amp_y=0.25, amp_x=0.20, lift=-0.22 * rise)
            return p

        def clip_fly_loop(u):
            p = {}
            ph = 2.0 * math.pi * u
            if is_serp:
                # 雲海を優雅に泳ぐ東洋龍の飛翔ループ
                add_tr(p, "body", math.sin(ph) * 0.08 * H, fly_h + math.sin(ph * 2.0) * 0.07 * H, 0.0)
                add_rot(p, "body", 0.18 + math.sin(ph * 2.0) * 0.10, math.sin(ph) * 0.34, math.cos(ph) * 0.16)
                add_rot(p, "chest", -0.10 + math.sin(ph * 2.0 - 0.7) * 0.10, math.sin(ph - 0.8) * 0.38, -math.cos(ph) * 0.10)
                add_rot(p, "neck", -0.06, math.sin(ph - 1.4) * 0.28, 0.0)
                add_rot(p, "head", -0.12, math.sin(ph - 2.0) * 0.16, 0.0)
                add_rot(p, "leg_FL", 0.55 + math.sin(ph) * 0.12); add_rot(p, "leg_FR", 0.55 - math.sin(ph) * 0.12)
                add_rot(p, "leg_BL", 0.65 - math.sin(ph) * 0.12); add_rot(p, "leg_BR", 0.65 + math.sin(ph) * 0.12)
                tail_wave(p, ph, amp_y=0.58, amp_x=0.26, lift=-0.20)
                secondary(p, ph * 2.0, amp=1.8)
            else:
                # 高高度での本格的な羽ばたき飛行ループ（体の上下は翼の打ち下ろしから 90° 遅れて浮く！）
                beats = 3.0 if is_insect else 1.0
                bob = math.sin(ph * beats - 1.35) * (0.045 if is_insect else 0.085) * H
                add_tr(p, "body", math.sin(ph) * 0.025 * H, fly_h + bob, 0.0)
                add_rot(p, "body", (0.34 if is_bird else 0.26) + math.sin(ph * beats) * 0.08, 0.0, math.sin(ph) * 0.08)
                add_rot(p, "chest", -0.06 + math.sin(ph * beats - 0.4) * 0.08, 0.0, 0.0)
                add_rot(p, "head", -(0.24 if is_bird else 0.18) + math.sin(ph * beats - 0.6) * 0.06, math.sin(ph) * 0.08, 0.0)
                wing_beat(p, ph * beats, amp=0.78, base=0.06, tip_amp=0.52)
                add_rot(p, "leg_L", 0.68 + math.sin(ph) * 0.08); add_rot(p, "shin_L", 0.55)
                add_rot(p, "leg_R", 0.68 + math.sin(ph + 0.5) * 0.08); add_rot(p, "shin_R", 0.55)
                tail_wave(p, ph * beats, amp_y=0.20, amp_x=0.18, lift=-0.22)
            return p

        def clip_land(u):
            p = {}
            desc = 1.0 - ss(0.05, 0.72, u)
            flare = env(u, 0.28, 0.50, 0.64, 0.86)
            touch = env(u, 0.66, 0.78, 0.84, 1.0)
            add_tr(p, "body", 0.0, fly_h * desc - 0.08 * H * touch, 0.0)
            add_rot(p, "body", 0.24 * desc - 0.30 * flare + 0.16 * touch, 0.0, 0.0)
            add_rot(p, "chest", -0.18 * flare + 0.14 * touch, 0.0, 0.0)
            add_rot(p, "head", -0.14 * desc + 0.18 * flare, 0.0, 0.0)
            if not is_serp:
                # 翼を前上へ大きく広げてエアブレーキ減速 → 着地してスッと畳む
                add_rot(p, "wing_L", -0.35 * flare, -0.30 * flare, 0.65 * flare + math.sin(u * 4.0 * math.pi) * 0.30 * desc)
                add_rot(p, "wing_R", -0.35 * flare, +0.30 * flare, -0.65 * flare - math.sin(u * 4.0 * math.pi) * 0.30 * desc)
                add_rot(p, "wing_tip_L", 0.0, 0.0, 0.35 * flare)
                add_rot(p, "wing_tip_R", 0.0, 0.0, -0.35 * flare)
                # 足を前方下へ伸ばして着地クッション
                add_rot(p, "leg_L", 0.55 * desc - 0.45 * flare - 0.28 * touch)
                add_rot(p, "shin_L", 0.45 * desc + 0.65 * touch)
                add_rot(p, "leg_R", 0.55 * desc - 0.45 * flare - 0.28 * touch)
                add_rot(p, "shin_R", 0.45 * desc + 0.65 * touch)
            else:
                add_rot(p, "body", 0.0, math.sin(u * 2.0 * math.pi) * 0.30 * desc, 0.0)
                tail_wave(p, u * 4.0 * math.pi, amp_y=0.45 * desc)
            return p

        def clip_dive_attack(u):
            p = {}
            climb = env(u, 0.0, 0.24, 0.34, 0.46)
            dive = env(u, 0.38, 0.54, 0.72, 0.90)
            pull = env(u, 0.72, 0.86, 0.92, 1.0)
            add_tr(p, "body", 0.0, fly_h * 0.95 * climb + 0.14 * H * dive + 0.18 * H * pull, -0.14 * H * climb + 0.34 * H * dive)
            add_rot(p, "body", -0.35 * climb + 0.75 * dive - 0.30 * pull, 0.0, 0.0)
            add_rot(p, "chest", -0.20 * climb + 0.24 * dive, 0.0, 0.0)
            add_rot(p, "head", -0.15 * climb - 0.35 * dive, 0.0, 0.0)
            if not is_serp:
                # 急降下中は翼を鋭く後方へすぼめ、引き上げ時に大きく広げる
                add_rot(p, "wing_L", 0.55 * dive, 0.50 * dive, 0.75 * climb - 0.45 * dive + 0.65 * pull)
                add_rot(p, "wing_R", 0.55 * dive, -0.50 * dive, -0.75 * climb + 0.45 * dive - 0.65 * pull)
                add_rot(p, "leg_L", -0.60 * dive); add_rot(p, "leg_R", -0.60 * dive)
            tail_wave(p, u * 8.0 * math.pi, amp_y=0.35, lift=-0.40 * dive)
            return p

        clips.extend([
            ("takeoff",     0.95, 21, clip_takeoff),
            ("fly_loop",    0.85, 19, clip_fly_loop),
            ("land",        0.95, 21, clip_land),
            ("dive_attack", 1.05, 21, clip_dive_attack),
        ])

    # 2) カモノハシ・水鳥系: swim_dash / splash_shake
    if "swim_dash" in uniques:
        def clip_swim_dash(u):
            p = {}
            ph = 2.0 * math.pi * u
            add_tr(p, "body", 0.0, -0.12 * H + math.sin(ph * 2.0) * 0.025 * H, 0.04 * H)
            add_rot(p, "body", 0.78 + math.sin(ph) * 0.06, math.sin(ph) * 0.14, math.cos(ph) * 0.08)
            add_rot(p, "head", -0.62 + math.sin(ph * 2.0) * 0.05, -math.sin(ph) * 0.10, 0.0)
            add_rot(p, "arm_L", 0.55 + math.sin(ph) * 0.50, 0.0, 0.35)
            add_rot(p, "arm_R", 0.55 - math.sin(ph) * 0.50, 0.0, -0.35)
            add_rot(p, "leg_L", 0.85 + math.sin(ph) * 0.45); add_rot(p, "leg_R", 0.85 - math.sin(ph) * 0.45)
            tail_wave(p, ph * 2.0, amp_y=0.45, amp_x=0.22)
            return p

        def clip_splash_shake(u):
            p = {}
            sh = env(u, 0.12, 0.24, 0.78, 0.94)
            w = math.sin(u * 10.0 * math.pi) * sh
            add_tr(p, "body", 0.0, abs(math.sin(u * 4.0 * math.pi)) * 0.05 * H * sh, 0.0)
            add_rot(p, "body", 0.12 * sh, w * 0.32, w * 0.22)
            add_rot(p, "chest", 0.0, -w * 0.40, -w * 0.20)
            add_rot(p, "head", -0.10 * sh, w * 0.58, w * 0.30)
            add_rot(p, "arm_L", -0.35 * sh, 0.0, 0.55 * sh + w * 0.25)
            add_rot(p, "arm_R", -0.35 * sh, 0.0, -0.55 * sh + w * 0.25)
            tail_wave(p, u * 10.0 * math.pi, amp_y=0.65 * sh)
            return p

        clips.extend([
            ("swim_dash",    0.85, 19, clip_swim_dash),
            ("splash_shake", 0.95, 21, clip_splash_shake),
        ])

    # 3) カエル大跳躍: super_hop
    if "super_hop" in uniques:
        def clip_super_hop(u):
            p = {}
            sq = env(u, 0.0, 0.20, 0.26, 0.38)
            air = env(u, 0.26, 0.48, 0.62, 0.84)
            land_s = env(u, 0.78, 0.88, 0.92, 1.0)
            add_tr(p, "body", 0.0, -0.09 * H * sq + 0.68 * H * air - 0.08 * H * land_s, 0.15 * H * air)
            mul_sc(p, "body", 1.0 + 0.18 * sq - 0.12 * air + 0.16 * land_s, 1.0 - 0.22 * sq + 0.22 * air - 0.20 * land_s, 1.0 + 0.18 * sq - 0.12 * air + 0.16 * land_s)
            add_rot(p, "body", 0.25 * sq - 0.35 * air + 0.28 * land_s, 0.0, 0.0)
            add_rot(p, "leg_FL", -0.55 * air); add_rot(p, "leg_FR", -0.55 * air)
            add_rot(p, "leg_BL", 0.95 * air); add_rot(p, "leg_BR", 0.95 * air)
            secondary(p, u * 6.28, amp=2.0)
            return p
        clips.append(("super_hop", 1.05, 21, clip_super_hop))

    # 4) 力士四股踏み: shiko_stomp
    if "shiko_stomp" in uniques:
        def clip_shiko_stomp(u):
            p = {}
            liftL = env(u, 0.02, 0.20, 0.30, 0.42)
            stompL = env(u, 0.38, 0.44, 0.50, 0.58)
            liftR = env(u, 0.52, 0.68, 0.78, 0.88)
            stompR = env(u, 0.84, 0.90, 0.94, 1.0)
            stomp = stompL + stompR
            add_tr(p, "body", -0.06 * H * liftL + 0.06 * H * liftR, -0.10 * H * stomp + 0.03 * H * (liftL + liftR), 0.0)
            add_rot(p, "body", 0.18 * stomp, 0.0, -0.28 * liftL + 0.28 * liftR)
            add_rot(p, "chest", 0.12 * stomp, 0.0, 0.12 * liftL - 0.12 * liftR)
            add_rot(p, "leg_L", -0.75 * liftL - 0.35 * stomp, 0.0, 0.65 * liftL)
            add_rot(p, "shin_L", 0.35 * liftL + 0.65 * stomp)
            add_rot(p, "leg_R", -0.75 * liftR - 0.35 * stomp, 0.0, -0.65 * liftR)
            add_rot(p, "shin_R", 0.35 * liftR + 0.65 * stomp)
            add_rot(p, "arm_L", -0.85 * stomp - 0.40 * liftL, 0.0, 0.55 * liftL + 0.25 * stomp)
            add_rot(p, "arm_R", -0.85 * stomp - 0.40 * liftR, 0.0, -0.55 * liftR - 0.25 * stomp)
            return p
        clips.append(("shiko_stomp", 1.45, 25, clip_shiko_stomp))

    # 5) 太鼓連打: drum_beat
    if "drum_beat" in uniques:
        def clip_drum_beat(u):
            p = {}
            ph = u * 8.0 * math.pi
            a = env(u, 0.0, 0.12, 0.86, 1.0)
            add_tr(p, "body", 0.0, abs(math.sin(ph * 0.5)) * 0.05 * H * a, 0.0)
            add_rot(p, "body", 0.10 * a, math.sin(ph * 0.5) * 0.12 * a, math.sin(ph * 0.5) * 0.08 * a)
            add_rot(p, "head", math.sin(ph) * 0.10 * a, 0.0, 0.0)
            add_rot(p, "arm_L", (-1.15 + math.sin(ph) * 0.65) * a, 0.0, 0.20 * a)
            add_rot(p, "arm_R", (-1.15 - math.sin(ph) * 0.65) * a, 0.0, -0.20 * a)
            add_rot(p, "forearm_L", (-0.75 - math.sin(ph) * 0.35) * a)
            add_rot(p, "forearm_R", (-0.75 + math.sin(ph) * 0.35) * a)
            return p
        clips.append(("drum_beat", 1.15, 25, clip_drum_beat))

    # 6) 綿毛浮遊: puff_float
    if "puff_float" in uniques:
        def clip_puff_float(u):
            p = {}
            alt = math.sin(u * math.pi)
            add_tr(p, "body", math.sin(u * 2.0 * math.pi) * 0.10 * H * alt, 0.48 * H * alt, 0.0)
            mul_sc(p, "body", 1.0 + 0.12 * alt, 1.0 + 0.08 * alt, 1.0 + 0.12 * alt)
            add_rot(p, "body", 0.0, u * 2.0 * math.pi, math.sin(u * 2.0 * math.pi) * 0.16)
            secondary(p, u * 4.0 * math.pi, amp=2.2)
            return p
        clips.append(("puff_float", 1.50, 23, clip_puff_float))

    # 7) 転がり体当たり: roll_tackle
    if "roll_tackle" in uniques:
        def clip_roll_tackle(u):
            p = {}
            roll = ss(0.16, 0.84, u) * 2.0 * math.pi
            fwd = env(u, 0.16, 0.50, 0.70, 0.94)
            add_tr(p, "body", 0.0, 0.08 * H * math.sin(u * math.pi), 0.28 * H * fwd)
            add_rot(p, "body", roll, 0.0, 0.0)
            add_rot(p, "arm_L", 0.60 * fwd, 0.0, -0.45 * fwd)
            add_rot(p, "arm_R", 0.60 * fwd, 0.0, +0.45 * fwd)
            return p
        clips.append(("roll_tackle", 0.95, 21, clip_roll_tackle))

    # 8) 飛びかかり: pounce
    if "pounce" in uniques:
        def clip_pounce(u):
            p = {}
            stalk = env(u, 0.0, 0.24, 0.34, 0.46)
            leap = env(u, 0.38, 0.56, 0.70, 0.88)
            wig = math.sin(u * 28.0) * 0.10 * stalk
            add_tr(p, "body", 0.0, -0.10 * H * stalk + 0.32 * H * leap, -0.14 * H * stalk + 0.32 * H * leap)
            add_rot(p, "body", 0.16 * stalk - 0.25 * leap, wig, wig)
            add_rot(p, "chest", 0.18 * stalk + 0.22 * leap, 0.0, 0.0)
            add_rot(p, "head", -0.25 * stalk + 0.18 * leap, 0.0, 0.0)
            add_rot(p, "leg_FL", -0.65 * stalk - 0.95 * leap); add_rot(p, "leg_FR", -0.65 * stalk - 0.95 * leap)
            add_rot(p, "leg_BL", 0.55 * stalk + 0.85 * leap); add_rot(p, "leg_BR", 0.55 * stalk + 0.85 * leap)
            tail_wave(p, u * 10.0 * math.pi, amp_y=0.55, lift=0.45 * stalk - 0.35 * leap)
            return p
        clips.append(("pounce", 1.05, 21, clip_pounce))

    # 9) 鹿の立ち上がり角薙ぎ: antler_rear
    if "antler_rear" in uniques:
        def clip_antler_rear(u):
            p = {}
            rear = env(u, 0.04, 0.32, 0.52, 0.72)
            sweep = env(u, 0.58, 0.72, 0.82, 0.98)
            add_tr(p, "body", 0.0, 0.16 * H * rear - 0.04 * H * sweep, 0.10 * H * sweep)
            add_rot(p, "body", -0.58 * rear + 0.22 * sweep, 0.0, 0.0)
            add_rot(p, "chest", -0.25 * rear + 0.26 * sweep, 0.0, 0.0)
            add_rot(p, "neck", -0.22 * rear + 0.32 * sweep, 0.0, 0.0)
            add_rot(p, "head", 0.20 * rear + 0.42 * sweep, math.sin(u * 4.0 * math.pi) * 0.25 * sweep, 0.0)
            add_rot(p, "leg_FL", -0.95 * rear); add_rot(p, "shin_FL", 1.15 * rear)
            add_rot(p, "leg_FR", -0.80 * rear); add_rot(p, "shin_FR", 0.95 * rear)
            add_rot(p, "leg_BL", 0.40 * rear); add_rot(p, "leg_BR", 0.40 * rear)
            return p
        clips.append(("antler_rear", 1.25, 21, clip_antler_rear))

    # 10) 前足掻き＆大地踏みつけ: earth_stomp
    if "earth_stomp" in uniques:
        def clip_earth_stomp(u):
            p = {}
            paw = env(u, 0.0, 0.12, 0.48, 0.58)
            rear = env(u, 0.52, 0.68, 0.74, 0.84)
            slam = env(u, 0.76, 0.86, 0.92, 1.0)
            add_tr(p, "body", 0.0, 0.12 * H * rear - 0.08 * H * slam, 0.10 * H * slam)
            add_rot(p, "body", 0.12 * paw - 0.32 * rear + 0.24 * slam, 0.0, 0.0)
            add_rot(p, "head", 0.28 * paw - 0.35 * rear + 0.42 * slam, 0.0, 0.0)
            add_rot(p, "leg_FL", math.sin(u * 8.0 * math.pi) * 0.55 * paw - 0.75 * rear + 0.30 * slam)
            add_rot(p, "shin_FL", 0.75 * paw + 0.85 * rear)
            add_rot(p, "leg_FR", -0.75 * rear + 0.30 * slam); add_rot(p, "shin_FR", 0.85 * rear)
            return p
        clips.append(("earth_stomp", 1.35, 23, clip_earth_stomp))

    # 11) 温泉くつろぎ: onsen_relax
    if "onsen_relax" in uniques:
        def clip_onsen_relax(u):
            p = {}
            ph = 2.0 * math.pi * u
            sit = env(u, 0.0, 0.24, 0.78, 1.0)
            add_tr(p, "body", 0.0, -0.14 * H * sit + math.sin(ph * 2.0) * 0.015 * H, 0.0)
            mul_sc(p, "body", 1.0 + 0.08 * sit, 1.0 - 0.08 * sit, 1.0 + 0.06 * sit)
            add_rot(p, "head", 0.10 * sit + math.sin(ph) * 0.06, math.sin(ph) * 0.18, math.cos(ph) * 0.10)
            add_rot(p, "leg_FL", -0.65 * sit); add_rot(p, "shin_FL", 1.10 * sit)
            add_rot(p, "leg_FR", -0.65 * sit); add_rot(p, "shin_FR", 1.10 * sit)
            add_rot(p, "leg_BL", 0.65 * sit); add_rot(p, "shin_BL", -0.95 * sit)
            add_rot(p, "leg_BR", 0.65 * sit); add_rot(p, "shin_BR", -0.95 * sit)
            secondary(p, ph, amp=1.2)
            return p
        clips.append(("onsen_relax", 2.20, 23, clip_onsen_relax))

    # 12) 3 連斬撃: blade_combo
    if "blade_combo" in uniques:
        def clip_blade_combo(u):
            p = {}
            s1 = env(u, 0.04, 0.18, 0.24, 0.36)
            s2 = env(u, 0.32, 0.46, 0.54, 0.66)
            s3 = env(u, 0.60, 0.74, 0.86, 0.98)
            add_tr(p, "body", 0.0, -0.04 * H * (s1 + s2) + 0.06 * H * s3, 0.10 * H * s1 + 0.14 * H * s2 + 0.22 * H * s3)
            add_rot(p, "body", 0.16 * (s1 + s2) + 0.24 * s3, 0.45 * s1 - 0.50 * s2, 0.0)
            add_rot(p, "chest", 0.16 * (s1 + s2 + s3), 0.45 * s1 - 0.50 * s2, 0.0)
            add_rot(p, "arm_R", -1.45 * s1 + 0.45 * s2 - 1.55 * s3, 0.0, -0.35 * s1 - 0.25 * s3)
            add_rot(p, "arm_L", 0.45 * s1 - 1.45 * s2 - 1.55 * s3, 0.0, 0.35 * s2 + 0.25 * s3)
            add_rot(p, "forearm_R", -0.55 * (s1 + s3)); add_rot(p, "forearm_L", -0.55 * (s2 + s3))
            add_rot(p, "leg_L", -0.40 * (s1 + s3)); add_rot(p, "shin_L", 0.55 * (s1 + s3))
            add_rot(p, "leg_R", -0.40 * s2 + 0.35 * s3); add_rot(p, "shin_R", 0.55 * s2)
            return p
        clips.append(("blade_combo", 1.25, 25, clip_blade_combo))

    # 13) 雪男ドラミング: chest_drum
    if "chest_drum" in uniques:
        def clip_chest_drum(u):
            p = {}
            drum = env(u, 0.04, 0.14, 0.64, 0.74)
            roar = env(u, 0.68, 0.80, 0.90, 1.0)
            ph = u * 10.0 * math.pi
            add_rot(p, "body", -0.10 * drum - 0.22 * roar, 0.0, 0.0)
            add_rot(p, "chest", -0.15 * drum - 0.28 * roar, math.sin(ph) * 0.10 * drum, 0.0)
            add_rot(p, "head", -0.12 * drum - 0.45 * roar, 0.0, 0.0)
            add_rot(p, "arm_L", (-1.05 + math.sin(ph) * 0.42) * drum - 1.85 * roar, 0.0, 0.25 * drum + 0.75 * roar)
            add_rot(p, "arm_R", (-1.05 - math.sin(ph) * 0.42) * drum - 1.85 * roar, 0.0, -0.25 * drum - 0.75 * roar)
            add_rot(p, "forearm_L", -1.25 * drum - 0.30 * roar)
            add_rot(p, "forearm_R", -1.25 * drum - 0.30 * roar)
            return p
        clips.append(("chest_drum", 1.40, 25, clip_chest_drum))

    # 14) 鏡盾ガード＆解放: mirror_guard
    if "mirror_guard" in uniques:
        def clip_mirror_guard(u):
            p = {}
            grd = env(u, 0.04, 0.24, 0.62, 0.74)
            rel = env(u, 0.68, 0.80, 0.90, 1.0)
            add_tr(p, "body", 0.0, -0.07 * H * grd + 0.04 * H * rel, 0.0)
            add_rot(p, "chest", 0.16 * grd - 0.24 * rel, 0.0, 0.0)
            add_rot(p, "arm_L", -1.20 * grd - 0.40 * rel, -0.45 * grd, -0.40 * grd + 0.85 * rel)
            add_rot(p, "arm_R", -1.20 * grd - 0.40 * rel, +0.45 * grd, +0.40 * grd - 0.85 * rel)
            add_rot(p, "forearm_L", -1.05 * grd); add_rot(p, "forearm_R", -1.05 * grd)
            add_rot(p, "leg_L", -0.25 * grd); add_rot(p, "shin_L", 0.50 * grd)
            add_rot(p, "leg_R", -0.25 * grd); add_rot(p, "shin_R", 0.50 * grd)
            return p
        clips.append(("mirror_guard", 1.30, 21, clip_mirror_guard))

    # 15) タヌキ腹鼓: belly_drum
    if "belly_drum" in uniques:
        def clip_belly_drum(u):
            p = {}
            a = env(u, 0.05, 0.16, 0.84, 0.98)
            ph = u * 8.0 * math.pi
            add_tr(p, "body", 0.0, abs(math.sin(ph * 0.5)) * 0.06 * H * a, 0.0)
            mul_sc(p, "body", 1.0 + 0.06 * abs(math.sin(ph)) * a, 1.0 - 0.04 * abs(math.sin(ph)) * a, 1.0 + 0.06 * abs(math.sin(ph)) * a)
            add_rot(p, "body", -0.14 * a, 0.0, math.sin(ph * 0.5) * 0.10 * a)
            add_rot(p, "head", -0.12 * a, math.sin(ph * 0.5) * 0.16 * a, 0.0)
            add_rot(p, "arm_L", (-0.85 + math.sin(ph) * 0.35) * a, 0.0, -0.22 * a)
            add_rot(p, "arm_R", (-0.85 - math.sin(ph) * 0.35) * a, 0.0, +0.22 * a)
            add_rot(p, "forearm_L", -0.95 * a); add_rot(p, "forearm_R", -0.95 * a)
            tail_wave(p, ph, amp_y=0.45 * a)
            return p
        clips.append(("belly_drum", 1.30, 23, clip_belly_drum))

    # 16) 胞子回転: spore_spin
    if "spore_spin" in uniques:
        def clip_spore_spin(u):
            p = {}
            spin = ss(0.10, 0.88, u) * 2.0 * math.pi
            puff = math.sin(u * 6.0 * math.pi) * env(u, 0.10, 0.25, 0.78, 0.94)
            add_tr(p, "body", 0.0, 0.10 * H * math.sin(u * math.pi), 0.0)
            add_rot(p, "body", 0.0, spin, 0.0)
            mul_sc(p, "cap" if "cap" in has else "head", 1.0 + 0.14 * puff, 1.0 - 0.12 * puff, 1.0 + 0.14 * puff)
            add_rot(p, "arm_L", -0.50 * math.sin(u * math.pi), 0.0, 0.75 * math.sin(u * math.pi))
            add_rot(p, "arm_R", -0.50 * math.sin(u * math.pi), 0.0, -0.75 * math.sin(u * math.pi))
            return p
        clips.append(("spore_spin", 1.15, 21, clip_spore_spin))

    # 17) 喜び回転ジャンプ: joy_twirl
    if "joy_twirl" in uniques:
        def clip_joy_twirl(u):
            p = {}
            jump = math.sin(u * math.pi)
            spin = ss(0.12, 0.86, u) * 2.0 * math.pi
            add_tr(p, "body", 0.0, 0.22 * H * jump, 0.0)
            add_rot(p, "body", 0.0, spin, 0.0)
            add_rot(p, "arm_L", -1.45 * jump, 0.0, 0.65 * jump)
            add_rot(p, "arm_R", -1.45 * jump, 0.0, -0.65 * jump)
            secondary(p, u * 6.0 * math.pi, amp=2.2)
            return p
        clips.append(("joy_twirl", 1.05, 21, clip_joy_twirl))

    # 18) 浮遊手周回詠唱: orbit_cast
    if "orbit_cast" in uniques:
        def clip_orbit_cast(u):
            p = {}
            ph = 2.0 * math.pi * u
            a = env(u, 0.0, 0.18, 0.82, 1.0)
            add_tr(p, "body", 0.0, 0.18 * H * a + math.sin(ph * 2.0) * 0.04 * H, 0.0)
            add_rot(p, "body", math.sin(ph) * 0.14 * a, math.cos(ph) * 0.18 * a, math.sin(ph * 2.0) * 0.12 * a)
            add_tr(p, "arm_L", math.cos(ph) * 0.14 * H * a, math.sin(ph) * 0.16 * H * a, math.sin(ph) * 0.16 * H * a)
            add_tr(p, "arm_R", -math.cos(ph) * 0.14 * H * a, -math.sin(ph) * 0.16 * H * a, -math.sin(ph) * 0.16 * H * a)
            return p
        clips.append(("orbit_cast", 1.30, 21, clip_orbit_cast))

    # 19) クラゲ噴射浮上: pulse_rise
    if "pulse_rise" in uniques:
        def clip_pulse_rise(u):
            p = {}
            sq = env(u, 0.0, 0.22, 0.30, 0.44)
            jet = env(u, 0.30, 0.56, 0.72, 1.0)
            add_tr(p, "body", 0.0, -0.06 * H * sq + 0.60 * H * jet, 0.0)
            mul_sc(p, "body", 1.0 + 0.22 * sq - 0.14 * jet, 1.0 - 0.20 * sq + 0.18 * jet, 1.0 + 0.22 * sq - 0.14 * jet)
            secondary(p, u * 6.0 * math.pi, amp=2.5)
            return p
        clips.append(("pulse_rise", 1.35, 21, clip_pulse_rise))

    # 20) 釣鐘二連打: bell_toll
    if "bell_toll" in uniques:
        def clip_bell_toll(u):
            p = {}
            g1 = env(u, 0.14, 0.24, 0.30, 0.46)
            g2 = env(u, 0.52, 0.62, 0.70, 0.92)
            w1 = env(u, 0.0, 0.14, 0.16, 0.24)
            w2 = env(u, 0.38, 0.52, 0.54, 0.62)
            hit_sum = g1 + g2
            add_tr(p, "body", -0.08 * H * hit_sum, 0.06 * H * hit_sum, 0.0)
            add_rot(p, "body", 0.0, 0.0, 0.28 * g1 + 0.34 * g2 + math.sin(u * 24.0) * 0.04 * hit_sum)
            add_rot(p, "arm_R", 0.0, 0.0, -0.65 * (w1 + w2) + 0.55 * hit_sum)
            tail_wave(p, u * 8.0 * math.pi, amp_y=0.55)
            return p
        clips.append(("bell_toll", 1.35, 25, clip_bell_toll))

    # 21) 提灯霊体滑空: spirit_glide
    if "spirit_glide" in uniques:
        def clip_spirit_glide(u):
            p = {}
            ph = 2.0 * math.pi * u
            add_tr(p, "body", math.sin(ph) * 0.18 * H, 0.28 * H * math.sin(u * math.pi), math.sin(ph * 2.0) * 0.12 * H)
            add_rot(p, "body", 0.32 * math.sin(u * math.pi), math.sin(ph) * 0.35, -math.cos(ph) * 0.22)
            secondary(p, ph * 3.0, amp=2.4)
            return p
        clips.append(("spirit_glide", 1.45, 23, clip_spirit_glide))

    # 22) 人間 NPC 固有 4 種：throw_ball / command / cheer / talk
    if is_human:
        def clip_throw_ball(u):
            p = {}
            wind = env(u, 0.0, 0.30, 0.38, 0.50)
            thr = env(u, 0.42, 0.58, 0.72, 0.98)
            add_tr(p, "body", 0.0, -0.04 * H * wind, -0.06 * H * wind + 0.12 * H * thr)
            add_rot(p, "body", -0.10 * wind + 0.18 * thr, -0.45 * wind + 0.52 * thr, 0.0)
            add_rot(p, "chest", -0.14 * wind + 0.22 * thr, -0.45 * wind + 0.55 * thr, 0.0)
            add_rot(p, "head", 0.0, 0.70 * wind - 0.85 * thr, 0.0)
            add_rot(p, "arm_R", -2.25 * wind - 0.65 * thr, 0.0, -0.45 * wind + 0.15 * thr)
            add_rot(p, "forearm_R", -1.15 * wind - 0.15 * thr)
            add_rot(p, "arm_L", -0.85 * wind + 0.55 * thr, 0.0, 0.35)
            add_rot(p, "leg_L", -0.45 * thr); add_rot(p, "shin_L", 0.55 * thr)
            add_rot(p, "leg_R", 0.35 * thr); add_rot(p, "shin_R", 0.35 * thr)
            return p

        def clip_command(u):
            p = {}
            pt = env(u, 0.06, 0.28, 0.74, 0.98)
            add_tr(p, "body", 0.0, 0.0, 0.06 * H * pt)
            add_rot(p, "body", 0.08 * pt, 0.26 * pt, 0.0)
            add_rot(p, "chest", 0.08 * pt, 0.28 * pt, 0.0)
            add_rot(p, "head", -0.06 * pt, -0.42 * pt, 0.0)
            add_rot(p, "arm_R", -1.48 * pt, 0.0, -0.12 * pt)
            add_rot(p, "forearm_R", -0.10 * pt)
            add_rot(p, "arm_L", 0.25 * pt, 0.0, 0.22 * pt)
            add_rot(p, "forearm_L", -0.65 * pt)
            add_rot(p, "leg_L", -0.25 * pt); add_rot(p, "shin_L", 0.28 * pt)
            return p

        def clip_cheer(u):
            p = {}
            j1 = max(0.0, math.sin(u * 2.0 * math.pi))
            a = env(u, 0.0, 0.16, 0.84, 1.0)
            add_tr(p, "body", 0.0, 0.14 * H * j1, 0.0)
            add_rot(p, "chest", -0.14 * a, 0.0, math.sin(u * 4.0 * math.pi) * 0.08 * a)
            add_rot(p, "head", -0.18 * a, math.sin(u * 2.0 * math.pi) * 0.14 * a, 0.0)
            add_rot(p, "arm_L", -2.35 * a + math.sin(u * 4.0 * math.pi) * 0.22 * a, 0.0, 0.45 * a)
            add_rot(p, "arm_R", -2.35 * a - math.sin(u * 4.0 * math.pi) * 0.22 * a, 0.0, -0.45 * a)
            add_rot(p, "forearm_L", -0.40 * a); add_rot(p, "forearm_R", -0.40 * a)
            add_rot(p, "shin_L", 0.45 * j1); add_rot(p, "shin_R", 0.45 * j1)
            return p

        def clip_talk(u):
            p = {}
            ph = 2.0 * math.pi * u
            add_rot(p, "body", math.sin(ph) * 0.03, math.sin(ph) * 0.06, math.cos(ph) * 0.03)
            add_rot(p, "chest", math.sin(ph * 2.0) * 0.04, -math.sin(ph) * 0.05, 0.0)
            add_rot(p, "head", math.sin(ph * 3.0) * 0.10, math.sin(ph) * 0.16, math.cos(ph * 2.0) * 0.08)
            add_rot(p, "arm_R", -0.55 - math.sin(ph * 2.0) * 0.26, 0.0, -0.18)
            add_rot(p, "forearm_R", -0.75 + math.cos(ph * 2.0) * 0.24)
            add_rot(p, "arm_L", -0.35 + math.sin(ph) * 0.20, 0.0, 0.14)
            add_rot(p, "forearm_L", -0.60 - math.cos(ph) * 0.18)
            return p

        clips.extend([
            ("throw_ball", 0.95, 19, clip_throw_ball),
            ("command",    0.85, 17, clip_command),
            ("cheer",      1.05, 21, clip_cheer),
            ("talk",       2.00, 23, clip_talk),
        ])

    return clips


# ──────────────────────────────────────────────────────────────────────
# 3. GLB メッシュ/リグ無劣化でアニメーション配列のみクリーン置換
# ──────────────────────────────────────────────────────────────────────

def bake_rich_one(glb_path, out_path):
    stem = os.path.splitext(os.path.basename(glb_path))[0]
    arch, params = um.ARCHETYPE_MAP.get(stem, ("biped_cute", {"energy": 1.0}))

    j, b = read_glb(glb_path)
    old_views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]
    prim = j["meshes"][0]["primitives"][0]
    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    height = float(max(verts[:, 1].max() - min(0.0, verts[:, 1].min()), 0.1))

    nodes = j["nodes"]
    joints = j["skins"][0]["joints"]
    scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]
    parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)

    # メッシュ・画像・スキンのバッファビューだけクリーンにコピー（旧アニメーションを完全破棄）
    used_bvs = {}
    new_views = []
    new_bv_defs = []

    def copy_bv(old_bv_idx):
        if old_bv_idx in used_bvs:
            return used_bvs[old_bv_idx]
        raw = old_views[old_bv_idx]
        ni = len(new_views)
        new_views.append(raw)
        bv_def = copy.deepcopy(j["bufferViews"][old_bv_idx])
        bv_def.pop("byteOffset", None)
        bv_def["byteLength"] = len(raw)
        bv_def["buffer"] = 0
        new_bv_defs.append(bv_def)
        used_bvs[old_bv_idx] = ni
        return ni

    for img in j.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = copy_bv(img["bufferView"])

    new_accessors = []

    def copy_acc(old_ai):
        a = copy.deepcopy(j["accessors"][old_ai])
        a["bufferView"] = copy_bv(a["bufferView"])
        idx = len(new_accessors)
        new_accessors.append(a)
        return idx

    prim["attributes"] = {k: copy_acc(v) for k, v in prim["attributes"].items()}
    prim["indices"] = copy_acc(prim["indices"])
    j["skins"][0]["inverseBindMatrices"] = copy_acc(j["skins"][0]["inverseBindMatrices"])
    j["bufferViews"] = new_bv_defs
    j["accessors"] = new_accessors

    # 拡張クリップを生成して書き出し
    bone_names = [nodes[ni].get("name", "") for ni in joints]
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}
    rest_t = {ni: np.array(nodes[ni].get("translation", [0.0, 0.0, 0.0]), dtype=np.float64) for ni in joints}
    rest_r = {ni: np.array(nodes[ni].get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64) for ni in joints}
    rest_s = {ni: np.array(nodes[ni].get("scale", [1.0, 1.0, 1.0]), dtype=np.float64) for ni in joints}
    parent_wrot = {
        ni: (wrot[parent[ni]] if parent[ni] >= 0 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64))
        for ni in joints
    }

    def append_acc(arr, acc_type):
        raw = np.ascontiguousarray(arr, dtype=np.float32).tobytes()
        bv_idx = len(new_views)
        new_views.append(raw)
        j["bufferViews"].append({"buffer": 0, "byteLength": len(raw)})
        d = {"bufferView": bv_idx, "componentType": 5126, "count": int(len(arr)), "type": acc_type}
        if acc_type == "SCALAR":
            d["min"] = [float(np.min(arr))]
            d["max"] = [float(np.max(arr))]
        ai = len(j["accessors"])
        j["accessors"].append(d)
        return ai

    clips = make_extended_clips(stem, bone_names, height, arch, params)
    j["animations"] = []
    clip_meta = []

    for clip_name, duration, n_frames, fn in clips:
        times = np.linspace(0.0, duration, n_frames, dtype=np.float32)
        time_acc = append_acc(times, "SCALAR")
        frames = [fn(i / float(n_frames - 1)) for i in range(n_frames)]
        touched = sorted({bn for fr in frames for bn in fr.keys()})

        channels = []
        samplers = []
        for bn in touched:
            ni = name_to_node[bn]
            p_rot = parent_wrot[ni]
            p_inv = um.q_conj(p_rot)
            b_R = um.mat4_from_trs(np.zeros(3), wrot[ni])[:3, :3]
            b_abs_Rt = np.abs(b_R.T)
            t0, r0, s0 = rest_t[ni], rest_r[ni], rest_s[ni]

            ts = np.zeros((n_frames, 3), dtype=np.float32)
            rs = np.zeros((n_frames, 4), dtype=np.float32)
            ss_arr = np.zeros((n_frames, 3), dtype=np.float32)
            has_t = has_r = has_s = False
            prev_q = None

            for fi, fr in enumerate(frames):
                dt, dr, ds = fr.get(bn, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
                if abs(dt[0]) + abs(dt[1]) + abs(dt[2]) > 1e-6:
                    has_t = True
                if abs(dr[0]) + abs(dr[1]) + abs(dr[2]) > 1e-6:
                    has_r = True
                if abs(ds[0] - 1.0) + abs(ds[1] - 1.0) + abs(ds[2] - 1.0) > 1e-5:
                    has_s = True

                local_dt = um.q_rotate_vec(p_inv, np.array(dt, dtype=np.float64))
                ts[fi] = (t0 + local_dt).astype(np.float32)

                dq = um.q_from_euler_xyz(dr[0], dr[1], dr[2])
                ql = um.q_norm(um.q_mul(um.q_mul(um.q_mul(p_inv, dq), p_rot), r0))
                if prev_q is not None and float(np.dot(prev_q, ql)) < 0.0:
                    ql = -ql
                prev_q = ql
                rs[fi] = ql.astype(np.float32)

                local_ds = b_abs_Rt @ np.array(ds, dtype=np.float64)
                local_ds = local_ds / np.maximum(b_abs_Rt.sum(axis=1), 1e-6)
                ss_arr[fi] = (s0 * local_ds).astype(np.float32)

            if has_t:
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_acc(ts, "VEC3")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "translation"}})
            if has_r:
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_acc(rs, "VEC4")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "rotation"}})
            if has_s:
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_acc(ss_arr, "VEC3")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "scale"}})

        j["animations"].append({"name": clip_name, "channels": channels, "samplers": samplers})
        clip_meta.append({"name": clip_name, "duration": duration, "loop": clip_name in ("idle", "move", "break_loop", "fly_loop", "swim_dash", "talk")})

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    write_glb(out_path, j, new_views)
    kb = os.path.getsize(out_path) // 1024
    return stem, arch, [c["name"] for c in clip_meta], kb


def main():
    ap = argparse.ArgumentParser(description="全 56 体へ細分化被弾・技別・種族固有（離陸/飛行/着地等）モーションを一括焼き込み")
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--out", help="出力先ディレクトリ（省略時はその場で上書き）")
    ap.add_argument("--catalog", help="MOTION_CATALOG.json の出力先")
    a = ap.parse_args()

    catalog = {
        "version": 2,
        "core_clips": ["idle", "move", "attack_a", "attack_b", "special", "hit", "faint"],
        "combat_state_clips": {
            "dodge": "dodge",
            "enter": "enter",
            "stagger_light": "hit",
            "stagger_heavy": "hit_heavy",
            "break": "break_loop",
            "faint": "faint",
        },
        "move_shape_clips": {
            "arc_light": "attack_a",
            "arc_heavy": "attack_b",
            "dash": "skill_dash",
            "shot": "skill_shot",
            "beam": "skill_beam",
            "ring": "skill_ring",
            "spot": "skill_spot",
            "self": "skill_buff",
            "ultimate": "special",
        },
        "species": {},
    }

    bad = 0
    for path in a.glb:
        out = os.path.join(a.out, os.path.basename(path)) if a.out else path
        try:
            stem, arch, names, kb = bake_rich_one(path, out)
            uniques = SPECIES_UNIQUE_MAP.get(stem, [])
            catalog["species"][stem] = {
                "archetype": arch,
                "unique_clips": uniques,
                "clips": names,
                "kb": kb,
            }
            print(f"○ {stem:16s} [{arch:15s}]: {len(names):2d} clips (unique: {','.join(uniques) or '-'}), {kb} KB", flush=True)
        except Exception as e:
            import traceback
            traceback.print_exc()
            print(f"× {path}: {e}", flush=True)
            bad += 1

    if a.catalog:
        os.makedirs(os.path.dirname(os.path.abspath(a.catalog)), exist_ok=True)
        with open(a.catalog, "w", encoding="utf-8") as f:
            json.dump(catalog, f, ensure_ascii=False, indent=2)
        print(f"SAVED CATALOG {a.catalog} ({len(catalog['species'])} models)", flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
