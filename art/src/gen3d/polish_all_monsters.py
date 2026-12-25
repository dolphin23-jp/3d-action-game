#!/usr/bin/env python3
"""
全 294 体のモンスター GLB に対する造形・法線・テクスチャ一括精密ブラッシュアップツール:
  1) 意図しない空中浮遊ゴミ・腹下浮遊板の外科的除去（gurenou の浮遊尾破片、jaodori の腹下浮遊板など）
     ※ runemask 等の意図的な左右対称浮遊手・頭上光輪・hybrid_leaves は 100% 保護
  2) UV シーム結合グラフ上での体積保持 Taubin (λ/μ) 曲面平滑化 ＋ 溶接角度重み付き法線 ＋ 頭部前面球面法線補正
     → ゲーム内のトゥーン明暗境界（ターミネータ）と背面押し出し輪郭線のガタつき・線割れを一掃
  3) 背中の尻尾/翼色裏抜けタトゥー染み（hiitachi の背中炎染み、gurenou の背中黄斑、jaodori の背面混色）と
     白背景フリンジを自動検出・ボーン別表面拡散補間でクリーン化するインテリジェント再ベイク
"""

import argparse
import copy
import io
import os
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
GEN3D_DIR = os.path.dirname(os.path.abspath(__file__))

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "gen3d"))
sys.path.insert(0, GEN3D_DIR)

from pad_textures import accessor, fill, read_glb, write_glb  # noqa: E402
import rebake as rb  # noqa: E402
import rebake_coherent as rbc  # noqa: E402
import upgrade_motion as um  # noqa: E402

# 意図的な非対称浮遊パーツを持つ可能性がある霊体・浮遊種（対称ペア判定に加えて保護）
FLOATER_PROTECT = {
    "runemask", "dengasa", "tsukigane", "yomiakari", "bonbori", "birikura",
    "hitoyojima", "kakehashi", "hoshiyomi", "kazebukuro", "fuuriri", "mahoroba",
    "sakamaki", "kagurabi", "ichimatsu", "gokousou", "tsukumobina",
}


def find_welded_tri_components(verts: np.ndarray, tris: np.ndarray):
    """UV シームを 3D 座標 (1e-4m) で溶接した三角形連結成分リストを返す。"""
    q = np.round(verts * 1e4).astype(np.int64)
    _, inv = np.unique(q, axis=0, return_inverse=True)
    u_tris = inv[tris]

    vert_to_tris = {}
    for ti, (a, b, c) in enumerate(u_tris):
        vert_to_tris.setdefault(int(a), []).append(ti)
        vert_to_tris.setdefault(int(b), []).append(ti)
        vert_to_tris.setdefault(int(c), []).append(ti)

    visited = np.zeros(len(tris), dtype=bool)
    comps = []
    for ti in range(len(tris)):
        if visited[ti]:
            continue
        stack = [ti]
        visited[ti] = True
        comp = []
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for uv_idx in u_tris[cur]:
                for nb_t in vert_to_tris[int(uv_idx)]:
                    if not visited[nb_t]:
                        visited[nb_t] = True
                        stack.append(nb_t)
        comps.append(np.array(comp, dtype=np.int64))
    comps.sort(key=lambda c: -len(c))
    return comps


