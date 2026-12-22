# 生成した 形を 4 方向から 描画する（Cycles・CPU）。頂点の 色が あれば 使う
import bpy, sys, math
from mathutils import Vector
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
ctr = (mn + mx) / 2; size = max(mx - mn)
print('BOUNDS', [round(v, 3) for v in mn], [round(v, 3) for v in mx])
mat = bpy.data.materials.new('m'); mat.use_nodes = True
bsdf = mat.node_tree.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.8
has_col = any(o.data.color_attributes for o in objs)
if has_col:
    n = mat.node_tree.nodes.new('ShaderNodeVertexColor'); mat.node_tree.links.new(n.outputs['Color'], bsdf.inputs['Base Color'])
else:
    bsdf.inputs['Base Color'].default_value = (0.75, 0.75, 0.78, 1)
for o in objs:
    o.data.materials.clear(); o.data.materials.append(mat)
    if '--smooth' in sys.argv:
        for p in o.data.polygons: p.use_smooth = True
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
sc.render.resolution_x = sc.render.resolution_y = 480
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.75, 0.75, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.7
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.0; sc.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.25
# Blender の 座標：glTF の +Z（正面）は Blender の -Y
views = {'front': (0, -1, 0.0), 'left': (1, 0, 0.0), 'back': (0, 1, 0.0), 'behind_above': (-0.45, 0.8, 0.55)}
for name, d in views.items():
    v = Vector(d).normalized()
    cam.location = ctr + v * size * 3
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sun.rotation_euler = (Vector((0.3, -0.2, -1)) + (-v) * 0.8).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{out}_{name}.png'
    bpy.ops.render.render(write_still=True)
