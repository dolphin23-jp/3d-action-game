"""
tools/gen3d で生成した高精細メッシュ（out/<id>_raw.glb）をゲーム用に仕上げるスクリプト。
  - 浮いたゴミ除去・任意の非対称コブ切除（bisect_clips）・面数削減（既定 8,000 tris）・原点/高さ/浮遊高さ正規化
  - 1024x1024 ベースカラーテクスチャ投影：
      * in/<id>_{front,left,back}.png から輪郭線と LANCZOS 白フリンジを直接除去して色拡張
      * シルエット内アルファを重みに掛け合わせ、別視点の背景拡張色が回り込む滲みを防止
  - art/src/gen3d/rigs/<id>.json による骨＋自動ウェイト（未割り当て頂点ゼロ保証）＋ソケット配置
  - --inspect 指定時は、リグ位置決め用の三面座標グリッド図（out/<id>_grid.png）も出力

実行例（~/gen3d 作業フォルダから）:
  env -u VIRTUAL_ENV -u PYTHONPATH PATH="/usr/local/bin:/usr/bin:/bin" \
  blender --background --python <repo>/art/src/gen3d/finish_highdef.py -- \
    out/hiitachi_raw.glb hiitachi 0.9 8000 <repo>/public/models/monster/hiitachi.glb
"""

import bpy
import bmesh
import json
import math
import os
import sys
import numpy as np
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
INSPECT_ONLY = "--inspect" in ARGS
POS_ARGS = [a for a in ARGS if not a.startswith("--")]
RAW_GLB, NAME, TARGET_H, TARGET_TRIS, OUT_GLB = (
    POS_ARGS[0],
    POS_ARGS[1],
    float(POS_ARGS[2]),
    int(POS_ARGS[3]),
    POS_ARGS[4],
)
TEX_SIZE = 1024
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
RIG_PATH = os.path.join(SCRIPT_DIR, "rigs", f"{NAME}.json")


def game_to_blender(p):
    """ゲーム座標（+X 左, +Y 上, +Z 正面）→ Blender 座標（+X 左, -Y 正面, +Z 上）。"""
    return Vector((p[0], -p[2], p[1]))


def blender_to_game(co_arr):
    """Nx3 Blender 座標配列 → Nx3 ゲーム座標配列（x, y=z, z=-y）。"""
    return np.stack([co_arr[:, 0], co_arr[:, 2], -co_arr[:, 1]], axis=1)


def dilate_mask(mask, iters=1):
    m = mask.copy()
    for _ in range(iters):
        p = np.pad(m, 1, mode="edge")
        m = (
            p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
            | p[:-2, :-2] | p[:-2, 2:] | p[2:, :-2] | p[2:, 2:]
        )
    return m


def erode_mask(mask, iters=1):
    return ~dilate_mask(~mask, iters=iters)


