/* ============================================================
   第 12 章（3D）：把 2D 版的「沿跑道距離 dist、左右位置 x」換成 3D 世界座標
   2D 版一圈 = LEN 世界單位；這裡定成 460 公尺（和 2D 版的人與跑道比例一樣）
   一圈的形狀照 2D 版：半段直道 → 彎道 → 直道 → 彎道 → 半段直道（每段各 1/4 圈），逆時針跑
   x：-1 是內圈邊、+1 是外圈邊（超過就是草地）
   ============================================================ */
const KM = 460 / LEN;                    // 1 個 2D 世界單位 = 幾公尺
const PER = LEN * KM;                    // 一圈幾公尺
const TL = PER / 4, TR = PER / (4 * Math.PI);   // 直道長、彎道半徑
const RW = 2 * ROADW * KM;               // 跑道寬（公尺）
const LANE_M = RW / LANES;
function frame(s) {
  s = ((s % PER) + PER) % PER;
  if (s < TL) return { x: -TL / 2 + s, y: -TR, tx: 1, ty: 0, nx: 0, ny: -1, c: 0 };
  s -= TL; const arc = Math.PI * TR;
  if (s < arc) { const a = -Math.PI / 2 + s / TR; return { x: TL / 2 + TR * Math.cos(a), y: TR * Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), nx: Math.cos(a), ny: Math.sin(a), c: 1 }; }
  s -= arc;
  if (s < TL) return { x: TL / 2 - s, y: TR, tx: -1, ty: 0, nx: 0, ny: 1, c: 0 };
  s -= TL; const a = Math.PI / 2 + s / TR;
  return { x: -TL / 2 + TR * Math.cos(a), y: TR * Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), nx: Math.cos(a), ny: Math.sin(a), c: 1 };
}
const sOf = dist => ((dist % LEN) + LEN) % LEN * KM + TL / 2;   // 2D 的起跑線在主直道正中間
/** 公尺版：沿跑道 s、離內圈 d、高 h → 世界座標 */
function tpos(s, d, h, out) { const f = frame(s); return (out || new THREE.Vector3()).set(f.x + f.nx * d, h, -(f.y + f.ny * d)); }
/** 2D 版座標 → 世界座標（h 也是 2D 世界單位） */
function wpos(dist, x, h, out) { return tpos(sOf(dist), (x + 1) / 2 * RW, (h || 0) * KM, out); }
function wheading(dist) { const f = frame(sOf(dist)); return Math.atan2(f.tx, -f.ty); }

