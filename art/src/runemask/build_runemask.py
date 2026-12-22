"""
ルーンマスク（runemask）を Blender でコード造形して .glb に書き出すスクリプト。

実行方法（リポジトリ直下から）:
  blender --background --python art/src/runemask/build_runemask.py
  blender --background --python art/src/runemask/build_runemask.py -- --compare

仕様:
  - 発注書: art/jobs/mon_runemask.yaml
  - 出力先: public/models/monster/runemask.glb
  - 比較画像: art/concept/runemask/runemask_compare.png（--compare 指定時）
  - 単位: 1 = 1m、glTF 出力時は +Y 上・+Z 正面（Blender 内部では +Z 上・-Y 正面・+X 左）
  - 高さ: 1.000m、浮遊高さ hover_m: 0.400m（Blender Z: 0.400m 〜 1.400m、原点は地面）
  - 部位: body（仮面＋苔）, arm_L（左浮遊手）, arm_R（右浮遊手）
  - 目印: mouth, overhead, hit_center, ground
  - 色: 頂点カラー（COLOR_0、バイト層に sRGB 値を直接記載）、材質は全部位で 1 個共用
"""

import math
import os
import random
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "monster", "runemask.glb")
TURNAROUND_PNG = os.path.join(REPO_ROOT, "art", "concept", "runemask", "runemask_turnaround.png")
COMPARE_PNG = os.path.join(REPO_ROOT, "art", "concept", "runemask", "runemask_compare.png")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

# パレット（発注書・三面図より）
COL_STONE = "#727378"
COL_STONE_DARK = "#4a4c50"
COL_STONE_DEEP = "#34363b"
COL_STONE_LIGHT = "#a59f9a"
COL_STONE_MID = "#86878c"
COL_RUNE = "#57e9dd"
COL_WHITE = "#ffffff"
COL_MOSS = "#7b9b2f"
COL_MOSS_LIGHT = "#8fb339"


def hex_to_rgba(hex_str):
    # bmesh のバイト色層には sRGB 値（16 進そのまま）を書く（glTF 書き出し時に 1 回だけリニア変換される）
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_shared_material(mat_name="runemask_mat"):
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


def ellipsoid_y(x, z, rx, ry, rz, side):
    """楕円面 (x/rx)^2 + (y/ry)^2 + (z/rz)^2 = 1 の y 座標（side=-1 が正面 -Y、+1 が背面 +Y）"""
    t = 1.0 - (x / rx) ** 2 - (z / rz) ** 2
    if t <= 0.0:
        return 0.0
    return side * ry * math.sqrt(t)


def add_ellipsoid_chunk(bm, center, radii, subdivisions=2, noise=0.0, rng=None,
                        color=COL_STONE, smooth=False):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for v in verts:
        p = v.co.copy()
        if noise > 0.0 and rng is not None:
            p *= 1.0 + rng.uniform(-noise, noise)
        v.co = Vector((
            p.x * radii[0] + center[0],
            p.y * radii[1] + center[1],
            p.z * radii[2] + center[2],
        ))
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return verts, faces


