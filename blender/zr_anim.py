"""
竹仁跑跑3D：人形動作（7 位選手共用；用骨頭名稱，不綁特定角色）
====================================================================
第 1 章：轉骨頭的小工具（用「站姿時的世界方向」指定轉軸，不用管每根骨頭的區域座標）
第 2 章：idle 待機（呼吸）
第 3 章：run 跑步循環（20 格 = 0.67 秒一個循環，30 fps）
第 4 章：attack 普攻（往右揮，左打時遊戲會鏡像）
慣例：角色臉朝 -Y。往前擺＝往 -Y；X 軸正轉＝往後。
"""
import bpy, math
from mathutils import Quaternion, Vector

FPS = 30

# ------------------------------------------------------------
# 第 1 章：小工具
# ------------------------------------------------------------
def rot(arm, bone, *turns):
    """turns = (世界軸, 角度°)…，依序套用；換算成這根骨頭的區域旋轉"""
    b = arm.data.bones[bone]; B = b.matrix_local.to_3x3()
    q = Quaternion()
    for axis, deg in turns:
        q = Quaternion(Vector(axis), math.radians(deg)) @ q
    local = (B.inverted() @ q.to_matrix() @ B).to_quaternion()
    pb = arm.pose.bones[bone]; pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = local

def reset(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)

def key_all(arm, f):
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=f)
        if pb.name == 'root': pb.keyframe_insert('location', frame=f)

def new_action(arm, name):
    old = bpy.data.actions.get(name)
    if old: bpy.data.actions.remove(old)
    arm.animation_data_create(); act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data.action = act; return act

X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)

def arms_in(arm, deg):
    """把 A 字站姿的手臂往身體收 deg 度"""
    return {'upperarm.L': (Y, deg), 'upperarm.R': (Y, -deg)}

def fcurves(act):
    """Blender 5 的動作是分層的：動作 → 圖層 → 片段 → 通道包 → 曲線；舊版直接 act.fcurves"""
    if hasattr(act, 'fcurves'): return list(act.fcurves)
    out = []
    for ly in act.layers:
        for st in ly.strips:
            for cb in st.channelbags: out += list(cb.fcurves)
    return out

def finish(act, n, cyclic=True):
    for fc in fcurves(act):
        for k in fc.keyframe_points: k.interpolation = 'BEZIER'
        if cyclic:
            m = fc.modifiers.new('CYCLES')
    act.frame_range = (1, n + 1) if cyclic else (1, n)

# ------------------------------------------------------------
# 第 2 章：idle 待機
# ------------------------------------------------------------
def make_idle(arm, n=40):
    act = new_action(arm, 'idle')
    for f in range(1, n + 2, 5):
        ph = 2 * math.pi * (f - 1) / n; reset(arm)
        b = math.sin(ph)
        rot(arm, 'upperarm.L', (Y, 28), (X, 2 * b)); rot(arm, 'upperarm.R', (Y, -28), (X, 2 * b))
        rot(arm, 'forearm.L', (X, -12)); rot(arm, 'forearm.R', (X, -12))
        rot(arm, 'chest', (X, -1.5 * b)); rot(arm, 'head', (X, 1.5 * b))
        rot(arm, 'tail.1', (Z, 6 * b)); rot(arm, 'tail.2', (Z, 8 * math.sin(ph + 1)))
        arm.pose.bones['root'].location = (0, 0.004 * b, 0)
        key_all(arm, f)
    finish(act, n); return act

