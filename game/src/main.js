/* ============================================================
   竹仁跑跑 3D（第一階段試玩）
   用 three.js 即時算 3D：真的 400 公尺橢圓操場、背後跟拍鏡頭、
   阿仁（Blender 製作的 glb）跑步與竹竿普攻、把對手打飛。
   ------------------------------------------------------------
   第 1 章：常數與共用工具
   第 2 章：操場的形狀（沿跑道的距離 s、離內圈的距離 d → 世界座標）
   第 3 章：場景（跑道、草地、校舍、竹林、樹、看台、彩旗、天空）
   第 4 章：卡通材質與描邊
   第 5 章：載入角色、換隊伍顏色、動作（跑步／上半身普攻）
   第 6 章：跑者（玩家與電腦對手）：移動、普攻、被打飛
   第 7 章：鏡頭
   第 8 章：操作（鍵盤、手機搖桿與按鈕、橫式提示）
   第 9 章：畫面資訊（圈數、時間、名次、小地圖、效能）
   第 10 章：遊戲流程（開始、倒數、比賽、終點）
   第 11 章：主迴圈
   ============================================================ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ============================================================
   第 1 章：常數與共用工具
   ============================================================ */
const LAPS = 3;                    // 跑三圈
const SPEED = 6.5;                 // 一般速度（公尺／秒）
const SPRINT = 9.0;                // 衝刺速度
const SLOW = 4.2;                  // 放慢
const SIDE_SPEED = 4.5;            // 左右移動速度
const OUTLINE = [0.165, 0.04, 0.024];  // 描邊顏色 #2A0A06
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));   // 平滑追上
const rand = (a, b) => a + Math.random() * (b - a);

/* ============================================================
   第 2 章：操場的形狀
   400 公尺標準跑道：兩段直道 84.4 公尺、兩段半徑 36.8 公尺的彎道，逆時針跑（往左彎）
   s：沿著內圈走了幾公尺；d：離內圈多遠（0～7.3，共 6 條跑道，每條 1.22 公尺）
   2D 平面 (x, y) 對應到 three 的 (x, 高度, -y)
   ============================================================ */
const L = 84.4, R = 36.8, LANE = 1.22, NL = 6, W = LANE * NL;
const PER = 2 * L + 2 * Math.PI * R;
const D_MIN = 0.35, D_MAX = W - 0.35;

function frame(s) {
  s = ((s % PER) + PER) % PER;
  if (s < L) return { x: -L / 2 + s, y: -R, tx: 1, ty: 0, nx: 0, ny: -1 };
  s -= L; const arc = Math.PI * R;
  if (s < arc) { const a = -Math.PI / 2 + s / R; return { x: L / 2 + R * Math.cos(a), y: R * Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), nx: Math.cos(a), ny: Math.sin(a) }; }
  s -= arc;
  if (s < L) return { x: L / 2 - s, y: R, tx: -1, ty: 0, nx: 0, ny: 1 };
  s -= L; const a = Math.PI / 2 + s / R;
  return { x: -L / 2 + R * Math.cos(a), y: R * Math.sin(a), tx: -Math.sin(a), ty: Math.cos(a), nx: Math.cos(a), ny: Math.sin(a) };
}
/** 跑道上 (s, d, 高度 h) 的世界座標 */
function trackPos(s, d, h = 0, out = new THREE.Vector3()) {
  const f = frame(s); return out.set(f.x + f.nx * d, h, -(f.y + f.ny * d));
}
/** 跑道在 s 的前進方向角（給角色轉向用；模型正面朝 +Z） */
function heading(s) { const f = frame(s); return Math.atan2(f.tx, -f.ty); }

/* ============================================================
   第 3 章：場景
   ============================================================ */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const SKY = new THREE.Color('#9fd8f7');
scene.background = SKY; scene.fog = new THREE.Fog(SKY, 70, 230);
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 400);
scene.add(new THREE.HemisphereLight('#ffffff', '#7fae5a', 1.6));
const sun = new THREE.DirectionalLight('#fff6e6', 2.2); sun.position.set(-40, 80, 30); scene.add(sun);