def add_curved_stone_plate(bm, poly_xz, rx, ry, rz, side, inset_r=0.015, extrude=0.022,
                           color=COL_STONE, smooth=False):
    """
    2D 多角形 poly_xz（(x, z) の反時計回り頂点列）を楕円面上に投影し、
    厚み・面取り段差のある石プレートを作る（割れ目の隙間を立体表現）。
    """
    n = len(poly_xz)
    cx = sum(p[0] for p in poly_xz) / n
    cz = sum(p[1] for p in poly_xz) / n

    back_vs = []
    front_vs = []
    for (px, pz) in poly_xz:
        # わずかに内側に縮めて割れ目の隙間を作る
        dx, dz = px - cx, pz - cz
        dlen = math.hypot(dx, dz)
        if dlen > 1e-6:
            qx = px - (dx / dlen) * inset_r
            qz = pz - (dz / dlen) * inset_r
        else:
            qx, qz = px, pz

        # 楕円の内側にクランプ
        r2 = (qx / rx) ** 2 + (qz / rz) ** 2
        if r2 > 0.97:
            s = math.sqrt(0.97 / r2)
            qx *= s
            qz *= s

        y_base = ellipsoid_y(qx, qz, rx, ry, rz, side)
        # 法線方向へ押し出し
        nx = qx / (rx * rx)
        ny = y_base / (ry * ry) if abs(y_base) > 1e-5 else side / ry
        nz = qz / (rz * rz)
        nvec = Vector((nx, ny, nz)).normalized()

        # 裏側（コアに少し埋め込む）と表側（段差を付けて張り出す）
        p_back = Vector((qx, y_base, qz)) - nvec * 0.022
        p_front = Vector((qx, y_base, qz)) + nvec * extrude
        back_vs.append(bm.verts.new(p_back))
        front_vs.append(bm.verts.new(p_front))

    # 表面中心頂点（楕円の膨らみを保つため）
    cy = ellipsoid_y(cx, cz, rx, ry, rz, side)
    cn = Vector((cx / (rx * rx), cy / (ry * ry) if abs(cy) > 1e-5 else side / ry, cz / (rz * rz))).normalized()
    v_fc = bm.verts.new(Vector((cx, cy, cz)) + cn * (extrude + 0.005))
    v_bc = bm.verts.new(Vector((cx, cy, cz)) - cn * 0.022)

    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append(bm.faces.new((front_vs[i], front_vs[j], v_fc)))
        faces.append(bm.faces.new((back_vs[j], back_vs[i], v_bc)))
        faces.append(bm.faces.new((back_vs[i], back_vs[j], front_vs[j], front_vs[i])))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return faces


