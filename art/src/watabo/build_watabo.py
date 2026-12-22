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
import random
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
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


def hex_to_rgba(hex_str):
    # bmesh のバイト色層には sRGB 値（16 進そのまま）を書く
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_shared_material(mat_name="watabo_mat"):
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    bsdf.inputs["Roughness"].default_value = 1.0
    links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def new_bmesh():
    bm = bmesh.new()
    bm.loops.layers.color.new("Col")
    return bm


def paint_faces(bm, faces, hex_color):
    layer = bm.loops.layers.color["Col"]
    rgba = hex_to_rgba(hex_color)
    for f in faces:
        if f.is_valid:
            for loop in f.loops:
                loop[layer] = rgba


def add_ellipsoid(bm, center, radii, u_seg=14, v_seg=10, color=COL_CREAM, smooth=True):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for v in verts:
        v.co = Vector((
            v.co.x * radii[0] + center[0],
            v.co.y * radii[1] + center[1],
            v.co.z * radii[2] + center[2],
        ))
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_tube_along_path(bm, points, radii, segments=8, color=COL_LEAF, smooth=True, cap_ends=True):
    """点列 points に沿って滑らかな断面円チューブを生成する（くるり芽・猫口など）"""
    n = len(points)
    if n < 2:
        return []
    pts = [Vector(p) for p in points]
    rings = []

    prev_up = Vector((0.0, 1.0, 0.0))
    for i in range(n):
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()

        # 平行移動フレームでねじれを防ぐ
        if abs(tangent.dot(prev_up)) > 0.92:
            prev_up = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.8 else Vector((0.0, 0.0, 1.0))
        side = tangent.cross(prev_up).normalized()
        up = side.cross(tangent).normalized()
        prev_up = up

        r = radii[i]
        ring = []
        for s in range(segments):
            ang = 2.0 * math.pi * s / segments
            offset = (side * math.cos(ang) + up * math.sin(ang)) * r
            ring.append(bm.verts.new(pts[i] + offset))
        rings.append(ring)

    faces = []
    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((r0[s], r0[sn], r1[sn], r1[s])))

    if cap_ends:
        # 両端を小さな丸みキャップで閉じる
        t0 = (pts[1] - pts[0]).normalized()
        v_start = bm.verts.new(pts[0] - t0 * (radii[0] * 0.5))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[0][sn], rings[0][s], v_start)))

        t1 = (pts[-1] - pts[-2]).normalized()
        v_end = bm.verts.new(pts[-1] + t1 * (radii[-1] * 0.7))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[-1][s], rings[-1][sn], v_end)))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return faces


# ───────────────────────── body（丸い綿毛の玉＋顔） ─────────────────────────
def build_body_mesh():
    bm = new_bmesh()
    RX, RY, RZ = 0.145, 0.138, 0.138

    # 1. 丸い綿毛の玉（滑らかな球に、縁だけやさしくふわふわ波を付ける）
    ret = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=12, radius=1.0)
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
    paint_faces(bm, b_faces, COL_CREAM)

    def front_y(x, z):
        t = 1.0 - (x / RX) ** 2 - (z / RZ) ** 2
        return -RY * math.sqrt(max(0.05, t))

    # 2. つぶらな大きな目（左右対称）
    for sx in (-1.0, 1.0):
        ex = sx * 0.045
        ez = 0.008
        ey = front_y(ex, ez) - 0.004
        add_ellipsoid(bm, (ex, ey, ez), (0.019, 0.010, 0.022), u_seg=10, v_seg=7, color=COL_DARK, smooth=True)
        add_ellipsoid(bm, (ex, ey - 0.006, ez - 0.008), (0.012, 0.006, 0.009), u_seg=8, v_seg=5, color=COL_EYE_IRIS, smooth=True)
        add_ellipsoid(bm, (ex - 0.005, ey - 0.009, ez + 0.007), (0.0055, 0.004, 0.006), u_seg=6, v_seg=4, color=COL_WHITE, smooth=True)

    # 3. 桃色のほお（左右）
    for sx in (-1.0, 1.0):
        cx = sx * 0.069
        cz = -0.022
        cy = front_y(cx, cz) - 0.003
        add_ellipsoid(bm, (cx, cy, cz), (0.0165, 0.006, 0.010), u_seg=8, v_seg=5, color=COL_CHEEK, smooth=True)

    # 4. 小さな桃色の鼻
    ny = front_y(0.0, -0.010) - 0.004
    add_ellipsoid(bm, (0.0, ny, -0.010), (0.0065, 0.0045, 0.0045), u_seg=6, v_seg=4, color=COL_CHEEK, smooth=True)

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
        add_tube_along_path(bm, m_pts, m_rads, segments=5, color=COL_DARK, smooth=True)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── leg_L / leg_R（短い足、原点は体の下との付け根） ─────────────────────────