/* ---------- 3D 繪圖基本設定 ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const SKY = new THREE.Color('#9fd8f7');
scene.background = SKY; scene.fog = new THREE.Fog(SKY, 60, 230);
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400);
scene.add(new THREE.HemisphereLight('#ffffff', '#7fae5a', 1.6));
const sun = new THREE.DirectionalLight('#fff6e6', 2.2); sun.position.set(-40, 80, 30); scene.add(sun);
const OUTLINE_C = [0.165, 0.04, 0.024];
const effect = new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: OUTLINE_C, defaultAlpha: 1 });
const gradientMap = (() => {
  const t = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const MATS = {};
function toon(hex, outline = true, extra) {
  const k = hex + outline + (extra ? JSON.stringify(extra) : '');
  if (!MATS[k]) {
    MATS[k] = new THREE.MeshToonMaterial(Object.assign({ color: hex, gradientMap }, extra || {}));
    MATS[k].userData.outlineParameters = outline ? { thickness: 0.0035, color: OUTLINE_C } : { visible: false };
  }
  return MATS[k];
}
const noOutline = m => { m.userData.outlineParameters = { visible: false }; return m; };

/* ---------- 操場 ---------- */
// 沿跑道做帶子；cols 給了就每 seg 公尺換一次顏色（彩虹跑道一格一格往後退，速度感就是從這裡來）
function ribbon(d0, d1, h, step, s0, s1, cols, seg) {
  const pos = [], col = []; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
  const tmpC = new THREE.Color();
  for (let s = s0; s < s1 - 1e-6; s += step) {
    const s2 = Math.min(s1, s + step);
    tpos(s, d0, h, a); tpos(s, d1, h, b); tpos(s2, d0, h, c); tpos(s2, d1, h, e);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, b.x, b.y, b.z, e.x, e.y, e.z, c.x, c.y, c.z);
    if (cols) { tmpC.set(cols[Math.floor((s + 1e-4) / seg) % cols.length]); for (let i = 0; i < 6; i++) col.push(tmpC.r, tmpC.g, tmpC.b); }
  }
  const g3 = new THREE.BufferGeometry();
  g3.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (cols) g3.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g3.computeVertexNormals(); return g3;
}
function buildWorld() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), toon('#7cc152', false));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; scene.add(ground);
  const inner = []; for (let s = 0; s < PER; s += 2) { const p = tpos(s, -1.2, 0); inner.push(new THREE.Vector2(p.x, -p.z)); }
  const field = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(inner)), toon('#5fae45', false));
  field.rotation.x = -Math.PI / 2; field.position.y = -0.015; scene.add(field);
  // 跑道外的一圈紅土（跑到這裡等於跑到草地，會變慢）
  scene.add(new THREE.Mesh(ribbon(-1.2, RW + 1.2, -0.005, 2, 0, PER), toon('#b8503f', false)));
  // 6 條彩虹跑道，每 4 公尺深淺交替
  const lanes = [];
  for (let i = 0; i < LANES; i++) lanes.push(ribbon(i * LANE_M, (i + 1) * LANE_M, 0, 2, 0, PER, [LANE_COL[i], LANE_COL2[i]], 4));
  scene.add(new THREE.Mesh(mergeGeometries(lanes), noOutline(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap }))));
  // 分道白線
  const lines = []; for (let k = 0; k <= LANES; k++) lines.push(ribbon(k * LANE_M - 0.03, k * LANE_M + 0.03, 0.01, 2, 0, PER));
  scene.add(new THREE.Mesh(mergeGeometries(lines), toon('#f6f1e7', false)));
  // 內外路緣：紅白相間（像賽車道的路肩，跑快時一格一格閃過去）
  scene.add(new THREE.Mesh(mergeGeometries([ribbon(-0.35, 0, 0.03, 1, 0, PER, ['#e53935', '#f4f1ea'], 1.5), ribbon(RW, RW + 0.35, 0.03, 1, 0, PER, ['#e53935', '#f4f1ea'], 1.5)]),
    noOutline(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap }))));
  // 起終點線（黑白格）
  const cv2 = document.createElement('canvas'); cv2.width = 64; cv2.height = 8; const c2 = cv2.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { c2.fillStyle = (i + j) % 2 ? '#222' : '#fff'; c2.fillRect(i * 4, j * 4, 4, 4); }
  const tex = new THREE.CanvasTexture(cv2); tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  const s0 = sOf(0); const fin = ribbon(-0.35, RW + 0.35, 0.02, 0.6, s0 - 0.3, s0 + 0.3);
  const uv = []; for (let i = 0; i < fin.getAttribute('position').count / 6; i++) uv.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
  fin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  scene.add(new THREE.Mesh(fin, noOutline(new THREE.MeshBasicMaterial({ map: tex }))));
  // 終點拱門
  const gateL = tpos(s0, -0.9, 0), gateR = tpos(s0, RW + 0.9, 0);
  for (const p of [gateL, gateR]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8), toon('#e53935')); post.position.copy(p).setY(2.1); scene.add(post); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(gateL.distanceTo(gateR), 0.8, 0.25), toon('#fdf6e3'));
  beam.position.copy(gateL).add(gateR).multiplyScalar(0.5).setY(4.1); beam.rotation.y = wheading(0) + Math.PI / 2; scene.add(beam);
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 80; const bx = bc.getContext('2d');
  bx.fillStyle = '#c62828'; bx.fillRect(0, 0, 512, 80); bx.fillStyle = '#fff'; bx.font = '900 52px sans-serif'; bx.textAlign = 'center'; bx.fillText('竹仁國小 運動會', 256, 58);
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(gateL.distanceTo(gateR) * 0.9, 0.62), noOutline(new THREE.MeshBasicMaterial({ map: bt, side: THREE.DoubleSide })));
  banner.position.copy(beam.position); banner.rotation.y = wheading(0) + Math.PI; banner.position.add(new THREE.Vector3(0, 0, 0)); scene.add(banner);

  const P2 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
  // 校舍（北側）
  const walls = [], roofs = [], wins = [];
  for (const [cx, w] of [[-30, 80], [55, 56]]) {
    const y = TR + RW + 30, h = 11, dpt = 10;
    const gg = new THREE.BoxGeometry(w, h, dpt); gg.translate(cx, h / 2, -y); walls.push(gg);
    const r = new THREE.BoxGeometry(w + 2, 1.2, dpt + 2); r.translate(cx, h + 0.6, -y); roofs.push(r);
    for (let fl = 0; fl < 3; fl++) for (let i = 0; i < Math.floor(w / 4); i++) { const q = new THREE.BoxGeometry(2.2, 1.6, 0.2); q.translate(cx - w / 2 + 2 + i * 4, 2 + fl * 3.4, -y + dpt / 2 + 0.05); wins.push(q); }
  }
  scene.add(new THREE.Mesh(mergeGeometries(walls), toon('#f3ead2')));
  scene.add(new THREE.Mesh(mergeGeometries(roofs), toon('#3f9b5b')));
  scene.add(new THREE.Mesh(mergeGeometries(wins), toon('#6fb7e6', false)));
  // 司令台與看台（主直道外側）
  const stageP = tpos(sOf(0) - 18, RW + 9, 0);
  const st = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 6), toon('#e8d9b5')); st.position.copy(stageP).setY(1.5); st.rotation.y = wheading(0); scene.add(st);
  const sr = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 8), toon('#c0392b')); sr.position.copy(stageP).setY(6); sr.rotation.y = wheading(0); scene.add(sr);
  const steps = [];
  for (const ds of [-55, -35, 12, 32]) for (let k = 0; k < 4; k++) {
    const gg = new THREE.BoxGeometry(18, 0.6 + k * 0.6, 1.4); const p = tpos(sOf(0) + ds, RW + 4 + k * 1.4, (0.6 + k * 0.6) / 2);
    gg.rotateY(wheading(0) + Math.PI / 2); gg.translate(p.x, p.y, p.z); steps.push(gg);
  }
  scene.add(new THREE.Mesh(mergeGeometries(steps), toon('#9aa3ad')));
  // 樹、竹林、跑道旁的竹叢（靠近跑道的東西閃過去最有速度感）
  const treeSpots = [], bambooSpots = [];
  for (let i = 0; i < 52; i++) {
    const a = i / 52 * Math.PI * 2, rx = TL / 2 + TR + RW + 24 + (i % 3) * 5, ry = TR + RW + 20 + (i % 2) * 6;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    if (y > TR + 14 && Math.abs(x) < 85) continue;
    if (Math.abs(x) > TL / 2 + TR) bambooSpots.push(P2(x, y)); else treeSpots.push(P2(x, y));
  }
  for (let s = 6; s < PER; s += 9) if (frame(s).c) bambooSpots.push(tpos(s, RW + 3.2 + (s % 2), 0));
  const inst = (geo, mat, spots, sc = () => 1) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length); const o = new THREE.Object3D();
    spots.forEach((p, i) => { o.position.copy(p); o.rotation.y = i * 1.7; o.scale.setScalar(sc(i)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    scene.add(m);
  };
  const trunk = new THREE.CylinderGeometry(0.35, 0.5, 4, 7); trunk.translate(0, 2, 0);
  const crown = new THREE.IcosahedronGeometry(3.2, 0); crown.translate(0, 6, 0);
  inst(trunk, toon('#8a5a2e'), treeSpots, i => 0.9 + (i % 3) * 0.15);
  inst(crown, toon('#4f9a2c'), treeSpots, i => 0.9 + (i % 3) * 0.15);
  const culm = new THREE.CylinderGeometry(0.1, 0.13, 9, 6); culm.translate(0, 4.5, 0);
  const tuft = new THREE.ConeGeometry(1.3, 4, 6); tuft.translate(0, 8.4, 0);
  const bsp = []; bambooSpots.forEach(p => { for (let k = 0; k < 3; k++) bsp.push(p.clone().add(new THREE.Vector3(Math.cos(k * 2.1) * 1.1, 0, Math.sin(k * 2.1) * 1.1))); });
  inst(culm, toon('#7fae35'), bsp, i => 0.75 + (i % 4) * 0.1);
  inst(tuft, toon('#5c9a2a'), bsp, i => 0.75 + (i % 4) * 0.1);
  // 跑道外側的旗竿（每 12 公尺一支，彩虹色小旗）
  const poles = [], flagsByCol = LANE_COL.map(() => []);
  for (let s = 0, i = 0; s < PER; s += 12, i++) { const p = tpos(s, -1.6, 0); poles.push(p); flagsByCol[i % LANE_COL.length].push(p.clone().setY(2.3)); }
  const poleG = new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5); poleG.translate(0, 1.3, 0);
  inst(poleG, toon('#6d4c2f', false), poles);
  const flagG = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0.7, 0.05, 0), new THREE.Vector3(0, -0.2, 0)]); flagG.computeVertexNormals();
  flagsByCol.forEach((sp, ci) => inst(flagG, noOutline(new THREE.MeshToonMaterial({ color: LANE_COL[ci], gradientMap, side: THREE.DoubleSide })), sp));
}

