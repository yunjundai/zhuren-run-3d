# 臉部貼圖整理：背景校正成模型膚色、找出兩眼中心（給 Blender 對位用）
import json, sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W, _ = im.shape
# 第 3 個參數可指定膚色（例如 '#DFA47C'），預設阿仁的膚色
SKIN = np.array([int((sys.argv[3] if len(sys.argv) > 3 else '#F2C29B').lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
# 背景色：四個角落的中位數
corners = np.concatenate([im[:40, :40].reshape(-1, 3), im[:40, -40:].reshape(-1, 3), im[-40:, :40].reshape(-1, 3), im[-40:, -40:].reshape(-1, 3)])
bg = np.median(corners, axis=0)
dist = np.linalg.norm(im - bg, axis=2)
w = np.clip(1 - dist / 70, 0, 1)[..., None]           # 越接近背景，越往膚色修正
fixed = np.clip(im + (SKIN - bg) * w, 0, 255).astype(np.uint8)
Image.fromarray(fixed).resize((1024, 1024), Image.LANCZOS).save(out)
# 眼睛：上半到中間那一帶的「白色眼白」，左右各取重心
lum = im.mean(axis=2); sat = im.max(axis=2) - im.min(axis=2)
white = (lum > 228) & (sat < 25)
ys, xs = np.nonzero(white[int(H * .25):int(H * .7)]); ys = ys + int(H * .25)
eyes = []
for side in (xs < W / 2, xs >= W / 2):
    eyes.append([float(xs[side].mean() / W), float(ys[side].mean() / H)])
# 嘴巴：下半部最暗的線的重心
dark = (lum < 70)
my, mx = np.nonzero(dark[int(H * .6):int(H * .9)]); my = my + int(H * .6)
info = {'bg': bg.tolist(), 'eyeL_img': eyes[0], 'eyeR_img': eyes[1], 'mouth_img': [float(mx.mean() / W), float(my.mean() / H)]}
print(json.dumps(info))
json.dump(info, open(out.replace('.png', '.json'), 'w'))
