"""
ワタボウシ（watabo）を Blender でコード造形して .glb に書き出し、
あわせてルート Z 用の透過ビルボード 3 枚と、比較画像を生成するスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/watabo/build_watabo.py
  blender --background --python art/src/watabo/build_watabo.py -- --compare

仕様:
  - 発注書: art/jobs/mon_watabo.yaml
  - 出力先:
      public/models/monster/watabo.glb
      public/textures/billboard/watabo_front.png
      public/textures/billboard/watabo_side.png
      public/textures/billboard/watabo_back.png
  - 比較画像: art/concept/watabo/watabo_compare.png（--compare 指定時）
  - 単位: 1 = 1m、glTF 出力時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面・+X 左）
  - 高さ: 0.400m（足もと Z=0.000m 〜 芽のてっぺん Z=0.400m）
  - 部位: body, leg_L, leg_R, tuft_L, tuft_R, tuft（原点は回る付け根）
  - 目印: mouth, overhead, hit_center, ground
  - 色: 頂点カラー（COLOR_0、バイト層に sRGB 値を直接記載）、材質は全部位で 1 個共用
"""

import collections
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "common")))
import art_common as ac

REPO_ROOT = ac.REPO_ROOT
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "watabo.glb")
BILLBOARD_DIR = os.path.join(REPO_ROOT, "public", "textures", "billboard")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "watabo", "watabo_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "watabo", "watabo_compare.png")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(BILLBOARD_DIR, exist_ok=True)

# パレット（発注書・三面図より）
COL_CREAM = "#fbf6d9"
COL_LEAF = "#99c75a"
COL_VEIN = "#6c974a"
COL_DARK = "#451436"
COL_EYE_IRIS = "#7a345c"
COL_CHEEK = "#f29da8"
COL_WHITE = "#ffffff"


# ───────────────────────── body（丸い綿毛の玉＋わたげの房 28 個＋顔） ─────────────────────────
def build_body_mesh():
    bm = ac.new_bmesh()
    RX, RY, RZ = 0.145, 0.138, 0.138

    # 1. 丸い綿毛の玉
    ret = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=11, radius=1.0)
    b_verts = ret["verts"]
    b_set = set(b_verts)
    b_faces = [f for f in bm.faces if all(v in b_set for v in f.verts)]

    for v in b_verts:
        p = v.co.copy()
        face_mask = max(0.0, 1.0 - max(0.0, -p.y - 0.35) * 1.6)
        fluff = 1.0 + 0.032 * face_mask * (
            math.sin(p.x * 9.0) * math.cos(p.z * 9.0) * 0.6
            + math.cos(p.y * 8.0 + p.z * 7.0) * 0.4
        )
        v.co = Vector((p.x * RX * fluff, p.y * RY * fluff, p.z * RZ * fluff))

    bmesh.ops.recalc_face_normals(bm, faces=b_faces)
    for f in b_faces:
        f.smooth = True
    ac.paint_faces(bm, b_faces, COL_CREAM)

    # 1b. わたげの房（28 個の低い三角とげを体の周囲にならべ、ふわふわ輪郭を作る）
    # フィボナッチ球面配置から顔面（-Y 真正面）と足・葉の真下/付け根を除いて 28 個生成
    tuft_list = []
    golden_angle = math.pi * (3.0 - math.sqrt(5.0))
    N_CAND = 44
    for i in range(N_CAND):
        z_u = 1.0 - (2.0 * (i + 0.5) / N_CAND)
        r_xy = math.sqrt(max(0.0, 1.0 - z_u * z_u))
        theta = golden_angle * i
        nx = math.cos(theta) * r_xy
        ny = math.sin(theta) * r_xy
        nz = z_u
        # 顔の正面（-Y かつ中段）と真下（足もと）・真上（芽の根元）は避ける
        if ny < -0.58 and -0.45 < nz < 0.45 and abs(nx) < 0.68:
            continue
        if nz < -0.82 or nz > 0.86:
            continue
        pos = Vector((nx * RX * 0.94, ny * RY * 0.94, nz * RZ * 0.94))
        nrm = Vector((nx, ny, nz)).normalized()
        tuft_list.append((pos, nrm))
    ac.add_tuft_spikes(bm, tuft_list[:28], base_r=0.032, height=0.026, color=COL_CREAM, smooth=True, segs=5)

    def front_y(x, z):
        t = 1.0 - (x / RX) ** 2 - (z / RZ) ** 2
        return -RY * math.sqrt(max(0.05, t))

    # 2. つぶらな大きな目（左右対称）
    for sx in (-1.0, 1.0):
        ex = sx * 0.045
        ez = 0.008
        ey = front_y(ex, ez) - 0.004
        ac.add_ellipsoid(bm, (ex, ey, ez), (0.019, 0.010, 0.022), u_seg=10, v_seg=7, color=COL_DARK, smooth=True)
        ac.add_ellipsoid(bm, (ex, ey - 0.006, ez - 0.008), (0.012, 0.006, 0.009), u_seg=8, v_seg=5, color=COL_EYE_IRIS, smooth=True)
        ac.add_ellipsoid(bm, (ex - 0.005, ey - 0.009, ez + 0.007), (0.0055, 0.004, 0.006), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True)

    # 3. 桃色のほお（左右）
    for sx in (-1.0, 1.0):
        cx = sx * 0.069
        cz = -0.022
        cy = front_y(cx, cz) - 0.003
        ac.add_ellipsoid(bm, (cx, cy, cz), (0.0165, 0.006, 0.010), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True)

    # 4. 小さな桃色の鼻
    ny = front_y(0.0, -0.010) - 0.004
    ac.add_ellipsoid(bm, (0.0, ny, -0.010), (0.0065, 0.0045, 0.0045), u_seg=6, v_seg=4, color=COL_CHEEK, smooth=True)

    # 5. にっこり猫口（w 字の 2 つの曲線チューブ）
    for sx in (-1.0, 1.0):
        m_pts = []
        m_rads = []
        for k in range(6):
            t = k / 5.0
            mx = sx * (t * 0.022)
            mz = -0.024 - math.sin(t * math.pi) * 0.0085 + t * 0.0015
            my = front_y(mx, mz) - 0.0045
            m_pts.append((mx, my, mz))
            m_rads.append(0.0028)
        ac.add_curved_tube(bm, m_pts, m_rads, segments=5, color=COL_DARK, smooth=True)

    return ac.finalize_bmesh(bm)