// 3 階明暗的漸層貼圖（卡通著色用）
const gradientMap = (() => {
  const t = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const mats = {};
/** 卡通材質（同顏色共用一個） */
function toon(hex, outline = true) {
  const k = hex + outline;
  if (!mats[k]) {
    mats[k] = new THREE.MeshToonMaterial({ color: hex, gradientMap });
    mats[k].userData.outlineParameters = outline ? { thickness: 0.0035, color: OUTLINE } : { visible: false };
  }
  return mats[k];
}

/** 沿著跑道做一條帶子：d0～d1 是寬度範圍，h 是離地高度 */
function ribbon(d0, d1, h, step = 1, s0 = 0, s1 = PER) {
  const pos = [], idx = []; const a = new THREE.Vector3(), b = new THREE.Vector3();
  const n = Math.ceil((s1 - s0) / step);
  for (let i = 0; i <= n; i++) {
    const s = s0 + Math.min(s1 - s0, i * step);
    trackPos(s, d0, h, a); trackPos(s, d1, h, b);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function buildWorld() {
  // 地面（外圍草地）與內場草地
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), toon('#7cc152', false));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; scene.add(ground);
  const inner = []; for (let s = 0; s < PER; s += 2) { const p = trackPos(s, -0.4); inner.push(new THREE.Vector2(p.x, -p.z)); }
  const field = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(inner)), toon('#5fae45', false));
  field.rotation.x = -Math.PI / 2; field.position.y = -0.015; scene.add(field);
  // 跑道、分道線、內外路緣
  scene.add(new THREE.Mesh(ribbon(-0.4, W + 0.4, 0), toon('#c8553d', false)));
  const lines = []; for (let k = 0; k <= NL; k++) lines.push(ribbon(k * LANE - 0.04, k * LANE + 0.04, 0.012, 1));
  scene.add(new THREE.Mesh(mergeGeometries(lines), toon('#f6f1e7', false)));
  scene.add(new THREE.Mesh(mergeGeometries([ribbon(-0.75, -0.4, 0.04), ribbon(W + 0.4, W + 0.75, 0.04)]), toon('#eceae4', false)));
  // 起終點線（黑白格）
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8; const c = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#222' : '#fff'; c.fillRect(i * 4, j * 4, 4, 4); }
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  const fin = new THREE.Mesh(ribbon(-0.4, W + 0.4, 0.016, 0.6, 0, 0.6), new THREE.MeshBasicMaterial({ map: tex }));
  fin.material.userData.outlineParameters = { visible: false };
  const uv = []; for (let i = 0; i <= 1; i++) uv.push(0, i, 1, i); fin.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  scene.add(fin);

  const P2 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
  // 校舍：北側長條三層樓（米白牆、綠屋頂、藍窗），兩棟
  const walls = [], roofs = [], wins = [];
  for (const [cx, w] of [[-30, 70], [45, 50]]) {
    const y = R + W + 26, h = 11, dpt = 10;
    const g = new THREE.BoxGeometry(w, h, dpt); g.translate(cx, h / 2, -y); walls.push(g);
    const r = new THREE.BoxGeometry(w + 2, 1.2, dpt + 2); r.translate(cx, h + 0.6, -y); roofs.push(r);
    for (let fl = 0; fl < 3; fl++) for (let i = 0; i < Math.floor(w / 4); i++) {
      const q = new THREE.BoxGeometry(2.2, 1.6, 0.2); q.translate(cx - w / 2 + 2 + i * 4, 2 + fl * 3.4, -y + dpt / 2 + 0.05); wins.push(q);
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(walls), toon('#f3ead2')));
  scene.add(new THREE.Mesh(mergeGeometries(roofs), toon('#3f9b5b')));
  scene.add(new THREE.Mesh(mergeGeometries(wins), toon('#6fb7e6', false)));
  // 司令台：南側直道外面
  const stage = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 6), toon('#e8d9b5')); stage.position.copy(P2(0, -R - W - 10, 1.5)); scene.add(stage);
  const stRoof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 8), toon('#c0392b')); stRoof.position.copy(P2(0, -R - W - 10, 6)); scene.add(stRoof);
  // 看台：南側兩段階梯
  const steps = [];
  for (const cx of [-28, 28]) for (let k = 0; k < 4; k++) {
    const g = new THREE.BoxGeometry(30, 0.6 + k * 0.6, 1.4); g.translate(cx, (0.6 + k * 0.6) / 2, R + W + 4 + k * 1.4); steps.push(g);
  }
  scene.add(new THREE.Mesh(mergeGeometries(steps), toon('#9aa3ad')));
  // 樹與竹林（同一種東西用 InstancedMesh 一次畫完）
  const treeSpots = [], bambooSpots = [];
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2, rx = L / 2 + R + W + 22 + (i % 3) * 5, ry = R + W + 18 + (i % 2) * 6;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    if (y > R + 12 && Math.abs(x) < 75) continue;          // 校舍前面不種
    if (Math.abs(x) > L / 2 + R) bambooSpots.push(P2(x, y)); else treeSpots.push(P2(x, y));
  }
  const inst = (geo, mat, spots, sc = () => 1) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length); const o = new THREE.Object3D();
    spots.forEach((p, i) => { o.position.copy(p); o.rotation.y = i * 1.7; o.scale.setScalar(sc(i)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    scene.add(m);
  };
  const trunk = new THREE.CylinderGeometry(0.35, 0.5, 4, 7); trunk.translate(0, 2, 0);
  const crown = new THREE.IcosahedronGeometry(3.2, 0); crown.translate(0, 6, 0);
  inst(trunk, toon('#8a5a2e'), treeSpots, i => 0.9 + (i % 3) * 0.15);
  inst(crown, toon('#4f9a2c'), treeSpots, i => 0.9 + (i % 3) * 0.15);
  const culm = new THREE.CylinderGeometry(0.12, 0.15, 11, 6); culm.translate(0, 5.5, 0);
  const tuft = new THREE.ConeGeometry(1.6, 5, 6); tuft.translate(0, 10, 0);
  const bspots = []; bambooSpots.forEach(p => { for (let k = 0; k < 4; k++) bspots.push(p.clone().add(new THREE.Vector3(Math.cos(k * 1.6) * 1.4, 0, Math.sin(k * 1.6) * 1.4))); });
  inst(culm, toon('#7fae35'), bspots, i => 0.8 + (i % 4) * 0.12);
  inst(tuft, toon('#5c9a2a'), bspots, i => 0.8 + (i % 4) * 0.12);
  // 三角彩旗：沿著南側看台上方
  const flagGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.35, 0, 0), new THREE.Vector3(0.35, 0, 0), new THREE.Vector3(0, -0.8, 0)]);
  flagGeo.computeVertexNormals();
  const colors = ['#e53935', '#f5d000', '#1e88e5', '#43a047'];
  colors.forEach((cHex, ci) => {
    const spots = []; for (let i = ci; i < 70; i += 4) spots.push(P2(-42 + i * 1.2, -(R + W + 9), 4.6 - 0.4 * Math.sin(i / 69 * Math.PI)));
    const m = new THREE.MeshToonMaterial({ color: cHex, gradientMap, side: THREE.DoubleSide }); m.userData.outlineParameters = { visible: false };
    inst(flagGeo, m, spots);
  });
}