def build_leg_mesh():
    bm = new_bmesh()
    pts = [
        (0.0, 0.0, 0.008),
        (0.0, -0.002, -0.014),
        (0.0, -0.006, -0.032),
        (0.0, -0.008, -0.040),
    ]
    rads = [0.025, 0.022, 0.0185, 0.0155]
    add_tube_along_path(bm, pts, rads, segments=8, color=COL_CREAM, smooth=True)
    for v in bm.verts:
        if v.co.z < -0.044:
            v.co.z = -0.044

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── tuft_L / tuft_R（左右の大きな緑の葉、原点は頭との付け根） ─────────────────────────
def build_leaf_mesh(side_sign):
    """
    side_sign = +1: tuft_L（本人左 +X、正面から見て右の葉）
    side_sign = -1: tuft_R（本人右 -X、正面から見て左の葉）
    原点は頭との付け根 (0, 0, 0)。斜め上外方向へ伸び、少し外向きにひねって横顔でもふっくら見せる。
    """
    bm = new_bmesh()
    s = side_sign

    L = 0.175
    ang = math.radians(40.0)
    # 長手方向（わずかに後方へ傾ける）
    axis_u = Vector((s * math.cos(ang), 0.12, math.sin(ang))).normalized()
    # 幅方向（Z 軸まわりに約 28° 外向きにひねることで、横顔でも葉のふっくらした面が見える）
    raw_v = Vector((-s * math.sin(ang), 0.0, math.cos(ang))).normalized()
    yaw = Matrix.Rotation(s * math.radians(-28.0), 3, axis_u)
    axis_v = (yaw @ raw_v).normalized()
    axis_n = axis_u.cross(axis_v).normalized()
    if axis_n.y > 0:
        axis_n = -axis_n

    u_steps = [0.0, 0.18, 0.38, 0.58, 0.78, 0.92, 1.0]
    w_prof = [0.014, 0.046, 0.062, 0.058, 0.042, 0.020, 0.002]
    t_prof = [0.009, 0.015, 0.016, 0.014, 0.010, 0.006, 0.002]
    arch_prof = [0.0, 0.005, 0.009, 0.009, 0.005, 0.001, -0.004]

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

    v_root = bm.verts.new(axis_u * (-0.008))
    v_tip = bm.verts.new(axis_u * (L + 0.005) + axis_n * (-0.005))
    for k in range(segs):
        kn = (k + 1) % segs
        leaf_faces.append(bm.faces.new((rings[0][kn], rings[0][k], v_root)))
        leaf_faces.append(bm.faces.new((rings[-1][k], rings[-1][kn], v_tip)))

    bmesh.ops.recalc_face_normals(bm, faces=leaf_faces)
    for f in leaf_faces:
        f.smooth = True
    paint_faces(bm, leaf_faces, COL_LEAF)

    def leaf_surf(u, v_frac, side_n):
        idx = min(len(u_steps) - 2, max(0, int(u * (len(u_steps) - 1))))
        u0, u1 = u_steps[idx], u_steps[idx + 1]
        f = (u - u0) / max(1e-5, u1 - u0)
        w = w_prof[idx] * (1 - f) + w_prof[idx + 1] * f
        t = t_prof[idx] * (1 - f) + t_prof[idx + 1] * f
        arch = arch_prof[idx] * (1 - f) + arch_prof[idx + 1] * f
        th_n = t * math.sqrt(max(0.05, 1.0 - v_frac * v_frac))
        return axis_u * (u * L) + axis_v * (v_frac * w) + axis_n * (arch + side_n * (th_n + 0.0025))

    # 表裏両面の立体葉脈（軽量 4 角チューブ）
    for side_n in (+1.0, -1.0):
        main_pts = [leaf_surf(u, 0.0, side_n) for u in (0.08, 0.35, 0.65, 0.88)]
        add_tube_along_path(bm, main_pts, [0.0036, 0.0032, 0.0025, 0.0015], segments=4, color=COL_VEIN, smooth=True, cap_ends=False)
        for u_base, u_end in ((0.28, 0.50), (0.52, 0.72)):
            for sv in (-1.0, 1.0):
                s_pts = [leaf_surf(u_base, 0.0, side_n), leaf_surf(u_end, sv * 0.72, side_n)]
                add_tube_along_path(bm, s_pts, [0.0024, 0.0014], segments=4, color=COL_VEIN, smooth=True, cap_ends=False)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── tuft（てっぺんのくるりと巻いた芽、原点は頭頂の付け根） ─────────────────────────
