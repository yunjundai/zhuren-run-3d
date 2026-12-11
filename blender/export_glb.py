"""
竹仁跑跑3D：把角色匯出成遊戲用的 glb
====================================================================
第 1 章：複製一份遊戲版零件（拿掉細分與描邊、套用其他修改器、頭髮減面）
第 2 章：顏色寫進頂點色（整個角色只要一個材質，網頁一次畫完）
第 3 章：合併身體、武器分開、匯出（含 idle / run / attack 動作）
用法：先設定 SRC（集合名）、RIG（骨架名）、OUT（輸出路徑），再 exec 這個檔
"""
import bpy, bmesh, os, sys
P = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D/blender')
if P not in sys.path: sys.path.insert(0, P)
import zr_toon as Z
SRC = globals().get('SRC', 'Arin'); RIG = globals().get('RIG', 'Arin_Rig')
OUT = globals().get('OUT', os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D/export/glb/arin.glb'))
WEAPONS = ('Pole', 'FaceMask')                    # 分開的物件：武器（可隱藏）、臉部貼片（有貼圖）
DECIMATE = {'Hair': globals().get('HAIR_RATIO', 0.15), 'Head': 0.5}            # 這些零件減面（保留比例）
SHORTS_HEX = '#1CB2B2'                            # 短褲用跟袖子幾乎一樣、但數值不同的綠，網頁換隊伍色時只換袖子頭帶

# ------------------------------------------------------------
# 第 1 章：遊戲版零件
# ------------------------------------------------------------
src = bpy.data.collections[SRC]; arm = bpy.data.objects[RIG]
ad = arm.animation_data
saved = (ad.action if ad else None)
if ad:
    for t in ad.nla_tracks: t.mute = True
    ad.action = None
for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
gcol = bpy.data.collections.get(SRC + '_Game') or bpy.data.collections.new(SRC + '_Game')
if gcol.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(gcol)
for o in list(gcol.objects): bpy.data.objects.remove(o)
copies = []
for ob in src.objects:
    if ob.type != 'MESH': continue
    n = ob.copy(); n.data = ob.data.copy(); n.name = ob.name + '_G'; gcol.objects.link(n)
    n.hide_viewport = n.hide_render = False
    for md in list(n.modifiers):
        if md.name in ('Outline', 'Subsurf'): n.modifiers.remove(md)
    for key, r in DECIMATE.items():
        if ob.name == key:
            d = n.modifiers.new('Dec', 'DECIMATE'); d.ratio = r
    bpy.context.view_layer.objects.active = n
    for md in list(n.modifiers):
        if md.type == 'ARMATURE': continue
        with bpy.context.temp_override(object=n, active_object=n):
            bpy.ops.object.modifier_apply(modifier=md.name)
    copies.append((ob.name, n))

# ------------------------------------------------------------
# 第 2 章：顏色寫進頂點色
# ------------------------------------------------------------
def bake_colors(name, ob):
    me = ob.data
    attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = attr
    cols = []
    for slot in ob.material_slots:
        m = slot.material; h = m.get('base_hex', '#FF00FF') if m else '#FF00FF'
        if h.upper() == '#1FB5B5' and (name.startswith('Shorts') or name.startswith('ShortLeg')): h = SHORTS_HEX
        cols.append((*Z.hex2rgb(h), 1.0))
    for poly in me.polygons:
        c = cols[poly.material_index] if cols else (1, 0, 1, 1)
        for li in poly.loop_indices: attr.data[li].color = c
for name, ob in copies:
    if name != 'FaceMask': bake_colors(name, ob)
# 臉上的小零件（眼睛、眉毛、嘴巴、腮紅、校徽）不減面，不然會變形
PROTECT = ('EyeWhite', 'Iris', 'Pupil', 'Shine', 'Brow', 'Blush', 'Mouth', 'Emblem', 'Lace', 'Glasses', 'Hairclip')
for name, ob in copies:
    if name.startswith(PROTECT):
        ob.vertex_groups.new(name='Protect').add([v.index for v in ob.data.vertices], 1.0, 'REPLACE')

# 一個共用材質：顏色從頂點色來
mat = bpy.data.materials.get('ZR_VertexColor') or bpy.data.materials.new('ZR_VertexColor')
mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
bsdf.inputs['Roughness'].default_value = 1.0
nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color']); nt.links.new(bsdf.outputs[0], out.inputs[0])
for name, ob in copies:
    if name == 'FaceMask':      # 臉：標準材質＋貼圖（glb 會內嵌這張圖）
        src_m = ob.data.materials[0]; fm = bpy.data.materials.get(src_m.name + '_Export') or bpy.data.materials.new(src_m.name + '_Export')
        fm.use_nodes = True; ft = fm.node_tree; ft.nodes.clear()
        o2 = ft.nodes.new('ShaderNodeOutputMaterial'); p2 = ft.nodes.new('ShaderNodeBsdfPrincipled'); t2 = ft.nodes.new('ShaderNodeTexImage')
        t2.image = bpy.data.images.load(src_m['tex'], check_existing=True); p2.inputs['Roughness'].default_value = 1.0
        ft.links.new(t2.outputs['Color'], p2.inputs['Base Color']); ft.links.new(p2.outputs[0], o2.inputs[0])
        ob.data.materials.clear(); ob.data.materials.append(fm); continue
    ob.data.materials.clear(); ob.data.materials.append(mat)

# ------------------------------------------------------------
# 第 3 章：合併、匯出
# ------------------------------------------------------------
body = [o for n, o in copies if n not in WEAPONS]; weps = [o for n, o in copies if n in WEAPONS]
bpy.ops.object.select_all(action='DESELECT')
for o in body: o.select_set(True)
bpy.context.view_layer.objects.active = body[0]; bpy.ops.object.join()
B = bpy.context.object; B.name = SRC + '_Body'
# 整體減面到目標面數（頂點色與骨架權重會一起保留）
TARGET = globals().get('TARGET_TRIS', 4500)
nt0 = sum(len(p.vertices) - 2 for p in B.data.polygons)
pg = B.vertex_groups.get('Protect')
prot = 0
if pg:
    gi = pg.index
    pv = {v.index for v in B.data.vertices if any(g.group == gi for g in v.groups)}
    prot = sum(len(p.vertices) - 2 for p in B.data.polygons if all(i in pv for i in p.vertices))
print('臉部保護三角面', prot)
if nt0 > TARGET:
    dm = B.modifiers.new('DecAll', 'DECIMATE'); dm.ratio = TARGET / nt0      # 有保護群組時，比例是對整個網格算，減掉的面全部落在沒保護的地方
    if pg: dm.vertex_group = 'Protect'; dm.invert_vertex_group = True
    with bpy.context.temp_override(object=B, active_object=B):
        bpy.ops.object.modifier_apply(modifier='DecAll')
for o in [B] + weps:
    for md in list(o.modifiers):
        if md.type == 'ARMATURE': md.object = arm
    o.parent = arm
for w in weps: w.name = w.name.replace('_G', '')
if B.vertex_groups.get('Protect'): B.vertex_groups.remove(B.vertex_groups['Protect'])
# 三角面統計
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
print('身體三角面', tris(B), '武器', [tris(w) for w in weps])
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True); B.select_set(True)
for w in weps: w.select_set(True)
bpy.context.view_layer.objects.active = arm
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_skins=True,
          export_yup=True, export_apply=False, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE',
          export_all_vertex_colors=False, export_materials='EXPORT', export_image_format='JPEG', export_jpeg_quality=85)
try:
    bpy.ops.export_scene.gltf(**kw)
except TypeError as e:
    print('參數不支援，改用基本參數：', e)
    for k in ('export_vertex_color', 'export_all_vertex_colors', 'export_jpeg_quality'): kw.pop(k, None)
    bpy.ops.export_scene.gltf(**kw)
print('匯出', OUT, os.path.getsize(OUT) // 1024, 'KB')
# 收尾：把遊戲版零件移掉，恢復動畫預覽
bpy.data.objects.remove(B)
for w in weps: bpy.data.objects.remove(w)
if ad:
    for t in ad.nla_tracks: t.mute = False
    ad.action = saved
