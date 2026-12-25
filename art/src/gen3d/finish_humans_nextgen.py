#!/usr/bin/env python3
"""
高頭身（5.3〜6.7 頭身）に刷新した全 13 人間キャラクターの次世代仕上げ・360°整合ベイクスクリプト v3:
  1) 外周 BFS + 閉じた背景ポケット除去による精密 3 視点分割（chr_antagonist_boss 等の指・コート間の白背景残り 100% 根絶）
  2) 頭部（肩より上 y > 0.75H）は歪みゼロの剛体投影＋瞳/顔面完全保護で、アニメ目・眉・眼鏡・帽子を原画どおり超高鮮明に再現
  3) 肩より下（腕・手先・脚）のみスキャンライン区間ワープを適用し、手先への袖色乗り移りをゼロ化
  4) 帽子天頂ドーム・ツバ上面のクリーン補間 ＆ 背面斜め鞄の左右整合補正
"""

import argparse
import io
import json
import os
import subprocess
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
GEN3D_DIR = os.path.dirname(os.path.abspath(__file__))
RIGS_DIR = os.path.join(GEN3D_DIR, "rigs")
WORK_DIR = os.environ.get("GEN3D_WORK", os.path.expanduser("~/gen3d"))

sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "gen3d"))
sys.path.insert(0, GEN3D_DIR)

from pad_textures import accessor, fill, read_glb, write_glb  # noqa: E402
import rebake as rb  # noqa: E402
import rebake_coherent as rbc  # noqa: E402
import upgrade_motion as um  # noqa: E402