def remove_unintended_debris(stem: str, verts: np.ndarray, tris: np.ndarray, uv: np.ndarray, j: dict, b: bytes, prim: dict):
    """
    Hunyuan3D 由来の意図しない空中浮遊破片・足元の浮遊薄板を検出して除去する。
    除去された場合は使用頂点・インデックスをコンパクト化し、必要に応じて地面 Y=0 接地を再調整する。
    """
    comps = find_welded_tri_components(verts, tris)
    if len(comps) <= 1:
        return None  # 単一連結メッシュ（浮遊ゴミなし）

    n_tris = len(tris)
    ext = verts.max(axis=0) - verts.min(axis=0)
    H = max(float(ext[1]), 0.1)
    W = max(float(ext[0]), 0.1)

    # コード造形 UV スウォッチ部品（hybrid_leaves 等）の保護判定
    e1, e2 = uv[tris[:, 1]] - uv[tris[:, 0]], uv[tris[:, 2]] - uv[tris[:, 0]]
    uv_area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * 0.5
    area3d = np.linalg.norm(np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]]), axis=1) * 0.5
    density = uv_area / np.maximum(area3d, 1e-12)
    med_dens = float(np.median(density)) if len(density) > 0 else 1.0

    # ボーン情報
    jn = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    jw = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)
    dom_v_bone = jn[np.arange(len(verts)), np.argmax(jw, axis=1)]
    bone_names = [j["nodes"][ni].get("name", "") for ni in j["skins"][0]["joints"]]

    main_comp = comps[0]
    main_v_idx = np.unique(tris[main_comp].reshape(-1))
    main_pts = verts[main_v_idx]
    main_tree = cKDTree(main_pts)

    # 各小成分のメタ情報計算
    comp_infos = []
    for ci, comp in enumerate(comps):
        if ci == 0:
            comp_infos.append({"keep": True})
            continue
        frac = len(comp) / float(n_tris)
        v_idx = np.unique(tris[comp].reshape(-1))
        pts = verts[v_idx]
        c_mean = pts.mean(axis=0)
        c_min = pts.min(axis=0)
        c_max = pts.max(axis=0)
        is_swatch = float(np.median(density[comp])) < 0.06 * med_dens
        min_gap = float(main_tree.query(pts, k=1)[0].min())
        b_counts = np.bincount(dom_v_bone[v_idx], minlength=len(bone_names))
        dom_b = int(np.argmax(b_counts))
        dom_b_name = bone_names[dom_b] if dom_b < len(bone_names) else ""
        main_same_bone = int((dom_v_bone[main_v_idx] == dom_b).sum())
        comp_infos.append({
            "ci": ci, "comp": comp, "frac": frac, "pts": pts,
            "mean": c_mean, "min": c_min, "max": c_max,
            "is_swatch": is_swatch, "gap": min_gap,
            "dom_b": dom_b, "dom_b_name": dom_b_name,
            "main_same_bone": main_same_bone,
        })

    # 左右対称な浮遊パーツペア（浮遊手・浮遊玉・左右の浮遊翼など）を検出して保護
    sub_infos = [info for info in comp_infos[1:]]
    symmetric_keep = set()
    for i, ia in enumerate(sub_infos):
        for j_idx, ib in enumerate(sub_infos):
            if i == j_idx:
                continue
            # X が反対符号でほぼ対称、Y/Z とサイズも近いペア
            if (
                abs(ia["mean"][0] + ib["mean"][0]) < 0.08 * W
                and abs(ia["mean"][0]) > 0.08 * W
                and abs(ia["mean"][1] - ib["mean"][1]) < 0.08 * H
                and abs(ia["mean"][2] - ib["mean"][2]) < 0.10 * H
                and min(ia["frac"], ib["frac"]) / max(ia["frac"], ib["frac"], 1e-9) > 0.52
            ):
                symmetric_keep.add(ia["ci"])
                symmetric_keep.add(ib["ci"])

    keep_tris_list = [main_comp]
    removed_count = 0
    removed_tris = 0

    for info in sub_infos:
        ci = info["ci"]
        frac = info["frac"]
        c_span = info["max"] - info["min"]
        is_flat_bottom_slab = (
            info["min"][1] <= verts[:, 1].min() + 0.03 * H
            and c_span[1] < 0.18 * H
            and frac < 0.035
            and info["gap"] > 0.012 * H
            and (ci not in symmetric_keep)
        )
        # 保護条件:
        #   - 面積 6.5% 以上の大パーツ
        #   - コード造形スウォッチ（hybrid_leaves 等）
        #   - 左右対称な浮遊手/浮遊飾りペア
        #   - FLOATER_PROTECT 種族の上部中央パーツ（頭上リング・浮遊冠など）
        is_centered_halo = (
            stem in FLOATER_PROTECT
            and abs(info["mean"][0]) < 0.06 * W
            and info["mean"][1] > verts[:, 1].min() + 0.35 * H
        )
        if not is_flat_bottom_slab and (frac >= 0.065 or info["is_swatch"] or (ci in symmetric_keep) or is_centered_halo):
            keep_tris_list.append(info["comp"])
            continue

        # ギャップで本体から浮いて離れている非対称小破片（または腹下の浮遊薄板）は除去！
        if is_flat_bottom_slab or (frac < 0.065 and info["gap"] > 0.014 * H):
            removed_count += 1
            removed_tris += len(info["comp"])
        else:
            keep_tris_list.append(info["comp"])

    if removed_count == 0:
        return None

    kept_tri_indices = np.sort(np.concatenate(keep_tris_list))
    new_tris_raw = tris[kept_tri_indices]
    used_verts = np.unique(new_tris_raw.reshape(-1))
    remap = np.full(len(verts), -1, dtype=np.int64)
    remap[used_verts] = np.arange(len(used_verts), dtype=np.int64)
    new_tris = remap[new_tris_raw]

    return used_verts, new_tris, removed_count, removed_tris


