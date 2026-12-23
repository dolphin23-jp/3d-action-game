#!/usr/bin/env python3
"""
斜め（3/4）視点での「目の重複」「顔・模様のズレ」「輪郭線の回り込み」を防ぐための、
360°破綻ゼロ優先テクスチャ再ベイクツール（art/src/gen3d/ 配下専用）。

tools/gen3d/rebake.py の 3 面図同時ブレンドでは、正面図(+Z)の目と側面図(±X)の横顔の目が
頬・こめかみ・側面で二重に出る問題があった。本スクリプトでは体型ごとに投影ソースを厳格に
一本化し、見えない狭い側面帯は「ボーン別 3D 表面拡散補間」で自然に埋めることで、
3面図の機械的な再現よりも「3D 全体として破綻なく美しいこと」を優先する。

モード:
  - front_back (既定):
      人型 NPC・二足・丸型・円筒型・キノコ・提灯・釣鐘・壺・クラゲ・ゴーレム向け。
      正面(+Z)と背面(-Z)のみ投影し、側面図(±X)は一切投影しない。
      狭い側面境界はボーン単位の 3D kNN 拡散補間で肌・髪・布・金属を滑らかにつなぐ。
  - body_side_head_fb:
      正面顔／仮面を持つ四足（kageegitsune 等）向け。
      頭部ボーン領域は正面＋背面のみ（側面投影ゼロ）、胴・脚・尾は 4 方向投影。
  - quadruped_side_eye:
      側面寄りに目がある長吻四足・東洋龍（ginsetsu, enzan, unryu 等）向け。
      頭部側面は側面図(±X)に一本化し、正面図(+Z)は鼻筋・額の中央帯のみに制限して二重目を防ぐ。

使い方:
  python3 art/src/gen3d/rebake_coherent.py --mode front_back public/models/character/chr_keeper.glb
  python3 art/src/gen3d/rebake_coherent.py --mode body_side_head_fb --out /tmp/out public/models/monster/kageegitsune.glb
"""

import argparse
import io
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "art"))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools", "gen3d"))

from pad_textures import accessor, fill, read_glb, write_glb  # noqa: E402
import rebake as rb  # noqa: E402


def prepare_view_clean(rgb, alpha, cam, verts, tris, k, origin, size, face_w, keep_lines, ring_frac=0.018):
    """rebake.prepare_view と同等の位置合わせに加え、ふちの輪郭線浸食をやや強めて側面滲みを防ぐ。"""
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

    hpx = max(1, np.where(sil)[0].max() - np.where(sil)[0].min())
    lum = img @ np.array([0.299, 0.587, 0.114], np.float32)
    r = max(5, int(hpx * 0.022))
    closed = ndi.grey_closing(lum, size=(r, r))
    line = ((closed - lum) > 34) & al
    line = ndi.binary_dilation(line, iterations=2)

    zf = np.where(sil, zb, zb[sil].min() - 1.0)
    step = (ndi.maximum_filter(zf, 3) - ndi.minimum_filter(zf, 3)) > 0.032 * hpx / k
    near_step = ndi.binary_dilation(step, iterations=max(3, int(hpx * 0.022)))
    ring = al & ~ndi.binary_erosion(al, iterations=max(4, int(hpx * ring_frac)))

    face = np.zeros((h, w), bool)
    if face_w is not None:
        hit = tid >= 0
        face[hit] = (bary[hit] * face_w[tris[tid[hit]]]).sum(axis=1) > 0.5
        face = ndi.binary_erosion(face, iterations=max(2, int(hpx * 0.008)))

    bad = ~al | ring | (line & near_step) if keep_lines else ~al | ring | (line & (near_step | ~face))
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    img = img[idx[0], idx[1]]

    # 輪郭ふちの極端な端は信頼度を落として側面帯への線滲みを防ぐ
    in_dist = ndi.distance_transform_edt(al & ~ring)
    out_dist = ndi.distance_transform_edt(~al)
    conf = np.clip(1.0 - out_dist / (0.04 * hpx), 0.02, 1.0).astype(np.float32)
    edge_soft = np.clip(in_dist / max(2.0, 0.008 * hpx), 0.25, 1.0).astype(np.float32)
    conf = conf * edge_soft
    return {"img": img, "zb": ndi.maximum_filter(zb, 5), "conf": conf, "u": u, "d": d, "iou": iou}