/* ============================================================
   第 4 章：描邊（OutlineEffect：把每個物件往外撐大一點、只畫背面、塗深咖啡色）
   ============================================================ */
const effect = new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: OUTLINE, defaultAlpha: 1 });

/* ============================================================
   第 5 章：載入角色、換隊伍顏色、動作
   ============================================================ */
const TEAM = { arin: '#1fb5b5', ajie: '#e53935', xiaoqing: '#1e88e5', panghu: '#43a047', yuanyuan: '#fb8c00', xiaozhu: '#f5d000' };
const NAMES = { arin: '阿仁', ajie: '阿傑', xiaoqing: '小晴', panghu: '胖虎', yuanyuan: '圓圓', xiaozhu: '小竹' };
// 上半身骨頭（glb 載入後名稱的「.」會被拿掉）：普攻只動這些，腳繼續跑
const UPPER = new Set(['spine', 'chest', 'neck', 'head', 'upperarmL', 'forearmL', 'handL', 'upperarmR', 'forearmR', 'handR']);
let BASE = null;   // 載入的原始角色

async function loadCharacter() {
  const gltf = await new GLTFLoader().loadAsync('assets/arin.glb', e => {
    if (e.total) $('ldFill').style.width = (e.loaded / e.total * 100).toFixed(0) + '%';
  });
  const clips = Object.fromEntries(gltf.animations.map(c => [c.name, c]));
  clips.runLower = new THREE.AnimationClip('runLower', clips.run.duration,
    clips.run.tracks.filter(t => !UPPER.has(t.name.split('.')[0])));
  BASE = { scene: gltf.scene, clips };
}

