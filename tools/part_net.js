
/* ============================================================
   第 15-2 章：多人連線（教室 Wi-Fi，最多 30 人同一場）
   網址 ?net=host：大螢幕（主機電腦）——整場比賽在這裡算：30 位同學、怪物、碰撞、分數
   網址 ?net=play：平板——只送「操作」上去，收到附近的狀態就照樣畫出來（畫面、介面跟單人版一樣）
   沒有 ?net 就是原本的單人版，完全不受影響
   ------------------------------------------------------------
   一、共用：模式判斷、每位同學自己的介面狀態（連擊、訊息、震動…）
   二、大螢幕：大廳（QR Code、報名名單、開始比賽）、比賽、轉播畫面、成績
   三、平板：選角、等待、跟著主機的畫面、操作上傳、聲音與震動、成績
   ============================================================ */
const NET = (location.search.match(/[?&]net=(host|play)\b/) || [])[1] || null;
const NOHUD = { feed: [] };
// 單人版：介面狀態都在 S 上；連線版主機：每位同學一份（r.hud），傳給他自己的平板
function HUDOF(r) { return NET === 'host' ? (r && r.hud) || NOHUD : S; }
function SHK(r, v) { if (NET === 'host') { if (r && r.hud) r.hud.shake = Math.max(r.hud.shake || 0, v); } else shake = Math.max(shake, v); }
function FLASH(r, v) { if (NET === 'host') { if (r && r.hud) r.hud.flash = v; } else flash = v; }
function PUNCH(r, dir, a, z) { if (NET === 'host') { if (r && r.hud) r.hud.punch = [dir, a, z]; } else camPunch(dir, a, z); }
function VIB(r, ms) { if (NET === 'host') { if (r && r.hud) r.hud.vib = Math.max(r.hud.vib || 0, ms); } else vibrate(ms); }
// 電腦角色（怪物）要找的「玩家」：連線版找離自己最近的同學
function NEAR(r) {
  if (NET !== 'host' || !S || !S.hums || !S.hums.length) return S.me;
  let b = S.hums[0], bd = 1e12;
  for (const h of S.hums) { const d = Math.abs(wrapRel(h.dist - r.dist)); if (d < bd) { bd = d; b = h; } }
  return b;
}
let NET_ID = 0;   // 投射物、特效、數字的編號（平板用來對上同一個東西）
const NET_HZ = 12;
let netWs = null;
function netSend(o) { if (netWs && netWs.readyState === 1) netWs.send(JSON.stringify(o)); }
function netConnect(hello, onMsg) {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); netWs = ws;
  ws.onopen = () => ws.send(JSON.stringify(hello));
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } onMsg(m); };
  ws.onclose = () => { netStatus('連線中斷，重新連線中…', true); setTimeout(() => netConnect(hello, onMsg), 1500); };
}
const NCSS = `
#netBox{position:fixed;inset:0;z-index:60;display:none;font-family:"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif;color:#2a1a12}
#netBox.on{display:block}
#netBox .bg{position:absolute;inset:0;background:rgba(36,72,50,.88)}
#netBox .pane{position:absolute;inset:3vh 2.5vw;display:flex;gap:2vw}
#netBox .ncard{background:#fbf6e9;border:4px solid #1a3324;border-radius:20px;padding:18px 22px;box-shadow:0 6px 0 rgba(0,0,0,.25)}
#netBox h1{margin:0 0 6px;font-size:40px;color:#2f5a3f}
#netBox .big{font-size:24px;font-weight:800}
#netBox button{font-family:inherit;font-weight:900;font-size:26px;border:4px solid #2a1a12;border-radius:16px;padding:12px 26px;cursor:pointer;background:#d84a3a;color:#fff;box-shadow:0 5px 0 #2a1a12}
#netBox button.y{background:#f5b400;color:#2a1a12}
#netBox button:disabled{opacity:.45;cursor:default}
#netBox button.sel{outline:5px solid #2e8b3e}
#netBox .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px;overflow:auto;align-content:start}
#netBox .pl{background:#fff;border:3px solid #d8cdb6;border-radius:14px;padding:6px;text-align:center;font-weight:800;font-size:17px;position:relative}
#netBox .pl img{width:70px;height:70px;border-radius:50%;border:3px solid #2a1a12;background:#d7ecd0;display:block;margin:0 auto 4px}
#netBox .pl.ok{border-color:#2e8b3e;background:#eaf8e6}
#netBox .pl.off{opacity:.4}
#netBox .pl .st{font-size:13px;color:#6b5a4a;font-weight:700}
#netBox table{width:100%;border-collapse:collapse;font-size:20px}
#netBox td,#netBox th{padding:6px 8px;border-bottom:1px solid #e6dcc6;text-align:left}
#netBox th{font-size:15px;color:#8a6d3b}
#netBox tr.top td{font-weight:900}
#netStat{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:70;background:#c0392b;color:#fff;font:700 16px sans-serif;padding:6px 14px;border-radius:10px;display:none}
`;
function netUI() {
  const st = document.createElement('style'); st.textContent = NCSS; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'netBox'; box.innerHTML = '<div class="bg"></div><div class="pane" id="netPane"></div>'; document.body.appendChild(box);
  const s = document.createElement('div'); s.id = 'netStat'; document.body.appendChild(s);
}
function netStatus(t, bad) { const s = $('netStat'); if (!s) return; s.textContent = t || ''; s.style.display = t ? 'block' : 'none'; s.style.background = bad ? '#c0392b' : '#2e8b3e'; }
function netShow(html) { $('netPane').innerHTML = html; $('netBox').classList.add('on'); }
function netHide() { $('netBox').classList.remove('on'); }
const portSrc = k => (typeof PORT_SRC === 'function' ? PORT_SRC(k) : '');
const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ============================================================
   二、大螢幕（主機）
   ============================================================ */