def add_surface_ribbon(bm, pts_xz, rx, ry, rz, side, width=0.018, lift=0.006, depth=0.007,
                       color=COL_RUNE, closed=False):
    """
    2D ポリライン pts_xz を楕円面上に投影し、表面から lift だけ浮かせた立体リボン（ルーン線）を作る。
    """
    if len(pts_xz) < 2:
        return []

    def surf_pt_and_n(x, z):
        r2 = (x / rx) ** 2 + (z / rz) ** 2
        if r2 > 0.96:
            s = math.sqrt(0.96 / r2)
            x, z = x * s, z * s
        y = ellipsoid_y(x, z, rx, ry, rz, side)
        n = Vector((x / (rx * rx), y / (ry * ry) if abs(y) > 1e-5 else side / ry, z / (rz * rz))).normalized()
        return Vector((x, y, z)), n

    seg_count = len(pts_xz) if closed else len(pts_xz) - 1
    all_faces = []
    hw = width * 0.5

    for idx in range(seg_count):
        a = pts_xz[idx]
        b = pts_xz[(idx + 1) % len(pts_xz)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        slen = math.hypot(dx, dz)
        if slen < 1e-5:
            continue
        tx, tz = dx / slen, dz / slen
        # 端を少し伸ばして角をつなぐ（マイター風の重なり）
        ext = hw * 0.85
        ax, az = a[0] - tx * ext, a[1] - tz * ext
        bx, bz = b[0] + tx * ext, b[1] + tz * ext
        px, pz = -tz * hw, tx * hw

        corners_2d = [
            (ax - px, az - pz),
            (bx - px, bz - pz),
            (bx + px, bz + pz),
            (ax + px, az + pz),
        ]
        f_vs = []
        b_vs = []
        for cx, cz in corners_2d:
            sp, sn = surf_pt_and_n(cx, cz)
            f_vs.append(bm.verts.new(sp + sn * (lift + depth)))
            b_vs.append(bm.verts.new(sp + sn * lift))

        fs = [
            bm.faces.new((f_vs[0], f_vs[1], f_vs[2], f_vs[3])),
            bm.faces.new((b_vs[3], b_vs[2], b_vs[1], b_vs[0])),
            bm.faces.new((b_vs[0], b_vs[1], f_vs[1], f_vs[0])),
            bm.faces.new((b_vs[1], b_vs[2], f_vs[2], f_vs[1])),
            bm.faces.new((b_vs[2], b_vs[3], f_vs[3], f_vs[2])),
            bm.faces.new((b_vs[3], b_vs[0], f_vs[0], f_vs[3])),
        ]
        bmesh.ops.recalc_face_normals(bm, faces=fs)
        for f in fs:
            f.smooth = False
        all_faces.extend(fs)

    paint_faces(bm, all_faces, color)
    return all_faces


def add_disc_on_front(bm, center_xz, radius_xz, rx, ry, rz, side, lift=0.008, depth=0.010,
                      segments=16, color=COL_RUNE, smooth=False):
    """楕円面の正面/背面に沿った立体ディスク（ひとつ目・瞳点など）"""
    cx, cz = center_xz
    rad_x, rad_z = radius_xz
    front_vs = []
    back_vs = []

    def pt_n(x, z):
        y = ellipsoid_y(x, z, rx, ry, rz, side)
        n = Vector((x / (rx * rx), y / (ry * ry) if abs(y) > 1e-5 else side / ry, z / (rz * rz))).normalized()
        return Vector((x, y, z)), n

    for i in range(segments):
        ang = 2.0 * math.pi * i / segments
        px = cx + math.cos(ang) * rad_x
        pz = cz + math.sin(ang) * rad_z
        sp, sn = pt_n(px, pz)
        front_vs.append(bm.verts.new(sp + sn * (lift + depth)))
        back_vs.append(bm.verts.new(sp + sn * lift))

    csp, csn = pt_n(cx, cz)
    v_fc = bm.verts.new(csp + csn * (lift + depth * 1.35))
    v_bc = bm.verts.new(csp + csn * lift)

    faces = []
    for i in range(segments):
        j = (i + 1) % segments
        faces.append(bm.faces.new((front_vs[i], front_vs[j], v_fc)))
        faces.append(bm.faces.new((back_vs[j], back_vs[i], v_bc)))
        faces.append(bm.faces.new((back_vs[i], back_vs[j], front_vs[j], front_vs[i])))

    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.smooth = smooth
    paint_faces(bm, faces, color)
    return faces


def add_capsule(bm, p0, p1, r0, r1, segments=8, color=COL_STONE, smooth=False):
    """2 点 p0 -> p1 を結ぶ両端丸めのカプセル（指・アーチ等）"""
    p0 = Vector(p0)
    p1 = Vector(p1)
    vec = p1 - p0
    length = vec.length
    if length < 1e-5:
        return []
    quat = vec.normalized().to_track_quat("Z", "Y")
    rot = quat.to_matrix().to_4x4()

    # 胴体（円錐台）
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segments,
        radius1=r0, radius2=r1, depth=length,
    )
    verts = ret["verts"]
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(p0) @ rot @ Matrix.Translation((0, 0, length * 0.5)), verts=verts)

    # 先端キャップ（丸み）
    ret_tip = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r1)
    t_verts = ret_tip["verts"]
    t_set = set(t_verts)
    t_faces = [f for f in bm.faces if all(v in t_set for v in f.verts)]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(p1), verts=t_verts)

    all_f = faces + t_faces
    bmesh.ops.recalc_face_normals(bm, faces=all_f)
    for f in all_f:
        f.smooth = smooth
    paint_faces(bm, all_f, color)
    return all_f


