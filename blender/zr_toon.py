"""
竹仁跑跑3D：Blender 共用工具（每個角色、怪物、場景的建模腳本都會 import 這個檔）
====================================================================
第 1 章：場景設定（單位、算圖引擎、色彩管理、燈光、背景）
第 2 章：卡通材質（三階明暗）與描邊（外擴背面）
第 3 章：常用小工具（顏色換算、物件建立後的整理）
第 4 章：匯出 glb 前的轉換（卡通節點換回標準材質、拿掉描邊）
"""
import bpy, math

# ------------------------------------------------------------
# 第 1 章：場景設定
# ------------------------------------------------------------
def clear_scene():
    """清空場景裡所有物件與沒用到的資料"""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.armatures, bpy.data.curves, bpy.data.actions):
        for b in list(coll):
            if b.users == 0:
                coll.remove(b)

def setup_scene(bg=(0.80, 0.86, 0.93)):
    """公制單位（1 單位 = 1 公尺）、EEVEE、色彩用 Standard（顏色跟網頁一致）、柔和的主光與環境光"""
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            sc.render.engine = eng; break
        except TypeError:
            pass
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    # 背景
    w = sc.world or bpy.data.worlds.new('World'); sc.world = w
    w.use_nodes = True
    bgn = w.node_tree.nodes.get('Background')
    bgn.inputs[0].default_value = (*bg, 1); bgn.inputs[1].default_value = 0.6
    # 主光：從前上方斜照，讓臉是亮面
    if 'Sun' not in bpy.data.objects:
        ld = bpy.data.lights.new('Sun', 'SUN'); ld.energy = 3.0; ld.angle = math.radians(8)
        ob = bpy.data.objects.new('Sun', ld); sc.collection.objects.link(ob)
        ob.rotation_euler = (math.radians(50), 0, math.radians(-35))

# ------------------------------------------------------------
# 第 2 章：卡通材質與描邊
# ------------------------------------------------------------
OUTLINE_HEX = '#2A0A06'   # 描邊顏色：深咖啡

def hex2rgb(h):
    """'#1FB5B5' → 線性空間的 (r, g, b)，Blender 材質要用線性值"""
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def toon_mat(name, hexcol, dark=0.72, light=1.10):
    """三階卡通材質：暗面（×dark）、基本色、亮面（×light），中間不漸層。
    另外把基本色記在 mat['base_hex']，匯出時換回標準材質用。"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m['base_hex'] = hexcol
    m.diffuse_color = (*hex2rgb(hexcol), 1)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (600, 0)
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse'); dif.location = (-400, 0)
    s2r = nt.nodes.new('ShaderNodeShaderToRGB'); s2r.location = (-200, 0)
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.location = (0, 0)
    ramp.color_ramp.interpolation = 'CONSTANT'
    base = hex2rgb(hexcol)
    e = ramp.color_ramp.elements
    e[0].position = 0.0; e[0].color = (*[c * dark for c in base], 1)
    e[1].position = 0.22; e[1].color = (*base, 1)
    e3 = e.new(0.75); e3.color = (*[min(1, c * light) for c in base], 1)
    emi = nt.nodes.new('ShaderNodeEmission'); emi.location = (300, 0)
    nt.links.new(dif.outputs[0], s2r.inputs[0])
    nt.links.new(s2r.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], emi.inputs[0])
    nt.links.new(emi.outputs[0], out.inputs[0])
    return m

def toon_tex_mat(name, img_path, dark=0.72, light=1.10):
    """有貼圖的三階卡通材質（臉）：貼圖顏色 × 明暗階梯。mat['tex'] 記貼圖路徑，匯出時換成標準材質"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m['tex'] = img_path; m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (700, 0)
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse'); s2r = nt.nodes.new('ShaderNodeShaderToRGB')
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
    e = ramp.color_ramp.elements
    e[0].position = 0.0; e[0].color = (dark, dark, dark, 1); e[1].position = 0.22; e[1].color = (1, 1, 1, 1)
    e3 = e.new(0.75); e3.color = (light, light, light, 1)
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(img_path, check_existing=True)
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
    emi = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(dif.outputs[0], s2r.inputs[0]); nt.links.new(s2r.outputs[0], ramp.inputs[0])
    nt.links.new(tex.outputs['Color'], mix.inputs['A']); nt.links.new(ramp.outputs[0], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], emi.inputs[0]); nt.links.new(emi.outputs[0], out.inputs[0])
    return m