def compute_bone_groups(j, b, prim, tris, tid, cov, wgt):
    """各テクセルの主要ボーン番号と head ウェイトを返す（ボーン別拡散補間用）。"""
    n_verts = accessor(j, b, prim["attributes"]["POSITION"]).shape[0]
    head_w = np.zeros(n_verts, np.float32)
    has_head = False
    vert_bone = np.zeros(n_verts, np.int32)
    bone_names = []

    if "JOINTS_0" in prim["attributes"] and j.get("skins"):
        bone_names = [j["nodes"][n].get("name", "") for n in j["skins"][0]["joints"]]
        jn = accessor(j, b, prim["attributes"]["JOINTS_0"]).astype(np.int32)
        jw = accessor(j, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float32)
        best_slot = np.argmax(jw, axis=1)
        vert_bone = jn[np.arange(n_verts), best_slot]
        # head または head の子（crest, crown_fx, antler_*, hat, crystal_crown 等）を頭部系とみなす
        head_set = set()
        for idx, nm in enumerate(bone_names):
            if nm in ("head", "crest", "crown_fx", "hat", "crystal_crown", "antler_L", "antler_R"):
                head_set.add(idx)
        if head_set:
            has_head = True
            for h_idx in head_set:
                head_w += (jw * (jn == h_idx)).sum(axis=1)

    tt = tris[tid[cov]]
    tex_head_w = np.einsum("nk,nk->n", wgt, head_w[tt]) if has_head else np.zeros(len(tt), np.float32)
    # テクセルの主要ボーン：重心最大の頂点の主要ボーン
    dom_v = tt[np.arange(len(tt)), np.argmax(wgt, axis=1)]
    tex_bone = vert_bone[dom_v]
    return tex_bone, tex_head_w, head_w, has_head, bone_names


def diffuse_unseen_bone_aware(pos, nrm, col, seen, tex_bone, ext_y, k_neighbors=14):
    """
    どの投影図からも直接塗られなかった面（側面帯や腕裏など）を、
    同じボーン領域内の近傍可視ピクセルから 3D 表面距離＋法線類似度で滑らかに補間する。
    """
    if not (~seen).any() or not seen.any():
        return col

    out = col.copy()
    # 暗い輪郭線や極端な黒目ピクセルが側面帯に引っ張られにくいよう、
    # 法線が極端に正面を向いたエッジだけからでなく境界全体を滑らかに混ぜる
    unique_bones = np.unique(tex_bone[~seen])
    global_src_pos = pos[seen]
    global_src_col = col[seen]
    if len(global_src_pos) > 220000:
        pick = np.linspace(0, len(global_src_pos) - 1, 220000).astype(int)
        global_src_pos = global_src_pos[pick]
        global_src_col = global_src_col[pick]
    global_tree = None

    for bid in unique_bones:
        dst_mask = (~seen) & (tex_bone == bid)
        src_mask = seen & (tex_bone == bid)
        if src_mask.sum() >= 32:
            sp = pos[src_mask]
            sc = col[src_mask]
            if len(sp) > 160000:
                pick = np.linspace(0, len(sp) - 1, 160000).astype(int)
                sp, sc = sp[pick], sc[pick]
            tree = cKDTree(sp)
            kk = min(k_neighbors, len(sp))
            dist, near = tree.query(pos[dst_mask], k=kk)
            if kk == 1:
                dist = dist[:, None]
                near = near[:, None]
            # 滑らかな逆距離重み（側面で段差が出ないよう広めの半径で平滑化）
            wn = 1.0 / (dist + 0.012 * ext_y) ** 2.2
            out[dst_mask] = (sc[near] * wn[..., None]).sum(axis=1) / wn.sum(axis=1, keepdims=True)
        else:
            if global_tree is None:
                global_tree = cKDTree(global_src_pos)
            kk = min(k_neighbors, len(global_src_pos))
            dist, near = global_tree.query(pos[dst_mask], k=kk)
            wn = 1.0 / (dist + 0.012 * ext_y) ** 2.2
            out[dst_mask] = (global_src_col[near] * wn[..., None]).sum(axis=1) / wn.sum(axis=1, keepdims=True)
    return out


