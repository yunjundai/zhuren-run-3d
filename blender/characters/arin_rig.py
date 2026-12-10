"""
竹仁跑跑3D：阿仁的骨架、蒙皮、武器（竹竿）與動作
先執行 arin_build.py（建模），再執行這個檔
====================================================================
第 1 章：竹竿（握在右手，平常隱藏，普攻時才顯示）
第 2 章：骨架（尺寸對應 arin_build.py）
第 3 章：蒙皮與動作
"""
import bpy, math, sys, os, importlib
from mathutils import Vector
P = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D/blender')
if P not in sys.path: sys.path.insert(0, P)
import zr_toon as Z, zr_rig as R, zr_anim as A
for m in (Z, R, A): importlib.reload(m)
col = bpy.data.collections['Arin']

# ------------------------------------------------------------
# 第 1 章：竹竿
# ------------------------------------------------------------
for n in ('Pole', 'PoleNode'):
    for ob in [o for o in col.objects if o.name.startswith(n)]: bpy.data.objects.remove(ob)
ang = math.radians(40); d = Vector((-math.sin(ang), 0, -math.cos(ang)))
wr = Vector((-0.128, 0.005, 0.63)) + d * (0.13 + 0.115); grip = wr + d * 0.04
axis = Vector((0, -1, 0.25)).normalized()            # 竿子往前、微微朝上
p1, p2 = grip - axis * 0.14, grip + axis * 0.78
mb, mn = Z.toon_mat('Arin_Bamboo', '#8DB33A'), Z.toon_mat('Arin_BambooNode', '#5F7F22')
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.021, depth=(p2 - p1).length, location=(p1 + p2) / 2)
pole = bpy.context.object; pole.name = 'Pole'
pole.rotation_mode = 'QUATERNION'; pole.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(axis)
Z.assign(pole, mb)
for i, t in enumerate((0.18, 0.42, 0.66, 0.9)):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.022, minor_radius=0.006, major_segments=12, minor_segments=6,
                                     location=p1 + (p2 - p1) * t)
    nd = bpy.context.object; nd.name = f'PoleNode{i}'
    nd.rotation_mode = 'QUATERNION'; nd.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(axis)
    Z.assign(nd, mn)
# 竿身和竹節合成一個物件
bpy.ops.object.select_all(action='DESELECT')
for o in [pole] + [o for o in bpy.data.objects if o.name.startswith('PoleNode')]: o.select_set(True)
bpy.context.view_layer.objects.active = pole; bpy.ops.object.join()
for c in list(pole.users_collection): c.objects.unlink(pole)
col.objects.link(pole); Z.add_outline(pole, 0.006)

# ------------------------------------------------------------
# 第 2 章：骨架
# ------------------------------------------------------------
KYv = globals().get('KY', 0.27); bz = globals().get('band_z', lambda y: 1.0)
J = R.joints_humanoid(sh_x=0.128, sh_z=0.63, arm_deg=40, up_len=0.13, fore_len=0.115,
                      hip_x=0.074, hip_z=0.43, knee=(0.079, 0.23), ankle=(0.082, 0.10), head_top=1.12,
                      tail_pts=[(-0.04, KYv + 0.01, bz(KYv)), (-0.17, KYv + 0.07, bz(KYv) - 0.02), (-0.3, KYv + 0.11, bz(KYv) - 0.05)])
arm = R.build_armature('Arin_Rig', J, col)

# ------------------------------------------------------------
# 第 3 章：蒙皮與動作
# ------------------------------------------------------------
R.skin(col, arm)
A.make_idle(arm); A.make_attack(arm, weapon_axis=tuple(axis)); A.make_run(arm)
arm.animation_data.action = bpy.data.actions['run']
pole.hide_render = True; pole.hide_viewport = True
bpy.context.scene.render.fps = A.FPS
print('骨頭', len(arm.data.bones), '動作', [a.name for a in bpy.data.actions])
