# 組裝 3D 版的 src/main.js：
#   2D 版（竹仁跑跑/index.html）的遊戲規則、音效、介面章節照搬，
#   畫面章節換成 3D（tools/part_view3d.js），再補上頭尾（載入 three.js、縮放、主迴圈）。
# 用法：python3 tools/assemble.py <2D 版 index.html> <輸出 main.js>
import re, sys
src, out = sys.argv[1], sys.argv[2]
NETB = '--net' in sys.argv     # 連線版（多人）：多加第 15-2 章，並在幾個地方改成「每位同學各自的介面狀態」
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
netp = ''
if NETB:
    netp = open(__file__.replace('assemble.py', 'part_net.js'), encoding='utf-8').read()
    P = [  # (章節或 'view'/'foot', 原文, 改成)
     ('1', "const LAPS = 3;", "let LAPS = 3;"),
     ('8', "function addFeed(name, who, tag, tagCol, pts, big) { S.feed.unshift({ who, name, tag, tagCol, pts, life: 3.5, t: 0, big }); if (S.feed.length > 5) S.feed.length = 5; }",
           "function addFeed(name, who, tag, tagCol, pts, big, owner) { const F = NET === 'host' ? (owner && owner.hud ? owner.hud.feed : NOHUD.feed) : S.feed; F.unshift({ who, name, tag, tagCol, pts, life: 3.5, t: 0, big }); if (F.length > 5) F.length = 5; }"),
     ('8', "function stopFor(v) { hitStop", "function stopFor(v) { if (NET === 'host') return; hitStop"),
     ('8', "stopFor(.05); shake = Math.max(shake, .12); camPunch(dir, 7, .02); vibrate(20);", "stopFor(.05); SHK(t, .12); PUNCH(t, dir, 7, .02); VIB(t, 20);"),
     ('8', "if (by.isPlayer) { S.target = t; S.targetT = 5; }", "if (by.isPlayer) { HUDOF(by).target = t; HUDOF(by).targetT = 5; }"),
     ('8', "if (by.isPlayer && out) S.boostMsg = 1;", "if (by.isPlayer && out) HUDOF(by).boostMsg = 1;"),
     ('8', "if (mine && !chain) { stopFor(.04); camPunch(dir, 3, .012); shake = Math.max(shake, .05); vibrate(15); }",
           "if (mine && !chain) { const mo = by && by.isPlayer ? by : t; stopFor(.04); PUNCH(mo, dir, 3, .012); SHK(mo, .05); VIB(mo, 15); }"),
     ('8', "addFeed(t.name, t.key, tag[0], tag[1], t.d.pts || 50, t.type !== 'minion');", "addFeed(t.name, t.key, tag[0], tag[1], t.d.pts || 50, t.type !== 'minion', by);"),
     ('8', "S.combo++; S.comboT = 3; S.comboPop = 0; S.bestCombo = Math.max(S.bestCombo, S.combo);",
           "{ const h = HUDOF(by); h.combo = (h.combo || 0) + 1; h.comboT = 3; h.comboPop = 0; h.bestCombo = Math.max(h.bestCombo || 0, h.combo); }"),
     ('8', "if (t.type !== 'minion') { S.msg = { t: '擊破 ' + t.name + '！', life: 1.8 }; flash = .15; }", "if (t.type !== 'minion') { HUDOF(by).msg = { t: '擊破 ' + t.name + '！', life: 1.8 }; FLASH(by, .15); }"),
     ('8', "if (by && by.isPlayer) camPunch(dir, top ? 9 : 5, top ? .035 : .02);\n    vibrate(out ? 45 : 25);",
           "if (by && by.isPlayer) PUNCH(by, dir, top ? 9 : 5, top ? .035 : .02);\n    VIB(by && by.isPlayer ? by : t, out ? 45 : 25);"),
     ('8', "if (t.isPlayer) { shake = .35; if (out) S.msg = { t: '被擊倒了！', life: 1.6 };", "if (t.isPlayer) { SHK(t, .35); if (out) HUDOF(t).msg = { t: '被擊倒了！', life: 1.6 };"),
     ('8', "else if (by && by.isPlayer) { shake = Math.max(shake, out ? .16 : .08);", "else if (by && by.isPlayer) { SHK(by, out ? .16 : .08);"),
     ('9', "if (nearMe(r, 2500)) shake = .3;", "if (nearMe(r, 2500)) SHK(NEAR(r), .3);"),
     ('9', "addFeed('一整群', null, '一網打盡', '#4527a0', kos * 40, true); r.pts += kos * 40; S.msg = {", "addFeed('一整群', null, '一網打盡', '#4527a0', kos * 40, true, r); r.pts += kos * 40; HUDOF(r).msg = {"),
     ('9', "if (r.isPlayer) { flash = .25; shake = .2; }", "if (r.isPlayer) { FLASH(r, .25); SHK(r, .2); }"),
     ('9', "function nearMe(r, d) { return", "function nearMe(r, d) { if (NET === 'host') return !!(S && S.hums && S.hums.some(h => Math.abs(wrapRel(h.dist - r.dist)) < d)); return"),
     ('11', "if (r.isPlayer) { shake = .25; SND.play('trip', .8);", "if (r.isPlayer) { SHK(r, .25); SND.play('trip', .8);"),
     ('14', "const me = S.me, order = rankOrder(), place = order.indexOf(me) + 1, total = order.length;",
            "const me = S.me, order = rankOrder(), place = NET === 'play' && S.netRank ? S.netRank : order.indexOf(me) + 1, total = NET === 'play' && S.netTotal ? S.netTotal : order.length;"),
     ('15', "if (document.hidden) { if (state === 'race' && S && !S.demo)", "if (document.hidden) { if (!NET && state === 'race' && S && !S.demo)"),
    ]
    pool = dict(CH); pool.update({'1': c1, '3': c3, '14': c14, '14-2': c142, '15': c15})   # 有些章節前面已經改過，改在改過的版本上
    for ch, a, b in P:
        hit = [k for k in pool if a in pool[k]]
        assert hit, ('連線版找不到', a[:70])
        for k in hit: pool[k] = pool[k].replace(a, b)
    pool['10'] = pool['10'].replace('S.me', 'NEAR(r)')
    CH.update(pool); c1, c3, c14, c142, c15 = pool['1'], pool['3'], pool['14'], pool['14-2'], pool['15']
    V = [
     ("  const v = r._v || (r._v = MODELS[r.key] && CLIPS ? makeModelView(r) : makeSpriteView(r));",
      "  lodCheck(r);\n  const v = r._v || (r._v = (!NET || lodWant(r) && LOD_N < LOD_MAX) && MODELS[r.key] && CLIPS ? (NET && LOD_N++, makeModelView(r)) : makeSpriteView(r));\n  v.shadow.visible = true;"),
     ("  for (const r of S.R) updateRunnerView(r, dt);", "  for (const r of (NET === 'play' ? NP.MR : S.R)) { if (r.hide) { hideView(r); continue; } updateRunnerView(r, dt); }"),
     ("    r._sx = null; const v = r._v; if (!v || !v.top) continue;", "    r._sx = null; const v = r._v; if (!v || !v.top || r.hide) continue;"),
     ("  if (!S.demo) { drawCutin(dt); drawHUD(); drawMiniMap(); drawTutorial(); }", "  if (!S.demo) { drawCutin(dt); if (NET === 'host') drawNetBoard(); else drawHUD(); drawMiniMap(); if (!NET) drawTutorial(); }"),
     ("const me = S.me, back = CAM_BACK / KM, ahead = CAM_AHEAD / KM;", "const me = S.me, back = (NET === 'host' ? 6.5 : CAM_BACK) / KM, ahead = CAM_AHEAD / KM;"),
     ("wpos(me.dist - back, camX * 0.82, 0, eye); eye.y = CAM_UP;", "wpos(me.dist - back, camX * 0.82, 0, eye); eye.y = NET === 'host' ? 3.4 : CAM_UP;"),
     ("    if (r.say && r._dist < 34)", "    if (NET && r.hum && r !== (NET === 'play' ? S.me : null) && r._dist < 40 && !r.ko) txt((r.seat ? r.seat + ' ' : '') + r.name, r._sx, r._sy - 2, 15, '#fff', 'center', 4);\n    if (r.say && r._dist < 34)"),
     ("    if (!r.sp || r.ko) {", "    if (!r.sp || r.ko || r.hide) {"),
     ("    if (r.type === 'minion') continue;\n    const p = wpos(r.dist, r.x, 0);", "    if (r.type === 'minion' || (NET === 'play' && r.hide && !r.hum && r.type === 'hero')) continue;\n    const p = wpos(r.dist, r.x, 0);"),
    ]
    for a, b in V:
        assert a in view, ('3D 版找不到', a[:70])
        view = view.replace(a, b)
