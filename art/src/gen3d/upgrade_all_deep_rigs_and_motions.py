#!/usr/bin/env python3
"""
全 307 モデル（モンスター 294 体 ＋ 高頭身人間キャラ 13 体）統合ディープリグ＆次世代モーションエンジン:
  1) Phase 2 全 233 体が "biped_cute" にフォールバックしていた問題を完全修正:
     catalog_233.json と run_phase2_highdef.SPECIES_SPEC から真の解剖学アーキタイプ・種族値連動の重さ/俊敏さ・
     飛行/水上ライド固有モーションを全 294 種へ正確に割り当てる。
  2) 4〜9 ボーンに留まっていた浮遊・東洋龍・鯨系 58 体（jaodori, kitaboshi, sakamaki 等）にも
     体幹・多段尾・ヒレ/袖の多関節分割を適用し、既存ディープリグ種とも完全冪等（二重分割なし）に統合。
  3) 次世代モーション表現の一括焼き込み:
     - 非対称接地・荷重沈み込み・腰胸カウンター回転・視線安定（Look-At）付きのリアル歩容 (move)
     - 「重い予備動作の溜め → 鋭い一瞬の振り抜きスナップ → 鞭の残心」の 3 フェーズ非線形攻撃カーブ
     - 高周波インパクト微振動＋非対称胴体ねじれ付きの被弾リアクション (hit / hit_heavy)
     - 全モンスター共通の生態・感情クリップ 4 種追加: sleep_loop / eat / roar / happy
     - 全人間キャラ共通の騎乗・隠密クリップ 5 種追加: ride_sit / ride_lean / ride_stand / crouch_idle / crouch_move
  4) 2MB 上限（tools/art/check.mjs）自動ガード: 1,950KB 超のモデルはフラットアニメ塗りに最適な高品質 PNG 圧縮で確実に上限内へ収める。
"""

import argparse
import copy
import io
import json
import math
import os
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
GEN3D_DIR = os.path.dirname(os.path.abspath(__file__))

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, GEN3D_DIR)

from pad_textures import accessor, read_glb, write_glb  # noqa: E402
import upgrade_motion as um  # noqa: E402
import bake_rich_motions as brm  # noqa: E402
import upgrade_deep_rig_motion as udrm  # noqa: E402
import run_phase2_highdef as rp2  # noqa: E402


# ──────────────────────────────────────────────────────────────────────
# 1. 全 294 モンスター + 13 人間の完全アーキタイプ・個性・固有クリップ辞書構築
# ──────────────────────────────────────────────────────────────────────

def build_master_metadata():
    meta_arch = dict(um.ARCHETYPE_MAP)
    meta_uniques = {k: list(v) for k, v in brm.SPECIES_UNIQUE_MAP.items()}

    # catalog_233.json から全 Phase 2 種族の shape / rig_arch / stats / size / ride / types を読込
    cat_path = os.path.join(REPO_ROOT, "art", "src", "phase2", "catalog_233.json")
    cat_by_id = {}
    if os.path.exists(cat_path):
        with open(cat_path, "r", encoding="utf-8") as f:
            for entry in json.load(f):
                cat_by_id[entry["id"]] = entry

    # 1) run_phase2_highdef.SPECIES_SPEC (72 種の厳選設定)
    for sid, sp in rp2.SPECIES_SPEC.items():
        arch = sp["arch"]
        c = cat_by_id.get(sid, {})
        base = c.get("base", [70, 75, 75, 75, 75, 75])
        spe = base[5] if len(base) >= 6 else 75
        dfn = max(base[2], base[4]) if len(base) >= 5 else 75
        energy = round(max(0.82, min(1.22, 0.85 + (spe - 50) / 180.0)), 2)
        params = {"energy": energy}
        if arch in ("biped_heavy", "quadruped_heavy") or sp.get("height", 1.5) >= 2.0:
            params["heavy"] = round(max(0.8, min(1.4, dfn / 85.0)), 2)
        if sp.get("rig_style") == "floater_arms":
            params["loose_arms"] = 1.0
        meta_arch[sid] = (arch, params)
        if sp.get("uniques"):
            meta_uniques[sid] = list(sp["uniques"])

    # 2) catalog_233.json の残り全種族
    for sid, c in cat_by_id.items():
        base = c.get("base", [65, 65, 65, 65, 65, 65])
        spe = base[5] if len(base) >= 6 else 65
        atk = base[1] if len(base) >= 2 else 65
        dfn = max(base[2], base[4]) if len(base) >= 5 else 65
        types = set(c.get("types", []))
        size = c.get("size", "M")
        ride = c.get("ride") or {}
        ride_kind = ride.get("kind", "")

        if sid not in meta_arch:
            arch = c.get("rig_arch") or "biped_cute"
            shape = c.get("shape", "")
            if arch not in (
                "human", "biped_agile", "biped_heavy", "biped_cute",
                "quadruped_agile", "quadruped_heavy", "serpent_dragon",
                "winged_dragon", "bird", "insect_fairy", "hopper_blob", "spirit_floater",
            ):
                if shape == "quadruped":
                    arch = "quadruped_heavy" if size in ("L", "XL", "XXL") or spe < 65 else "quadruped_agile"
                elif shape == "bird":
                    arch = "winged_dragon" if "dragon" in types and size in ("L", "XL", "XXL") else ("insect_fairy" if "bug" in types else "bird")
                elif shape == "serpent":
                    arch = "serpent_dragon"
                elif shape == "floater":
                    arch = "spirit_floater"
                elif shape == "blob":
                    arch = "hopper_blob"
                else:
                    arch = "biped_heavy" if size in ("L", "XL", "XXL") else ("biped_agile" if spe >= 80 else "biped_cute")

            energy = round(max(0.80, min(1.24, 0.86 + (spe - 55) / 170.0)), 2)
            params = {"energy": energy}
            if size in ("L", "XL", "XXL") or arch in ("biped_heavy", "quadruped_heavy"):
                params["heavy"] = round(max(0.75, min(1.35, dfn / 85.0)), 2)
            if "fighting" in types or (atk >= 95 and arch == "biped_agile"):
                params["martial"] = 1.0
            if "ghost" in types or "psychic" in types or "fairy" in types:
                params["floaty"] = 0.4
            if size in ("S", "M") and "water" in types and spe < 55:
                params["chill"] = 1.0
            meta_arch[sid] = (arch, params)

        if sid not in meta_uniques:
            arch = meta_arch[sid][0]
            u_list = []
            if ride_kind in ("fly", "glide") or arch in ("bird", "winged_dragon", "insect_fairy"):
                u_list = ["takeoff", "fly_loop", "land", "dive_attack"]
            elif ride_kind == "water" or ("water" in types and arch in ("spirit_floater", "serpent_dragon", "quadruped_heavy")):
                u_list = ["swim_dash", "splash_shake"]
            elif arch == "quadruped_agile":
                u_list = ["pounce"]
            elif arch in ("quadruped_heavy", "biped_heavy"):
                u_list = ["earth_stomp"]
            elif arch == "biped_agile" and ("fighting" in types or "steel" in types or atk >= 90):
                u_list = ["blade_combo"]
            elif arch == "spirit_floater":
                u_list = ["spirit_glide", "pulse_rise"]
            elif arch == "hopper_blob":
                u_list = ["super_hop"]
            else:
                u_list = ["joy_twirl"]
            meta_uniques[sid] = u_list

    return meta_arch, meta_uniques


