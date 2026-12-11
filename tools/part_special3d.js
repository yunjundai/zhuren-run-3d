
/* ============================================================
   第 13-2 章（3D）：每個人的絕招特效＋絕招特寫
   阿仁  竹林衝天：地面一根根 3D 竹子衝出來
   小竹  閃電跳繩：身邊一圈甩動的跳繩、電光護罩、前方落雷
   阿傑  書包流星雨：書包從天上拖著火焰砸下來
   小晴  連續殺球：3D 羽毛球拖著藍色殘影
   胖虎  滾滾肉球：整個人變成一顆滾動的大肉球
   圓圓  超大水球：全身包在水球裡，一波波水浪往外擴散
   體育老師 全體集合：地上一圈圈黃色震波＋哨音音符
   用絕招的人腳下都會有一圈代表色的光環（對手放絕招也看得出來）
   ============================================================ */
const ADD = (hex, op = 0.8) => noOutline(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
const GLASS = (hex, op = 0.3) => noOutline(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));

// ---------- 共用形狀 ----------
const G = {};
G.auraRing = new THREE.RingGeometry(0.42, 0.62, 32).rotateX(-Math.PI / 2);
G.wave = new THREE.TorusGeometry(1, 0.07, 6, 40).rotateX(Math.PI / 2);
G.dome = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
G.ball = new THREE.SphereGeometry(1, 28, 18);
G.rope = new THREE.TorusGeometry(0.72, 0.016, 6, 28, Math.PI).rotateY(Math.PI / 2);   // 半圈的繩子，在「前後＋上下」平面上
G.shield = new THREE.IcosahedronGeometry(0.85, 1);
G.trail = new THREE.ConeGeometry(0.16, 1.3, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.65);   // 往後拖的尾巴（尖端在後）
G.note = new THREE.PlaneGeometry(0.34, 0.34);
// 竹子：三根粗細高低不同的竹竿＋竹節＋斜切的尖端
G.bamboo = (() => {
  const parts = [];
  for (const [x, z, h, r] of [[0, 0, 1.7, 0.085], [0.17, 0.1, 1.25, 0.07], [-0.15, 0.08, 1.0, 0.065]]) {
    parts.push(new THREE.CylinderGeometry(r, r * 1.05, h, 10).translate(x, h / 2, z));
    parts.push(new THREE.ConeGeometry(r, 0.3, 10).translate(x, h + 0.15, z));
  }
  return mergeGeometries(parts);
})();
G.node = (() => {
  const parts = [];
  for (const [x, z, h, r] of [[0, 0, 1.7, 0.085], [0.17, 0.1, 1.25, 0.07], [-0.15, 0.08, 1.0, 0.065]])
    for (let y = 0.3; y < h; y += 0.36) parts.push(new THREE.TorusGeometry(r * 1.05, 0.018, 4, 12).rotateX(Math.PI / 2).translate(x, y, z));
  return mergeGeometries(parts);
})();
G.bag = new THREE.BoxGeometry(0.34, 0.38, 0.17);
G.flap = new THREE.BoxGeometry(0.35, 0.18, 0.18).translate(0, 0.11, 0.005);
G.cork = new THREE.SphereGeometry(0.06, 12, 8);
G.skirt = new THREE.ConeGeometry(0.11, 0.17, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.1);
G.balloon = new THREE.SphereGeometry(0.15, 16, 12);

const M3 = {
  bamboo: toon('#7cb342'), node: toon('#4f7d1f', false),
  bag: toon('#2e4a86'), flap: toon('#e53935'), fire: ADD('#ff8a1e', 0.75),
  cork: toon('#fafafa'), skirt: noOutline(new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap, side: THREE.DoubleSide })), shuttleTrail: ADD('#4fc3f7', 0.55),
  balloon: GLASS('#4fc3f7', 0.75),
  rope: toon('#fff3c4', false), shield: noOutline(new THREE.MeshBasicMaterial({ color: '#ffe14d', wireframe: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })),
  bolt: ADD('#fff59d', 1), water: GLASS('#4fc3f7', 0.28), waterRing: GLASS('#81d4fa', 0.7),
  shock: ADD('#ffd54f', 0.9), shock2: ADD('#ffffff', 0.7),
};
const AURA = {};
function auraMat(col) { return AURA[col] || (AURA[col] = ADD(col, 0.85)); }