/** 複製一個角色；team 不是阿仁時，把湖水綠（袖子、領口、頭帶）換成隊伍色 */
function makeModel(team) {
  const root = cloneSkinned(BASE.scene); let body = null, pole = null, face = null;
  const teal = new THREE.Color(TEAM.arin);              // 頂點色是線性值
  const to = new THREE.Color(TEAM[team]);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    if (o.name.startsWith('Pole')) pole = o; else if (o.name.startsWith('FaceMask')) face = o; else body = o;
    if (o === face) {          // 臉：Codex 畫的五官貼圖，不描邊（不然臉上會有一圈框）
      o.material = new THREE.MeshToonMaterial({ map: o.material.map, gradientMap });
      o.material.userData.outlineParameters = { visible: false };
      return;
    }
    o.material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
    o.material.userData.outlineParameters = { thickness: 0.0045, color: OUTLINE };
    if (team !== 'arin' && o === body) {
      o.geometry = o.geometry.clone();
      const col = o.geometry.getAttribute('color'); const c = new THREE.Color();
      for (let i = 0; i < col.count; i++) {
        c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
        if (Math.abs(c.r - teal.r) < 0.004 && Math.abs(c.g - teal.g) < 0.006 && Math.abs(c.b - teal.b) < 0.006) col.setXYZ(i, to.r, to.g, to.b);
      }
      col.needsUpdate = true;
    }
  });
  if (pole) pole.visible = false;
  const wrap = new THREE.Group(); wrap.add(root); scene.add(wrap);
  const mixer = new THREE.AnimationMixer(root);
  const act = {}; for (const k of ['run', 'runLower', 'attack', 'idle']) act[k] = mixer.clipAction(BASE.clips[k]);
  act.attack.setLoop(THREE.LoopOnce, 1); act.attack.clampWhenFinished = true;
  act.run.play(); act.runLower.play(); act.runLower.setEffectiveWeight(0);
  return { wrap, root, mixer, act, pole };
}

/* ============================================================
   第 6 章：跑者
   ============================================================ */
const runners = [];
function addRunner(team, isPlayer, d, s0) {
  const m = makeModel(team);
  const r = {
    team, name: NAMES[team], isPlayer, s: s0, d, h: 0, speed: 0, ...m,
    base: isPlayer ? SPEED : rand(6.0, 6.75), lane: d, laneT: rand(1, 4),
    atk: 0, atkSide: 1, hitDone: false,           // 普攻計時
    fly: null, down: 0, safe: 0, finished: 0,     // 被打飛、倒地、無敵、終點時間
  };
  runners.push(r); return r;
}

/** 開始普攻：side = 1 往右（外圈方向）、-1 往左（內圈方向） */
function attack(r, side) {
  if (r.atk > 0 || r.fly || r.down > 0) return;
  r.atk = BASE.clips.attack.duration; r.atkSide = side; r.hitDone = false;
  r.root.scale.x = side;                     // 左打：整個角色左右鏡像
  r.pole.visible = true;
  const a = r.act;
  a.attack.reset().setEffectiveWeight(1).play();
  a.run.setEffectiveWeight(0); a.runLower.setEffectiveWeight(1);
  sfx('swing');
}

/** 打飛：往被打的方向、往上、還在空中翻轉 */
function launch(v, side, power = 1) {
  if (v.fly || v.safe > 0 || v.finished) return;
  v.fly = { vs: 3 + v.speed * 0.6, vd: side * 5 * power, vy: 6.5 * power, spin: rand(8, 13) * (Math.random() < 0.5 ? -1 : 1) };
  v.atk = 0; v.pole.visible = false; v.root.scale.x = 1;
  sfx('smack'); shake = 0.35; hitStop = 0.06;
}