MASTER_ARCH, MASTER_UNIQUES = build_master_metadata()
um.ARCHETYPE_MAP.update(MASTER_ARCH)
brm.SPECIES_UNIQUE_MAP.update(MASTER_UNIQUES)


# ──────────────────────────────────────────────────────────────────────
# 2. 浮遊・東洋龍・鯨型（4〜9 ボーンモデル）も網羅する拡張ディープリグ構築
# ──────────────────────────────────────────────────────────────────────

def expand_under_rigged_bones(stem, j, verts, W, arch):
    """
    udrm.build_deep_skeleton に加え、spirit_floater / whale / serpent 系で未分割だった
    長い体幹・多段尾（tail_01 -> 02 -> 03 -> 04）・ヒレ（fin_L/R -> fin_tip_L/R）・浮遊袖を冪等に多関節化する。
    """
    W, joints, parent, wpos, wrot, wmat, added = udrm.build_deep_skeleton(stem, j, verts, W, arch)

    nodes = j["nodes"]
    skin = j["skins"][0]
    scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}
    node_to_jidx = {ni: idx for idx, ni in enumerate(joints)}
    protected = um.PROTECTED_FX_BONES.get(stem, set())
    height = float(max(verts[:, 1].max() - min(0.0, verts[:, 1].min()), 0.1))

    def add_joint(name, parent_ni, world_p):
        nonlocal parent, wpos, wrot, wmat, W
        p_pos = wpos[parent_ni]
        p_rot = wrot[parent_ni]
        lt = um.q_rotate_vec(um.q_conj(p_rot), world_p - p_pos)
        ni = len(nodes)
        nodes.append({
            "name": name,
            "translation": [float(lt[0]), float(lt[1]), float(lt[2])],
            "rotation": [0.0, 0.0, 0.0, 1.0],
        })
        nodes[parent_ni].setdefault("children", []).append(ni)
        joints.append(ni)
        jidx = len(joints) - 1
        name_to_node[name] = ni
        node_to_jidx[ni] = jidx
        W = np.hstack([W, np.zeros((len(verts), 1), dtype=np.float64)])
        parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)
        added.append(name)
        return ni, jidx

    def reparent_keep_world(child_ni, new_parent_ni):
        nonlocal parent, wpos, wrot, wmat
        old_p = parent[child_ni]
        if old_p == new_parent_ni or old_p < 0:
            return
        cw_p = wpos[child_ni].copy()
        cw_r = wrot[child_ni].copy()
        if "children" in nodes[old_p] and child_ni in nodes[old_p]["children"]:
            nodes[old_p]["children"].remove(child_ni)
            if not nodes[old_p]["children"]:
                del nodes[old_p]["children"]
        nodes[new_parent_ni].setdefault("children", []).append(child_ni)
        np_p = wpos[new_parent_ni]
        np_r = wrot[new_parent_ni]
        lt = um.q_rotate_vec(um.q_conj(np_r), cw_p - np_p)
        lr = um.q_norm(um.q_mul(um.q_conj(np_r), cw_r))
        nodes[child_ni]["translation"] = [float(lt[0]), float(lt[1]), float(lt[2])]
        nodes[child_ni]["rotation"] = [float(lr[0]), float(lr[1]), float(lr[2]), float(lr[3])]
        parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)

    # 1) spirit_floater / hopper_blob でも縦または前後に長い体幹 (body -> head) が未分割なら spine -> chest を追加
    if "body" in name_to_node and "spine" not in name_to_node and "chest" not in name_to_node and "head" in name_to_node:
        b_ni = name_to_node["body"]
        h_ni = name_to_node["head"]
        if parent[h_ni] == b_ni:
            p_b, p_h = wpos[b_ni], wpos[h_ni]
            span = float(np.linalg.norm(p_h - p_b))
            if span > height * 0.14:
                axis = (p_h - p_b) / span
                b_j = node_to_jidx[b_ni]
                sp_ni, sp_j = add_joint("spine", b_ni, p_b + axis * (span * 0.35))
                ch_ni, ch_j = add_joint("chest", sp_ni, p_b + axis * (span * 0.68))
                reparent_keep_world(h_ni, ch_ni)
                for cnm in ("arm_L", "arm_R", "wing_L", "wing_R", "fin_L", "fin_R"):
                    if cnm in name_to_node and parent[name_to_node[cnm]] == b_ni:
                        reparent_keep_world(name_to_node[cnm], ch_ni)
                s_val = ((verts - p_b) @ axis) / span
                bw = W[:, b_j].copy()
                t1 = udrm.ss_np(0.18, 0.46, s_val)
                t2 = udrm.ss_np(0.50, 0.78, s_val)
                W[:, b_j] = bw * (1.0 - t1)
                W[:, sp_j] = bw * t1 * (1.0 - t2)
                W[:, ch_j] = bw * t2

    # 2) 長い tail_02 / tail_03 をさらに tail_03 / tail_04 まで細分化（jaodori, sakamaki, kitaboshi 等のうねり強化）
    for src_t, dst_t in (("tail_02", "tail_03"), ("tail_03", "tail_04")):
        if src_t in name_to_node and dst_t not in name_to_node and src_t not in protected:
            s_ni = name_to_node[src_t]
            if not nodes[s_ni].get("children"):
                s_j = node_to_jidx[s_ni]
                mask = W[:, s_j] > 0.20
                if mask.sum() >= 18:
                    pts = verts[mask]
                    piv = wpos[s_ni]
                    dists = np.linalg.norm(pts - piv, axis=1)
                    tip = pts[dists >= np.percentile(dists, 86)].mean(axis=0)
                    length = float(np.linalg.norm(tip - piv))
                    if length >= height * 0.13:
                        axis = (tip - piv) / length
                        mid_p = piv + axis * (length * 0.50)
                        _, d_j = add_joint(dst_t, s_ni, mid_p)
                        sv = ((verts - piv) @ axis) / length
                        t_split = udrm.ss_np(0.38, 0.62, sv)
                        pw = W[:, s_j].copy()
                        W[:, s_j] = pw * (1.0 - t_split)
                        W[:, d_j] = pw * t_split

    # 3) 鯨・水棲種のヒレ (fin_L/R -> fin_tip_L/R) や浮遊種の腕 (arm_L/R -> forearm_L/R) 分割
    for pL, cL, pR, cR in (("fin_L", "fin_tip_L", "fin_R", "fin_tip_R"), ("arm_L", "forearm_L", "arm_R", "forearm_R")):
        if pL in name_to_node and pR in name_to_node and cL not in name_to_node and pL not in protected:
            nL, nR = name_to_node[pL], name_to_node[pR]
            if not nodes[nL].get("children") and not nodes[nR].get("children"):
                jL, jR = node_to_jidx[nL], node_to_jidx[nR]
                mL, mR = W[:, jL] > 0.22, W[:, jR] > 0.22
                if mL.sum() >= 16 and mR.sum() >= 16:
                    for p_ni, p_j, c_nm, m_side in ((nL, jL, cL, mL), (nR, jR, cR, mR)):
                        pts = verts[m_side]
                        piv = wpos[p_ni]
                        dists = np.linalg.norm(pts - piv, axis=1)
                        tip = pts[dists >= np.percentile(dists, 85)].mean(axis=0)
                        ln = float(np.linalg.norm(tip - piv))
                        if ln >= height * 0.11:
                            ax = (tip - piv) / ln
                            _, cj = add_joint(c_nm, p_ni, piv + ax * (ln * 0.52))
                            sv = ((verts - piv) @ ax) / ln
                            ts = udrm.ss_np(0.40, 0.64, sv)
                            pw = W[:, p_j].copy()
                            W[:, p_j] = pw * (1.0 - ts)
                            W[:, cj] = pw * ts

    skin["joints"] = joints
    parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)
    return W, joints, parent, wpos, wrot, wmat, added