/* ============================================================
   第 13 章（3D）：角色、障礙物、投射物、特效
   - 有 3D 模型的角色（assets/models/<名字>.glb）：用模型，動作用阿仁那份（骨頭名稱相同）
   - 還沒有 3D 模型的：用 2D 版的逐格圖做成「永遠面向鏡頭的看板」
   ============================================================ */
const MODEL_KEYS = ['arin', 'xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher'];   // 已經有 3D 模型的角色
const MODELS = {}; let CLIPS = null;
const UPPER = new Set(['spine', 'chest', 'neck', 'head', 'upperarmL', 'forearmL', 'handL', 'upperarmR', 'forearmR', 'handR']);
async function loadModels(onProgress) {
  const loader = new GLTFLoader(); let n = 0;
  await Promise.all(MODEL_KEYS.map(async k => {
    try {
      const gl = await loader.loadAsync('assets/models/' + k + '.glb');
      // 每個角色用自己檔案裡的動作（骨頭名稱一樣，但每個人的骨頭長度不同，動作裡的位置資料要用自己的）
      const C = Object.fromEntries(gl.animations.map(c => [c.name, c]));
      C.runLower = new THREE.AnimationClip('runLower', C.run.duration, C.run.tracks.filter(t => !UPPER.has(t.name.split('.')[0])));
      gl.clips = C; MODELS[k] = gl; CLIPS = CLIPS || C;
    } catch (e) { console.warn('模型載入失敗', k, e); }
    onProgress && onProgress(++n / MODEL_KEYS.length);
  }));
}
const TEX = {};
function texOf(name) {
  if (!TEX[name] && IMG[name]) { const t = new THREE.Texture(IMG[name]); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; TEX[name] = t; }
  return TEX[name];
}
const shadowGeo = new THREE.CircleGeometry(0.32, 16); shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = noOutline(new THREE.MeshBasicMaterial({ color: '#1a0f1e', transparent: true, opacity: 0.28, depthWrite: false }));

