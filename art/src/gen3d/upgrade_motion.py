#!/usr/bin/env python3
"""
全 56 体（人間 9 体・モンスター 47 体）のリグ精密化・滑らかスキニング・法線ポリッシュ・
生き生きとした 7 種 glTF モーション焼き込みを行うパイプライン（art/src/gen3d/ 専用）。

主な機能:
  1. 互換ボーン名の正規化:
     src/render/actors.ts (findParts) が認識できる標準名へ統一
     (leg_front_L -> leg_FL, leg_back_R -> leg_BR, spirit_tail -> tail_01 等)。
     既存の SPECIES_FX (partfx.ts) や発注書 parts のボーン名は 100% 保持。
  2. 多関節リグ自動精密化:
     - 胸部 (chest) 挿入: 呼吸による胸郭の膨らみ・歩行時の上半身ひねり・攻撃のタメ/振り抜き
     - 肘 (forearm_L/R)・膝/飛節 (shin_L/R, shin_FL/FR/BL/BR) 挿入: 棒状にならない自然な屈伸
     - 翼端 (wing_tip_L/R) 挿入: 羽ばたきの時間差しなり（sheer 翼・ハイブリッド葉は保護）
     - 多段尾 (tail_02) 挿入: 尻尾の S 字遅延ウェーブ
  3. 接続成分ベース・ラプラシアンウェイト平滑化 & 滑らか頂点法線ポリッシュ:
     離散パーツ（浮遊手・ハイブリッド葉）や SPECIES_FX の hide/sheer 境界を跨がずに滑らか化。
  4. 12 種類の体型・性格アーキタイプ別 7 クリップアニメーション焼き込み:
     idle / move / attack_a / attack_b / special / hit / faint (tools/art/check.mjs 規格完全準拠)
"""

import argparse
import copy
import json
import math
import os
import struct
import sys

import numpy as np

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
from pad_textures import accessor, read_glb, write_glb  # noqa: E402


# ──────────────────────────────────────────────────────────────────────
# 1. SPECIES_FX 保護テーブル & アーキタイプ定義
# ──────────────────────────────────────────────────────────────────────

# src/render/partfx.ts の hide / sheer 境界はウェイト平滑化で滲ませない
PROTECTED_FX_BONES = {
    "hiitachi": {"tail_02", "tail_03"},
    "hokuchi": {"tail_01"},
    "hibanagiri": {"tail_02"},
    "chikari": {"wing_L", "wing_R"},
    "hikarimai": {"wing_L", "wing_R", "wing_lower_L", "wing_lower_R"},
    "watagumo": {"wing_L", "wing_R", "wing_lower_L", "wing_lower_R", "tuft"},
    "yomiakari": {"flame_01"},
    "enzan": {"flame_back", "flame_tail"},
    "oboromusha": {"cape_fx"},
    "kagamimori": {"mirror_fx", "crown_fx"},
}

# P3 モデルの非標準ボーン名を actors.ts (findParts) 互換の標準名へ正規化
BONE_RENAMES = {
    "enzan": {
        "leg_front_L": "leg_FL", "leg_front_R": "leg_FR",
        "leg_back_L": "leg_BL", "leg_back_R": "leg_BR",
    },
    "ginsetsu": {
        "leg_front_L": "leg_FL", "leg_front_R": "leg_FR",
        "leg_back_L": "leg_BL", "leg_back_R": "leg_BR",
    },
    "kageegitsune": {
        "leg_front_L": "leg_FL", "leg_front_R": "leg_FR",
        "leg_back_L": "leg_BL", "leg_back_R": "leg_BR",
        "tail_L": "tail_02", "tail_R": "tail_03",
    },
    "unryu": {
        "leg_front_L": "leg_FL", "leg_front_R": "leg_FR",
        "leg_back_L": "leg_BL", "leg_back_R": "leg_BR",
        "tail_cloud": "tail_02",
    },
    "amakakeru": {
        "tail_cloud": "tail_02",
    },
    "dengasa": {
        "tentacle_L": "tuft_1", "tentacle_R": "tuft_2",
        "tentacle_front": "tuft_3", "tentacle_back": "tuft_4",
    },
    "tsukigane": {
        "spirit_tail": "tail_01",
        "striker": "arm_R",
    },
}

# 各モデルのモーションアーキタイプと個性パラメータ
ARCHETYPE_MAP = {
    # 人型 NPC 9 体
    "chr_player":       ("human", {"energy": 1.10, "stride": 1.08, "bob": 1.05}),
    "chr_rival":        ("human", {"energy": 1.05, "stride": 1.05, "cool": 1.0}),
    "chr_professor":    ("human", {"energy": 0.72, "stride": 0.80, "bob": 0.75}),
    "chr_keeper":       ("human", {"energy": 0.95, "stride": 0.92, "bob": 1.00}),
    "chr_sailor":       ("human", {"energy": 0.95, "stride": 0.95, "heavy": 0.4}),
    "chr_healer":       ("human", {"energy": 0.85, "stride": 0.88, "bob": 0.90}),
    "chr_shopkeeper":   ("human", {"energy": 0.90, "stride": 0.90, "bob": 0.95}),
    "chr_trainer_boy":  ("human", {"energy": 1.15, "stride": 1.10, "bob": 1.12}),
    "chr_trial_leader": ("human", {"energy": 1.12, "stride": 1.05, "cool": 1.0}),

    # 俊敏な二足（武闘・騎士・イタチ・妖精）
    "kamakko":      ("biped_agile", {"energy": 1.15}),
    "kamakenpou":   ("biped_agile", {"energy": 1.10, "martial": 1.0}),
    "tsuraragi":    ("biped_agile", {"energy": 1.00, "martial": 1.0}),
    "oboromusha":   ("biped_agile", {"energy": 0.92, "martial": 1.0, "ghost": 1.0}),
    "hibanagiri":   ("biped_agile", {"energy": 1.12}),
    "hokuchi":      ("biped_agile", {"energy": 1.20}),
    "furappe":      ("biped_cute",  {"energy": 1.08, "floaty": 0.4}),
    "yunohana":     ("biped_cute",  {"energy": 1.12}),

    # 重量級の二足（雪男・ゴーレム・力士蛙・雷神・大化け狸）
    "fubukimashira": ("biped_heavy", {"energy": 1.00, "heavy": 1.2}),
    "kagamimori":    ("biped_heavy", {"energy": 0.88, "heavy": 1.3}),
    "sumougaeru":    ("biped_heavy", {"energy": 1.02, "heavy": 1.1}),
    "naridaiko":     ("biped_heavy", {"energy": 1.05, "heavy": 1.0}),
    "oobake":        ("biped_heavy", {"energy": 0.92, "heavy": 0.9}),

    # かわいい二足・丸顔二足（タヌキ・ネズミ・キノコ・カモノハシ・綿姫）
    "bakedanu":     ("biped_cute", {"energy": 1.05}),
    "ponha":        ("biped_cute", {"energy": 1.15}),
    "kororin":      ("biped_cute", {"energy": 1.18}),
    "dokugasa":     ("biped_cute", {"energy": 1.05}),
    "watahime":     ("biped_cute", {"energy": 0.95, "floaty": 0.3}),
    "pachahashi":   ("biped_cute", {"energy": 1.15}),
    "namihashi":    ("biped_cute", {"energy": 1.08}),
    "narukamo":     ("biped_agile", {"energy": 1.12}),

    # 俊敏な四足（イタチ・鹿・影狐）
    "hiitachi":     ("quadruped_agile", {"energy": 1.18}),
    "kanoko":       ("quadruped_agile", {"energy": 1.08}),
    "nishikimori":  ("quadruped_agile", {"energy": 0.96}),
    "ginsetsu":     ("quadruped_agile", {"energy": 0.92}),
    "kageegitsune": ("quadruped_agile", {"energy": 1.10}),

    # 重量級／のんびり四足（猪・火山サイ・カピバラ）
    "moushishi":    ("quadruped_heavy", {"energy": 1.05, "heavy": 1.2}),
    "urinbo":       ("quadruped_heavy", {"energy": 1.15, "heavy": 0.8}),
    "enzan":        ("quadruped_heavy", {"energy": 0.92, "heavy": 1.4}),
    "pokapii":      ("quadruped_heavy", {"energy": 0.85, "heavy": 0.7, "chill": 1.0}),
    "yuagari":      ("quadruped_heavy", {"energy": 0.78, "heavy": 1.0, "chill": 1.0}),

    # 東洋龍・翼龍・鳥
    "unryu":        ("serpent_dragon", {"energy": 0.95}),
    "amakakeru":    ("winged_dragon",  {"energy": 1.00}),
    "kazamidori":   ("bird", {"energy": 1.05}),
    "tsumujidori":  ("bird", {"energy": 1.12}),

    # 虫・妖精（速い羽ばたき）
    "chikari":      ("insect_fairy", {"energy": 1.20}),
    "hikarimai":    ("insect_fairy", {"energy": 1.05}),
    "watagumo":     ("insect_fairy", {"energy": 0.95}),

    # 跳ねる・丸型（カエル・綿玉・太鼓・石・金継ぎ壺）
    "numapyon":     ("hopper_blob", {"energy": 1.15}),
    "watabo":       ("hopper_blob", {"energy": 1.12}),
    "dontsuku":     ("hopper_blob", {"energy": 1.10}),
    "jariko":       ("hopper_blob", {"energy": 0.92}),
    "kintsugi":     ("hopper_blob", {"energy": 0.95}),

    # 浮遊・霊体・クラゲ・釣鐘・提灯
    "runemask":     ("spirit_floater", {"energy": 1.00, "loose_arms": 1.0}),
    "dengasa":      ("spirit_floater", {"energy": 0.95}),
    "tsukigane":    ("spirit_floater", {"energy": 0.90}),
    "yomiakari":    ("spirit_floater", {"energy": 0.92}),

    # ── P4 大規模拡張 18 体（重要 NPC 4 ＋ 進化＆希少タイプモンスター 14）──
    "chr_fisher":          ("human", {"energy": 0.98, "stride": 0.95, "bob": 1.02}),
    "chr_hiker":           ("human", {"energy": 1.02, "stride": 0.92, "heavy": 0.5}),
    "chr_trial_ice":       ("human", {"energy": 0.92, "stride": 0.96, "cool": 1.0}),
    "chr_antagonist_boss": ("human", {"energy": 1.06, "stride": 1.04, "cool": 1.0}),
    "kiraseki":            ("biped_heavy", {"energy": 0.96, "heavy": 1.25}),
    "iouseki":             ("biped_heavy", {"energy": 0.94, "heavy": 1.30}),
    "nebukuro":            ("biped_cute",  {"energy": 0.85, "bob": 0.85}),
    "samidare":            ("biped_agile", {"energy": 1.12}),
    "chunpi":              ("bird",        {"energy": 1.22}),
    "kumotatsu":           ("quadruped_agile", {"energy": 1.10, "floaty": 0.3}),
    "karamusha":           ("biped_agile", {"energy": 1.04, "martial": 1.0, "ghost": 1.0}),
    "tekage":              ("quadruped_agile", {"energy": 1.20}),
    "bonbori":             ("spirit_floater", {"energy": 1.02}),
    "birikura":            ("spirit_floater", {"energy": 1.05}),
    "ryuugane":            ("winged_dragon",  {"energy": 1.00, "heavy": 1.1}),
    "hoshiryu":            ("winged_dragon",  {"energy": 1.06, "floaty": 0.5}),
    "kagegatana":          ("biped_agile",    {"energy": 1.16, "martial": 1.0}),
    "shiroganezuru":       ("bird",           {"energy": 1.08}),
}