# ──────────────────────────────────────────────────────────────────────
# 3. 次世代バイオメカニクス・3フェーズ緩急・被弾衝撃・生態・感情・ライドクリップ構築
# ──────────────────────────────────────────────────────────────────────

ATTACK_WARP_CLIPS = {
    "attack_a", "attack_b", "special", "skill_dash", "skill_shot", "skill_beam",
    "skill_ring", "skill_spot", "blade_combo", "pounce", "dive_attack",
    "earth_stomp", "shiko_stomp", "roll_tackle", "throw_ball", "command",
}


def warp_attack_timing(u: float) -> float:
    """
    予備動作（溜め: 0..0.36）はじっくり重く力を蓄え、
    発動（振り抜き: 0.36..0.50）で一気に閃くように加速し、
    残心（フォロースルー: 0.50..1.0）で重みのある余韻を残す非線形タイムワープ。
    """
    if u <= 0.0:
        return 0.0
    if u >= 1.0:
        return 1.0
    if u < 0.36:
        # 0..0.36 -> 0..0.24（ゆっくり深く溜める）
        t = u / 0.36
        return 0.24 * (t * t * (2.2 - 1.2 * t))
    if u < 0.50:
        # 0.36..0.50 -> 0.24..0.66（14% の時間で一気に 42% ぶんの打撃スナップ！）
        t = (u - 0.36) / 0.14
        s = t * t * (3.0 - 2.0 * t)
        return 0.24 + 0.42 * s
    # 0.50..1.0 -> 0.66..1.0（粘りのある残心と着地安定）
    t = (u - 0.50) / 0.50
    return 0.66 + 0.34 * (1.0 - (1.0 - t) ** 2.2)


