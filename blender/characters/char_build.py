"""
竹仁跑跑3D：選手模型產生器（小竹、阿傑、小晴、胖虎、圓圓、體育老師）
跟阿仁同一套做法：程式建模 → 臉部貼圖貼片 → 共用骨架與動作，參考 Codex 畫的 3D 三視圖
在 Blender 裡：先設定 KEY = 'xiaozhu'（或其他角色），再 exec(open(這個檔).read())
做完會留下集合 <Name>、骨架 <Name>_Rig、動作 idle / run / attack；匯出請接著跑 export_glb.py
====================================================================
第 1 章：角色設定表（體型、膚色、代表色、髮型、配件、武器）
第 2 章：造型小工具（橢球、管子、圓角方塊、手腳管子、一圈圈疊起來的身體）
第 3 章：頭與耳朵
第 4 章：六種髮型（及肩直髮、平頭、高馬尾、刺刺頭、丸子頭、鴨舌帽）與配件（髮夾、眼鏡）
第 5 章：身體與服裝（運動服／體育老師的運動外套與長褲）
第 6 章：手腳與鞋子
第 7 章：臉部貼圖貼片
第 8 章：武器（跳繩、書包、羽球拍、水球）
第 9 章：骨架、蒙皮、動作
"""
import bpy, bmesh, math, sys, os, json, importlib
from mathutils import Vector, Matrix, Quaternion

# ------------------------------------------------------------
# 第 1 章：角色設定表
# ------------------------------------------------------------
ROOT = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D')
P = ROOT + '/blender'
if P not in sys.path: sys.path.insert(0, P)
import zr_toon as Z, zr_rig as R, zr_anim as A
for _m in (Z, R, A): importlib.reload(_m)
KEY = globals().get('KEY', 'xiaozhu')

# 體型：肩膀、手臂、髖部、膝蓋、腳踝的位置（公尺）；W 身體寬度倍數、belly 肚子往前凸、limb 手腳粗細、DZ 頭整個往上移
BODY = {
    'kid':    dict(sh_x=.128, sh_z=.63, arm=40, up=.13, fore=.115, hip_x=.074, hip_z=.43, knee=(.079, .23), ankle=(.082, .10), W=1.0, belly=0, limb=1.0, DZ=0.0, shoe=1.0),
    'girl':   dict(sh_x=.124, sh_z=.63, arm=40, up=.13, fore=.115, hip_x=.072, hip_z=.43, knee=(.077, .23), ankle=(.08, .10), W=1.0, belly=0, limb=.94, DZ=0.0, shoe=.96),
    'chubby': dict(sh_x=.18, sh_z=.63, arm=50, up=.125, fore=.11, hip_x=.098, hip_z=.43, knee=(.102, .23), ankle=(.104, .10), W=1.55, belly=.075, limb=1.3, DZ=-.01, shoe=1.12),
    'adult':  dict(sh_x=.155, sh_z=.80, arm=36, up=.165, fore=.14, hip_x=.08, hip_z=.53, knee=(.085, .30), ankle=(.087, .10), W=1.14, belly=0, limb=1.12, DZ=.17, shoe=1.1),
}
CHARS = {
    'xiaozhu':  dict(name='Xiaozhu', body='girl', skin='#F2C29B', acc='#F5D000', hair='bob', weapon='rope'),
    'ajie':     dict(name='Ajie', body='kid', skin='#DFA47C', acc='#E53935', hair='flat', glasses=True, weapon='bag'),
    'xiaoqing': dict(name='Xiaoqing', body='girl', skin='#F2C29B', acc='#1E88E5', hair='pony', weapon='racket'),
    'panghu':   dict(name='Panghu', body='chubby', skin='#EDB68C', acc='#43A047', hair='spiky', weapon=None),
    'yuanyuan': dict(name='Yuanyuan', body='girl', skin='#F2C29B', acc='#FB8C00', hair='buns', weapon='balloon'),
    'teacher':  dict(name='Teacher', body='adult', skin='#D9A07A', acc='#26355E', hair='cap', outfit='track', weapon=None),
}
CH = CHARS[KEY]; B = BODY[CH['body']]; NAME = CH['name']; DZ = B['DZ']; W = B['W']; LW = B['limb']
TRACK = CH.get('outfit') == 'track'

for _o in list(bpy.data.objects): bpy.data.objects.remove(_o)    # 隱藏的物件（武器）選不到，直接刪
for _c in list(bpy.data.collections): bpy.data.collections.remove(_c)
Z.clear_scene(); Z.setup_scene()
for a in list(bpy.data.actions): bpy.data.actions.remove(a)      # 動作名稱要乾淨（idle / run / attack）
C = {'Skin': CH['skin'], 'Hair': '#24202A', 'HairHi': '#675F7E', 'Shirt': '#F7F6F0', 'Teal': '#1FB5B5', 'Acc': CH['acc'],
     'White': '#FAFAF7', 'Sole': '#C5CAD0', 'Lace': '#D6D2C8', 'Emblem': '#2E9E4A', 'Dark': '#2A1A12',
     'Jacket': '#26355E', 'JacketHi': '#4A5F8C', 'Pants': '#24305A', 'Cap': '#26355E', 'CapBrim': '#3B56A8', 'Silver': '#C9CED6'}