# ──────────────────────────────────────────────────────────────────────
# 2. クォータニオン・行列ユーティリティ（glTF [x, y, z, w] 規約）
# ──────────────────────────────────────────────────────────────────────

def q_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ], dtype=np.float64)


def q_conj(q):
    return np.array([-q[0], -q[1], -q[2], q[3]], dtype=np.float64)


def q_norm(q):
    n = np.linalg.norm(q)
    return q / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)


def q_from_euler_xyz(rx, ry, rz):
    """モデル空間 Euler XYZ (glTF: +X 左, +Y 上, +Z 正面) から [x, y, z, w] を生成。"""
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    # R = Rz * Ry * Rx (Three.js default XYZ order is Rx * Ry * Rz; match Three.js Euler('XYZ'))
    qx = np.array([sx, 0.0, 0.0, cx])
    qy = np.array([0.0, sy, 0.0, cy])
    qz = np.array([0.0, 0.0, sz, cz])
    return q_norm(q_mul(q_mul(qx, qy), qz))


def q_rotate_vec(q, v):
    qv = np.array([v[0], v[1], v[2], 0.0], dtype=np.float64)
    return q_mul(q_mul(q, qv), q_conj(q))[:3]


def mat4_from_trs(t, q, s=None):
    if s is None:
        s = np.ones(3, dtype=np.float64)
    x, y, z, w = q_norm(q)
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    M = np.eye(4, dtype=np.float64)
    M[0, 0] = (1 - 2 * (yy + zz)) * s[0]
    M[0, 1] = 2 * (xy - wz) * s[1]
    M[0, 2] = 2 * (xz + wy) * s[2]
    M[1, 0] = 2 * (xy + wz) * s[0]
    M[1, 1] = (1 - 2 * (xx + zz)) * s[1]
    M[1, 2] = 2 * (yz - wx) * s[2]
    M[2, 0] = 2 * (xz - wy) * s[0]
    M[2, 1] = 2 * (yz + wx) * s[1]
    M[2, 2] = (1 - 2 * (xx + yy)) * s[2]
    M[:3, 3] = t
    return M


def compute_world_transforms(nodes, root_indices):
    """各ノードのバインドポーズ world (pos, rot_quat, mat4) と parent を計算。"""
    n = len(nodes)
    parent = [-1] * n
    for pi, nd in enumerate(nodes):
        for ci in nd.get("children", []):
            parent[ci] = pi

    world_pos = [np.zeros(3, dtype=np.float64) for _ in range(n)]
    world_rot = [np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64) for _ in range(n)]
    world_mat = [np.eye(4, dtype=np.float64) for _ in range(n)]

    def dfs(ni, p_pos, p_rot, p_mat):
        nd = nodes[ni]
        t = np.array(nd.get("translation", [0.0, 0.0, 0.0]), dtype=np.float64)
        r = np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)
        s = np.array(nd.get("scale", [1.0, 1.0, 1.0]), dtype=np.float64)
        wpos = p_pos + q_rotate_vec(p_rot, t)
        wrot = q_norm(q_mul(p_rot, r))
        wmat = p_mat @ mat4_from_trs(t, r, s)
        world_pos[ni] = wpos
        world_rot[ni] = wrot
        world_mat[ni] = wmat
        for ci in nd.get("children", []):
            dfs(ci, wpos, wrot, wmat)

    for ri in root_indices:
        dfs(ri, np.zeros(3), np.array([0.0, 0.0, 0.0, 1.0]), np.eye(4))
    return parent, world_pos, world_rot, world_mat


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ──────────────────────────────────────────────────────────────────────
# 3. メッシュ解析・多関節サブボーン挿入・滑らかスキニング・法線ポリッシュ
# ──────────────────────────────────────────────────────────────────────

def build_adjacency_and_components(n_verts, tris):
    """三角形から頂点隣接リストと連結成分ラベルを構築（同一位置のUVシーム頂点も結合）。"""
    adj = [set() for _ in range(n_verts)]
    for a, b, c in tris:
        adj[a].add(b); adj[a].add(c)
        adj[b].add(a); adj[b].add(c)
        adj[c].add(a); adj[c].add(b)
    return adj


def smooth_normals_welded(verts, tris):
    """UV シームで分裂した同一座標頂点を結合しつつ角度・面積重み付き滑らか法線を再計算。"""
    n = len(verts)
    v0 = verts[tris[:, 0]]
    v1 = verts[tris[:, 1]]
    v2 = verts[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)  # 面積×2 の重み付き面法線
    acc = np.zeros((n, 3), dtype=np.float64)
    np.add.at(acc, tris[:, 0], fn)
    np.add.at(acc, tris[:, 1], fn)
    np.add.at(acc, tris[:, 2], fn)

    # 空間的に同一な UV シーム頂点の法線を合算して境界の法線割れを防ぐ
    keys = np.round(verts * 10000.0).astype(np.int64)
    groups = {}
    for i in range(n):
        k = (int(keys[i, 0]), int(keys[i, 1]), int(keys[i, 2]))
        if k in groups:
            groups[k].append(i)
        else:
            groups[k] = [i]
    for idxs in groups.values():
        if len(idxs) > 1:
            s = acc[idxs].sum(axis=0)
            if np.linalg.norm(s) > 1e-10:
                acc[idxs] = s

    ln = np.linalg.norm(acc, axis=1, keepdims=True)
    good = ln[:, 0] > 1e-10
    out = np.zeros((n, 3), dtype=np.float32)
    out[good] = (acc[good] / ln[good]).astype(np.float32)
    out[~good] = np.array([0.0, 1.0, 0.0], dtype=np.float32)
    return out


def weld_adjacency(verts, tris):
    """メッシュ辺＋UVシーム結合による滑らかな頂点グラフを構築（離散アイランドは結合しない）。"""
    n = len(verts)
    adj = [set() for _ in range(n)]
    for a, b, c in tris:
        ia, ib, ic = int(a), int(b), int(c)
        adj[ia].add(ib); adj[ia].add(ic)
        adj[ib].add(ia); adj[ib].add(ic)
        adj[ic].add(ia); adj[ic].add(ib)
    keys = np.round(verts * 10000.0).astype(np.int64)
    groups = {}
    for i in range(n):
        k = (int(keys[i, 0]), int(keys[i, 1]), int(keys[i, 2]))
        groups.setdefault(k, []).append(i)
    for idxs in groups.values():
        if len(idxs) > 1:
            merged = set()
            for i in idxs:
                merged.update(adj[i])
            for i in idxs:
                adj[i] = merged - {i}
    return adj


def unpack_weights_dense(jn, jw, n_joints):
    n_verts = len(jn)
    W = np.zeros((n_verts, n_joints), dtype=np.float64)
    for slot in range(4):
        idx = jn[:, slot]
        w = jw[:, slot]
        valid = w > 0
        np.add.at(W, (np.where(valid)[0], idx[valid]), w[valid])
    s = W.sum(axis=1, keepdims=True)
    s[s < 1e-12] = 1.0
    return W / s


def pack_weights_top4(W):
    n_verts, n_joints = W.shape
    k = min(4, n_joints)
    top_idx = np.argpartition(-W, k - 1, axis=1)[:, :k]
    top_w = np.take_along_axis(W, top_idx, axis=1)
    order = np.argsort(-top_w, axis=1)
    top_idx = np.take_along_axis(top_idx, order, axis=1)
    top_w = np.take_along_axis(top_w, order, axis=1)
    s = top_w.sum(axis=1, keepdims=True)
    zero = s[:, 0] < 1e-8
    top_w[zero, 0] = 1.0
    s[zero] = 1.0
    top_w = top_w / s

    jn = np.zeros((n_verts, 4), dtype=np.uint8 if n_joints <= 255 else np.uint16)
    jw = np.zeros((n_verts, 4), dtype=np.float32)
    jn[:, :k] = top_idx
    jw[:, :k] = top_w.astype(np.float32)
    # glTF 規約: ウェイト合計が厳密に 1.0 になるようスロット 0 で調整
    jw[:, 0] += (1.0 - jw.sum(axis=1))
    return jn, jw


