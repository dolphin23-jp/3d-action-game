#!/usr/bin/env python3
"""
全 56 体（人間 9 体・モンスター 47 体）を「本格多関節リグ（12〜28 ボーン）」＋
「全関節連動の細密モーション（15〜21 クリップ/体）」へ一括アップグレードする統合エンジン。

リグ精密化（すべて既存の SPECIES_FX / findParts / 発注書 parts と 100% 互換）:
  - 体幹 5 節: body (骨盤) -> spine (腰背骨) -> chest (胸郭) -> neck (首) -> head (頭)
  - 腕 4 節:   chest -> shoulder_L/R (鎖骨/肩) -> arm_L/R (上腕) -> forearm_L/R (前腕) -> hand_L/R (手首/手)
  - 脚 3 節:   leg_L/R -> shin_L/R -> foot_L/R（四足・カエルも leg_FL..BR -> shin_FL..BR -> foot_FL..BR）
  - 翼 4 節:   wing_L/R -> wing_mid_L/R (翼肘/折りたたみ) -> wing_tip_L/R (翼手首) -> wing_feather_L/R (風切羽先)
               ＋ 下翼 2 節化 (wing_lower_L/R -> wing_lower_tip_L/R)
  - 尾 3〜4 節: tail_01 -> tail_02 -> tail_03 (東洋龍は tail_04 まで)
  - 触手 3 節:  dengasa の tuft_1..4 -> tuft_1..4_mid -> tuft_1..4_tip
  - 断面重心ベース関節配置: 曲がった羽・尾・脚・触手の実際の 3D 中心線に沿って関節を置く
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
import bake_rich_motions as brm  # noqa: E402


# ──────────────────────────────────────────────────────────────────────
# 1. 断面重心ベースの本格多関節リグ自動構築（12〜28 ボーン）
# ──────────────────────────────────────────────────────────────────────

def ss_np(e0, e1, x):
    t = np.clip((x - e0) / max(e1 - e0, 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_deep_skeleton(stem, j, verts, W, arch):
    """
    クリーンなベース GLB（既存ボーン）から、羽 4 節・腕 4 節・脚 3 節・体幹 5 節・尾 3〜4 節・
    触手 3 節の本格多関節リグを 1 パスで精密に構築する。
    """
    nodes = j["nodes"]
    skin = j["skins"][0]
    joints = list(skin["joints"])
    scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]

    # 1) P3 非標準ボーン名を actors.ts 互換へ正規化
    renames = um.BONE_RENAMES.get(stem, {})
    for ni in joints:
        nm = nodes[ni].get("name", "")
        if nm in renames:
            nodes[ni]["name"] = renames[nm]

    parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}
    node_to_jidx = {ni: idx for idx, ni in enumerate(joints)}
    protected = um.PROTECTED_FX_BONES.get(stem, set())

    height = float(max(verts[:, 1].max() - min(0.0, verts[:, 1].min()), 0.1))
    added = []

    def add_joint(name, parent_ni, world_p, world_q=None):
        nonlocal parent, wpos, wrot, wmat, W
        if world_q is None:
            world_q = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
        p_pos = wpos[parent_ni]
        p_rot = wrot[parent_ni]
        lt = um.q_rotate_vec(um.q_conj(p_rot), world_p - p_pos)
        lr = um.q_norm(um.q_mul(um.q_conj(p_rot), world_q))
        ni = len(nodes)
        nodes.append({
            "name": name,
            "translation": [float(lt[0]), float(lt[1]), float(lt[2])],
            "rotation": [float(lr[0]), float(lr[1]), float(lr[2]), float(lr[3])],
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

    def slice_center(pts, piv, axis, limb_len, frac):
        """指定区間 frac±0.10 にある頂点の 3D 重心（実際の解剖学的中心線）を返す。"""
        proj = (pts - piv) @ axis
        target = frac * limb_len
        band = np.abs(proj - target) <= max(0.11 * limb_len, 0.015 * height)
        if band.sum() >= 6:
            return pts[band].mean(axis=0)
        return piv + axis * target

    # ── (A) 体幹多関節チェーン: body -> spine -> chest -> neck -> head ──
    if "body" in name_to_node and arch not in ("hopper_blob", "spirit_floater") or stem == "yomiakari":
        body_ni = name_to_node["body"]
        body_j = node_to_jidx[body_ni]
        head_top_ni = name_to_node.get("neck", name_to_node.get("head"))
        if head_top_ni is not None and parent[head_top_ni] == body_ni:
            p_b = wpos[body_ni]
            p_h = wpos[head_top_ni]
            span = float(np.linalg.norm(p_h - p_b))
            if span > height * 0.12:
                axis = (p_h - p_b) / span
                pts_b = verts[W[:, body_j] > 0.25]
                if len(pts_b) < 12:
                    pts_b = verts

                has_neck_already = "neck" in name_to_node
                # spine (32%), chest (62%), neck (86% if not already present and not yomiakari)
                p_spine = slice_center(pts_b, p_b, axis, span, 0.32)
                p_chest = slice_center(pts_b, p_b, axis, span, 0.62)
                # Keep spine & chest centered in X for symmetry
                p_spine[0] = (p_b[0] + p_h[0]) * 0.5
                p_chest[0] = (p_b[0] + p_h[0]) * 0.5

                spine_ni, spine_j = add_joint("spine", body_ni, p_spine)
                chest_ni, chest_j = add_joint("chest", spine_ni, p_chest)

                add_neck = (not has_neck_already) and ("head" in name_to_node) and (span > height * 0.16) and (stem != "yomiakari")
                if add_neck:
                    p_neck = p_b + axis * (span * 0.85)
                    p_neck[0] = p_h[0]
                    neck_ni, neck_j = add_joint("neck", chest_ni, p_neck)
                else:
                    neck_ni = name_to_node.get("neck")
                    neck_j = node_to_jidx[neck_ni] if neck_ni is not None else None

                # 上半身の子ボーンを chest 配下へ、head を neck 配下へ移動
                upper_names = {
                    "neck", "arm_L", "arm_R", "wing_L", "wing_R",
                    "wing_lower_L", "wing_lower_R", "volcano", "cape_fx",
                    "mirror_fx", "mane_fx", "crest", "hat", "cap", "crystal_crown",
                }
                if arch.startswith("quadruped") or arch == "serpent_dragon":
                    upper_names.update({"leg_FL", "leg_FR"})
                for ch_ni in list(nodes[body_ni].get("children", [])):
                    if ch_ni == spine_ni:
                        continue
                    cnm = nodes[ch_ni].get("name", "")
                    if cnm == "head":
                        reparent_keep_world(ch_ni, neck_ni if neck_ni is not None else chest_ni)
                    elif cnm in upper_names:
                        reparent_keep_world(ch_ni, chest_ni)

                # body のウェイトを body / spine / chest (/ neck) へ滑らかに分配
                s_val = ((verts - p_b) @ axis) / span
                bw = W[:, body_j].copy()
                t1 = ss_np(0.18, 0.44, s_val)
                t2 = ss_np(0.48, 0.74, s_val)
                if add_neck:
                    t3 = ss_np(0.76, 0.96, s_val)
                    W[:, body_j]  = bw * (1.0 - t1)
                    W[:, spine_j] = bw * t1 * (1.0 - t2)
                    W[:, chest_j] = bw * t2 * (1.0 - t3)
                    W[:, neck_j]  = bw * t3
                else:
                    W[:, body_j]  = bw * (1.0 - t1)
                    W[:, spine_j] = bw * t1 * (1.0 - t2)
                    W[:, chest_j] = bw * t2

    # ── (B) 肩/鎖骨ボーン挿入: chest -> shoulder_L/R -> arm_L/R ──
    if "chest" in name_to_node and "arm_L" in name_to_node and "arm_R" in name_to_node and arch not in ("spirit_floater", "hopper_blob"):
        chest_ni = name_to_node["chest"]
        chest_j = node_to_jidx[chest_ni]
        for side in ("L", "R"):
            arm_ni = name_to_node[f"arm_{side}"]
            sh_name = f"shoulder_{side}"
            if parent[arm_ni] == chest_ni and sh_name not in name_to_node:
                p_c = wpos[chest_ni]
                p_a = wpos[arm_ni]
                if np.linalg.norm(p_a - p_c) > height * 0.05:
                    # 鎖骨ピボットは胸中心と肩関節の 42% 地点（高さは肩付近）
                    p_sh = np.array([
                        p_c[0] + (p_a[0] - p_c[0]) * 0.42,
                        p_c[1] * 0.35 + p_a[1] * 0.65,
                        p_c[2] * 0.40 + p_a[2] * 0.60,
                    ], dtype=np.float64)
                    sh_ni, sh_j = add_joint(sh_name, chest_ni, p_sh)
                    reparent_keep_world(arm_ni, sh_ni)
                    # 肩まわりの胸頂点の一部を shoulder へ柔らかく割り当て（肩すくめ・呼吸連動）
                    sgn = 1.0 if side == "L" else -1.0
                    dist_sh = np.linalg.norm(verts - p_a, axis=1)
                    side_ok = (verts[:, 0] - p_c[0]) * sgn > height * 0.03
                    k_sh = (1.0 - ss_np(0.06 * height, 0.22 * height, dist_sh)) * side_ok.astype(np.float64) * 0.55
                    cw = W[:, chest_j].copy()
                    W[:, sh_j] += cw * k_sh
                    W[:, chest_j] = cw * (1.0 - k_sh)

    # ── (C) 汎用 N 節チェーン分割ヘルパー（断面重心ベース） ──
    def measure_limb(p_name, allow_with_children=False):
        if p_name not in name_to_node or p_name in protected:
            return None
        p_ni = name_to_node[p_name]
        if (not allow_with_children) and nodes[p_ni].get("children"):
            return None
        p_j = node_to_jidx[p_ni]
        mask = W[:, p_j] > 0.22
        if mask.sum() < 16:
            return None
        pts = verts[mask]
        piv = wpos[p_ni]
        dists = np.linalg.norm(pts - piv, axis=1)
        far = dists >= np.percentile(dists, 86)
        tip = pts[far].mean(axis=0)
        vec = tip - piv
        length = float(np.linalg.norm(vec))
        return (p_ni, p_j, piv, pts, vec, length)

    def apply_chain(info, child_names, fracs):
        """
        親ボーン 1 本を [parent] -> child_names[0] -> child_names[1] -> ... の多関節チェーンへ分割。
        各関節位置は実際の 3D 断面重心（slice_center）から算出し、滑らかウェイト分配を行う。
        """
        p_ni, p_j, piv, pts, vec, length = info
        if length < 1e-6:
            return
        axis = vec / length
        n_seg = len(child_names) + 1
        # すでに存在しない名前のみ順にぶら下げる
        cur_p_ni = p_ni
        j_indices = [p_j]
        for cn, fr in zip(child_names, fracs):
            if cn in name_to_node:
                return
            jp = slice_center(pts, piv, axis, length, fr)
            c_ni, c_j = add_joint(cn, cur_p_ni, jp)
            j_indices.append(c_j)
            cur_p_ni = c_ni

        # Partition-of-unity 滑らかウェイト分配
        s_val = ((verts - piv) @ axis) / length
        pw = W[:, p_j].copy()
        W[:, p_j] = 0.0
        half_w = min(0.11, 0.38 / n_seg)
        # 累積ステップ関数 T_k: fracs[k] より先で 1
        Ts = [ss_np(fr - half_w, fr + half_w, s_val) for fr in fracs]
        for seg_i, j_col in enumerate(j_indices):
            left_ok = 1.0 if seg_i == 0 else Ts[seg_i - 1]
            right_ok = 1.0 if seg_i == len(j_indices) - 1 else (1.0 - Ts[seg_i])
            W[:, j_col] += pw * left_ok * right_ok

    def split_pair_chain(pL, cL_list, pR, cR_list, fracs, min_ratio=0.11):
        iL = measure_limb(pL)
        iR = measure_limb(pR)
        if iL and iR and max(iL[5], iR[5]) >= height * min_ratio and min(iL[5], iR[5]) >= height * (min_ratio * 0.68):
            apply_chain(iL, cL_list, fracs)
            apply_chain(iR, cR_list, fracs)

    # ── (D) 腕の細密化: arm -> forearm -> hand（既存 forearm/lance/arm_tip がある場合も手首/先端を追加！）──
    if arch != "spirit_floater" or stem == "tsukigane":
        if "arm_L" in name_to_node and "arm_R" in name_to_node:
            # 既存で forearm_L / arm_L_tip / lance_L が既にある場合はその先へ hand / tip を追加
            if "forearm_L" in name_to_node and "forearm_R" in name_to_node:
                split_pair_chain("forearm_L", ["hand_L"], "forearm_R", ["hand_R"], [0.58], min_ratio=0.08)
            elif "arm_L_tip" in name_to_node and "arm_R_tip" in name_to_node:
                split_pair_chain("arm_L_tip", ["hand_L"], "arm_R_tip", ["hand_R"], [0.55], min_ratio=0.08)
            elif "lance_L" in name_to_node and "lance_R" in name_to_node:
                split_pair_chain("lance_L", ["lance_tip_L"], "lance_R", ["lance_tip_R"], [0.55], min_ratio=0.10)
            else:
                # 腕の長さに応じて 3 節 (arm -> forearm -> hand) または 2 節 (arm -> forearm)
                iL = measure_limb("arm_L")
                iR = measure_limb("arm_R")
                if iL and iR:
                    m_len = max(iL[5], iR[5])
                    if m_len >= height * 0.16:
                        split_pair_chain("arm_L", ["forearm_L", "hand_L"], "arm_R", ["forearm_R", "hand_R"], [0.42, 0.78], min_ratio=0.15)
                    elif m_len >= height * 0.09:
                        split_pair_chain("arm_L", ["forearm_L"], "arm_R", ["forearm_R"], [0.50], min_ratio=0.09)
        elif stem == "tsukigane" and "arm_R" in name_to_node:
            info = measure_limb("arm_R")
            if info and info[5] >= height * 0.12:
                apply_chain(info, ["forearm_R"], [0.50])

    # ── (E) 脚・足首の細密化: leg -> shin -> foot（全二足・四足・鳥・龍・カエル！）──
    if "leg_L_low" in name_to_node and "leg_R_low" in name_to_node:
        split_pair_chain("leg_L_low", ["foot_L"], "leg_R_low", ["foot_R"], [0.58], min_ratio=0.08)
    else:
        for pL, sL, fL, pR, sR, fR in [
            ("leg_L",  "shin_L",  "foot_L",  "leg_R",  "shin_R",  "foot_R"),
            ("leg_FL", "shin_FL", "foot_FL", "leg_FR", "shin_FR", "foot_FR"),
            ("leg_BL", "shin_BL", "foot_BL", "leg_BR", "shin_BR", "foot_BR"),
        ]:
            iL = measure_limb(pL)
            iR = measure_limb(pR)
            if not (iL and iR):
                continue
            m_len = max(iL[5], iR[5])
            if m_len >= height * 0.15:
                split_pair_chain(pL, [sL, fL], pR, [sR, fR], [0.42, 0.78], min_ratio=0.14)
            elif m_len >= height * 0.09:
                split_pair_chain(pL, [sL], pR, [sR], [0.50], min_ratio=0.09)

    # ── (F) 羽・翼の 4 節化: wing -> wing_mid -> wing_tip -> wing_feather ──
    # （sheer 保護の chikari/hikarimai・ハイブリッド葉の watagumo は protected で安全スキップ）
    iWL = measure_limb("wing_L")
    iWR = measure_limb("wing_R")
    if iWL and iWR:
        w_len = max(iWL[5], iWR[5])
        if w_len >= height * 0.24:
            split_pair_chain(
                "wing_L", ["wing_mid_L", "wing_tip_L", "wing_feather_L"],
                "wing_R", ["wing_mid_R", "wing_tip_R", "wing_feather_R"],
                [0.30, 0.58, 0.80], min_ratio=0.22,
            )
        elif w_len >= height * 0.12:
            split_pair_chain(
                "wing_L", ["wing_mid_L", "wing_tip_L"],
                "wing_R", ["wing_mid_R", "wing_tip_R"],
                [0.38, 0.72], min_ratio=0.12,
            )
    # 下翼も 2 節化 (amakakeru 等)
    split_pair_chain("wing_lower_L", ["wing_lower_tip_L"], "wing_lower_R", ["wing_lower_tip_R"], [0.52], min_ratio=0.15)

    # ── (G) 尻尾の 3〜4 節化（tail_01 -> tail_02 -> tail_03 [-> tail_04]）──
    if "tail_01" in name_to_node and "tail_02" not in name_to_node:
        info = measure_limb("tail_01")
        if info:
            if info[5] >= height * 0.26:
                apply_chain(info, ["tail_02", "tail_03"], [0.34, 0.68])
            elif info[5] >= height * 0.14:
                apply_chain(info, ["tail_02"], [0.50])
    elif "tail_02" in name_to_node and "tail_03" not in name_to_node:
        info = measure_limb("tail_02")
        if info and info[5] >= height * 0.14:
            if stem == "unryu" and info[5] >= height * 0.28:
                apply_chain(info, ["tail_03", "tail_04"], [0.38, 0.72])
            else:
                apply_chain(info, ["tail_03"], [0.50])

    # ── (H) クラゲ触手・耳・飾りの多節化 ──
    for tn in ("tuft_1", "tuft_2", "tuft_3", "tuft_4"):
        if tn in name_to_node:
            info = measure_limb(tn)
            if info and info[5] >= height * 0.20:
                apply_chain(info, [f"{tn}_mid", f"{tn}_tip"], [0.34, 0.68])
    for side in ("L", "R"):
        if f"tuft_{side}" in name_to_node and f"tuft_{side}" not in protected:
            info = measure_limb(f"tuft_{side}")
            if info and info[5] >= height * 0.14:
                apply_chain(info, [f"tuft_tip_{side}"], [0.52])

    skin["joints"] = joints
    parent, wpos, wrot, wmat = um.compute_world_transforms(nodes, scene_roots)
    return W, joints, parent, wpos, wrot, wmat, added


# ──────────────────────────────────────────────────────────────────────
# 2. 全新関節を生き生きと動かす多関節ディテール重ね掛けレイヤー
# ──────────────────────────────────────────────────────────────────────

def enhance_pose_with_deep_joints(pose, clip_name, u, has, height, arch, params):
    """
    基本 15〜21 クリップのポーズに対し、新設した細密関節
    (spine / neck / shoulder_L,R / hand_L,R / foot_* / wing_mid / wing_feather / wing_lower_tip /
     tail_03,04 / tuft_*_mid,tip / lance_tip_*) の繊細な二次運動・時間差しなり・空気力学波形を重ねる。
    """
    p = dict(pose)
    H = height
    is_bird = arch == "bird"
    is_wdrag = arch == "winged_dragon"
    is_serp = arch == "serpent_dragon"
    is_quad = arch in ("quadruped_agile", "quadruped_heavy")
    is_human = arch == "human"
    loose_arms = params.get("loose_arms", 0.0) > 0.5

    def add_rot(name, rx=0.0, ry=0.0, rz=0.0):
        if name not in has:
            return
        t0, r0, s0 = p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
        p[name] = (t0, (r0[0] + rx, r0[1] + ry, r0[2] + rz), s0)

    def get_rot(name):
        return p.get(name, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))[1]

    ph = 2.0 * math.pi * u

    # ── 1) 体幹 5 節の滑らかな連鎖（body -> spine -> chest -> neck -> head）──
    brx, bry, brz = get_rot("body")
    crx, cry, crz = get_rot("chest")
    hrx, hry, hrz = get_rot("head")
    if "spine" in has:
        # 腰と胸の間を滑らかに S 字補間＋位相わずかに遅らせた呼吸しなり
        add_rot("spine", (brx + crx) * 0.28 + math.sin(ph - 0.3) * 0.025,
                (bry + cry) * 0.25, (brz + crz) * 0.28)
    if "neck" in has and clip_name not in ("serpent_dragon",):
        if clip_name == "move" and is_bird:
            # 鳥特有の「首の前後 S 字ボブ」（首が前へ出るとき頭が逆回転して視線を水平固定！）
            bob = math.sin(ph * 2.0 - 0.3)
            add_rot("neck", 0.22 * bob + 0.08, 0.0, 0.0)
            add_rot("head", -0.18 * bob, 0.0, 0.0)
        elif clip_name == "idle":
            add_rot("neck", math.sin(ph - 0.4) * 0.04, hry * 0.40, hrz * 0.35)
        else:
            add_rot("neck", hrx * 0.38, hry * 0.38, hrz * 0.30)

    # ── 2) 肩・鎖骨 (shoulder_L/R) & 手首 (hand_L/R, lance_tip_L/R) の細密表現 ──
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        arx, ary, arz = get_rot(f"arm_{side}")
        frx, _, _ = get_rot(f"forearm_{side}")
        if f"shoulder_{side}" in has:
            # 腕が上がると鎖骨も連動して自然に持ち上がり、引くと肩甲骨ごと後ろへ開く
            sh_lift = max(0.0, -arx) * 0.18 * sgn + (0.04 * math.sin(ph) * sgn if clip_name == "idle" else 0.0)
            sh_fwd = arx * 0.14
            sh_yaw = -arx * 0.12 * sgn
            add_rot(f"shoulder_{side}", sh_fwd, sh_yaw, sh_lift + arz * 0.22)
        if f"hand_{side}" in has and not loose_arms:
            if clip_name == "idle":
                # 脱力した自然な手首の揺れ
                add_rot(f"hand_{side}", -0.08 + math.sin(ph - 1.1) * 0.08, 0.0, -0.06 * sgn)
            elif clip_name == "move":
                # 腕振りの折り返しで手首がしなやかに遅れてスナップ
                add_rot(f"hand_{side}", math.sin(ph - 1.2 + (0.0 if side == "L" else math.pi)) * 0.28 - 0.10, 0.0, 0.0)
            elif clip_name in ("attack_a", "attack_b", "blade_combo", "throw_ball", "chest_drum", "belly_drum", "drum_beat"):
                # 打撃・投球・連打の瞬間に手首が鋭くスナップ！
                add_rot(f"hand_{side}", (arx + frx) * 0.22 - 0.15 * math.sin(u * 4.0 * math.pi), 0.0, -0.14 * sgn)
            elif clip_name in ("cheer", "talk", "command"):
                # 喜びの手振り・会話の表情豊かな手首返し
                add_rot(f"hand_{side}", -0.18 + math.sin(ph * 2.0) * 0.26, 0.0, math.cos(ph * 2.0) * 0.22 * sgn)
            elif clip_name in ("hit", "hit_heavy", "faint", "break_loop"):
                add_rot(f"hand_{side}", 0.35, 0.0, 0.22 * sgn)
            else:
                add_rot(f"hand_{side}", frx * 0.25, 0.0, 0.0)
        if f"lance_tip_{side}" in has:
            add_rot(f"lance_tip_{side}", arx * 0.12, 0.0, math.sin(ph * 2.0) * 0.05 * sgn)

    # ── 3) 足首・足先・蹄 (foot_L/R, foot_FL..BR) の接地＆蹴り出し表現 ──
    leg_pairs = [
        ("leg_L", "shin_L", "foot_L", 0.0),
        ("leg_R", "shin_R", "foot_R", math.pi),
        ("leg_FL", "shin_FL", "foot_FL", 0.0),
        ("leg_FR", "shin_FR", "foot_FR", math.pi),
        ("leg_BR", "shin_BR", "foot_BR", 0.15),
        ("leg_BL", "shin_BL", "foot_BL", math.pi + 0.15),
    ]
    for ln, sn, fn, ph_off in leg_pairs:
        if fn not in has:
            continue
        lrx, _, _ = get_rot(ln)
        srx, _, _ = get_rot(sn)
        if clip_name == "move":
            # リアルな歩行サイクル：後ろ蹴り出し時はつま先伸ばし(+rx)、前振り出し時は足首反らし(-rx)で地面を擦らない！
            push = max(0.0, math.sin(ph + ph_off))
            lift = max(0.0, math.cos(ph + ph_off))
            add_rot(fn, 0.42 * push - 0.34 * lift, 0.0, 0.0)
        elif clip_name in ("fly_loop", "takeoff", "dive_attack", "super_hop", "pounce"):
            # 空中では足首・爪を後ろへ流線形に伸ばす／丸める
            add_rot(fn, 0.55, 0.0, 0.0)
        elif clip_name == "land":
            # 着地時は足首を反らせて地面を掴む準備 → 着地で水平へ
            flare = brm.env(u, 0.25, 0.50, 0.65, 0.85)
            add_rot(fn, -0.45 * flare, 0.0, 0.0)
        elif clip_name in ("shiko_stomp", "earth_stomp"):
            # 四股上げ時はつま先を強く伸ばし、踏みつけ時は足裏を地面へ叩きつける
            add_rot(fn, -(lrx + srx) * 0.55, 0.0, 0.0)
        elif clip_name in ("hit_heavy", "faint"):
            add_rot(fn, 0.45, 0.0, 0.0)
        elif clip_name == "idle":
            # 待機時は足の傾きを打ち消して足裏を地面にピタッと接地！
            add_rot(fn, -(lrx + srx) * 0.80, 0.0, 0.0)
        else:
            add_rot(fn, -(lrx + srx) * 0.45, 0.0, 0.0)

    # ── 4) 羽・翼 4 節の本格空気力学ウェーブ (wing -> wing_mid -> wing_tip -> wing_feather) ──
    if "wing_mid_L" in has:
        if clip_name in ("fly_loop", "takeoff"):
            # 鳥のリアルな 8 の字羽ばたき：
            # 打ち下ろし(cos < 0)は翼をピンと伸ばし、引き上げ(cos > 0)は wing_mid を折りたたみ wing_tip/feather を垂らして空気抵抗を逃がす！
            beats = 3.0 if clip_name == "takeoff" else 1.0
            wph = ph * beats - (0.6 if clip_name == "takeoff" else 0.0)
            upstroke = max(0.0, math.cos(wph))       # 翼を上げる局面で 1
            downstroke = max(0.0, -math.cos(wph))    # 翼を打ち下ろす局面で 1
            for side, sgn in (("L", 1.0), ("R", -1.0)):
                # wing_mid: 引き上げ時に肘を折りたたみ＆わずかに後退、打ち下ろし時は大きく張る
                add_rot(f"wing_mid_{side}", 0.22 * upstroke - 0.14 * downstroke,
                        0.32 * upstroke * sgn, (-0.52 * upstroke + 0.18 * downstroke) * sgn)
                # wing_tip: 2 段階目の大きな遅れしなり
                add_rot(f"wing_tip_{side}", 0.18 * upstroke,
                        0.20 * upstroke * sgn, (-0.65 * upstroke + 0.30 * downstroke) * sgn)
                # wing_feather: 最外周の風切羽先が鞭のようにしなやかに遅れて反る！
                add_rot(f"wing_feather_{side}", 0.0, 0.0,
                        (math.sin(wph - 1.45) * 0.68 - 0.25 * upstroke) * sgn)
                add_rot(f"wing_lower_tip_{side}", 0.0, 0.0, math.sin(wph - 1.1) * 0.48 * sgn)
        elif clip_name == "dive_attack":
            # 急降下：ハヤブサのように wing_mid/tip/feather を鋭く後方デルタ翼へ折りたたむ！
            dive = brm.env(u, 0.35, 0.52, 0.74, 0.90)
            for side, sgn in (("L", 1.0), ("R", -1.0)):
                add_rot(f"wing_mid_{side}", 0.30 * dive, 0.65 * dive * sgn, -0.45 * dive * sgn)
                add_rot(f"wing_tip_{side}", 0.20 * dive, 0.55 * dive * sgn, -0.40 * dive * sgn)
                add_rot(f"wing_feather_{side}", 0.0, 0.35 * dive * sgn, -0.35 * dive * sgn)
        elif clip_name == "land":
            # 着地エアブレーキ：中翼〜風切羽を前方へ大きく扇状に広げて減速 → 着地後に綺麗に畳む
            flare = brm.env(u, 0.24, 0.48, 0.64, 0.86)
            fold = brm.ss(0.74, 1.0, u)
            for side, sgn in (("L", 1.0), ("R", -1.0)):
                add_rot(f"wing_mid_{side}", -0.25 * flare, (-0.35 * flare + 0.45 * fold) * sgn, (0.35 * flare - 0.28 * fold) * sgn)
                add_rot(f"wing_tip_{side}", -0.18 * flare, (-0.25 * flare + 0.40 * fold) * sgn, (0.45 * flare - 0.30 * fold) * sgn)
                add_rot(f"wing_feather_{side}", 0.0, 0.0, (0.55 * flare - 0.20 * fold) * sgn)
        elif clip_name == "idle":
            # 待機時は中翼・翼端をリラックスして体側へ美しく収め、羽先だけ微細に息づく
            for side, sgn in (("L", 1.0), ("R", -1.0)):
                add_rot(f"wing_mid_{side}", 0.08, 0.22 * sgn, (-0.18 + math.sin(ph - 0.5) * 0.06) * sgn)
                add_rot(f"wing_tip_{side}", 0.06, 0.18 * sgn, (-0.14 + math.sin(ph - 1.0) * 0.08) * sgn)
                add_rot(f"wing_feather_{side}", 0.0, 0.0, math.sin(ph - 1.5) * 0.12 * sgn)
                add_rot(f"wing_lower_tip_{side}", 0.0, 0.0, math.sin(ph - 1.1) * 0.10 * sgn)
        else:
            # 攻撃・必殺・移動・被弾でも全翼節が時間差でしなやかに追従
            wlrx, wlry, wlrz = get_rot("wing_L")
            for side, sgn in (("L", 1.0), ("R", -1.0)):
                add_rot(f"wing_mid_{side}", wlrx * 0.35, wlry * 0.35 * sgn, wlrz * 0.35 * sgn)
                add_rot(f"wing_tip_{side}", wlrx * 0.25, 0.0, (wlrz * 0.45 + math.sin(ph * 2.0 - 0.9) * 0.22) * sgn)
                add_rot(f"wing_feather_{side}", 0.0, 0.0, (wlrz * 0.50 + math.sin(ph * 2.0 - 1.5) * 0.30) * sgn)
                add_rot(f"wing_lower_tip_{side}", 0.0, 0.0, (wlrz * 0.35 + math.sin(ph * 2.0 - 1.2) * 0.20) * sgn)

    # ── 5) 多段尾 (tail_03, tail_04) & 3 節触手 (tuft_1..4_mid/tip) & 耳先 (tuft_tip_L/R) の波動伝搬 ──
    if "tail_04" in has:
        t3x, t3y, t3z = get_rot("tail_03")
        add_rot("tail_04", t3x * 0.7 + math.sin(ph * 2.0 - 2.6) * 0.24,
                t3y * 0.8 + math.sin(ph - 2.6) * 0.42, t3z * 0.6)
    for idx, tn in enumerate(("tuft_1", "tuft_2", "tuft_3", "tuft_4")):
        if f"{tn}_mid" in has:
            amp = 0.42 if clip_name in ("pulse_rise", "move", "special", "skill_ring", "skill_beam") else 0.24
            freq = 3.0 if clip_name in ("pulse_rise", "special", "skill_ring") else 2.0
            ph_i = ph * freq - idx * 0.75
            add_rot(f"{tn}_mid", math.sin(ph_i - 0.7) * amp, 0.0, math.cos(ph_i - 0.7) * amp * 0.85)
            add_rot(f"{tn}_tip", math.sin(ph_i - 1.5) * amp * 1.45, 0.0, math.cos(ph_i - 1.5) * amp * 1.25)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        if f"tuft_tip_{side}" in has:
            add_rot(f"tuft_tip_{side}", math.sin(ph * 2.0 - 0.9) * 0.22, 0.0, math.cos(ph * 2.0 - 0.9) * 0.18 * sgn)

    return p


# ──────────────────────────────────────────────────────────────────────
# 3. 1 GLB 完全アップグレード（本格多関節リグ + 滑らかスキニング + 15〜21 細密クリップ）
# ──────────────────────────────────────────────────────────────────────

def upgrade_deep_one(glb_path, out_path):
    stem = os.path.splitext(os.path.basename(glb_path))[0]
    arch, params = um.ARCHETYPE_MAP.get(stem, ("biped_cute", {"energy": 1.0}))

    j, b = read_glb(glb_path)
    old_views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]

    prim = j["meshes"][0]["primitives"][0]
    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)
    jn_old = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    jw_old = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)

    n_old = len(j["skins"][0]["joints"])
    W = um.unpack_weights_dense(jn_old, jw_old, n_old)

    # 1) 本格多関節リグ構築
    W, joints, parent, wpos, wrot, wmat, added_bones = build_deep_skeleton(stem, j, verts, W, arch)
    joint_names = [j["nodes"][ni].get("name", "") for ni in joints]

    # 2) 接続成分ベース・ラプラシアンウェイト平滑化（SPECIES_FX / 離散パーツ完全保護）
    protected = um.PROTECTED_FX_BONES.get(stem, set())
    W = um.smooth_skin_weights_connected(W, verts, tris, joint_names, protected, iters=3, alpha=0.40)
    jn_new, jw_new = um.pack_weights_top4(W)

    # 3) UV シーム結合・角度重み付き滑らか法線ポリッシュ
    norms_new = um.smooth_normals_welded(verts, tris)

    # 4) inverseBindMatrices 厳密再計算
    skin_node_idx = next((i for i, nd in enumerate(j["nodes"]) if nd.get("skin") == 0), None)
    mesh_wmat = wmat[skin_node_idx] if skin_node_idx is not None else np.eye(4, dtype=np.float64)
    ibms = np.zeros((len(joints), 16), dtype=np.float32)
    for idx, ni in enumerate(joints):
        inv_m = np.linalg.inv(wmat[ni]) @ mesh_wmat
        ibms[idx] = inv_m.T.reshape(16).astype(np.float32)

    # 5) バッファビューとアクセサをクリーン再パック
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
            img["bufferView"] = copy_bv(img["bufferView"])

    new_accessors = []
    def add_acc(bv_idx, comp_type, count, acc_type, mn=None, mx=None):
        ai = len(new_accessors)
        d = {"bufferView": bv_idx, "componentType": comp_type, "count": int(count), "type": acc_type}
        if mn is not None: d["min"] = mn
        if mx is not None: d["max"] = mx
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

    # 6) 15〜21 本の全関節連動モーションを焼き込み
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

    clips = brm.make_extended_clips(stem, joint_names, height, arch, params)
    j["animations"] = []
    clip_names = []

    for clip_name, duration, n_frames, fn in clips:
        times = np.linspace(0.0, duration, n_frames, dtype=np.float32)
        time_acc = append_anim_acc(times, "SCALAR")

        frames = []
        for fi in range(n_frames):
            u = fi / float(n_frames - 1)
            base_p = fn(u)
            deep_p = enhance_pose_with_deep_joints(base_p, clip_name, u, has, height, arch, params)
            frames.append(deep_p)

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

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    write_glb(out_path, j, new_views)
    kb = os.path.getsize(out_path) // 1024
    return stem, arch, n_old, len(joints), joint_names, clip_names, kb


def main():
    ap = argparse.ArgumentParser(description="全 56 体へ本格多関節リグ（羽4節・腕4節・脚3節・体幹5節・尾3-4節・触手3節）＋15〜21細密モーションを焼き込む")
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--out", help="出力先ディレクトリ（省略時はその場で上書き）")
    ap.add_argument("--catalog", help="MOTION_CATALOG.json 出力先")
    a = ap.parse_args()

    catalog = {
        "version": 3,
        "rig_spec": {
            "spine_chain": ["body", "spine", "chest", "neck", "head"],
            "arm_chain": ["shoulder_L/R", "arm_L/R", "forearm_L/R", "hand_L/R"],
            "leg_chain": ["leg_*", "shin_*", "foot_*"],
            "wing_chain": ["wing_L/R", "wing_mid_L/R", "wing_tip_L/R", "wing_feather_L/R"],
            "tail_chain": ["tail_01", "tail_02", "tail_03", "tail_04"],
            "tentacle_chain": ["tuft_1..4", "tuft_1..4_mid", "tuft_1..4_tip"],
        },
        "core_clips": ["idle", "move", "attack_a", "attack_b", "special", "hit", "faint"],
        "combat_state_clips": {
            "dodge": "dodge", "enter": "enter",
            "stagger_light": "hit", "stagger_heavy": "hit_heavy",
            "break": "break_loop", "faint": "faint",
        },
        "move_shape_clips": {
            "arc_light": "attack_a", "arc_heavy": "attack_b",
            "dash": "skill_dash", "shot": "skill_shot",
            "beam": "skill_beam", "ring": "skill_ring",
            "spot": "skill_spot", "self": "skill_buff",
            "ultimate": "special",
        },
        "species": {},
    }

    bad = 0
    for path in a.glb:
        out = os.path.join(a.out, os.path.basename(path)) if a.out else path
        try:
            stem, arch, n_old, n_new, jnames, cnames, kb = upgrade_deep_one(path, out)
            uniques = brm.SPECIES_UNIQUE_MAP.get(stem, [])
            catalog["species"][stem] = {
                "archetype": arch,
                "bones": n_new,
                "joint_names": jnames,
                "unique_clips": uniques,
                "clips": cnames,
                "kb": kb,
            }
            print(f"○ {stem:16s} [{arch:15s}]: bones {n_old:2d}->{n_new:2d}, clips={len(cnames):2d}, {kb:4d} KB", flush=True)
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