head = open(__file__.replace('assemble.py', 'part_head.js'), encoding='utf-8').read()
foot = open(__file__.replace('assemble.py', 'part_foot.js'), encoding='utf-8').read()
if NETB:   # 主迴圈：連線版的大螢幕跑主機的比賽、平板跑「跟著主機」；不用暫停、教學、單人的結算
    FP = [
     ("    if (pressed.esc && state === 'race')", "    if (!NET && pressed.esc && state === 'race')"),
     ("    if (state === 'select' && (pressed.left || pressed.right)) {", "    if (!NET && state === 'select' && (pressed.left || pressed.right)) {"),
     ("    if (pressed.enter) {", "    if (!NET && pressed.enter) {"),
     ("    if (state === 'race' && S && !S.demo) { if (!paused) update(dt); }", "    if (NET === 'host' && state === 'race' && S) hostTick();\n    else if (NET === 'play' && state === 'race' && S) playTick(dt);\n    else if (state === 'race' && S && !S.demo) { if (!paused) update(dt); }"),
     ("    else if (state === 'result' && S) {", "    else if (!NET && state === 'result' && S) {"),
     ("    if (S && !S.demo && !paused && S.count <= 0", "    if (!NET && S && !S.demo && !paused && S.count <= 0"),
     ("  $('load').style.display = 'none'; $('title').classList.add('on'); state = 'title';", "  $('load').style.display = 'none';\n  if (NET) { state = 'lobby'; netInit(); } else { $('title').classList.add('on'); state = 'title'; }"),
     ("  if (portrait && state === 'race' && !paused) $('bPause').onclick();", "  if (!NET && portrait && state === 'race' && !paused) $('bPause').onclick();"),
     ("    if (S) render(paused || hitStop > 0 ? 0 : dt);", "    if (S && !(NET && NORENDER)) render(paused || (!NET && hitStop > 0) ? 0 : dt);"),
    ]
    for a, b in FP:
        assert a in foot, ('主迴圈找不到', a[:60])
        foot = foot.replace(a, b)
body = head + c1 + CH['2'] + c3 + CH['4'] + CH['5'] + CH['6'] + CH['7'] + CH['8'] + CH['9'] + CH['10'] + CH['11'] + view + c14 + c142 + CH['14-3'] + c15 + netp + foot
open(out, 'w', encoding='utf-8').write(body)
print('寫入', out, len(body.splitlines()), '行；章節', ' '.join(CH))
