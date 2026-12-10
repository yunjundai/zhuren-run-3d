"""
竹仁跑跑3D：阿仁模型（Q 版，身高約 1.2 公尺，臉朝 -Y，左手在 +X）
在 Blender 裡執行：exec(open(這個檔).read())
====================================================================
第 1 章：準備（載入共用工具、材質表）
第 2 章：造型小工具（橢球、管子、圓角方塊、貼在臉上的五官）
第 3 章：頭、臉、耳朵
第 4 章：頭髮與頭帶
第 5 章：身體與校服（上衣、插肩袖、領口、校徽、短褲白條紋）
第 6 章：手腳、鞋子、手錶
第 7 章：描邊、整理到「Arin」集合
"""
import bpy, bmesh, math, sys, os, importlib
from mathutils import Vector, Matrix, Quaternion

# ------------------------------------------------------------
# 第 1 章：準備
# ------------------------------------------------------------
P = os.path.expanduser('~/Desktop/遊戲設計/竹仁跑跑3D/blender')
if P not in sys.path: sys.path.insert(0, P)
import zr_toon as Z; importlib.reload(Z)

C = {  # 材質名稱 → 顏色
    'Skin': '#F2C29B', 'Hair': '#24202A', 'Shirt': '#F7F6F0', 'Teal': '#1FB5B5',
    'White': '#FAFAF7', 'Sole': '#C5CAD0', 'Sclera': '#FFFFFF', 'Iris': '#4A3426',
    'Pupil': '#140C08', 'Mouth': '#8A3426', 'Blush': '#F4A3A0', 'Watch': '#1C1C1E',
    'Emblem': '#2E9E4A', 'Brow': '#24202A', 'HairHi': '#675F7E', 'Lace': '#D6D2C8', 'TealDark': '#168F8F',
}
M = {k: Z.toon_mat('Arin_' + k, v) for k, v in C.items()}
PARTS = []   # 建好的零件，最後統一處理

# ------------------------------------------------------------
# 第 2 章：造型小工具
# ------------------------------------------------------------
def _new(name, mat, sub, outline=True):
    ob = bpy.context.object; ob.name = name
    Z.assign(ob, M[mat]); Z.smooth(ob, sub)
    ob['outline'] = outline; PARTS.append(ob); return ob

