# 生成した 形を、ゲーム用に 仕上げる：ごみ取り → 面を へらす → 大きさと 原点 → UV → 設定画の 色を 写す → 書き出し
# 作業フォルダで 走らせる：blender --background --python <この ファイル> -- out/<name>_raw.glb <name> <高さ m> <三角形の 数> out/<name>_gen.glb
import bpy, bmesh, sys, math, numpy as np
from mathutils import Vector
import json, os
raw, name, H, TRIS, out = sys.argv[-5], sys.argv[-4], float(sys.argv[-3]), int(sys.argv[-2]), sys.argv[-1]
TEX = 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=raw)
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
if len(objs) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for e in [o for o in bpy.context.scene.objects if o != ob]: bpy.data.objects.remove(e)

# 1) 浮いた かけらを 消す（いちばん 大きい かたまりの 2% より 小さい 物）
bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
seen = set(); comps = []
for v in bm.verts:
    if v.index in seen: continue
    stack = [v]; comp = []; seen.add(v.index)
    while stack:
        u = stack.pop(); comp.append(u)
        for e in u.link_edges:
            w = e.other_vert(u)
            if w.index not in seen: seen.add(w.index); stack.append(w)
    comps.append(comp)
big = max(len(c) for c in comps)
dead = [v for c in comps if len(c) < big * 0.02 for v in c]
print('COMPONENTS', len(comps), 'removed verts', len(dead))
bmesh.ops.delete(bm, geom=dead, context='VERTS')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(ob.data); bm.free()

# 2) 面を へらす
n0 = len(ob.data.polygons)
m = ob.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1.0, TRIS / n0)
bpy.ops.object.modifier_apply(modifier='dec')

# 3) 大きさと 原点（足もとの 中心。Blender では Z が 上、正面は -Y）
co = np.array([v.co[:] for v in ob.data.vertices])
zmin, zmax = co[:, 2].min(), co[:, 2].max()
s = H / (zmax - zmin)
low = co[co[:, 2] < zmin + (zmax - zmin) * 0.12]
cx, cy = (low[:, 0].min() + low[:, 0].max()) / 2, (co[:, 1].min() + co[:, 1].max()) / 2
for v in ob.data.vertices: v.co = Vector(((v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - zmin) * s))
for p in ob.data.polygons: p.use_smooth = True
ob.data.update()

# 4) UV
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.012)
bpy.ops.object.mode_set(mode='OBJECT')

# 5) 設定画の 色を 写す
me = ob.data; me.calc_loop_triangles()
co = np.array([v.co[:] for v in me.vertices]); vn = np.array([v.normal[:] for v in me.vertices])
uv = np.array([l.uv[:] for l in me.uv_layers.active.data])
def load(tag):
    im = bpy.data.images.load(f'in/{name}_{tag}_clean.png'); w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]      # 上の 行から
    return a
align = {}
for line in open(f'in/{name}_align.txt'):
    t = line.split(); align[t[0]] = (list(map(float, t[2:6])), float(t[7]))
imgs = {t: load(t) for t in ('front', 'left', 'back')}
legs = co[co[:, 2] < H * 0.25]
def sampler(tag, hx, sign):
    """hx：絵の 横に あたる 軸（0 = X、1 = Y）。sign：絵の 右が その 軸の 正か 負か"""
    (x0, y0, x1, y1), lcx = align[tag]
    k = (y1 - y0) / H                                        # 1m あたりの 画素（高さで 合わせる）
    if tag == 'left':
        mesh_c = (co[:, hx].min() + co[:, hx].max()) / 2 * sign; img_c = (x0 + x1) / 2
    else:
        mesh_c = (legs[:, hx].min() + legs[:, hx].max()) / 2 * sign; img_c = lcx
    im = imgs[tag]
    def f(p):
        px = np.clip(img_c + (p[:, hx] * sign - mesh_c) * k, 0, im.shape[1] - 1).astype(int)
        py = np.clip(y1 - p[:, 2] * k, 0, im.shape[0] - 1).astype(int)
        return im[py, px, :3]
    return f