HUMAN_SPECS = {
    "chr_trainer_boy":     {"height": 1.44, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_player":          {"height": 1.58, "tris": 7800, "hat_y": 0.895, "back_flip": "torso_bag"},
    "chr_healer":          {"height": 1.58, "tris": 7800, "hat_y": None,  "back_flip": "below_neck"},
    "chr_keeper":          {"height": 1.60, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_rival":           {"height": 1.62, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_trial_leader":    {"height": 1.68, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_shopkeeper":      {"height": 1.70, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_professor":       {"height": 1.70, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_sailor":          {"height": 1.74, "tris": 7800, "hat_y": 0.900, "back_flip": None},
    # P4 既存高頭身 4 体
    "chr_trial_ice":       {"height": 1.64, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_fisher":          {"height": 1.72, "tris": 7800, "hat_y": 0.890, "back_flip": None},
    "chr_hiker":           {"height": 1.75, "tris": 7800, "hat_y": None,  "back_flip": None},
    "chr_antagonist_boss": {"height": 1.74, "tris": 7800, "hat_y": None,  "back_flip": None},
}


def clean_blender_env():
    env = os.environ.copy()
    env.pop("VIRTUAL_ENV", None)
    env.pop("PYTHONPATH", None)
    env["PATH"] = "/usr/local/bin:/usr/bin:/bin"
    return env


def build_human_rig_json(cid: str, raw_glb: str) -> str:
    import trimesh

    spec = HUMAN_SPECS[cid]
    H = float(spec["height"])
    scene = trimesh.load(raw_glb, force="scene")
    meshes = list(scene.geometry.values()) if isinstance(scene, trimesh.Scene) else [scene]
    m = trimesh.util.concatenate(meshes)
    parts = m.split(only_watertight=False)
    if parts:
        mx_f = max(len(p.faces) for p in parts)
        keep = [p for p in parts if len(p.faces) >= max(30, int(mx_f * 0.02))]
        if keep:
            m = trimesh.util.concatenate(keep)

    v = np.asarray(m.vertices, dtype=np.float64)
    mn, mx = v.min(axis=0), v.max(axis=0)
    sc = H / max(float(mx[1] - mn[1]), 1e-6)
    low = v[v[:, 1] < mn[1] + (mx[1] - mn[1]) * 0.14]
    cx = float((low[:, 0].min() + low[:, 0].max()) * 0.5) if len(low) > 0 else float((mn[0] + mx[0]) * 0.5)
    cz = float((mn[2] + mx[2]) * 0.5)

    vg = np.empty_like(v)
    vg[:, 0] = (v[:, 0] - cx) * sc
    vg[:, 1] = (v[:, 1] - mn[1]) * sc
    vg[:, 2] = (v[:, 2] - cz) * sc

    yf = vg[:, 1] / H
    W = max(float(vg[:, 0].max() - vg[:, 0].min()), 0.35)

    def r3(a):
        return [round(float(a[0]), 4), round(float(a[1]), 4), round(float(a[2]), 4)]

    torso_m = (yf >= 0.46) & (yf <= 0.78) & (np.abs(vg[:, 0]) < W * 0.24)
    cz_torso = float(vg[torso_m, 2].mean()) if torso_m.sum() >= 12 else 0.0

    head_m = (yf >= 0.80) & (yf <= 0.97) & (np.abs(vg[:, 0]) < W * 0.25)
    cz_head = float(vg[head_m, 2].mean()) if head_m.sum() >= 12 else cz_torso

    arm_band = (yf >= 0.36) & (yf <= 0.79)
    armL = vg[arm_band & (vg[:, 0] > W * 0.17)]
    armR = vg[arm_band & (vg[:, 0] < -W * 0.17)]
    if len(armL) >= 20 and len(armR) >= 20:
        sh_y = H * 0.765
        sh_m_L = armL[armL[:, 1] > H * 0.68]
        sh_x = float(np.percentile(sh_m_L[:, 0], 25)) if len(sh_m_L) >= 8 else W * 0.19
        sh_x = max(0.095 * H, min(0.145 * H, sh_x))
        tip_L = armL[armL[:, 0] >= np.percentile(armL[:, 0], 88)]
        tip_R = armR[armR[:, 0] <= np.percentile(armR[:, 0], 12)]
        tx = 0.5 * (float(tip_L[:, 0].mean()) + float(-tip_R[:, 0].mean()))
        ty = 0.5 * (float(tip_L[:, 1].mean()) + float(tip_R[:, 1].mean()))
        tz = 0.5 * (float(tip_L[:, 2].mean()) + float(tip_R[:, 2].mean()))
    else:
        sh_x, sh_y = 0.115 * H, 0.765 * H
        tx, ty, tz = W * 0.45, 0.45 * H, cz_torso

    leg_band = (yf >= 0.04) & (yf <= 0.38)
    legL = vg[leg_band & (vg[:, 0] > 0.015)]
    legR = vg[leg_band & (vg[:, 0] < -0.015)]
    if len(legL) >= 20 and len(legR) >= 20:
        lx = 0.5 * (float(np.median(legL[:, 0])) + float(np.median(-legR[:, 0])))
        lx = max(0.048 * H, min(0.105 * H, lx))
        lz = 0.5 * (float(np.median(legL[:, 2])) + float(np.median(legR[:, 2])))
    else:
        lx, lz = 0.068 * H, cz_torso

    hip_y = 0.465 * H
    neck_y = 0.795 * H

    rig = {
        "height": H,
        "tris": int(spec["tris"]),
        "tex_size": 1024,
        "keep_min_frac": 0.02,
        "bones": [
            {"name": "body",  "head": r3([0.0, hip_y, cz_torso]), "tail": r3([0.0, neck_y - 0.015, cz_torso])},
            {"name": "head",  "parent": "body", "head": r3([0.0, neck_y, cz_head]), "tail": r3([0.0, H * 0.985, cz_head])},
            {"name": "arm_L", "parent": "body", "head": r3([sh_x, sh_y, cz_torso]), "tail": r3([tx, ty, tz])},
            {"name": "arm_R", "parent": "body", "head": r3([-sh_x, sh_y, cz_torso]), "tail": r3([-tx, ty, tz])},
            {"name": "leg_L", "parent": "body", "head": r3([lx, hip_y, lz]), "tail": r3([lx, 0.02 * H, lz + 0.01])},
            {"name": "leg_R", "parent": "body", "head": r3([-lx, hip_y, lz]), "tail": r3([-lx, 0.02 * H, lz + 0.01])},
        ],
        "sockets": {
            "overhead": r3([0.0, H + 0.08, 0.0]),
            "ground": [0.0, 0.0, 0.0],
        },
    }
    os.makedirs(RIGS_DIR, exist_ok=True)
    rig_path = os.path.join(RIGS_DIR, f"{cid}.json")
    with open(rig_path, "w", encoding="utf-8") as f:
        json.dump(rig, f, indent=2)
    print(f"[HUMAN-RIG] Wrote {rig_path} (H={H}m, sh=({sh_x:.3f},{sh_y:.3f}), hip_y={hip_y:.3f}, leg_x={lx:.3f})", flush=True)
    return rig_path


def split_views_pocket_free(path: str):
    """
    外周 BFS による精密前景抽出 + 指とコートの隙間などの「閉じた背景色ポケット」を確実に背景として抜く 3 視点分割。
    （従来の rb.split_views では binary_closing + binary_fill_holes で指とコートの間の白背景が前景化していた問題を解消）
    """
    im = Image.open(path).convert("RGB")
    rgb_u8 = np.asarray(im)
    a = rgb_u8.astype(np.int16)
    border = np.concatenate([a[0, :], a[-1, :], a[:, 0], a[:, -1]], axis=0)
    bg = np.median(border, axis=0)

    near_bg = np.abs(a - bg).max(axis=2) <= 22
    lbl_bg, _ = ndi.label(near_bg)
    edge_ids = np.unique(np.concatenate([lbl_bg[0, :], lbl_bg[-1, :], lbl_bg[:, 0], lbl_bg[:, -1]]))
    edge_ids = edge_ids[edge_ids > 0]
    fg = ~np.isin(lbl_bg, edge_ids)

    # 指とコートの隙間・鞄ストラップ下など、外周から閉じた背景色ポケット（|a - bg| <= 12）で暗い輪郭線に囲まれた穴を抜く
    pocket_cand = (np.abs(a - bg).max(axis=2) <= 12) & fg
    if pocket_cand.any():
        plbl, pn = ndi.label(pocket_cand)
        for k in range(1, pn + 1):
            comp = plbl == k
            cnt = int(comp.sum())
            if cnt >= 18:
                ring = ndi.binary_dilation(comp, iterations=3) & (~comp)
                if ring.any():
                    lum_r = (a[ring][:, 0] * 0.30 + a[ring][:, 1] * 0.59 + a[ring][:, 2] * 0.11).mean()
                    # 黒手袋・濃紺コート・暗色輪郭線に囲まれた白/灰ポケットのみ抜く（白衣内部の明るい領域は保護）
                    if lum_r < 128.0:
                        fg[comp] = False

    lab, n = ndi.label(fg)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:10] if sizes[i] > 0.0018 * fg.size]
    objs = ndi.find_objects(lab)
    boxes = sorted(((objs[k - 1], k) for k in keep), key=lambda b: -sizes[b[1] - 1])
    main = sorted(boxes[:3], key=lambda b: b[0][1].start)
    if len(main) < 3:
        raise ValueError(f"Failed to split 3 views from {path}")
    groups = [[b] for b in main]
    for b in boxes[3:]:
        cx = (b[0][1].start + b[0][1].stop) / 2.0
        j_idx = int(np.argmin([abs(cx - (m[0][1].start + m[0][1].stop) / 2.0) for m in main]))
        groups[j_idx].append(b)

    out = {}
    for tag, g in zip(("front", "left", "back"), groups):
        mask = np.isin(lab, [b[1] for b in g])
        ys, xs = np.where(mask)
        p = 6
        y0, y1 = max(0, int(ys.min()) - p), min(a.shape[0], int(ys.max()) + 1 + p)
        x0, x1 = max(0, int(xs.min()) - p), min(a.shape[1], int(xs.max()) + 1 + p)
        sub_rgb = rgb_u8[y0:y1, x0:x1].copy()
        sub_m = mask[y0:y1, x0:x1]

        # 外周 2px の背景アンチエイリアス混色を先に除去してから RGB を外側へ EDT 拡張（リサイズ時の白縁ゼロ化！）
        er2 = ndi.binary_erosion(sub_m, iterations=2)
        rim2 = sub_m & (~er2) & (np.abs(sub_rgb.astype(np.int16) - bg[None, None, :]).max(axis=2) <= 46)
        clean_m = sub_m & (~rim2)
        if clean_m.any() and (~clean_m).any():
            idx = ndi.distance_transform_edt(~clean_m, return_distances=False, return_indices=True)
            sub_rgb = sub_rgb[idx[0], idx[1]]

        up_sz = (sub_rgb.shape[1] * rb.UPSCALE, sub_rgb.shape[0] * rb.UPSCALE)
        rgb_up = Image.fromarray(sub_rgb).resize(up_sz, Image.LANCZOS).filter(
            ImageFilter.UnsharpMask(radius=2.2, percent=85, threshold=2)
        )
        al_up = Image.fromarray((clean_m.astype(np.uint8) * 255)).resize(up_sz, Image.BICUBIC)
        out[tag] = (np.asarray(rgb_up).astype(np.float32), np.asarray(al_up) > 127)
    return out


def taubin_smooth_welded(verts: np.ndarray, tris: np.ndarray, iters: int = 5, lam: float = 0.38, mu: float = -0.394) -> np.ndarray:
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
    min_y, max_y = float(u_verts[:, 1].min()), float(u_verts[:, 1].max())
    H = max(max_y - min_y, 0.1)
    foot_lock = (u_verts[:, 1] <= min_y + H * 0.012) | (u_verts[:, 1] >= max_y - H * 0.006)
    movable = (deg >= 3) & (~foot_lock)

    cur = u_verts.copy()
    src, dst = edges[:, 0], edges[:, 1]
    for _ in range(iters):
        for step in (lam, mu):
            nb_sum = np.zeros_like(cur)
            np.add.at(nb_sum, src, cur[dst])
            lap = nb_sum / np.maximum(deg[:, None], 1.0) - cur
            cur[movable] += step * lap[movable]

    return cur[inv]


def compute_anime_normals(verts: np.ndarray, tris: np.ndarray, j: dict, b: bytes, prim: dict, face_blend: float = 0.36) -> np.ndarray:
    norms = um.smooth_normals_welded(verts, tris).astype(np.float64)
    if "JOINTS_0" not in prim["attributes"] or not j.get("skins"):
        return norms.astype(np.float32)

    bone_names = [j["nodes"][ni].get("name", "") for ni in j["skins"][0]["joints"]]
    jn = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
    jw = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float64)

    head_cols = [idx for idx, nm in enumerate(bone_names) if nm in ("head", "neck")]
    if not head_cols:
        return norms.astype(np.float32)

    head_w = np.zeros(len(verts), dtype=np.float64)
    for hc in head_cols:
        head_w += (jw * (jn == hc)).sum(axis=1)

    h_mask = head_w > 0.45
    if h_mask.sum() < 30:
        return norms.astype(np.float32)

    h_pts = verts[h_mask]
    h_min, h_max = h_pts.min(axis=0), h_pts.max(axis=0)
    center = np.array([
        0.0,
        h_min[1] + (h_max[1] - h_min[1]) * 0.42,
        h_min[2] + (h_max[2] - h_min[2]) * 0.38,
    ], dtype=np.float64)

    sph = verts - center[None, :]
    sph[:, 1] *= 0.75
    sph /= np.linalg.norm(sph, axis=1, keepdims=True) + 1e-9

    front_k = np.clip((norms[:, 2] - 0.10) / 0.55, 0.0, 1.0)
    y_rel = np.clip((h_max[1] - verts[:, 1]) / max(h_max[1] - h_min[1], 1e-4), 0.0, 1.0)
    face_zone = np.clip((y_rel - 0.22) / 0.25, 0.0, 1.0)
    w = np.clip(head_w, 0.0, 1.0) * front_k * face_zone * face_blend

    blended = norms * (1.0 - w[:, None]) + sph * w[:, None]
    blended /= np.linalg.norm(blended, axis=1, keepdims=True) + 1e-9
    return blended.astype(np.float32)


def find_runs_1d(row_mask: np.ndarray, min_w: int = 7) -> list[tuple[int, int]]:
    padded = np.concatenate([[False], row_mask, [False]])
    diff = np.diff(padded.astype(np.int8))
    starts = np.where(diff == 1)[0]
    ends = np.where(diff == -1)[0]
    return [(int(s), int(e)) for s, e in zip(starts, ends) if (e - s) >= min_w]


def warp_limbs_below_shoulder(img_aligned: np.ndarray, al_aligned: np.ndarray, sil: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    頭部・顔・帽子（シルエット上端から 25% 以内）は一切 X ワープせず 100% 剛体アライメントを保つことで、
    帽子ツバ横幅差による目や顔の横圧縮を完全に防ぐ。
    肩より下（y_frac > 0.27：腕・手先・胴体・脚）のみ区間別 X ワープを行い、手先への袖色混入を防ぐ。
    """
    h, w = sil.shape
    sys_y = np.where(sil)[0]
    if len(sys_y) == 0:
        return img_aligned, al_aligned
    y_top, y_bot = int(sys_y.min()), int(sys_y.max())
    span_h = max(y_bot - y_top, 1)

    map_x = np.tile(np.arange(w, dtype=np.float32)[None, :], (h, 1))
    y_start = y_top + int(span_h * 0.26)

    for y in range(y_start, min(h, y_bot + 1)):
        # 肩口（0.26..0.32）は滑らかにブレンド開始
        blend = min(1.0, (y - y_start) / max(1.0, span_h * 0.05))
        r3 = find_runs_1d(sil[y], min_w=6)
        r2 = find_runs_1d(al_aligned[y], min_w=6)
        if not r3 or not r2:
            continue

        if len(r3) == len(r2):
            pairs = list(zip(r3, r2))
        else:
            pairs = [((r3[0][0], r3[-1][1]), (r2[0][0], r2[-1][1]))]

        row_x = map_x[y].copy()
        base_x = np.arange(w, dtype=np.float32)
        for (a3, b3), (a2, b2) in pairs:
            w3 = max(b3 - a3, 1)
            w2 = max(b2 - a2, 1)
            c3, c2 = 0.5 * (a3 + b3), 0.5 * (a2 + b2)
            if abs(c3 - c2) > max(58.0, w * 0.11):
                continue
            pad = min(2.0, w2 * 0.11)
            a2_in, b2_in = a2 + pad, b2 - pad
            xs = np.arange(max(0, a3 - 2), min(w, b3 + 3), dtype=np.float32)
            t = np.clip((xs - a3) / float(w3), 0.0, 1.0)
            target_x = a2_in + t * (b2_in - a2_in)
            xi = xs.astype(int)
            row_x[xi] = base_x[xi] * (1.0 - blend) + target_x * blend
        map_x[y] = row_x

    map_x = ndi.gaussian_filter(map_x, sigma=(2.0, 0.8))
    # 頭部領域は完全に恒等写像に固定（1 ピクセルのボケも許さない！）
    id_x = np.tile(np.arange(w, dtype=np.float32)[None, :], (y_start, 1))
    map_x[:y_start] = id_x

    yy = np.tile(np.arange(h, dtype=np.float32)[:, None], (1, w))
    warped_img = np.stack([
        ndi.map_coordinates(img_aligned[..., c], [yy, map_x], order=1, mode="nearest")
        for c in range(3)
    ], axis=-1)
    warped_al = ndi.map_coordinates(al_aligned.astype(np.float32), [yy, map_x], order=1, cval=0.0) > 0.5
    return warped_img, warped_al


def fix_back_view_chirality(rgb: np.ndarray, al: np.ndarray, mode: str) -> tuple[np.ndarray, np.ndarray]:
    """背面図で斜めがけ鞄・巻物地図が反対の腰に描かれたケースを補正。"""
    if not mode:
        return rgb, al
    ys, xs = np.where(al)
    if len(ys) == 0:
        return rgb, al
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    W_px = max(x1 - x0, 1)
    cx2 = x0 + x1
    mid = cx2 // 2
    H_px = max(y1 - y0, 1)
    out_rgb = rgb.copy()
    out_al = al.copy()

    y_start = y0 + int(H_px * (0.23 if mode == "below_neck" else 0.19))
    src_x = np.clip(cx2 - 1 - np.arange(rgb.shape[1]), 0, rgb.shape[1] - 1)
    for y in range(y_start, y1):
        out_rgb[y] = rgb[y, src_x]
        out_al[y] = al[y, src_x]

    if mode == "torso_bag":
        # 上着の紺色代表値を背中中央上部から取得
        j_y0, j_y1 = y0 + int(H_px * 0.22), y0 + int(H_px * 0.36)
        j_x0, j_x1 = max(0, mid - int(W_px * 0.12)), min(rgb.shape[1], mid + int(W_px * 0.12))
        j_patch = rgb[j_y0:j_y1, j_x0:j_x1]
        j_mask = al[j_y0:j_y1, j_x0:j_x1]
        if j_mask.any():
            lum_p = j_patch[j_mask] @ np.array([0.299, 0.587, 0.114])
            dark_p = j_patch[j_mask][lum_p <= np.percentile(lum_p, 60)]
            navy_col = np.median(dark_p if len(dark_p) > 0 else j_patch[j_mask], axis=0)
        else:
            navy_col = np.array([47.0, 53.0, 80.0], dtype=np.float32)

        ay0, ay1 = y0 + int(H_px * 0.21), y0 + int(H_px * 0.38)
        rx_cut = mid + int(W_px * 0.18)
        # 1) 右袖（反転後に元の左腕章が移った側: x >= rx_cut）の明色腕章を綺麗な紺色上着へ塗戻す
        right_zone = np.zeros_like(out_al)
        right_zone[ay0:ay1, rx_cut:] = True
        out_lum = out_rgb @ np.array([0.299, 0.587, 0.114])
        erase_band = right_zone & out_al & (out_lum > float(navy_col @ np.array([0.299, 0.587, 0.114])) + 28.0)
        erase_band = ndi.binary_dilation(erase_band, iterations=3) & right_zone & out_al
        out_rgb[erase_band] = navy_col

        # 2) 左袖（x <= mid - 0.20*W）に元の白い腕章を復元する
        lx_cut = mid - int(W_px * 0.20)
        left_zone = np.zeros_like(al)
        left_zone[ay0:ay1, :lx_cut] = True
        orig_lum = rgb @ np.array([0.299, 0.587, 0.114])
        orig_band = left_zone & al & (orig_lum > float(navy_col @ np.array([0.299, 0.587, 0.114])) + 32.0)
        orig_band = ndi.binary_dilation(orig_band, iterations=2) & left_zone & al & out_al
        out_rgb[orig_band] = rgb[orig_band]

        # 3) 背景外側へクリーン RGB を再 EDT 拡張して袖外周の色滲みをゼロにする
        er1 = ndi.binary_erosion(out_al, iterations=2)
        if er1.any() and (~er1).any():
            idx = ndi.distance_transform_edt(~er1, return_distances=False, return_indices=True)
            out_rgb = np.where(er1[..., None], out_rgb, out_rgb[idx[0], idx[1]])

    return out_rgb, out_al


def prepare_human_view_crisp(rgb, alpha, cam, verts, tris, k, origin, size, is_front_view: bool):
    w, h = size
    u = np.array(cam["u"], np.float64)
    d = np.array(cam["d"], np.float64)
    xy = np.stack([(verts @ u - origin[0]) * k + rb.MARGIN, (origin[1] - verts[:, 1]) * k + rb.MARGIN], 1)
    depth = verts @ d
    tid, bary, zb = rb.raster(xy, tris, w, h, z=depth)
    sil = np.isfinite(zb)
    ys, xs = np.where(alpha)
    s0 = (np.where(sil)[0].max() - np.where(sil)[0].min() + 1) / (ys.max() - ys.min() + 1)
    iou, s, tx, ty = rb.best_fit(sil, alpha, s0)
    yy, xx = np.mgrid[0:h, 0:w]
    coords = [(yy + 0.5 - ty) / s - 0.5, (xx + 0.5 - tx) / s - 0.5]
    img = np.stack([ndi.map_coordinates(rgb[..., c], coords, order=1, mode="nearest") for c in range(3)], -1)
    al = ndi.map_coordinates(alpha.astype(np.float32), coords, order=1, cval=0) > 0.5

    # 肩より下の腕・手先・脚のみ区間 X ワープ（頭部・目は無歪み！）
    img, al = warp_limbs_below_shoulder(img, al, sil)

    sys_y = np.where(sil)[0]
    y_top, y_bot = int(sys_y.min()), int(sys_y.max())
    hpx = max(1, y_bot - y_top)
    lum = img @ np.array([0.299, 0.587, 0.114], np.float32)
    r = max(5, int(hpx * 0.015))
    closed = ndi.grey_closing(lum, size=(r, r))
    line = ((closed - lum) > 36) & al
    line = ndi.binary_dilation(line, iterations=1)

    zf = np.where(sil, zb, zb[sil].min() - 1.0)
    step = (ndi.maximum_filter(zf, 3) - ndi.minimum_filter(zf, 3)) > 0.042 * hpx / k
    near_step = ndi.binary_dilation(step, iterations=max(2, int(hpx * 0.014)))
    ring = al & ~ndi.binary_erosion(al, iterations=max(4, int(hpx * 0.017)))

    # ボーン分割状態（head / neck）に一切依存せず、正面図の頭部領域（上端〜26%H、外周 5px より内側）を 100% 無傷保護！
    face_protect = np.zeros((h, w), bool)
    if is_front_view:
        inner_safe = ndi.binary_erosion(al, iterations=max(5, int(hpx * 0.018)))
        head_rows = (yy >= y_top) & (yy <= y_top + int(hpx * 0.26))
        face_protect = inner_safe & head_rows

    bad = (~al | ring | (line & near_step)) & (~face_protect)
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    img = img[idx[0], idx[1]]

    in_dist = ndi.distance_transform_edt(al & ~ring)
    out_dist = ndi.distance_transform_edt(~al)
    conf = np.clip(1.0 - out_dist / (0.04 * hpx), 0.02, 1.0).astype(np.float32)
    edge_soft = np.clip(in_dist / max(2.0, 0.008 * hpx), 0.25, 1.0).astype(np.float32)
    conf = conf * edge_soft
    return {"img": img, "zb": ndi.maximum_filter(zb, 5), "conf": conf, "u": u, "d": d, "iou": iou}


def rebake_human_halo_free(glb_path: str, art_path: str, hat_y=None, back_flip=None, smooth_mesh: bool = True):
    j, b = read_glb(glb_path)
    views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]
    prim = j["meshes"][0]["primitives"][0]

    verts = accessor(j, b, prim["attributes"]["POSITION"]).astype(np.float64)
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)

    if smooth_mesh:
        verts = taubin_smooth_welded(verts, tris, iters=5, lam=0.38, mu=-0.394)
    norms_smooth = compute_anime_normals(verts, tris, j, b, prim, face_blend=0.38)

    pos_ai = prim["attributes"]["POSITION"]
    nrm_ai = prim["attributes"]["NORMAL"]
    v_f32 = np.ascontiguousarray(verts, dtype=np.float32)
    n_f32 = np.ascontiguousarray(norms_smooth, dtype=np.float32)

    pos_bv = len(views)
    views.append(v_f32.tobytes())
    j["bufferViews"].append({"buffer": 0, "byteLength": len(v_f32.tobytes()), "target": 34962})
    j["accessors"][pos_ai]["bufferView"] = pos_bv
    j["accessors"][pos_ai]["byteOffset"] = 0
    j["accessors"][pos_ai]["min"] = [float(x) for x in v_f32.min(axis=0)]
    j["accessors"][pos_ai]["max"] = [float(x) for x in v_f32.max(axis=0)]

    nrm_bv = len(views)
    views.append(n_f32.tobytes())
    j["bufferViews"].append({"buffer": 0, "byteLength": len(n_f32.tobytes()), "target": 34962})
    j["accessors"][nrm_ai]["bufferView"] = nrm_bv
    j["accessors"][nrm_ai]["byteOffset"] = 0

    norms = norms_smooth.astype(np.float64)

    uv = accessor(j, b, prim["attributes"]["TEXCOORD_0"])
    mat = j["materials"][prim["material"]]
    image_index = j["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    old = Image.open(io.BytesIO(views[j["images"][image_index]["bufferView"]]))
    tex_w, tex_h = old.size

    uvp = uv * [tex_w, tex_h]
    tid, bary, _ = rb.raster(uvp, tris, tex_w, tex_h, pad=0.02)
    cov = tid >= 0
    tt = tris[tid[cov]]
    wgt = bary[cov].astype(np.float64)
    pos = np.einsum("nk,nkc->nc", wgt, verts[tt])
    nrm = np.einsum("nk,nkc->nc", wgt, norms[tt])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9

    tex_bone, _, _, _, _ = rbc.compute_bone_groups(j, b, prim, tris, tid, cov, wgt)

    cleaned_art = split_views_pocket_free(art_path)
    if back_flip:
        b_rgb, b_al = cleaned_art["back"]
        cleaned_art["back"] = fix_back_view_chirality(b_rgb, b_al, back_flip)

    ext = verts.max(axis=0) - verts.min(axis=0)
    k = rb.CANVAS / max(ext[1], ext[0], ext[2])
    eps = 0.018 * ext[1]

    acc = np.zeros((len(pos), 3), np.float64)
    wsum = np.zeros(len(pos), np.float64)
    seen = np.zeros(len(pos), bool)

    for name in ("front", "back"):
        cam = rb.VIEWS[name]
        u = np.array(cam["u"], np.float64)
        origin = ((verts @ u).min(), verts[:, 1].max())
        size = (int(((verts @ u).max() - origin[0]) * k) + rb.MARGIN * 2 + 1, int(ext[1] * k) + rb.MARGIN * 2 + 1)
        rgb_v, alpha_v = cleaned_art[cam["img"]]
        v = prepare_human_view_crisp(rgb_v, alpha_v, cam, verts, tris, k, origin, size, is_front_view=(name == "front"))

        x = (pos @ u - origin[0]) * k + rb.MARGIN
        y = (origin[1] - pos[:, 1]) * k + rb.MARGIN
        xi = np.clip(x.astype(int), 0, size[0] - 1)
        yi = np.clip(y.astype(int), 0, size[1] - 1)
        facing = nrm @ v["d"]
        vis = (pos @ v["d"]) >= v["zb"][yi, xi] - eps
        conf = v["conf"][yi, xi]

        q = np.where(vis, np.clip((facing - 0.18) / 0.22, 0.0, 1.0), 0.0) * conf
        wv = (np.maximum(facing, 0.0) ** 3 * q + 1e-12) ** 2
        seen |= q > 0.35
        acc += rb.bilinear(v["img"], x, y) * wv[:, None]
        wsum += wv

    col = acc / np.maximum(wsum, 1e-12)[:, None]

    # 帽子の上面ドーム・ツバ上面クリーン化（Back-Top カメラ視点での天頂茶斑点を 100% 解消）
    if hat_y is not None:
        min_y = float(verts[:, 1].min())
        H = float(ext[1])
        hat_cut = min_y + H * hat_y
        hat_region = pos[:, 1] >= hat_cut
        hat_seen = hat_region & seen
        if hat_seen.sum() >= 30:
            lum_h = col[hat_seen] @ np.array([0.299, 0.587, 0.114])
            bright_h = col[hat_seen][lum_h >= np.percentile(lum_h, 65)]
            if len(bright_h) >= 10:
                crown_col = np.median(bright_h, axis=0)
                # 天頂ドーム（hat_y + 0.045H より上＝リボン帯より上の純クラウン）は観測・未観測を問わず暗色斑点を一掃！
                upper_dome = (pos[:, 1] >= min_y + H * (hat_y + 0.048))
                is_front_emblem = (pos[:, 2] > 0.035 * H) & (np.abs(pos[:, 0]) < 0.085 * H)
                cur_lum = col @ np.array([0.299, 0.587, 0.114])
                dome_stain = upper_dome & (~is_front_emblem) & ((~seen) | (cur_lum < float(np.percentile(lum_h, 65)) * 0.80))
                col[dome_stain] = crown_col
                seen[dome_stain] = True

                brim_flat = hat_region & (np.abs(nrm[:, 1]) > 0.48) & (~is_front_emblem)
                brim_stain = brim_flat & (cur_lum < float(np.percentile(lum_h, 65)) * 0.78)
                col[brim_stain] = crown_col
                seen[brim_stain] = True

    col = rbc.diffuse_unseen_bone_aware(pos, nrm, col, seen, tex_bone, ext[1], k_neighbors=16)

    tex = np.asarray(old.convert("RGB")).astype(np.float64)
    tex[cov] = col
    out_img = fill(tex, cov)
    buf = io.BytesIO()
    Image.fromarray(out_img, "RGB").save(buf, "PNG", optimize=True)
    views[j["images"][image_index]["bufferView"]] = buf.getvalue()
    j["images"][image_index]["mimeType"] = "image/png"
    write_glb(glb_path, j, views)
    print(f"[HUMAN-REBAKE-v3] {os.path.basename(glb_path)}: pocket-free + undistorted crisp face + spotless hat ({os.path.getsize(glb_path)//1024} KB)", flush=True)


def finish_one_human(cid: str, polish_only: bool = False):
    spec = HUMAN_SPECS[cid]
    out_glb = os.path.join(REPO_ROOT, "public", "models", "character", f"{cid}.glb")
    art_png = os.path.join(REPO_ROOT, "art", "concept", cid, f"{cid}_turnaround.png")
    cmp_png = os.path.join(REPO_ROOT, "art", "concept", cid, f"{cid}_compare.png")

    if not polish_only:
        raw_glb = os.path.join(WORK_DIR, "out", f"{cid}_raw.glb")
        if not os.path.exists(raw_glb):
            raise FileNotFoundError(f"Missing raw mesh: {raw_glb}")
        build_human_rig_json(cid, raw_glb)
        subprocess.run(
            [
                "blender", "--background", "--python",
                os.path.join(GEN3D_DIR, "finish_highdef.py"), "--",
                f"out/{cid}_raw.glb", cid, str(spec["height"]), str(spec["tris"]), out_glb,
            ],
            cwd=WORK_DIR, env=clean_blender_env(), check=True,
        )

    rebake_human_halo_free(
        out_glb, art_png,
        hat_y=spec["hat_y"], back_flip=spec["back_flip"],
        smooth_mesh=not polish_only,
    )
    return out_glb, art_png, cmp_png


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", nargs="+", default=list(HUMAN_SPECS.keys()))
    ap.add_argument("--polish-only", action="store_true")
    ap.add_argument("--render-compare", action="store_true")
    a = ap.parse_args()

    for cid in a.ids:
        is_p4_existing = cid in ("chr_trial_ice", "chr_fisher", "chr_hiker", "chr_antagonist_boss")
        out_glb, art_png, cmp_png = finish_one_human(cid, polish_only=(a.polish_only or is_p4_existing))
        if a.render_compare:
            subprocess.run(
                [
                    "blender", "--background", "--python",
                    os.path.join(GEN3D_DIR, "render_compare_gen3d.py"), "--",
                    out_glb, art_png, cmp_png, cid,
                ],
                cwd=REPO_ROOT, env=clean_blender_env(), check=True,
            )


if __name__ == "__main__":
    main()