def build_sprout_mesh():
    bm = new_bmesh()
    pts = [
        (0.000, 0.000, -0.008),
        (-0.013, 0.000, 0.020),
        (-0.027, 0.000, 0.052),
        (-0.024, 0.000, 0.084),
        (-0.004, 0.000, 0.102),
        (0.021, 0.000, 0.102),
        (0.038, 0.000, 0.084),
        (0.038, 0.000, 0.062),
        (0.023, 0.000, 0.048),
        (0.007, 0.000, 0.052),
        (0.005, 0.000, 0.066),
    ]
    rads = [0.0115, 0.011, 0.0115, 0.013, 0.014, 0.014, 0.0135, 0.0125, 0.011, 0.010, 0.009]
    add_tube_along_path(bm, pts, rads, segments=7, color=COL_LEAF, smooth=True)

    for f in bm.faces:
        if f.calc_center_median().z < 0.022:
            paint_faces(bm, [f], COL_VEIN)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def make_object_from_bm(bm, obj_name, pivot, shared_mat):
    mesh = bpy.data.meshes.new(name=f"{obj_name}_mesh")
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
    mesh.materials.append(shared_mat)
    obj = bpy.data.objects.new(name=obj_name, object_data=mesh)
    obj.location = Vector(pivot)
    bpy.context.collection.objects.link(obj)
    return obj


def build_watabo():
    reset_scene()
    shared_mat = create_shared_material("watabo_mat")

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
        "tuft_L": Vector((0.095, 0.0, 0.252)),
        "tuft_R": Vector((-0.095, 0.0, 0.252)),
        "tuft": Vector((0.0, 0.0, 0.292)),
    }

    # 全体高さ = 0.400m、足もと Z = 0.000m に厳密正規化
    min_z, max_z = float("inf"), float("-inf")
    min_x, max_x = float("inf"), float("-inf")
    for k, bm in bms.items():
        p = pivots[k]
        for v in bm.verts:
            wx = v.co.x + p.x
            wz = v.co.z + p.z
            if wz < min_z:
                min_z = wz
            if wz > max_z:
                max_z = wz
            if wx < min_x:
                min_x = wx
            if wx > max_x:
                max_x = wx

    target_h = 0.400
    scale = target_h / (max_z - min_z)
    cx = (min_x + max_x) * 0.5

    for k, bm in bms.items():
        p = pivots[k]
        pivots[k] = Vector(((p.x - cx) * scale, p.y * scale, (p.z - min_z) * scale))
        for v in bm.verts:
            v.co *= scale

    total_tris = 0
    for k in ("body", "leg_L", "leg_R", "tuft_L", "tuft_R", "tuft"):
        o = make_object_from_bm(bms[k], k, pivots[k], shared_mat)
        total_tris += len(o.data.polygons)

    body_c = pivots["body"]
    sockets = {
        "mouth": (0.0, -0.155 * scale, body_c.z - 0.025 * scale),  # 口の少し前（glTF +Z）
        "overhead": (0.0, 0.0, target_h + 0.055),                  # 芽の先より少し上
        "hit_center": (0.0, 0.0, body_c.z),                        # 玉のまん中
        "ground": (0.0, 0.0, 0.0),                                 # 足もとの原点
    }
    for s_name, loc in sockets.items():
        empty = bpy.data.objects.new(name=s_name, object_data=None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.05
        empty.location = Vector(loc)
        bpy.context.collection.objects.link(empty)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_colors=True,
        export_attributes=True,
        export_normals=True,
        export_texcoords=False,
    )
    print(f"[EXPORT] watabo: tris={total_tris}, height=0.400m -> {OUT_GLB}")