# ───────────────────────── body（石の仮面＋ルーン＋苔） ─────────────────────────
def build_body_mesh(rng):
    bm = new_bmesh()
    # 仮面の楕円サイズ（ローカル座標、中心 (0,0,0)）
    RX, RY, RZ = 0.395, 0.205, 0.395

    # 1. コア（割れ目の奥に見える暗い石の土台）
    ret = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    c_verts = ret["verts"]
    c_set = set(c_verts)
    c_faces = [f for f in bm.faces if all(v in c_set for v in f.verts)]
    for v in c_verts:
        v.co = Vector((v.co.x * (RX - 0.004), v.co.y * (RY - 0.006), v.co.z * (RZ - 0.004)))
    bmesh.ops.recalc_face_normals(bm, faces=c_faces)
    for f in c_faces:
        f.smooth = False
    paint_faces(bm, c_faces, COL_STONE_DARK)

    # 2. 正面側の大きな石プレート（6 枚、割れ目のすき間と段差を立体表現）
    front_plates = [
        # 左上（明るい石）
        ([(-0.37, 0.04), (-0.31, 0.25), (-0.11, 0.37), (-0.12, 0.12), (-0.28, 0.02)], COL_STONE_LIGHT, 0.024),
        # ひたい中央（渦ルーン台座）
        ([(-0.11, 0.14), (-0.11, 0.37), (0.11, 0.37), (0.11, 0.14)], COL_STONE_MID, 0.028),
        # 右上（苔の下の石）
        ([(0.12, 0.12), (0.11, 0.37), (0.31, 0.25), (0.37, 0.04), (0.28, 0.02)], COL_STONE, 0.022),
        # 左ほお
        ([(-0.37, 0.01), (-0.27, -0.02), (-0.11, -0.10), (-0.13, -0.34), (-0.31, -0.22)], COL_STONE, 0.022),
        # 右ほお
        ([(0.27, -0.02), (0.37, 0.01), (0.31, -0.22), (0.13, -0.34), (0.11, -0.10)], COL_STONE, 0.022),
        # あご中央
        ([(-0.12, -0.10), (0.12, -0.10), (0.13, -0.36), (0.0, -0.39), (-0.13, -0.36)], COL_STONE, 0.025),
    ]
    for poly, col, ext in front_plates:
        add_curved_stone_plate(bm, poly, RX, RY, RZ, side=-1, inset_r=0.011, extrude=ext, color=col)

    # 3. 背面側の大きな石プレート（6 枚、割れ目付き）
    back_plates = [
        # 背面・上左（明るい石）
        ([(0.04, 0.14), (0.14, 0.36), (0.34, 0.22), (0.38, 0.02), (0.18, 0.06)], COL_STONE_LIGHT, 0.024),
        # 背面・上右
        ([(-0.38, 0.02), (-0.34, 0.22), (-0.12, 0.36), (0.02, 0.37), (0.02, 0.14), (-0.18, 0.06)], COL_STONE, 0.022),
        # 背面・中央（十字渦ルーンの台座）
        ([(-0.19, -0.16), (0.19, -0.16), (0.20, 0.14), (-0.20, 0.14)], COL_STONE, 0.025),
        # 背面・左下
        ([(0.19, -0.15), (0.37, -0.01), (0.30, -0.24), (0.12, -0.35)], COL_STONE, 0.021),
        # 背面・右下
        ([(-0.37, -0.01), (-0.19, -0.15), (-0.12, -0.35), (-0.30, -0.24)], COL_STONE, 0.021),
        # 背面・下中央
        ([(-0.14, -0.17), (0.14, -0.17), (0.12, -0.37), (-0.12, -0.37)], COL_STONE, 0.022),
    ]
    for poly, col, ext in back_plates:
        add_curved_stone_plate(bm, poly, RX, RY, RZ, side=+1, inset_r=0.011, extrude=ext, color=col)

    # 4. 正面：目穴（暗いアーモンド型くぼみ）＋上下まぶた石フレーム（三面図どおり大きく開いた彫り）
    add_disc_on_front(bm, (0.0, 0.015), (0.235, 0.112), RX, RY, RZ, side=-1, lift=0.015, depth=0.010, segments=16, color=COL_STONE_DEEP)

    upper_brow = [(-0.32, 0.095), (-0.19, 0.055), (-0.095, 0.142), (0.0, 0.160), (0.095, 0.142), (0.19, 0.055), (0.32, 0.095)]
    lower_lid = [(-0.31, -0.015), (-0.19, -0.038), (-0.095, -0.112), (0.0, -0.128), (0.095, -0.112), (0.19, -0.038), (0.31, -0.015)]
    add_surface_ribbon(bm, upper_brow, RX, RY, RZ, side=-1, width=0.042, lift=0.022, depth=0.020, color=COL_STONE_MID)
    add_surface_ribbon(bm, lower_lid, RX, RY, RZ, side=-1, width=0.040, lift=0.022, depth=0.018, color=COL_STONE_MID)

    # 5. ひとつ目（水色 #57e9dd ＋ 中央白点 #ffffff）
    add_disc_on_front(bm, (0.0, 0.015), (0.098, 0.098), RX, RY, RZ, side=-1, lift=0.025, depth=0.018, segments=16, color=COL_RUNE)
    add_disc_on_front(bm, (0.0, 0.015), (0.030, 0.030), RX, RY, RZ, side=-1, lift=0.044, depth=0.006, segments=10, color=COL_WHITE)

    # 6. 正面ルーン（石板より 4〜6mm 浮かせてちらつき防止）
    forehead_spiral = [
        (-0.072, 0.205), (0.072, 0.205), (0.072, 0.322),
        (-0.068, 0.322), (-0.068, 0.238), (0.036, 0.238),
        (0.036, 0.292), (-0.030, 0.292), (-0.030, 0.262),
        (0.006, 0.262),
    ]
    add_surface_ribbon(bm, forehead_spiral, RX, RY, RZ, side=-1, width=0.018, lift=0.032, depth=0.008, color=COL_RUNE)

    def cheek_spiral(sign_x):
        cx, cz = sign_x * 0.245, -0.115
        pts = []
        for k in range(13):
            t = k / 12.0
            ang = t * 2.0 * math.pi * 1.65 + (0.2 if sign_x > 0 else math.pi - 0.2)
            r = 0.068 * (1.0 - 0.80 * t)
            pts.append((cx + sign_x * math.cos(ang) * r, cz + math.sin(ang) * r))
        return pts

    add_surface_ribbon(bm, cheek_spiral(-1), RX, RY, RZ, side=-1, width=0.016, lift=0.027, depth=0.007, color=COL_RUNE)
    add_surface_ribbon(bm, cheek_spiral(+1), RX, RY, RZ, side=-1, width=0.016, lift=0.027, depth=0.007, color=COL_RUNE)

    chin_rune = [(0.012, -0.155), (0.012, -0.300), (-0.032, -0.300), (-0.032, -0.348), (0.012, -0.348)]
    add_surface_ribbon(bm, chin_rune, RX, RY, RZ, side=-1, width=0.018, lift=0.029, depth=0.008, color=COL_RUNE)

    # 7. 背面ルーン（中央の四角渦巻き＋十字の光る線）
    back_spiral = [
        (0.0, 0.30), (0.0, 0.09), (-0.09, 0.09), (-0.09, -0.09),
        (0.09, -0.09), (0.09, 0.055), (-0.045, 0.055), (-0.045, -0.045),
        (0.042, -0.045), (0.042, 0.010), (0.0, 0.010),
    ]
    add_surface_ribbon(bm, back_spiral, RX, RY, RZ, side=+1, width=0.022, lift=0.029, depth=0.008, color=COL_RUNE)
    add_surface_ribbon(bm, [(0.0, -0.10), (0.0, -0.27)], RX, RY, RZ, side=+1, width=0.020, lift=0.029, depth=0.008, color=COL_RUNE)
    add_surface_ribbon(bm, [(0.14, 0.0), (0.28, 0.0)], RX, RY, RZ, side=+1, width=0.018, lift=0.029, depth=0.008, color=COL_RUNE)
    add_surface_ribbon(bm, [(-0.14, 0.0), (-0.28, 0.0)], RX, RY, RZ, side=+1, width=0.018, lift=0.029, depth=0.008, color=COL_RUNE)

    # 8. 苔（石面に自然に沿わせた苔冠＋たれ下がり＋背面パッチ）
    moss_blobs = [
        ((0.08, 0.00, 0.378), (0.14, 0.11, 0.044), COL_MOSS),
        ((0.20, -0.01, 0.335), (0.11, 0.11, 0.048), COL_MOSS_LIGHT),
        ((0.29, 0.01, 0.250), (0.09, 0.11, 0.058), COL_MOSS),
        ((0.35, 0.00, 0.155), (0.06, 0.09, 0.058), COL_MOSS),
        # 正面右上のたれ下がり 2 本
        ((0.21, -0.11, 0.265), (0.040, 0.040, 0.075), COL_MOSS),
        ((0.32, -0.08, 0.175), (0.038, 0.038, 0.068), COL_MOSS_LIGHT),
        # 正面左ふちの小苔パッチ
        ((-0.36, -0.03, 0.095), (0.045, 0.052, 0.075), COL_MOSS),
        # 背面頭頂〜たれ下がり
        ((-0.05, 0.09, 0.370), (0.13, 0.09, 0.045), COL_MOSS),
        ((0.06, 0.14, 0.305), (0.070, 0.050, 0.078), COL_MOSS_LIGHT),
        ((0.18, 0.14, 0.215), (0.045, 0.042, 0.076), COL_MOSS),
        # 背面左下・右中パッチ
        ((0.15, 0.17, -0.175), (0.052, 0.040, 0.075), COL_MOSS),
        ((0.34, 0.09, -0.010), (0.045, 0.045, 0.070), COL_MOSS_LIGHT),
        ((-0.34, 0.09, 0.045), (0.050, 0.045, 0.078), COL_MOSS),
    ]
    for ctr, rads, col in moss_blobs:
        add_ellipsoid_chunk(bm, ctr, rads, subdivisions=1, noise=0.12, rng=rng, color=col, smooth=False)

    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# ───────────────────────── arm_L / arm_R（浮遊する石の手、3 本指＋ひし形ルーン＋背面苔） ─────────────────────────