def insert_articulated_bones(stem, j, verts, W, arch):
    """
    既存のボーン階層・名前を完全に保ちながら、胸 (chest)・肘 (forearm_L/R)・
    膝/飛節 (shin_*)・翼端 (wing_tip_L/R)・多段尾 (tail_02) を解剖学的に挿入する。
    """
    nodes = j["nodes"]
    skin = j["skins"][0]
    joints = list(skin["joints"])
    scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]

    # まず P3 非標準ボーン名を正規化
    renames = BONE_RENAMES.get(stem, {})
    for ni in joints:
        nm = nodes[ni].get("name", "")
        if nm in renames:
            nodes[ni]["name"] = renames[nm]

    parent, wpos, wrot, wmat = compute_world_transforms(nodes, scene_roots)
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}
    node_to_jidx = {ni: idx for idx, ni in enumerate(joints)}
    protected = PROTECTED_FX_BONES.get(stem, set())

    bbox_min = verts.min(axis=0)
    bbox_max = verts.max(axis=0)
    ext = bbox_max - bbox_min
    height = float(max(ext[1], 0.1))

    def add_joint_node(name, parent_node_idx, world_p, world_q=None):
        """parent_node_idx の子として新ボーンノードを追加し、joints 末尾に登録。"""
        nonlocal parent, wpos, wrot, wmat, W
        if world_q is None:
            world_q = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
        p_pos = wpos[parent_node_idx]
        p_rot = wrot[parent_node_idx]
        local_t = q_rotate_vec(q_conj(p_rot), world_p - p_pos)
        local_r = q_norm(q_mul(q_conj(p_rot), world_q))
        new_ni = len(nodes)
        nodes.append({
            "name": name,
            "translation": [float(local_t[0]), float(local_t[1]), float(local_t[2])],
            "rotation": [float(local_r[0]), float(local_r[1]), float(local_r[2]), float(local_r[3])],
        })
        nodes[parent_node_idx].setdefault("children", []).append(new_ni)
        joints.append(new_ni)
        new_jidx = len(joints) - 1
        name_to_node[name] = new_ni
        node_to_jidx[new_ni] = new_jidx
        W = np.hstack([W, np.zeros((len(verts), 1), dtype=np.float64)])
        parent, wpos, wrot, wmat = compute_world_transforms(nodes, scene_roots)
        return new_ni, new_jidx

    def reparent_keep_world(child_ni, new_parent_ni):
        nonlocal parent, wpos, wrot, wmat
        old_p = parent[child_ni]
        if old_p == new_parent_ni or old_p < 0:
            return
        c_wpos = wpos[child_ni].copy()
        c_wrot = wrot[child_ni].copy()
        if "children" in nodes[old_p] and child_ni in nodes[old_p]["children"]:
            nodes[old_p]["children"].remove(child_ni)
            if not nodes[old_p]["children"]:
                del nodes[old_p]["children"]
        nodes[new_parent_ni].setdefault("children", []).append(child_ni)
        np_pos = wpos[new_parent_ni]
        np_rot = wrot[new_parent_ni]
        lt = q_rotate_vec(q_conj(np_rot), c_wpos - np_pos)
        lr = q_norm(q_mul(q_conj(np_rot), c_wrot))
        nodes[child_ni]["translation"] = [float(lt[0]), float(lt[1]), float(lt[2])]
        nodes[child_ni]["rotation"] = [float(lr[0]), float(lr[1]), float(lr[2]), float(lr[3])]
        parent, wpos, wrot, wmat = compute_world_transforms(nodes, scene_roots)

    added = []

    # ── (A) 胸部 chest の挿入（body → chest → head / arm_L / arm_R / wing_* 等）──
    if "body" in name_to_node and "chest" not in name_to_node and arch not in ("hopper_blob", "spirit_floater"):
        body_ni = name_to_node["body"]
        body_j = node_to_jidx[body_ni]
        head_ni = name_to_node.get("neck", name_to_node.get("head"))
        if head_ni is not None and parent[head_ni] == body_ni:
            p_body = wpos[body_ni]
            p_head = wpos[head_ni]
            span_bh = np.linalg.norm(p_head - p_body)
            if span_bh > height * 0.14:
                # 胸ピボットは body と head の間 46% 地点
                chest_p = p_body + (p_head - p_body) * 0.46
                chest_ni, chest_j = add_joint_node("chest", body_ni, chest_p)
                added.append("chest")
                # 上半身の子ボーンを chest の配下へ移動（world transform は完全維持）
                upper_names = {
                    "neck", "head", "arm_L", "arm_R", "wing_L", "wing_R",
                    "wing_lower_L", "wing_lower_R", "volcano", "cape_fx",
                    "mirror_fx", "mane_fx", "crest", "hat", "cap", "crystal_crown",
                }
                if arch.startswith("quadruped") or arch == "serpent_dragon":
                    upper_names.update({"leg_FL", "leg_FR"})
                for ch_ni in list(nodes[body_ni].get("children", [])):
                    if ch_ni == chest_ni:
                        continue
                    if nodes[ch_ni].get("name", "") in upper_names:
                        reparent_keep_world(ch_ni, chest_ni)

                # body のウェイトを「body→head 方向」に沿って滑らかに body / chest へ分割
                axis = (p_head - p_body) / span_bh
                proj = (verts - chest_p) @ axis
                t = smoothstep(-0.26 * span_bh, 0.26 * span_bh, proj)
                bw = W[:, body_j].copy()
                W[:, chest_j] = bw * t
                W[:, body_j] = bw * (1.0 - t)

    # ── (B) 肢・翼・尾の中間関節（肘・膝・翼端・多段尾）を左右対称に自動挿入 ──
    def measure_limb(p_name):
        if p_name not in name_to_node or p_name in protected:
            return None
        p_ni = name_to_node[p_name]
        if nodes[p_ni].get("children"):
            return None
        p_j = node_to_jidx[p_ni]
        mask = W[:, p_j] > 0.25
        if mask.sum() < 18:
            return None
        pts = verts[mask]
        piv = wpos[p_ni]
        dists = np.linalg.norm(pts - piv, axis=1)
        far_mask = dists >= np.percentile(dists, 82)
        tip = pts[far_mask].mean(axis=0)
        limb_vec = tip - piv
        limb_len = float(np.linalg.norm(limb_vec))
        return (p_ni, p_j, piv, limb_vec, limb_len)

    def apply_split(info, c_name, split_frac):
        p_ni, p_j, piv, limb_vec, limb_len = info
        if c_name in name_to_node or limb_len < 1e-6:
            return
        axis = limb_vec / limb_len
        joint_p = piv + axis * (limb_len * split_frac)
        c_ni, c_j = add_joint_node(c_name, p_ni, joint_p)
        added.append(c_name)
        proj = (verts - joint_p) @ axis
        t = smoothstep(-0.20 * limb_len, 0.20 * limb_len, proj)
        pw = W[:, p_j].copy()
        W[:, c_j] = pw * t
        W[:, p_j] = pw * (1.0 - t)

    def split_limb_bone(p_name, c_name, split_frac=0.48, min_span_ratio=0.14):
        info = measure_limb(p_name)
        if info and info[4] >= height * min_span_ratio:
            apply_split(info, c_name, split_frac)

    def split_limb_pair(pL, cL, pR, cR, split_frac=0.46, min_span_ratio=0.11):
        iL = measure_limb(pL)
        iR = measure_limb(pR)
        if iL and iR and max(iL[4], iR[4]) >= height * min_span_ratio and min(iL[4], iR[4]) >= height * (min_span_ratio * 0.72):
            apply_split(iL, cL, split_frac)
            apply_split(iR, cR, split_frac)

    # 肘 (arm_L/R -> forearm_L/R)
    if arch not in ("spirit_floater", "hopper_blob"):
        split_limb_pair("arm_L", "forearm_L", "arm_R", "forearm_R", split_frac=0.46, min_span_ratio=0.11)

    # 膝・飛節 (leg_* -> shin_*)
    if arch not in ("hopper_blob", "spirit_floater"):
        split_limb_pair("leg_L", "shin_L", "leg_R", "shin_R", split_frac=0.46, min_span_ratio=0.11)
        split_limb_pair("leg_FL", "shin_FL", "leg_FR", "shin_FR", split_frac=0.46, min_span_ratio=0.12)
        split_limb_pair("leg_BL", "shin_BL", "leg_BR", "shin_BR", split_frac=0.46, min_span_ratio=0.12)

    # 翼端 (wing_L/R -> wing_tip_L/R; sheer 翼や watagumo 葉は protected により除外)
    split_limb_pair("wing_L", "wing_tip_L", "wing_R", "wing_tip_R", split_frac=0.52, min_span_ratio=0.16)

    # 単節の尾を 2 節化 (tail_01 -> tail_02)
    if "tail_01" in name_to_node and "tail_02" not in name_to_node:
        split_limb_bone("tail_01", "tail_02", split_frac=0.48, min_span_ratio=0.16)

    skin["joints"] = joints
    parent, wpos, wrot, wmat = compute_world_transforms(nodes, scene_roots)
    return W, joints, parent, wpos, wrot, wmat, added


def smooth_skin_weights_connected(W, verts, tris, joint_names, protected_names, iters=3, alpha=0.45):
    """
    メッシュ接続グラフ上でラプラシアン平滑化を行い、関節屈曲時の引きつれ・カクつきを解消する。
    - 離散パーツ（浮遊手・ハイブリッド葉など）には一切にじまない。
    - protected_names (SPECIES_FX hide/sheer 対象ボーン) のウェイトは厳格に保持する。
    """
    adj = weld_adjacency(verts, tris)
    n_verts, n_joints = W.shape
    prot_cols = [i for i, nm in enumerate(joint_names) if nm in protected_names]
    locked_verts = np.zeros(n_verts, dtype=bool)
    if prot_cols:
        locked_verts = W[:, prot_cols].sum(axis=1) > 0.35

    cur = W.copy()
    for _ in range(iters):
        nxt = cur.copy()
        for i in range(n_verts):
            if locked_verts[i]:
                continue
            nbs = adj[i]
            if not nbs:
                continue
            # 保護ボーン領域の隣接頂点からは混ぜない
            valid_nbs = [nb for nb in nbs if not locked_verts[nb]]
            if not valid_nbs:
                continue
            avg = cur[valid_nbs].mean(axis=0)
            nxt[i] = cur[i] * (1.0 - alpha) + avg * alpha
            if prot_cols:
                nxt[i, prot_cols] = cur[i, prot_cols]
        s = nxt.sum(axis=1, keepdims=True)
        s[s < 1e-12] = 1.0
        cur = nxt / s
    return cur


# ──────────────────────────────────────────────────────────────────────
# 4. 生き生きとした 7 クリップアニメーション生成エンジン
# ──────────────────────────────────────────────────────────────────────