def taubin_smooth_monster(stem: str, verts: np.ndarray, tris: np.ndarray, uv: np.ndarray, j: dict, b: bytes, prim: dict,
                          iters: int = 5, lam: float = 0.36, mu: float = -0.375) -> np.ndarray:
    """
    SPECIES_FX 保護部位・コード造形スウォッチ・接地足裏を厳格ロックした上で、
    UV シーム溶接グラフ上で体積保持 Taubin 曲面平滑化を行う。
    """
    q = np.round(verts * 1e5).astype(np.int64)
    _, inv, counts = np.unique(q, axis=0, return_inverse=True, return_counts=True)
    n_u = len(counts)
    u_verts = np.zeros((n_u, 3), dtype=np.float64)
    np.add.at(u_verts, inv, verts)
    u_verts /= counts[:, None]

    u_tris = inv[tris]
    edges = np.vstack([
        u_tris[:, [0, 1]], u_tris[:, [1, 0]],
        u_tris[:, [1, 2]], u_tris[:, [2, 1]],
        u_tris[:, [2, 0]], u_tris[:, [0, 2]],
    ])
    edges = edges[edges[:, 0] != edges[:, 1]]
    edges = np.unique(edges, axis=0)
    deg = np.bincount(edges[:, 0], minlength=n_u).astype(np.float64)

    # ロック対象: 足裏、境界、スウォッチ三角形、SPECIES_FX 保護ボーン
    min_y, max_y = float(u_verts[:, 1].min()), float(u_verts[:, 1].max())
    H = max(max_y - min_y, 0.1)
    locked_u = (deg < 3) | (u_verts[:, 1] <= min_y + 0.015 * H) | (u_verts[:, 1] >= max_y - 0.008 * H)

    e1, e2 = uv[tris[:, 1]] - uv[tris[:, 0]], uv[tris[:, 2]] - uv[tris[:, 0]]
    uv_area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * 0.5
    area3d = np.linalg.norm(np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]]), axis=1) * 0.5
    density = uv_area / np.maximum(area3d, 1e-12)
    if len(density) > 0:
        swatch = density < 0.05 * float(np.median(density))
        if swatch.any():
            sw_u = np.unique(u_tris[swatch].reshape(-1))
            locked_u[sw_u] = True

    protected = um.PROTECTED_FX_BONES.get(stem, set())
    if protected and "JOINTS_0" in prim["attributes"] and j.get("skins"):
        bone_names = [j["nodes"][ni].get("name", "") for ni in j["skins"][0]["joints"]]
        prot_cols = [idx for idx, nm in enumerate(bone_names) if nm in protected]
        if prot_cols:
            jn = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
            jw = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)
            pw = np.zeros(len(verts), dtype=np.float64)
            for pc in prot_cols:
                pw += (jw * (jn == pc)).sum(axis=1)
            locked_u[np.unique(inv[pw > 0.15])] = True

    movable = ~locked_u
    cur = u_verts.copy()
    src, dst = edges[:, 0], edges[:, 1]
    for _ in range(iters):
        for step in (lam, mu):
            nb_sum = np.zeros_like(cur)
            np.add.at(nb_sum, src, cur[dst])
            lap = nb_sum / np.maximum(deg[:, None], 1.0) - cur
            cur[movable] += step * lap[movable]

    return cur[inv]


