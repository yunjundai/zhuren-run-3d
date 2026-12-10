"""算正面、側面（右側）、背面正交圖到 blender/renders/<NAME>_front|side|back.png，用來和三視圖對照。
執行前設定 NAME（預設 arin）"""
import bpy, os
from mathutils import Vector
NAME = globals().get('NAME', 'arin')
OUT = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D/blender/renders'); os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene
cam = bpy.data.objects.get('OrthoCam')
if not cam:
    cam = bpy.data.objects.new('OrthoCam', bpy.data.cameras.new('OrthoCam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.42
sc.camera = cam; sc.render.resolution_x = 600; sc.render.resolution_y = 700
for k, (loc, fwd) in {'front': ((0, -5, 0.62), (0, 1, 0)), 'side': ((-5, 0, 0.62), (1, 0, 0)), 'back': ((0, 5, 0.62), (0, -1, 0))}.items():
    cam.location = loc; cam.rotation_mode = 'QUATERNION'; cam.rotation_quaternion = Vector(fwd).to_track_quat('-Z', 'Y')
    sc.render.filepath = os.path.join(OUT, f'{NAME}_{k}.png'); bpy.ops.render.render(write_still=True)
print('rendered', NAME)