def make_pose_fn_factory(bone_names, height, arch, params):
    """
    アーキタイプとボーン構成に応じて、7 クリップそれぞれの
    pose(t_norm, t_sec) -> dict[bone_name, (d_trans, d_euler_xyz, d_scale)] を返す。
    すべてモデル空間（+X 左, +Y 上, +Z 正面）で記述し、各ボーン固有のバインド回転へ自動変換する。
    """
    E = params.get("energy", 1.0)
    H = height
    heavy = params.get("heavy", 0.0)
    chill = params.get("chill", 0.0)
    cool = params.get("cool", 0.0)
    martial = params.get("martial", 0.0)
    floaty = params.get("floaty", 0.0)
    loose_arms = params.get("loose_arms", 0.0) > 0.5

    has = set(bone_names)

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

    def tail_wave(p, ph, amp_y=0.22, amp_x=0.08, lift=0.0):
        tails = [nm for nm in ("tail_01", "tail_02", "tail_03", "flame_tail") if nm in has]
        for idx, nm in enumerate(tails):
            lag = idx * 0.85
            gain = 1.0 + idx * 0.35
            add_rot(p, nm, lift * (0.6 if idx == 0 else 0.4) + math.sin(ph - lag) * amp_x * gain,
                    math.sin(ph - lag) * amp_y * gain,
                    math.cos(ph - lag) * amp_y * 0.25 * gain)

    def secondary_sway(p, ph, amp=1.0):
        for idx, nm in enumerate(["tuft", "tuft_L", "tuft_R", "tuft_1", "tuft_2", "tuft_3", "tuft_4",
                                  "ear_L", "ear_R", "crest", "crown_fx", "crystal_crown", "hat", "cap",
                                  "cape_fx", "mane_fx", "flame_01", "flame_back", "crown", "rim", "bell"]):
            if nm not in has:
                continue
            sgn = -1.0 if nm.endswith("_R") else 1.0
            ph_i = ph - idx * 0.55
            if nm in ("cape_fx", "flame_01", "flame_back", "mane_fx"):
                add_rot(p, nm, math.sin(ph_i * 2.0) * 0.16 * amp, math.sin(ph_i) * 0.10 * amp, math.cos(ph_i * 1.5) * 0.12 * amp)
            elif nm.startswith("tuft_"):
                add_rot(p, nm, math.sin(ph_i) * 0.16 * amp, 0.0, math.cos(ph_i) * 0.14 * amp * sgn)
            elif nm.startswith("ear_"):
                add_rot(p, nm, math.sin(ph_i) * 0.08 * amp, 0.0, math.sin(ph_i * 2.0) * 0.10 * amp * sgn)
            else:
                add_rot(p, nm, math.sin(ph_i) * 0.07 * amp, 0.0, math.cos(ph_i) * 0.06 * amp * sgn)

    def wing_beat(p, ph, amp=0.55, base=0.15, tip_amp=0.35):
        flap = base + math.sin(ph) * amp
        tip = math.sin(ph - 0.75) * tip_amp
        add_rot(p, "wing_L", 0.06 * math.cos(ph), 0.0, -flap)
        add_rot(p, "wing_R", 0.06 * math.cos(ph), 0.0, +flap)
        add_rot(p, "wing_tip_L", 0.0, 0.0, -tip)
        add_rot(p, "wing_tip_R", 0.0, 0.0, +tip)
        add_rot(p, "wing_lower_L", 0.0, 0.0, -(base * 0.7 + math.sin(ph - 0.5) * amp * 0.75))
        add_rot(p, "wing_lower_R", 0.0, 0.0, +(base * 0.7 + math.sin(ph - 0.5) * amp * 0.75))

    def eased_env(u, t0, t1, t2, t3):
        """0 -> 1 (t0..t1), hold 1 (t1..t2), 1 -> 0 (t2..t3) の滑らかなエンベロープ。"""
        if u <= t0 or u >= t3:
            return 0.0
        if u < t1:
            k = (u - t0) / max(t1 - t0, 1e-6)
            return k * k * (3.0 - 2.0 * k)
        if u <= t2:
            return 1.0
        k = (u - t2) / max(t3 - t2, 1e-6)
        return 1.0 - k * k * (3.0 - 2.0 * k)

    # ── 1. IDLE（生きている呼吸・体重移動・周囲見回し・尻尾/羽/装飾の自然な揺れ）──
    def clip_idle(u):
        p = {}
        ph1 = 2.0 * math.pi * u          # 1 周期 2.4s（呼吸）
        ph2 = 4.0 * math.pi * u          # 2 倍音（細かい仕草）
        br = math.sin(ph1)
        br2 = math.sin(ph2 - 0.4)
        sway = math.sin(ph1 - 0.6)

        if arch == "spirit_floater":
            # ふわふわ優雅に浮遊＋呼吸伸縮＋触手/霊尾ゆらめき
            add_tr(p, "body", math.sin(ph1) * 0.015 * H, math.sin(ph1) * 0.045 * H, math.cos(ph1) * 0.012 * H)
            add_rot(p, "body", math.sin(ph1 - 0.4) * 0.06, math.sin(ph1) * 0.10, math.cos(ph1) * 0.06)
            mul_sc(p, "body", 1.0 - br * 0.025, 1.0 + br * 0.035, 1.0 - br * 0.025)
            add_rot(p, "head", math.sin(ph1 - 0.6) * 0.08, math.sin(ph1) * 0.14, math.cos(ph1) * 0.05)
            if loose_arms:
                add_tr(p, "arm_L", 0.0, math.sin(ph1 + 0.5) * 0.04 * H, math.cos(ph1) * 0.02 * H)
                add_tr(p, "arm_R", 0.0, math.sin(ph1 + 2.3) * 0.04 * H, math.cos(ph1 + 1.8) * 0.02 * H)
                add_rot(p, "arm_L", math.sin(ph1) * 0.14, 0.0, 0.10 * math.cos(ph1))
                add_rot(p, "arm_R", math.sin(ph1 + 1.5) * 0.14, 0.0, -0.10 * math.cos(ph1 + 1.5))
            else:
                add_rot(p, "arm_L", math.sin(ph1) * 0.10, 0.0, 0.08)
                add_rot(p, "arm_R", -0.06 + math.sin(ph1 + 0.8) * 0.12, 0.0, -0.08)
            tail_wave(p, ph2, amp_y=0.28, amp_x=0.14)
            secondary_sway(p, ph1, amp=1.35)
            return p

        if arch == "insect_fairy":
            # 軽やかなホバリング＋高速羽ばたき
            add_tr(p, "body", math.sin(ph1) * 0.02 * H, math.sin(ph2) * 0.04 * H, 0.0)
            add_rot(p, "body", 0.08 + math.sin(ph2) * 0.06, math.sin(ph1) * 0.08, math.cos(ph1) * 0.06)
            add_rot(p, "head", -0.06 + math.sin(ph1) * 0.08, math.sin(ph1 - 0.3) * 0.14, math.sin(ph2) * 0.05)
            wing_beat(p, ph1 * 6.0, amp=0.52, base=0.18, tip_amp=0.25)
            add_rot(p, "leg_L", 0.18 + math.sin(ph2) * 0.08)
            add_rot(p, "leg_R", 0.18 + math.sin(ph2 + 0.6) * 0.08)
            tail_wave(p, ph2, amp_y=0.18, amp_x=0.12)
            secondary_sway(p, ph2, amp=1.2)
            return p

        if arch == "winged_dragon":
            # 威厳ある羽ばたき待機
            add_tr(p, "body", 0.0, math.sin(ph2 - 0.9) * 0.03 * H, 0.0)
            add_rot(p, "body", 0.04 + math.sin(ph2) * 0.04, 0.0, sway * 0.03)
            add_rot(p, "chest", -0.04 + br * 0.05, math.sin(ph1) * 0.06, 0.0)
            mul_sc(p, "chest", 1.0 + br * 0.02, 1.0 + br * 0.025, 1.0 + br * 0.025)
            add_rot(p, "head", -0.05 + math.sin(ph1 - 0.5) * 0.07, math.sin(ph1) * 0.16, math.sin(ph1) * 0.04)
            wing_beat(p, ph2, amp=0.34, base=0.18, tip_amp=0.28)
            tail_wave(p, ph1, amp_y=0.22, amp_x=0.10)
            return p

        if arch == "serpent_dragon":
            # 龍らしい優雅なうねり呼吸
            add_tr(p, "body", math.sin(ph1) * 0.02 * H, math.sin(ph2) * 0.025 * H, 0.0)
            add_rot(p, "body", math.sin(ph1) * 0.05, math.sin(ph1) * 0.10, math.cos(ph1) * 0.05)
            add_rot(p, "chest", -0.05 + math.sin(ph1 - 0.6) * 0.07, math.sin(ph1 - 0.7) * 0.12, 0.0)
            add_rot(p, "neck", math.sin(ph1 - 1.1) * 0.07, math.sin(ph1 - 1.2) * 0.12, 0.0)
            add_rot(p, "head", -0.04 + math.sin(ph1 - 1.5) * 0.06, math.sin(ph1 - 0.4) * 0.16, math.sin(ph1) * 0.05)
            tail_wave(p, ph1, amp_y=0.32, amp_x=0.14)
            secondary_sway(p, ph2, amp=1.3)
            return p

        if arch in ("quadruped_agile", "quadruped_heavy"):
            # 四足：胸の深い呼吸＋耳/頭の周囲見回し＋ゆったり尻尾振り
            br_amp = (0.022 if chill else 0.032) * E
            add_tr(p, "body", 0.0, br * 0.012 * H, 0.0)
            add_rot(p, "body", br * 0.025, 0.0, sway * 0.02)
            add_rot(p, "chest", -br * 0.045, sway * 0.03, 0.0)
            mul_sc(p, "chest" if "chest" in has else "body", 1.0 + br * br_amp, 1.0 + br * br_amp * 0.9, 1.0 + br * br_amp)
            add_rot(p, "neck", -br * 0.03, math.sin(ph1 - 0.5) * 0.08, 0.0)
            add_rot(p, "head", br * 0.05 + br2 * 0.025, math.sin(ph1 - 0.3) * (0.12 if chill else 0.18), math.sin(ph1) * 0.05)
            # 呼吸による微細な膝のクッション
            add_rot(p, "leg_FL", -br * 0.03); add_rot(p, "shin_FL", br * 0.05)
            add_rot(p, "leg_FR", -br * 0.03); add_rot(p, "shin_FR", br * 0.05)
            add_rot(p, "leg_BL", br * 0.025); add_rot(p, "shin_BL", -br * 0.04)
            add_rot(p, "leg_BR", br * 0.025); add_rot(p, "shin_BR", -br * 0.04)
            tail_wave(p, ph1, amp_y=(0.18 if heavy else 0.30), amp_x=0.07)
            secondary_sway(p, ph1, amp=1.1)
            return p

        if arch == "bird":
            # 鳥らしい首のきょろきょろ＋胸呼吸＋翼のわずかな羽繕い揺れ
            add_tr(p, "body", 0.0, br * 0.015 * H, 0.0)
            add_rot(p, "body", br * 0.03, 0.0, sway * 0.025)
            add_rot(p, "chest", -br * 0.04, 0.0, 0.0)
            mul_sc(p, "chest" if "chest" in has else "body", 1.0 + br * 0.025, 1.0 + br * 0.03, 1.0 + br * 0.02)
            # 鳥特有の素早い見回しカーブ（sin + 3次高調波）
            look = math.sin(ph1) * 0.22 + math.sin(ph1 * 3.0) * 0.06
            add_rot(p, "head", math.sin(ph2) * 0.07, look, math.sin(ph1) * 0.06)
            wing_beat(p, ph1, amp=0.08, base=0.06, tip_amp=0.08)
            tail_wave(p, ph2, amp_y=0.14, amp_x=0.10)
            return p

        if arch == "hopper_blob":
            # ぷるぷる呼吸（スクワッシュ＆ストレッチ）＋愛嬌のある左右揺れ
            sq = math.sin(ph2) * 0.045 * E
            add_tr(p, "body", 0.0, max(0.0, -sq) * 0.15 * H, 0.0)
            mul_sc(p, "body", 1.0 - sq * 0.7, 1.0 + sq, 1.0 - sq * 0.7)
            add_rot(p, "body", math.sin(ph1) * 0.04, math.sin(ph1) * 0.08, sway * 0.05)
            add_rot(p, "arm_L", math.sin(ph2) * 0.18, 0.0, 0.08 + br * 0.08)
            add_rot(p, "arm_R", math.sin(ph2 + 0.5) * 0.18, 0.0, -0.08 - br * 0.08)
            secondary_sway(p, ph2, amp=1.3)
            return p

        # human / biped_agile / biped_heavy / biped_cute
        # 自然な脱力ポーズ（肘・膝をわずかに曲げた生きた立ち姿）＋呼吸＋体重移動＋周囲見回し
        knee_relax = 0.08 if arch == "human" else (0.14 if martial else 0.10)
        elbow_relax = -0.18 if arch == "human" else (-0.32 if martial else -0.22)
        bob_amp = (0.010 if arch == "human" else 0.016) * E
        add_tr(p, "body", sway * 0.008 * H, -abs(br) * bob_amp * H + br * 0.006 * H, 0.0)
        add_rot(p, "body", 0.03 + br * 0.02, sway * 0.04, sway * 0.025)
        add_rot(p, "chest", -0.03 - br * 0.045, -sway * 0.03, -sway * 0.015)
        mul_sc(p, "chest" if "chest" in has else "body", 1.0 + br * 0.02, 1.0 + br * 0.028, 1.0 + br * 0.025)
        # 頭：呼吸と少しずらして自然に周囲を見る
        head_yaw = math.sin(ph1 - 0.5) * (0.14 if not cool else 0.10) + math.sin(ph2) * 0.03
        add_rot(p, "head", br * 0.04 + br2 * 0.02, head_yaw, math.sin(ph1) * 0.04)
        # 腕：呼吸で肩が少し開き、肘は柔らかく曲げて待機
        arm_spread = (0.10 if heavy else 0.06) + br * 0.04
        arm_fwd = -0.18 if martial else (-0.06 if arch == "human" else -0.10)
        add_rot(p, "arm_L", arm_fwd + math.sin(ph1 - 0.4) * 0.06, 0.0, +arm_spread)
        add_rot(p, "arm_R", (arm_fwd * 0.8 if martial else arm_fwd) + math.sin(ph1 + 0.3) * 0.06, 0.0, -arm_spread)
        add_rot(p, "forearm_L", elbow_relax + math.sin(ph1 - 0.8) * 0.06)
        add_rot(p, "forearm_R", elbow_relax + math.sin(ph1 - 0.2) * 0.06)
        add_rot(p, "arm_L_tip", elbow_relax); add_rot(p, "arm_R_tip", elbow_relax)
        # 膝：体重移動に合わせて微細に屈伸
        add_rot(p, "leg_L", -knee_relax * 0.5 + sway * 0.03)
        add_rot(p, "leg_R", -knee_relax * 0.5 - sway * 0.03)
        add_rot(p, "shin_L", knee_relax + br * 0.03)
        add_rot(p, "shin_R", knee_relax + br * 0.03)
        add_rot(p, "leg_L_low", knee_relax); add_rot(p, "leg_R_low", knee_relax)
        if "wing_L" in has:
            wing_beat(p, ph2, amp=0.16, base=0.12, tip_amp=0.12)
        tail_wave(p, ph1, amp_y=0.25, amp_x=0.08)
        secondary_sway(p, ph1, amp=1.15)
        return p

    # ── 2. MOVE（膝・肘・背骨・翼端・尻尾が連動する生き生きとした移動ループ）──
    def clip_move(u):
        p = {}
        ph = 2.0 * math.pi * u
        s = math.sin(ph)
        c = math.cos(ph)
        bounce = abs(math.sin(ph))

        if arch == "spirit_floater":
            add_tr(p, "body", math.sin(ph) * 0.025 * H, math.sin(ph * 2.0) * 0.04 * H, 0.02 * H)
            add_rot(p, "body", 0.22 + math.sin(ph) * 0.06, math.sin(ph) * 0.10, math.cos(ph) * 0.10)
            add_rot(p, "head", -0.14 + math.sin(ph - 0.5) * 0.06, 0.0, -math.cos(ph) * 0.06)
            if loose_arms:
                add_tr(p, "arm_L", 0.0, math.sin(ph) * 0.05 * H, -0.05 * H + math.cos(ph) * 0.04 * H)
                add_tr(p, "arm_R", 0.0, -math.sin(ph) * 0.05 * H, -0.05 * H - math.cos(ph) * 0.04 * H)
            else:
                add_rot(p, "arm_L", 0.30 + s * 0.20, 0.0, 0.15)
                add_rot(p, "arm_R", 0.30 - s * 0.20, 0.0, -0.15)
            tail_wave(p, ph * 2.0, amp_y=0.38, amp_x=0.20, lift=-0.25)
            secondary_sway(p, ph * 2.0, amp=1.7)
            return p

        if arch in ("insect_fairy", "winged_dragon"):
            lift = math.sin(ph - 0.9) * (0.055 if arch == "winged_dragon" else 0.045) * H
            add_tr(p, "body", 0.0, lift, 0.02 * H)
            add_rot(p, "body", 0.24 + math.sin(ph) * 0.08, 0.0, math.sin(ph) * 0.04)
            add_rot(p, "chest", -0.06 + math.sin(ph - 0.4) * 0.08, 0.0, 0.0)
            add_rot(p, "head", -0.18 + math.sin(ph - 0.6) * 0.06, 0.0, 0.0)
            beats = 3.0 if arch == "insect_fairy" else 1.0
            wing_beat(p, ph * beats, amp=0.68, base=0.10, tip_amp=0.45)
            add_rot(p, "leg_L", 0.42 + math.sin(ph) * 0.10); add_rot(p, "shin_L", 0.35)
            add_rot(p, "leg_R", 0.42 + math.sin(ph + 0.4) * 0.10); add_rot(p, "shin_R", 0.35)
            tail_wave(p, ph, amp_y=0.28, amp_x=0.16, lift=-0.15)
            return p

        if arch == "serpent_dragon":
            # 東洋龍：空中を S 字に泳ぐ優雅なうねり飛行
            add_tr(p, "body", s * 0.05 * H, math.sin(ph * 2.0) * 0.04 * H, 0.0)
            add_rot(p, "body", 0.15 + math.sin(ph * 2.0) * 0.08, s * 0.24, c * 0.12)
            add_rot(p, "chest", -0.08 + math.sin(ph * 2.0 - 0.7) * 0.08, math.sin(ph - 0.8) * 0.28, -c * 0.08)
            add_rot(p, "neck", -0.06, math.sin(ph - 1.4) * 0.22, 0.0)
            add_rot(p, "head", -0.10, math.sin(ph - 1.9) * 0.14, 0.0)
            add_rot(p, "leg_FL", 0.38 + s * 0.18); add_rot(p, "leg_FR", 0.38 - s * 0.18)
            add_rot(p, "leg_BL", 0.45 - s * 0.18); add_rot(p, "leg_BR", 0.45 + s * 0.18)
            tail_wave(p, ph, amp_y=0.48, amp_x=0.22)
            secondary_sway(p, ph * 2.0, amp=1.5)
            return p

        if arch in ("quadruped_agile", "quadruped_heavy"):
            # 四足：対角脚トロット〜軽快ギャロップ＋背骨のしなり＋膝/飛節の屈伸
            is_h = arch == "quadruped_heavy"
            amp = (0.42 if chill else (0.50 if is_h else 0.65)) * E
            hop = (0.035 if is_h else 0.065) * H * bounce
            add_tr(p, "body", 0.0, hop - 0.015 * H, 0.0)
            # 背骨ピッチ（前脚接地・後脚蹴り出しに合わせてしなる）
            add_rot(p, "body", 0.06 + math.cos(ph * 2.0) * (0.05 if is_h else 0.09), s * 0.06, s * (0.06 if is_h else 0.04))
            add_rot(p, "chest", -0.04 - math.cos(ph * 2.0) * (0.05 if is_h else 0.09), -s * 0.07, -s * 0.04)
            add_rot(p, "neck", -0.05 + math.sin(ph * 2.0) * 0.05, 0.0, 0.0)
            add_rot(p, "head", -0.05 - math.sin(ph * 2.0) * 0.06, -s * 0.05, 0.0)
            # 対角ペア (FL+BR vs FR+BL)、振り上げ相で膝/飛節が自然に曲がる
            swingA = s * amp
            swingB = -s * amp
            kneeA = max(0.0, c) * (0.38 if is_h else 0.58)
            kneeB = max(0.0, -c) * (0.38 if is_h else 0.58)
            add_rot(p, "leg_FL", swingA); add_rot(p, "shin_FL", kneeA)
            add_rot(p, "leg_BR", swingA * 0.95); add_rot(p, "shin_BR", -kneeA * 0.75)
            add_rot(p, "leg_FR", swingB); add_rot(p, "shin_FR", kneeB)
            add_rot(p, "leg_BL", swingB * 0.95); add_rot(p, "shin_BL", -kneeB * 0.75)
            tail_wave(p, ph, amp_y=0.34, amp_x=0.14, lift=0.15)
            secondary_sway(p, ph * 2.0, amp=1.4)
            return p

        if arch == "bird":
            # 鳥の軽快な走り＋翼を広げてバランス＋首の前後ボブ
            add_tr(p, "body", 0.0, bounce * 0.05 * H, 0.0)
            add_rot(p, "body", 0.16 + bounce * 0.05, s * 0.07, s * 0.06)
            add_rot(p, "head", -0.14 + math.sin(ph * 2.0 - 0.5) * 0.14, 0.0, -s * 0.05)
            add_rot(p, "leg_L", s * 0.62); add_rot(p, "shin_L", max(0.0, c) * 0.55)
            add_rot(p, "leg_R", -s * 0.62); add_rot(p, "shin_R", max(0.0, -c) * 0.55)
            wing_beat(p, ph * 2.0, amp=0.38, base=0.35, tip_amp=0.30)
            tail_wave(p, ph * 2.0, amp_y=0.22, amp_x=0.14)
            return p

        if arch == "hopper_blob":
            # 弾むホップ移動（しゃがみタメ → 伸びてジャンプ → 着地クッション）
            air = max(0.0, math.sin(ph))
            sq = -math.sin(ph) * 0.14
            add_tr(p, "body", 0.0, air * 0.16 * H, math.cos(ph) * 0.03 * H)
            mul_sc(p, "body", 1.0 + sq * 0.6, 1.0 - sq, 1.0 + sq * 0.6)
            add_rot(p, "body", 0.14 + math.cos(ph) * 0.14, 0.0, math.sin(ph * 0.5) * 0.05)
            add_rot(p, "leg_L", -0.35 + air * 0.65); add_rot(p, "leg_R", -0.35 + air * 0.65)
            add_rot(p, "leg_FL", -0.4 + air * 0.7); add_rot(p, "leg_FR", -0.4 + air * 0.7)
            add_rot(p, "leg_BL", 0.35 - air * 0.65); add_rot(p, "leg_BR", 0.35 - air * 0.65)
            add_rot(p, "arm_L", -0.45 * air + 0.2, 0.0, 0.25 * air)
            add_rot(p, "arm_R", -0.45 * air + 0.2, 0.0, -0.25 * air)
            secondary_sway(p, ph, amp=1.6)
            return p

        # human / biped_agile / biped_heavy / biped_cute
        stride = params.get("stride", 1.0) * E
        is_h = arch == "biped_heavy"
        is_c = arch == "biped_cute"
        leg_amp = (0.58 if arch == "human" else (0.48 if is_h else (0.55 if is_c else 0.68))) * stride
        arm_amp = (0.54 if arch == "human" else (0.48 if is_h else 0.60)) * stride
        hop = (0.045 if arch == "human" else (0.035 if is_h else 0.065)) * H * bounce
        lean = 0.12 if arch == "human" else (0.16 if not is_h else 0.10)

        # 腰の上下・横揺れ・回旋 + 胸の逆ひねり（カウンターローテーション！）
        add_tr(p, "body", s * (0.022 if is_h or is_c else 0.012) * H, hop - 0.012 * H, 0.0)
        add_rot(p, "body", lean + bounce * 0.04, s * 0.11, s * (0.09 if is_h or is_c else 0.045))
        add_rot(p, "chest", -0.04 + bounce * 0.03, -s * 0.15, -s * 0.04)
        # 頭は進行方向へ安定化（体幹の前傾を打ち消して正面を見据える）
        add_rot(p, "head", -lean * 0.65 + math.sin(ph * 2.0 - 0.4) * 0.04, s * 0.04, -s * 0.03)
        # 脚＋膝の屈伸（蹴り出し後に膝を曲げて前に振り出すリアルな歩行軌道）
        add_rot(p, "leg_L", s * leg_amp)
        add_rot(p, "leg_R", -s * leg_amp)
        knee_L = max(0.0, c) * (0.65 if arch == "human" else 0.55) + 0.08
        knee_R = max(0.0, -c) * (0.65 if arch == "human" else 0.55) + 0.08
        add_rot(p, "shin_L", knee_L); add_rot(p, "leg_L_low", knee_L)
        add_rot(p, "shin_R", knee_R); add_rot(p, "leg_R_low", knee_R)
        # 腕＋肘の連動振り（前に振るとき肘がより曲がる）
        add_rot(p, "arm_L", -s * arm_amp - 0.06, 0.0, 0.08)
        add_rot(p, "arm_R", +s * arm_amp - 0.06, 0.0, -0.08)
        elb_L = -0.25 - max(0.0, s) * 0.42
        elb_R = -0.25 - max(0.0, -s) * 0.42
        add_rot(p, "forearm_L", elb_L); add_rot(p, "arm_L_tip", elb_L)
        add_rot(p, "forearm_R", elb_R); add_rot(p, "arm_R_tip", elb_R)
        if "wing_L" in has:
            wing_beat(p, ph * 2.0, amp=0.32, base=0.18, tip_amp=0.22)
        tail_wave(p, ph, amp_y=0.36, amp_x=0.14)
        secondary_sway(p, ph * 2.0, amp=1.5)
        return p

    # ── 3. ATTACK_A（キレのある速攻：タメ → 瞬間ヒット → フォロースルー → 復帰）──
    def clip_attack_a(u):
        p = {}
        # u in [0, 1]: windup (0..0.28), snap strike (0.28..0.52), hold/follow (0.52..0.72), recover (0.72..1.0)
        wind = eased_env(u, 0.0, 0.24, 0.28, 0.42)
        hit = eased_env(u, 0.26, 0.44, 0.58, 0.96)

        if arch in ("quadruped_agile", "quadruped_heavy", "serpent_dragon"):
            # 頭突き・噛みつき・角突き（体を引いて低く構え → 一気に前方へ突き出す）
            add_tr(p, "body", 0.0, -0.04 * H * wind + 0.03 * H * hit, -0.10 * H * wind + 0.16 * H * hit)
            add_rot(p, "body", -0.14 * wind + 0.18 * hit, 0.0, 0.0)
            add_rot(p, "chest", -0.18 * wind + 0.24 * hit, -0.12 * wind + 0.10 * hit, 0.0)
            add_rot(p, "neck", -0.22 * wind + 0.28 * hit, 0.0, 0.0)
            add_rot(p, "head", -0.28 * wind + 0.38 * hit, 0.0, 0.0)
            add_rot(p, "jaw", 0.15 * wind + 0.55 * hit)
            add_rot(p, "leg_FL", -0.35 * wind + 0.35 * hit); add_rot(p, "shin_FL", 0.45 * wind)
            add_rot(p, "leg_FR", -0.35 * wind + 0.35 * hit); add_rot(p, "shin_FR", 0.45 * wind)
            add_rot(p, "leg_BL", 0.25 * wind - 0.25 * hit); add_rot(p, "leg_BR", 0.25 * wind - 0.25 * hit)
            tail_wave(p, u * 6.28, amp_y=0.25, lift=0.45 * wind - 0.35 * hit)
            return p

        if arch in ("bird", "winged_dragon", "insect_fairy"):
            # 急降下ついばみ／翼斬り
            add_tr(p, "body", 0.0, 0.08 * H * wind - 0.02 * H * hit, -0.08 * H * wind + 0.16 * H * hit)
            add_rot(p, "body", -0.22 * wind + 0.36 * hit, 0.0, 0.0)
            add_rot(p, "chest", -0.12 * wind + 0.20 * hit, 0.0, 0.0)
            add_rot(p, "head", -0.24 * wind + 0.42 * hit, 0.0, 0.0)
            wing_beat(p, 1.57 * wind - 1.2 * hit, amp=0.70, base=0.10, tip_amp=0.45)
            tail_wave(p, u * 6.28, amp_y=0.2, lift=0.35 * wind - 0.3 * hit)
            return p

        if arch in ("hopper_blob", "spirit_floater"):
            # 縮んでタメ → 前方体当たり／浮遊手パンチ／鐘つき
            add_tr(p, "body", 0.0, -0.05 * H * wind + 0.06 * H * hit, -0.10 * H * wind + 0.18 * H * hit)
            mul_sc(p, "body", 1.0 + 0.10 * wind - 0.06 * hit, 1.0 - 0.14 * wind + 0.10 * hit, 1.0 + 0.10 * wind + 0.08 * hit)
            add_rot(p, "body", -0.22 * wind + 0.34 * hit, -0.18 * wind + 0.22 * hit, 0.0)
            add_rot(p, "head", -0.15 * wind + 0.24 * hit, 0.0, 0.0)
            if loose_arms:
                add_tr(p, "arm_R", 0.0, 0.06 * H * wind, -0.12 * H * wind + 0.28 * H * hit)
                add_tr(p, "arm_L", 0.0, -0.03 * H * hit, 0.06 * H * wind - 0.08 * H * hit)
            else:
                add_rot(p, "arm_R", 0.55 * wind - 1.25 * hit, 0.0, -0.20 * wind)
                add_rot(p, "arm_L", -0.25 * wind + 0.45 * hit, 0.0, 0.20)
            tail_wave(p, u * 6.28, amp_y=0.35, lift=-0.3 * hit)
            secondary_sway(p, u * 6.28, amp=1.8)
            return p

        # human / biped_*: 右腕の鋭い斬撃・パンチ・突き（腰＆胸のひねり連動！）
        add_tr(p, "body", 0.0, -0.05 * H * wind + 0.02 * H * hit, -0.08 * H * wind + 0.14 * H * hit)
        add_rot(p, "body", -0.10 * wind + 0.16 * hit, -0.35 * wind + 0.40 * hit, 0.0)
        add_rot(p, "chest", -0.14 * wind + 0.22 * hit, -0.35 * wind + 0.42 * hit, 0.0)
        add_rot(p, "head", 0.06 * wind - 0.08 * hit, 0.55 * wind - 0.55 * hit, 0.0)
        # 右腕：大きく引いて肘を曲げ → 一気に前方へ振り抜く
        add_rot(p, "arm_R", 0.65 * wind - 1.45 * hit, 0.0, -0.35 * wind - 0.15 * hit)
        add_rot(p, "forearm_R", -0.95 * wind - 0.12 * hit)
        add_rot(p, "arm_R_tip", -0.85 * wind - 0.10 * hit)
        # 左腕：カウンターバランス
        add_rot(p, "arm_L", -0.50 * wind + 0.55 * hit, 0.0, 0.22)
        add_rot(p, "forearm_L", -0.55 * wind - 0.45 * hit)
        # 脚：踏み込みポーズ
        add_rot(p, "leg_L", -0.35 * hit); add_rot(p, "shin_L", 0.35 * wind + 0.42 * hit)
        add_rot(p, "leg_R", 0.25 * wind + 0.30 * hit); add_rot(p, "shin_R", 0.35 * wind + 0.20 * hit)
        tail_wave(p, u * 6.28, amp_y=0.35, lift=0.3 * wind - 0.2 * hit)
        secondary_sway(p, u * 6.28, amp=1.6)
        return p

    # ── 4. ATTACK_B（重い強攻撃：両手叩きつけ・大回転尻尾・双翼烈風・重突進）──
    def clip_attack_b(u):
        p = {}
        wind = eased_env(u, 0.0, 0.32, 0.38, 0.52)
        slam = eased_env(u, 0.38, 0.55, 0.70, 0.98)

        if arch in ("quadruped_agile", "quadruped_heavy"):
            # 前足を大きく振り上げてからの渾身の叩きつけ／突進
            add_tr(p, "body", 0.0, 0.09 * H * wind - 0.04 * H * slam, -0.10 * H * wind + 0.22 * H * slam)
            add_rot(p, "body", -0.36 * wind + 0.26 * slam, 0.0, 0.0)
            add_rot(p, "chest", -0.22 * wind + 0.28 * slam, 0.0, 0.0)
            add_rot(p, "head", 0.15 * wind + 0.35 * slam, 0.0, 0.0)
            add_rot(p, "jaw", 0.45 * wind + 0.65 * slam)
            add_rot(p, "leg_FL", -0.85 * wind + 0.35 * slam); add_rot(p, "shin_FL", 0.95 * wind + 0.20 * slam)
            add_rot(p, "leg_FR", -0.85 * wind + 0.35 * slam); add_rot(p, "shin_FR", 0.95 * wind + 0.20 * slam)
            add_rot(p, "leg_BL", 0.32 * wind - 0.30 * slam); add_rot(p, "leg_BR", 0.32 * wind - 0.30 * slam)
            tail_wave(p, u * 6.28, amp_y=0.55, lift=0.55 * wind - 0.45 * slam)
            return p

        if arch == "serpent_dragon":
            # 龍の大きなとぐろタメ → 全身しなり尻尾なぎ払い
            add_tr(p, "body", 0.0, 0.08 * H * wind, -0.06 * H * wind + 0.18 * H * slam)
            add_rot(p, "body", -0.18 * wind + 0.22 * slam, -0.55 * wind + 0.75 * slam, 0.0)
            add_rot(p, "chest", -0.15 * wind + 0.20 * slam, -0.40 * wind + 0.55 * slam, 0.0)
            add_rot(p, "head", 0.0, 0.65 * wind - 0.80 * slam, 0.0)
            tail_wave(p, u * 9.42, amp_y=0.75, amp_x=0.25)
            return p

        if arch in ("bird", "winged_dragon", "insect_fairy"):
            # 翼を大きく背後に溜めて → 前方へ強烈な烈風羽ばたき！
            add_tr(p, "body", 0.0, 0.12 * H * wind - 0.03 * H * slam, -0.08 * H * wind + 0.14 * H * slam)
            add_rot(p, "body", -0.25 * wind + 0.32 * slam, 0.0, 0.0)
            add_rot(p, "chest", -0.18 * wind + 0.25 * slam, 0.0, 0.0)
            add_rot(p, "head", -0.18 * wind + 0.28 * slam, 0.0, 0.0)
            add_rot(p, "wing_L", -0.40 * wind + 0.45 * slam, -0.45 * wind + 0.55 * slam, -0.95 * wind + 0.75 * slam)
            add_rot(p, "wing_R", -0.40 * wind + 0.45 * slam, +0.45 * wind - 0.55 * slam, +0.95 * wind - 0.75 * slam)
            add_rot(p, "wing_tip_L", 0.0, 0.0, -0.45 * wind + 0.55 * slam)
            add_rot(p, "wing_tip_R", 0.0, 0.0, +0.45 * wind - 0.55 * slam)
            return p

        if arch in ("hopper_blob", "spirit_floater"):
            # 大きく跳躍／浮上してのボディプレス＆全方位波紋
            add_tr(p, "body", 0.0, 0.20 * H * wind - 0.05 * H * slam, 0.16 * H * slam)
            mul_sc(p, "body", 1.0 - 0.10 * wind + 0.16 * slam, 1.0 + 0.16 * wind - 0.20 * slam, 1.0 - 0.10 * wind + 0.16 * slam)
            add_rot(p, "body", -0.28 * wind + 0.35 * slam, 0.0, 0.0)
            if loose_arms:
                add_tr(p, "arm_L", 0.08 * H * wind, 0.14 * H * wind - 0.06 * H * slam, 0.22 * H * slam)
                add_tr(p, "arm_R", -0.08 * H * wind, 0.14 * H * wind - 0.06 * H * slam, 0.22 * H * slam)
            else:
                add_rot(p, "arm_L", -1.6 * wind + 0.9 * slam, 0.0, 0.45 * wind)
                add_rot(p, "arm_R", -1.6 * wind + 0.9 * slam, 0.0, -0.45 * wind)
            secondary_sway(p, u * 12.56, amp=2.2)
            return p

        # human / biped_*: 両腕を高く振り上げての渾身の叩きつけ／両手技！
        add_tr(p, "body", 0.0, 0.07 * H * wind - 0.05 * H * slam, -0.06 * H * wind + 0.16 * H * slam)
        add_rot(p, "body", -0.18 * wind + 0.18 * slam, 0.0, 0.0)
        add_rot(p, "chest", -0.22 * wind + 0.24 * slam, 0.0, 0.0)
        add_rot(p, "head", -0.16 * wind + 0.14 * slam, 0.0, 0.0)
        add_rot(p, "arm_L", -2.05 * wind - 0.55 * slam, 0.0, 0.28 * wind + 0.08 * slam)
        add_rot(p, "arm_R", -2.05 * wind - 0.55 * slam, 0.0, -0.28 * wind - 0.08 * slam)
        add_rot(p, "forearm_L", -0.70 * wind - 0.25 * slam)
        add_rot(p, "forearm_R", -0.70 * wind - 0.25 * slam)
        add_rot(p, "leg_L", -0.40 * slam); add_rot(p, "shin_L", 0.55 * slam)
        add_rot(p, "leg_R", 0.30 * slam); add_rot(p, "shin_R", 0.40 * slam)
        tail_wave(p, u * 6.28, amp_y=0.45, lift=0.5 * wind - 0.4 * slam)
        secondary_sway(p, u * 12.56, amp=2.0)
        return p

    # ── 5. SPECIAL（必殺技：低い力溜め＆微振動 → 天を仰ぐ咆哮／解放 → 決めポーズ）──
    def clip_special(u):
        p = {}
        chg = eased_env(u, 0.0, 0.28, 0.42, 0.52)
        burst = eased_env(u, 0.44, 0.58, 0.80, 0.98)
        tremor = math.sin(u * 48.0) * 0.025 * chg

        add_tr(p, "body", tremor * H * 0.5, -0.08 * H * chg + 0.09 * H * burst, -0.08 * H * chg + 0.10 * H * burst)
        mul_sc(p, "body", 1.0 + 0.06 * chg - 0.03 * burst, 1.0 - 0.08 * chg + 0.07 * burst, 1.0 + 0.06 * chg - 0.03 * burst)
        add_rot(p, "body", 0.20 * chg - 0.22 * burst, 0.0, tremor)
        add_rot(p, "chest", 0.22 * chg - 0.28 * burst, 0.0, -tremor)
        add_rot(p, "neck", 0.16 * chg - 0.26 * burst, 0.0, 0.0)
        add_rot(p, "head", 0.26 * chg - 0.40 * burst, tremor * 1.5, 0.0)
        add_rot(p, "jaw", 0.75 * burst)

        if loose_arms:
            add_tr(p, "arm_L", -0.10 * H * chg + 0.18 * H * burst, 0.16 * H * burst, 0.10 * H * chg + 0.14 * H * burst)
            add_tr(p, "arm_R", +0.10 * H * chg - 0.18 * H * burst, 0.16 * H * burst, 0.10 * H * chg + 0.14 * H * burst)
        else:
            add_rot(p, "arm_L", -0.65 * chg - 1.55 * burst, 0.0, -0.25 * chg + 0.85 * burst)
            add_rot(p, "arm_R", -0.65 * chg - 1.55 * burst, 0.0, +0.25 * chg - 0.85 * burst)
            add_rot(p, "forearm_L", -0.90 * chg - 0.25 * burst)
            add_rot(p, "forearm_R", -0.90 * chg - 0.25 * burst)

        # 脚の踏ん張り
        add_rot(p, "leg_L", -0.32 * chg + 0.10 * burst); add_rot(p, "shin_L", 0.60 * chg + 0.12 * burst)
        add_rot(p, "leg_R", -0.32 * chg + 0.10 * burst); add_rot(p, "shin_R", 0.60 * chg + 0.12 * burst)
        add_rot(p, "leg_FL", -0.45 * chg - 0.35 * burst); add_rot(p, "shin_FL", 0.65 * chg)
        add_rot(p, "leg_FR", -0.45 * chg - 0.35 * burst); add_rot(p, "shin_FR", 0.65 * chg)
        add_rot(p, "leg_BL", 0.35 * chg + 0.20 * burst); add_rot(p, "leg_BR", 0.35 * chg + 0.20 * burst)

        if "wing_L" in has:
            # 溜め時は翼を内側へすぼめ、解放時は天へ大きく広げる (+rz が左翼上げ)
            add_rot(p, "wing_L", 0.15 * chg - 0.15 * burst, 0.25 * chg - 0.25 * burst, -0.55 * chg + 0.62 * burst)
            add_rot(p, "wing_R", 0.15 * chg - 0.15 * burst, -0.25 * chg + 0.25 * burst, +0.55 * chg - 0.62 * burst)
            add_rot(p, "wing_tip_L", 0.0, 0.0, -0.40 * chg + 0.38 * burst)
            add_rot(p, "wing_tip_R", 0.0, 0.0, +0.40 * chg - 0.38 * burst)
            add_rot(p, "wing_lower_L", 0.0, 0.0, -0.40 * chg + 0.45 * burst)
            add_rot(p, "wing_lower_R", 0.0, 0.0, +0.40 * chg - 0.45 * burst)
        tail_wave(p, u * 12.56, amp_y=0.55, amp_x=0.22, lift=0.55 * burst)
        secondary_sway(p, u * 18.84, amp=2.4)
        return p

    # ── 6. HIT（のけぞり被弾リアクション → 素早く体勢を立て直す）──
    def clip_hit(u):
        p = {}
        imp = eased_env(u, 0.0, 0.18, 0.36, 0.96)
        add_tr(p, "body", 0.0, -0.04 * H * imp, -0.14 * H * imp)
        mul_sc(p, "body", 1.0 + 0.05 * imp, 1.0 - 0.06 * imp, 1.0 + 0.05 * imp)
        add_rot(p, "body", -0.34 * imp, 0.14 * imp, -0.12 * imp)
        add_rot(p, "chest", -0.28 * imp, 0.10 * imp, 0.0)
        add_rot(p, "head", -0.42 * imp, -0.18 * imp, 0.16 * imp)
        if loose_arms:
            add_tr(p, "arm_L", 0.08 * H * imp, 0.06 * H * imp, -0.10 * H * imp)
            add_tr(p, "arm_R", -0.08 * H * imp, 0.06 * H * imp, -0.10 * H * imp)
        else:
            add_rot(p, "arm_L", -0.65 * imp, 0.0, 0.55 * imp)
            add_rot(p, "arm_R", -0.65 * imp, 0.0, -0.55 * imp)
            add_rot(p, "forearm_L", -0.40 * imp); add_rot(p, "forearm_R", -0.40 * imp)
        add_rot(p, "leg_L", -0.20 * imp); add_rot(p, "shin_L", 0.35 * imp)
        add_rot(p, "leg_R", 0.15 * imp); add_rot(p, "shin_R", 0.25 * imp)
        if "wing_L" in has:
            add_rot(p, "wing_L", -0.25 * imp, 0.0, +0.45 * imp)
            add_rot(p, "wing_R", -0.25 * imp, 0.0, -0.45 * imp)
        tail_wave(p, u * 6.28, amp_y=0.45 * imp, lift=-0.35 * imp)
        return p

    # ── 7. FAINT（よろめき → 膝崩れ → 地面へパタンと倒れて脱力）──
    def clip_faint(u):
        p = {}
        # 0..0.32 よろめき、0.32..0.78 崩れ落ち、0.78..1.0 バウンド後静止
        wob = eased_env(u, 0.0, 0.18, 0.28, 0.45)
        fall = smoothstep(0.24, 0.76, u)
        bounce = math.sin(max(0.0, (u - 0.72) / 0.28) * math.pi) * 0.025 * (1.0 if u > 0.72 else 0.0)
        drop_scale = 0.18 if arch in ("human", "biped_agile", "biped_heavy", "biped_cute") else 0.22
        drop_y = -drop_scale * H * fall + bounce * H

        add_tr(p, "body", 0.08 * H * fall + math.sin(u * 18.0) * 0.03 * H * wob, drop_y, -0.08 * H * fall)
        add_rot(p, "body", 0.18 * fall - 0.22 * wob, 0.15 * fall, 1.38 * fall + math.sin(u * 14.0) * 0.18 * wob)
        add_rot(p, "chest", 0.25 * fall, 0.0, 0.15 * fall)
        add_rot(p, "head", 0.45 * fall - 0.25 * wob, -0.20 * fall, 0.25 * fall)
        if loose_arms:
            add_tr(p, "arm_L", 0.0, -0.18 * H * fall, 0.06 * H * fall)
            add_tr(p, "arm_R", 0.0, -0.18 * H * fall, -0.06 * H * fall)
        else:
            add_rot(p, "arm_L", 0.45 * fall, 0.0, 0.65 * fall)
            add_rot(p, "arm_R", 0.60 * fall, 0.0, -0.45 * fall)
            add_rot(p, "forearm_L", -0.35 * fall); add_rot(p, "forearm_R", -0.50 * fall)
        add_rot(p, "leg_L", -0.35 * fall); add_rot(p, "shin_L", 0.75 * fall)
        add_rot(p, "leg_R", 0.18 * fall); add_rot(p, "shin_R", 0.45 * fall)
        add_rot(p, "leg_FL", 0.55 * fall); add_rot(p, "shin_FL", 0.60 * fall)
        add_rot(p, "leg_FR", 0.45 * fall); add_rot(p, "shin_FR", 0.55 * fall)
        add_rot(p, "leg_BL", -0.45 * fall); add_rot(p, "leg_BR", -0.35 * fall)
        if "wing_L" in has:
            add_rot(p, "wing_L", 0.25 * fall, 0.0, 0.45 * fall)
            add_rot(p, "wing_R", 0.25 * fall, 0.0, -0.45 * fall)
        tail_wave(p, 0.3, amp_y=0.10, lift=-0.45 * fall)
        return p

    # 各クリップの尺とフレーム数（ループは始点==終点で完全シームレス）
    move_dur = {
        "human": 0.76, "biped_agile": 0.68, "biped_heavy": 1.02, "biped_cute": 0.74,
        "quadruped_agile": 0.66, "quadruped_heavy": 0.96, "serpent_dragon": 1.15,
        "winged_dragon": 0.90, "bird": 0.68, "insect_fairy": 0.72,
        "hopper_blob": 0.72, "spirit_floater": 1.10,
    }.get(arch, 0.80)

    return [
        ("idle",     2.40, 25, clip_idle),
        ("move",     move_dur, 19, clip_move),
        ("attack_a", 0.65, 16, clip_attack_a),
        ("attack_b", 0.95, 19, clip_attack_b),
        ("special",  1.35, 23, clip_special),
        ("hit",      0.48, 13, clip_hit),
        ("faint",    1.15, 19, clip_faint),
    ]