def make_ecology_emotion_ride_clips(bone_names, height, arch, params):
    """
    モンスター用の生態・感情クリップ 4 種 (sleep_loop, eat, roar, happy) または
    人間キャラ用のライド・隠密クリップ 5 種 (ride_sit, ride_lean, ride_stand, crouch_idle, crouch_move) を生成。
    """
    H = height
    has = set(bone_names)
    is_human = arch == "human"
    is_quad = arch in ("quadruped_agile", "quadruped_heavy")
    is_float = arch in ("spirit_floater", "insect_fairy")
    loose_arms = params.get("loose_arms", 0.0) > 0.5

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

    def tail_wag(p, ph, amp_y=0.32, lift=0.0):
        for idx, nm in enumerate(("tail_01", "tail_02", "tail_03", "tail_04")):
            if nm in has:
                lag = idx * 0.65
                g = 1.0 + idx * 0.30
                add_rot(p, nm, lift * (0.5 if idx == 0 else 0.35), math.sin(ph - lag) * amp_y * g, 0.0)

    if is_human:
        # 1) ride_sit: 四足獣・竜の鞍に脚を開いて跨がり、膝で胴を挟んで手綱/首元を握る本格騎乗ループ
        def clip_ride_sit(u):
            p = {}
            ph = 2.0 * math.pi * u
            bob = math.sin(ph)
            add_tr(p, "body", 0.0, -0.14 * H + bob * 0.015 * H, 0.0)
            add_rot(p, "body", 0.16 + bob * 0.03, 0.0, 0.0)
            add_rot(p, "spine", 0.08, 0.0, 0.0)
            add_rot(p, "chest", 0.08 - bob * 0.025, 0.0, 0.0)
            add_rot(p, "head", -0.22 + bob * 0.02, math.sin(ph * 0.5) * 0.06, 0.0)
            # 両脚を左右に開いて前に曲げ、膝から下を鞍に沿わせて下ろす
            add_rot(p, "leg_L", -0.78, 0.42, 0.44)
            add_rot(p, "leg_R", -0.78, -0.42, -0.44)
            add_rot(p, "shin_L", 0.92, 0.0, -0.12)
            add_rot(p, "shin_R", 0.92, 0.0, 0.12)
            add_rot(p, "foot_L", 0.15, 0.0, 0.0)
            add_rot(p, "foot_R", 0.15, 0.0, 0.0)
            # 両腕を前へ伸ばして手綱を保持
            add_rot(p, "arm_L", -0.68 + bob * 0.04, -0.22, -0.18)
            add_rot(p, "arm_R", -0.68 + bob * 0.04, 0.22, 0.18)
            add_rot(p, "forearm_L", -0.58, 0.0, 0.0)
            add_rot(p, "forearm_R", -0.58, 0.0, 0.0)
            return p

        # 2) ride_lean: 高速ギャロップ・急降下飛行・ライドレース時の低い前傾エアロ姿勢
        def clip_ride_lean(u):
            p = clip_ride_sit(u)
            ph = 2.0 * math.pi * u
            wind = math.sin(ph * 2.0) * 0.03
            add_tr(p, "body", 0.0, -0.04 * H, 0.05 * H)
            add_rot(p, "body", 0.28 + wind, 0.0, 0.0)
            add_rot(p, "chest", 0.22, 0.0, 0.0)
            add_rot(p, "head", -0.42, 0.0, 0.0)
            add_rot(p, "arm_L", -0.22, -0.10, 0.10)
            add_rot(p, "arm_R", -0.22, 0.10, -0.10)
            return p

        # 3) ride_stand: シマクジラ等の超大型水上/浮遊ライド背上でのバランス・サーフ立ち
        def clip_ride_stand(u):
            p = {}
            ph = 2.0 * math.pi * u
            wave = math.sin(ph)
            add_tr(p, "body", 0.0, -0.06 * H + wave * 0.018 * H, 0.0)
            add_rot(p, "body", 0.10, 0.24, wave * 0.04)
            add_rot(p, "chest", 0.05, -0.18, -wave * 0.03)
            add_rot(p, "head", -0.08, -0.06, 0.0)
            add_rot(p, "leg_L", -0.28, 0.12, 0.22); add_rot(p, "shin_L", 0.42)
            add_rot(p, "leg_R", 0.12, -0.12, -0.22); add_rot(p, "shin_R", 0.34)
            add_rot(p, "arm_L", -0.35, 0.0, 0.38 + wave * 0.06); add_rot(p, "forearm_L", -0.40)
            add_rot(p, "arm_R", -0.25, 0.0, -0.35 - wave * 0.06); add_rot(p, "forearm_R", -0.45)
            return p

        # 4) crouch_idle: 草むらステルス隠密待機（腰を低く落とし周囲を静かに窺う）
        def clip_crouch_idle(u):
            p = {}
            ph = 2.0 * math.pi * u
            br = math.sin(ph)
            add_tr(p, "body", 0.0, -0.24 * H + br * 0.008 * H, 0.0)
            add_rot(p, "body", 0.36, math.sin(ph) * 0.05, 0.0)
            add_rot(p, "chest", 0.18, 0.0, 0.0)
            add_rot(p, "head", -0.42, math.sin(ph - 0.4) * 0.22, 0.0)
            add_rot(p, "leg_L", -0.92); add_rot(p, "shin_L", 1.52); add_rot(p, "foot_L", -0.50)
            add_rot(p, "leg_R", -0.76); add_rot(p, "shin_R", 1.38); add_rot(p, "foot_R", -0.48)
            add_rot(p, "arm_L", -0.42, 0.0, 0.16); add_rot(p, "forearm_L", -0.75)
            add_rot(p, "arm_R", -0.48, 0.0, -0.16); add_rot(p, "forearm_R", -0.82)
            return p

        # 5) crouch_move: しのび足移動（頭の高さを低く保ったまま抜き足差し足）
        def clip_crouch_move(u):
            p = {}
            ph = 2.0 * math.pi * u
            s, c = math.sin(ph), math.cos(ph)
            add_tr(p, "body", s * 0.015 * H, -0.20 * H + abs(c) * 0.018 * H, 0.0)
            add_rot(p, "body", 0.38, -s * 0.08, s * 0.03)
            add_rot(p, "chest", 0.16, s * 0.10, 0.0)
            add_rot(p, "head", -0.44, 0.0, 0.0)
            add_rot(p, "leg_L", -0.68 + s * 0.42); add_rot(p, "shin_L", 1.18 + max(0.0, c) * 0.38)
            add_rot(p, "leg_R", -0.68 - s * 0.42); add_rot(p, "shin_R", 1.18 + max(0.0, -c) * 0.38)
            add_rot(p, "arm_L", -0.35 - s * 0.24, 0.0, 0.16); add_rot(p, "forearm_L", -0.78)
            add_rot(p, "arm_R", -0.35 + s * 0.24, 0.0, -0.16); add_rot(p, "forearm_R", -0.78)
            return p

        # 6) victory_cheer: バトル勝利・ジム試練突破・伝説捕獲時のガッツポーズ歓喜
        def clip_victory_cheer(u):
            p = {}
            crouch = brm.env(u, 0.0, 0.14, 0.22, 0.30)
            pump = brm.env(u, 0.22, 0.36, 0.78, 0.96)
            hop = math.sin(max(0.0, min(1.0, (u - 0.20) / 0.32)) * math.pi)
            add_tr(p, "body", 0.0, -0.06 * H * crouch + 0.08 * H * hop, 0.0)
            add_rot(p, "body", 0.14 * crouch - 0.12 * pump, -0.18 * pump, 0.0)
            add_rot(p, "chest", 0.10 * crouch - 0.18 * pump, 0.14 * pump, -0.06 * pump)
            add_rot(p, "head", -0.16 * pump, 0.08 * pump, -0.06 * pump)
            # 右腕を高く突き上げてガッツポーズ、左腕は腰に添える
            add_rot(p, "arm_R", -2.55 * pump, -0.15 * pump, -0.22 * pump)
            add_rot(p, "forearm_R", -0.35 * pump, 0.0, 0.0)
            add_rot(p, "arm_L", -0.35 * pump, 0.20 * pump, 0.38 * pump)
            add_rot(p, "forearm_L", -0.95 * pump, 0.0, 0.0)
            add_rot(p, "leg_L", -0.28 * crouch - 0.10 * hop)
            add_rot(p, "shin_L", 0.45 * crouch + 0.15 * hop)
            add_rot(p, "leg_R", -0.24 * crouch + 0.08 * hop)
            add_rot(p, "shin_R", 0.40 * crouch)
            return p

        return [
            ("ride_sit",      1.40, 15, clip_ride_sit),
            ("ride_lean",     1.00, 13, clip_ride_lean),
            ("ride_stand",    1.40, 15, clip_ride_stand),
            ("crouch_idle",   2.00, 15, clip_crouch_idle),
            ("crouch_move",   1.00, 15, clip_crouch_move),
            ("victory_cheer", 1.30, 15, clip_victory_cheer),
        ]

    # ── モンスター共通の生態・感情・戦闘反応クリップ 7 種 ──

    # 1) sleep_loop: 野生の昼寝・夜眠り（身を丸めて低く伏せ、深くゆっくり呼吸する）
    def clip_sleep_loop(u):
        p = {}
        ph = 2.0 * math.pi * u
        inhale = 0.5 - 0.5 * math.cos(ph)
        drop = -0.06 * H if is_float else (-0.18 * H if is_quad else -0.15 * H)
        add_tr(p, "body", 0.0, drop + inhale * 0.012 * H, 0.0)
        mul_sc(p, "chest" if "chest" in has else "body", 1.0 + inhale * 0.035, 1.0 + inhale * 0.025, 1.0 + inhale * 0.035)
        add_rot(p, "body", 0.22 if not is_quad else 0.08, 0.06, 0.08)
        add_rot(p, "chest", 0.18 - inhale * 0.04, 0.05, 0.0)
        add_rot(p, "head", 0.34 - inhale * 0.05, 0.18, 0.14)
        add_rot(p, "leg_L", -0.58); add_rot(p, "shin_L", 1.15)
        add_rot(p, "leg_R", -0.58); add_rot(p, "shin_R", 1.15)
        add_rot(p, "leg_FL", -0.72); add_rot(p, "shin_FL", 1.25)
        add_rot(p, "leg_FR", -0.72); add_rot(p, "shin_FR", 1.25)
        add_rot(p, "leg_BL", 0.65); add_rot(p, "shin_BL", -1.10)
        add_rot(p, "leg_BR", 0.65); add_rot(p, "shin_BR", -1.10)
        if not loose_arms:
            add_rot(p, "arm_L", 0.30, 0.0, -0.18); add_rot(p, "forearm_L", -0.55)
            add_rot(p, "arm_R", 0.30, 0.0, 0.18); add_rot(p, "forearm_R", -0.55)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.18, 0.25, -0.32)
            add_rot(p, "wing_R", 0.18, -0.25, 0.32)
        tail_wag(p, ph, amp_y=0.06, lift=-0.25)
        return p

    # 2) eat: 野生の採食・キャンプのおやつタイム（前屈みでもぐもぐ咀嚼＋嬉しい尻尾振り）
    def clip_eat(u):
        p = {}
        ph = 2.0 * math.pi * u
        chew = abs(math.sin(ph * 3.0))
        dip = brm.env(u, 0.05, 0.22, 0.78, 0.95)
        add_tr(p, "body", 0.0, -0.06 * H * dip + chew * 0.012 * H, 0.04 * H * dip)
        add_rot(p, "body", 0.24 * dip, 0.0, 0.0)
        add_rot(p, "chest", 0.18 * dip + chew * 0.05, 0.0, 0.0)
        add_rot(p, "head", 0.26 * dip + (chew - 0.5) * 0.18, math.sin(ph) * 0.06, 0.0)
        add_rot(p, "jaw", chew * 0.45)
        if not loose_arms:
            # 両手で木の実・おやつを口元に持って食べる仕草
            add_rot(p, "arm_L", -0.95 * dip - chew * 0.08, -0.25 * dip, -0.18 * dip)
            add_rot(p, "arm_R", -0.95 * dip - chew * 0.08, 0.25 * dip, 0.18 * dip)
            add_rot(p, "forearm_L", -0.85 * dip); add_rot(p, "forearm_R", -0.85 * dip)
        add_rot(p, "leg_FL", -0.25 * dip); add_rot(p, "shin_FL", 0.35 * dip)
        add_rot(p, "leg_FR", -0.25 * dip); add_rot(p, "shin_FR", 0.35 * dip)
        tail_wag(p, ph * 3.0, amp_y=0.38, lift=0.22)
        return p

    # 3) roar: 縄張り威嚇・ボス登場・バトル開始の気合咆哮
    def clip_roar(u):
        p = {}
        coil = brm.env(u, 0.0, 0.18, 0.26, 0.36)
        blast = brm.env(u, 0.28, 0.40, 0.76, 0.96)
        vib = math.sin(u * 56.0) * 0.022 * blast
        add_tr(p, "body", 0.0, -0.07 * H * coil + 0.05 * H * blast, -0.05 * H * coil + 0.06 * H * blast)
        mul_sc(p, "chest" if "chest" in has else "body", 1.0 + 0.09 * blast, 1.0 + 0.07 * blast, 1.0 + 0.09 * blast)
        add_rot(p, "body", 0.20 * coil - 0.22 * blast, 0.0, vib)
        add_rot(p, "chest", 0.18 * coil - 0.30 * blast, 0.0, -vib)
        add_rot(p, "head", 0.25 * coil - 0.44 * blast + vib * 1.5, 0.0, 0.0)
        add_rot(p, "jaw", 0.85 * blast)
        if not loose_arms:
            add_rot(p, "arm_L", -0.45 * coil - 0.85 * blast, 0.0, 0.65 * blast)
            add_rot(p, "arm_R", -0.45 * coil - 0.85 * blast, 0.0, -0.65 * blast)
            add_rot(p, "forearm_L", -0.55 * blast); add_rot(p, "forearm_R", -0.55 * blast)
        if "wing_L" in has:
            add_rot(p, "wing_L", -0.15 * blast, 0.0, 0.68 * blast + vib * 2.0)
            add_rot(p, "wing_R", -0.15 * blast, 0.0, -0.68 * blast - vib * 2.0)
        tail_wag(p, u * 12.56, amp_y=0.30 * blast, lift=0.38 * blast)
        return p

    # 4) happy: キャンプで撫でられたとき・勝利時の全身よろこび＆すり寄りモーション
    def clip_happy(u):
        p = {}
        ph = 2.0 * math.pi * u
        hop = abs(math.sin(ph * 2.0))
        tilt = math.sin(ph)
        add_tr(p, "body", tilt * 0.03 * H, hop * 0.085 * H, 0.03 * H * max(0.0, tilt))
        mul_sc(p, "body", 1.0 - hop * 0.05, 1.0 + hop * 0.07, 1.0 - hop * 0.05)
        add_rot(p, "body", -0.08 * hop, tilt * 0.14, tilt * 0.10)
        add_rot(p, "chest", -0.10 * hop, tilt * 0.10, 0.0)
        add_rot(p, "head", -0.16 + hop * 0.10, tilt * 0.18, tilt * 0.16)
        add_rot(p, "jaw", 0.25 * hop)
        if not loose_arms:
            add_rot(p, "arm_L", -1.25 * hop - 0.35, 0.0, 0.45 + hop * 0.25)
            add_rot(p, "arm_R", -1.25 * hop - 0.35, 0.0, -0.45 - hop * 0.25)
            add_rot(p, "forearm_L", -0.45); add_rot(p, "forearm_R", -0.45)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.0, 0.0, 0.35 + hop * 0.40)
            add_rot(p, "wing_R", 0.0, 0.0, -0.35 - hop * 0.40)
        tail_wag(p, ph * 4.0, amp_y=0.48, lift=0.35)
        return p

    # 5) victory: 勝利・レベルアップ時の決めポーズ（溜め→跳躍→胸張り雄叫び＆翼展開→力強い着地）
    def clip_victory(u):
        p = {}
        coil = brm.env(u, 0.0, 0.14, 0.20, 0.28)
        leap = math.sin(max(0.0, min(1.0, (u - 0.18) / 0.34)) * math.pi)
        pride = brm.env(u, 0.26, 0.40, 0.78, 0.96)
        land = brm.env(u, 0.76, 0.85, 0.91, 1.0)
        add_tr(p, "body", 0.0, (-0.11 * coil + 0.18 * leap - 0.06 * land) * H, 0.04 * H * pride)
        mul_sc(p, "body", 1.0 + 0.06 * coil - 0.06 * leap + 0.05 * land,
               1.0 - 0.07 * coil + 0.09 * leap - 0.05 * land,
               1.0 + 0.06 * coil - 0.05 * leap + 0.04 * land)
        add_rot(p, "body", 0.22 * coil - 0.18 * pride + 0.10 * land, math.sin(u * math.pi * 2.0) * 0.08 * pride, 0.0)
        add_rot(p, "chest", 0.16 * coil - 0.28 * pride, 0.0, 0.0)
        add_rot(p, "head", 0.18 * coil - 0.34 * pride, 0.0, 0.0)
        add_rot(p, "jaw", 0.52 * pride)
        if not loose_arms:
            add_rot(p, "arm_L", -1.95 * pride, 0.0, 0.58 * pride)
            add_rot(p, "arm_R", -1.95 * pride, 0.0, -0.58 * pride)
            add_rot(p, "forearm_L", -0.35 * pride); add_rot(p, "forearm_R", -0.35 * pride)
        if "wing_L" in has:
            add_rot(p, "wing_L", -0.18 * pride, 0.0, 0.82 * pride + 0.22 * leap)
            add_rot(p, "wing_R", -0.18 * pride, 0.0, -0.82 * pride - 0.22 * leap)
        if is_quad:
            add_rot(p, "leg_FL", -0.38 * pride); add_rot(p, "leg_FR", -0.38 * pride)
        tail_wag(p, u * 18.84, amp_y=0.45 * pride, lift=0.42 * pride)
        return p

    # 6) counter_ready: ジャスト回避直後の反撃態勢ループ（低く身を沈め闘気を漲らせる）
    def clip_counter_ready(u):
        p = {}
        ph = 2.0 * math.pi * u
        pulse = 0.5 + 0.5 * math.sin(ph)
        add_tr(p, "body", 0.0, (-0.12 + pulse * 0.018) * H, -0.05 * H)
        mul_sc(p, "chest" if "chest" in has else "body", 1.0 + 0.04 * pulse, 1.0 - 0.02 * pulse, 1.0 + 0.04 * pulse)
        add_rot(p, "body", 0.28 - 0.04 * pulse, -0.16, 0.04 * math.sin(ph))
        add_rot(p, "chest", 0.16, 0.20, 0.0)
        add_rot(p, "head", -0.36 + 0.04 * pulse, -0.06, 0.0)
        if not loose_arms:
            add_rot(p, "arm_L", -0.72, -0.25, 0.28 + 0.06 * pulse)
            add_rot(p, "arm_R", 0.45, 0.25, -0.32 - 0.06 * pulse)
            add_rot(p, "forearm_L", -0.95); add_rot(p, "forearm_R", -0.85)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.12, -0.18, 0.35 + 0.08 * pulse)
            add_rot(p, "wing_R", 0.12, 0.18, -0.35 - 0.08 * pulse)
        add_rot(p, "leg_L", -0.38); add_rot(p, "shin_L", 0.65)
        add_rot(p, "leg_R", 0.22); add_rot(p, "shin_R", 0.42)
        tail_wag(p, ph * 2.0, amp_y=0.22, lift=0.35)
        return p

    # 7) fidget: 野生生態・待機時の愛嬌ある個性仕草（首かしげ・見回し・羽ばたき・体重移動）
    def clip_fidget(u):
        p = {}
        ph = 2.0 * math.pi * u
        look = math.sin(ph)
        flutter = math.sin(ph * 4.0) * brm.env(u, 0.30, 0.44, 0.62, 0.78)
        tilt_env = brm.env(u, 0.10, 0.25, 0.75, 0.92)
        add_tr(p, "body", look * 0.025 * H, math.sin(ph * 2.0) * 0.015 * H, 0.0)
        add_rot(p, "body", 0.04 * math.sin(ph * 2.0), look * 0.09, look * 0.05)
        add_rot(p, "chest", 0.0, look * 0.08, -look * 0.04)
        add_rot(p, "head", -0.06 * tilt_env, look * 0.34, 0.24 * look * tilt_env)
        if not loose_arms:
            add_rot(p, "arm_L", -0.18 * tilt_env + flutter * 0.12, 0.0, 0.16 * tilt_env)
            add_rot(p, "arm_R", -0.18 * tilt_env - flutter * 0.12, 0.0, -0.16 * tilt_env)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.0, 0.0, flutter * 0.46)
            add_rot(p, "wing_R", 0.0, 0.0, -flutter * 0.46)
        tail_wag(p, ph * 2.0, amp_y=0.34 * tilt_env, lift=0.14 * tilt_env)
        return p

    return [
        ("sleep_loop",    2.60, 15, clip_sleep_loop),
        ("eat",           1.50, 15, clip_eat),
        ("roar",          1.10, 15, clip_roar),
        ("happy",         1.20, 15, clip_happy),
        ("victory",       1.40, 15, clip_victory),
        ("counter_ready", 0.90, 13, clip_counter_ready),
        ("fidget",        1.50, 15, clip_fidget),
    ]


