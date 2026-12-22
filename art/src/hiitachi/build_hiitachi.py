"""
ヒイタチ（hiitachi）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/hiitachi/build_hiitachi.py
  blender --background --python art/src/hiitachi/build_hiitachi.py -- --compare

仕様:
  - 発注書: art/jobs/mon_hiitachi.yaml
  - 出力先: public/models/monster/hiitachi.glb
  - 比較画像: art/concept/hiitachi/hiitachi_compare.png（--compare 指定時）
  - 単位: 1 = 1m、glTF 出力時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面・+X 左）
  - 高さ: 0.900m（足もと Z=0.000m 〜 巻き上がった尾の炎の先 Z=0.900m）
  - 部位: body, head, leg_FL, leg_FR, leg_BL, leg_BR, tail_01 -> tail_02 -> tail_03（親子階層）
  - 目印: mouth, overhead, hit_center, ground
  - 色: 頂点カラー（COLOR_0、バイト層に sRGB 値を直接記載）、材質は全部位で 1 個共用
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "hiitachi.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "hiitachi", "hiitachi_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "hiitachi", "hiitachi_compare.png")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

# パレット（発注書・三面図より）
COL_FUR = "#ea5429"
COL_FUR_DARK = "#b93329"
COL_WHITE = "#f5f5f6"
COL_FLAME_OUT = "#f57e32"
COL_FLAME_IN = "#fac862"
COL_DARK = "#451436"
COL_EYE_IRIS = "#8c2328"
COL_PURE_WHITE = "#ffffff"


def hex_to_rgba(hex_str):
    # bmesh のバイト色層には sRGB 値（16 進そのまま）を書く
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_shared_material(mat_name="hiitachi_mat"):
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


def add_ellipsoid(bm, center, radii, u_seg=12, v_seg=8, color=COL_FUR, smooth=True, rot_mat=None):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    c = Vector(center)
    for v in verts:
        p = Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]))
        if rot_mat is not None:
            p = rot_mat @ p
        v.co = p + c
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_elliptic_loft(bm, sections, segments=14, smooth=True, cap_start=True, cap_end=True,
                      top_color=COL_FUR, bottom_color=COL_WHITE, white_dir=(0.0, 0.0, -1.0)):
    """
    sections: list of dicts with keys:
      pos: (x, y, z)
      rx: float (横半径)
      rz: float (縦半径)
      white_frac: float in [0, 1]（white_dir 方向側をどれだけ白く塗るか。0 で全面 top_color）
    """
    n = len(sections)
    pts = [Vector(s["pos"]) for s in sections]
    wdir = Vector(white_dir).normalized()
    rings = []

    for i, sec in enumerate(sections):
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()

        # 右軸を常に +X 基準にし、上軸を tangent に直交させる
        right = Vector((1.0, 0.0, 0.0))
        up = tangent.cross(right)
        if up.length < 1e-5:
            up = Vector((0.0, 0.0, 1.0))
        else:
            up.normalize()
        # 背中側（概ね +Z、真上へ伸びる首なら +Y）が +up になるようにそろえる
        if abs(tangent.z) > 0.80:
            if up.y < 0:
                up = -up
        else:
            if up.z < 0:
                up = -up

        rx = sec["rx"]
        rz = sec["rz"]
        ring = []
        for s_idx in range(segments):
            th = 2.0 * math.pi * s_idx / segments
            p = pts[i] + right * (math.cos(th) * rx) + up * (math.sin(th) * rz)
            ring.append(bm.verts.new(p))
        rings.append((ring, pts[i], sec.get("white_frac", 0.0), sec.get("color", top_color),
                      Vector(sec.get("white_dir", white_dir)).normalized()))

    def color_for_face(f, center_pt, wf, c_top, wd):
        if wf <= 0.0:
            return c_top
        d = f.calc_center_median() - center_pt
        if d.length < 1e-6:
            return c_top
        d.normalize()
        # d と wd のなす角が wf * pi 以内なら白（wf=0.5 でちょうど半球が白）
        cos_thresh = math.cos(wf * math.pi)
        return bottom_color if d.dot(wd) >= cos_thresh else c_top

    all_faces = []
    for i in range(n - 1):
        r0, c0_pt, wf0, c0, wd0 = rings[i]
        r1, c1_pt, wf1, c1, wd1 = rings[i + 1]
        mid_pt = 0.5 * (c0_pt + c1_pt)
        wf = 0.5 * (wf0 + wf1)
        wd = (wd0 + wd1).normalized()
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r0[s_idx], r0[sn], r1[sn], r1[s_idx]))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, mid_pt, wf, c0, wd))

    if cap_start:
        t0 = (pts[1] - pts[0]).normalized()
        v0 = bm.verts.new(pts[0] - t0 * (min(sections[0]["rx"], sections[0]["rz"]) * 0.55))
        r0, c0_pt, wf0, c0, wd0 = rings[0]
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r0[sn], r0[s_idx], v0))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, c0_pt, wf0, c0, wd0))

    if cap_end:
        t1 = (pts[-1] - pts[-2]).normalized()
        v1 = bm.verts.new(pts[-1] + t1 * (min(sections[-1]["rx"], sections[-1]["rz"]) * 0.55))
        r1, c1_pt, wf1, c1, wd1 = rings[-1]
        for s_idx in range(segments):
            sn = (s_idx + 1) % segments
            f = bm.faces.new((r1[s_idx], r1[sn], v1))
            all_faces.append(f)
            paint_faces(bm, [f], color_for_face(f, c1_pt, wf1, c1, wd1))

    bmesh.ops.recalc_face_normals(bm, faces=all_faces)
    for f in all_faces:
        f.smooth = smooth
    return all_faces


def add_curved_tube(bm, points, radii_xz, segments=8, color=COL_FUR, smooth=True, cap_start=True, cap_end=True):
    """
    points: list of (x, y, z)
    radii_xz: list of (r_width, r_thick) 断面楕円（X=横幅, 垂直=厚み）
    """
    n = len(points)
    pts = [Vector(p) for p in points]
    rings = []
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        right = Vector((1.0, 0.0, 0.0))
        if abs(t.dot(right)) > 0.9:
            right = Vector((0.0, 1.0, 0.0))
        up = right.cross(t).normalized()
        right = t.cross(up).normalized()
        rw, rh = radii_xz[i]
        ring = []
        for s in range(segments):
            th = 2.0 * math.pi * s / segments
            ring.append(bm.verts.new(pts[i] + right * (math.cos(th) * rw) + up * (math.sin(th) * rh)))
        rings.append(ring)

    faces = []
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((r0[s], r0[sn], r1[sn], r1[s])))
    if cap_start:
        t0 = (pts[1] - pts[0]).normalized()
        v0 = bm.verts.new(pts[0] - t0 * (min(radii_xz[0]) * 0.5))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[0][sn], rings[0][s], v0)))
    if cap_end:
        t1 = (pts[-1] - pts[-2]).normalized()
        v1 = bm.verts.new(pts[-1] + t1 * (min(radii_xz[-1]) * 0.8))
        for s in range(segments):
            sn = (s + 1) % segments
            faces.append(bm.faces.new((rings[-1][s], rings[-1][sn], v1)))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return faces


def add_flame_plume(bm, points, widths, thicknesses, segments=6, outer_col=COL_FLAME_OUT, inner_col=COL_FLAME_IN):
    """
    厚みのあるしずく形の炎（橙の外側＋黄の内側コアを立体で色分け）。
    """
    radii_out = [(t, w) for w, t in zip(widths, thicknesses)]
    add_curved_tube(bm, points, radii_out, segments=segments, color=outer_col, smooth=True, cap_start=True, cap_end=True)

    if len(points) >= 3:
        in_pts = []
        in_rads = []
        n = len(points)
        for i in range(n - 1):
            p = Vector(points[i])
            if i == n - 2:
                p = Vector(points[i]).lerp(Vector(points[i + 1]), 0.40)
            in_pts.append(p)
            in_rads.append((thicknesses[i] * 1.15 + 0.0025, widths[i] * 0.58))
        add_curved_tube(bm, in_pts, in_rads, segments=segments, color=inner_col, smooth=True, cap_start=True, cap_end=True)


# ───────────────────────── 1. body（長い胴＋白い胸・腹＋腰） ─────────────────────────
def build_body_mesh():
    bm = new_bmesh()
    # 原点 (0, 0, 0) = 世界座標 (0, 0.0, 0.34)
    # 腹は真下 (0, 0, -1)、胸と首元は前下 (0, -0.85, -0.5) 方向を白く塗る！
    sections = [
        {"pos": (0.0, 0.37, -0.01), "rx": 0.048, "rz": 0.052, "white_frac": 0.00, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.31, 0.018), "rx": 0.108, "rz": 0.112, "white_frac": 0.14, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.21, 0.036), "rx": 0.116, "rz": 0.116, "white_frac": 0.26, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, 0.09, 0.026), "rx": 0.104, "rz": 0.100, "white_frac": 0.30, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.04, 0.010), "rx": 0.096, "rz": 0.096, "white_frac": 0.32, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.16, 0.018), "rx": 0.110, "rz": 0.114, "white_frac": 0.44, "white_dir": (0.0, -0.55, -0.85)},
        {"pos": (0.0, -0.24, 0.052), "rx": 0.112, "rz": 0.118, "white_frac": 0.50, "white_dir": (0.0, -0.82, -0.55)},
        {"pos": (0.0, -0.29, 0.105), "rx": 0.092, "rz": 0.096, "white_frac": 0.48, "white_dir": (0.0, -0.95, -0.30)},
    ]
    add_elliptic_loft(bm, sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── 2. head（首上＋精悍な顔＋丸耳＋鋭い目） ─────────────────────────
def build_head_mesh():
    bm = new_bmesh()
    # 原点 (0, 0, 0) = 首の付け根

    # 1. しなやかに立ち上がる首（喉側 -Y が真っ白、うなじ側 +Y が朱色）
    neck_sections = [
        {"pos": (0.0, 0.01, -0.025), "rx": 0.088, "rz": 0.090, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.02, 0.055), "rx": 0.082, "rz": 0.084, "white_frac": 0.46, "white_dir": (0.0, -1.0, -0.1)},
        {"pos": (0.0, -0.04, 0.130), "rx": 0.084, "rz": 0.082, "white_frac": 0.44, "white_dir": (0.0, -1.0, -0.2)},
    ]
    add_elliptic_loft(bm, neck_sections, segments=12, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)

    # 2. 頭蓋＋鼻づら（下あご・口元・ほお下 -Z が真っ白、額・頭頂・鼻筋 +Z が朱色）
    head_sections = [
        {"pos": (0.0, 0.050, 0.168), "rx": 0.080, "rz": 0.076, "white_frac": 0.00, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.020, 0.178), "rx": 0.104, "rz": 0.092, "white_frac": 0.34, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.095, 0.165), "rx": 0.096, "rz": 0.082, "white_frac": 0.44, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.168, 0.148), "rx": 0.068, "rz": 0.058, "white_frac": 0.48, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.228, 0.138), "rx": 0.038, "rz": 0.034, "white_frac": 0.50, "white_dir": (0.0, 0.0, -1.0)},
        {"pos": (0.0, -0.252, 0.136), "rx": 0.020, "rz": 0.018, "white_frac": 0.46, "white_dir": (0.0, 0.0, -1.0)},
    ]
    add_elliptic_loft(bm, head_sections, segments=14, smooth=True, top_color=COL_FUR, bottom_color=COL_WHITE)

    # 3. 小さな丸い耳（三面図どおりくっきり存在感ある丸耳、内側濃い赤 #b93329）
    for sx in (-1.0, 1.0):
        rot_e = Matrix.Rotation(sx * math.radians(-18), 3, "Y") @ Matrix.Rotation(sx * math.radians(15), 3, "Z")
        add_ellipsoid(
            bm, center=(sx * 0.086, 0.008, 0.252), radii=(0.042, 0.024, 0.046),
            u_seg=10, v_seg=7, color=COL_FUR, smooth=True, rot_mat=rot_e,
        )
        add_ellipsoid(
            bm, center=(sx * 0.083, -0.011, 0.249), radii=(0.027, 0.015, 0.030),
            u_seg=8, v_seg=5, color=COL_FUR_DARK, smooth=True, rot_mat=rot_e,
        )

    # 4. 鋭い目つき（正面・横の両方からハッキリ読みやすい大きめサイズ）
    for sx in (-1.0, 1.0):
        eye_rot = Matrix.Rotation(sx * math.radians(34), 3, "Z") @ Matrix.Rotation(sx * math.radians(-14), 3, "Y")
        # 濃いプラム色の鋭い目枠
        add_ellipsoid(
            bm, center=(sx * 0.072, -0.132, 0.178), radii=(0.030, 0.018, 0.023),
            u_seg=10, v_seg=6, color=COL_DARK, smooth=True, rot_mat=eye_rot,
        )
        # 白目（目尻寄り）
        add_ellipsoid(
            bm, center=(sx * 0.079, -0.134, 0.175), radii=(0.021, 0.015, 0.016),
            u_seg=8, v_seg=5, color=COL_PURE_WHITE, smooth=True, rot_mat=eye_rot,
        )
        # 鋭い瞳
        add_ellipsoid(
            bm, center=(sx * 0.070, -0.143, 0.178), radii=(0.017, 0.014, 0.019),
            u_seg=8, v_seg=5, color=COL_DARK, smooth=True, rot_mat=eye_rot,
        )
        # 瞳の赤茶アクセント＋白ハイライト点
        add_ellipsoid(
            bm, center=(sx * 0.071, -0.149, 0.173), radii=(0.009, 0.008, 0.010),
            u_seg=6, v_seg=4, color=COL_EYE_IRIS, smooth=True, rot_mat=eye_rot,
        )
        add_ellipsoid(
            bm, center=(sx * 0.066, -0.153, 0.186), radii=(0.006, 0.006, 0.0065),
            u_seg=6, v_seg=4, color=COL_PURE_WHITE, smooth=True, rot_mat=eye_rot,
        )

    # 5. 小さな黒い鼻先
    add_ellipsoid(bm, center=(0.0, -0.260, 0.144), radii=(0.018, 0.013, 0.012), u_seg=8, v_seg=5, color=COL_DARK, smooth=True)

    # 6. きりっと微笑む口線（左右）
    for sx in (-1.0, 1.0):
        m_pts = [
            (0.0, -0.252, 0.123),
            (sx * 0.024, -0.234, 0.119),
            (sx * 0.048, -0.200, 0.125),
        ]
        add_curved_tube(bm, m_pts, [(0.0038, 0.0038)] * 3, segments=5, color=COL_DARK, smooth=True)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── 3. 四つ足（leg_FL / leg_FR / leg_BL / leg_BR） ─────────────────────────
def build_front_leg_mesh(side_sign):
    """前脚。原点は肩の付け根 (0, 0, 0)。まっすぐ下ろして足先がわずかに前 (-Y) へ出る。"""
    bm = new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.022),
        (s * 0.005, 0.005, -0.070),
        (s * 0.006, 0.002, -0.165),
        (s * 0.004, -0.012, -0.250),
        (s * 0.004, -0.030, -0.285),
    ]
    rads = [
        (0.048, 0.055),
        (0.040, 0.044),
        (0.031, 0.034),
        (0.027, 0.030),
        (0.032, 0.042),
    ]
    add_curved_tube(bm, pts, rads, segments=10, color=COL_FUR, smooth=True)
    add_ellipsoid(bm, center=(s * 0.004, -0.048, -0.285), radii=(0.034, 0.044, 0.024), u_seg=8, v_seg=6, color=COL_FUR, smooth=True)

    for v in bm.verts:
        if v.co.z < -0.305:
            v.co.z = -0.305

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def build_back_leg_mesh(side_sign):
    """後ろ脚。原点は腰の付け根 (0, 0, 0)。太ももから飛節でわずかに後ろへ張り、まっすぐ立つ。"""
    bm = new_bmesh()
    s = side_sign
    pts = [
        (0.0, 0.0, 0.022),
        (s * 0.006, 0.020, -0.075),
        (s * 0.008, 0.056, -0.165),
        (s * 0.006, 0.036, -0.255),
        (s * 0.006, 0.010, -0.295),
    ]
    rads = [
        (0.056, 0.074),
        (0.045, 0.056),
        (0.031, 0.036),
        (0.026, 0.030),
        (0.032, 0.042),
    ]
    add_curved_tube(bm, pts, rads, segments=10, color=COL_FUR, smooth=True)
    add_ellipsoid(bm, center=(s * 0.006, -0.008, -0.297), radii=(0.034, 0.044, 0.024), u_seg=8, v_seg=6, color=COL_FUR, smooth=True)

    for v in bm.verts:
        if v.co.z < -0.318:
            v.co.z = -0.318

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── 4. 炎尾 3 節（tail_01 -> tail_02 -> tail_03） ─────────────────────────
def build_tail_01_mesh():
    """尾の付け根節：尻から後ろ下へすっと出て、大きく後ろ上へ巻き上がる（朱色の尾芯＋炎のヒレ）。"""
    bm = new_bmesh()
    core_pts = [
        (0.0, -0.02, 0.00),
        (0.0, 0.10, -0.045),
        (0.0, 0.22, -0.025),
        (0.0, 0.30, 0.060),
        (0.0, 0.30, 0.160),
    ]
    core_rads = [
        (0.038, 0.040),
        (0.031, 0.033),
        (0.029, 0.032),
        (0.030, 0.035),
        (0.030, 0.035),
    ]
    add_curved_tube(bm, core_pts, core_rads, segments=8, color=COL_FUR, smooth=True)

    add_flame_plume(
        bm,
        points=[(0.0, 0.18, -0.02), (0.0, 0.30, 0.01), (0.0, 0.39, 0.09), (0.0, 0.40, 0.16)],
        widths=[0.034, 0.052, 0.040, 0.007],
        thicknesses=[0.028, 0.036, 0.026, 0.006],
    )
    add_flame_plume(
        bm,
        points=[(0.0, 0.27, 0.06), (0.0, 0.35, 0.15), (0.0, 0.36, 0.25), (0.0, 0.33, 0.31)],
        widths=[0.036, 0.054, 0.038, 0.007],
        thicknesses=[0.028, 0.036, 0.024, 0.006],
    )

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm, Vector((0.0, 0.30, 0.160))


def build_tail_02_mesh():
    """尾の中節（tail_01 の子）：後ろから前上（背中側）へ優雅に S 字カーブしながら炎へ移行。"""
    bm = new_bmesh()
    core_pts = [
        (0.0, 0.01, -0.01),
        (0.0, -0.04, 0.075),
        (0.0, -0.14, 0.135),
        (0.0, -0.26, 0.190),
    ]
    core_rads = [
        (0.030, 0.036),
        (0.034, 0.040),
        (0.038, 0.046),
        (0.044, 0.054),
    ]
    add_curved_tube(bm, core_pts, core_rads, segments=8, color=COL_FLAME_OUT, smooth=True)

    add_curved_tube(
        bm,
        [(0.0, 0.01, -0.01), (0.0, -0.04, 0.065), (0.0, -0.11, 0.110)],
        [(0.027, 0.030), (0.023, 0.025), (0.015, 0.018)],
        segments=7, color=COL_FUR, smooth=True,
    )

    add_flame_plume(
        bm,
        points=[(0.0, -0.02, 0.05), (0.0, -0.09, 0.14), (0.0, -0.11, 0.24), (0.0, -0.08, 0.29)],
        widths=[0.038, 0.056, 0.038, 0.007],
        thicknesses=[0.030, 0.038, 0.026, 0.006],
    )
    add_flame_plume(
        bm,
        points=[(0.0, -0.12, 0.12), (0.0, -0.22, 0.18), (0.0, -0.29, 0.26), (0.0, -0.28, 0.31)],
        widths=[0.042, 0.062, 0.042, 0.008],
        thicknesses=[0.032, 0.042, 0.028, 0.006],
    )

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm, Vector((0.0, -0.26, 0.190))


def build_tail_03_mesh():
    """尾の先端節（tail_02 の子）：背中上から後ろ上へ大きく跳ね上がる炎の穂先。"""
    bm = new_bmesh()
    add_flame_plume(
        bm,
        points=[
            (0.0, 0.02, -0.01),
            (0.0, -0.04, 0.08),
            (0.0, 0.01, 0.17),
            (0.0, 0.11, 0.24),
            (0.0, 0.21, 0.29),
        ],
        widths=[0.056, 0.088, 0.082, 0.050, 0.008],
        thicknesses=[0.044, 0.060, 0.052, 0.032, 0.007],
        segments=8,
    )
    add_flame_plume(
        bm,
        points=[
            (0.0, -0.02, 0.04),
            (0.0, -0.10, 0.13),
            (0.0, -0.11, 0.21),
            (0.0, -0.07, 0.25),
        ],
        widths=[0.038, 0.050, 0.034, 0.006],
        thicknesses=[0.028, 0.034, 0.022, 0.005],
        segments=6,
    )
    add_flame_plume(
        bm,
        points=[
            (0.0, 0.01, 0.08),
            (0.0, 0.09, 0.14),
            (0.0, 0.16, 0.17),
            (0.0, 0.20, 0.22),
        ],
        widths=[0.036, 0.046, 0.030, 0.006],
        thicknesses=[0.026, 0.032, 0.020, 0.005],
        segments=6,
    )

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def make_object_from_bm(bm, obj_name, local_pos, shared_mat, parent=None):
    mesh = bpy.data.meshes.new(name=f"{obj_name}_mesh")
    bm.to_mesh(mesh)
    bm.free()
    if len(mesh.color_attributes) > 0:
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
    mesh.materials.append(shared_mat)
    obj = bpy.data.objects.new(name=obj_name, object_data=mesh)
    obj.location = Vector(local_pos)
    if parent is not None:
        obj.parent = parent
    bpy.context.collection.objects.link(obj)
    return obj


def build_hiitachi():
    reset_scene()
    shared_mat = create_shared_material("hiitachi_mat")

    body_bm = build_body_mesh()
    head_bm = build_head_mesh()
    leg_fl_bm = build_front_leg_mesh(+1)
    leg_fr_bm = build_front_leg_mesh(-1)
    leg_bl_bm = build_back_leg_mesh(+1)
    leg_br_bm = build_back_leg_mesh(-1)
    tail1_bm, tail2_rel = build_tail_01_mesh()
    tail2_bm, tail3_rel = build_tail_02_mesh()
    tail3_bm = build_tail_03_mesh()

    # 世界座標での各付け根位置
    world_pivots = {
        "body": Vector((0.0, 0.00, 0.34)),
        "head": Vector((0.0, -0.28, 0.43)),
        "leg_FL": Vector((0.072, -0.21, 0.305)),
        "leg_FR": Vector((-0.072, -0.21, 0.305)),
        "leg_BL": Vector((0.078, 0.22, 0.318)),
        "leg_BR": Vector((-0.078, 0.22, 0.318)),
        "tail_01": Vector((0.0, 0.36, 0.335)),
    }
    world_pivots["tail_02"] = world_pivots["tail_01"] + tail2_rel
    world_pivots["tail_03"] = world_pivots["tail_02"] + tail3_rel

    bms = {
        "body": body_bm,
        "head": head_bm,
        "leg_FL": leg_fl_bm,
        "leg_FR": leg_fr_bm,
        "leg_BL": leg_bl_bm,
        "leg_BR": leg_br_bm,
        "tail_01": tail1_bm,
        "tail_02": tail2_bm,
        "tail_03": tail3_bm,
    }

    # 全体高さ = 0.900m、足もと Z = 0.000m、4 本の足のまん中が原点 (X=0, Y=0) になるように正規化
    min_z, max_z = float("inf"), float("-inf")
    for k, bm in bms.items():
        p = world_pivots[k]
        for v in bm.verts:
            wz = v.co.z + p.z
            if wz < min_z:
                min_z = wz
            if wz > max_z:
                max_z = wz

    # 4 本の足の中心 Y
    feet_cy = 0.25 * (world_pivots["leg_FL"].y + world_pivots["leg_FR"].y + world_pivots["leg_BL"].y + world_pivots["leg_BR"].y)

    target_h = 0.900
    scale = target_h / (max_z - min_z)

    for k, bm in bms.items():
        p = world_pivots[k]
        world_pivots[k] = Vector((p.x * scale, (p.y - feet_cy) * scale, (p.z - min_z) * scale))
        for v in bm.verts:
            v.co *= scale

    tail2_rel_scaled = tail2_rel * scale
    tail3_rel_scaled = tail3_rel * scale

    objs = {}
    total_tris = 0
    for k in ("body", "head", "leg_FL", "leg_FR", "leg_BL", "leg_BR", "tail_01"):
        o = make_object_from_bm(bms[k], k, world_pivots[k], shared_mat)
        objs[k] = o
        total_tris += len(o.data.polygons)

    # 尾は tail_01 -> tail_02 -> tail_03 の順に親子にし、前の節とのつなぎ目を原点にする
    objs["tail_02"] = make_object_from_bm(bms["tail_02"], "tail_02", tail2_rel_scaled, shared_mat, parent=objs["tail_01"])
    total_tris += len(objs["tail_02"].data.polygons)
    objs["tail_03"] = make_object_from_bm(bms["tail_03"], "tail_03", tail3_rel_scaled, shared_mat, parent=objs["tail_02"])
    total_tris += len(objs["tail_03"].data.polygons)

    # 目印（空のノード）
    head_p = world_pivots["head"]
    body_p = world_pivots["body"]
    sockets = {
        "mouth": (0.0, head_p.y - 0.255 * scale, head_p.z + 0.130 * scale),  # 口の先（glTF +Z）
        "overhead": (0.0, 0.0, target_h + 0.08),                              # 尾の先より少し上
        "hit_center": (0.0, body_p.y, body_p.z),                              # 胴のまん中
        "ground": (0.0, 0.0, 0.0),                                            # 4 本の足のまん中（原点）
    }
    for s_name, loc in sockets.items():
        empty = bpy.data.objects.new(name=s_name, object_data=None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.06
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
    print(f"[EXPORT] hiitachi: tris={total_tris}, height=0.900m -> {OUT_GLB}")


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
    cam_data.ortho_scale = 1.48
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target = Vector((0.0, 0.08, 0.44))
    views = [
        ("Front (+Z)", (0.0, -2.8, 0.44)),
        ("Side (Left-facing)", (2.8, 0.08, 0.44)),
        ("Back (-Z)", (0.0, 2.8, 0.44)),
        ("3/4 View", (2.0, -1.9, 0.95)),
    ]

    tmp_dir = "/tmp/hiitachi_views"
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

    draw.text((20, 8), "Concept Turnaround (art/concept/hiitachi/hiitachi_turnaround.png)", fill=(40, 40, 40), font=font)
    canvas.paste(turn_resized, (0, bar_h))

    y_bar2 = bar_h + turn_h
    draw.text((20, y_bar2 + 8), "Exported GLB Re-imported Render (public/models/monster/hiitachi.glb)", fill=(40, 40, 40), font=font)
    for idx, (label, im) in enumerate(rendered):
        x0 = idx * 512
        canvas.paste(im, (x0, y_bar2 + bar_h))
        draw.rectangle([x0 + 8, y_bar2 + bar_h + 8, x0 + 270, y_bar2 + bar_h + 42], fill=(245, 245, 245))
        draw.text((x0 + 16, y_bar2 + bar_h + 12), label, fill=(35, 35, 35), font=font)

    canvas.save(COMPARE_PNG, "PNG", optimize=True)
    print(f"[COMPARE] Saved {COMPARE_PNG} ({canvas.size})")


if __name__ == "__main__":
    build_hiitachi()
    if "--compare" in sys.argv:
        render_compare()