def rebake_coherent(glb_path, art_path, out_path, mode="front_back", lines="auto",
                    front_min_nz=0.18, back_min_nz=0.18, head_side_suppress=True,
                    clean_dark_rear_z=None, dark_fill_rgb=(38, 38, 46)):
    j, b = read_glb(glb_path)
    views = [bytes(b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]) for v in j["bufferViews"]]
    prim = j["meshes"][0]["primitives"][0]
    if len(j["meshes"]) != 1 or len(j["meshes"][0]["primitives"]) != 1:
        raise ValueError("メッシュが 1 つのモデルだけ扱える")

    verts = accessor(j, b, prim["attributes"]["POSITION"])
    norms = accessor(j, b, prim["attributes"]["NORMAL"])
    uv = accessor(j, b, prim["attributes"]["TEXCOORD_0"])
    tris = accessor(j, b, prim["indices"]).astype(np.int64).reshape(-1, 3)
    mat = j["materials"][prim["material"]]
    image_index = j["textures"][mat["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
    old = Image.open(io.BytesIO(views[j["images"][image_index]["bufferView"]]))
    tex_w, tex_h = old.size

    # 色見本三角形（コード造形パーツ）の保護
    uvp = uv * [tex_w, tex_h]
    e1, e2 = uvp[tris[:, 1]] - uvp[tris[:, 0]], uvp[tris[:, 2]] - uvp[tris[:, 0]]
    uv_area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    area = np.linalg.norm(np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]]), axis=1) / 2
    density = uv_area / np.maximum(area, 1e-12)
    swatch = density < 0.05 * np.median(density)
    all_tris = tris

    tris = tris[~swatch]
    tid, bary, _ = rb.raster(uvp, tris, tex_w, tex_h, pad=0.02)
    cov = tid >= 0
    keep_cov = np.zeros((tex_h, tex_w), bool)
    for x, y in np.unique(np.floor(uvp[all_tris[swatch]].reshape(-1, 2)).astype(int), axis=0):
        keep_cov[max(0, y - 20):y + 21, max(0, x - 20):x + 21] = True
    keep_cov &= ~cov

    tt = tris[tid[cov]]
    wgt = bary[cov].astype(np.float64)
    pos = np.einsum("nk,nkc->nc", wgt, verts[tt])
    nrm = np.einsum("nk,nkc->nc", wgt, norms[tt])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9

    fn = np.cross(verts[tris[:, 1]] - verts[tris[:, 0]], verts[tris[:, 2]] - verts[tris[:, 0]])
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    fnt = fn[tid[cov]]
    off = (nrm * fnt).sum(axis=1) < 0.5
    nrm[off] = fnt[off]

    tex_bone, tex_head_w, vert_head_w, has_head, _ = compute_bone_groups(j, b, prim, tris, tid, cov, wgt)

    art = rb.split_views(art_path)
    ldens = float(np.mean([rb.line_density(*art[t]) for t in ("front", "left", "back")]))
    keep_lines = lines == "keep" or (lines == "auto" and ldens > rb.LINE_HEAVY)

    ext = verts.max(axis=0) - verts.min(axis=0)
    k = rb.CANVAS / max(ext[1], ext[0], ext[2])
    eps = 0.02 * ext[1]

    if mode == "front_back":
        active_views = ("front", "back")
    elif mode in ("body_side_head_fb", "quadruped_side_eye"):
        active_views = ("front", "back", "left", "right")
    else:
        raise ValueError(f"Unknown mode: {mode}")

    acc = np.zeros((len(pos), 3), np.float64)
    wsum = np.zeros(len(pos), np.float64)
    seen = np.zeros(len(pos), bool)
    info = []

    for name in active_views:
        cam = rb.VIEWS[name]
        u = np.array(cam["u"], np.float64)
        origin = ((verts @ u).min(), verts[:, 1].max())
        size = (int(((verts @ u).max() - origin[0]) * k) + rb.MARGIN * 2 + 1, int(ext[1] * k) + rb.MARGIN * 2 + 1)
        rgb, alpha = art[cam["img"]]
        fw = vert_head_w if (name == "front" and has_head) else (np.ones(len(verts)) if name == "front" else None)
        v = prepare_view_clean(rgb, alpha, cam, verts, all_tris, k, origin, size, fw, keep_lines)
        info.append(f"{name} {v['iou']:.2f}")

        x = (pos @ u - origin[0]) * k + rb.MARGIN
        y = (origin[1] - pos[:, 1]) * k + rb.MARGIN
        xi = np.clip(x.astype(int), 0, size[0] - 1)
        yi = np.clip(y.astype(int), 0, size[1] - 1)
        facing = nrm @ v["d"]
        vis = (pos @ v["d"]) >= v["zb"][yi, xi] - eps
        conf = v["conf"][yi, xi]

        if mode == "front_back":
            thr = front_min_nz if name == "front" else back_min_nz
            # 正面・背面とも斜め 75°〜79° 付近まで破綻なく滑らかにカバーし、
            # 側面図を一切混ぜないため「目の重複」が構造的に発生しない
            q = np.where(vis, np.clip((facing - thr) / 0.22, 0.0, 1.0), 0.0) * conf
            wv = (np.maximum(facing, 0.0) ** 3 * q + 1e-12) ** 2
            seen |= q > 0.35

        elif mode == "body_side_head_fb":
            is_head = tex_head_w > 0.20 if has_head else np.zeros(len(pos), bool)
            if name in ("left", "right"):
                # 頭部では側面図の重みを完全に 0 にして正面仮面／目の二重化を根絶
                q = np.where(vis & (~is_head), np.clip((facing - 0.32) / 0.25, 0.0, 1.0), 0.0) * conf
                wv = (np.maximum(facing, 0.0) ** 4 * cam["pri"] * q + 1e-12) ** 2
                seen |= q > 0.45
            else:
                thr = front_min_nz if name == "front" else back_min_nz
                # 頭部は正面・背面のみで広く覆い、胴体も正面・背面は通常重み
                eff_thr = np.where(is_head, thr, 0.32)
                q = np.where(vis, np.clip((facing - eff_thr) / 0.22, 0.0, 1.0), 0.0) * conf
                pri = np.where(is_head, 6.0, cam["pri"])
                wv = (np.maximum(facing, 0.0) ** 3 * pri * q + 1e-12) ** 2
                seen |= np.where(is_head, q > 0.35, q > 0.45)

        elif mode == "quadruped_side_eye":
            is_head = tex_head_w > 0.20 if has_head else np.zeros(len(pos), bool)
            if name == "front":
                # 側面目の長吻四足：頭部の正面図は鼻筋・額の狭い中央帯(|nx|<0.35, nz>0.68)だけに制限し、
                # 側面図の目と絶対に干渉しないようにする
                abs_nx = np.abs(nrm[:, 0])
                center_bridge = np.clip((0.38 - abs_nx) / 0.16, 0.0, 1.0) * np.clip((facing - 0.62) / 0.18, 0.0, 1.0)
                body_q = np.clip((facing - 0.34) / 0.25, 0.0, 1.0)
                q = np.where(vis, np.where(is_head, center_bridge, body_q), 0.0) * conf
                pri = np.where(is_head, 1.8, cam["pri"])
                wv = (np.maximum(facing, 0.0) ** 3 * pri * q + 1e-12) ** 2
                seen |= q > 0.42
            elif name in ("left", "right"):
                # 頭部側面は側面図が主役（目を含む側面を 1 ソースで鮮明に描く）
                eff_thr = np.where(is_head, 0.20, 0.32)
                q = np.where(vis, np.clip((facing - eff_thr) / 0.22, 0.0, 1.0), 0.0) * conf
                pri = np.where(is_head, 5.0, cam["pri"])
                wv = (np.maximum(facing, 0.0) ** 3 * pri * q + 1e-12) ** 2
                seen |= np.where(is_head, q > 0.32, q > 0.45)
            else:  # back
                q = np.where(vis, np.clip((facing - 0.32) / 0.25, 0.0, 1.0), 0.0) * conf
                wv = (np.maximum(facing, 0.0) ** 4 * cam["pri"] * q + 1e-12) ** 2
                seen |= q > 0.45

        acc += rb.bilinear(v["img"], x, y) * wv[:, None]
        wsum += wv

    col = acc / np.maximum(wsum, 1e-12)[:, None]

    # 3) 見えない狭い側面帯・腕裏をボーン別 3D 表面拡散補間で滑らかに埋める
    col = diffuse_unseen_bone_aware(pos, nrm, col, seen, tex_bone, ext[1], k_neighbors=16)

    # 任意：黒毛キャラの後部（尾など）に残った背景白飛びを除去
    if clean_dark_rear_z is not None:
        lum = col.mean(axis=1)
        chroma = col.max(axis=1) - col.min(axis=1)
        bad_bleed = (pos[:, 2] < clean_dark_rear_z) & (lum > 105.0) & (chroma < 28.0)
        if bad_bleed.any():
            col[bad_bleed] = np.array(dark_fill_rgb, dtype=np.float64)

    tex = np.asarray(old.convert("RGB")).astype(np.float64)
    tex[cov] = col
    out = fill(tex, cov | keep_cov)
    buf = io.BytesIO()
    Image.fromarray(out, "RGB").save(buf, "PNG", optimize=True)
    views[j["images"][image_index]["bufferView"]] = buf.getvalue()
    j["images"][image_index]["mimeType"] = "image/png"
    write_glb(out_path, j, views)

    return (
        f"{os.path.basename(glb_path)} [{mode}]: "
        f"線 {ldens * 100:.1f}%（{'残す' if keep_lines else '顔だけ'}）、"
        f"重なり {' / '.join(info)}、拡散補間 {100 * (~seen).mean():.0f}%、"
        f"{os.path.getsize(out_path) // 1024} KB"
    )