let viewsOf = null;                         // 目前 3D 物件屬於哪一場（S）
const live = new Set();                     // 這一格有用到的 3D 物件
function dropViews() { for (const o of [...scene.children]) if (o.userData.dyn) scene.remove(o); }
function addDyn(o) { o.userData.dyn = true; scene.add(o); return o; }

function makeModelView(r) {
  const gl = MODELS[r.key], root = cloneSkinned(gl.scene); let pole = null, face = null;
  root.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    if (o.name.startsWith('Pole')) pole = o;
    if (o.name.startsWith('FaceMask')) { face = o; o.material = noOutline(new THREE.MeshToonMaterial({ map: o.material.map, gradientMap })); return; }
    o.material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
    o.material.userData.outlineParameters = { thickness: 0.0045, color: OUTLINE_C };
  });
  if (pole) pole.visible = false;
  const wrap = addDyn(new THREE.Group()); wrap.add(root);
  const shadow = addDyn(new THREE.Mesh(shadowGeo, shadowMat));
  const mixer = new THREE.AnimationMixer(root), act = {};
  const CL = gl.clips;
  for (const k of ['run', 'runLower', 'attack', 'idle']) act[k] = mixer.clipAction(CL[k]);
  act.attack.setLoop(THREE.LoopOnce, 1); act.attack.clampWhenFinished = true;
  act.run.play(); act.runLower.play(); act.runLower.setEffectiveWeight(0);
  act.run.time = Math.random() * CL.run.duration; act.runLower.time = act.run.time;
  const mats = []; root.traverse(o => { if (o.isMesh) mats.push(o.material); });
  return { kind: 'model', wrap, root, mixer, act, pole, face, shadow, mats, clips: CL, atk: false, lean: 0, h: r.key === 'teacher' ? 1.4 : 1.25 };
}
function makeSpriteView(r) {
  const mat = noOutline(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.2 }));
  const sp = addDyn(new THREE.Sprite(mat));
  const shadow = addDyn(new THREE.Mesh(shadowGeo, shadowMat));
  return { kind: 'sprite', sp, mat, clones: {}, shadow, cur: null, h: 1.2 };
}
const vtmp = new THREE.Vector3();
function updateRunnerView(r, dt) {
  const v = r._v || (r._v = MODELS[r.key] && CLIPS ? makeModelView(r) : makeSpriteView(r));
  const h = r.ko ? r.ko.h : 0;
  wpos(r.dist, r.x, 0, v.shadow.position); v.shadow.position.y = 0.02; v.shadow.scale.setScalar(r.scale * (1 - Math.min(0.6, h * KM * 0.3)));
  const blink = r.inv > 0 && !r.ko && Math.floor(r.inv * 16) % 2;
  if (v.kind === 'model') {
    wpos(r.dist, r.x, h, v.wrap.position);
    const dx = (r.x - (v.lx == null ? r.x : v.lx)) / Math.max(dt, 1e-3); v.lx = r.x;
    v.lean = damp(v.lean, clamp(-dx * 0.25, -0.35, 0.35), 10, dt);
    v.wrap.rotation.set(0, wheading(r.dist), 0);
    const R = v.root; R.scale.set(r.scale * (v.atk ? v.side : 1), r.scale, r.scale);
    if (r.ko) {
      if (h > 0) { R.rotation.set(-r.ko.spin, 0, 0); R.position.y = 0.6 * (1 - Math.cos(Math.min(1, Math.abs(r.ko.spin)) * 0)); }
      else { R.rotation.set(-Math.PI / 2, 0, 0); R.position.y = 0.12; }
    } else {
      R.position.y = 0;
      const hurt = (r.hitT > 0 || r.stun > 0 || r.trip > 0) ? 0.3 : 0;
      R.rotation.set(hurt - (r.aura || 0) * 0.12, 0, v.lean);
    }
    // 普攻：2D 版的出手時間（atkT）一開始，就播上半身的揮擊動作，腳照跑
    if (r.atkT > 0 && !v.atk && !r.ko) {
      v.atk = true; v.side = r.atkSide;
      const dur = ATK_T / (r.isPlayer ? 1.5 : 1);
      v.act.attack.reset().setEffectiveTimeScale(v.clips.attack.duration / dur / 1.1).setEffectiveWeight(1).play();
      v.act.run.setEffectiveWeight(0); v.act.runLower.setEffectiveWeight(1);
      if (v.pole) v.pole.visible = true;
    }
    if (v.atk && (r.ko || (r.atkT <= 0 && !v.act.attack.isRunning()))) {
      v.atk = false; v.act.attack.stop(); v.act.run.setEffectiveWeight(1); v.act.runLower.setEffectiveWeight(0);
      if (v.pole) v.pole.visible = false;
    }
    const ts = Math.max(0.35, r.speed / 7200);
    v.act.run.timeScale = v.act.runLower.timeScale = ts;
    v.mixer.update(r.ko || (S && S.count > 0) ? 0 : dt);
    v.wrap.visible = !blink;
    const glow = r.hitT > 0 ? 0.55 : 0;
    if (v.glow !== glow) { v.glow = glow; for (const m of v.mats) { m.emissive = m.emissive || new THREE.Color(); m.emissive.setScalar(glow); } }
    v.top = vtmp.copy(v.wrap.position).setY(v.wrap.position.y + 1.3 * r.scale).clone();
    return;
  }
  // ---- 看板（2D 逐格圖） ----
  const A = AC_[r.key]; const [an0, fr] = poseOf(r);
  const an = A && A.anims[an0] ? an0 : 'run';
  let t = v.clones[an];
  if (!t) { const base = texOf(r.key + '_' + an); if (base) { t = base.clone(); t.needsUpdate = true; v.clones[an] = t; } }
  wpos(r.dist, r.x, h, v.sp.position);
  if (!A || !t) { v.sp.visible = false; v.top = v.sp.position.clone().setY(1.2); return; }
  v.sp.visible = !blink;
  const def = A.anims[an], n = def.frames, fi = ((fr % n) + n) % n;
  t.repeat.set(1 / n, 1); t.offset.set(fi / n, 0);
  if (v.mat.map !== t) { v.mat.map = t; v.mat.needsUpdate = true; }
  const fw = A.frameW, fh = A.frameH, k = UNIT * KM * r.scale;
  const flip = an === 'atk' && r.atkSide < 0 ? -1 : 1;
  v.sp.scale.set(fw * k * flip, fh * k, 1);
  if (r.ko && h > 0) { v.sp.center.set(0.5, 1 - (A.anchorY - fh * 0.45) / fh); v.mat.rotation = -r.ko.spin; v.sp.position.y += fh * 0.45 * k * 0.0; }
  else { v.sp.center.set(A.anchorX / fw, 1 - A.anchorY / fh); v.mat.rotation = 0; }
  v.mat.color.setScalar(r.hitT > 0 ? 2.6 : 1);
  v.top = v.sp.position.clone().setY(v.sp.position.y + (A.anchorY - 20) * k);
}