def ell(name, loc, r, mat, sub=1, seg=20, outline=True):
    """橢球：loc 中心、r=(x 半徑, y 半徑, z 半徑)"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=1, location=(0, 0, 0))
    bpy.context.object.data.transform(Matrix.Diagonal((*r, 1)))
    bpy.context.object.location = loc
    return _new(name, mat, sub, outline)

def tube(name, p1, p2, r1, r2, mat, sub=1, verts=16, outline=True):
    """從 p1 到 p2 的管子（p1 端半徑 r1，p2 端半徑 r2）"""
    p1, p2 = Vector(p1), Vector(p2); d = p2 - p1
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=d.length, location=(p1 + p2) / 2)
    bpy.context.object.rotation_mode = 'QUATERNION'
    bpy.context.object.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return _new(name, mat, sub, outline)

def rbox(name, loc, half, bevel, mat, sub=1):
    """圓角方塊：half=(半寬, 半深, 半高)"""
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
    bpy.context.object.data.transform(Matrix.Diagonal((*half, 1)))
    bpy.context.object.location = loc
    md = bpy.context.object.modifiers.new('Bevel', 'BEVEL'); md.width = bevel; md.segments = 3
    return _new(name, mat, sub)

HEAD_C = Vector((0, 0, 0.89)); HEAD_R = Vector((0.205, 0.19, 0.205))

def on_head(x, z, out=0.0):
    """臉上 (x, z) 對應到頭橢球正面的點與法線"""
    a, b, c = HEAD_R; dz = z - HEAD_C.z
    k = max(0.0, 1 - (x / a) ** 2 - (dz / c) ** 2)
    p = Vector((x, HEAD_C.y - b * math.sqrt(k), z))
    n = Vector((x / a ** 2, (p.y - HEAD_C.y) / b ** 2, dz / c ** 2)).normalized()
    return p + n * out, n

def decal(name, x, z, w, h, mat, out=0.004, roll=0.0, depth=0.006):
    """貼在臉上的五官（扁橢圓），roll 是在臉的平面上轉的角度"""
    p, n = on_head(x, z, out)
    ob = ell(name, (0, 0, 0), (w, depth, h), mat, sub=1, seg=12, outline=False)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = n.to_track_quat('-Y', 'Z') @ Quaternion((0, 1, 0), math.radians(roll))
    ob.location = p; return ob

# ------------------------------------------------------------
# 第 3 章：頭、臉、耳朵
# ------------------------------------------------------------
head = ell('Head', HEAD_C, HEAD_R, 'Skin', sub=1, seg=32)
for v in head.data.vertices:              # 下巴收尖：越往下、越前面，左右越窄
    z = v.co.z + HEAD_C.z
    t = min(1.0, max(0.0, (HEAD_C.z - 0.03 - z) / 0.17)) * (1.0 if v.co.y < 0.03 else 0.45)
    v.co.x *= 1 - 0.3 * t; v.co.z -= 0.012 * t; v.co.y += 0.012 * t * (1 if v.co.y < 0 else 0)
for s in (-1, 1):
    ell('Ear_' + ('L' if s > 0 else 'R'), (s * 0.198, 0.01, 0.86), (0.03, 0.022, 0.042), 'Skin')
    side = 'L' if s > 0 else 'R'
    decal('EyeWhite_' + side, s * 0.068, 0.858, 0.050, 0.062, 'Sclera', out=0.002)
    decal('Iris_' + side, s * 0.064, 0.853, 0.038, 0.054, 'Iris', out=0.006)
    decal('Pupil_' + side, s * 0.064, 0.850, 0.018, 0.028, 'Pupil', out=0.009)
    decal('Shine_' + side, s * 0.054, 0.872, 0.011, 0.013, 'Sclera', out=0.012)
    decal('Brow_' + side, s * 0.072, 0.93, 0.05, 0.015, 'Brow', out=0.004, roll=-s * 16, depth=0.01)
    decal('Blush_' + side, s * 0.122, 0.812, 0.026, 0.012, 'Blush', out=0.001)
# 嘴巴：半圈微笑
bpy.ops.mesh.primitive_torus_add(major_radius=0.028, minor_radius=0.0055, major_segments=16, minor_segments=6,
                                 rotation=(math.radians(90), 0, 0))
mo = bpy.context.object; bpy.ops.object.transform_apply(rotation=True)
bm = bmesh.new(); bm.from_mesh(mo.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 0.004], context='VERTS')
bm.to_mesh(mo.data); bm.free()
mp, _ = on_head(0, 0.805, 0.0); mo.location = mp + Vector((0, 0.004, 0.012))
_new('Mouth', 'Mouth', 0, outline=False)

# ------------------------------------------------------------
# 第 4 章：頭髮與頭帶
# ------------------------------------------------------------
# 頭髮：一整顆細分球（頭髮的底），再依「髮束表」把表面往外推出一撮撮尖尖的髮束
CAP_C = Vector((0, 0.022, 0.915)); CAP_R = Vector((0.24, 0.242, 0.252))
BAND_Z0, BAND_TILT = 0.972, math.tan(math.radians(12))
def band_z(y): return BAND_Z0 + (y - 0.02) * BAND_TILT     # 頭帶在這個前後位置的高度
def face_cut(p):
    """頭髮殼上要挖掉的地方：臉（前方、頭帶以下）、耳朵以下的兩側、太低的地方"""
    q = p - CAP_C
    return (p.z < band_z(p.y) + 0.012 and -q.y > abs(q.x) * 0.8) or q.z < -0.235 or (q.z < -0.02 and abs(q.x) > 0.15 and q.y < 0.03) or (q.z < -0.075 and abs(q.x) > 0.12 and q.y < 0.045)

def dir_of(az, el):
    """az 0=後腦(+Y)、90=左側(+X)、180=前額；el 仰角 → 單位方向"""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)))

# 髮束：用費氏螺旋平均撒在頭髮上；每撮從頭頂的「髮旋」往外掃、尖端朝外朝下（參考 arin_head_3d.png）
CROWN = dir_of(15, 72)                       # 髮旋在頭頂偏後
TD = []; GA = math.pi * (3 - math.sqrt(5)); NT = 46
for i in range(NT):
    zz = 1 - (i + 0.5) / NT * 1.55
    if zz < -0.55: break
    el = math.degrees(math.asin(max(-1, min(1, zz)))); az = math.degrees(i * GA) % 360
    t = dir_of(az, el); base = CAP_C + Vector((t.x * CAP_R.x, t.y * CAP_R.y, t.z * CAP_R.z))
    if face_cut(base) or abs(base.z - band_z(base.y)) < 0.03: continue
    away = t - CROWN * t.dot(CROWN)
    away = away.normalized() if away.length > 1e-4 else Vector((0, 0, 1))
    swirl = CROWN.cross(t).normalized() * 0.35 if CROWN.cross(t).length > 1e-4 else Vector()
    front = min(az, 360 - az) > 118
    up = 0.55 if (front and el > 30) else (0.15 if el > 45 else (-0.25 if el > 0 else -0.6))
    if front: bend = (t * 0.55 - away * 0.25 + swirl * 0.5 + Vector((0, 0, 1.0))).normalized()   # 前額的髮束往上豎
    else: bend = (t * 0.75 + away * 0.85 + swirl + Vector((0, 0, up))).normalized()
    ln = (0.115 if el > 0 else 0.09) * (0.85 + 0.3 * ((i * 7) % 5) / 4)
    TD.append((t, ln, bend, math.radians(17 if el > 0 else 14)))
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1, location=(0, 0, 0))
hair = bpy.context.object
bm = bmesh.new(); bm.from_mesh(hair.data); cut = []; PUSH = {}
for v in bm.verts:
    u = v.co.normalized()
    base = CAP_C + Vector((u.x * CAP_R.x, u.y * CAP_R.y, u.z * CAP_R.z))
    if face_cut(base): cut.append(v)
    push = Vector()
    for t, ln, bend, wid in TD:
        ang = u.angle(t)
        if ang < wid:
            w = (1 - ang / wid) ** 1.35
            push = push if push.length > ln * w else bend * (ln * w)   # 取最強的一撮，髮束之間才有凹口
    # 頭帶經過的地方不長髮束（頭帶才貼得住）
    gap = abs(base.z - band_z(base.y))
    if gap < 0.05: push *= (gap / 0.05) ** 2
    v.co = base + push; PUSH[v.index] = push.length
# 亮面：髮束上半段、朝上（或朝前上）的面，像參考圖頭頂那幾道灰色鋸齒亮光
bm.normal_update()
hl = [f for f in bm.faces if sum(PUSH.get(v.index, 0) for v in f.verts) / len(f.verts) > 0.028
      and f.normal.z > 0.3 and (f.calc_center_median() - CAP_C).z > 0.02]
bmesh.ops.delete(bm, geom=cut, context='VERTS')
bm.faces.index_update(); hls = set(hl)
hl_ids = {f.index for f in bm.faces if f in hls}
bm.to_mesh(hair.data); bm.free()
hair_ob = _new('Hair', 'Hair', 0)
hair_ob.data.materials.append(M['HairHi'])
for poly in hair_ob.data.polygons:
    if poly.index in hl_ids: poly.material_index = 1
# 鬢角：耳朵前面往下的一小撮
for s_ in (-1, 1):
    tube('Sideburn_' + ('L' if s_ > 0 else 'R'), (s_ * 0.185, -0.04, 0.95), (s_ * 0.195, -0.06, 0.875), 0.036, 0.006, 'Hair', sub=0, verts=7)

# 頭帶：每個角度量出頭（或頭髮底）的表面，貼著繞一圈，前低後高
def inside(p):
    q = Vector(((p.x - HEAD_C.x) / HEAD_R.x, (p.y - HEAD_C.y) / HEAD_R.y, (p.z - HEAD_C.z) / HEAD_R.z))
    if q.length <= 1: return True
    c = Vector(((p.x - CAP_C.x) / CAP_R.x, (p.y - CAP_C.y) / CAP_R.y, (p.z - CAP_C.z) / CAP_R.z))
    return c.length <= 1 and not face_cut(p)
def surf_r(th, z):
    lo, hi = 0.0, 0.4
    for _ in range(24):
        mid = (lo + hi) / 2; p = Vector((math.sin(th) * mid, 0.016 + math.cos(th) * mid, z))
        lo, hi = (mid, hi) if inside(p) else (lo, mid)
    return lo
me = bpy.data.meshes.new('Headband'); bm = bmesh.new(); rows = []; N = 56; HH = 0.03
for i in range(N):
    th = 2 * math.pi * i / N
    y_guess = 0.016 + math.cos(th) * 0.21; zc = band_z(y_guess)
    col_ = []
    for dz in (-HH, 0, HH):
        r = max(surf_r(th, zc + dz), surf_r(th, zc)) + 0.007
        col_.append(bm.verts.new((math.sin(th) * r, 0.016 + math.cos(th) * r, zc + dz)))
    rows.append(col_)
for i in range(N):
    a, b = rows[i], rows[(i + 1) % N]
    for k in range(2): bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
bm.to_mesh(me); bm.free()
band = bpy.data.objects.new('Headband', me); bpy.context.collection.objects.link(band)
bpy.context.view_layer.objects.active = band; band.select_set(True)
_new('Headband', 'Teal', 1)
md = band.modifiers.new('Thick', 'SOLIDIFY'); md.thickness = 0.011; md.offset = 1; band.modifiers.move(len(band.modifiers) - 1, 0)
KY = 0.016 + surf_r(0, band_z(0.24)) + 0.02
ell('BandKnot', (-0.03, KY, band_z(KY)), (0.042, 0.03, 0.036), 'Teal')

def ribbon(name, pts, w):
    """飄帶：沿著 pts 做一條有寬度的帶子"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); prev = None
    for i, p in enumerate(pts):
        p = Vector(p); t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        side = t.cross(Vector((0, 0, 1))).normalized(); up = side.cross(t).normalized()
        ww = w * (1 - 0.35 * i / (len(pts) - 1))
        a = bm.verts.new(p + up * ww); b = bm.verts.new(p - up * ww)
        if prev: bm.faces.new((prev[0], prev[1], b, a))
        prev = (a, b)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    o = _new(name, 'Teal', 1)
    md = o.modifiers.new('Thick', 'SOLIDIFY'); md.thickness = 0.01; o.modifiers.move(len(o.modifiers) - 1, 0)
    return o