def load_and_clean_view(tag):
    """
    in/<NAME>_<tag>.png（RGBA）から：
      1) LANCZOS 白縁（シルエット外周 6px 以内の明るい低彩度ピクセル）と暗い細い輪郭線を除外
      2) 有効ピクセル色を外側へ反復拡散（白斑点・輪郭滲みをゼロ化）
      3) (rgb_clean[H,W,3] in 0..1, valid_alpha[H,W] in 0..1) を返す
    """
    from PIL import Image
    path = f"in/{NAME}_{tag}.png"
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im, dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    al_raw = arr[..., 3] > 0.85

    # 暗い領域（輪郭線・目・鼻）
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    dark = (lum < 0.36) & al_raw

    # 太い暗い塊（目・鼻・濃い模様）は残し、細い暗い輪郭線だけ消す
    thick = dilate_mask(erode_mask(dark, iters=5), iters=7)
    thin_line = dilate_mask(dark & ~thick, iters=2)

    # シルエット外周 6px（prep.py の白透明キャンバス LANCZOS フリンジ）を確実に除外
    inner = erode_mask(al_raw, iters=5)
    inner_dark = erode_mask(al_raw, iters=11)
    rim = al_raw & ~inner
    # 外周 8px 以内で白く飛んでいるピクセルも念のため除外
    rim8 = al_raw & ~erode_mask(al_raw, iters=8)
    white_halo = rim8 & (lum > 0.90) & (chroma < 0.12)

    good = (al_raw & ~rim & ~white_halo & ~thin_line & ~(dark & ~inner_dark)) | (thick & inner_dark)
    # 細いパーツ（尻尾・角・耳）で inner が空にならないよう、残存非白・非暗の al_raw も救済
    rescue = al_raw & ~dark & ~white_halo & (arr[..., 3] > 0.95) & ~dilate_mask(~al_raw, iters=2)
    good = good | rescue

    # 有効ピクセルから周囲へ色を反復拡散（28 回で隙間と外周を完全に埋める）
    out = np.where(good[..., None], rgb, 0.0)
    cov = good.copy()
    for _ in range(36):
        if cov.all():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(cov.shape, dtype=np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            w = 1.0 if (dy == 0 or dx == 0) else 0.7
            acc += np.roll(out * cov[..., None], (dy, dx), (0, 1)) * w
            cnt += np.roll(cov, (dy, dx), (0, 1)) * w
        fill = ~cov & (cnt > 0)
        if not fill.any():
            break
        out[fill] = acc[fill] / cnt[fill][:, None]
        cov |= fill

    # 万が一まだ未到達の遠方ピクセルがあれば有効ピクセルの平均色で埋める
    if not cov.all() and good.any():
        mean_col = rgb[good].mean(axis=0)
        out[~cov] = mean_col

    # 太い目・鼻の純色を戻す（外周の太い輪郭線は除外）
    keep_dark = thick & inner_dark
    out = np.where(keep_dark[..., None], rgb, out)

    # シルエット有効マスク（わずかに内側へ 2px 収縮して境界滲み回避）
    valid_al = erode_mask(al_raw, iters=2).astype(np.float32)
    return out, valid_al


def save_grid_guide(co_blender, out_png):
    """リグ座標をミリ単位で決めるための 3 面グリッド図（Front XY / Side ZY / Top XZ、ゲーム座標）を保存。"""
    from PIL import Image, ImageDraw
    g = blender_to_game(co_blender)
    W = 600
    im = Image.new("RGB", (W * 3, W), (26, 30, 38))
    draw = ImageDraw.Draw(im)

    mn = g.min(axis=0)
    mx = g.max(axis=0)
    span = max(mx - mn) * 1.25
    mid = (mn + mx) / 2.0

    panels = [
        ("Front (X right->left, Y up)", 0, 1, +1, +1),
        ("Side (Z front->right, Y up)", 2, 1, +1, +1),
        ("Top (X, Z front->up)",        0, 2, +1, +1),
    ]
    step = 0.1 if span < 1.2 else (0.2 if span < 2.4 else 0.5)

    for idx, (title, ax, ay, sx, sy) in enumerate(panels):
        ox = idx * W
        def to_px(vx, vy):
            px = ox + W / 2 + ((vx - mid[ax]) * sx / span) * (W * 0.84)
            py = W / 2 - ((vy - mid[ay]) * sy / span) * (W * 0.84)
            return int(round(px)), int(round(py))

        v = math.floor((mid[ax] - span / 2) / step) * step
        while v <= mid[ax] + span / 2 + 1e-6:
            p1 = to_px(v, mid[ay] - span / 2)
            p2 = to_px(v, mid[ay] + span / 2)
            col = (95, 115, 140) if abs(v) < 1e-4 else (46, 52, 64)
            draw.line([p1, p2], fill=col, width=1)
            draw.text((p1[0] + 2, W - 18), f"{v:.2f}", fill=(160, 175, 195))
            v += step
        v = math.floor((mid[ay] - span / 2) / step) * step
        while v <= mid[ay] + span / 2 + 1e-6:
            p1 = to_px(mid[ax] - span / 2, v)
            p2 = to_px(mid[ax] + span / 2, v)
            col = (95, 115, 140) if abs(v) < 1e-4 else (46, 52, 64)
            draw.line([p1, p2], fill=col, width=1)
            draw.text((ox + 4, p1[1] - 10), f"{v:.2f}", fill=(160, 175, 195))
            v += step

        pts = np.stack([g[:, ax], g[:, ay]], axis=1)
        stride = max(1, len(pts) // 8000)
        for vx, vy in pts[::stride]:
            px, py = to_px(vx, vy)
            if ox <= px < ox + W and 0 <= py < W:
                im.putpixel((px, py), (120, 215, 255))

        draw.text((ox + 10, 8), f"{NAME} — {title}", fill=(255, 255, 255))

    im.save(out_png)
    print(f"[GRID] Saved {out_png}  bounds_game=({mn.round(3).tolist()} .. {mx.round(3).tolist()})")


def main():
    rig = None
    if os.path.exists(RIG_PATH):
        with open(RIG_PATH, "r", encoding="utf-8") as f:
            rig = json.load(f)

    hover_m = float(rig.get("hover", 0.0)) if rig else 0.0
    yaw_deg = float(rig.get("yaw_deg", 0.0)) if rig else 0.0
    keep_min_frac = float(rig.get("keep_min_frac", 0.02)) if rig else 0.02
    bisect_clips = rig.get("bisect_clips", []) if rig else []

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_GLB)
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for e in [o for o in bpy.context.scene.objects if o != ob]:
        bpy.data.objects.remove(e)

    if abs(yaw_deg) > 1e-4:
        ob.data.transform(Matrix.Rotation(math.radians(yaw_deg), 4, "Z"))

    # 1) 浮いたゴミ（最小島）を除去
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    seen = set()
    comps = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack = [v]
        comp = []
        seen.add(v.index)
        while stack:
            u = stack.pop()
            comp.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w.index not in seen:
                    seen.add(w.index)
                    stack.append(w)
        comps.append(comp)
    big = max(len(c) for c in comps)
    dead = [v for c in comps if len(c) < big * keep_min_frac for v in c]
    print(f"COMPONENTS {len(comps)} removed verts {len(dead)}")
    if dead:
        bmesh.ops.delete(bm, geom=dead, context="VERTS")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()

    # 2) 面数削減（TARGET_TRIS に合わせる）
    ob.data.calc_loop_triangles()
    n0 = len(ob.data.loop_triangles)
    if n0 > TARGET_TRIS:
        mod = ob.modifiers.new("dec", "DECIMATE")
        mod.ratio = min(1.0, (TARGET_TRIS * 0.99) / float(n0))
        bpy.ops.object.modifier_apply(modifier="dec")

    # 3) 大きさと原点（足もとの中心。浮遊種族は体高＝TARGET_H のまま hover_m ぶん持ち上げる）
    co = np.array([v.co[:] for v in ob.data.vertices])
    zmin, zmax = float(co[:, 2].min()), float(co[:, 2].max())
    body_h = TARGET_H
    s = body_h / max(1e-6, (zmax - zmin))
    low = co[co[:, 2] < zmin + (zmax - zmin) * 0.14]
    cx_full = float((co[:, 0].min() + co[:, 0].max()) / 2.0)
    w_full = float(co[:, 0].max() - co[:, 0].min())
    cx = float((low[:, 0].min() + low[:, 0].max()) / 2.0)
    if (rig and rig.get("center_x_full")) or abs(cx - cx_full) > w_full * 0.10:
        cx = cx_full
    else:
        cx = max(cx_full - w_full * 0.08, min(cx_full + w_full * 0.08, cx))
    cy = float((co[:, 1].min() + co[:, 1].max()) / 2.0)
    for v in ob.data.vertices:
        v.co = Vector(((v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - zmin) * s + hover_m))

    # 任意の薄羽・突起を密閉ボディ表面へ滑らかに引き戻す（穴あき防止・hybrid_leaves 差し替え用）
    retract_cfg = rig.get("retract_ellipsoid") if rig else None
    if retract_cfg:
        ec = Vector(retract_cfg["center"])
        er = Vector(retract_cfg["radii"])
        min_ax = float(retract_cfg.get("min_abs_x", 0.0))
        max_gz = float(retract_cfg.get("max_z", 1e9))
        keep_top_y = float(retract_cfg.get("keep_top_y", 1e9))
        keep_top_x = float(retract_cfg.get("keep_top_abs_x", 0.0))
        keep_bot_y = float(retract_cfg.get("keep_bot_y", -1e9))
        keep_bot_x = float(retract_cfg.get("keep_bot_abs_x", 0.0))
        inset = float(retract_cfg.get("inset", 0.985))
        s_iters = int(retract_cfg.get("smooth_iters", 4))
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        pulled = []
        for v in bm.verts:
            gx, gy, gz = v.co.x, v.co.z, -v.co.y
            if gy > keep_top_y and abs(gx) < keep_top_x:
                continue
            if gy < keep_bot_y and abs(gx) < keep_bot_x:
                continue
            if abs(gx) < min_ax or gz > max_gz:
                continue
            dx = (gx - ec.x) / er.x
            dy = (gy - ec.y) / er.y
            dz = (gz - ec.z) / er.z
            r2 = dx * dx + dy * dy + dz * dz
            if r2 > 1.0:
                scale_in = inset / math.sqrt(r2)
                ngx = ec.x + (gx - ec.x) * scale_in
                ngy = ec.y + (gy - ec.y) * scale_in
                ngz = ec.z + (gz - ec.z) * scale_in
                v.co = Vector((ngx, -ngz, ngy))
                pulled.append(v)
        if pulled and s_iters > 0:
            for _ in range(s_iters):
                bmesh.ops.smooth_vert(bm, verts=pulled, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(ob.data)
        bm.free()
        ob.data.update()
        print(f"RETRACT pulled={len(pulled)}", flush=True)

    # 任意の非対称コブ切除（ゲーム座標で指定、切断面を自動で蓋閉じ）
    if bisect_clips:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for clip in bisect_clips:
            pt = game_to_blender(clip["point"])
            nrm = game_to_blender(clip["normal"]).normalized()
            reg = clip.get("region")
            if reg:
                # 指定領域（ゲーム座標 [x0,y0,z0,x1,y1,z1]）内のジオメトリだけ対象にする
                x0, y0, z0, x1, y1, z1 = reg
                geom = []
                sel_v = set()
                for v in bm.verts:
                    gx, gy, gz = v.co.x, v.co.z, -v.co.y
                    if x0 <= gx <= x1 and y0 <= gy <= y1 and z0 <= gz <= z1:
                        sel_v.add(v)
                        geom.append(v)
                for e in bm.edges:
                    if e.verts[0] in sel_v or e.verts[1] in sel_v:
                        geom.append(e)
                for f in bm.faces:
                    if any(v in sel_v for v in f.verts):
                        geom.append(f)
            else:
                geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            ret = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pt, plane_no=nrm, clear_outer=True)
            cut_edges = [e for e in ret.get("geom_cut", []) if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
            if cut_edges:
                bmesh.ops.triangle_fill(bm, edges=cut_edges, use_beauty=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(ob.data)
        bm.free()
        # 切除後に XZ 中心と地面を再スナップ
        co = np.array([v.co[:] for v in ob.data.vertices])
        zmin2 = float(co[:, 2].min())
        low2 = co[co[:, 2] < zmin2 + body_h * 0.14]
        cx2_full = float((co[:, 0].min() + co[:, 0].max()) / 2.0)
        w2_full = float(co[:, 0].max() - co[:, 0].min())
        cx2 = float((low2[:, 0].min() + low2[:, 0].max()) / 2.0)
        if (rig and rig.get("center_x_full")) or abs(cx2 - cx2_full) > w2_full * 0.10:
            cx2 = cx2_full
        else:
            cx2 = max(cx2_full - w2_full * 0.08, min(cx2_full + w2_full * 0.08, cx2))
        cy2 = float((co[:, 1].min() + co[:, 1].max()) / 2.0)
        for v in ob.data.vertices:
            v.co = Vector((v.co.x - cx2, v.co.y - cy2, v.co.z - zmin2 + hover_m))
    else:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(ob.data)
        bm.free()

    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.update()

    co_norm = np.array([v.co[:] for v in ob.data.vertices])
    save_grid_guide(co_norm, f"out/{NAME}_grid.png")
    if INSPECT_ONLY:
        print("[INSPECT_ONLY] Stopping after grid generation.")
        return

    # 4) UV 展開
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.014)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 5) 三面図（元 RGBA から直接クリーン化）→ 1024x1024 テクスチャをシルエット重み付き投影
    me = ob.data
    me.calc_loop_triangles()
    co = np.array([v.co[:] for v in me.vertices])
    vn = np.array([v.normal[:] for v in me.vertices])
    uv = np.array([l.uv[:] for l in me.uv_layers.active.data])

    align = {}
    with open(f"in/{NAME}_align.txt", "r", encoding="utf-8") as f:
        for line in f:
            t = line.split()
            align[t[0]] = (list(map(float, t[2:6])), float(t[7]))
    views_clean = {t: load_and_clean_view(t) for t in ("front", "left", "back")}
    legs = co[co[:, 2] < hover_m + body_h * 0.25]
    if len(legs) == 0:
        legs = co

    proj_shift = rig.get("proj_shift", {}) if rig else {}

    def sampler(tag, hx, sign):
        (x0, y0, x1, y1), lcx = align[tag]
        k = (y1 - y0) / body_h
        if tag == "left":
            mesh_c = (co[:, hx].min() + co[:, hx].max()) / 2.0 * sign
            img_c = (x0 + x1) / 2.0
        else:
            mesh_c = (legs[:, hx].min() + legs[:, hx].max()) / 2.0 * sign
            img_c = lcx
        shift_m = float(proj_shift.get(tag, 0.0))
        im_rgb, im_al = views_clean[tag]

        def fn(p):
            px = np.clip(img_c + (p[:, hx] * sign - mesh_c + shift_m) * k, 0, im_rgb.shape[1] - 1).astype(int)
            py = np.clip(y1 - (p[:, 2] - hover_m) * k, 0, im_rgb.shape[0] - 1).astype(int)
            return im_rgb[py, px], im_al[py, px]

        return fn

    S = {
        "front": sampler("front", 0, 1),
        "back": sampler("back", 0, -1),
        "left": sampler("left", 1, 1),
    }

    tex = np.zeros((TEX_SIZE, TEX_SIZE, 3), np.float32)
    cov = np.zeros((TEX_SIZE, TEX_SIZE), bool)
    for t in me.loop_triangles:
        U = uv[list(t.loops)] * TEX_SIZE
        P = co[list(t.vertices)]
        N = vn[list(t.vertices)]
        x0 = int(max(0, math.floor(U[:, 0].min()) - 1))
        x1 = int(min(TEX_SIZE - 1, math.ceil(U[:, 0].max()) + 1))
        y0 = int(max(0, math.floor(U[:, 1].min()) - 1))
        y1 = int(min(TEX_SIZE - 1, math.ceil(U[:, 1].max()) + 1))
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (U[1, 1] - U[2, 1]) * (U[0, 0] - U[2, 0]) + (U[2, 0] - U[1, 0]) * (U[0, 1] - U[2, 1])
        if abs(d) < 1e-9:
            continue
        w0 = ((U[1, 1] - U[2, 1]) * (gx - U[2, 0]) + (U[2, 0] - U[1, 0]) * (gy - U[2, 1])) / d
        w1 = ((U[2, 1] - U[0, 1]) * (gx - U[2, 0]) + (U[0, 0] - U[2, 0]) * (gy - U[2, 1])) / d
        w2 = 1.0 - w0 - w1
        eps = -0.6 / max(1, x1 - x0)
        inside = (w0 >= eps) & (w1 >= eps) & (w2 >= eps)
        if not inside.any():
            continue
        W = np.stack([w0[inside], w1[inside], w2[inside]], 1)
        p = W @ P
        n = W @ N
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9

        cf, af = S["front"](p)
        cb, ab = S["back"](p)
        cs, as_ = S["left"](p)

        # 法線 6 乗 × シルエット有効度（シルエット外の視点からの誤色を 1/25 に抑える）
        wf = (np.maximum(0.0, -n[:, 1]) ** 6) * (0.04 + 0.96 * af)
        wb = (np.maximum(0.0, n[:, 1]) ** 6) * (0.04 + 0.96 * ab)
        ws = (np.abs(n[:, 0]) ** 6) * (0.04 + 0.96 * as_)
        wt = wf + wb + ws + 1e-6
        c = (cf * wf[:, None] + cb * wb[:, None] + cs * ws[:, None]) / wt[:, None]
        flat = (np.maximum(0.0, -n[:, 1]) ** 6 + np.maximum(0.0, n[:, 1]) ** 6 + np.abs(n[:, 0]) ** 6) < 0.02
        if flat.any():
            # 真上・真下は側面が有効なら側面、そうでなければ正面・背面の有効側を使う
            c_top = np.where(as_[flat, None] > 0.5, cs[flat], np.where(af[flat, None] > 0.5, cf[flat], cb[flat]))
            c[flat] = c_top
        yy, xx = np.where(inside)
        tex[y0 + yy, x0 + xx] = c
        cov[y0 + yy, x0 + xx] = True

    # UV シームの隙間を 14 回ディレート塗りつぶし
    for _ in range(14):
        acc = np.zeros_like(tex)
        cnt = np.zeros((TEX_SIZE, TEX_SIZE), np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            acc += np.roll(tex * cov[..., None], (dy, dx), (0, 1))
            cnt += np.roll(cov, (dy, dx), (0, 1))
        fill = ~cov & (cnt > 0)
        if not fill.any():
            break
        tex[fill] = acc[fill] / cnt[fill][:, None]
        cov |= fill

    # sRGB のまま PNG へ直接保存（Blender の二重ガンマ変換を回避）
    # ハイブリッド追加パーツ（薄い葉など）があれば、テクスチャ右下隅に専用パッチを書き込む
    hybrid_leaves = rig.get("hybrid_leaves", []) if rig else []
    if hybrid_leaves:
        # 葉のベース色（上側）と葉脈色（下側）を 48x48 の小パッチとして右上隅に焼く（スマート UV と干渉しにくいよう後で生成）
        def hex_f(h):
            h = h.lstrip("#")
            return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0
        c_leaf = hex_f(hybrid_leaves[0].get("color", "#99c75a"))
        c_vein = hex_f(hybrid_leaves[0].get("vein_color", "#6c974a"))
        # UV (u=0.96..0.995, v=0.005..0.04) -> tex rows [5..42], cols [983..1019]
        tex[4:44, 980:1020] = c_leaf
        tex[4:44, 998:1002] = c_vein
        # ハイブリッド葉ジオメトリを BMesh で追加し、専用 UV と骨グループ割り当てを記録
        hybrid_vert_bones = {}  # vert_index -> bone_name
        bm = bmesh.new()
        bm.from_mesh(me)
        uv_layer = bm.loops.layers.uv.active
        for lf in hybrid_leaves:
            base = game_to_blender(lf["base"])
            tip = game_to_blender(lf["tip"])
            width = float(lf.get("width", 0.085))
            thick = float(lf.get("thick", 0.016))
            bname = lf["bone"]
            axis = tip - base
            L = axis.length
            fwd = axis.normalized()
            # 横幅方向（正面 -Y に約 30° 外向きに傾けて左右対称に配置）
            x_sign = 1.0 if (tip.x - base.x) >= 0.0 else -1.0
            up_ref = Vector((0.50 * x_sign, -0.85, 0.12)).normalized()
            side = fwd.cross(up_ref)
            if side.length < 1e-4:
                side = Vector((1.0, 0.0, 0.0))
            side.normalize()
            nrm = side.cross(fwd).normalized()
            if nrm.y > 0.0:
                nrm = -nrm
                side = -side
            # 葉の断面リング（付け根→広がり→先端）
            rings = [
                (0.00, 0.20, 0.70, 0.000),
                (0.22, 0.76, 1.00, 0.005),
                (0.50, 1.00, 0.96, 0.008),
                (0.76, 0.78, 0.76, 0.005),
                (0.93, 0.34, 0.48, 0.002),
            ]
            seg_u = 8
            ring_verts = []
            for t, wf, tf, arch in rings:
                ctr = base + fwd * (L * t) + nrm * arch
                rv = []
                for k in range(seg_u):
                    ang = 2.0 * math.pi * k / seg_u
                    # 葉のふちは広く、厚みは適度に丸く（葉脈でわずかに膨らむ）
                    ca, sa = math.cos(ang), math.sin(ang)
                    p = ctr + side * (width * 0.5 * wf * ca) + nrm * (thick * 0.5 * tf * sa)
                    v = bm.verts.new(p)
                    rv.append(v)
                ring_verts.append(rv)
            tip_v = bm.verts.new(tip)
            base_v = bm.verts.new(base - fwd * 0.006)
            created_verts = [tip_v, base_v] + [v for rv in ring_verts for v in rv]
            # 側面クワッド
            for i in range(len(ring_verts) - 1):
                r0, r1 = ring_verts[i], ring_verts[i + 1]
                for k in range(seg_u):
                    kn = (k + 1) % seg_u
                    f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                    f.smooth = True
                    for loop in f.loops:
                        # 中央（葉脈付近）かそれ以外かで UV パッチを割り当て
                        u_val = 0.9765 if k in (1, 2, 5, 6) else 0.968
                        loop[uv_layer].uv = (u_val, 0.022)
            # 先端・付け根キャップ
            for k in range(seg_u):
                kn = (k + 1) % seg_u
                f1 = bm.faces.new((ring_verts[-1][k], ring_verts[-1][kn], tip_v))
                f1.smooth = True
                for loop in f1.loops:
                    loop[uv_layer].uv = (0.968, 0.022)
                f2 = bm.faces.new((ring_verts[0][kn], ring_verts[0][k], base_v))
                f2.smooth = True
                for loop in f2.loops:
                    loop[uv_layer].uv = (0.968, 0.022)
            bm.verts.index_update()
            for v in created_verts:
                hybrid_vert_bones[v.index] = bname
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        me.update()
    else:
        hybrid_vert_bones = {}

    from PIL import Image as PILImage
    tex_path = f"out/{NAME}_color.png"
    tex_u8 = np.clip(np.round(tex[::-1] * 255.0), 0, 255).astype(np.uint8)
    PILImage.fromarray(tex_u8, mode="RGB").save(tex_path, "PNG", optimize=True)
    img = bpy.data.images.load(tex_path)
    img.pack()

    # 6) 材質（ベースカラーテクスチャ 1 枚のみ・Specular 拡張を出さない）
    mat = bpy.data.materials.new(f"{NAME}_mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 1.0
    tn = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tn.image = img
    mat.node_tree.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    me.materials.clear()
    me.materials.append(mat)
    ob.name = f"{NAME}_skin"
    me.name = f"{NAME}_mesh"

    # 7) 骨と自動ウェイト＋ソケット配置
    if rig:
        arm_data = bpy.data.armatures.new(f"{NAME}_rig")
        arm = bpy.data.objects.new(NAME, arm_data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="EDIT")
        eb = {}
        bone_segs = []
        for b in rig["bones"]:
            e = arm.data.edit_bones.new(b["name"])
            h_v = game_to_blender(b["head"])
            t_v = game_to_blender(b["tail"])
            if (t_v - h_v).length < 1e-4:
                t_v = h_v + Vector((0, 0, 0.05))
            e.head = h_v
            e.tail = t_v
            e.roll = 0.0
            eb[b["name"]] = e
            bone_segs.append((b["name"], h_v.copy(), t_v.copy()))
            if b.get("parent"):
                e.parent = eb[b["parent"]]
        bpy.ops.object.mode_set(mode="OBJECT")

        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except Exception as exc:
            print(f"[WARN] ARMATURE_AUTO failed ({exc}), falling back to nearest-bone weights")
            bpy.ops.object.parent_set(type="ARMATURE_NAME")

        def point_seg_dist2(p, a, b):
            ab = b - a
            l2 = ab.length_squared
            if l2 < 1e-10:
                return (p - a).length_squared
            t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
            proj = a + ab * t
            return (p - proj).length_squared

        vgs = {g.name: g for g in ob.vertex_groups}
        for bname, _, _ in bone_segs:
            if bname not in vgs:
                vgs[bname] = ob.vertex_groups.new(name=bname)

        # ハイブリッド追加パーツは指定された骨に 100% バインド
        if hybrid_vert_bones:
            for g in ob.vertex_groups:
                g.remove(list(hybrid_vert_bones.keys()))
            for vidx, bname in hybrid_vert_bones.items():
                if bname in vgs:
                    vgs[bname].add([vidx], 1.0, "REPLACE")

        fixed_unweighted = 0
        for v in me.vertices:
            total_w = sum(g.weight for g in v.groups)
            if total_w < 1e-4:
                best_name = min(bone_segs, key=lambda bs: point_seg_dist2(v.co, bs[1], bs[2]))[0]
                vgs[best_name].add([v.index], 1.0, "REPLACE")
                fixed_unweighted += 1

        used = {g.name: 0 for g in ob.vertex_groups}
        for v in me.vertices:
            for g in v.groups:
                if g.weight > 0.5:
                    used[ob.vertex_groups[g.group].name] += 1
        print(f"WEIGHTS {used} fixed_unweighted={fixed_unweighted}")

        for k, p in rig.get("sockets", {}).items():
            emp = bpy.data.objects.new(k, None)
            emp.location = game_to_blender(p)
            bpy.context.scene.collection.objects.link(emp)

    out_dir = os.path.dirname(os.path.abspath(OUT_GLB))
    os.makedirs(out_dir, exist_ok=True)
    me.calc_loop_triangles()
    min_z = min(v.co.z for v in me.vertices)
    max_z = max(v.co.z for v in me.vertices)
    print(f"RESULT tris={len(me.loop_triangles)} min_y={min_z:.3f} max_y={max_z:.3f} out={OUT_GLB}")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"out/{NAME}_finish.blend"))
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_image_format="AUTO",
        export_animations=False,
        export_skins=True,
    )


if __name__ == "__main__":
    main()