def build_hand_mesh(side_sign, rng):
    """
    side_sign = +1: arm_L（本人左、+X 側。正面から見て右側の手）
    side_sign = -1: arm_R（本人右、-X 側。正面から見て左側の手）
    原点は手首（手のひらの下端中央）。
    """
    bm = new_bmesh()
    s = side_sign
    hs = 1.24  # 三面図のバランスに合わせた手のサイズ倍率

    # 手のひら本体
    add_ellipsoid_chunk(
        bm, center=(0.0, 0.0, 0.085 * hs), radii=(0.096 * hs, 0.048 * hs, 0.088 * hs),
        subdivisions=2, noise=0.05, rng=rng, color=COL_STONE, smooth=False,
    )
    add_ellipsoid_chunk(
        bm, center=(0.0, 0.004, 0.032 * hs), radii=(0.068 * hs, 0.042 * hs, 0.042 * hs),
        subdivisions=1, noise=0.05, rng=rng, color=COL_STONE_DARK, smooth=False,
    )

    # 3 本の丸い石の指
    fingers = [
        ((-s * 0.052 * hs, -0.004, 0.095 * hs), (-s * 0.118 * hs, -0.016, 0.152 * hs), 0.035 * hs, 0.030 * hs, COL_STONE),
        ((s * 0.008 * hs, -0.004, 0.135 * hs), (s * 0.064 * hs, -0.014, 0.246 * hs), 0.036 * hs, 0.031 * hs, COL_STONE_LIGHT),
        ((s * 0.058 * hs, -0.002, 0.105 * hs), (s * 0.148 * hs, -0.010, 0.194 * hs), 0.035 * hs, 0.029 * hs, COL_STONE),
    ]
    for p0, p1, r0, r1, col in fingers:
        add_capsule(bm, p0, p1, r0, r1, segments=8, color=col, smooth=False)

    # 手のひら（正面 -Y 面）のひし形ルーン
    def add_palm_diamond(rad, y_off, thick, col):
        pts = [
            Vector((0.0, y_off, 0.088 * hs + rad)),
            Vector((rad * 0.92, y_off, 0.088 * hs)),
            Vector((0.0, y_off, 0.088 * hs - rad)),
            Vector((-rad * 0.92, y_off, 0.088 * hs)),
        ]
        f_vs = [bm.verts.new(p + Vector((0, -thick, 0))) for p in pts]
        b_vs = [bm.verts.new(p) for p in pts]
        fs = [
            bm.faces.new((f_vs[0], f_vs[1], f_vs[2], f_vs[3])),
            bm.faces.new((b_vs[3], b_vs[2], b_vs[1], b_vs[0])),
            bm.faces.new((b_vs[0], b_vs[1], f_vs[1], f_vs[0])),
            bm.faces.new((b_vs[1], b_vs[2], f_vs[2], f_vs[1])),
            bm.faces.new((b_vs[2], b_vs[3], f_vs[3], f_vs[2])),
            bm.faces.new((b_vs[3], b_vs[0], f_vs[0], f_vs[3])),
        ]
        bmesh.ops.recalc_face_normals(bm, faces=fs)
        for f in fs:
            f.smooth = False
        paint_faces(bm, fs, col)

    add_palm_diamond(0.058 * hs, -0.049 * hs, 0.006, COL_RUNE)
    add_palm_diamond(0.035 * hs, -0.055 * hs, 0.005, COL_STONE_DARK)
    add_palm_diamond(0.017 * hs, -0.060 * hs, 0.004, COL_RUNE)

    # 手の甲（背面 +Y 面）の苔のかたまり
    add_ellipsoid_chunk(
        bm, center=(s * 0.010 * hs, 0.044 * hs, 0.095 * hs), radii=(0.070 * hs, 0.028 * hs, 0.054 * hs),
        subdivisions=1, noise=0.14, rng=rng, color=COL_MOSS, smooth=False,
    )
    add_ellipsoid_chunk(
        bm, center=(-s * 0.028 * hs, 0.040 * hs, 0.072 * hs), radii=(0.042 * hs, 0.024 * hs, 0.040 * hs),
        subdivisions=1, noise=0.14, rng=rng, color=COL_MOSS_LIGHT, smooth=False,
    )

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


