"""
竹仁跑跑3D：阿仁的臉部貼片（取代原本一顆顆貼在臉上的五官零件）
先執行 arin_build.py，再執行這個檔（在 arin_rig.py 之前）
====================================================================
第 1 章：讀貼圖與對位資料（眼睛在貼圖上的位置，由 face_tex.py 算出）
第 2 章：從頭部（細分後）切出臉的前面一片，往外推一點點，依對位算 UV
第 3 章：拿掉舊的五官零件
"""
import bpy, bmesh, json, os, sys, importlib
from mathutils import Vector
P = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D')
sys.path.insert(0, P + '/blender')
import zr_toon as Z; importlib.reload(Z)
col = bpy.data.collections['Arin']

# ------------------------------------------------------------
# 第 1 章：對位：模型上兩眼中心 x=±EYE_X、高度 EYE_Z
# ------------------------------------------------------------
TEX = P + '/textures/arin_face.png'; info = json.load(open(P + '/textures/arin_face.json'))
EYE_X, EYE_Z = 0.082, 0.846
(uL, vL), (uR, vR) = info['eyeL_img'], info['eyeR_img']
S = (2 * EYE_X) / (uR - uL)                 # 貼圖整張寬度對應幾公尺
U0 = (uL + uR) / 2; V0 = 1 - (vL + vR) / 2   # 兩眼中點在貼圖上的位置（Blender 的 v 由下往上）
# 注意：角色臉朝 -Y，從正面看，角色的右眼在畫面左邊（x<0）→ 貼圖左邊的眼睛對到 x<0

# ------------------------------------------------------------
# 第 2 章：切出臉的貼片
# ------------------------------------------------------------
old = bpy.data.objects.get('FaceMask')
if old: bpy.data.objects.remove(old)
head = bpy.data.objects['Head']
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(head.evaluated_get(dg)); me.name = 'FaceMask'
mask = bpy.data.objects.new('FaceMask', me); col.objects.link(mask)
mask.matrix_world = head.matrix_world.copy()
bm = bmesh.new(); bm.from_mesh(me)
mw = head.matrix_world
def keep(f):
    c = mw @ f.calc_center_median()
    return c.y < -0.03 and 0.70 < c.z < 0.965 and abs(c.x) < 0.175
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.normal_update()
for v in bm.verts: v.co += v.normal * 0.0012          # 浮在臉上 1.2 毫米
uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new('UVMap')   # 用原本那一層，貼圖才讀得到
for f in bm.faces:
    for lp in f.loops:
        w = mw @ lp.vert.co
        lp[uv].uv = (U0 + w.x / S, V0 + (w.z - EYE_Z) / S)
bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
me.materials.clear(); me.materials.append(Z.toon_tex_mat('Arin_Face', TEX))
mask['outline'] = False

# ------------------------------------------------------------
# 第 3 章：拿掉舊的五官零件
# ------------------------------------------------------------
for ob in list(col.objects):
    if ob.name.startswith(('EyeWhite', 'Iris', 'Pupil', 'Shine', 'Brow', 'Blush', 'Mouth')):
        bpy.data.objects.remove(ob)
print('臉部貼片面數', len(me.polygons), '貼圖寬', round(S, 3), '公尺')