function updateRunner(r, dt, input) {
  r.safe = Math.max(0, r.safe - dt);
  // --- 被打飛：拋物線＋翻轉，撞到別人也一起飛（保齡球） ---
  if (r.fly) {
    const f = r.fly; r.s += f.vs * dt; r.d = clamp(r.d + f.vd * dt, -6, W + 6); r.h += f.vy * dt; f.vy -= 22 * dt;
    r.root.rotation.x += f.spin * dt;
    for (const o of runners) if (o !== r && !o.fly && Math.abs(o.s - r.s) < 0.9 && Math.abs(o.d - r.d) < 0.9 && r.h < 1.4) launch(o, Math.sign(f.vd) || 1, 0.7);
    if (r.h <= 0 && f.vy < 0) { r.h = 0; r.fly = null; r.down = 1.0; r.root.rotation.x = -Math.PI / 2; }
    r.speed = 0; return;
  }
  if (r.down > 0) {                       // 倒地：躺著，時間到爬起來
    r.down -= dt; r.speed = 0;
    if (r.down <= 0) { r.root.rotation.x = 0; r.safe = 1.5; r.d = clamp(r.d, D_MIN, D_MAX); }
    return;
  }
  // --- 跑步：速度、左右移動 ---
  const target = r.finished ? 2 : (input.up ? SPRINT : input.down ? SLOW : r.base);
  r.speed = damp(r.speed, target, 3, dt);
  r.s += r.speed * dt;
  r.d = clamp(r.d + input.x * SIDE_SPEED * dt, D_MIN, D_MAX);
  // --- 普攻：揮到一半時判定打中誰 ---
  if (r.atk > 0) {
    r.atk -= dt; const t = BASE.clips.attack.duration - r.atk;
    if (!r.hitDone && t > 0.17) {
      r.hitDone = true;
      for (const o of runners) if (o !== r && !o.fly) {
        const ds = o.s - r.s, dd = (o.d - r.d) * r.atkSide;
        if (ds > -0.8 && ds < 2.4 && dd > -0.3 && dd < 2.6) launch(o, r.atkSide);
      }
    }
    if (r.atk <= 0) {
      r.atk = 0; r.pole.visible = false; r.root.scale.x = 1;
      r.act.attack.fadeOut(0.12); r.act.run.setEffectiveWeight(1); r.act.runLower.setEffectiveWeight(0);
    }
  }
}

/** 電腦對手：偶爾換跑道、偶爾衝刺 */
function aiInput(r, dt) {
  r.laneT -= dt;
  if (r.laneT <= 0) { r.laneT = rand(2, 5); r.lane = clamp(r.lane + rand(-2.5, 2.5), D_MIN, D_MAX); }
  const x = clamp((r.lane - r.d) * 1.5, -1, 1);
  return { x, up: Math.sin(clock * 0.37 + r.base * 9) > 0.8, down: false };
}

function placeRunner(r, dt) {
  trackPos(r.s, r.d, r.h, r.wrap.position);
  r.wrap.rotation.y = heading(r.s) + (r.fly || r.down > 0 ? 0 : -r.speed * 0 + (r.lastX || 0) * 0.25);
  const ts = r.speed / SPEED;
  r.act.run.timeScale = r.act.runLower.timeScale = Math.max(0.3, ts);
  r.mixer.update(r.fly || r.down > 0 ? 0 : dt);
}

/* ============================================================
   第 7 章：鏡頭（在玩家背後斜上方，轉彎時跟著跑道轉）
   ============================================================ */
let shake = 0, hitStop = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
function updateCamera(dt, snap = false) {
  const p = player; const sprinting = p.speed > SPEED + 0.8;
  const back = sprinting ? 4.3 : 3.7, up = sprinting ? 2.0 : 2.2;
  const want = trackPos(p.s - back, p.d * 0.85 + 0.15, up, tmp.set(0, 0, 0)).clone();
  const look = trackPos(p.s + 5, p.d * 0.9, 0.7);
  if (snap) { camPos.copy(want); camLook.copy(look); }
  camPos.x = damp(camPos.x, want.x, 6, dt); camPos.y = damp(camPos.y, want.y, 6, dt); camPos.z = damp(camPos.z, want.z, 6, dt);
  camLook.x = damp(camLook.x, look.x, 8, dt); camLook.y = damp(camLook.y, look.y, 8, dt); camLook.z = damp(camLook.z, look.z, 8, dt);
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.x += rand(-1, 1) * shake * 0.15; camera.position.y += rand(-1, 1) * shake * 0.15; shake = Math.max(0, shake - dt); }
  camera.lookAt(camLook);
  camera.fov = damp(camera.fov, sprinting ? 62 : 55, 4, dt); camera.updateProjectionMatrix();
}

/* ============================================================
   第 8 章：操作
   鍵盤：←→／AD 左右移動、↑／W 衝刺、↓／S 放慢、Z 左打、C 右打
   手機（橫式）：左半邊任一處按住拖動＝搖桿；右下按鈕：左打、右打、衝刺
   ============================================================ */