def build_runemask():
    reset_scene()
    rng = random.Random(202601)
    shared_mat = create_shared_material("runemask_mat")

    body_bm = build_body_mesh(rng)
    arm_l_bm = build_hand_mesh(+1, rng)
    arm_r_bm = build_hand_mesh(-1, rng)

    pivots = {
        "body": Vector((0.0, 0.0, 0.96)),
        "arm_L": Vector((0.43, -0.10, 0.45)),
        "arm_R": Vector((-0.43, -0.10, 0.45)),
    }
    bms = {"body": body_bm, "arm_L": arm_l_bm, "arm_R": arm_r_bm}

    # 全体の Z 範囲・XY 中心を計算し、高さ = 1.000m、下端 = hover_m = 0.400m に厳密一致させる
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

    target_h = 1.000
    target_hover = 0.400
    scale = target_h / (max_z - min_z)
    cx = (min_x + max_x) * 0.5

    for k, bm in bms.items():
        p = pivots[k]
        new_p = Vector(((p.x - cx) * scale, p.y * scale, (p.z - min_z) * scale + target_hover))
        pivots[k] = new_p
        for v in bm.verts:
            v.co *= scale

    objs = {}
    total_tris = 0
    for k in ("body", "arm_L", "arm_R"):
        o = make_object_from_bm(bms[k], k, pivots[k], shared_mat)
        objs[k] = o
        total_tris += len(o.data.polygons)

    # 目印（空のノード）
    body_c = pivots["body"]
    sockets = {
        "mouth": (0.0, -0.24 * scale, body_c.z + 0.015 * scale),  # 目のすぐ前（glTF +Z）
        "overhead": (0.0, 0.0, target_hover + target_h + 0.10),   # 苔のてっぺんより少し上
        "hit_center": (0.0, 0.0, body_c.z),                       # 仮面のまん中
        "ground": (0.0, 0.0, 0.0),                                # 原点（地面）
    }
    for s_name, loc in sockets.items():
        empty = bpy.data.objects.new(name=s_name, object_data=None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.08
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
    print(f"[EXPORT] runemask: tris={total_tris}, height=1.000m, hover=0.400m -> {OUT_GLB}")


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

    # キーライト＋フィルライト
    for name, energy, rot in [
        ("Key", 2.4, (40, 15, -35)),
        ("Fill", 1.1, (55, 0, 145)),
    ]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        scene.collection.objects.link(lo)

    bpy.ops.import_scene.gltf(filepath=OUT_GLB)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.55
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    target = Vector((0.0, 0.0, 0.90))
    # Blender 座標: 正面 = -Y（カメラを -Y に置く）、左向き横 = -X に置くと顔(-Y)が画面左を向く！
    # 確認: カメラが (+X, 0, z) から原点を見ると、-Y が左、+Y が右になる！
    # カメラ位置 (2.5, 0, 0.90) -> 視線 (-1, 0, 0)、上 (0, 0, 1)、右 = 視線 × 上 = (0, 1, 0) = +Y（背面が右、正面 -Y が左！）
    views = [
        ("Front (+Z)", (0.0, -2.5, 0.90)),
        ("Side (Left-facing)", (2.5, 0.0, 0.90)),
        ("Back (-Z)", (0.0, 2.5, 0.90)),
        ("3/4 View", (1.75, -1.85, 1.35)),
    ]

    tmp_dir = "/tmp/runemask_views"
    os.makedirs(tmp_dir, exist_ok=True)
    rendered = []
    for i, (label, pos) in enumerate(views):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        p = os.path.join(tmp_dir, f"v{i}.png")
        scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        rendered.append((label, Image.open(p).convert("RGB")))

    # 三面図（上段）＋ 3D 描画 4 視点（下段）を 1 枚に合成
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

    draw.text((20, 8), "Concept Turnaround (art/concept/runemask/runemask_turnaround.png)", fill=(40, 40, 40), font=font)
    canvas.paste(turn_resized, (0, bar_h))

    y_bar2 = bar_h + turn_h
    draw.text((20, y_bar2 + 8), "Exported GLB Re-imported Render (public/models/monster/runemask.glb)", fill=(40, 40, 40), font=font)
    for idx, (label, im) in enumerate(rendered):
        x0 = idx * 512
        canvas.paste(im, (x0, y_bar2 + bar_h))
        draw.rectangle([x0 + 8, y_bar2 + bar_h + 8, x0 + 270, y_bar2 + bar_h + 42], fill=(245, 245, 245))
        draw.text((x0 + 16, y_bar2 + bar_h + 12), label, fill=(35, 35, 35), font=font)

    canvas.save(COMPARE_PNG, "PNG", optimize=True)
    print(f"[COMPARE] Saved {COMPARE_PNG} ({canvas.size})")


if __name__ == "__main__":
    build_runemask()
    if "--compare" in sys.argv:
        render_compare()