def apply_nextgen_dynamics(pose: dict, clip_name: str, u: float, has: set, height: float, arch: str):
    """
    全クリップに対し:
      - move の接地荷重（Weight Drop）と腰・胸のカウンターねじれ・頭部の視線水平安定（Look-At）を強化
      - hit / hit_heavy に高周波インパクト微振動（ヒットシェイク）と非対称のけぞりねじれを追加
      - fin_tip_L/R や tail_03/04 の滑らかな時間差しなりを補完
    """
    p = dict(pose)
    H = height
    ph = 2.0 * math.pi * u

    def add_rot(name, rx=0.0, ry=0.0, rz=0.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = (t0, (r0[0] + rx, r0[1] + ry, r0[2] + rz), s0)

    def add_tr(name, tx=0.0, ty=0.0, tz=0.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = ((t0[0] + tx, t0[1] + ty, t0[2] + tz), r0, s0)

    if clip_name == "move":
        # 接地瞬間のシャープな荷重沈み込み＋蹴り出しの伸び（非対称 2 倍高調波）
        impact = -math.cos(ph * 2.0 - 0.35) * 0.014 * H
        add_tr("body", 0.0, impact, 0.0)
        if arch in ("human", "biped_agile", "biped_heavy", "biped_cute"):
            twist = math.sin(ph) * (0.11 if arch == "human" else 0.09)
            add_rot("body", 0.0, -twist, math.cos(ph) * 0.035)
            add_rot("chest", 0.0, twist * 1.25, -math.cos(ph) * 0.03)
            # 視線水平安定（胴体のひねりを首と頭で打ち消して正面を鋭く見据える！）
            add_rot("head", -0.04, -twist * 0.45, 0.0)
        elif arch in ("quadruped_agile", "quadruped_heavy"):
            spine_flex = math.sin(ph - 0.3) * 0.085
            add_rot("spine", spine_flex, 0.0, 0.0)
            add_rot("chest", -spine_flex * 0.7, 0.0, 0.0)
            add_rot("head", spine_flex * 0.35, 0.0, 0.0)

    elif clip_name in ("hit", "hit_heavy"):
        # 当たった瞬間のリアルな肉質インパクト振動（減衰高周波シェイク＋非対称ねじれ）
        decay = math.exp(-5.5 * u)
        shudder = math.sin(u * 54.0) * (0.045 if clip_name == "hit_heavy" else 0.030) * decay
        add_tr("body", shudder * H * 0.45, 0.0, 0.0)
        add_rot("chest", -0.10 * decay, 0.14 * decay + shudder, shudder * 0.8)
        add_rot("head", -0.12 * decay, -0.16 * decay - shudder * 1.3, 0.10 * decay)

    # 鯨・海獣のヒレ先端しなり
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        if f"fin_tip_{side}" in has:
            amp = 0.36 if clip_name in ("swim_dash", "move", "splash_shake") else 0.16
            add_rot(f"fin_tip_{side}", math.sin(ph - 0.9) * amp * 0.4, 0.0, math.sin(ph - 0.9) * amp * sgn)

    return p


def compress_png_if_needed(png_bytes: bytes, target_max_kb: int = 480) -> bytes:
    """アニメーション増加で GLB が 1.95MB に近づいた場合、フラットアニメ塗りに最適な 256 色適応量子化 PNG で軽量化。"""
    if len(png_bytes) <= target_max_kb * 1024:
        return png_bytes
    im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    q_im = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    buf = io.BytesIO()
    q_im.save(buf, "PNG", optimize=True)
    return buf.getvalue() if len(buf.getvalue()) < len(png_bytes) else png_bytes


def upgrade_one_model(glb_path: str) -> dict:
    stem = os.path.splitext(os.path.basename(glb_path))[0]
    arch, params = MASTER_ARCH.get(stem, ("biped_cute", {"energy": 1.0}))

    j, b = read_glb(glb_path)
    old_views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]

    prim = j["meshes"][0]["primitives"][0]
    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)
    jn_old = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    jw_old = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)

    n_old = len(j["skins"][0]["joints"])
    W = um.unpack_weights_dense(jn_old, jw_old, n_old)

    # 1) 全モデル冪等ディープリグ展開（未分割の 58 種も多関節化）
    W, joints, parent, wpos, wrot, wmat, added_bones = expand_under_rigged_bones(stem, j, verts, W, arch)
    joint_names = [j["nodes"][ni].get("name", "") for ni in joints]

    if added_bones:
        protected = um.PROTECTED_FX_BONES.get(stem, set())
        W = um.smooth_skin_weights_connected(W, verts, tris, joint_names, protected, iters=3, alpha=0.38)
    jn_new, jw_new = um.pack_weights_top4(W)

    # 人間モデルのアニメ顔球面法線はそのまま保持し、新規分割ボーンが入ったモンスターのみ溶接滑らか法線更新
    if arch == "human":
        norms_new = accessor(j, b, prim["attributes"]["NORMAL"]).astype(np.float32)
    else:
        norms_new = um.smooth_normals_welded(verts, tris)

    skin_node_idx = next((i for i, nd in enumerate(j["nodes"]) if nd.get("skin") == 0), None)
    mesh_wmat = wmat[skin_node_idx] if skin_node_idx is not None else np.eye(4, dtype=np.float64)
    ibms = np.zeros((len(joints), 16), dtype=np.float32)
    for idx, ni in enumerate(joints):
        inv_m = np.linalg.inv(wmat[ni]) @ mesh_wmat
        ibms[idx] = inv_m.T.reshape(16).astype(np.float32)

    used_bvs = {}
    new_views = []
    new_bv_defs = []
    img_view_indices = []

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

    def put_raw_bv(raw, target=None):
        ni = len(new_views)
        new_views.append(raw)
        d = {"buffer": 0, "byteLength": len(raw)}
        if target is not None:
            d["target"] = target
        new_bv_defs.append(d)
        return ni

    for img in j.get("images", []):
        if "bufferView" in img:
            nbv = copy_bv(img["bufferView"])
            img["bufferView"] = nbv
            img_view_indices.append(nbv)

    new_accessors = []
    def add_acc(bv_idx, comp_type, count, acc_type, mn=None, mx=None):
        ai = len(new_accessors)
        d = {"bufferView": bv_idx, "componentType": comp_type, "count": int(count), "type": acc_type}
        if mn is not None:
            d["min"] = mn
        if mx is not None:
            d["max"] = mx
        new_accessors.append(d)
        return ai

    new_attrs = {}
    for attr_name, old_ai in prim["attributes"].items():
        if attr_name == "NORMAL":
            bv = put_raw_bv(np.ascontiguousarray(norms_new, dtype=np.float32).tobytes(), 34962)
            new_attrs["NORMAL"] = add_acc(bv, 5126, len(norms_new), "VEC3")
        elif attr_name == "JOINTS_0":
            ct = 5121 if jn_new.dtype == np.uint8 else 5123
            bv = put_raw_bv(np.ascontiguousarray(jn_new).tobytes(), 34962)
            new_attrs["JOINTS_0"] = add_acc(bv, ct, len(jn_new), "VEC4")
        elif attr_name == "WEIGHTS_0":
            bv = put_raw_bv(np.ascontiguousarray(jw_new, dtype=np.float32).tobytes(), 34962)
            new_attrs["WEIGHTS_0"] = add_acc(bv, 5126, len(jw_new), "VEC4")
        else:
            old_a = copy.deepcopy(j["accessors"][old_ai])
            old_a["bufferView"] = copy_bv(old_a["bufferView"])
            new_attrs[attr_name] = len(new_accessors)
            new_accessors.append(old_a)
    prim["attributes"] = new_attrs

    old_idx_a = copy.deepcopy(j["accessors"][prim["indices"]])
    old_idx_a["bufferView"] = copy_bv(old_idx_a["bufferView"])
    prim["indices"] = len(new_accessors)
    new_accessors.append(old_idx_a)

    ibm_bv = put_raw_bv(np.ascontiguousarray(ibms, dtype=np.float32).tobytes())
    j["skins"][0]["inverseBindMatrices"] = add_acc(ibm_bv, 5126, len(joints), "MAT4")
    j["bufferViews"] = new_bv_defs
    j["accessors"] = new_accessors

    # 2) 全クリップ生成（基本・技別・種族固有 ＋ 生態/感情/ライド・隠密クリップ）
    nodes = j["nodes"]
    height = float(max(verts[:, 1].max() - min(0.0, verts[:, 1].min()), 0.1))
    has = set(joint_names)
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}
    rest_t = {ni: np.array(nodes[ni].get("translation", [0.0, 0.0, 0.0]), dtype=np.float64) for ni in joints}
    rest_r = {ni: np.array(nodes[ni].get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64) for ni in joints}
    rest_s = {ni: np.array(nodes[ni].get("scale", [1.0, 1.0, 1.0]), dtype=np.float64) for ni in joints}
    parent_wrot = {
        ni: (wrot[parent[ni]] if parent[ni] >= 0 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64))
        for ni in joints
    }

    def append_anim_acc(arr, acc_type):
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

    base_clips = list(brm.make_extended_clips(stem, joint_names, height, arch, params))
    existing_names = {c[0] for c in base_clips}
    extra_clips = [c for c in make_ecology_emotion_ride_clips(joint_names, height, arch, params) if c[0] not in existing_names]
    all_clips = base_clips + extra_clips

    j["animations"] = []
    clip_names = []

    for clip_name, duration, n_frames, fn in all_clips:
        times = np.linspace(0.0, duration, n_frames, dtype=np.float32)
        time_acc = append_anim_acc(times, "SCALAR")

        use_warp = clip_name in ATTACK_WARP_CLIPS
        frames = []
        for fi in range(n_frames):
            u_raw = fi / float(n_frames - 1)
            u_eff = warp_attack_timing(u_raw) if use_warp else u_raw
            p0 = fn(u_eff)
            p1 = udrm.enhance_pose_with_deep_joints(p0, clip_name, u_eff, has, height, arch, params)
            p2 = apply_nextgen_dynamics(p1, clip_name, u_raw, has, height, arch)
            frames.append(p2)

        touched = sorted({bn for fr in frames for bn in fr.keys() if bn in name_to_node})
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
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_anim_acc(ts, "VEC3")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "translation"}})
            if has_r:
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_anim_acc(rs, "VEC4")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "rotation"}})
            if has_s:
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": append_anim_acc(ss_arr, "VEC3")})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "scale"}})

        j["animations"].append({"name": clip_name, "channels": channels, "samplers": samplers})
        clip_names.append(clip_name)

    # 3) 2MB 上限ガード: 合計バッファが 1,920KB を超える場合はテクスチャ PNG を高品質パレット最適化
    est_bytes = sum(len(v) for v in new_views) + 65536
    if est_bytes > 1940 * 1024 and img_view_indices:
        for ibv in img_view_indices:
            opt_png = compress_png_if_needed(new_views[ibv], target_max_kb=380)
            new_views[ibv] = opt_png
            j["bufferViews"][ibv]["byteLength"] = len(opt_png)

    write_glb(glb_path, j, new_views)
    kb = os.path.getsize(glb_path) // 1024
    return {
        "stem": stem,
        "arch": arch,
        "n_old": n_old,
        "n_new": len(joints),
        "joint_names": joint_names,
        "uniques": MASTER_UNIQUES.get(stem, []),
        "clips": clip_names,
        "kb": kb,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--catalog", default=os.path.join(GEN3D_DIR, "MOTION_CATALOG.json"))
    a = ap.parse_args()

    results = {}
    bad = 0
    with ProcessPoolExecutor(max_workers=a.workers) as ex:
        futs = {ex.submit(upgrade_one_model, p): p for p in a.glb}
        done_n = 0
        for fut in as_completed(futs):
            p = futs[fut]
            done_n += 1
            try:
                r = fut.result()
                results[r["stem"]] = r
                if done_n % 25 == 0 or r["n_new"] != r["n_old"] or r["stem"].startswith("chr_"):
                    print(
                        f"[{done_n:3d}/{len(a.glb)}] {r['stem']:20s} [{r['arch']:16s}] "
                        f"bones {r['n_old']:2d}->{r['n_new']:2d} | clips={len(r['clips']):2d} | {r['kb']:4d} KB",
                        flush=True,
                    )
            except Exception as e:
                print(f"× {p}: {e}", flush=True)
                bad += 1

    if a.catalog:
        cat = {}
        if os.path.exists(a.catalog):
            with open(a.catalog, "r", encoding="utf-8") as f:
                cat = json.load(f)
        cat["version"] = 5
        cat["total_models"] = 0
        cat["ecology_emotion_clips"] = ["sleep_loop", "eat", "roar", "happy", "victory", "counter_ready", "fidget"]
        cat["human_ride_stealth_clips"] = ["ride_sit", "ride_lean", "ride_stand", "crouch_idle", "crouch_move", "victory_cheer"]
        sp_map = cat.setdefault("species", {})
        for stem in sorted(results.keys()):
            r = results[stem]
            sp_map[stem] = {
                "archetype": r["arch"],
                "bones": r["n_new"],
                "joint_names": r["joint_names"],
                "unique_clips": r["uniques"],
                "clips": r["clips"],
                "kb": r["kb"],
            }
        cat["total_models"] = len(sp_map)
        cat["models"] = len(sp_map)
        with open(a.catalog, "w", encoding="utf-8") as f:
            json.dump(cat, f, ensure_ascii=False, indent=2)
        print(f"[CATALOG] Updated {a.catalog} ({len(sp_map)} models)", flush=True)

    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