# ───────────────────────── leg_L / leg_R（短い足、原点は体の下との付け根） ─────────────────────────
def build_leg_mesh():
    bm = ac.new_bmesh()
    pts = [
        (0.0, 0.0, 0.008),
        (0.0, -0.002, -0.014),
        (0.0, -0.006, -0.032),
        (0.0, -0.008, -0.040),
    ]
    rads = [0.026, 0.023, 0.020, 0.017]
    ac.add_curved_tube(bm, pts, rads, segments=8, color=COL_CREAM, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.044:
            v.co.z = -0.044

    return ac.finalize_bmesh(bm)


# ───────────────────────── tuft_L / tuft_R（1.5 倍に大きくした左右の緑の葉） ─────────────────────────
def build_leaf_mesh(side_sign):
    """
    side_sign = +1: tuft_L（本人左 +X、正面から見て右の葉）
    side_sign = -1: tuft_R（本人右 -X、正面から見て左の葉）
    三面図どおり体の半分ほどの存在感ある 1.5 倍サイズ。
    """
    bm = ac.new_bmesh()
    s = side_sign

    L = 0.258  # 旧 0.175 から約 1.48 倍
    ang = math.radians(34.0)  # 少し横に開いて芽の高さとのバランスを保つ
    axis_u = Vector((s * math.cos(ang), 0.12, math.sin(ang))).normalized()
    raw_v = Vector((-s * math.sin(ang), 0.0, math.cos(ang))).normalized()
    yaw = Matrix.Rotation(s * math.radians(-26.0), 3, axis_u)
    axis_v = (yaw @ raw_v).normalized()
    axis_n = axis_u.cross(axis_v).normalized()
    if axis_n.y > 0:
        axis_n = -axis_n

    u_steps = [0.0, 0.18, 0.38, 0.58, 0.78, 0.92, 1.0]
    w_prof = [0.020, 0.068, 0.092, 0.086, 0.062, 0.030, 0.003]
    t_prof = [0.012, 0.020, 0.022, 0.019, 0.014, 0.008, 0.003]
    arch_prof = [0.0, 0.007, 0.013, 0.013, 0.007, 0.002, -0.005]

    rings = []
    segs = 6
    for u, w, t, arch in zip(u_steps, w_prof, t_prof, arch_prof):
        base = axis_u * (u * L) + axis_n * arch
        ring = []
        for k in range(segs):
            th = 2.0 * math.pi * k / segs
            p = base + axis_v * (math.cos(th) * w) + axis_n * (math.sin(th) * t)
            ring.append(bm.verts.new(p))
        rings.append(ring)

    leaf_faces = []
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            leaf_faces.append(bm.faces.new((r0[k], r0[kn], r1[kn], r1[k])))

    v_root = bm.verts.new(axis_u * (-0.010))
    v_tip = bm.verts.new(axis_u * (L + 0.007) + axis_n * (-0.006))
    for k in range(segs):
        kn = (k + 1) % segs
        leaf_faces.append(bm.faces.new((rings[0][kn], rings[0][k], v_root)))
        leaf_faces.append(bm.faces.new((rings[-1][k], rings[-1][kn], v_tip)))

    bmesh.ops.recalc_face_normals(bm, faces=leaf_faces)
    for f in leaf_faces:
        f.smooth = True
    ac.paint_faces(bm, leaf_faces, COL_LEAF)

    def leaf_surf(u, v_frac, side_n):
        idx = min(len(u_steps) - 2, max(0, int(u * (len(u_steps) - 1))))
        u0, u1 = u_steps[idx], u_steps[idx + 1]
        f = (u - u0) / max(1e-5, u1 - u0)
        w = w_prof[idx] * (1 - f) + w_prof[idx + 1] * f
        t = t_prof[idx] * (1 - f) + t_prof[idx + 1] * f
        arch = arch_prof[idx] * (1 - f) + arch_prof[idx + 1] * f
        th_n = t * math.sqrt(max(0.05, 1.0 - v_frac * v_frac))
        return axis_u * (u * L) + axis_v * (v_frac * w) + axis_n * (arch + side_n * (th_n + 0.003))

    for side_n in (+1.0, -1.0):
        main_pts = [leaf_surf(u, 0.0, side_n) for u in (0.08, 0.35, 0.65, 0.88)]
        ac.add_curved_tube(bm, main_pts, [0.0052, 0.0046, 0.0036, 0.0022], segments=4, color=COL_VEIN, smooth=True, cap_start=False, cap_end=False)
        for u_base, u_end in ((0.28, 0.50), (0.52, 0.72)):
            for sv in (-1.0, 1.0):
                s_pts = [leaf_surf(u_base, 0.0, side_n), leaf_surf(u_end, sv * 0.72, side_n)]
                ac.add_curved_tube(bm, s_pts, [0.0035, 0.0020], segments=4, color=COL_VEIN, smooth=True, cap_start=False, cap_end=False)

    return ac.finalize_bmesh(bm)


# ───────────────────────── tuft（てっぺんのくるりと巻いた芽、原点は頭頂の付け根） ─────────────────────────
def build_sprout_mesh():
    bm = ac.new_bmesh()
    pts = [
        (0.000, 0.000, -0.008),
        (-0.015, 0.000, 0.024),
        (-0.032, 0.000, 0.062),
        (-0.028, 0.000, 0.100),
        (-0.005, 0.000, 0.122),
        (0.025, 0.000, 0.122),
        (0.045, 0.000, 0.100),
        (0.045, 0.000, 0.074),
        (0.027, 0.000, 0.058),
        (0.008, 0.000, 0.062),
        (0.006, 0.000, 0.078),
    ]
    rads = [0.0135, 0.013, 0.0135, 0.015, 0.016, 0.016, 0.0155, 0.0145, 0.013, 0.0115, 0.010]
    ac.add_curved_tube(bm, pts, rads, segments=7, color=COL_LEAF, smooth=True)

    for f in bm.faces:
        if f.calc_center_median().z < 0.026:
            ac.paint_faces(bm, [f], COL_VEIN)

    return ac.finalize_bmesh(bm)


def build_watabo():
    ac.reset_scene()

    bms = {
        "body": build_body_mesh(),
        "leg_L": build_leg_mesh(),
        "leg_R": build_leg_mesh(),
        "tuft_L": build_leaf_mesh(+1),
        "tuft_R": build_leaf_mesh(-1),
        "tuft": build_sprout_mesh(),
    }
    pivots = {
        "body": Vector((0.0, 0.0, 0.165)),
        "leg_L": Vector((0.052, 0.0, 0.044)),
        "leg_R": Vector((-0.052, 0.0, 0.044)),
        "tuft_L": Vector((0.095, 0.0, 0.246)),
        "tuft_R": Vector((-0.095, 0.0, 0.246)),
        "tuft": Vector((0.0, 0.0, 0.292)),
    }

    sockets_world = {
        "mouth": (0.0, -0.155, 0.140),
        "overhead": (0.0, 0.0, 0.48),
        "hit_center": (0.0, 0.0, 0.165),
        "ground": (0.0, 0.0, 0.0),
    }

    ac.normalize_and_export(
        bms, pivots, {}, sockets_world,
        mat_name="watabo_mat",
        out_glb=OUT_GLB,
        target_height=0.400,
        hover_m=0.0,
        recenter_xy=(0.0, 0.0),
    )


# ───────────────────────── ルート Z: 三面図から透過ビルボード 3 枚を切り出し ─────────────────────────
def build_billboards():
    """
    三面図（watabo_turnaround.png）から正面・横（左向き）・後ろを切り出し、
    外周からのフラッドフィルで背景を透過し、同一縮尺・高さ 512px・足もと下端揃えで保存する。
    """
    from PIL import Image

    src = Image.open(TURNAROUND_PNG).convert("RGBA")
    W, H = src.size
    px_src = src.load()
    bg_r, bg_g, bg_b, _ = px_src[10, 10]

    visited = bytearray(W * H)
    is_bg = bytearray(W * H)
    q = collections.deque()

    def is_bg_color(r, g, b, tol=28):
        return abs(r - bg_r) <= tol and abs(g - bg_g) <= tol and abs(b - bg_b) <= tol

    for x in range(W):
        for y in (0, H - 1):
            idx = y * W + x
            if not visited[idx] and is_bg_color(*px_src[x, y][:3]):
                visited[idx] = 1
                is_bg[idx] = 1
                q.append((x, y))
    for y in range(H):
        for x in (0, W - 1):
            idx = y * W + x
            if not visited[idx] and is_bg_color(*px_src[x, y][:3]):
                visited[idx] = 1
                is_bg[idx] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < W and 0 <= ny < H:
                idx = ny * W + nx
                if not visited[idx]:
                    r, g, b, _ = px_src[nx, ny]
                    if is_bg_color(r, g, b, tol=28):
                        visited[idx] = 1
                        is_bg[idx] = 1
                        q.append((nx, ny))

    out_rgba = src.copy()
    opx = out_rgba.load()
    for y in range(H):
        row_off = y * W
        for x in range(W):
            if is_bg[row_off + x]:
                opx[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, _ = opx[x, y]
                dist = max(abs(r - bg_r), abs(g - bg_g), abs(b - bg_b))
                if dist < 52:
                    has_bg_nb = False
                    for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                        if 0 <= nx < W and 0 <= ny < H and is_bg[ny * W + nx]:
                            has_bg_nb = True
                            break
                    if has_bg_nb:
                        alpha = max(0, min(255, int((dist - 24) / 28.0 * 255)))
                        opx[x, y] = (r, g, b, alpha)

    slices = [
        ("watabo_front.png", 0, int(W * 0.36)),
        ("watabo_side.png", int(W * 0.36), int(W * 0.64)),
        ("watabo_back.png", int(W * 0.64), W),
    ]
    crops = []
    max_h = 0
    max_w = 0
    for fname, x0, x1 in slices:
        sub = out_rgba.crop((x0, 0, x1, H))
        bbox = sub.getbbox()
        tight = sub.crop(bbox)
        crops.append((fname, tight))
        if tight.height > max_h:
            max_h = tight.height
        if tight.width > max_w:
            max_w = tight.width

    scale = 512.0 / max_h
    if int(math.ceil(max_w * scale)) <= 512:
        canvas_w = 512
    else:
        canvas_w = int(math.ceil(max_w * scale / 16.0)) * 16

    for fname, tight in crops:
        nw = max(1, int(round(tight.width * scale)))
        nh = max(1, int(round(tight.height * scale)))
        resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (canvas_w, 512), (0, 0, 0, 0))
        px_x = (canvas_w - nw) // 2
        px_y = 512 - nh
        canvas.paste(resized, (px_x, px_y), resized)
        out_p = os.path.join(BILLBOARD_DIR, fname)
        canvas.save(out_p, "PNG", optimize=True)
        print(f"[BILLBOARD] {fname}: {canvas.size} (drawn={nw}x{nh}, bottom-aligned) -> {out_p}")


if __name__ == "__main__":
    build_watabo()
    build_billboards()
    if "--compare" in sys.argv:
        ac.render_compare_views(OUT_GLB, TURNAROUND_PNG, COMPARE_PNG, "watabo")