// 障礙物：跨欄、三角錐（3D 模型）
const HURDLE = (() => {
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.05), toon('#ffffff')); bar.position.y = 0.66; g.add(bar);
  for (const sx of [-0.33, 0, 0.33]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.162, 0.055), toon('#e53935', false)); st.position.set(sx, 0.66, 0); g.add(st); }
  for (const sx of [-0.52, 0.52]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.05), toon('#37474f')); leg.position.set(sx, 0.35, 0); g.add(leg);
    const ft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.45), toon('#37474f')); ft.position.set(sx, 0.025, -0.15); g.add(ft);
  }
  return g;
})();
const CONE = (() => {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 14), toon('#ff7a1a')); c.position.y = 0.3; g.add(c);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.14, 0.1, 14), toon('#ffffff')); band.position.y = 0.3; g.add(band);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.44), toon('#ff7a1a')); base.position.y = 0.02; g.add(base);
  return g;
})();
function updateObsView(ob) {
  if (!ob._m) ob._m = addDyn((ob.k === 'hurdle' ? HURDLE : CONE).clone());
  wpos(ob.z, ob.x, ob.h, ob._m.position);
  ob._m.rotation.set(0, wheading(ob.z), ob.rot);
}
// 投射物、特效：2D 版的逐格圖做成看板
const projViews = new Map(), fxViews = new Map();
function sheetSprite(map, keyName, def) {
  let v = map.get(keyName.obj);
  if (!v) {
    const base = texOf(keyName.tex); if (!base) return null;
    const t = base.clone(); t.needsUpdate = true;
    const mat = noOutline(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    v = { sp: addDyn(new THREE.Sprite(mat)), mat, t }; map.set(keyName.obj, v);
  }
  v.seen = true; return v;
}
function updateProjFx() {
  for (const v of projViews.values()) v.seen = false;
  for (const p of S.proj) {
    if (PROJ3D.has(p.k)) continue;            // 有 3D 版（第 13-2 章）
    const def = (AW.proj || {})[p.k]; if (!def) continue;
    const v = sheetSprite(projViews, { obj: p, tex: 'proj_' + p.k }, def); if (!v) continue;
    const fw = def.frameW || def.w, fh = def.frameH || def.h, n = def.frames || 1;
    const fi = p.ground ? Math.min(n - 1, Math.floor(p.t / p.life * n * 2)) : Math.floor(p.t * 10) % n;
    v.t.repeat.set(1 / n, 1); v.t.offset.set(fi / n, 0);
    const k = UNIT * KM * 1.3; v.sp.scale.set(fw * k, fh * k, 1);
    v.sp.center.set(0.5, p.ground ? 0 : 0.5); v.mat.rotation = p.ground ? 0 : p.t * 12;
    wpos(p.z, p.x, p.y, v.sp.position);
  }
  for (const [o, v] of projViews) if (!v.seen) { scene.remove(v.sp); projViews.delete(o); }
  for (const v of fxViews.values()) v.seen = false;
  for (const f of S.fx) {
    if (f.k === 'swoosh' || f.k === 'tag' || f.k === 'zzz' || (f.big && f.k === 'ring')) continue;
    const def = (AW.fx || {})[f.k]; if (!def) continue;
    const v = sheetSprite(fxViews, { obj: f, tex: 'fx_' + f.k }, def); if (!v) continue;
    const fw = def.frameW || def.w, fh = def.frameH || def.h, n = def.frames || 1, pr = f.t / f.life;
    v.t.repeat.set(1 / n, 1); v.t.offset.set(Math.min(n - 1, Math.floor(pr * n)) / n, 0);
    const size = ({ hit: f.big ? 300 : 210, dust: f.small ? 90 : 150, splash: 260, ring: f.big ? 700 : 300, bolt: 420 }[f.k] || 150) * UNIT * KM;
    v.sp.scale.set(size, size * fh / fw, 1);
    v.mat.opacity = f.k === 'dust' || f.k === 'ring' ? 1 - pr : 1;
    wpos(f.z, f.x, f.y || 0, v.sp.position);
  }
  for (const [o, v] of fxViews) if (!v.seen) { scene.remove(v.sp); fxViews.delete(o); }
}

/* ---------- 鏡頭：貼在主角背後低一點的位置（和 2D 版一樣近），衝刺時視角變廣 ---------- */
const CAM_BACK = 2.5, CAM_UP = 1.55, CAM_AHEAD = 9;
const eye = new THREE.Vector3(), look = new THREE.Vector3(); let camSnap = true, camX = null;
function updateCamera(dt) {
  const me = S.me, back = CAM_BACK / KM, ahead = CAM_AHEAD / KM;
  // 前後方向緊貼著主角（衝刺、放絕招時才不會被甩在後面），只有左右平滑跟過去
  const k = camSnap ? 1 : 1 - Math.exp(-9 * dt); camSnap = false;
  camX = camX == null || k === 1 ? me.x : camX + (me.x - camX) * k;
  wpos(me.dist - back, camX * 0.82, 0, eye); eye.y = CAM_UP;
  wpos(me.dist + ahead, camX * 0.7, 0, look); look.y = 0.55;
  camera.position.copy(eye);
  const pk = Math.exp(-punchT * 14) * Math.cos(punchT * 34);
  const side = new THREE.Vector3().subVectors(look, eye).cross(camera.up).normalize();
  camera.position.addScaledVector(side, punchX * pk * 0.012);
  camera.position.y += punchY * pk * 0.01;
  if (shake > 0) { camera.position.x += rnd(-1, 1) * shake * 0.25; camera.position.y += rnd(-1, 1) * shake * 0.25; }
  camera.lookAt(look);
  camera.fov = 60 + (CAMD - camD) * 260 - zoomP * 300; camera.updateProjectionMatrix();
}

/* ---------- 把 3D 位置換成介面座標（給對話泡泡、傷害數字、名字血條用） ---------- */
const ptmp = new THREE.Vector3();
function toHud(p3) { ptmp.copy(p3).project(camera); if (ptmp.z > 1 || ptmp.z < -1) return null; return { x: (ptmp.x + 1) / 2 * W, y: (1 - ptmp.y) / 2 * H }; }
function projectRunners() {
  for (const r of S.R) {
    r._sx = null; const v = r._v; if (!v || !v.top) continue;
    const d = v.top.distanceTo(camera.position); if (d > 70) continue;
    const a = toHud(v.top); if (!a) continue;
    const b = toHud(vtmp.copy(v.top).setY(v.top.y + 1)); if (!b) continue;
    r._sx = a.x; r._sy = a.y; r._sc = (a.y - b.y) * UNIT * KM * r.scale; r._dist = d;
  }
}
function bubble(t, x, y, mine) {
  g.font = '16px ' + FONT; const w = g.measureText(t).width + 22, h = 30;
  x = clamp(x, w / 2 + 6, W - w / 2 - 6);
  g.fillStyle = mine ? '#fffbe0' : '#fff'; g.strokeStyle = OUT; g.lineWidth = 3;
  g.beginPath(); g.roundRect(x - w / 2, y - h, w, h, 12); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x - 8, y - 2); g.lineTo(x, y + 10); g.lineTo(x + 8, y - 2); g.fill();
  g.fillStyle = OUT; g.textAlign = 'center'; g.fillText(t, x, y - 9);
}
// 2D 版「選擇角色現在要播哪個動作、第幾格」（看板用）
function poseOf(r) {
  if (r.ko) return r.ko.h > 0 ? ['air', Math.floor((r.ko.airT || 0) * 8)] : ['down', 0];
  if (r.sp) return ['super', Math.floor(r.sp.t * 8)];
  if (r.atkT > 0) return ['atk', Math.floor((1 - r.atkT / ATK_T) * 4)];
  if (r.hitT > 0 || r.stun > 0 || r.trip > 0) return ['hurt', 0];
  return ['run', Math.floor(r.anim)];
}
// 介面上畫在人身上的東西：怪人血條、對話泡泡、揮擊弧線、字卡、傷害數字
function drawWorldOverlay() {
  for (const r of S.R) {
    if (r._sx == null) continue;
    if ((r.type === 'kaijin' || r.type === 'boss') && !r.ko && r._dist < 40) {
      const bw = 110, bx = r._sx - bw / 2, by = r._sy - 22;
      g.fillStyle = OUT; g.fillRect(bx - 2, by - 2, bw + 4, 12); g.fillStyle = '#3a2f3f'; g.fillRect(bx, by, bw, 8);
      g.fillStyle = r.type === 'boss' ? '#ff1744' : '#ff9100'; g.fillRect(bx, by, bw * clamp(r.hp / r.hpMax, 0, 1), 8);
      txt(r.name, r._sx, by - 6, 14, r.type === 'boss' ? '#ffccbc' : '#fff', 'center', 4);
    }
    if (r.say && r._dist < 34) bubble(r.say.t, r._sx, r._sy - (r.type === 'kaijin' || r.type === 'boss' ? 44 : 10), r.isPlayer);
  }
  for (const f of S.fx) {
    if (f.k === 'swoosh') {
      const o = f.owner; if (o._sx == null) continue;
      const pr = f.t / f.life, sc = Math.max(0.15, o._sc || .5), Rr = (f.small ? 90 : 150) * sc * 1.6;
      g.save(); g.globalAlpha = 1 - pr; g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, 14 * sc); g.lineCap = 'round';
      const cy = o._sy + (f.small ? 60 : 110) * sc * 1.6, a0 = f.side > 0 ? -2.4 : -.7, a1 = f.side > 0 ? -.2 + pr * .3 : -2.9 - pr * .3;
      g.beginPath(); g.arc(o._sx, cy, Rr, Math.min(a0, a1), Math.max(a0, a1)); g.stroke(); g.restore();
    } else if (f.k === 'tag' || f.k === 'zzz') {
      const p = toHud(wpos(f.z, f.x, f.y || 0)); if (!p) continue; const pr = f.t / f.life;
      if (f.k === 'tag') txt(f.txt, p.x, p.y - pr * 40, 28, f.col, 'center', 6);
      else { g.save(); g.globalAlpha = 1 - pr; txt('Z', p.x, p.y - pr * 30, 26, '#b39ddb', 'center', 4); g.restore(); }
    }
  }
  for (const n of S.nums) {
    const r = n.r; if (r._sx == null) continue;
    const pr = n.t / .9;
    g.save(); g.globalAlpha = pr < .7 ? 1 : (1 - pr) / .3;
    txt(n.txt, r._sx + (n.big ? 0 : 20), r._sy - 10 - pr * 50, n.big ? 32 : 24, n.col, 'center', 5); g.restore();
  }
}
// 右上角的小地圖（3D 版加的）：操場的形狀和大家的位置
function drawMiniMap() {
  if (!S || S.demo) return;
  const w = 188, h = 92, x0 = W - w - 10, y0 = 10, sc = Math.min((w - 16) / (TL + 2 * TR + 2 * RW), (h - 16) / (2 * TR + 2 * RW));
  g.fillStyle = 'rgba(253,246,227,.82)'; g.strokeStyle = UI.ink; g.lineWidth = 3; rr(x0, y0, w, h, 10); g.fill(); g.stroke();
  g.strokeStyle = '#c9564a'; g.lineWidth = Math.max(3, RW * sc); g.beginPath();
  for (let s = 0; s <= PER; s += 6) { const p = tpos(s, RW / 2, 0); const X = x0 + w / 2 + p.x * sc, Y = y0 + h / 2 + p.z * sc; s ? g.lineTo(X, Y) : g.moveTo(X, Y); }
  g.closePath(); g.stroke();
  for (const r of S.R) {
    if (r.type === 'minion') continue;
    const p = wpos(r.dist, r.x, 0); const X = x0 + w / 2 + p.x * sc, Y = y0 + h / 2 + p.z * sc;
    g.fillStyle = r.isPlayer ? '#fff' : r.col; g.beginPath(); g.arc(X, Y, r.isPlayer ? 4.5 : r.type === 'boss' ? 4 : 3, 0, 7); g.fill();
    if (r.isPlayer || r.type === 'boss' || r.type === 'kaijin') { g.strokeStyle = UI.ink; g.lineWidth = 1.5; g.stroke(); }
  }
}
let perfOn = false, fpsAcc = 0, fpsN = 0, fpsVal = 0;
function render(dt) {
  if (S !== viewsOf) { dropViews(); projViews.clear(); fxViews.clear(); proj3d.clear(); waves.clear(); cutin = null; viewsOf = S; camSnap = true; }
  for (const r of S.R) updateRunnerView(r, dt);
  for (const ob of OBS) updateObsView(ob);
  updateProjFx(); updateProj3D(); updateWaves(); updateSpecialViews(dt);
  updateCamera(dt);
  effect.render(scene, camera);
  // 介面層
  g.setTransform(HS * DPR, 0, 0, HS * DPR, 0, 0); g.clearRect(0, 0, W, H);
  projectRunners();
  drawWorldOverlay();
  if (flash > 0) { g.fillStyle = 'rgba(255,240,250,' + Math.min(.6, flash * 2) + ')'; g.fillRect(0, 0, W, H); }
  if (!S.demo) { drawCutin(dt); drawHUD(); drawMiniMap(); drawTutorial(); }
  fpsAcc += dt; fpsN++; if (fpsAcc > .5) { fpsVal = fpsN / fpsAcc; fpsAcc = fpsN = 0; }
  if (perfOn) { const i = renderer.info.render; g.font = '12px monospace'; g.fillStyle = '#000a'; g.fillRect(W - 250, H - 22, 240, 18); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`${fpsVal.toFixed(0)} fps · ${i.calls} 次繪製 · ${(i.triangles / 1000).toFixed(0)}k 面`, W - 244, H - 9); }
}