ribbon('BandTail_A', [(-0.05, KY + 0.01, band_z(KY)), (-0.11, KY + 0.05, band_z(KY) + 0.01), (-0.18, KY + 0.08, band_z(KY) - 0.015), (-0.25, KY + 0.1, band_z(KY) - 0.01), (-0.30, KY + 0.11, band_z(KY) - 0.045)], 0.046)
ribbon('BandTail_B', [(-0.045, KY + 0.01, band_z(KY) - 0.015), (-0.085, KY + 0.06, band_z(KY) - 0.06), (-0.13, KY + 0.09, band_z(KY) - 0.11), (-0.17, KY + 0.11, band_z(KY) - 0.14), (-0.21, KY + 0.12, band_z(KY) - 0.19)], 0.042)

# ------------------------------------------------------------
# 第 5 章：身體與校服
# ------------------------------------------------------------
tube('Neck', (0, 0.005, 0.655), (0, 0.005, 0.73), 0.042, 0.04, 'Skin')
def loft(name, rings, mat, seg=28, sub=1, outline=True):
    """一圈一圈的橢圓疊起來：rings = [(高度, 左右半徑, 前後半徑, 前後位移)…]，最下面封底"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); R_ = []
    for z, rx, ry, yo in rings:
        R_.append([bm.verts.new((rx * math.cos(2 * math.pi * k / seg), yo + ry * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for i in range(len(R_) - 1):
        for k in range(seg):
            bm.faces.new((R_[i][k], R_[i][(k + 1) % seg], R_[i + 1][(k + 1) % seg], R_[i + 1][k]))
    bm.faces.new(R_[0][::-1]); bm.faces.new(R_[-1])
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    return _new(name, mat, sub, outline)
loft('Shirt', [(0.40, 0.148, 0.11, 0.006), (0.415, 0.148, 0.11, 0.006), (0.47, 0.14, 0.103, 0.006), (0.55, 0.13, 0.096, 0.004),
               (0.62, 0.128, 0.094, 0.004), (0.66, 0.108, 0.082, 0.004), (0.685, 0.062, 0.052, 0.004)], 'Shirt')
bpy.ops.mesh.primitive_torus_add(major_radius=0.052, minor_radius=0.012, location=(0, 0.002, 0.678))
_new('Collar', 'Teal', 1)
for s in (-1, 1):
    side = 'L' if s > 0 else 'R'
    ell('Raglan_' + side, (s * 0.112, 0.005, 0.64), (0.06, 0.075, 0.05), 'Teal')
# 校徽：左胸小圓環
bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.005, major_segments=16, minor_segments=5, rotation=(math.radians(90), 0, 0),
                                 location=(0.058, -0.094, 0.6))
_new('Emblem', 'Emblem', 0, outline=False)
# 短褲：腰部＋兩條褲管，褲管前外側各兩條白條紋（一半埋進布料）
rbox('Shorts', (0, 0.005, 0.42), (0.12, 0.087, 0.045), 0.04, 'Teal')
for s in (-1, 1):
    side = 'L' if s > 0 else 'R'
    lc = Vector((s * 0.074, 0.005, 0.0)); R = 0.08
    tube('ShortLeg_' + side, lc + Vector((0, 0, 0.40)), lc + Vector((s * 0.008, 0, 0.305)), R * 0.9, R * 1.03, 'Teal', sub=0, verts=28)
    for k, ang in enumerate((38, 56)):
        off = Vector((s * math.sin(math.radians(ang)), -math.cos(math.radians(ang)), 0)) * (R - 0.003)
        tube(f'Stripe_{side}{k}', lc + off + Vector((0, 0, 0.375)), lc + off + Vector((s * 0.008, 0, 0.302)), 0.0065, 0.0065, 'White', sub=0, verts=6, outline=False)

# ------------------------------------------------------------
# 第 6 章：手腳、鞋子、手錶（A 字站姿，手往外張約 40 度）
# 手和腳各是一條連續的管子（中間多切幾圈，綁骨架後關節才彎得漂亮）
# ------------------------------------------------------------
def limb(name, pts, radii, mat):
    """沿 pts 連續的圓管，每段切 4 圈；radii 是每個點的半徑"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); rings = []; SEG = 14
    path = []
    for i in range(len(pts) - 1):
        for t in range(4):
            f = t / 4; path.append((Vector(pts[i]).lerp(Vector(pts[i + 1]), f), radii[i] + (radii[i + 1] - radii[i]) * f))
    path.append((Vector(pts[-1]), radii[-1]))
    for i, (p, r) in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)][0] - path[max(i - 1, 0)][0]).normalized()
        a = t.orthogonal().normalized(); b = t.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(k * 2 * math.pi / SEG) + b * math.sin(k * 2 * math.pi / SEG)) * r) for k in range(SEG)])
    for i in range(len(rings) - 1):
        for k in range(SEG):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % SEG], rings[i + 1][(k + 1) % SEG], rings[i + 1][k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    return _new(name, mat, 1)

ARM = math.radians(40)
for s in (-1, 1):
    side = 'L' if s > 0 else 'R'
    sh = Vector((s * 0.128, 0.005, 0.63)); d = Vector((s * math.sin(ARM), 0, -math.cos(ARM)))
    el = sh + d * 0.13; wr = el + d * 0.115
    tube('Sleeve_' + side, sh - d * 0.01, sh + d * 0.095, 0.062, 0.056, 'Teal', sub=0, verts=24)
    limb('Arm_' + side, [sh, el, wr], [0.048, 0.044, 0.04], 'Skin')
    ell('Fist_' + side, wr + d * 0.04, (0.055, 0.05, 0.058), 'Skin')
    ell('Thumb_' + side, wr + d * 0.03 + Vector((-s * 0.03, -0.035, 0.01)), (0.022, 0.02, 0.03), 'Skin')
    if s > 0:   # 左手腕：手錶
        tube('WatchBand', wr - d * 0.014, wr + d * 0.014, 0.043, 0.043, 'Watch', sub=1)
        ell('WatchFace', wr + Vector((0, -0.036, 0)), (0.026, 0.014, 0.024), 'Watch')
    hip = Vector((s * 0.074, 0.005, 0.43)); kn = Vector((s * 0.079, 0.0, 0.23)); an = Vector((s * 0.082, 0.0, 0.10))
    limb('Leg_' + side, [hip, kn, an], [0.058, 0.051, 0.046], 'Skin')
    tube('Sock_' + side, an + Vector((0, 0, -0.01)), an + Vector((0, 0, 0.035)), 0.05, 0.048, 'White')
    rbox('Shoe_' + side, (s * 0.088, -0.035, 0.064), (0.064, 0.118, 0.044), 0.042, 'White', sub=2)
    rbox('Sole_' + side, (s * 0.088, -0.035, 0.022), (0.067, 0.124, 0.02), 0.019, 'Sole', sub=2)
    ell('Toe_' + side, (s * 0.088, -0.12, 0.05), (0.06, 0.05, 0.038), 'White', sub=1)
    for k in range(3):
        rbox(f'Lace_{side}{k}', (s * 0.088, -0.05 - k * 0.026, 0.108 - k * 0.006), (0.034, 0.007, 0.005), 0.004, 'Lace', sub=0)

# ------------------------------------------------------------
# 第 7 章：描邊、整理
# ------------------------------------------------------------
col = bpy.data.collections.get('Arin') or bpy.data.collections.new('Arin')
if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
for ob in PARTS:
    for c in list(ob.users_collection): c.objects.unlink(ob)
    col.objects.link(ob)
    if ob['outline']: Z.add_outline(ob, 0.007)
print('阿仁零件數', len(PARTS))