const keys = {}; const joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 }; const btn = { up: false };
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state === 'race') { if (e.code === 'KeyZ') attack(player, -1); if (e.code === 'KeyC') attack(player, 1); }
  if (e.code === 'KeyF') $('perf').classList.toggle('on');
  if ((e.code === 'Enter' || e.code === 'Space') && (state === 'title' || state === 'result')) start();
});
addEventListener('keyup', e => { keys[e.code] = false; });
function playerInput() {
  let x = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  if (joy.id !== null) x = joy.x;
  player.lastX = x;
  return { x, up: keys.ArrowUp || keys.KeyW || btn.up || joy.y < -0.55, down: keys.ArrowDown || keys.KeyS || joy.y > 0.6 };
}
const pad = $('joyZone'), knob = $('knob'), base = $('joyBase');
pad.addEventListener('pointerdown', e => {
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; pad.setPointerCapture(e.pointerId);
  base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px'; base.classList.add('on'); knob.style.transform = '';
});
pad.addEventListener('pointermove', e => {
  if (e.pointerId !== joy.id) return;
  const R0 = 56, dx = e.clientX - joy.ox, dy = e.clientY - joy.oy, len = Math.hypot(dx, dy), k = len > R0 ? R0 / len : 1;
  joy.x = clamp(dx / R0, -1, 1); joy.y = clamp(dy / R0, -1, 1);
  knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
});
const joyEnd = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; base.classList.remove('on'); };
pad.addEventListener('pointerup', joyEnd); pad.addEventListener('pointercancel', joyEnd);
for (const [id, fn] of [['bL', () => attack(player, -1)], ['bR', () => attack(player, 1)]]) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'race') fn(); });
}
$('bUp').addEventListener('pointerdown', e => { e.preventDefault(); btn.up = true; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('bUp').addEventListener(ev, () => { btn.up = false; });

// 手機拿直的：提示轉橫並暫停
const isTouch = matchMedia('(pointer: coarse)').matches;
function checkOrientation() {
  const portrait = isTouch && innerHeight > innerWidth;
  $('rotate').classList.toggle('on', portrait); paused = portrait;
}
/** 按「開始」時：手機嘗試全螢幕並鎖橫向（Android 可以；iPhone Safari 不支援就略過） */
async function goLandscape() {
  if (!isTouch) return;
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (_) {}
  try { await screen.orientation.lock('landscape'); } catch (_) {}
}

/* ============================================================
   第 9 章：畫面資訊
   ============================================================ */
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const mini = $('mini').getContext('2d');
function drawMini() {
  const c = mini, w = c.canvas.width, h = c.canvas.height, sc = w / (L + 2 * R + 2 * W + 6);
  c.clearRect(0, 0, w, h);
  c.lineWidth = W * sc + 2; c.strokeStyle = 'rgba(200,85,61,.85)'; c.beginPath();
  for (let s = 0; s <= PER; s += 4) { const p = trackPos(s, W / 2); const X = w / 2 + p.x * sc, Y = h / 2 + p.z * sc; s ? c.lineTo(X, Y) : c.moveTo(X, Y); }
  c.closePath(); c.stroke();
  for (const r of runners) {
    const p = trackPos(r.s, r.d); c.fillStyle = r.isPlayer ? '#fff' : TEAM[r.team];
    c.beginPath(); c.arc(w / 2 + p.x * sc, h / 2 + p.z * sc, r.isPlayer ? 4.5 : 3.2, 0, 7); c.fill();
    if (r.isPlayer) { c.strokeStyle = '#2a0a06'; c.lineWidth = 1.5; c.stroke(); }
  }
}
function rankOf(r) { return 1 + runners.filter(o => o !== r && (o.finished ? (!r.finished || o.finished < r.finished) : (!r.finished && o.s > r.s))).length; }
let fpsAcc = 0, fpsN = 0, fps = 0;
function updateHud(dt) {
  const lap = Math.min(LAPS, Math.floor(player.s / PER) + 1);
  $('lap').textContent = `第 ${lap} / ${LAPS} 圈`;
  $('time').textContent = fmt(raceT);
  $('rank').textContent = `第 ${rankOf(player)} 名`;
  $('spd').style.width = clamp(player.speed / SPRINT * 100, 0, 100) + '%';
  drawMini();
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) {
    fps = fpsN / fpsAcc; fpsAcc = fpsN = 0;
    const i = renderer.info.render; $('perf').textContent = `${fps.toFixed(0)} fps · ${i.calls} 次繪製 · ${(i.triangles / 1000).toFixed(0)}k 三角面`;
  }
}

/* ============================================================
   第 10 章：遊戲流程
   ============================================================ */
let state = 'loading', paused = false, raceT = 0, countT = 0, clock = 0, player = null;
function setupRace() {
  for (const r of runners) scene.remove(r.wrap); runners.length = 0;
  // 六個人在起跑線排成一排：玩家在第 3 道，對手在其他跑道
  player = addRunner('arin', true, 2.5 * LANE, 0);
  ['ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'xiaozhu'].forEach((t, i) => {
    const lane = [0, 1, 3, 4, 5][i]; addRunner(t, false, (lane + 0.5) * LANE, 0);
  });
  for (const r of runners) { r.speed = 0; placeRunner(r, 0); }
  raceT = 0; updateCamera(0, true);
}
function start() {
  goLandscape();
  setupRace(); $('title').classList.remove('on'); $('result').classList.remove('on'); $('hud').classList.add('on');
  if (isTouch) $('ctl').classList.add('on');
  state = 'count'; countT = 3.99; sfx('beep');
}
function finishRace() {
  state = 'result'; player.finished = raceT;
  $('resTitle').textContent = `終點！第 ${rankOf(player)} 名`;
  $('resTime').textContent = `時間 ${fmt(raceT)}`;
  $('hud').classList.remove('on'); $('ctl').classList.remove('on');
  $('result').classList.add('on'); sfx('finish');
}
$('bStart').onclick = start; $('bAgain').onclick = start;