# ───────────────────────── ルート Z: 三面図から透過ビルボード 3 枚を切り出し ─────────────────────────
def build_billboards():
    """
    三面図（watabo_turnaround.png）から正面・横（左向き）・後ろを切り出し、
    外周からのフラッドフィルで背景を透過し、同一縮尺・高さ 512px・足もと下端揃えで保存する。
    """
    from PIL import Image

    src = Image.open(TURNAROUND_PNG).convert("RGBA")
    W, H = src.size
    # 三面図の 3 領域（左: front, 中央: side, 右: back）
    # 背景色サンプル（左上角）
    px_src = src.load()
    bg_r, bg_g, bg_b, _ = px_src[10, 10]

    # 全体から外周連結の背景領域を BFS で特定（内部の白い目ハイライト等は絶対に消さない）
    visited = bytearray(W * H)
    is_bg = bytearray(W * H)
    q = collections.deque()

    def is_bg_color(r, g, b, tol=28):
        return abs(r - bg_r) <= tol and abs(g - bg_g) <= tol and abs(b - bg_b) <= tol

    # 4 辺をシードにする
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

    # 透過マスク適用＋背景に隣接する 1px 縁のアンチエイリアス処理
    out_rgba = src.copy()
    opx = out_rgba.load()
    for y in range(H):
        row_off = y * W
        for x in range(W):
            if is_bg[row_off + x]:
                opx[x, y] = (0, 0, 0, 0)
            else:
                # 隣接に背景があり色が背景寄りなら半透明化してフリンジ軽減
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

    # 3 つのビューを X 範囲で分割し、それぞれのタイトなバウンディングボックスを計測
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

    # 3 枚とも同じ縮尺で絵の高さ = 512px にそろえ、足もとを下端 (y=512) に合わせる
    scale = 512.0 / max_h
    canvas_w = max(512, int(math.ceil(max_w * scale)) + 16)
    # 2 の累乗・正方形に収まるなら 512x512（もし幅が 512 超なら少し広げるが、ワタボウシはほぼ 1:1 なので確認）
    # 絵の高さ 512px（発注書: 絵の高さは 512px、3 枚とも同じ縮尺で足もとを下の端にそろえる）
    # 幅も 512px に収めるか、または実幅を保つ。幅が 512px を超える場合は幅に合わせる（例: 640x512）
    if int(math.ceil(max_w * scale)) <= 512:
        canvas_w = 512
    else:
        # 512 の範囲に収まるなら 512、超える場合は 640（偶数）
        canvas_w = int(math.ceil(max_w * scale / 16.0)) * 16

    for fname, tight in crops:
        nw = max(1, int(round(tight.width * scale)))
        nh = max(1, int(round(tight.height * scale)))
        resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (canvas_w, 512), (0, 0, 0, 0))
        px_x = (canvas_w - nw) // 2
        px_y = 512 - nh  # 足もとを下端にピタッとそろえる
        canvas.paste(resized, (px_x, px_y), resized)
        out_p = os.path.join(BILLBOARD_DIR, fname)
        canvas.save(out_p, "PNG", optimize=True)
        print(f"[BILLBOARD] {fname}: {canvas.size} (drawn={nw}x{nh}, bottom-aligned) -> {out_p}")


def render_compare():
    """書き出した .glb を Blender に読み戻し、4 視点描画と三面図を並べた比較画像を作る。"""
    from PIL import Image, ImageDraw, ImageFont

    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.72, 0.72, 0.72, 1.0)
    bg.inputs[1].default_value = 0.9

    for name, energy, rot in [
        ("Key", 2.3, (40, 15, -35)),
        ("Fill", 1.2, (55, 0, 145)),
    ]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    bpy.ops.import_scene.gltf(filepath=OUT_GLB)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.56
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target = Vector((0.0, 0.0, 0.20))
    views = [
        ("Front (+Z)", (0.0, -1.5, 0.20)),
        ("Side (Left-facing)", (1.5, 0.0, 0.20)),
        ("Back (-Z)", (0.0, 1.5, 0.20)),
        ("3/4 View", (1.05, -1.10, 0.42)),
    ]

    tmp_dir = "/tmp/watabo_views"
    os.makedirs(tmp_dir, exist_ok=True)
    rendered = []
    for i, (label, pos) in enumerate(views):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        p = os.path.join(tmp_dir, f"v{i}.png")
        scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        rendered.append((label, Image.open(p).convert("RGB")))

    turn = Image.open(TURNAROUND_PNG).convert("RGB")
    W = 2048
    turn_h = int(turn.height * (W / turn.width))
    turn_resized = turn.resize((W, turn_h), Image.Resampling.LANCZOS)

    row2_h = 512
    bar_h = 44
    canvas = Image.new("RGB", (W, bar_h + turn_h + bar_h + row2_h), (235, 235, 235))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 24)
    except Exception:
        font = ImageFont.load_default()

    draw.text((20, 8), "Concept Turnaround (art/concept/watabo/watabo_turnaround.png)", fill=(40, 40, 40), font=font)
    canvas.paste(turn_resized, (0, bar_h))

    y_bar2 = bar_h + turn_h
    draw.text((20, y_bar2 + 8), "Exported GLB Re-imported Render (public/models/monster/watabo.glb)", fill=(40, 40, 40), font=font)
    for idx, (label, im) in enumerate(rendered):
        x0 = idx * 512
        canvas.paste(im, (x0, y_bar2 + bar_h))
        draw.rectangle([x0 + 8, y_bar2 + bar_h + 8, x0 + 270, y_bar2 + bar_h + 42], fill=(245, 245, 245))
        draw.text((x0 + 16, y_bar2 + bar_h + 12), label, fill=(35, 35, 35), font=font)

    canvas.save(COMPARE_PNG, "PNG", optimize=True)
    print(f"[COMPARE] Saved {COMPARE_PNG} ({canvas.size})")


if __name__ == "__main__":
    build_watabo()
    build_billboards()
    if "--compare" in sys.argv:
        render_compare()