S = {'front': sampler('front', 0, 1), 'back': sampler('back', 0, -1), 'left': sampler('left', 1, 1)}
tex = np.zeros((TEX, TEX, 3), np.float32); cov = np.zeros((TEX, TEX), bool)
for t in me.loop_triangles:
    U = uv[list(t.loops)] * TEX; P = co[list(t.vertices)]; N = vn[list(t.vertices)]
    x0, x1 = int(max(0, math.floor(U[:, 0].min()) - 1)), int(min(TEX - 1, math.ceil(U[:, 0].max()) + 1))
    y0, y1 = int(max(0, math.floor(U[:, 1].min()) - 1)), int(min(TEX - 1, math.ceil(U[:, 1].max()) + 1))
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    d = (U[1, 1] - U[2, 1]) * (U[0, 0] - U[2, 0]) + (U[2, 0] - U[1, 0]) * (U[0, 1] - U[2, 1])
    if abs(d) < 1e-9: continue
    w0 = ((U[1, 1] - U[2, 1]) * (gx - U[2, 0]) + (U[2, 0] - U[1, 0]) * (gy - U[2, 1])) / d
    w1 = ((U[2, 1] - U[0, 1]) * (gx - U[2, 0]) + (U[0, 0] - U[2, 0]) * (gy - U[2, 1])) / d
    w2 = 1 - w0 - w1
    inside = (w0 >= -0.6 / max(1, x1 - x0)) & (w1 >= -0.6 / max(1, x1 - x0)) & (w2 >= -0.6 / max(1, x1 - x0))
    if not inside.any(): continue
    W = np.stack([w0[inside], w1[inside], w2[inside]], 1)
    p = W @ P; n = W @ N; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    wf, wb, ws = np.maximum(0, -n[:, 1]) ** 4, np.maximum(0, n[:, 1]) ** 4, np.abs(n[:, 0]) ** 4
    wt = wf + wb + ws + 1e-6
    c = (S['front'](p) * wf[:, None] + S['back'](p) * wb[:, None] + S['left'](p) * ws[:, None]) / wt[:, None]
    flat = wt < 0.02                                         # 真上・真下を 向いた 面は、横の 絵から 取る
    if flat.any(): c[flat] = S['left'](p[flat])
    yy, xx = np.where(inside)
    tex[y0 + yy, x0 + xx] = c; cov[y0 + yy, x0 + xx] = True
for _ in range(10):                                          # すきまを 近くの 色で うめる
    acc = np.zeros_like(tex); cnt = np.zeros((TEX, TEX), np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        acc += np.roll(tex * cov[..., None], (dy, dx), (0, 1)); cnt += np.roll(cov, (dy, dx), (0, 1))
    fill = ~cov & (cnt > 0)
    tex[fill] = acc[fill] / cnt[fill][:, None]; cov |= fill
img = bpy.data.images.new(f'{name}_color', TEX, TEX, alpha=False)
img.pixels = np.dstack([tex, np.ones((TEX, TEX, 1), np.float32)]).ravel()
img.filepath_raw = f'out/{name}_color.png'; img.file_format = 'PNG'; img.save()
img = bpy.data.images.load(f'out/{name}_color.png'); img.pack()

# 6) 材質（ベースカラーの テクスチャ 1 枚だけ）と 書き出し
mat = bpy.data.materials.new(f'{name}_mat'); mat.use_nodes = True
bsdf = mat.node_tree.nodes['Principled BSDF']; bsdf.inputs['Metallic'].default_value = 0; bsdf.inputs['Roughness'].default_value = 1
tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = img
mat.node_tree.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
me.materials.clear(); me.materials.append(mat)
ob.name = f'{name}_skin'; me.name = f'{name}_mesh'

# 7) 骨と 重み（rigs/<name>.json が あれば）。骨の 名前は 発注書の parts と 同じに する（ゲームは 名前で 探して 回す）
rigf = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rigs', f'{name}.json')
if os.path.exists(rigf):
    rig = json.load(open(rigf))
    B = lambda p: Vector((p[0], -p[2], p[1]))                # ゲームの 向き（y 上・z 正面）→ Blender（z 上・-y 正面）
    arm = bpy.data.objects.new(name, bpy.data.armatures.new(f'{name}_rig')); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for b in rig['bones']:
        e = arm.data.edit_bones.new(b['name']); e.head = B(b['head']); e.tail = B(b['tail']); e.roll = 0; eb[b['name']] = e
        if b.get('parent'): e.parent = eb[b['parent']]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    used = {g.name: 0 for g in ob.vertex_groups}
    for v in me.vertices:
        for g in v.groups:
            if g.weight > 0.5: used[ob.vertex_groups[g.group].name] += 1
    print('WEIGHTS', used, 'unweighted', sum(1 for v in me.vertices if not v.groups))
    for k, p in rig['sockets'].items():
        e = bpy.data.objects.new(k, None); e.location = B(p); bpy.context.scene.collection.objects.link(e)
print('RESULT tris', len(me.loop_triangles), 'height', round(max(v.co.z for v in me.vertices), 3))
bpy.ops.wm.save_as_mainfile(filepath=f'out/{name}_finish.blend')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=False, export_image_format='AUTO', export_animations=False, export_skins=True)
