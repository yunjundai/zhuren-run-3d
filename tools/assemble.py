# 組裝 3D 版的 src/main.js：
#   2D 版（竹仁跑跑/index.html）的遊戲規則、音效、介面章節照搬，
#   畫面章節換成 3D（tools/part_view3d.js），再補上頭尾（載入 three.js、縮放、主迴圈）。
# 用法：python3 tools/assemble.py <2D 版 index.html> <輸出 main.js>
import re, sys
src, out = sys.argv[1], sys.argv[2]
html = open(src, encoding='utf-8').read()
js = html[html.index('<script>') + 8: html.rindex('</script>')]

# 依章節標題切開
heads = [(m.start(), m.group(1)) for m in re.finditer(r'/\* =+\n   第 ([\d-]+) 章', js)]
CH = {}
for i, (pos, name) in enumerate(heads):
    end = heads[i + 1][0] if i + 1 < len(heads) else len(js)
    CH[name] = js[pos:end]

def rep(s, a, b, n=1):
    assert s.count(a) >= 1, ('找不到要替換的字串', a[:60])
    return s.replace(a, b) if n == 0 else s.replace(a, b, n)

# 第 1 章：畫布換成介面層，寬度跟著螢幕
c1 = CH['1']
c1 = rep(c1, "const W = 540, H = 960, K = W / 2;\nconst cv = document.getElementById('cv'), g = cv.getContext('2d');",
         "let W = 960; const H = 540, K = W / 2;            // 介面座標：高度固定 540，寬度跟著螢幕比例\n"
         "const hudCv = document.getElementById('hud'), g = hudCv.getContext('2d');\n"
         "let HS = 1, DPR = Math.min(devicePixelRatio || 1, 2);   // 介面縮放倍率、螢幕像素密度")
c1 = rep(c1, "const lerp = (a, b, t) => a + (b - a) * t;", "const lerp = (a, b, t) => a + (b - a) * t;\nconst damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));   // 平滑追上")

# 第 3 章：頭像優先用 3D 版（Blender 算的），沒有就用 2D 版
c3 = CH['3']
c3 = rep(c3, "const IMG = {};", "const IMG = {};\n// 已經有 3D 模型的角色，用 Blender 算的頭像與立繪\nconst HERO3D = ['arin', 'xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher'];\nconst PORT3D = Object.fromEntries(HERO3D.map(k => [k, 'img/port_' + k + '.webp']));\nconst POSTER = Object.fromEntries(HERO3D.map(k => [k, 'img/' + k + '_win.webp']));\n"
         "const PORT_SRC = k => PORT3D[k] || ((AC_[k] && AC_[k].portrait) || '').replace(/\\.png$/, '.webp');")
c3 = rep(c3, "jobs.push(loadImg('port_' + id, c.portrait));", "jobs.push(loadImg('port_' + id, PORT3D[id] || c.portrait));")

# 第 6 章：7 位選手都從起跑線同一個位置出發（2D 版對手是前後錯開的）
CH['6'] = rep(CH['6'], "rivals.forEach((k, i) => R.push(makeRunner(k, false, [0, 5, 3, 1, 4, 2][i], [900, 1500, 300, 600, 1200, 2000][i])));",
  "rivals.forEach((k, i) => R.push(makeRunner(k, false, 0, 0)));\n"
  "  // 3D 版：7 位選手並排站在起跑線上（自己在中間），怪物照 2D 版在前面等\n"
  "  [me, ...R].forEach((r, i) => { r.dist = 0; r.x = -0.9 + [3, 2, 4, 1, 5, 0, 6][i] * 0.3; });")

# 第 9 章：自己放絕招時改用 3D 版的絕招特寫（第 13-2 章），不再跳中間的大字
CH['9'] = rep(CH['9'], "if (r.isPlayer) { flash = .25; S.msg = { t: '絕招・' + d.label + '！', life: 1.6 }; shake = .2; }", "if (r.isPlayer) { flash = .25; shake = .2; }")