const NH = { list: [], inputs: {}, laps: 3, sendAcc: 0, focusT: 0, focusIx: -1, auto: true, overT: 0, results: null };
function hostInit() {
  netUI(); SND.music('title');
  netConnect({ t: 'hello', role: 'game' }, hostMsg);
  hostLobby();
}
function hostMsg(m) {
  if (m.t === 'welcome') { NH.joinUrl = m.joinUrl; netStatus(''); hostLobby(); }
  else if (m.t === 'roster') { NH.list = m.list; if (state === 'lobby') hostLobby(); }
  else if (m.t === 'p') hostInput(m.id, m.m);
  else if (m.t === 'joined' && state === 'race' && S && S.hums) {
    const r = S.hums.find(h => h.netId === m.id); netSendTo(m.id, r ? startMsg(r) : { t: 'busy' });
  }
  else if (m.t === 'joined' && NH.results) { const rs = NH.results.find(x => x.id === m.id); if (rs) netSendTo(m.id, rs.msg); }
}
function netSendTo(id, o) { if (netWs && netWs.readyState === 1) netWs.send(JSON.stringify({ t: 'to', id, s: JSON.stringify(o) })); }
function netSendAll(o) { if (netWs && netWs.readyState === 1) netWs.send(JSON.stringify({ t: 'all', s: JSON.stringify(o) })); }
function hostInput(id, m) {
  const I = NH.inputs[id] || (NH.inputs[id] = { s: 0, u: 0, d: 0, h: 0, atk: 0, sp: 0 });
  if (m.t === 'in') { I.s = clamp(+m.s || 0, -1, 1); I.u = m.u ? 1 : 0; I.d = m.d ? 1 : 0; I.h = m.h | 0; }
  else if (m.t === 'act') { if (m.a === 'sp') I.sp = 1; else I.atk = m.a === 'r' ? 1 : -1; }
}
function hostLobby() {
  if (state !== 'lobby') return;
  const ready = NH.list.filter(p => p.online && p.key), on = NH.list.filter(p => p.online);
  const cards = NH.list.slice().sort((a, b) => (+a.seat || 999) - (+b.seat || 999)).map(p =>
    `<div class="pl ${p.key ? 'ok' : ''} ${p.online ? '' : 'off'}">${p.key ? `<img src="${portSrc(p.key)}">` : '<img>'}${escH(p.seat ? p.seat + '號 ' : '')}${escH(p.name)}<div class="st">${!p.online ? '離線' : p.key ? CH[p.key].name + '・準備好了' : '選角色中…'}</div></div>`).join('');
  netShow(`<div class="ncard" style="width:330px;display:flex;flex-direction:column;gap:10px">
      <h1>報名參賽</h1><div class="big">平板掃 QR Code 加入</div>
      <div style="background:#fff;border-radius:12px;padding:6px"><img src="/qr.svg" style="width:100%;display:block"></div>
      <div class="big" style="color:#2f5a3f;word-break:break-all">${escH(NH.joinUrl || '')}</div>
      <div style="font-size:15px;color:#6b5a4a">平板要連同一個 Wi-Fi。掃不到就在平板瀏覽器輸入上面的網址。</div></div>
    <div class="ncard" style="flex:1;display:flex;flex-direction:column;gap:12px;min-width:0">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
        <h1 style="margin:0">竹仁跑跑 大亂鬥</h1><div class="big">已連上 ${on.length} 人・準備好 <span style="color:#2e8b3e">${ready.length}</span> 人</div>
        <div style="flex:1"></div>
        <span class="big">圈數</span>${[1, 2, 3].map(n => `<button class="y ${NH.laps === n ? 'sel' : ''}" onclick="__net.laps(${n})">${n}</button>`).join('')}
        <button onclick="__net.start()" ${ready.length ? '' : 'disabled'}>開始比賽 ▶</button>
      </div>
      <div class="grid" style="flex:1">${cards || '<div class="big" style="color:#8a6d3b">等同學加入…</div>'}</div>
    </div>`);
}
// 建立連線版的比賽：同學排成 3 排在起跑線後面（一排 10 人），怪物照單人版擺在前面
function hostStart() {
  const ready = NH.list.filter(p => p.online && p.key);
  if (!ready.length) return;
  LAPS = NH.laps; buildObs(); NH.results = null;
  const R = [], hums = [];
  ready.forEach((p, i) => {
    const row = Math.floor(i / 10), col = i % 10, perRow = Math.min(10, ready.length - row * 10);
    const r = makeRunner(p.key, true, 0, -row * 260);
    r.x = perRow === 1 ? 0 : -1.3 + col * 2.6 / (perRow - 1);
    Object.assign(r, { hum: true, netId: p.id, name: p.name, seat: p.seat, cruise: 7200, gauge: 25,
      hud: { feed: [], combo: 0, comboT: 0, bestCombo: 0, msg: null, target: null, targetT: 0, boostMsg: 0, banner: null } });
    NH.inputs[p.id] = { s: 0, u: 0, d: 0, h: 0, atk: 0, sp: 0 };
    hums.push(r); R.push(r);
  });
  // 人少的時候補電腦對手，湊滿 7 位選手
  const used = new Set(ready.map(p => p.key));
  for (const k of HEROES) if (hums.length + R.filter(r => r.isHero && !r.hum).length < 7 && !used.has(k)) R.push(makeRunner(k, false, Math.floor(rnd(0, LANES)), rnd(300, 2000)));
  ['pillow', 'mosquito', 'lunch'].forEach((k, i) => R.push(makeRunner(k, false, [1, 4, 2][i], [3500, 6500, 11000][i])));
  R.push(makeRunner('boss', false, 3, 16000));
  const NM = 24;    // 小怪比單人版少一點（人多已經很熱鬧）
  for (let i = 0, sq = 0; i < NM; sq++) {
    const n = Math.min(NM - i, 4 + (sq % 3)), lane0 = Math.floor(rnd(0, LANES - 2)), z0 = 1600 + sq * (LEN * .92 / 6) + rnd(-200, 200);
    for (let j = 0; j < n; j++, i++) R.push(makeRunner('minion', false, lane0 + (j % 3), z0 + Math.floor(j / 3) * 140 + rnd(-50, 50)));
  }
  R.forEach((r, i) => { r.ix = i; });
  S = { R, hums, me: hums[0], t: 0, count: 4.4, fx: [], proj: [], nums: [], feed: [], camX: 0, bgOff: 0, cloudOff: 0,
        placeOrder: [], over: 0, resultShown: false, msg: null, combo: 0, comboT: 0, bestCombo: 0, target: null, targetT: 0, banner: null, warn: null, net: true };
  state = 'race'; paused = false; camD = CAMD; zoomP = 0; punchT = 9; hitStop = 0; NH.focusIx = -1; NH.auto = true; NH.focusT = 0;
  netHide(); $('title').classList.remove('on'); $('select').classList.remove('on'); $('tops').style.visibility = 'hidden';   // 大螢幕不需要暫停鈕
  SND.music('race'); SND.play('bell', .6);
  for (const r of hums) netSendTo(r.netId, startMsg(r));
}
function startMsg(r) {
  return { t: 'start', laps: LAPS, me: r.ix,
    R: S.R.map(o => [o.ix, o.key, o.hum ? o.name : '', o.hum ? 1 : 0, o.hum ? (o.seat || '') : '', o.hpMax]),
    O: OBS.map(o => [o.k, Math.round(o.z), Math.round(o.x * 1000), o.w]) };
}
// 主機用「真實時間」推進比賽：電腦畫面卡的時候一次多算幾步，比賽速度不會變慢
let hostLast = 0, hostAcc = 0;
function hostTick() {
  const t = performance.now(); if (!hostLast) hostLast = t;
  hostAcc = Math.min(hostAcc + (t - hostLast) / 1000, .3); hostLast = t;
  let n = 0; while (hostAcc >= 1 / 60 && n++ < 18) { hostAcc -= 1 / 60; if (state === 'race') hostUpdate(1 / 60); }
}
const NORENDER = /[?&]norender\b/.test(location.search);   // 測試用：不畫 3D
// 主機每一格：跟單人版的 update() 一樣的規則，只是 30 位同學的操作都從平板來
function hostUpdate(dt) {
  if (S.count > 0) {
    const before = Math.ceil(S.count); S.count -= dt; const after = Math.ceil(S.count);
    if (after !== before && after > 0 && after <= 3) SND.play('beep');
    if (S.count <= 0) { SND.play('go'); SND.play('gun', .8); }
    return;
  }
  const R = S.R;
  S.t += dt; punchT += dt; zoomP *= Math.pow(.00002, dt);
  for (const r of S.hums) {
    const I = NH.inputs[r.netId] || {};
    r._inp = r.finished ? { up: false, down: false, steer: 0 } : { up: !!I.u, down: !!I.d, steer: I.s || 0 };
    if (r.ko || r.sp || r.trip > 0 || r.finished) r.queuedSide = 0;
    else if (I.atk) r.queuedSide = I.atk;
    I.atk = 0;
    if (!r.finished) {
      if (I.sp && special(r)) r.queuedSide = 0;
      const side = r.queuedSide || I.h || 0;
      if (side && r.atkCd <= 0 && attack(r, side)) r.queuedSide = 0;
    }
    I.sp = 0;
  }
  for (const r of R) updateRunner(r, dt, r.hum ? r._inp : aiInput(r, dt));
  // 互相推擠（只比前後很近的人）
  const ord = R.filter(r => !r.ko).sort((a, b) => a.dist - b.dist);
  for (let i = 0; i < ord.length; i++) for (let j = i + 1; j < ord.length; j++) {
    const a = ord[i], b = ord[j]; if (b.dist - a.dist > 160) break;
    const dx = a.x - b.x, mn = .12 * Math.max(a.scale, b.scale);
    if (Math.abs(dx) < mn) { const p = (mn - Math.abs(dx)) * .5 * (dx >= 0 ? 1 : -1); a.x += p; b.x -= p; }
  }
  // 圈數與終點
  for (const r of R) {
    const lap = Math.floor(Math.max(0, r.dist) / LEN);
    if (lap > r.lap) {
      r.lap = lap;
      if (r.hum && lap < LAPS) r.hud.banner = { t: lap === LAPS - 1 ? '最後一圈' : '第 ' + (lap + 1) + ' 圈', sub: lap === LAPS - 1 ? '最後衝刺！擋路的全部打飛！' : '還剩 ' + (LAPS - lap) + ' 圈・擊破 ' + r.kos + ' 人', t0: 0 };
    }
    if (!r.finished && !r.ko && r.dist >= LAPS * LEN) {
      r.finished = true; r.finishT = S.t;
      if (r.type !== 'minion') S.placeOrder.push(r);
      if (r.hum) { r.place = S.placeOrder.filter(o => o.hum).length; r.hud.msg = { t: '終點！第 ' + r.place + ' 名', life: 3 }; SND.play('finish', .5); }
    }
  }
  // 結束：全部同學到終點，或第一個人到終點後 60 秒
  const done = S.hums.filter(h => h.finished).length;
  if (!S.over && done && (done === S.hums.length || S.t - Math.min(...S.hums.filter(h => h.finished).map(h => h.finishT)) > 60)) S.over = .01;
  if (S.over > 0) { S.over += dt; if (S.over > 3 && !S.resultShown) hostResult(); }
  updateProj(dt);
  for (const f of S.fx) { f.t += dt; if (f.fol) { f.z = f.fol.dist; f.x = f.fol.x; } if (f.vz != null) { f.z += f.vz * dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; } }
  S.fx = S.fx.filter(f => f.t < f.life); if (S.fx.length > 400) S.fx.splice(0, S.fx.length - 400);
  for (const n of S.nums) n.t += dt; S.nums = S.nums.filter(n => n.t < .9);
  for (const ob of OBS) if (ob.broken > 0) {
    ob.broken -= dt; ob.vh -= 3600 * dt; ob.h = Math.max(0, ob.h + ob.vh * dt); ob.x += ob.vx * dt; ob.vx *= .97; ob.rot += dt * 8;
    if (ob.broken <= 0) { ob.h = 0; ob.x = clamp(ob.x, -.9, .9); ob.rot = 0; }
  }
  for (const r of S.hums) {   // 每位同學自己的介面計時
    const h = r.hud;
    if (h.msg) { h.msg.life -= dt; if (h.msg.life <= 0) h.msg = null; }
    if (h.banner) { h.banner.t0 += dt; if (h.banner.t0 > 2) h.banner = null; }
    if (h.comboPop != null) h.comboPop += dt;
    if (h.comboT > 0) { h.comboT -= dt; if (h.comboT <= 0) h.combo = 0; }
    if (h.targetT > 0) h.targetT -= dt;
    if (h.boostMsg > 0) h.boostMsg -= dt / .9;
    for (const f of h.feed) { f.life -= dt; f.t += dt; } h.feed = h.feed.filter(f => f.life > 0);
  }
  // 大螢幕的鏡頭：自動跟著第一名（每 8 秒換一次），點名單可以指定看誰
  NH.focusT -= dt;
  if (NH.auto && NH.focusT <= 0) { NH.focusT = 8; const lead = S.hums.filter(h => !h.finished).sort((a, b) => b.dist - a.dist)[0] || S.hums[0]; S.me = lead; }
  if (!NH.auto && S.R[NH.focusIx]) S.me = S.R[NH.focusIx];
  camD += (CAMD - .05 * clamp((S.me.speed - 8000) / 2400, 0, 1) - camD) * Math.min(1, dt * 4);
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);
  // 每秒 15 次把狀態送給每一台平板
  NH.sendAcc += dt;
  if (NH.sendAcc >= 1 / NET_HZ) { NH.sendAcc = 0; hostBroadcast(); }
}
// 一個人的狀態壓成一串數字（平板照著畫）
function dynOf(r) {
  // 常常是 0 的放後面，後面的 0 不傳（平板讀不到就當 0）
  const k = r.ko, f = (k ? 1 : 0) | (k && k.out ? 2 : 0) | (k && k.landed ? 4 : 0) | (r.sp ? 8 : 0) | (r.inv > 0 ? 16 : 0) | (r.finished ? 32 : 0) | (r.tired ? 64 : 0) | (r.boost > 0 ? 128 : 0);
  const atk = Math.round(Math.max(0, r.atkT) * 1000);
  const a = [r.ix, Math.round(r.dist), Math.round(r.x * 1000), Math.round(r.speed), f, Math.round(r.hp),
    atk, atk ? r.atkSide : 0, Math.round(Math.max(0, r.hitT) * 1000), Math.round((r.aura || 0) * 100),
    k ? Math.round(k.h) : 0, k ? Math.round(k.spin * 100) : 0, k ? k.dir : 0, k ? Math.round((k.airT || 0) * 100) : 0,
    r.sp ? Math.round(r.sp.t * 100) : 0, Math.round(Math.max(0, r.stun) * 100), Math.round(Math.max(0, r.trip) * 100)];
  let n = a.length; while (n > 6 && !a[n - 1]) n--; a.length = n;
  return a;
}
function hostBroadcast() {
  const D = new Map(); for (const r of S.R) D.set(r, dynOf(r));
  const P = S.proj.map(p => { if (!p.nid) p.nid = ++NET_ID; return [p.nid, p.k, Math.round(p.z), Math.round(p.x * 1000), Math.round(p.y || 0), Math.round(p.vz || 0), Math.round((p.vx || 0) * 1000), Math.round(p.t * 100), Math.round(p.life * 100), p.ground ? 1 : 0]; });
  const F = S.fx.map(f => {   // 腳下的灰塵不傳（平板自己做）；後面用不到的欄位不傳
    if (f.k === 'dust') return null;
    if (!f.nid) f.nid = ++NET_ID;
    const a = [f.nid, f.k, Math.round(f.z), Math.round(f.x * 1000), Math.round(f.y || 0), Math.round(f.t * 100), Math.round(f.life * 100),
      (f.big ? 1 : 0) | (f.small ? 2 : 0), f.fol ? f.fol.ix : -1];
    if (f.vz != null || f.side || f.owner || f.txt) a.push(f.vz != null ? Math.round(f.vz) : null, Math.round((f.vx || 0) * 1000), Math.round(f.vy || 0), f.side || 0, f.owner ? f.owner.ix : -1, f.txt || '', f.col || '');
    return a; });
  const N = S.nums.map(n => { if (!n.nid) n.nid = ++NET_ID; return [n.nid, n.r.ix, n.txt, n.col, Math.round(n.t * 100), n.big ? 1 : 0]; });
  const O = []; OBS.forEach((o, i) => { if (o.broken > 0) O.push([i, Math.round(o.x * 1000), Math.round(o.h), Math.round(o.rot * 100)]); });   // 只傳被撞倒的
  const order = S.placeOrder.filter(o => o.hum).concat(S.hums.filter(h => !h.finished).sort((a, b) => b.dist - a.dist));
  order.forEach((h, i) => { h.rank = i + 1; });
  for (const h of S.hums) {
    const R = [], P2 = [], F2 = [], N2 = [], SAY = [];
    const near = d => { const rel = wrapRel(d - h.dist); return rel > -2500 && rel < 19000; };
    const close = d => { const rel = wrapRel(d - h.dist); return rel > -2000 && rel < 9000; };
    for (const r of S.R) {
      if (r === h || near(r.dist)) { R.push(D.get(r)); if (r.say && close(r.dist)) SAY.push([r.ix, r.say.t, Math.round(r.say.life * 10)]); }
      else if (r.hum || r.type === 'boss' || r.type === 'kaijin') R.push([r.ix, Math.round(r.dist), Math.round(r.x * 1000)]);
    }
    for (let i = 0; i < S.proj.length; i++) if (near(S.proj[i].z)) P2.push(P[i]);
    for (let i = 0; i < S.fx.length; i++) if (F[i] && close(S.fx[i].z)) F2.push(F[i]);
    for (let i = 0; i < S.nums.length; i++) if (close(S.nums[i].r.dist)) N2.push(N[i]);
    const u = h.hud;
    const hud = { m: u.msg ? [u.msg.t, Math.round(u.msg.life * 10)] : 0, cb: u.combo || 0, ct: Math.round((u.comboT || 0) * 10), cp: u.comboPop == null ? -1 : Math.round(u.comboPop * 10), bc: u.bestCombo || 0,
      tg: u.target && u.targetT > 0 ? u.target.ix : -1, tt: Math.round((u.targetT || 0) * 10), bm: Math.round((u.boostMsg || 0) * 100),
      bn: u.banner ? [u.banner.t, u.banner.sub, Math.round(u.banner.t0 * 10)] : 0,
      fd: u.feed.map(f => [f.who, f.name, f.tag, f.tagCol, f.pts, Math.round(f.life * 10), Math.round(f.t * 10), f.big ? 1 : 0]),
      sh: u.shake || 0, fl: u.flash || 0, pu: u.punch || 0, vb: u.vib || 0 };
    u.shake = 0; u.flash = 0; u.punch = 0; u.vib = 0;
    const me = { st: Math.round(h.stam), g: Math.round(h.gauge * 10) / 10, k: h.kos, p: h.pts, l: h.lap, dn: h.downs, ft: h.finishT || 0, pl: h.place || 0 };
    netSendTo(h.netId, { t: 's', T: Math.round(S.t * 100), c: Math.round(S.count * 100), R, P: P2, F: F2, N: N2, SAY, O, h: hud, me, rk: h.rank, tot: S.hums.length });
  }
}
// 大螢幕右邊的轉播名單（取代單人版的記分板）
function drawNetBoard() {
  if (!S || !S.hums) return;
  const order = S.placeOrder.filter(o => o.hum).concat(S.hums.filter(h => !h.finished).sort((a, b) => b.dist - a.dist));
  const n = Math.min(10, order.length), x0 = W - 270, y0 = 152, rh = 34;
  g.fillStyle = 'rgba(36,72,50,.86)'; rr(x0 - 8, y0 - 40, 268, 48 + n * rh, 14); g.fill();
  const lead = order[0];
  txt('第 ' + Math.min(LAPS, (lead ? lead.lap : 0) + 1) + '/' + LAPS + ' 圈・' + fmtT(S.t), x0 + 4, y0 - 14, 20, '#fff', 'left', 4);
  NH.rows = [];
  order.slice(0, n).forEach((r, i) => {
    const y = y0 + i * rh; const foc = r === S.me;
    g.fillStyle = foc ? '#f5b400' : i % 2 ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.16)'; rr(x0, y, 252, rh - 4, 8); g.fill();
    txt(String(i + 1), x0 + 18, y + 23, 20, foc ? UI.ink : '#ffe082', 'center', 0);
    portrait(r.key, x0 + 36, y + 1, 30, true);
    txt((r.seat ? r.seat + ' ' : '') + r.name, x0 + 74, y + 23, 18, foc ? UI.ink : '#fff', 'left', 0);
    txt(r.finished ? fmtT(r.finishT) : '第' + Math.min(LAPS, r.lap + 1) + '圈', x0 + 244, y + 23, 15, foc ? UI.ink : '#c8e6c9', 'right', 0);
    NH.rows.push({ y, r });
  });
  // 下方：鏡頭正在看誰
  if (S.me && S.me.hum) {
    g.fillStyle = 'rgba(0,0,0,.55)'; rr(16, H - 58, 420, 42, 12); g.fill();
    txt('🎥 ' + (NH.auto ? '自動跟著領先者・' : '') + (S.me.seat ? S.me.seat + '號 ' : '') + S.me.name + '（' + CH[S.me.key].name + '）', 30, H - 30, 20, '#fff', 'left', 0);
  }
  drawStartCall();
}
// 點名單：鏡頭改看那個人；再點一次或點左下角就回到自動
addEventListener('pointerdown', e => {
  if (NET !== 'host' || state !== 'race' || !NH.rows) return;
  const rc = $('hud').getBoundingClientRect(), x = (e.clientX - rc.left) / HS, y = (e.clientY - rc.top) / HS;
  if (y > H - 60 && x < 440) { NH.auto = true; NH.focusT = 0; return; }
  for (const row of NH.rows) if (x > W - 270 && y > row.y && y < row.y + 34) {
    if (!NH.auto && NH.focusIx === row.r.ix) { NH.auto = true; NH.focusT = 0; } else { NH.auto = false; NH.focusIx = row.r.ix; }
  }
});
function hostResult() {
  S.resultShown = true; state = 'netresult';
  const order = S.placeOrder.filter(o => o.hum).concat(S.hums.filter(h => !h.finished).sort((a, b) => b.dist - a.dist));
  const rows = order.map((r, i) => `<tr class="${i < 3 ? 'top' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td><img src="${portSrc(r.key)}" style="width:34px;height:34px;border-radius:50%;vertical-align:middle;border:2px solid #2a1a12"> ${escH(r.seat ? r.seat + '號 ' : '')}${escH(r.name)}</td><td>${CH[r.key].name}</td><td>${r.finished ? fmtT(r.finishT) : '—'}</td><td>${r.kos}</td><td>${r.pts}</td></tr>`).join('');
  netShow(`<div class="ncard" style="flex:1;display:flex;flex-direction:column;gap:10px;min-width:0">
    <div style="display:flex;align-items:center;gap:16px"><h1 style="margin:0">成績公布</h1><div style="flex:1"></div><button onclick="__net.lobby()">回到報名 ▶</button></div>
    <div style="overflow:auto;flex:1"><table><tr><th>名次</th><th>選手</th><th>角色</th><th>時間</th><th>擊破</th><th>分數</th></tr>${rows}</table></div></div>`);
  NH.results = order.map((r, i) => ({ id: r.netId, msg: { t: 'res', place: i + 1, total: order.length, name: r.name, key: r.key, time: r.finished ? r.finishT : 0, kos: r.kos, pts: r.pts, combo: r.hud.bestCombo, downs: r.downs,
    top: order.slice(0, 10).map((o, j) => [j + 1, (o.seat ? o.seat + '號 ' : '') + o.name, o.finished ? o.finishT : 0, o.kos, o === r ? 1 : 0]) } }));
  for (const x of NH.results) netSendTo(x.id, x.msg);
  SND.music('win');
}
function hostToLobby() {
  NH.results = null; S = null; state = 'lobby'; $('tops').style.visibility = ''; SND.music('title');
  netSendAll({ t: 'lobby' });
  hostLobby();
}

