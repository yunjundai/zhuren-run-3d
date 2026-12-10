"""
竹仁跑跑3D：人形骨架與蒙皮（7 位選手共用同一套骨頭名稱，動作才能共用）
====================================================================
第 1 章：骨頭清單與建立骨架
第 2 章：蒙皮規則（零件 → 骨頭）
第 3 章：手腳連續管子的權重（沿著骨頭鏈漸變，關節彎起來才自然）
"""
import bpy, math
from mathutils import Vector

# ------------------------------------------------------------
# 第 1 章：骨頭清單（名稱, 父骨頭）
# ------------------------------------------------------------
BONES = [('root', None), ('hips', 'root'), ('spine', 'hips'), ('chest', 'spine'), ('neck', 'chest'), ('head', 'neck'),
         ('upperarm.L', 'chest'), ('forearm.L', 'upperarm.L'), ('hand.L', 'forearm.L'),
         ('upperarm.R', 'chest'), ('forearm.R', 'upperarm.R'), ('hand.R', 'forearm.R'),
         ('thigh.L', 'hips'), ('shin.L', 'thigh.L'), ('foot.L', 'shin.L'),
         ('thigh.R', 'hips'), ('shin.R', 'thigh.R'), ('foot.R', 'shin.R'),
         ('tail.1', 'head'), ('tail.2', 'tail.1')]          # 頭帶飄帶（跑步時會甩）

def joints_humanoid(sh_x, sh_z, arm_deg, up_len, fore_len, hip_x, hip_z, knee, ankle, head_top, tail_pts):
    """依角色尺寸算出每根骨頭的頭尾位置（A 字站姿，臉朝 -Y）"""
    J = {}
    J['root'] = ((0, 0, 0), (0, 0, 0.12))
    J['hips'] = ((0, 0.005, hip_z), (0, 0.005, hip_z + 0.08))
    J['spine'] = ((0, 0.005, hip_z + 0.08), (0, 0.005, hip_z + 0.16))
    J['chest'] = ((0, 0.005, hip_z + 0.16), (0, 0.005, sh_z + 0.03))
    J['neck'] = ((0, 0.005, sh_z + 0.03), (0, 0.005, sh_z + 0.1))
    J['head'] = ((0, 0.005, sh_z + 0.1), (0, 0.005, head_top))
    a = math.radians(arm_deg)
    for s, side in ((1, 'L'), (-1, 'R')):
        d = Vector((s * math.sin(a), 0, -math.cos(a)))
        sh = Vector((s * sh_x, 0.005, sh_z)); el = sh + d * up_len; wr = el + d * fore_len
        J['upperarm.' + side] = (tuple(sh), tuple(el)); J['forearm.' + side] = (tuple(el), tuple(wr))
        J['hand.' + side] = (tuple(wr), tuple(wr + d * 0.08))
        hp = (s * hip_x, 0.005, hip_z); kn = (s * knee[0], 0.0, knee[1]); an = (s * ankle[0], 0.0, ankle[1])
        J['thigh.' + side] = (hp, kn); J['shin.' + side] = (kn, an)
        J['foot.' + side] = (an, (s * ankle[0], -0.13, 0.03))
    J['tail.1'] = (tail_pts[0], tail_pts[1]); J['tail.2'] = (tail_pts[1], tail_pts[2])
    return J

def build_armature(name, J, col):
    """建立骨架物件；所有骨頭以 roll 0 建立，前臂與小腿只會在 X 軸彎（膝蓋、手肘）"""
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old)
    arm = bpy.data.armatures.new(name); ob = bpy.data.objects.new(name, arm); col.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    for bn, parent in BONES:
        b = arm.edit_bones.new(bn); b.head, b.tail = J[bn]; b.roll = 0
        if parent: b.parent = arm.edit_bones[parent]
        b.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.show_in_front = True
    return ob