def build_animations_and_buffers(j, views, joints, parent, wrot, height, arch, params):
    """7 本の glTF 2.0 アニメーションクリップを厳密なモデル空間共役回転で書き出す。"""
    nodes = j["nodes"]
    bone_names = [nodes[ni].get("name", "") for ni in joints]
    name_to_node = {nodes[ni].get("name", ""): ni for ni in joints}

    # 各ボーンのバインドローカル変換と親ワールド回転
    rest_t = {}
    rest_r = {}
    rest_s = {}
    parent_wrot = {}
    for ni in joints:
        nd = nodes[ni]
        rest_t[ni] = np.array(nd.get("translation", [0.0, 0.0, 0.0]), dtype=np.float64)
        rest_r[ni] = np.array(nd.get("rotation", [0.0, 0.0, 0.0, 1.0]), dtype=np.float64)
        rest_s[ni] = np.array(nd.get("scale", [1.0, 1.0, 1.0]), dtype=np.float64)
        pi = parent[ni]
        parent_wrot[ni] = wrot[pi] if pi >= 0 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)

    def append_accessor(arr, acc_type):
        raw = np.ascontiguousarray(arr, dtype=np.float32).tobytes()
        bv_idx = len(views)
        views.append(raw)
        j["bufferViews"].append({"buffer": 0, "byteLength": len(raw)})
        acc_d = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if acc_type == "SCALAR":
            acc_d["min"] = [float(np.min(arr))]
            acc_d["max"] = [float(np.max(arr))]
        acc_idx = len(j["accessors"])
        j["accessors"].append(acc_d)
        return acc_idx

    clips = make_pose_fn_factory(bone_names, height, arch, params)
    j["animations"] = []

    for clip_name, duration, n_frames, fn in clips:
        times = np.linspace(0.0, duration, n_frames, dtype=np.float32)
        time_acc = append_accessor(times, "SCALAR")

        # 全フレーム分のポーズを収集
        frames = [fn(i / float(n_frames - 1)) for i in range(n_frames)]
        touched_bones = sorted({bn for fr in frames for bn in fr.keys()})

        channels = []
        samplers = []
        for bn in touched_bones:
            ni = name_to_node[bn]
            p_rot = parent_wrot[ni]
            p_inv = q_conj(p_rot)
            b_rot = wrot[ni]
            b_R = mat4_from_trs(np.zeros(3), b_rot)[:3, :3]
            b_abs_Rt = np.abs(b_R.T)
            t0 = rest_t[ni]
            r0 = rest_r[ni]
            s0 = rest_s[ni]

            ts = np.zeros((n_frames, 3), dtype=np.float32)
            rs = np.zeros((n_frames, 4), dtype=np.float32)
            ss = np.zeros((n_frames, 3), dtype=np.float32)
            has_t = False
            has_r = False
            has_s = False

            prev_q = None
            for fi, fr in enumerate(frames):
                dt, dr, ds = fr.get(bn, ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (1.0, 1.0, 1.0)))
                if abs(dt[0]) + abs(dt[1]) + abs(dt[2]) > 1e-6:
                    has_t = True
                if abs(dr[0]) + abs(dr[1]) + abs(dr[2]) > 1e-6:
                    has_r = True
                if abs(ds[0] - 1.0) + abs(ds[1] - 1.0) + abs(ds[2] - 1.0) > 1e-5:
                    has_s = True

                # 並進：モデル空間デルタを親ローカル座標へ変換
                local_dt = q_rotate_vec(p_inv, np.array(dt, dtype=np.float64))
                ts[fi] = (t0 + local_dt).astype(np.float32)

                # 回転：q_local = p_inv * q_model_delta * p_rot * r0（src/render/actors.ts と厳密一致）
                dq = q_from_euler_xyz(dr[0], dr[1], dr[2])
                ql = q_norm(q_mul(q_mul(q_mul(p_inv, dq), p_rot), r0))
                # 最短経路 slerp になるよう連続フレームの符号を揃える
                if prev_q is not None and float(np.dot(prev_q, ql)) < 0.0:
                    ql = -ql
                prev_q = ql
                rs[fi] = ql.astype(np.float32)

                # スケール：モデル空間 (sx, sy, sz) をボーン自身のローカル軸へ写像
                local_ds = b_abs_Rt @ np.array(ds, dtype=np.float64)
                local_ds = local_ds / np.maximum(b_abs_Rt.sum(axis=1), 1e-6)
                ss[fi] = (s0 * local_ds).astype(np.float32)

            if has_t:
                out_acc = append_accessor(ts, "VEC3")
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "translation"}})
            if has_r:
                out_acc = append_accessor(rs, "VEC4")
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "rotation"}})
            if has_s:
                out_acc = append_accessor(ss, "VEC3")
                smp = len(samplers)
                samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                channels.append({"sampler": smp, "target": {"node": ni, "path": "scale"}})

        j["animations"].append({"name": clip_name, "channels": channels, "samplers": samplers})


