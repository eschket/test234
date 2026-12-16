import bpy, numpy as np, math, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--')+1:]
NPZ, OUT = a[0], a[1]; AZ = float(a[2]) if len(a) > 2 else 20; EL = float(a[3]) if len(a) > 3 else 12
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
D = np.load(NPZ)
def mat(name, col, rough=0.6, sheen=0.0, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    if sheen: b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = 0.4
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (1.0, 0.4, 0.3)
    return m
M = {'body': mat('fur', (0.36, 0.31, 0.27), 0.8, sheen=0.6), 'ring': mat('pla', (0.82, 0.80, 0.76), 0.45),
     'eyes': mat('eye', (0.005, 0.005, 0.005), 0.08), 'nose': mat('nose', (0.75, 0.38, 0.40), 0.35, sss=0.2),
     'inner': mat('inner', (0.80, 0.50, 0.50), 0.6, sss=0.3)}
if len(a) > 4 and a[4] == 'print':   # single-colour print look
    for k in M: M[k] = M['ring']
for k in M:
    if k+'_v' not in D: continue
    v = D[k+'_v']; f = D[k+'_f']
    me = bpy.data.meshes.new(k); me.from_pydata(v.tolist(), [], f[:, ::-1].tolist()); me.update()
    me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    o = bpy.data.objects.new(k, me); sc.collection.objects.link(o); me.materials.append(M[k])
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0.05, 20), rotation=(math.radians(90), 0, 0))
bpy.context.object.data.materials.append(mat('wall', (0.55, 0.55, 0.53), 0.8))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
az, el = math.radians(AZ), math.radians(EL); R = 260; T = Vector((0, -8, 20))
cam.location = T + Vector((R*math.sin(az)*math.cos(el), -R*math.cos(az)*math.cos(el), R*math.sin(el)))
cam.data.lens = 85; cam.rotation_euler = (T-cam.location).to_track_quat('-Z', 'Y').to_euler()
def area(name, loc, e, size):
    L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA')); L.data.energy = e; L.data.size = size
    L.location = loc; L.rotation_euler = (T-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(L)
area('key', (-110, -160, 150), 1.6e5, 90); area('fill', (150, -140, 30), 5e4, 120); area('rim', (60, -20, 180), 3e4, 60)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.25
sc.render.engine = 'CYCLES'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
sc.render.resolution_x = 900; sc.render.resolution_y = 1000; sc.render.filepath = OUT
sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = 0.7
bpy.ops.render.render(write_still=True)