# 第 14 章：介面改成橫式版面
c14 = CH['14']
c14 = rep(c14, "const x = 6, y = 6, w = W - 12, h = 92;", "const x = 6, y = 6, w = Math.min(W - 12, 560), h = 92;")
c14 = rep(c14, "const x = 22, y = 104, w = W - 44, h = 16;", "const x = 22, y = 104, w = Math.min(W - 44, 516), h = 16;")
c14 = rep(c14, "const cx = W / 2, cy = Y0 + 40, t = performance.now() / 1000;", "const cx = W / 2, cy = H * .5, t = performance.now() / 1000;")
c14 = rep(c14, "const r0 = 160 + ph * 230, r1 = r0 + 60 + (i % 3) * 30;", "const r0 = 210 + ph * 330, r1 = r0 + 70 + (i % 3) * 40;")
c14 = c14.replace("r0 * 1.4", "r0 * .72").replace("r1 * 1.4", "r1 * .72")
c14 = rep(c14, "else if (!me.ko && me.speed > 8600) drawSpeedLines(clamp((me.speed - 8600) / 1800, 0, 1) * .3, true);",
          "else if (!me.ko && me.speed > 7400) drawSpeedLines(clamp((me.speed - 7400) / 2600, 0, 1) * .55, true);   // 3D 版：速度線更明顯")
c14 = rep(c14, "g.translate(W / 2, 430);", "g.translate(W / 2, 300);")
c14 = rep(c14, "bigWord(word, 300, 56, Math.min(.5, p));", "bigWord(word, 168, 52, Math.min(.5, p));")
c14 = rep(c14, "g.translate(W / 2, 400); g.globalAlpha", "g.translate(W / 2, 280); g.globalAlpha")
c14 = rep(c14, "const y = -120 + drop * 290", "const y = -120 + drop * 268")
c14 = rep(c14, "if (S.msg) bigWord(S.msg.t, 370, 40, .5);", "if (S.msg) bigWord(S.msg.t, 345, 40, .5);")
c14 = re.sub(r"\nfunction render\(\) \{.*?\n\}\n", "\n", c14, flags=re.S)   # 2D 版的畫面繪製，3D 版不用
assert 'function render()' not in c14
c142 = rep(CH['14-2'], "y = 600 + bob;", "y = H - 150 + bob;")

# 第 15 章：選角頭像、結算立繪；拿掉 2D 版的 540x960 縮放
c15 = CH['15']
c15 = rep(c15, "const src = (AC_[k] && AC_[k].portrait) || '';", "const src = PORT_SRC(k);")
c15 = rep(c15, "$('result').classList.add('on'); $('ctl').classList.remove('on');",
          "$('resPoster').style.display = POSTER[me.key] ? '' : 'none'; if (POSTER[me.key]) $('resPoster').src = POSTER[me.key];\n  $('result').classList.add('on'); $('ctl').classList.remove('on');")
c15 = re.sub(r"// 依照螢幕大小等比縮放 540x960 畫面\nfunction fit\(\).*?\naddEventListener\('resize', fit\); fit\(\);\n", "", c15, flags=re.S)
assert 'function fit' not in c15

view = open(__file__.replace('assemble.py', 'part_view3d.js'), encoding='utf-8').read() + open(__file__.replace('assemble.py', 'part_special3d.js'), encoding='utf-8').read()
head = open(__file__.replace('assemble.py', 'part_head.js'), encoding='utf-8').read()
foot = open(__file__.replace('assemble.py', 'part_foot.js'), encoding='utf-8').read()
body = head + c1 + CH['2'] + c3 + CH['4'] + CH['5'] + CH['6'] + CH['7'] + CH['8'] + CH['9'] + CH['10'] + CH['11'] + view + c14 + c142 + CH['14-3'] + c15 + foot
open(out, 'w', encoding='utf-8').write(body)
print('寫入', out, len(body.splitlines()), '行；章節', ' '.join(CH))