# ──────────────────────────────────────────────────────────────────────
# 5. メイン処理：1 GLB を完全アップグレード
# ──────────────────────────────────────────────────────────────────────

def upgrade_one(glb_path, out_path):
    stem = os.path.splitext(os.path.basename(glb_path))[0]
    arch, params = ARCHETYPE_MAP.get(stem, ("biped_cute", {"energy": 1.0}))

    j, b = read_glb(glb_path)
    # 既存のアニメーションアクセサが残っている場合は重複肥大を防ぐためクリーンに再構成
    # まず元データからバッファビューを抽出
    old_views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]

    prim = j["meshes"][0]["primitives"][0]
    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)
    jn_old = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    jw_old = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)

    n_joints_old = len(j["skins"][0]["joints"])
    W = unpack_weights_dense(jn_old, jw_old, n_joints_old)

    # 1) 多関節ボーン挿入 & P3 非標準名正規化
    W, joints, parent, wpos, wrot, wmat, added_bones = insert_articulated_bones(stem, j, verts, W, arch)
    joint_names = [j["nodes"][ni].get("name", "") for ni in joints]

    # 2) 接続成分ベース・ラプラシアンウェイト平滑化
    protected = PROTECTED_FX_BONES.get(stem, set())
    W = smooth_skin_weights_connected(W, verts, tris, joint_names, protected, iters=3, alpha=0.42)
    jn_new, jw_new = pack_weights_top4(W)

    # 3) UV シーム結合・滑らか頂点法線ポリッシュ
    norms_new = smooth_normals_welded(verts, tris)

    # 4) inverseBindMatrices を新 joints 配列に合わせて厳密再計算（列優先 4x4 float32）
    # skin ノードの world 行列（通常単位行列）に対する各 joint の逆行列
    skin_node_idx = next((i for i, nd in enumerate(j["nodes"]) if nd.get("skin") == 0), None)
    mesh_wmat = wmat[skin_node_idx] if skin_node_idx is not None else np.eye(4, dtype=np.float64)
    ibms = np.zeros((len(joints), 16), dtype=np.float32)
    for idx, ni in enumerate(joints):
        inv_m = np.linalg.inv(wmat[ni]) @ mesh_wmat
        # glTF は列優先（Fortran order）
        ibms[idx] = inv_m.T.reshape(16).astype(np.float32)

    # 5) バッファビューとアクセサを綺麗に再パック（古いアニメーションゴミを排除）
    # 必須のメッシュ/画像バッファだけ残す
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

    # 画像バッファを移行
    for img in j.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = copy_bv(img["bufferView"])

    # メッシュアクセサを移行（NORMAL, JOINTS_0, WEIGHTS_0 は新データに置換）
    new_accessors = []
    def add_acc(bv_idx, comp_type, count, acc_type, mn=None, mx=None):
        ai = len(new_accessors)
        d = {"bufferView": bv_idx, "componentType": comp_type, "count": int(count), "type": acc_type}
        if mn is not None: d["min"] = mn
        if mx is not None: d["max"] = mx
        new_accessors.append(d)
        return ai

    # POSITION, TEXCOORD_0, COLOR_0, indices をそのままコピー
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

    # 新 inverseBindMatrices
    ibm_bv = put_raw_bv(np.ascontiguousarray(ibms, dtype=np.float32).tobytes())
    j["skins"][0]["inverseBindMatrices"] = add_acc(ibm_bv, 5126, len(joints), "MAT4")

    j["bufferViews"] = new_bv_defs
    j["accessors"] = new_accessors

    # 6) 7 クリップアニメーションを生成・追加
    height = float(max(verts[:, 1].max() - min(0.0, verts[:, 1].min()), 0.1))
    build_animations_and_buffers(j, new_views, joints, parent, wrot, height, arch, params)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    write_glb(out_path, j, new_views)

    kb = os.path.getsize(out_path) // 1024
    return (
        f"{stem:16s} [{arch:15s}]: bones {n_joints_old:2d}->{len(joints):2d} "
        f"(+{len(added_bones)}: {','.join(added_bones) if added_bones else '-'}), "
        f"clips={len(j['animations'])}, {kb} KB"
    )


def main():
    ap = argparse.ArgumentParser(description="全キャラクター・モンスターの多関節リグ精密化＋7種モーション焼き込み")
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--out", help="出力先ディレクトリ（省略時はその場で上書き）")
    a = ap.parse_args()

    bad = 0
    for path in a.glb:
        out = os.path.join(a.out, os.path.basename(path)) if a.out else path
        try:
            print("○", upgrade_one(path, out), flush=True)
        except Exception as e:
            import traceback
            traceback.print_exc()
            print(f"× {path}: {e}", flush=True)
            bad += 1
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
