# 從 Codex 畫的 3D 三視圖裡切出「正面」那一個人：
#   img/front_<角色>.webp：正面全身（透明背景，絕招特寫用）
#   img/port_<角色>.webp：正面頭像（選角卡片、儀表板圓框用）
# 用法：python3 tools/front_portraits.py <三視圖資料夾> <遊戲資料夾>
import sys, numpy as np
from PIL import Image
from scipy import ndimage
REF, GAME = sys.argv[1], sys.argv[2]
SRC = {'arin': REF + '/arin_turnaround_3d.png'}
for k in ['xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher']: SRC[k] = REF + f'/chars/{k}_turnaround_3d.png'
CARD_BG = (215, 236, 208)

for k, path in SRC.items():
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.int32); H, W, _ = im.shape
    bg = np.median(np.concatenate([im[:20].reshape(-1, 3), im[-20:].reshape(-1, 3)]), axis=0)
    near = np.abs(im - bg).sum(axis=2) < 40
    # 只把「從邊緣連過來的背景色」當背景（白衣服不會被挖掉）
    lab, _ = ndimage.label(near)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bgmask = np.isin(lab, list(edge))
    fg = ~bgmask
    fg = ndimage.binary_opening(fg, iterations=2)
    # 三個人裡最左邊那個：找出前景各欄位的連續區段
    cols = fg.any(axis=0); segs = []; x = 0
    while x < W:
        if cols[x]:
            x0 = x
            while x < W and cols[x]: x += 1
            if x - x0 > W * 0.08: segs.append((x0, x))
        else: x += 1
    x0, x1 = segs[0]
    rows = np.nonzero(fg[:, x0:x1].any(axis=1))[0]; y0, y1 = rows[0], rows[-1] + 1
    alpha = ndimage.gaussian_filter(fg.astype(np.float32), 0.8)
    rgba = np.dstack([im, (np.clip(alpha, 0, 1) * 255)]).astype(np.uint8)
    fig = Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA')
    full = fig.copy(); full.thumbnail((520, 1000)); full.save(f'{GAME}/img/front_{k}.webp', quality=90)
    # 頭像：以頭頂往下取正方形（大小用身高比例；老師頭身比較高）；水平中心用上方 25% 的重心（避開阿仁的頭帶飄帶）
    fh, fw = fig.size[1], fig.size[0]; a = np.asarray(fig)[..., 3] > 128
    side = int(fh * (0.33 if k == 'teacher' else 0.43)); pad = int(side * 0.05)
    ys, xs = np.nonzero(a[:int(fh * 0.25)]); cx = int(np.median(xs)); hw = side
    cv = Image.new('RGBA', (side, side), CARD_BG + (255,))
    cv.alpha_composite(fig.crop((cx - side // 2, 0, cx + side // 2, side - pad)), (0, pad))
    cv.convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{GAME}/img/port_{k}.webp', quality=90)
    print(k, fig.size, '頭寬', hw)