M = {k: Z.toon_mat(NAME + '_' + k, v) for k, v in C.items()}
PARTS = []

# ------------------------------------------------------------
# 第 2 章：造型小工具（跟阿仁同一套）
# ------------------------------------------------------------
def _new(name, mat, sub, outline=True):
    ob = bpy.context.object; ob.name = name
    Z.assign(ob, M[mat] if isinstance(mat, str) else mat); Z.smooth(ob, sub)
    ob['outline'] = outline; PARTS.append(ob); return ob

def _link(name, me):
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True); return ob

def ell(name, loc, r, mat, sub=1, seg=20, outline=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=1, location=(0, 0, 0))
    bpy.context.object.data.transform(Matrix.Diagonal((*r, 1)))
    bpy.context.object.location = loc
    return _new(name, mat, sub, outline)

def tube(name, p1, p2, r1, r2, mat, sub=1, verts=16, outline=True):
    p1, p2 = Vector(p1), Vector(p2); d = p2 - p1
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=d.length, location=(p1 + p2) / 2)
    bpy.context.object.rotation_mode = 'QUATERNION'
    bpy.context.object.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return _new(name, mat, sub, outline)

def rbox(name, loc, half, bevel, mat, sub=1, outline=True):
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
    bpy.context.object.data.transform(Matrix.Diagonal((*half, 1)))
    bpy.context.object.location = loc
    md = bpy.context.object.modifiers.new('Bevel', 'BEVEL'); md.width = bevel; md.segments = 3
    return _new(name, mat, sub, outline)