# ------------------------------------------------------------
# 第 2 章：蒙皮規則：零件名稱開頭 → 骨頭（'chain:...' 表示沿骨頭鏈漸變）
# ------------------------------------------------------------
RULES = [('Arm_L', 'chain:upperarm.L,forearm.L'), ('Arm_R', 'chain:upperarm.R,forearm.R'),
         ('Leg_L', 'chain:thigh.L,shin.L'), ('Leg_R', 'chain:thigh.R,shin.R'),
         ('Shirt', 'grad:chest,hips,0.58,0.45'), ('BandTail', 'chain:tail.1,tail.2'),
         ('Sleeve_L', 'upperarm.L'), ('Sleeve_R', 'upperarm.R'), ('Raglan_L', 'upperarm.L'), ('Raglan_R', 'upperarm.R'),
         ('Fist_L', 'hand.L'), ('Fist_R', 'hand.R'), ('Thumb_L', 'hand.L'), ('Thumb_R', 'hand.R'), ('Lace_L', 'foot.L'), ('Lace_R', 'foot.R'), ('FaceMask', 'head'), ('Watch', 'forearm.L'),
         ('ShortLeg_L', 'grad:hips,thigh.L,0.40,0.33'), ('ShortLeg_R', 'grad:hips,thigh.R,0.40,0.33'), ('Stripe_L', 'grad:hips,thigh.L,0.40,0.33'), ('Stripe_R', 'grad:hips,thigh.R,0.40,0.33'),
         ('Shorts', 'hips'), ('Shoe_L', 'foot.L'), ('Shoe_R', 'foot.R'), ('Toe_L', 'foot.L'), ('Toe_R', 'foot.R'), ('Pole', 'hand.R'), ('Sole_L', 'foot.L'), ('Sole_R', 'foot.R'),
         ('Sock_L', 'shin.L'), ('Sock_R', 'shin.R'), ('Neck', 'neck'), ('Collar', 'chest'), ('Emblem', 'chest'),
         ('Elbow', None), ('Knee', None)]

def bone_for(name):
    for pre, b in RULES:
        if name.startswith(pre): return b
    return 'head'      # 其他：頭、臉、頭髮、頭帶、耳朵

# ------------------------------------------------------------
# 第 3 章：蒙皮
# ------------------------------------------------------------
def _chain_weights(ob, arm, b1, b2, blend=0.035):
    """兩根骨頭的鏈：用頂點在骨頭方向上的位置，關節前後 blend 公尺內漸變"""
    bo = arm.data.bones; h1 = arm.matrix_world @ bo[b1].head_local; j = arm.matrix_world @ bo[b1].tail_local
    d = (j - h1).normalized()
    g1 = ob.vertex_groups.new(name=b1); g2 = ob.vertex_groups.new(name=b2)
    mw = ob.matrix_world
    for v in ob.data.vertices:
        t = (mw @ v.co - j).dot(d)                   # 負的在第一根骨頭那側
        w2 = min(1, max(0, (t + blend) / (2 * blend)))
        if w2 < 1: g1.add([v.index], 1 - w2, 'REPLACE')
        if w2 > 0: g2.add([v.index], w2, 'REPLACE')

def skin(col, arm):
    """幫集合裡每個網格加上骨架修改器與權重"""
    for ob in col.objects:
        if ob.type != 'MESH': continue
        for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
        b = bone_for(ob.name)
        if b is None:   # 舊版殘留的關節球，直接跟著前一根骨頭
            continue
        if b.startswith('grad:'):     # 依高度漸變：上面跟第一根骨頭、下面跟第二根（褲管上緣才不會戳出上衣）
            b1, b2, z1, z2 = b[5:].split(','); z1, z2 = float(z1), float(z2)
            g1 = ob.vertex_groups.new(name=b1); g2 = ob.vertex_groups.new(name=b2)
            for v in ob.data.vertices:
                z = (ob.matrix_world @ v.co).z; w2 = min(1, max(0, (z1 - z) / (z1 - z2)))
                if w2 < 1: g1.add([v.index], 1 - w2, 'REPLACE')
                if w2 > 0: g2.add([v.index], w2, 'REPLACE')
        elif b.startswith('chain:'):
            b1, b2 = b[6:].split(','); _chain_weights(ob, arm, b1, b2)
        else:
            ob.vertex_groups.new(name=b).add([v.index for v in ob.data.vertices], 1.0, 'REPLACE')
        md = ob.modifiers.get('Armature') or ob.modifiers.new('Armature', 'ARMATURE')
        md.object = arm
        # 骨架要排在細分、描邊之前
        ob.modifiers.move(ob.modifiers.find('Armature'), 0)
        ob.parent = arm