def main():
    ap = argparse.ArgumentParser(description="斜め視点の二重目・ズレを根絶する 360°整合テクスチャ再ベイク")
    ap.add_argument("glb", nargs="+")
    ap.add_argument("--mode", choices=("front_back", "body_side_head_fb", "quadruped_side_eye"), default="front_back")
    ap.add_argument("--lines", choices=("auto", "face", "keep"), default="auto")
    ap.add_argument("--front-nz", type=float, default=0.18)
    ap.add_argument("--back-nz", type=float, default=0.18)
    ap.add_argument("--clean-dark-rear-z", type=float, default=None)
    ap.add_argument("--out", help="出力先ディレクトリ（省略時はその場で上書き）")
    a = ap.parse_args()

    bad = 0
    for path in a.glb:
        mid = os.path.splitext(os.path.basename(path))[0]
        art = os.path.join(REPO_ROOT, "art", "concept", mid, f"{mid}_turnaround.png")
        if not os.path.exists(art):
            print(f"－ {mid}: 三面図がない ({art})")
            continue
        out = os.path.join(a.out, os.path.basename(path)) if a.out else path
        if a.out:
            os.makedirs(a.out, exist_ok=True)
        try:
            print(
                "○",
                rebake_coherent(
                    path, art, out,
                    mode=a.mode, lines=a.lines,
                    front_min_nz=a.front_nz, back_min_nz=a.back_nz,
                    clean_dark_rear_z=a.clean_dark_rear_z,
                ),
                flush=True,
            )
        except Exception as e:
            print(f"× {mid}: {e}", flush=True)
            bad += 1
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