# ------------------------------------------------------------
# 第 3 章：run 跑步
# ------------------------------------------------------------
def run_pose(arm, ph):
    """ph：0～2π，左腳往前的最遠點在 ph=π/2"""
    s, c = math.sin(ph), math.cos(ph)
    reset(arm)
    # 腿：大腿前後擺、膝蓋在往前收腿時彎最多、腳掌跟著
    for side, sg in (('L', 1), ('R', -1)):
        sw = 42 * s * sg                       # >0 往前
        cc = c * sg                              # >0 正在往前收腿
        knee = 18 + 70 * max(0, cc) + 15 * max(0, -sw / 42)
        rot(arm, 'thigh.' + side, (X, -sw))
        rot(arm, 'shin.' + side, (X, knee))
        rot(arm, 'foot.' + side, (X, -12 * s * sg - 5))
        # 手：和同側腳相反
        rot(arm, 'upperarm.' + side, (Y, 24 if side == 'L' else -24), (X, 48 * s * sg))
        rot(arm, 'forearm.' + side, (X, -78 - 12 * s * sg))
        rot(arm, 'hand.' + side, (X, -10))
    # 身體：前傾、胸口和骨盆反向扭、上下起伏
    rot(arm, 'hips', (Z, 9 * s))
    rot(arm, 'spine', (X, 9))
    rot(arm, 'chest', (X, 5), (Z, -14 * s))
    rot(arm, 'head', (X, -9), (Z, 6 * s))
    rot(arm, 'tail.1', (X, -25 - 8 * abs(c)), (Z, 10 * s))
    rot(arm, 'tail.2', (X, -10 - 10 * abs(s)), (Z, 14 * math.sin(ph + 1.2)))
    arm.pose.bones['root'].location = (0, 0.03 * (0.5 - 0.5 * math.cos(2 * ph)) - 0.02, 0)

def make_run(arm, n=20):
    act = new_action(arm, 'run')
    for f in range(1, n + 2):
        run_pose(arm, 2 * math.pi * (f - 1) / n); key_all(arm, f)
    finish(act, n); return act

# ------------------------------------------------------------
# 第 4 章：attack 普攻（往右橫掃）：只動上半身，遊戲中會疊在跑步上（腳照跑）
# 用「方向」指定手臂要指向哪裡，武器沿著手臂伸出去
# ------------------------------------------------------------
UPPER = ['spine', 'chest', 'neck', 'head', 'upperarm.L', 'forearm.L', 'hand.L', 'upperarm.R', 'forearm.R', 'hand.R']

def set_q(arm, bone, q):
    """q：在站姿（世界）座標下的旋轉 → 換成骨頭區域旋轉"""
    B = arm.data.bones[bone].matrix_local.to_3x3()
    pb = arm.pose.bones[bone]; pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (B.inverted() @ q.to_matrix() @ B).to_quaternion()

def aim(arm, bone, target, parent_twist=0.0):
    """讓骨頭指向 target（世界方向）；parent_twist 是上層（胸口）已經轉了多少度，先扣回來"""
    b = arm.data.bones[bone]; rest = (b.tail_local - b.head_local).normalized()
    t = Quaternion(Vector(Z), math.radians(-parent_twist)) @ Vector(target).normalized()
    set_q(arm, bone, rest.rotation_difference(t))

def grip(arm, hand, weapon_axis, forearm):
    """手腕轉到讓武器軸（站姿時的方向）跟前臂同方向"""
    b = arm.data.bones[forearm]; d = (b.tail_local - b.head_local).normalized()
    set_q(arm, hand, Vector(weapon_axis).normalized().rotation_difference(d))

def make_attack(arm, weapon_axis=(0, -1, 0.25), n=14):
    act = new_action(arm, 'attack')
    # (格, 胸口扭轉°, 右手指向, 前臂彎°)
    plan = [(1, 0, None, None), (4, 32, (0.55, -0.55, 0.45), -35), (7, -30, (-0.8, -0.55, 0.12), 0),
            (9, -42, (-0.7, 0.45, 0.05), 0), (14, 0, None, None)]
    for f, tw, tgt, bend in plan:
        run_pose(arm, 0.0)                         # 上半身從跑步的中間姿勢出發
        if tgt is not None:
            rot(arm, 'spine', (X, 8), (Z, tw * 0.35))
            rot(arm, 'chest', (X, 4), (Z, tw * 0.65))
            rot(arm, 'head', (X, -6), (Z, -tw * 0.5))
            aim(arm, 'upperarm.R', tgt, parent_twist=tw)
            rot(arm, 'forearm.R', (X, bend))
            grip(arm, 'hand.R', weapon_axis, 'forearm.R')
            rot(arm, 'upperarm.L', (Y, 30), (X, 25 if tw > 0 else -35))   # 左手平衡
        for bn in UPPER: arm.pose.bones[bn].keyframe_insert('rotation_quaternion', frame=f)
    finish(act, n, cyclic=False)
    for fc in fcurves(act):       # 揮出那段用線性，看起來比較快、有力
        for kp in fc.keyframe_points:
            if int(kp.co.x) in (4, 7): kp.interpolation = 'LINEAR'
    return act