def outline_mat():
    """描邊材質：只畫背面（正面剔除），純色"""
    m = bpy.data.materials.get('Outline')
    if m: return m
    m = bpy.data.materials.new('Outline'); m['is_outline'] = True
    m.use_nodes = True; m.use_backface_culling = True
    try: m.use_backface_culling_shadow = True
    except AttributeError: pass
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emi = nt.nodes.new('ShaderNodeEmission'); emi.inputs[0].default_value = (*hex2rgb(OUTLINE_HEX), 1)
    nt.links.new(emi.outputs[0], out.inputs[0])
    m.diffuse_color = (*hex2rgb(OUTLINE_HEX), 1)
    return m

def add_outline(ob, thick=0.012):
    """外擴背面描邊：加一層反向法線的 Solidify，用描邊材質。thick 單位公尺"""
    if ob.type != 'MESH': return
    om = outline_mat()
    if om.name not in [s.material.name for s in ob.material_slots if s.material]:
        ob.data.materials.append(om)
    idx = [s.material.name if s.material else '' for s in ob.material_slots].index(om.name)
    md = ob.modifiers.get('Outline') or ob.modifiers.new('Outline', 'SOLIDIFY')
    md.thickness = thick; md.offset = 1.0
    md.use_flip_normals = True; md.use_rim = False
    md.material_offset = idx; md.material_offset_rim = idx

# ------------------------------------------------------------
# 第 3 章：常用小工具
# ------------------------------------------------------------
def assign(ob, mat):
    """把材質指定給物件（取代原有的第一個材質）"""
    if ob.data.materials: ob.data.materials[0] = mat
    else: ob.data.materials.append(mat)

def smooth(ob, sub=1, auto=True):
    """平滑著色＋細分（Q 版要圓潤）"""
    for p in ob.data.polygons: p.use_smooth = True
    if sub:
        md = ob.modifiers.new('Subsurf', 'SUBSURF'); md.levels = sub; md.render_levels = sub

# ------------------------------------------------------------
# 第 4 章：匯出前轉換
# ------------------------------------------------------------
def to_export_materials():
    """匯出 glb 前：卡通節點換成 Principled（只留基本色），描邊修改器關掉。
    網頁端會用 MeshToonMaterial 與自己的描邊重新畫。"""
    for m in bpy.data.materials:
        if m.get('is_outline'): continue
        if 'tex' in m:
            nt = m.node_tree; nt.nodes.clear()
            out = nt.nodes.new('ShaderNodeOutputMaterial'); p = nt.nodes.new('ShaderNodeBsdfPrincipled')
            tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(m['tex'], check_existing=True)
            p.inputs['Roughness'].default_value = 1.0
            nt.links.new(tx.outputs['Color'], p.inputs['Base Color']); nt.links.new(p.outputs[0], out.inputs[0])
            continue
        if 'base_hex' in m:
            nt = m.node_tree; nt.nodes.clear()
            out = nt.nodes.new('ShaderNodeOutputMaterial')
            p = nt.nodes.new('ShaderNodeBsdfPrincipled')
            p.inputs['Base Color'].default_value = (*hex2rgb(m['base_hex']), 1)
            p.inputs['Roughness'].default_value = 1.0
            nt.links.new(p.outputs[0], out.inputs[0])
    for ob in bpy.data.objects:
        md = ob.modifiers.get('Outline') if ob.type == 'MESH' else None
        if md: md.show_viewport = md.show_render = False