// 胖虎的肉球：白底綠條紋，正面貼胖虎的臉（三視圖正面頭像）
let ballMat = null;
function panghuBallMat() {
  if (ballMat) return ballMat;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#f7f6f0'; x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#43a047'; for (let i = 0; i < 8; i++) x.fillRect(i * 64 + 20, 0, 18, 256);
  const im = IMG.port_panghu;
  if (im) for (const u of [128, 384]) { x.save(); x.beginPath(); x.arc(u, 128, 62, 0, Math.PI * 2); x.clip(); x.drawImage(im, u - 62, 66, 124, 124); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  ballMat = new THREE.MeshToonMaterial({ map: t, gradientMap }); ballMat.userData.outlineParameters = { thickness: 0.004, color: OUTLINE_C };
  return ballMat;
}
// 哨音音符（體育老師）
let noteMat = null;
function whistleNoteMat() {
  if (noteMat) return noteMat;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.font = 'bold 96px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 12; x.strokeStyle = '#3e2a10'; x.strokeText('♪', 64, 70); x.fillStyle = '#ffd54f'; x.fillText('♪', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (noteMat = noOutline(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
}

// ---------- 投射物：有 3D 版的就不用 2D 看板 ----------
const PROJ3D = new Set(['shoot', 'bag', 'shuttle', 'balloon']);
const proj3d = new Map();
function makeProj3D(p) {
  const g = addDyn(new THREE.Group());
  if (p.k === 'shoot') { g.add(new THREE.Mesh(G.bamboo, M3.bamboo), new THREE.Mesh(G.node, M3.node)); g.rotation.y = Math.random() * 6.28; }
  if (p.k === 'bag') { const b = new THREE.Group(); b.add(new THREE.Mesh(G.bag, M3.bag), new THREE.Mesh(G.flap, M3.flap)); g.add(b); g.userData.spin = b; g.add(new THREE.Mesh(G.trail, M3.fire)); }
  if (p.k === 'shuttle') { g.add(new THREE.Mesh(G.cork, M3.cork), new THREE.Mesh(G.skirt, M3.skirt)); const tr = new THREE.Mesh(G.trail, M3.shuttleTrail); tr.scale.set(0.6, 0.6, 1.4); g.add(tr); }
  if (p.k === 'balloon') g.add(new THREE.Mesh(G.balloon, M3.balloon));
  return g;
}
function updateProj3D() {
  for (const v of proj3d.values()) v.userData.seen = false;
  for (const p of S.proj) {
    if (!PROJ3D.has(p.k)) continue;
    let g = proj3d.get(p); if (!g) { g = makeProj3D(p); proj3d.set(p, g); }
    g.userData.seen = true;
    if (p.k === 'shoot') {           // 竹子：0.15 秒衝出地面，最後 30% 縮回去
      const u = p.t / p.life, up = u < 0.25 ? 1 - Math.pow(1 - u / 0.25, 3) : (u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1);
      wpos(p.z, p.x, 0, g.position); g.scale.set(1, Math.max(0.01, up) * 1.15, 1);
      continue;
    }
    // 書包：前 0.35 秒從天上斜斜砸下來（流星）
    const fall = p.k === 'bag' ? Math.max(0, 1 - p.t / 0.35) : 0;
    wpos(p.z, p.x, p.y, g.position); g.position.y += fall * fall * 4.5;
    g.rotation.set(fall * 0.9, wheading(p.z), 0);
    if (g.userData.spin) g.userData.spin.rotation.set(p.t * 9, p.t * 5, 0);
  }
  for (const [p, g] of proj3d) if (!g.userData.seen) { scene.remove(g); proj3d.delete(p); }
}

// ---------- 地上的震波（體育老師 ring、圓圓 splash 的大波） ----------
const waves = new Map();
function updateWaves() {
  for (const v of waves.values()) v.userData.seen = false;
  for (const f of S.fx) {
    if (!f.big || (f.k !== 'ring' && f.k !== 'splash')) continue;
    let g = waves.get(f);
    if (!g) {
      g = addDyn(new THREE.Group());
      if (f.k === 'ring') { g.add(new THREE.Mesh(G.wave, M3.shock.clone())); const r2 = new THREE.Mesh(G.wave, M3.shock2.clone()); r2.scale.setScalar(0.7); g.add(r2); }
      else { g.add(new THREE.Mesh(G.wave, M3.waterRing.clone())); const d = new THREE.Mesh(G.dome, M3.water.clone()); d.userData.dome = true; d.scale.set(1, 0.45, 1); g.add(d); }
      waves.set(f, g);
    }
    g.userData.seen = true;
    const pr = f.t / f.life;
    wpos(f.z, f.x, 0, g.position); g.position.y = 0.06;
    g.scale.set(0.4 + pr * 2.6, 1 + pr * (f.k === 'ring' ? 0.2 : 1.4), 0.4 + pr * 2.6);
    g.visible = pr < 1;
    for (const m of g.children) m.material.opacity = (m.userData.dome ? 0.3 : 0.85) * (1 - pr);
  }
  for (const [f, g] of waves) if (!g.userData.seen) { scene.remove(g); waves.delete(f); }
}

// ---------- 跟著人的絕招特效 ----------
function makeSpView(r) {
  const o = { k: r.key, aura: addDyn(new THREE.Mesh(G.auraRing, auraMat(r.col))), grp: addDyn(new THREE.Group()), bolts: [], t: 0 };
  if (r.key === 'xiaozhu') {
    o.rope = new THREE.Group(); o.rope.add(new THREE.Mesh(G.rope, M3.rope)); o.rope.position.y = 0.62; o.grp.add(o.rope);
    o.shield = new THREE.Mesh(G.shield, M3.shield); o.shield.position.y = 0.62; o.grp.add(o.shield);
  }
  if (r.key === 'panghu') { o.ball = new THREE.Mesh(G.ball, panghuBallMat()); o.ball.scale.setScalar(0.62); o.ball.position.y = 0.62; o.grp.add(o.ball); }
  if (r.key === 'yuanyuan') { o.bubble = new THREE.Mesh(G.ball, M3.water); o.bubble.position.y = 0.6; o.grp.add(o.bubble); }
  if (r.key === 'teacher') { o.notes = []; for (let i = 0; i < 4; i++) { const n = new THREE.Mesh(G.note, whistleNoteMat()); o.grp.add(n); o.notes.push(n); } }
  return o;
}
function boltMesh(len) {        // 一道閃電：從空中鋸齒狀打到地上
  const pts = [new THREE.Vector3(0, len, 0)];
  for (let i = 1; i <= 6; i++) pts.push(new THREE.Vector3(rnd(-0.35, 0.35), len * (1 - i / 6), rnd(-0.35, 0.35)));
  const path = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  return new THREE.Mesh(new THREE.TubeGeometry(path, 12, 0.05, 4), M3.bolt);
}
function updateSpecialViews(dt) {
  for (const r of S.R) {
    const v = r._v;
    if (!r.sp || r.ko) {
      if (r._sp) { scene.remove(r._sp.aura, r._sp.grp); r._sp = null; if (v && v.root) v.root.visible = true; }
      continue;
    }
    const o = r._sp || (r._sp = makeSpView(r)); o.t += dt;
    const sc = r.scale || 1, head = wheading(r.dist);
    wpos(r.dist, r.x, 0, o.aura.position); o.aura.position.y = 0.04;
    o.aura.rotation.y = o.t * 3; o.aura.scale.setScalar(sc * (1.1 + 0.15 * Math.sin(o.t * 14)));
    wpos(r.dist, r.x, 0, o.grp.position); o.grp.rotation.y = head; o.grp.scale.setScalar(sc);
    if (o.rope) {                    // 小竹：跳繩繞著身體甩、電光護罩閃爍、前方落雷
      o.rope.rotation.x = -o.t * 22; o.shield.rotation.set(o.t * 3, o.t * 5, 0);
      o.shield.material.opacity = 0.35 + 0.35 * Math.random();
      o.bt = (o.bt || 0) - dt;
      if (o.bt <= 0) {
        o.bt = 0.09; for (const b of o.bolts) { o.grp.remove(b); b.geometry.dispose(); } o.bolts.length = 0;
        for (let i = 0; i < 2; i++) { const b = boltMesh(rnd(2.5, 3.5)); b.position.set(rnd(-1.4, 1.4), 0, rnd(1.5, 5)); o.grp.add(b); o.bolts.push(b); }
      }
    }
    if (o.ball) {                    // 胖虎：人藏起來，變成往前滾的肉球
      if (v && v.root) v.root.visible = false;
      o.ball.rotation.x += (r.speed * KM / 0.62) * dt; o.ball.position.y = 0.62 + Math.abs(Math.sin(o.t * 9)) * 0.08;
    }
    if (o.bubble) {                  // 圓圓：水球包住全身，晃來晃去
      const w = Math.sin(o.t * 7) * 0.06; o.bubble.scale.set(0.82 + w, 0.86 - w, 0.82 + w);
    }
    if (o.notes) o.notes.forEach((n, i) => {   // 體育老師：音符一直往上飄
      const u = (o.t * 0.9 + i / 4) % 1; n.position.set(Math.sin(i * 2.1 + o.t) * 0.5, 1.4 + u * 1.2, Math.cos(i * 2.1) * 0.3);
      n.material.opacity = 1 - u; n.lookAt(camera.position);
    });
    // 阿傑、小晴：放絕招時手一直揮（上半身重複普攻動作）
    if (v && v.kind === 'model' && r.sp.d.kind === 'barrage' && !v.atk && !v.act.attack.isRunning()) {
      v.act.attack.reset().setEffectiveTimeScale(v.clips.attack.duration / 0.32).setEffectiveWeight(1).play();
      v.act.run.setEffectiveWeight(0); v.act.runLower.setEffectiveWeight(1); if (v.pole) v.pole.visible = true; v.spAtk = true;
    } else if (v && v.spAtk && !v.act.attack.isRunning() && (!r.sp || r.sp.d.kind !== 'barrage')) {
      v.spAtk = false; v.act.run.setEffectiveWeight(1); v.act.runLower.setEffectiveWeight(0); if (v.pole) v.pole.visible = false;
    }
  }
}

// ---------- 絕招特寫（自己放絕招時）：斜斜的色帶＋三視圖正面全身＋招式名稱 ----------
const FRONT = {};
for (const k of ['arin', 'xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher']) { const im = new Image(); im.src = 'img/front_' + k + '.webp'; FRONT[k] = im; }
let cutin = null;
function drawCutin(dt) {
  const me = S.me;
  if (me && me.sp && me.sp !== (cutin && cutin.sp)) cutin = { sp: me.sp, t0: performance.now(), k: me.key, label: me.sp.d.label, col: me.col };
  if (!cutin) return;
  const t = (performance.now() - cutin.t0) / 1000, T = 1.35;   // 用真實時間（畫面卡也不會拖長）
  if (t > T) { if (!me.sp || me.sp !== cutin.sp) cutin = null; return; }
  const inn = Math.min(1, t / 0.18), out = t > T - 0.2 ? (T - t) / 0.2 : 1, e = 1 - Math.pow(1 - inn, 3);
  const cy = H * 0.42, bh = 150 * out;
  g.save();
  // 色帶
  g.globalAlpha = 0.92 * out; g.fillStyle = cutin.col;
  g.beginPath(); g.moveTo(-50 + (1 - e) * -W, cy - bh / 2 - 30); g.lineTo(W + 50 + (1 - e) * -W, cy - bh / 2 + 10);
  g.lineTo(W + 50 + (1 - e) * -W, cy + bh / 2 + 10); g.lineTo(-50 + (1 - e) * -W, cy + bh / 2 - 30); g.closePath(); g.fill();
  g.globalAlpha = 0.5 * out; g.strokeStyle = '#fff'; g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const y = cy - bh / 2 + (i + 0.5) * bh / 12 - 10, x0 = ((i * 137 + t * 2400) % (W + 300)) - 300; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + 180, y + 4); g.stroke(); }
  // 人物（三視圖正面）
  const im = FRONT[cutin.k];
  if (im && im.complete && im.naturalWidth) {
    const h = 330, w = h * im.naturalWidth / im.naturalHeight, x = W * 0.2 - w / 2 + (1 - e) * -400 + t * 18;
    g.globalAlpha = out; g.drawImage(im, x, cy - h * 0.42, w, h);
  }
  // 招式名稱
  g.globalAlpha = out; g.textAlign = 'center'; g.textBaseline = 'middle';
  const tx = W * 0.62 + (1 - e) * 500;
  g.font = 'bold 30px ' + FONT; g.lineWidth = 6; g.strokeStyle = '#2a0a06'; g.fillStyle = '#fff';
  g.strokeText('絕招', tx, cy - 48); g.fillText('絕招', tx, cy - 48);
  const sz = 64 + Math.max(0, 0.25 - t) * 120; g.font = 'bold ' + sz + 'px ' + FONT; g.lineWidth = 10;
  g.strokeText(cutin.label, tx, cy + 14); g.fillStyle = '#fff59d'; g.fillText(cutin.label, tx, cy + 14);
  g.restore();
}