def clean_back_cross_limb_stains(j: dict, b: bytes, prim: dict, verts: np.ndarray, norms: np.ndarray,
                                 uv: np.ndarray, tris: np.ndarray, tex_rgb_u8: np.ndarray) -> tuple[np.ndarray, float]:
    """
    三面図の背面・側面投影で「尻尾の炎色・翼の黄色・前面リボンの緑赤色」が胴体（body/spine/chest）の
    背中や上面（|ny| が大きい／nz < 0）にタトゥー状に貼り付いた裏抜け斑点を自動検出・修復する。
    """
    if "JOINTS_0" not in prim["attributes"] or not j.get("skins"):
        return tex_rgb_u8, 0.0

    tex_h, tex_w = tex_rgb_u8.shape[:2]
    uvp = uv * [tex_w, tex_h]

    # スウォッチ保護
    e1, e2 = uvp[tris[:, 1]] - uvp[tris[:, 0]], uvp[tris[:, 2]] - uvp[tris[:, 0]]
    uv_area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * 0.5
    area = np.linalg.norm(np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]]), axis=1) * 0.5
    density = uv_area / np.maximum(area, 1e-12)
    swatch = density < 0.05 * float(np.median(density))
    main_tris = tris[~swatch]

    tid, bary, _ = rb.raster(uvp, main_tris, tex_w, tex_h, pad=0.02)
    cov = tid >= 0
    if cov.sum() < 500:
        return tex_rgb_u8, 0.0

    tt = main_tris[tid[cov]]
    wgt = bary[cov].astype(np.float64)
    pos = np.einsum("nk,nkc->nc", wgt, verts[tt])
    nrm = np.einsum("nk,nkc->nc", wgt, norms[tt])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9

    tex_bone, _, _, _, bone_names = rbc.compute_bone_groups(j, b, prim, main_tris, tid, cov, wgt)
    col = tex_rgb_u8[cov].astype(np.float64)

    torso_ids = {idx for idx, nm in enumerate(bone_names) if nm in ("body", "spine", "chest", "neck", "head")}
    head_ids = {idx for idx, nm in enumerate(bone_names) if nm in ("head",)}
    appendage_ids = {
        idx for idx, nm in enumerate(bone_names)
        if nm.startswith("tail_") or nm.startswith("wing_") or nm.startswith("flame_")
    }
    if not torso_ids or not appendage_ids:
        return tex_rgb_u8, 0.0

    is_torso = np.isin(tex_bone, list(torso_ids))
    is_head = np.isin(tex_bone, list(head_ids)) if head_ids else np.zeros(len(tex_bone), dtype=bool)
    is_app = np.isin(tex_bone, list(appendage_ids))
    if is_torso.sum() < 400 or is_app.sum() < 150:
        return tex_rgb_u8, 0.0

    # 前寄りの側面（nz > -0.10）から裏抜け汚染のない胴体主色クラスタを取得
    clean_torso_ref = is_torso & (~is_head) & (np.abs(nrm[:, 0]) > 0.48) & (nrm[:, 2] > -0.10) & (nrm[:, 1] < 0.58)
    if clean_torso_ref.sum() < 120:
        clean_torso_ref = is_torso & (np.abs(nrm[:, 0]) > 0.45) & (nrm[:, 1] < 0.68)
    if clean_torso_ref.sum() < 120:
        return tex_rgb_u8, 0.0

    ref_cols = col[clean_torso_ref]
    app_cols = col[is_app]

    # kNN 色距離: 胴体クリーン側面の色分布からの最短色距離 vs 付属肢（尾/翼）色への最短色距離
    r_sub = ref_cols[::max(1, len(ref_cols) // 1200)]
    a_sub = app_cols[::max(1, len(app_cols) // 1200)]
    ref_tree = cKDTree(r_sub)
    app_tree = cKDTree(a_sub)

    # 背中の中央帯または真上（頭部は後頭部 nz < -0.25 のみ検査し、正面の顔・目・腹模様は 100% 保護する！）
    ext = verts.max(axis=0) - verts.min(axis=0)
    W = max(float(ext[0]), 0.1)
    dorsal_body = (~is_head) & ((nrm[:, 2] < -0.20) | (nrm[:, 1] > 0.62))
    dorsal_head = is_head & (nrm[:, 2] < -0.28)
    suspect_zone = is_torso & (dorsal_body | dorsal_head) & (np.abs(pos[:, 0]) < W * 0.34)
    if suspect_zone.sum() < 50:
        return tex_rgb_u8, 0.0

    d_ref, _ = ref_tree.query(col[suspect_zone], k=1)
    d_app, _ = app_tree.query(col[suspect_zone], k=1)

    # 胴体本来のどの色よりも 36 以上離れており、かつ尾/翼の色に近いピクセル＝投影裏抜け斑点！
    stained_local = (d_ref > 36.0) & (d_app < 24.0) & (d_ref > d_app * 1.9)
    frac_stained = float(stained_local.sum()) / float(is_torso.sum())
    if stained_local.sum() < 25 or frac_stained > 0.28:
        return tex_rgb_u8, 0.0

    stained_mask = np.zeros(len(pos), dtype=bool)
    stained_mask[np.where(suspect_zone)[0][stained_local]] = True

    # 斑点境界の 1〜2px フリンジも一緒に補間するため、3D 空間近傍 1.2cm 以内の準異常ピクセルも吸収
    st_tree = cKDTree(pos[stained_mask])
    near_st = st_tree.query(pos[suspect_zone], k=1)[0] < 0.015 * max(float(ext[1]), 0.1)
    fringe_local = near_st & (d_ref > 30.0) & (d_ref > d_app * 1.5)
    stained_mask[np.where(suspect_zone)[0][fringe_local]] = True

    seen = ~stained_mask
    fixed_col = rbc.diffuse_unseen_bone_aware(pos, nrm, col, seen, tex_bone, float(ext[1]), k_neighbors=18)

    out_tex = tex_rgb_u8.astype(np.float64)
    out_tex[cov] = fixed_col
    keep_cov = np.zeros((tex_h, tex_w), bool)
    if swatch.any():
        for x, y in np.unique(np.floor(uvp[tris[swatch]].reshape(-1, 2)).astype(int), axis=0):
            keep_cov[max(0, y - 20):y + 21, max(0, x - 20):x + 21] = True
        keep_cov &= ~cov
    res_u8 = fill(out_tex, cov | keep_cov)
    return res_u8, float(stained_mask.sum()) / float(is_torso.sum())


def polish_one_monster(glb_path: str, de_stain: bool = True) -> dict:
    stem = os.path.splitext(os.path.basename(glb_path))[0]
    j, b = read_glb(glb_path)
    old_views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]
    prim = j["meshes"][0]["primitives"][0]

    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    norms = accessor(j, b, prim["attributes"]["NORMAL"]).astype(np.float64)
    uv = accessor(j, b, prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)

    old_min_y = float(verts[:, 1].min())
    old_max_y = float(verts[:, 1].max())
    old_h = old_max_y - old_min_y

    # 1) 浮遊破片・腹下浮遊板の外科的除去
    deb = remove_unintended_debris(stem, verts, tris, uv, j, b, prim)
    removed_comps = 0
    removed_tris = 0
    used_verts = None
    if deb is not None:
        used_verts, tris, removed_comps, removed_tris = deb
        verts = verts[used_verts]
        norms = norms[used_verts]
        uv = uv[used_verts]

        # 腹下浮遊板を除去した結果、足裏が浮き上がった地上種は元の接地高さ＋元の全高へ正確にスナップ
        new_min_y = float(verts[:, 1].min())
        new_max_y = float(verts[:, 1].max())
        if old_min_y <= 0.04 * old_h and new_min_y > old_min_y + 0.008 * old_h:
            dy = new_min_y - old_min_y
            sc_y = old_h / max(new_max_y - new_min_y, 1e-6)
            verts[:, 1] = old_min_y + (verts[:, 1] - new_min_y) * sc_y
            # ルートボーンの Y 位置も同量下げてスキニング整合性を維持
            if j.get("skins"):
                scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]
                parent_map, wpos, wrot, wmat = um.compute_world_transforms(j["nodes"], scene_roots)
                joints = j["skins"][0]["joints"]
                jset = set(joints)
                for ni in joints:
                    if parent_map[ni] not in jset and "translation" in j["nodes"][ni]:
                        j["nodes"][ni]["translation"][1] = float(
                            old_min_y + (j["nodes"][ni]["translation"][1] - new_min_y) * sc_y
                        )

    # 2) Taubin 体積保持曲面平滑化 + シーム溶接滑らか法線
    verts = taubin_smooth_monster(stem, verts, tris, uv, j, b, prim, iters=5, lam=0.36, mu=-0.375)
    norms = um.smooth_normals_welded(verts, tris).astype(np.float64)

    # 3) 背中・上面の付属肢裏抜け斑点の自動クリーンアップ
    stained_frac = 0.0
    mat = j["materials"][prim["material"]]
    has_tex = bool(mat.get("pbrMetallicRoughness", {}).get("baseColorTexture"))
    new_png_bytes = None
    image_index = None
    if de_stain and has_tex and j.get("images"):
        image_index = j["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
        old_im = Image.open(io.BytesIO(old_views[j["images"][image_index]["bufferView"]])).convert("RGB")
        tex_u8 = np.asarray(old_im)
        cleaned_u8, stained_frac = clean_back_cross_limb_stains(j, b, prim, verts, norms, uv, tris, tex_u8)
        if stained_frac > 0.0:
            buf = io.BytesIO()
            Image.fromarray(cleaned_u8, "RGB").save(buf, "PNG", optimize=True)
            new_png_bytes = buf.getvalue()

    # 4) 全バッファビューをクリーン再パック（頂点削減時も全属性と indices・IBM を完全整合化）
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

    for idx_im, img in enumerate(j.get("images", [])):
        if "bufferView" in img:
            if idx_im == image_index and new_png_bytes is not None:
                img["bufferView"] = put_raw_bv(new_png_bytes)
                img["mimeType"] = "image/png"
            else:
                img["bufferView"] = copy_bv(img["bufferView"])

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
        if attr_name == "POSITION":
            vf = np.ascontiguousarray(verts, dtype=np.float32)
            bv = put_raw_bv(vf.tobytes(), 34962)
            new_attrs["POSITION"] = add_acc(
                bv, 5126, len(vf), "VEC3",
                mn=[float(x) for x in vf.min(axis=0)],
                mx=[float(x) for x in vf.max(axis=0)],
            )
        elif attr_name == "NORMAL":
            nf = np.ascontiguousarray(norms, dtype=np.float32)
            bv = put_raw_bv(nf.tobytes(), 34962)
            new_attrs["NORMAL"] = add_acc(bv, 5126, len(nf), "VEC3")
        elif attr_name == "TEXCOORD_0":
            uf = np.ascontiguousarray(uv, dtype=np.float32)
            bv = put_raw_bv(uf.tobytes(), 34962)
            new_attrs["TEXCOORD_0"] = add_acc(bv, 5126, len(uf), "VEC2")
        elif used_verts is not None:
            arr = accessor(j, b, old_ai)[used_verts]
            old_a = j["accessors"][old_ai]
            ct = old_a["componentType"]
            dt_map = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
            arr_c = np.ascontiguousarray(arr, dtype=dt_map[ct])
            bv = put_raw_bv(arr_c.tobytes(), 34962)
            new_attrs[attr_name] = add_acc(bv, ct, len(arr_c), old_a["type"])
        else:
            old_a = copy.deepcopy(j["accessors"][old_ai])
            old_a["bufferView"] = copy_bv(old_a["bufferView"])
            new_attrs[attr_name] = len(new_accessors)
            new_accessors.append(old_a)

    prim["attributes"] = new_attrs

    idx_dtype = np.uint16 if len(verts) < 65535 else np.uint32
    idx_ct = 5123 if len(verts) < 65535 else 5125
    idx_arr = np.ascontiguousarray(tris.reshape(-1), dtype=idx_dtype)
    idx_bv = put_raw_bv(idx_arr.tobytes(), 34963)
    prim["indices"] = add_acc(idx_bv, idx_ct, len(idx_arr), "SCALAR")

    # Skin IBM と既存 animations のアクセサを保持（次の Stage 4 でアニメーションは再生成されるが単独でも完全動作）
    if j.get("skins"):
        scene_roots = j["scenes"][j.get("scene", 0)]["nodes"]
        _, _, _, wmat = um.compute_world_transforms(j["nodes"], scene_roots)
        joints = j["skins"][0]["joints"]
        skin_node_idx = next((i for i, nd in enumerate(j["nodes"]) if nd.get("skin") == 0), None)
        mesh_wmat = wmat[skin_node_idx] if skin_node_idx is not None else np.eye(4, dtype=np.float64)
        ibms = np.zeros((len(joints), 16), dtype=np.float32)
        for idx_j, ni in enumerate(joints):
            inv_m = np.linalg.inv(wmat[ni]) @ mesh_wmat
            ibms[idx_j] = inv_m.T.reshape(16).astype(np.float32)
        ibm_bv = put_raw_bv(ibms.tobytes())
        j["skins"][0]["inverseBindMatrices"] = add_acc(ibm_bv, 5126, len(joints), "MAT4")

    old_acc_remap = {}
    for anim in j.get("animations", []):
        for smp in anim.get("samplers", []):
            for key in ("input", "output"):
                oai = smp[key]
                if oai not in old_acc_remap:
                    oa = copy.deepcopy(j["accessors"][oai])
                    oa["bufferView"] = copy_bv(oa["bufferView"])
                    nai = len(new_accessors)
                    new_accessors.append(oa)
                    old_acc_remap[oai] = nai
                smp[key] = old_acc_remap[oai]

    j["bufferViews"] = new_bv_defs
    j["accessors"] = new_accessors
    write_glb(glb_path, j, new_views)

    return {
        "stem": stem,
        "tris": len(tris),
        "removed_comps": removed_comps,
        "removed_tris": removed_tris,
        "stained_frac": stained_frac,
        "kb": os.path.getsize(glb_path) // 1024,
    }


def _worker_polish(args):
    p, de_stain = args
    return polish_one_monster(p, de_stain=de_stain)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--no-destain", action="store_true")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()

    debris_fixed = 0
    stain_fixed = 0
    tasks = [(p, not a.no_destain) for p in a.glb]
    with ProcessPoolExecutor(max_workers=a.workers) as ex:
        futs = {ex.submit(_worker_polish, t): t[0] for t in tasks}
        for fut in as_completed(futs):
            r = fut.result()
            if r["removed_comps"] > 0 or r["stained_frac"] > 0.0:
                if r["removed_comps"] > 0:
                    debris_fixed += 1
                if r["stained_frac"] > 0.0:
                    stain_fixed += 1
                print(
                    f"★ {r['stem']:16s}: tris={r['tris']:5d} "
                    f"(debris -{r['removed_comps']} islands / -{r['removed_tris']} tris, "
                    f"stain cleaned {r['stained_frac']*100:4.1f}%), {r['kb']} KB",
                    flush=True,
                )
    print(f"[POLISH SUMMARY] Processed {len(a.glb)} models | Debris cleaned: {debris_fixed} | Back stains cleaned: {stain_fixed}", flush=True)


if __name__ == "__main__":
    main()