/* 簡單音效（WebAudio 合成；第一階段只放幾個） */
let ac = null;
function sfx(kind) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.connect(g); g.connect(ac.destination);
    const P = { beep: [660, 660, .12, 'square', .15], go: [990, 990, .3, 'square', .18], swing: [500, 160, .14, 'sawtooth', .08],
      smack: [220, 60, .22, 'square', .25], finish: [523, 1046, .5, 'triangle', .2] }[kind];
    o.type = P[3]; o.frequency.setValueAtTime(P[0], t); o.frequency.exponentialRampToValueAtTime(P[1], t + P[2]);
    g.gain.setValueAtTime(P[4], t); g.gain.exponentialRampToValueAtTime(0.0001, t + P[2]);
    o.start(t); o.stop(t + P[2] + 0.02);
  } catch (_) {}
}

/* ============================================================
   第 11 章：主迴圈
   ============================================================ */
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); checkOrientation();
}
addEventListener('resize', resize);
let last = performance.now();
function step(dt) {
  clock += dt;
  if (state === 'count') {
    const before = Math.ceil(countT); countT -= dt; const n = Math.ceil(countT);
    $('count').textContent = n > 0 ? n : 'GO!'; $('count').classList.add('on');
    if (n !== before) sfx(n > 0 ? 'beep' : 'go');
    if (countT <= -0.6) { state = 'race'; $('count').classList.remove('on'); }
    for (const r of runners) placeRunner(r, dt);
    updateCamera(dt); return;
  }
  if (state === 'race') {
    if (hitStop > 0) { hitStop -= dt; return; }
    raceT += dt;
    for (const r of runners) updateRunner(r, dt, r.isPlayer ? playerInput() : aiInput(r, dt));
    for (const r of runners) if (!r.finished && r.s >= LAPS * PER) r.finished = raceT;
    if (player.finished) finishRace();
  } else if (state === 'result' || state === 'title') {
    for (const r of runners) updateRunner(r, dt, r.isPlayer ? { x: 0 } : aiInput(r, dt));
  }
  for (const r of runners) placeRunner(r, dt);
  updateCamera(dt);
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) step(dt);
  effect.render(scene, camera);
  if (state !== 'loading' && state !== 'title') updateHud(dt);
}

// 啟動
buildWorld(); resize();
loadCharacter().then(() => {
  setupRace(); state = 'title';
  $('load').classList.remove('on'); $('title').classList.add('on');
  requestAnimationFrame(loop);
}).catch(e => { $('ldTip').textContent = '載入失敗：' + e.message; console.error(e); });

// 測試用：給自動化測試讀狀態、快轉
window.__zr = { get: () => ({ state, fps, s: player && player.s, lap: player && Math.floor(player.s / PER) + 1, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, flying: runners.filter(r => r.fly).length }),
  start, skip: m => { player.s += m; }, attack: side => attack(player, side), near: () => { const o = runners[1]; o.s = player.s + 1; o.d = player.d + 1.2; } };