def sweep(name, pts, radii, mat, sub=1, seg=14, mat2=None, paint=None, outline=True):
    """沿 pts 連續的圓管（每段切 4 圈）；paint(第幾段, 朝外方向) 為真的面改用 mat2（條紋、袖口）"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); rings = []; path = []
    for i in range(len(pts) - 1):
        for t in range(4):
            f = t / 4; path.append((Vector(pts[i]).lerp(Vector(pts[i + 1]), f), radii[i] + (radii[i + 1] - radii[i]) * f))
    path.append((Vector(pts[-1]), radii[-1]))
    dirs = []
    for i, (p, r) in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)][0] - path[max(i - 1, 0)][0]).normalized()
        a = t.orthogonal().normalized(); b = t.cross(a)
        ring = []
        for k in range(seg):
            dv = a * math.cos(k * 2 * math.pi / seg) + b * math.sin(k * 2 * math.pi / seg)
            ring.append(bm.verts.new(p + dv * r))
        rings.append(ring); dirs.append([(a * math.cos((k + .5) * 2 * math.pi / seg) + b * math.sin((k + .5) * 2 * math.pi / seg)) for k in range(seg)])
    two = []
    for i in range(len(rings) - 1):
        for k in range(seg):
            f = bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
            if paint and paint(i, dirs[i][k]): two.append(f)
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    if two:
        for f in two: f.material_index = 1
    bm.to_mesh(me); bm.free()
    _link(name, me); ob = _new(name, mat, sub, outline)
    if mat2: ob.data.materials.append(M[mat2])
    return ob

def loft(name, rings, mat, seg=28, sub=1, outline=True):
    """一圈一圈的橢圓疊起來：rings = [(高度, 左右半徑, 前後半徑, 前後位移)…]"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); R_ = []
    for z, rx, ry, yo in rings:
        R_.append([bm.verts.new((rx * math.cos(2 * math.pi * k / seg), yo + ry * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for i in range(len(R_) - 1):
        for k in range(seg):
            bm.faces.new((R_[i][k], R_[i][(k + 1) % seg], R_[i + 1][(k + 1) % seg], R_[i + 1][k]))
    bm.faces.new(R_[0][::-1]); bm.faces.new(R_[-1])
    bm.to_mesh(me); bm.free()
    _link(name, me); return _new(name, mat, sub, outline)

def orient(ob, z_axis, y_axis=None):
    """把物件的區域 Z 軸轉到 z_axis（可再指定 Y 軸大致朝向）"""
    zt = Vector(z_axis).normalized()
    yt = Vector(y_axis or (0, 0, 1)); yt = (yt - zt * yt.dot(zt)).normalized()
    xt = yt.cross(zt)
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = Matrix((xt, yt, zt)).transposed().to_quaternion()

def zig(a, n):
    """三角波（-1～1）：髮尾、瀏海的鋸齒"""
    return math.asin(math.sin(a * n)) / (math.pi / 2)

# ------------------------------------------------------------
# 第 3 章：頭與耳朵（以小孩的高度建，最後整顆頭往上移 DZ）
# ------------------------------------------------------------
HEAD_C = Vector((0, 0, 0.89)); HEAD_R = Vector((0.205, 0.19, 0.205))
H0 = len(PARTS)
head = ell('Head', HEAD_C, HEAD_R, 'Skin', sub=1, seg=32)
chin = .36 if CH['body'] == 'chubby' else (.24 if CH['body'] == 'adult' else .3)   # 胖虎臉比較圓、老師下巴比較方
for v in head.data.vertices:
    z = v.co.z + HEAD_C.z
    t = min(1.0, max(0.0, (HEAD_C.z - 0.03 - z) / 0.17)) * (1.0 if v.co.y < 0.03 else 0.45)
    v.co.x *= 1 - chin * t if CH['body'] != 'chubby' else 1 - 0.12 * t
    v.co.z -= 0.012 * t; v.co.y += 0.012 * t * (1 if v.co.y < 0 else 0)
for s in (-1, 1):
    if CH['hair'] != 'bob':   # 及肩直髮會蓋住耳朵
        ell('Ear_' + ('L' if s > 0 else 'R'), (s * 0.198, 0.01, 0.86), (0.03, 0.022, 0.042), 'Skin')

def on_head(x, z, out=0.0):
    a, b, c = HEAD_R; dz = z - HEAD_C.z
    k = max(0.0, 1 - (x / a) ** 2 - (dz / c) ** 2)
    p = Vector((x, HEAD_C.y - b * math.sqrt(k), z))
    n = Vector((x / a ** 2, (p.y - HEAD_C.y) / b ** 2, dz / c ** 2)).normalized()
    return p + n * out, n

# ------------------------------------------------------------
# 第 4 章：髮型與配件
# ------------------------------------------------------------
CS = Vector((0, 0.012, 0.905)); RS = Vector((0.222, 0.214, 0.228))     # 服貼的頭髮殼（髮型的底）
def capmap(u, C_=CS, R_=RS): return C_ + Vector((u.x * R_.x, u.y * R_.y, u.z * R_.z))
def az_of(q): return math.atan2(q.x, q.y)          # 0=後腦、±π=前額
def front_cone(q, k=0.75): return -q.y > abs(q.x) * k

def shell(name, mapfn, cutfn, shine=None, thick=0.012, mat='Hair'):
    """頭髮殼：球面上每個點用 mapfn 搬到位置，cutfn 為真的挖掉；shine(中心, 法線) 為真的面用亮面色"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1, location=(0, 0, 0))
    ob = bpy.context.object; bm = bmesh.new(); bm.from_mesh(ob.data); cut = []
    for v in bm.verts:
        u = v.co.normalized(); p = mapfn(u)
        if p is None or cutfn(p): cut.append(v); p = p if p is not None else CS.copy()
        v.co = p
    bm.normal_update()
    hl = set(f for f in bm.faces if shine and shine(f.calc_center_median(), f.normal))
    bmesh.ops.delete(bm, geom=cut, context='VERTS')
    bm.faces.index_update(); ids = {f.index for f in bm.faces if f in hl}
    bm.to_mesh(ob.data); bm.free()
    o = _new(name, mat, 0)
    o.data.materials.append(M['HairHi'])
    for poly in o.data.polygons:
        if poly.index in ids: poly.material_index = 1
    if thick:
        md = o.modifiers.new('Thick', 'SOLIDIFY'); md.thickness = thick; md.offset = -1; o.modifiers.move(len(o.modifiers) - 1, 0)
    return o

def band_shine(el0=32, amp=7, n=9, w=4.5, C_=CS):
    """頭頂一圈鋸齒狀的亮光（像參考圖頭髮上那一道灰紫色亮面）"""
    def f(c, nrm):
        q = c - C_
        if q.length < 1e-4 or nrm.z < 0.05: return False
        el = math.degrees(math.asin(max(-1, min(1, q.z / q.length))))
        return abs(el - (el0 + amp * zig(az_of(q), n))) < w
    return f

HAIR = CH['hair']; TAIL = None      # TAIL：會跟著跑步甩的頭髮（馬尾）的骨頭位置
if HAIR == 'bob':          # 小竹：及肩直髮、齊瀏海、髮尾微微外翹
    BOT = 0.715
    def bob_map(u):
        if u.z >= 0: return capmap(u)
        h = Vector((u.x, u.y, 0))
        if h.length < 1e-3 or -u.z > 0.93: return None
        h.normalize(); t = -u.z / 0.93
        bot = BOT + 0.012 * zig(az_of(h), 13) + (0.02 if h.y < -0.3 else 0)
        fl = 1 + 0.12 * t ** 2
        return Vector((CS.x + h.x * RS.x * fl, CS.y + h.y * RS.y * fl, CS.z + (bot - CS.z) * t))
    def bob_cut(p):
        q = p - CS
        return front_cone(q, 0.72) and p.z < 0.895 + 0.008 * zig(p.x * 40, 1)
    shell('Hair', bob_map, bob_cut, band_shine(30, 6, 9))
    d = Vector((-0.8, -0.42, 0.42)).normalized(); cp = capmap(d) + d * 0.012
    clip = rbox('Hairclip', cp, (0.017, 0.044, 0.008), 0.007, 'Acc', sub=1)
    orient(clip, d, (0.45, 0, 1))
elif HAIR == 'flat':       # 阿傑：方方的短平頭
    C2 = Vector((0, 0.008, 0.9)); R2 = Vector((0.217, 0.21, 0.222))
    def flat_map(u):
        p = capmap(u, C2, R2)
        if u.z > 0.15:
            k = 1 + 0.3 * (u.z - 0.15); p.x = C2.x + (p.x - C2.x) * k; p.y = C2.y + (p.y - C2.y) * k
        p.z = min(p.z, 1.108); return p
    def flat_cut(p):
        q = p - C2
        return (front_cone(q, 0.7) and p.z < 0.958) or p.z < 0.80 or (p.z < 0.9 and abs(q.x) > 0.14 and q.y < 0.06)
    shell('Hair', flat_map, flat_cut, lambda c, n: n.z > 0.8 and (c - C2).y < 0.02 and abs(zig(c.x * 30, 1)) < 0.6, thick=0.01)
elif HAIR == 'pony':       # 小晴：服貼的頭髮＋斜瀏海＋高馬尾
    def pony_cut(p):
        q = p - CS
        bang = 0.93 - 0.035 * (q.x + 0.2) / 0.4 + 0.012 * zig(p.x * 45, 1)
        return (front_cone(q, 0.72) and p.z < bang) or p.z < 0.79 or (p.z < 0.88 and abs(q.x) > 0.15 and q.y < 0.05)
    shell('Hair', capmap, pony_cut, band_shine(34, 6, 8), thick=0.01)
    d = Vector((0, 0.62, 0.78)).normalized(); tie = capmap(d)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.034, minor_radius=0.012, location=tie)
    orient(bpy.context.object, d); _new('Hairtie', 'Acc', 1)
    pts = [tie + d * 0.01, tie + Vector((0, 0.07, 0.04)), tie + Vector((0, 0.14, -0.02)), tie + Vector((0, 0.17, -0.15)), tie + Vector((0, 0.14, -0.31)), tie + Vector((0, 0.11, -0.43))]
    sweep('BandTail_Pony', pts, [0.036, 0.066, 0.074, 0.064, 0.042, 0.006], 'Hair', sub=1,
          mat2='HairHi', paint=lambda i, dv: 4 <= i <= 9 and dv.z > 0.5 and abs(dv.x) < 0.5)
    TAIL = [tuple(tie), tuple(tie + Vector((0, 0.16, -0.09))), tuple(tie + Vector((0, 0.11, -0.43)))]
elif HAIR == 'spiky':      # 胖虎：刺刺短髮（阿仁的做法，不戴頭帶）
    CAP_C = Vector((0, 0.018, 0.91)); CAP_R = Vector((0.232, 0.234, 0.244)); FR = 0.955
    def face_cut(p):
        q = p - CAP_C
        return (p.z < FR and -q.y > abs(q.x) * 0.8) or q.z < -0.2 or (q.z < -0.02 and abs(q.x) > 0.15 and q.y < 0.03)
    def dir_of(azd, eld):
        a, e = math.radians(azd), math.radians(eld)
        return Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)))
    CROWN = dir_of(10, 80); TD = []; GA = math.pi * (3 - math.sqrt(5)); NT = 26
    for i in range(NT):
        zz = 1 - (i + 0.5) / NT * 1.5
        if zz < -0.5: break
        el = math.degrees(math.asin(max(-1, min(1, zz)))); azd = math.degrees(i * GA) % 360
        t = dir_of(azd, el); base = CAP_C + Vector((t.x * CAP_R.x, t.y * CAP_R.y, t.z * CAP_R.z))
        if face_cut(base): continue
        away = t - CROWN * t.dot(CROWN); away = away.normalized() if away.length > 1e-4 else Vector((0, 0, 1))
        sw = CROWN.cross(t); sw = sw.normalized() * 0.35 if sw.length > 1e-4 else Vector()
        front = min(azd, 360 - azd) > 118
        up = 0.8 if (front and el > 25) else (0.6 if el > 40 else (0.1 if el > 0 else -0.4))
        bend = ((t * 0.5 + sw * 0.4 + Vector((0, 0, 1.0))) if front else (t * 0.8 + away * 0.7 + sw + Vector((0, 0, up)))).normalized()
        TD.append((t, (0.105 if el > 0 else 0.07) * (0.85 + 0.3 * ((i * 7) % 5) / 4), bend, math.radians(25 if el > 0 else 19)))
    PUSH = {}
    def spiky_map(u):
        base = CAP_C + Vector((u.x * CAP_R.x, u.y * CAP_R.y, u.z * CAP_R.z)); push = Vector()
        for t, ln, bend, wid in TD:
            ang = u.angle(t)
            if ang < wid:
                w = (1 - ang / wid) ** 1.35
                push = push if push.length > ln * w else bend * (ln * w)
        return base + push
    shell('Hair', spiky_map, face_cut, band_shine(48, 9, 6, 4, CAP_C), thick=0)
    for s_ in (-1, 1):
        tube('Sideburn_' + ('L' if s_ > 0 else 'R'), (s_ * 0.19, -0.035, 0.95), (s_ * 0.2, -0.055, 0.87), 0.034, 0.006, 'Hair', sub=0, verts=7)
elif HAIR == 'buns':       # 圓圓：服貼的頭髮＋鋸齒瀏海＋兩顆丸子頭
    def buns_cut(p):
        q = p - CS
        return (front_cone(q, 0.72) and p.z < 0.925 + 0.014 * zig(p.x * 38, 1)) or p.z < 0.8 or (p.z < 0.88 and abs(q.x) > 0.15 and q.y < 0.05)
    shell('Hair', capmap, buns_cut, band_shine(30, 6, 8), thick=0.01)
    for s in (-1, 1):
        d = Vector((s * 0.68, 0.18, 0.71)).normalized(); c = capmap(d) + d * 0.055
        bun = ell('Bun_' + ('L' if s > 0 else 'R'), c, (0.088, 0.085, 0.085), 'Hair', sub=1, seg=24)
        bun.data.materials.append(M['HairHi'])
        for poly in bun.data.polygons:
            n = poly.normal
            if n.z > 0.35 and abs(math.degrees(math.asin(n.z)) - 52 - 8 * zig(math.atan2(n.x, n.y), 5)) < 8: poly.material_index = 1
elif HAIR == 'cap':        # 體育老師：短髮＋深藍鴨舌帽
    C2 = Vector((0, 0.008, 0.9)); R2 = Vector((0.215, 0.208, 0.22))
    def short_cut(p):
        q = p - C2
        return (front_cone(q, 0.7) and p.z < 0.96) or p.z < 0.81 or (p.z < 0.9 and abs(q.x) > 0.14 and q.y < 0.06)
    shell('Hair', lambda u: capmap(u, C2, R2), short_cut, None, thick=0.008)
    CC = Vector((0, 0.01, 0.94)); RC = Vector((0.233, 0.236, 0.19))
    shell('Cap', lambda u: capmap(u, CC, RC) if u.z > -0.08 else None, lambda p: False,
          lambda c, n: n.z > 0.75 and abs(c.x) < 0.07, thick=0.012, mat='Cap')
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1, depth=0.012, location=(0, 0, 0))
    br = bpy.context.object; br.data.transform(Matrix.Diagonal((0.19, 0.2, 1, 1)))
    bm = bmesh.new(); bm.from_mesh(br.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > 0.02], context='VERTS'); bm.to_mesh(br.data); bm.free()
    br.location = (0, -0.1, 0.94); br.rotation_euler = (math.radians(-8), 0, 0)
    _new('CapBrim', 'CapBrim', 1)
    ell('CapButton', (0, 0.01, CC.z + RC.z + 0.004), (0.018, 0.018, 0.01), 'Cap')

if CH.get('glasses'):      # 阿傑：黑框方形眼鏡（臉部貼圖裡沒畫眼鏡）
    for s in (-1, 1):
        p, n = on_head(s * 0.082, 0.85, 0.026)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.011, major_segments=8, minor_segments=6, location=(0, 0, 0))
        g = bpy.context.object; g.data.transform(Matrix.Rotation(math.radians(22.5), 4, 'Z')); g.data.transform(Matrix.Diagonal((1.15, 0.8, 1, 1)))
        g.location = p; orient(g, -n, (0, 0, 1)); _new('Glasses_' + ('L' if s > 0 else 'R'), 'Dark', 0, outline=False)
        e = p + Vector((s * 0.05, 0.005, 0.005))
        tube('Glasses_Arm' + ('L' if s > 0 else 'R'), e, (s * 0.2, 0.03, 0.875), 0.005, 0.005, 'Dark', sub=0, verts=6, outline=False)
    pL, _ = on_head(0.03, 0.86, 0.03); pR, _ = on_head(-0.03, 0.86, 0.03)
    tube('Glasses_Bridge', pR, pL, 0.005, 0.005, 'Dark', sub=0, verts=6, outline=False)

for ob in PARTS[H0:]: ob.location.z += DZ        # 大人：整顆頭往上移
HEAD_C = HEAD_C + Vector((0, 0, DZ))
if TAIL: TAIL = [(x, y, z + DZ) for x, y, z in TAIL]

# ------------------------------------------------------------
# 第 5 章：身體與服裝
# ------------------------------------------------------------
HZ, SZ = B['hip_z'], B['sh_z']
def zmap(z): return HZ + (z - 0.43) * (SZ - HZ) / 0.2 if z <= 0.63 else SZ + (z - 0.63)
nk = 1.2 if CH['body'] == 'adult' else (1.15 if CH['body'] == 'chubby' else 1.0)
tube('Neck', (0, 0.005, SZ + 0.025), (0, 0.005, SZ + 0.1 + (0.02 if CH['body'] == 'adult' else 0)), 0.042 * nk, 0.04 * nk, 'Skin')
BASE = [(.40, .148, .11, .006), (.415, .148, .11, .006), (.47, .14, .103, .006), (.55, .13, .096, .004),
        (.62, .128, .094, .004), (.66, .108, .082, .004), (.685, .062, .052, .004)]
RINGS = []
for i, (z, rx, ry, yo) in enumerate(BASE):
    last = i == len(BASE) - 1
    k = 1 + (W - 1) * (0.3 if last else 1.0)
    bump = max(0.0, 1 - ((z - 0.5) / 0.11) ** 2) * B['belly']
    RINGS.append((zmap(z), rx * k, ry * (1 + (W - 1) * (0.25 if last else 0.85)) + bump, yo - bump * 0.8))
def shirt_front(z):
    for (z1, _, ry1, yo1), (z2, _, ry2, yo2) in zip(RINGS, RINGS[1:]):
        if z1 <= z <= z2:
            t = (z - z1) / (z2 - z1); return (yo1 - ry1) * (1 - t) + (yo2 - ry2) * t
    return RINGS[-1][3] - RINGS[-1][2]
loft('Shirt', RINGS, 'Jacket' if TRACK else 'Shirt')
bpy.ops.mesh.primitive_torus_add(major_radius=0.052 * nk, minor_radius=0.012 * nk, location=(0, 0.002, zmap(0.678)))
if TRACK: bpy.context.object.scale.z = 2.2
_new('Collar', 'Jacket' if TRACK else 'Acc', 1)
for s in (-1, 1):
    ell('Raglan_' + ('L' if s > 0 else 'R'), (s * (B['sh_x'] - 0.016), 0.005, SZ + 0.01), (0.06 * W ** 0.5, 0.075 * W ** 0.6, 0.05), 'JacketHi' if TRACK else 'Acc')
if TRACK:      # 拉鍊、哨子與掛繩
    zt, zb = zmap(0.672), zmap(0.415)
    tube('Emblem_Zip', (0, shirt_front(zb) - 0.009, zb), (0, shirt_front(zt) - 0.004, zt), 0.006, 0.006, 'White', sub=0, verts=6, outline=False)
    wz = zmap(0.57)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.0028, major_segments=24, minor_segments=4, location=(0, -0.02, zmap(0.62)))
    bpy.context.object.rotation_euler = (math.radians(58), 0, 0); _new('Collar_Cord', 'Silver', 0, outline=False)
    ell('Emblem_Whistle', (0.006, shirt_front(wz) - 0.014, wz), (0.016, 0.014, 0.022), 'Silver', sub=1)
else:          # 校徽：左胸小圓環
    ez = zmap(0.6)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.005, major_segments=16, minor_segments=5,
                                     rotation=(math.radians(90), 0, 0), location=(0.058 * W, shirt_front(ez) - 0.002, ez))
    _new('Emblem', 'Emblem', 0, outline=False)
rbox('Shorts', (0, 0.005, HZ - 0.01), (0.11 * W, 0.078 * (1 + (W - 1) * 0.8), 0.045), 0.04, 'Pants' if TRACK else 'Teal')
if not TRACK:  # 短褲褲管＋白條紋
    for s in (-1, 1):
        side = 'L' if s > 0 else 'R'
        lc = Vector((s * B['hip_x'], 0.005, 0.0)); Rr = 0.08 * LW
        tube('ShortLeg_' + side, lc + Vector((0, 0, HZ - 0.03)), lc + Vector((s * 0.008, 0, HZ - 0.125)), Rr * 0.9, Rr * 1.03, 'Teal', sub=0, verts=28)
        for k, ang in enumerate((38, 56)):
            off = Vector((s * math.sin(math.radians(ang)), -math.cos(math.radians(ang)), 0)) * (Rr - 0.003)
            tube(f'Stripe_{side}{k}', lc + off + Vector((0, 0, HZ - 0.055)), lc + off + Vector((s * 0.008, 0, HZ - 0.128)), 0.0065, 0.0065, 'White', sub=0, verts=6, outline=False)

# ------------------------------------------------------------
# 第 6 章：手腳與鞋子
# ------------------------------------------------------------
ARM = math.radians(B['arm'])
for s in (-1, 1):
    side = 'L' if s > 0 else 'R'
    sh = Vector((s * B['sh_x'], 0.005, SZ)); d = Vector((s * math.sin(ARM), 0, -math.cos(ARM)))
    el = sh + d * B['up']; wr = el + d * B['fore']
    if TRACK:      # 長袖外套，袖口一圈白線
        sweep('Arm_' + side, [sh, el, wr], [0.058 * LW, 0.052 * LW, 0.047 * LW], 'Jacket', mat2='White', paint=lambda i, dv: i == 6)
        tube('Sleeve_' + side, sh - d * 0.01, sh + d * 0.06, 0.066 * LW, 0.06 * LW, 'Jacket', sub=0, verts=24)
        tube('Fist_Wrist' + side, wr - d * 0.01, wr + d * 0.025, 0.04 * LW, 0.042 * LW, 'Skin', sub=1)
    else:
        tube('Sleeve_' + side, sh - d * 0.01, sh + d * 0.095, 0.062 * LW, 0.056 * LW, 'Acc', sub=0, verts=24)
        sweep('Arm_' + side, [sh, el, wr], [0.048 * LW, 0.044 * LW, 0.04 * LW], 'Skin')
    ell('Fist_' + side, wr + d * 0.04, (0.055 * LW, 0.05 * LW, 0.058 * LW), 'Skin')
    ell('Thumb_' + side, wr + d * 0.03 + Vector((-s * 0.03, -0.035, 0.01)) * LW, (0.022 * LW, 0.02 * LW, 0.03 * LW), 'Skin')
    hip = Vector((s * B['hip_x'], 0.005, HZ)); kn = Vector((s * B['knee'][0], 0.0, B['knee'][1])); an = Vector((s * B['ankle'][0], 0.0, B['ankle'][1]))
    if TRACK:      # 長褲，外側一條白線
        sweep('Leg_' + side, [hip, kn, an + Vector((0, 0, -0.015))], [0.072 * LW, 0.062 * LW, 0.058 * LW], 'Pants', mat2='White',
              paint=lambda i, dv, s=s: dv.x * s > 0.93)
    else:
        sweep('Leg_' + side, [hip, kn, an], [0.058 * LW, 0.051 * LW, 0.046 * LW], 'Skin')
        tube('Sock_' + side, an + Vector((0, 0, -0.01)), an + Vector((0, 0, 0.035)), 0.05 * LW, 0.048 * LW, 'White')
    sk = B['shoe']; sx = s * B['ankle'][0] + s * 0.006
    rbox('Shoe_' + side, (sx, -0.035 * sk, 0.064), (0.064 * sk, 0.118 * sk, 0.044), 0.042, 'White', sub=2)
    rbox('Sole_' + side, (sx, -0.035 * sk, 0.022), (0.067 * sk, 0.124 * sk, 0.02), 0.019, 'Sole', sub=2)
    ell('Toe_' + side, (sx, -0.12 * sk, 0.05), (0.06 * sk, 0.05 * sk, 0.038), 'White', sub=1)
    for k in range(3):
        rbox(f'Lace_{side}{k}', (sx, (-0.05 - k * 0.026) * sk, 0.108 - k * 0.006), (0.034 * sk, 0.007, 0.005), 0.004, 'Lace', sub=0)

col = bpy.data.collections.get(NAME) or bpy.data.collections.new(NAME)
if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
for ob in PARTS:
    for c in list(ob.users_collection): c.objects.unlink(ob)
    col.objects.link(ob)
    if ob['outline']: Z.add_outline(ob, 0.008 if CH['body'] == 'adult' else 0.007)

bpy.context.view_layer.update()
# ------------------------------------------------------------
# 第 7 章：臉部貼圖貼片（貼圖由 tools/face_tex.py 整理好，兩眼對到 x=±EYE_X、高度 EYE_Z）
# ------------------------------------------------------------
TEX = ROOT + f'/textures/{KEY}_face.png'; info = json.load(open(ROOT + f'/textures/{KEY}_face.json'))
EYE_X, EYE_Z = 0.082, 0.846 + DZ
(uL, vL), (uR, vR) = info['eyeL_img'], info['eyeR_img']
S = (2 * EYE_X) / (uR - uL); U0 = (uL + uR) / 2; V0 = 1 - (vL + vR) / 2
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(head.evaluated_get(dg)); me.name = 'FaceMask'
mask = bpy.data.objects.new('FaceMask', me); col.objects.link(mask); mask.matrix_world = head.matrix_world.copy()
bm = bmesh.new(); bm.from_mesh(me); mw = head.matrix_world
def keep(f):
    c = mw @ f.calc_center_median()
    return c.y < -0.03 and 0.70 + DZ < c.z < 0.965 + DZ and abs(c.x) < 0.175
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.normal_update()
for v in bm.verts: v.co += v.normal * 0.0012
uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new('UVMap')
for f in bm.faces:
    for lp in f.loops:
        w_ = mw @ lp.vert.co; lp[uv].uv = (U0 + w_.x / S, V0 + (w_.z - EYE_Z) / S)
bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
me.materials.clear(); me.materials.append(Z.toon_tex_mat(NAME + '_Face', TEX)); mask['outline'] = False

# ------------------------------------------------------------
# 第 8 章：武器（統一叫 Pole：握在右手，平常隱藏，普攻時才顯示）
# ------------------------------------------------------------
d = Vector((-math.sin(ARM), 0, -math.cos(ARM)))
wr = Vector((-B['sh_x'], 0.005, SZ)) + d * (B['up'] + B['fore']); grip = wr + d * 0.04
AXIS = Vector((0, -1, 0.25)).normalized()
WP = []
def wpart(ob): WP.append(ob); PARTS.remove(ob); return ob
wk = CH['weapon']
if wk == 'rope':           # 小竹：跳繩（兩個把手＋甩出去的繩子）
    wpart(tube('W_Handle1', grip - AXIS * 0.05, grip + AXIS * 0.06, 0.017, 0.015, 'Acc', sub=0, verts=10))
    e = grip + AXIS * 0.06
    pts = [e, e + AXIS * 0.18 + Vector((0.03, 0, -0.06)), e + AXIS * 0.4 + Vector((0.09, 0, -0.05)), e + AXIS * 0.58 + Vector((0.06, 0, 0.05)), e + AXIS * 0.66 + Vector((0.0, 0, 0.1))]
    wpart(sweep('W_Rope', pts, [0.006] * 5, 'Lace', sub=0, seg=6))
    wpart(tube('W_Handle2', pts[-1], pts[-1] + Vector((-0.02, -0.03, 0.1)), 0.015, 0.017, 'Acc', sub=0, verts=10))
elif wk == 'bag':          # 阿傑：書包（背帶握在手上）
    wpart(sweep('W_Strap', [grip, grip + AXIS * 0.1 + Vector((0, 0, 0.03)), grip + AXIS * 0.2], [0.01] * 3, 'Dark', sub=0, seg=6))
    c = grip + AXIS * 0.31
    bag = wpart(rbox('W_Bag', c, (0.1, 0.05, 0.12), 0.03, Z.toon_mat(NAME + '_Bag', '#2E4A86'), sub=1))
    orient(bag, AXIS.cross(Vector((1, 0, 0))), AXIS)
    flap = wpart(rbox('W_Flap', c, (0.102, 0.052, 0.06), 0.02, Z.toon_mat(NAME + '_BagFlap', '#E53935'), sub=1))
    orient(flap, AXIS.cross(Vector((1, 0, 0))), AXIS); flap.location = c + AXIS * 0.07
elif wk == 'racket':       # 小晴：羽球拍
    wpart(tube('W_Grip', grip - AXIS * 0.06, grip + AXIS * 0.1, 0.016, 0.015, 'Acc', sub=0, verts=10))
    wpart(tube('W_Shaft', grip + AXIS * 0.1, grip + AXIS * 0.3, 0.006, 0.005, 'Silver', sub=0, verts=6))
    hc = grip + AXIS * 0.41; nrm = AXIS.cross(Vector((1, 0, 0))).normalized()
    bpy.ops.mesh.primitive_torus_add(major_radius=0.085, minor_radius=0.008, major_segments=28, minor_segments=6, location=(0, 0, 0))
    fr = bpy.context.object; fr.data.transform(Matrix.Diagonal((1, 1.3, 1, 1))); fr.location = hc; orient(fr, nrm, AXIS)
    wpart(_new('W_Frame', 'Acc', 0))
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.083, depth=0.003, location=(0, 0, 0))
    st = bpy.context.object; st.data.transform(Matrix.Diagonal((1, 1.3, 1, 1))); st.location = hc; orient(st, nrm, AXIS)
    wpart(_new('W_Strings', Z.toon_mat(NAME + '_Strings', '#E8ECF2'), 0, outline=False))
elif wk == 'balloon':      # 圓圓：水球
    c = grip + AXIS * 0.075 + Vector((0, 0, 0.02))
    wpart(ell('W_Balloon', c, (0.065, 0.062, 0.07), Z.toon_mat(NAME + '_Water', '#4FC3F7'), sub=1))
    wpart(ell('W_Knot', c - AXIS * 0.07, (0.014, 0.014, 0.014), Z.toon_mat(NAME + '_Water', '#4FC3F7'), sub=1))
pole = None
if WP:
    bpy.ops.object.select_all(action='DESELECT')
    for o in WP: o.select_set(True)
    bpy.context.view_layer.objects.active = WP[0]
    for o in WP:      # 合併前先套用倒角、細分（合併後每個零件的修改器會不見）
        for md in list(o.modifiers):
            if md.name == 'Outline': o.modifiers.remove(md); continue
            with bpy.context.temp_override(object=o, active_object=o):
                bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.ops.object.join(); pole = bpy.context.object; pole.name = 'Pole'
    for c in list(pole.users_collection): c.objects.unlink(pole)
    col.objects.link(pole); Z.add_outline(pole, 0.006)

# ------------------------------------------------------------
# 第 9 章：骨架、蒙皮、動作
# ------------------------------------------------------------
hz = HZ
R.RULES = [(p, ('grad:chest,hips,%.3f,%.3f' % (hz + .15, hz + .02)) if p == 'Shirt' else
            (b.replace('0.40,0.33', '%.3f,%.3f' % (hz - .03, hz - .10)) if isinstance(b, str) and b.startswith('grad:hips') else b))
           for p, b in R.RULES]
tail = TAIL or [(0, 0.2, 1.0 + DZ), (0, 0.3, 0.95 + DZ), (0, 0.35, 0.9 + DZ)]
J = R.joints_humanoid(sh_x=B['sh_x'], sh_z=SZ, arm_deg=B['arm'], up_len=B['up'], fore_len=B['fore'],
                      hip_x=B['hip_x'], hip_z=HZ, knee=B['knee'], ankle=B['ankle'], head_top=1.12 + DZ, tail_pts=tail)
arm = R.build_armature(NAME + '_Rig', J, col)
R.skin(col, arm)
for side in ('L', 'R'):        # 手腕那一截（老師）：跟手掌走
    o = bpy.data.objects.get('Fist_Wrist' + side)
    if o:
        for g in list(o.vertex_groups): o.vertex_groups.remove(g)
        o.vertex_groups.new(name='hand.' + side).add([v.index for v in o.data.vertices], 1.0, 'REPLACE')
A.make_idle(arm); A.make_attack(arm, weapon_axis=tuple(AXIS)); A.make_run(arm)
ad = arm.animation_data
for nm in ('run', 'attack'):
    tr = ad.nla_tracks.new(); tr.name = nm
    st = tr.strips.new(nm, 1, bpy.data.actions[nm]); st.blend_type = 'REPLACE'
ad.action = None
if pole: pole.hide_render = True; pole.hide_viewport = True
bpy.context.scene.render.fps = A.FPS
print(NAME, '零件', len(col.objects), '骨頭', len(arm.data.bones), '動作', [a.name for a in bpy.data.actions], '武器', bool(pole))