/* ============================================================
   三、平板
   ============================================================ */
const NP = { id: 0, me: -1, MR: [], fx: new Map(), proj: new Map(), nums: new Map(), lastIn: 0, inAcc: 0, held: 0, prev: {}, phase: 'pick', key: null };
function playInit() {
  netUI();
  const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  NP.name = get('zr_name'); NP.seat = get('zr_seat'); NP.token = get('zr_token');
  if (!NP.name || !NP.token) { location.href = '/'; return; }
  heroSel = get('zr_key') || 'arin';
  $('bGo').textContent = '準備好了！';
  $('bGo').onclick = () => { NP.key = heroSel; try { localStorage.setItem('zr_key', heroSel); } catch (_) {} netSend({ t: 'pick', key: heroSel }); SND.play('click'); playWait(); };
  $('bPause').style.display = 'none';
  if ($('rivals')) $('rivals').innerHTML = '全班一起比賽！角色可以跟同學重複。<br>選好按「準備好了」，等老師開始。';
  netConnect({ t: 'hello', role: 'player', name: NP.name, seat: NP.seat, token: NP.token, ua: navigator.userAgent.replace(/^Mozilla\/5\.0 /, '') }, playMsg);
  playPick();
}
function playPick() {
  NP.phase = 'pick'; netHide(); state = 'select'; S = null;
  $('result').classList.remove('on'); $('ctl').classList.remove('on'); $('title').classList.remove('on');
  $('select').classList.add('on'); buildSelect();
}
function playWait(t) {
  NP.phase = 'wait'; $('select').classList.remove('on'); $('result').classList.remove('on'); $('ctl').classList.remove('on'); state = 'wait';
  netShow(`<div class="ncard" style="margin:auto;text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center;max-width:620px">
    <img src="${portSrc(NP.key || heroSel)}" style="width:140px;height:140px;border-radius:50%;border:5px solid #2a1a12;background:#d7ecd0">
    <h1>${escH(NP.name)}・${CH[NP.key || heroSel].name}</h1>
    <div class="big">${t || '準備好了！等老師按「開始比賽」…'}</div>
    <button class="y" onclick="__net.repick()">換角色</button></div>`);
}
function playMsg(m) {
  if (m.t === 'welcome') { NP.id = m.id; netStatus(''); if (NP.phase === 'wait' && NP.key) netSend({ t: 'pick', key: NP.key }); }
  else if (m.t === 'start') playStart(m);
  else if (m.t === 's') { if (state === 'race') playSnap(m); }
  else if (m.t === 'res') playResult(m);
  else if (m.t === 'lobby') { NP.key ? (netSend({ t: 'pick', key: NP.key }), playWait()) : playPick(); }
  else if (m.t === 'busy') playWait('比賽正在進行中，下一場就可以參加！');
  else if (m.t === 'ping') netSend({ t: 'pong', ts: m.ts });
}
function playStart(m) {
  LAPS = m.laps; netHide(); $('select').classList.remove('on'); $('result').classList.remove('on');
  OBS = m.O.map(o => ({ k: o[0], z: o[1], x: o[2] / 1000, x0: o[2] / 1000, w: o[3], broken: 0, h: 0, vh: 0, vx: 0, rot: 0 }));
  NP.MR = m.R.map(a => {
    const r = makeRunner(a[1], a[0] === m.me, 0, 0);
    Object.assign(r, { ix: a[0], hum: !!a[3], seat: a[4], hide: true, gauge: 0, hpMax: a[5] || r.hpMax });
    if (a[3]) r.name = a[2];
    return r;
  });
  NP.me = m.me; NP.fx.clear(); NP.proj.clear(); NP.nums.clear(); NP.prev = {};
  const me = NP.MR[m.me];
  S = { R: [], me, t: 0, count: 4, fx: [], proj: [], nums: [], feed: [], camX: 0, bgOff: 0, cloudOff: 0, placeOrder: [], over: 0, resultShown: false,
        msg: null, combo: 0, comboT: 0, bestCombo: 0, target: null, targetT: 0, banner: null, warn: null, net: true };
  state = 'race'; paused = false; camD = CAMD; zoomP = 0; punchT = 9;
  $('ctl').classList.add('on'); SND.music('race');
}
function playSnap(m) {
  const now = performance.now(), MR = NP.MR, seen = [];
  S.t = m.T / 100; const oc = S.count; S.count = m.c / 100;
  if (Math.ceil(oc) !== Math.ceil(S.count) && S.count > 0 && Math.ceil(S.count) <= 3) SND.play('beep');
  if (oc > 0 && S.count <= 0) { SND.play('go'); SND.play('gun', .8); }
  for (const a of m.R) {
    const r = MR[a[0]]; if (!r) continue; seen.push(r);
    r.nA = r.nB && now - r.nB.t < 400 ? r.nB : { t: now - 66, d: a[1], x: a[2] / 1000 };
    r.nB = { t: now, d: a[1], x: a[2] / 1000 };
    if (a.length === 3) { r.hide = true; continue; }
    r.hide = false;
    const f = a[4], v = i => a[i] || 0;
    r.speed = a[3]; r.hp = a[5];
    if (f & 1) { r.ko = r.ko || {}; Object.assign(r.ko, { out: !!(f & 2), landed: !!(f & 4), h: v(10), spin: v(11) / 100, dir: v(12), airT: v(13) / 100 }); } else r.ko = null;
    r.sp = f & 8 ? (r.sp || { t: 0, d: r.d.sp }) : null; if (r.sp) r.sp.t = v(14) / 100;
    r.inv = f & 16 ? .2 : 0; r.finished = !!(f & 32); r.tired = !!(f & 64); r.boost = f & 128 ? .3 : 0;
    r.atkT = v(6) / 1000; r.atkSide = v(7) || r.atkSide; r.hitT = v(8) / 1000; r.aura = v(9) / 100; r.stun = v(15) / 100; r.trip = v(16) / 100;
    // 平板自己做腳下的灰塵（主機不傳）
    if (r.speed > 8800 && !r.ko && Math.random() < .5) addFx({ k: 'dust', z: r.dist - 120, x: r.x + rnd(-.08, .08), y: 20, vz: r.speed * .45, life: .35, small: true, local: true });
  }
  for (const r of MR) if (!seen.includes(r)) r.hide = true;
  S.R = seen;
  for (const s of m.SAY) { const r = MR[s[0]]; if (r && (!r.say || r.say.t !== s[1])) r.say = { t: s[1], life: s[2] / 10 }; }
  // 投射物、特效、數字：同一個編號就沿用同一個東西（3D 物件才不會一直重建）
  const P = new Map();
  for (const a of m.P) { const p = NP.proj.get(a[0]) || { owner: null }; Object.assign(p, { nid: a[0], k: a[1], z: a[2], x: a[3] / 1000, y: a[4], vz: a[5], vx: a[6] / 1000, t: a[7] / 100, life: a[8] / 100, ground: !!a[9] }); P.set(a[0], p); }
  NP.proj = P; S.proj = [...P.values()];
  const F = new Map();
  for (const a of m.F) {
    const f = NP.fx.get(a[0]) || {};
    Object.assign(f, { nid: a[0], k: a[1], z: a[2], x: a[3] / 1000, y: a[4], t: a[5] / 100, life: a[6] / 100, big: !!(a[7] & 1), small: !!(a[7] & 2),
      fol: a[8] >= 0 ? MR[a[8]] : null, vz: a[9], vx: (a[10] || 0) / 1000, vy: a[11] || 0, side: a[12] || 0, owner: a[13] >= 0 ? MR[a[13]] : null, txt: a[14] || '', col: a[15] || '' });
    if (f.vz == null) delete f.vz;
    F.set(a[0], f);
  }
  NP.fx = F; S.fx = [...F.values()].concat(S.fx.filter(f => f.local));
  const N = new Map();
  for (const a of m.N) { const n = NP.nums.get(a[0]) || {}; Object.assign(n, { r: MR[a[1]], txt: a[2], col: a[3], t: a[4] / 100, big: !!a[5] }); if (n.r) N.set(a[0], n); }
  NP.nums = N; S.nums = [...N.values()];
  for (const ob of OBS) { ob.broken = 0; ob.h = 0; ob.rot = 0; ob.x = ob.x0; }
  for (const o of m.O) { const ob = OBS[o[0]]; if (ob) { ob.x = o[1] / 1000; ob.h = o[2]; ob.rot = o[3] / 100; ob.broken = 1; } }
  // 自己的介面
  const me = S.me, u = m.h, e = m.me, P0 = NP.prev;
  me.stam = e.st; me.gauge = e.g; me.lap = e.l; me.downs = e.dn; me.finishT = e.ft;
  // 聲音：從狀態的變化推出來（主機那邊不出聲）
  if (P0.k != null && e.k > P0.k) SND.play('ko', .8);
  if (P0.hp != null && me.hp < P0.hp && !me.sp) SND.play(me.ko ? 'ko' : 'hurt', .7);
  if (P0.atk != null && me.atkT > P0.atk + .05) SND.play(me.d.atk.sfx, .9);
  if (me.sp && !P0.sp) SND.play('special', 1);
  if (P0.l != null && e.l > P0.l && e.l < LAPS) SND.play('bell', .8);
  if (P0.fin === false && me.finished) { SND.play('finish'); SND.music(e.pl && e.pl <= 3 ? 'win' : 'lose'); }
  if (me.gauge >= 100 && P0.g < 100) SND.play('ready', .7);
  for (const r of S.R) if (r !== me && !r.hide && r.hitT > 0 && !(NP.prev['h' + r.ix] > 0) && Math.abs(r.dist - me.dist) < 2500) SND.play(r.ko ? 'ko' : 'hit', .35);
  for (const r of S.R) NP.prev['h' + r.ix] = r.hitT;
  me.kos = e.k; me.pts = e.p;
  Object.assign(P0, { k: e.k, hp: me.hp, atk: me.atkT, sp: !!me.sp, l: e.l, fin: me.finished, g: me.gauge });
  S.msg = u.m ? { t: u.m[0], life: u.m[1] / 10 } : null;
  S.combo = u.cb; S.comboT = u.ct / 10; S.comboPop = u.cp < 0 ? null : u.cp / 10; S.bestCombo = u.bc;
  S.target = u.tg >= 0 ? MR[u.tg] : null; S.targetT = u.tt / 10; S.boostMsg = u.bm / 100;
  S.banner = u.bn ? { t: u.bn[0], sub: u.bn[1], t0: u.bn[2] / 10 } : null;
  S.feed = u.fd.map(f => ({ who: f[0], name: f[1], tag: f[2], tagCol: f[3], pts: f[4], life: f[5] / 10, t: f[6] / 10, big: !!f[7] }));
  if (u.sh) shake = Math.max(shake, u.sh);
  if (u.fl) flash = u.fl;
  if (u.pu) camPunch(u.pu[0], u.pu[1], u.pu[2]);
  if (u.vb) vibrate(u.vb);
  S.netRank = m.rk; S.netTotal = m.tot;
}
// 平板每一格：送操作、把位置補到兩次更新之間（看起來才順）、讓特效自己跑
function playTick(dt) {
  if (!S || !S.me) return;
  const now = performance.now(), rt = now - 75;
  for (const r of NP.MR) {
    if (!r.nB) continue;
    const a = r.nA || r.nB, b = r.nB, span = Math.max(1, b.t - a.t), u = clamp((rt - a.t) / span, 0, 1.6);
    r.dist = a.d + (b.d - a.d) * u; r.x = a.x + (b.x - a.x) * Math.min(u, 1.2);
    r.anim += dt * (2 + r.speed / 900);
    if (r.say) { r.say.life -= dt; if (r.say.life <= 0) r.say = null; }
    if (r.sp) r.sp.t += dt;
    if (r.ko) r.ko.airT = (r.ko.airT || 0) + (r.ko.h > 0 ? dt : 0);
  }
  for (const p of S.proj) { p.t += dt; if (!p.ground) { p.z += p.vz * dt; p.x += p.vx * dt; } }
  for (const f of S.fx) { f.t += dt; if (f.fol) { f.z = f.fol.dist; f.x = f.fol.x; } else if (f.vz != null) { f.z += f.vz * dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; } }
  S.fx = S.fx.filter(f => f.t < f.life); S.proj = S.proj.filter(p => p.t < p.life);
  for (const n of S.nums) n.t += dt; S.nums = S.nums.filter(n => n.t < .9);
  if (S.msg) S.msg.life -= dt; if (S.banner) S.banner.t0 += dt;
  if (S.comboPop != null) S.comboPop += dt; if (S.boostMsg > 0) S.boostMsg -= dt / .9;
  for (const f of S.feed) { f.t += dt; f.life -= dt; }
  // 操作：每秒 20 次送搖桿與衝刺；攻擊、絕招按下去就立刻送
  const me = S.me, pin = playerInput();
  const held = keys.atkl && keys.atkr ? me.atkSide : keys.atkl ? -1 : keys.atkr ? 1 : 0;
  if (pressed.atkl || pressed.atkr) netSend({ t: 'act', a: pressed.atkr ? 'r' : 'l' });
  if (pressed.sp) netSend({ t: 'act', a: 'sp' });
  NP.inAcc += dt;
  const sig = pin.steer.toFixed(2) + (pin.up ? 1 : 0) + (pin.down ? 1 : 0) + held;
  if (NP.inAcc >= .05 || sig !== NP.sig) { NP.inAcc = 0; NP.sig = sig; netSend({ t: 'in', s: +pin.steer.toFixed(2), u: pin.up ? 1 : 0, d: pin.down ? 1 : 0, h: held }); }
  punchT += dt; zoomP *= Math.pow(.00002, dt);
  camD += (CAMD - .05 * clamp((me.speed - 8000) / 2400, 0, 1) - .03 * clamp((me.speed - 10400) / 4000, 0, 1) - camD) * Math.min(1, dt * 4);
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);
}
function playResult(m) {
  state = 'result'; $('ctl').classList.remove('on');
  const award = ['', '第一名', '第二名', '第三名'][m.place] || '';
  $('resT').textContent = award ? m.name + ' 同學，表現優異！' : '第 ' + m.place + ' 名，下次再加油！';
  $('resStamp').textContent = m.place === 1 ? '冠軍' : m.place <= 3 ? '優秀' : '完賽';
  const cert = award ? `<div class="cert"><b>獎狀</b><div style="margin-top:4px">${escH(m.name)} 同學參加竹仁國小運動會大亂鬥<br>榮獲 <span style="color:#c62828;font-size:22px;font-weight:900">${award}</span>，特頒此狀，以資鼓勵。</div></div>` : '';
  let rows = '<tr style="color:#8a6d3b"><td>名次</td><td>選手</td><td>時間</td><td>擊破</td></tr>';
  for (const t of m.top) rows += `<tr class="${t[4] ? 'me' : ''}"><td>${t[0]}</td><td>${escH(t[1])}</td><td>${t[2] ? fmtT(t[2]) : '—'}</td><td>${t[3]}</td></tr>`;
  $('resBody').innerHTML = cert + `<table>${rows}</table><div style="margin-top:8px">全班 ${m.total} 人中第 <b>${m.place}</b> 名　分數 <b>${m.pts}</b>　擊破 <b>${m.kos}</b>　最高 <b>${m.combo}</b> 連擊</div><div style="margin-top:8px;color:#6d5a3a">等老師開下一場…</div>`;
  if (POSTER[m.key]) { $('resPoster').src = POSTER[m.key]; $('resPoster').style.display = ''; }
  $('bAgain').style.display = 'none'; $('bSel').style.display = 'none';
  $('result').classList.add('on');
}
window.__net = { laps: n => { NH.laps = n; hostLobby(); }, start: hostStart, lobby: hostToLobby, repick: () => { NP.key = null; netSend({ t: 'pick', key: null }); playPick(); } };
function netInit() { if (NET === 'host') hostInit(); else if (NET === 'play') playInit(); }

// 3D 畫面的省力設定：離鏡頭近的人用 3D 模型，遠的改用 2D 看板（30 人同場平板才不會卡）
const LOD_IN = 24, LOD_OUT = 32, LOD_MAX = NET === 'host' ? 18 : 10;
let LOD_N = 0;
function lodWant(r) { return S && S.me ? Math.abs(wrapRel(r.dist - S.me.dist)) * KM < LOD_IN : true; }
function killView(r) {
  const v = r._v; if (!v) return;
  for (const o of [v.wrap, v.sp, v.shadow]) if (o) scene.remove(o);
  if (v.kind === 'model') { v.mixer.stopAllAction(); LOD_N--; }
  r._v = null;
}
function hideView(r) { const v = r._v; if (!v) return; for (const o of [v.wrap, v.sp, v.shadow]) if (o) o.visible = false; r._sx = null; }
function lodCheck(r) {
  if (!NET || !r._v) return;
  const d = Math.abs(wrapRel(r.dist - S.me.dist)) * KM;
  if (r._v.kind === 'model' && d > LOD_OUT && r !== S.me) killView(r);
  else if (r._v.kind === 'sprite' && d < LOD_IN && MODELS[r.key] && CLIPS && LOD_N < LOD_MAX) killView(r);
}
