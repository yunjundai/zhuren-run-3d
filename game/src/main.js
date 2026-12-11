/* ============================================================
   竹仁跑跑 3D
   2D 版的遊戲規則、音效、介面整套搬過來（第 1～11、14、15 章），
   畫面改用 three.js 算 3D（第 12、13 章）。
   這個檔是 tools/assemble.py 組出來的；要改規則請改 2D 版再重新組裝，
   要改 3D 畫面請改 tools/part_view3d.js，頭尾在 part_head.js / part_foot.js。
   ============================================================ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ============================================================
   第 1 章：基本設定與小工具
   ============================================================ */
let W = 960; const H = 540, K = W / 2;            // 介面座標：高度固定 540，寬度跟著螢幕比例
const hudCv = document.getElementById('hud'), g = hudCv.getContext('2d');
let HS = 1, DPR = Math.min(devicePixelRatio || 1, 2);   // 介面縮放倍率、螢幕像素密度
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));   // 平滑追上
const FONT = '"GenYoGothic TW TTF Heavy","jf-openhuninn-2.0","PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
const OUT = '#2a0a06';                       // 卡通外框色

// 世界參數（假 3D 投影）
const SEG = 200;            // 每段跑道長度
const DD = 200;             // 往前畫幾段
const CAMD = 0.84;          // 鏡頭投影深度
const Y0 = 330;             // 地平線高度
const CAMH = 1180;          // 鏡頭高度
const PZ = 660;             // 主角在鏡頭前方多遠
const ROADW = 1000;         // 跑道半寬
const UNIT = 2.6;           // 圖片 1 像素 = 多少世界單位
const LAPS = 3;             // 圈數
const LANES = 6;            // 彩虹跑道數
const LANE_COL  = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
const LANE_COL2 = ['#cf3330', '#ee8100', '#f2c62f', '#3c963f', '#1b7bd0', '#7f20a0'];
const laneX = i => -1 + (2 * i + 1) / LANES;
let camD = CAMD;

/* ============================================================
   第 2 章：音效引擎（WebAudio 即時合成，不需要音檔）
   若在 AUDIO_FILES 列出名字並放入 assets/audio/<名字>.mp3，會改播 mp3
   ============================================================ */
const AUDIO_FILES = [];     // 例如 ['hit', 'ko', 'm_race']，放了真的錄音再加進來

const SND = (() => {
  let ac = null, master, sfxBus, musBus, noiseBuf, muted = false, live = 0;
  let curOut = null;          // 目前這個音效專用的音量節點（每個聲音各自一個，不會互相影響）
  const recent = {}, files = {};

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ac) {
      ac = new AC();
      master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.75; sfxBus.connect(master);
      musBus = ac.createGain(); musBus.gain.value = 0.28; musBus.connect(master);
      // 白噪音素材（打擊、揚塵、風聲用）
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      AUDIO_FILES.forEach(n => { const a = new Audio('assets/audio/' + n + '.mp3'); a.preload = 'auto'; a.oncanplaythrough = () => files[n] = a; });
    }
    if (ac.state === 'suspended') ac.resume();
  }
  const ok = () => ac && ac.state === 'running' && !muted;

  // 音量包絡：快速起音、指數衰減
  function env(gn, t, a, peak, d) {
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  // 單一音：f 起始頻率，f2 滑音到的頻率
  function tone(o) {
    const t = ac.currentTime + (o.at || 0), osc = ac.createOscillator(), gn = ac.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.slide || o.dur));
    if (o.vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f * 0.03; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + o.dur + 0.1); }
    env(gn, t, o.a || 0.005, o.vol || 0.3, o.dur);
    osc.connect(gn); gn.connect(o.out || curOut || sfxBus);
    osc.start(t); osc.stop(t + (o.a || 0.005) + o.dur + 0.05);
  }
  // 濾波噪音：f 濾波中心頻率，f2 掃到的頻率
  function noise(o) {
    const t = ac.currentTime + (o.at || 0), src = ac.createBufferSource(), fl = ac.createBiquadFilter(), gn = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 1;
    fl.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    env(gn, t, o.a || 0.003, o.vol || 0.3, o.dur);
    src.connect(fl); fl.connect(gn); gn.connect(o.out || curOut || sfxBus);
    src.start(t, Math.random()); src.stop(t + (o.a || 0.003) + o.dur + 0.05);
  }

  // 各種音效的合成配方（r：音高倍率）
  const LIB = {
    click:   r => tone({ f: 880 * r, f2: 1320 * r, dur: 0.06, vol: 0.18, type: 'square' }),
    beep:    r => tone({ f: 440 * r, dur: 0.28, vol: 0.22, type: 'square' }),
    go:      r => { tone({ f: 880 * r, dur: 0.8, vol: 0.22, type: 'square' }); tone({ f: 1760 * r, dur: 0.8, vol: 0.08, type: 'triangle' }); },
    gun:     r => { noise({ f: 1800, f2: 200, dur: 0.35, vol: 0.5, type: 'lowpass' }); tone({ f: 120, f2: 40, dur: 0.25, vol: 0.4, type: 'sine' }); },
    step:    r => noise({ f: 300 * r, dur: 0.04, vol: 0.06, type: 'lowpass' }),
    swing:   r => noise({ f: 600 * r, f2: 3500 * r, dur: 0.16, vol: 0.25, q: 2 }),
    whip:    r => { noise({ f: 2500 * r, f2: 6000 * r, dur: 0.1, vol: 0.25, q: 3 }); tone({ f: 1600 * r, f2: 3000 * r, dur: 0.05, vol: 0.08, type: 'sawtooth', at: 0.08 }); },
    smash:   r => { noise({ f: 3000 * r, f2: 800, dur: 0.12, vol: 0.2, q: 2 }); tone({ f: 900 * r, f2: 300 * r, dur: 0.12, vol: 0.15, type: 'triangle' }); },
    bump:    r => tone({ f: 160 * r, f2: 60, dur: 0.22, vol: 0.45, type: 'sine' }),
    throw:   r => noise({ f: 900 * r, f2: 2400 * r, dur: 0.14, vol: 0.18, q: 1.5 }),
    whistle: r => tone({ f: 2900 * r, dur: 0.35, vol: 0.12, type: 'sine', vib: 28 }),
    slap:    r => noise({ f: 2200 * r, dur: 0.06, vol: 0.2, q: 0.8 }),
    zzz:     r => tone({ f: 330 * r, f2: 220 * r, dur: 0.5, vol: 0.12, type: 'triangle', vib: 6 }),
    buzz:    r => tone({ f: 220 * r, f2: 440 * r, dur: 0.3, vol: 0.12, type: 'sawtooth', vib: 40 }),
    splash:  r => { noise({ f: 1400 * r, f2: 400, dur: 0.3, vol: 0.28, q: 0.7 }); noise({ f: 5000, dur: 0.15, vol: 0.08, type: 'highpass' }); },
    pew:     r => tone({ f: 1400 * r, f2: 300 * r, dur: 0.14, vol: 0.12, type: 'square' }),
    hit:     r => { noise({ f: 1500 * r, f2: 500, dur: 0.09, vol: 0.4, q: 0.8 }); tone({ f: 180 * r, f2: 80, dur: 0.1, vol: 0.35, type: 'sine' }); },
    heavy:   r => { noise({ f: 900 * r, f2: 200, dur: 0.18, vol: 0.5, q: 0.7 }); tone({ f: 120 * r, f2: 45, dur: 0.22, vol: 0.55, type: 'sine' }); },
    ko:      r => { noise({ f: 1200 * r, f2: 200, dur: 0.2, vol: 0.5, q: 0.6 }); tone({ f: 110, f2: 40, dur: 0.3, vol: 0.55, type: 'sine' }); tone({ f: 500 * r, f2: 1800 * r, dur: 0.35, vol: 0.12, type: 'triangle', at: 0.05 }); },
    bowl:    r => { tone({ f: 150 * r, f2: 70, dur: 0.12, vol: 0.4, type: 'sine' }); tone({ f: 140 * r, f2: 60, dur: 0.12, vol: 0.35, type: 'sine', at: 0.09 }); },
    trip:    r => { tone({ f: 600 * r, f2: 200 * r, dur: 0.25, vol: 0.15, type: 'triangle' }); noise({ f: 400, dur: 0.15, vol: 0.25, type: 'lowpass', at: 0.12 }); },
    wind:    r => noise({ f: 400 * r, f2: 1800 * r, dur: 0.45, vol: 0.16, q: 0.8, a: 0.08 }),
    ready:   r => [523, 659, 784, 1046].forEach((f, i) => tone({ f: f * r, dur: 0.12, vol: 0.14, type: 'square', at: i * 0.06 })),
    special: r => { tone({ f: 220 * r, f2: 880 * r, dur: 0.6, vol: 0.2, type: 'sawtooth' }); tone({ f: 330 * r, f2: 1320 * r, dur: 0.6, vol: 0.12, type: 'square' }); noise({ f: 500, f2: 4000, dur: 0.6, vol: 0.15 }); },
    shoot:   r => { noise({ f: 300 * r, f2: 1200 * r, dur: 0.15, vol: 0.3, type: 'lowpass' }); tone({ f: 200 * r, f2: 600 * r, dur: 0.12, vol: 0.18, type: 'triangle' }); },
    bolt:    r => { noise({ f: 4000 * r, dur: 0.12, vol: 0.2, type: 'highpass' }); tone({ f: 1200 * r, f2: 200 * r, dur: 0.15, vol: 0.12, type: 'sawtooth' }); },
    quake:   r => { tone({ f: 70 * r, f2: 30, dur: 0.8, vol: 0.6, type: 'sine' }); noise({ f: 300, f2: 80, dur: 0.8, vol: 0.45, type: 'lowpass' }); },
    bell:    r => [1, 2.76, 5.4].forEach((m, i) => tone({ f: 880 * m * r, dur: 0.9 - i * 0.2, vol: 0.18 / (i + 1), type: 'sine' })),
    siren:   r => { for (let i = 0; i < 4; i++) tone({ f: i % 2 ? 660 : 880, dur: 0.16, vol: 0.12, type: 'square', at: i * 0.18 }); },
    finish:  r => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ f, dur: i === 5 ? 0.6 : 0.12, vol: 0.18, type: 'square', at: i * 0.11 })),
    hurt:    r => tone({ f: 500 * r, f2: 250 * r, dur: 0.18, vol: 0.18, type: 'square' }),
  };

  // 播放音效：同一個聲音太密集時降低音量、隨機改變音高，同時最多 10 個
  function play(name, vol = 1, rate = 1) {
    if (!ok()) return;
    if (files[name]) { try { const a = files[name].cloneNode(); a.volume = clamp(vol, 0, 1); a.play().catch(() => {}); } catch (_) {} return; }
    const fn = LIB[name]; if (!fn || live > 10) return;
    const now = ac.currentTime;
    if (recent[name] && now - recent[name] < 0.04) return;
    recent[name] = now;
    live++; setTimeout(() => live--, 250);
    // 每個音效接一個自己的音量節點，再接到總音效線，調整音量不會影響正在播放的其他聲音
    const gn = ac.createGain();
    gn.gain.value = clamp(vol, 0.05, 1.5);
    gn.connect(sfxBus);
    curOut = gn;
    try { fn(rate * rnd(0.94, 1.06)); } catch (_) {}
    curOut = null;
    setTimeout(() => { try { gn.disconnect(); } catch (_) {} }, 3000);
  }
  // 暫停時讓所有聲音（含音樂）一起停住，繼續時接著播
  function pauseAll(p) { if (!ac) return; if (p) ac.suspend(); else ac.resume(); }

  /* ---- 背景音樂：簡單的晶片音樂編曲器 ---- */
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const mf = name => { const m = name.match(/^([A-G]#?)(\d)$/); return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };
  const parse = s => s.trim().split(/\s+/).map(t => t === '.' ? null : mf(t));
  const PROG = ['C3', 'A2', 'F2', 'G2'];    // 和弦進行：C - Am - F - G
  const SONGS = {
    title: { bpm: 112, drums: 'soft', loop: true, lead: parse(`
      G4 . . . C5 . . . E5 . . . D5 . C5 .   A4 . . . C5 . . . E5 . . . D5 . . .
      F4 . . . A4 . . . C5 . . . A4 . G4 .   G4 . . . B4 . . . D5 . . . . . . .`) },
    race: { bpm: 148, drums: 'full', loop: true, lead: parse(`
      E5 . G5 . C6 . G5 E5 D5 . E5 . G5 . . .   C5 . E5 . A5 . E5 C5 B4 . C5 . E5 . . .
      A4 . C5 . F5 . A5 . G5 . F5 . E5 . D5 .   D5 . G5 . B5 . D6 . B5 . G5 . A5 . B5 .`) },
    win:  { bpm: 150, drums: 'none', loop: false, lead: parse('C5 E5 G5 C6 . G5 C6 . . . E6 . . . . .') },
    lose: { bpm: 100, drums: 'none', loop: false, lead: parse('G4 . F#4 . F4 . E4 . . . . . . . . .') },
  };
  let song = null, step = 0, nextT = 0, timer = null, tempo = 1;

  function schedule() {
    if (!ac || !song) return;
    const spb = 60 / (song.bpm * tempo) / 4;       // 每個 16 分音符的秒數
    while (nextT < ac.currentTime + 0.12) {
      const at = nextT - ac.currentTime, i = step % song.lead.length, bar = Math.floor(i / 16) % 4, s16 = i % 16;
      const n = song.lead[i];
      if (n) tone({ f: n, dur: spb * 1.6, vol: 0.22, type: 'square', at, out: musBus });
      if (song.drums !== 'none') {
        const root = mf(PROG[bar]);
        if (s16 % 2 === 0) tone({ f: s16 % 4 === 0 ? root : root * 2, dur: spb * 1.4, vol: 0.32, type: 'triangle', at, out: musBus });
        if (s16 % 8 === 0) tone({ f: 140, f2: 45, dur: 0.12, vol: 0.5, type: 'sine', at, out: musBus });
        if (song.drums === 'full' && s16 % 8 === 4) noise({ f: 1800, dur: 0.1, vol: 0.28, q: 0.7, at, out: musBus });
        if (s16 % 2 === 1) noise({ f: 8000, dur: 0.03, vol: song.drums === 'full' ? 0.1 : 0.05, type: 'highpass', at, out: musBus });
      }
      nextT += spb; step++;
      if (!song.loop && step >= song.lead.length) { song = null; break; }
    }
  }
  function music(name) {
    if (!ac) return;
    song = name ? SONGS[name] : null; step = 0; tempo = 1; nextT = ac.currentTime + 0.05;
    if (!timer) timer = setInterval(schedule, 25);
  }
  function setTempo(t) { tempo = t; }
  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  }
  return { init, play, music, setTempo, toggleMute, pauseAll, get muted() { return muted; } };
})();

// 第一次點擊或按鍵才能啟動聲音（瀏覽器規定）
let audioStarted = false;
function wakeAudio() {
  SND.init();
  if (!audioStarted) { audioStarted = true; if (state === 'title' || state === 'select') SND.music('title'); }
}
addEventListener('pointerdown', wakeAudio, true);
addEventListener('keydown', wakeAudio, true);

/* ============================================================
   第 3 章：美術素材載入（圖集）
   ============================================================ */
const AC_ = window.ATLAS_CHARS || {};
const AW = window.ATLAS_WORLD || { props: {}, proj: {}, fx: {}, bg: {} };
const IMG = {};
// 已經有 3D 模型的角色，用 Blender 算的頭像與立繪
const HERO3D = ['arin', 'xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher'];
const PORT3D = Object.fromEntries(HERO3D.map(k => [k, 'img/port_' + k + '.webp']));
const POSTER = Object.fromEntries(HERO3D.map(k => [k, 'img/' + k + '_win.webp']));
const PORT_SRC = k => PORT3D[k] || ((AC_[k] && AC_[k].portrait) || '').replace(/\.png$/, '.webp');
// 先載入旁邊同名的 .webp（檔案小很多，由 tools/make_webp.py 產生），沒有才用原本的 PNG
function loadImg(key, src) {
  return new Promise(res => {
    if (!src) return res();
    const im = new Image(), webp = src.replace(/\.png$/, '.webp');
    let fallback = webp !== src;
    im.onload = () => { IMG[key] = im; res(); };
    im.onerror = () => { if (fallback) { fallback = false; im.src = src; } else res(); };   // 都載不到就用色塊代替
    im.src = webp;
  });
}
function loadAll() {
  const jobs = [];
  for (const [id, c] of Object.entries(AC_)) {
    jobs.push(loadImg('port_' + id, PORT3D[id] || c.portrait));
    for (const [an, a] of Object.entries(c.anims || {})) jobs.push(loadImg(id + '_' + an, a.src));
  }
  for (const grp of ['props', 'proj', 'fx', 'bg']) for (const [k, v] of Object.entries(AW[grp] || {})) jobs.push(loadImg(grp + '_' + k, v.src));
  let done = 0;
  jobs.forEach(p => p.then(() => { done++; const pct = Math.floor(done / jobs.length * 100); $('ldFill').style.width = pct + '%'; $('ldPct').textContent = pct + '%'; }));
  return Promise.all(jobs);
}

/* ============================================================
   第 4 章：角色資料
   type：hero 主角與對手／kaijin 怪人／boss 魔王／minion 小怪
   atk.kind：swing 近戰、proj 投射物、cone 扇形範圍、jab 直線突刺、quake 地震
   ============================================================ */
const CH = {
  arin: { name: '阿仁', type: 'hero', col: '#1fb5b5', hp: 120, scale: 1,
    atk: { kind: 'swing', front: 560, back: 260, dx: .6, cd: .5, dmg: 32, n: 3, sfx: 'swing' },
    sp: { kind: 'shoots', dur: 4.5, speed: 15000, label: '竹林衝天' },
    atkLines: ['竹竿掃過去！', '借過借過！', '我是竹仁之光！'], spLine: '竹林——衝天！！', hurtLines: ['好痛！', '可惡…'],
    desc: '<b>普攻・竹竿橫掃</b>：掃倒旁邊一排人<br><i>絕招・竹林衝天</i>：高速往前衝，地面一路冒出竹筍把人頂飛！' },
  xiaozhu: { name: '小竹', type: 'hero', col: '#f5d000', hp: 110, scale: 1,
    atk: { kind: 'swing', front: 900, back: 200, dx: .45, cd: .5, dmg: 30, n: 2, pow: 1.05, sfx: 'whip' },
    sp: { kind: 'ram', dur: 4.2, speed: 16000, front: 500, dxw: .62, pow: 1.5, fx: 'bolt', label: '閃電跳繩' },
    atkLines: ['跳繩甩出去！', '咻咻咻～', '不要擋路啦！'], spLine: '閃電跳繩，發動！', hurtLines: ['哎唷！', '你很過分耶！'],
    desc: '<b>普攻・跳繩甩鞭</b>：打得很遠，專打前面的人<br><i>絕招・閃電跳繩</i>：全身帶電高速衝刺，碰到的全部飛走！' },
  ajie: { name: '阿傑', type: 'hero', col: '#e53935', hp: 110, scale: 1,
    atk: { kind: 'swing', front: 520, back: 240, dx: .55, cd: .7, dmg: 28, n: 2, sfx: 'swing' },
    sp: { kind: 'barrage', proj: 'bag', every: .18, dur: 4, speed: 14000, label: '書包流星雨' },
    atkLines: ['書包攻擊！', '眼鏡反光！'], spLine: '書包流星雨！', hurtLines: ['我的眼鏡！', '嗚哇！'],
    desc: '<b>普攻・書包甩擊</b>：甩書包打旁邊的人<br><i>絕招・書包流星雨</i>：往前連發會追人的書包！' },
  xiaoqing: { name: '小晴', type: 'hero', col: '#1e88e5', hp: 100, scale: 1,
    atk: { kind: 'proj', proj: 'shuttle', front: 2400, back: 0, dx: .5, cd: .8, dmg: 24, n: 1, sfx: 'smash' },
    sp: { kind: 'barrage', proj: 'shuttle', every: .12, dur: 4, speed: 14500, label: '連續殺球' },
    atkLines: ['殺球！', '接得住嗎？'], spLine: '連續殺球！', hurtLines: ['痛死了！', '不算不算！'],
    desc: '<b>普攻・羽球殺球</b>：遠距離射出羽毛球<br><i>絕招・連續殺球</i>：一口氣狂殺一整排羽毛球！' },
  panghu: { name: '胖虎', type: 'hero', col: '#43a047', hp: 150, scale: 1.08,
    atk: { kind: 'swing', front: 400, back: 200, dx: .5, cd: .9, dmg: 30, n: 2, pow: 1.5, sfx: 'bump' },
    sp: { kind: 'ram', dur: 4.2, speed: 15500, front: 600, dxw: .7, pow: 1.6, fx: 'dust', label: '滾滾肉球' },
    atkLines: ['肚子彈！', '看我的！'], spLine: '滾滾肉球！！', hurtLines: ['餓了…', '好痛喔！'],
    desc: '<b>特長・血最多</b>：最耐打<br><b>普攻・肚子彈</b>：近距離，把人彈得很遠<br><i>絕招・滾滾肉球</i>：縮成肉球往前滾，撞飛一切！' },
  yuanyuan: { name: '圓圓', type: 'hero', col: '#fb8c00', hp: 100, scale: 1,
    atk: { kind: 'proj', proj: 'balloon', front: 1800, back: 0, dx: .5, cd: .9, dmg: 22, n: 1, splash: true, sfx: 'throw' },
    sp: { kind: 'pulse', fx: 'splash', every: .32, dur: 4.2, speed: 14000, front: 700, back: 500, dxw: .75, label: '超大水球' },
    atkLines: ['水球來囉！', '濕答答～'], spLine: '超大水球！', hurtLines: ['我的丸子頭！', '討厭！'],
    desc: '<b>普攻・丟水球</b>：水球會濺開，一次打好幾個<br><i>絕招・超大水球</i>：一波波大水花把身邊的人沖走！' },
  teacher: { name: '體育老師', type: 'hero', col: '#344d78', hp: 140, scale: 1.04,
    atk: { kind: 'cone', front: 900, back: 200, dx: .9, cd: 1.1, dmg: 22, n: 4, pow: 1.1, sfx: 'whistle' },
    sp: { kind: 'pulse', fx: 'ring', every: .4, dur: 4.2, speed: 14000, front: 900, back: 600, dxw: .95, label: '全體集合' },
    atkLines: ['嗶——！犯規！', '跑步不准打架！'], spLine: '全體集合！！', hurtLines: ['反了反了！', '扣操行！'],
    desc: '<b>普攻・哨子音波</b>：前方大範圍，最多打 4 人<br><i>絕招・全體集合</i>：連續震波，周圍全部震飛！' },
  minion: { name: '考卷小怪', type: 'minion', col: '#b9a5e0', hp: 30, scale: 1, pts: 10,
    atk: { kind: 'swing', front: 380, back: 200, dx: .42, cd: 1.4, dmg: 10, n: 1, pow: .8, sfx: 'slap' },
    lines: ['零分！零分！', '沙沙沙～', '重考！'] },
  pillow: { name: '午睡枕頭怪', type: 'kaijin', col: '#f5f5f5', hp: 210, scale: 1, cruise: 7400, pts: 70,
    atk: { kind: 'cone', fx: 'zzz', front: 800, back: 300, dx: .8, cd: 1.5, dmg: 22, n: 3, pow: 1.0, slow: true, sfx: 'zzz' },
    lines: ['呼…睡午覺時間…', '大家一起睡吧～', '吵什麼吵…'] },
  mosquito: { name: '竹林蚊子怪', type: 'kaijin', col: '#7cb342', hp: 190, scale: 1, cruise: 7600, pts: 70,
    atk: { kind: 'jab', front: 1100, back: 100, dx: .3, cd: 1.3, dmg: 30, n: 2, pow: 1.3, sfx: 'buzz' },
    lines: ['嗡嗡嗡～', '叮你一個包！', '竹林是我的地盤！'] },
  lunch: { name: '營養午餐怪', type: 'kaijin', col: '#b0bec5', hp: 220, scale: 1, cruise: 7300, pts: 70,
    atk: { kind: 'proj', proj: 'pepper', front: 1800, back: 0, dx: .6, cd: 1.2, dmg: 24, n: 1, pow: 1.1, sfx: 'throw' },
    lines: ['不准挑食！', '青椒吃下去！', '紅蘿蔔也要吃！'] },
  boss: { name: '段考大魔王', type: 'boss', col: '#c62828', hp: 440, scale: 1, cruise: 8000, pts: 200,
    atk: { kind: 'quake', front: 900, back: 600, dx: 1.1, cd: 2.0, dmg: 40, n: 6, pow: 1.6, sfx: 'quake' },
    lines: ['時間到！停筆！', '全部不及格！哈哈哈！', '這座操場是我的考場！'] },
};
// 可選角色：7 位都能選，沒被選到的 6 位就是這場的對手
const HEROES = ['arin', 'xiaozhu', 'ajie', 'xiaoqing', 'panghu', 'yuanyuan', 'teacher'];
const N_MINION = 34;
// 色塊代替時用的大致身高（圖片像素）
const FALLBACK_H = { hero: 240, minion: 150, kaijin: 290, boss: 370 };

/* ============================================================
   第 5 章：跑道與場景佈置
   一圈：直道 150 段 → 彎道 300 段 → 直道 300 段 → 彎道 300 段 → 直道 150 段
   ============================================================ */
const SEGS = [];
function addRoad(n, curve) {
  const ease = 60;
  for (let i = 0; i < n; i++) {
    let c = curve;
    if (curve) { if (i < ease) c = curve * (i / ease); else if (i > n - ease) c = curve * ((n - i) / ease); }
    SEGS.push({ i: SEGS.length, curve: c, deco: [] });
  }
}
addRoad(150, 0); addRoad(300, -3.4); addRoad(300, 0); addRoad(300, -3.4); addRoad(150, 0);
const NSEG = SEGS.length, LEN = NSEG * SEG;
const segAt = i => SEGS[((i % NSEG) + NSEG) % NSEG];
const wrapRel = d => { d = ((d % LEN) + LEN) % LEN; return d > LEN / 2 ? d - LEN : d; };

// 路邊裝飾：司令台、看台、樹、竹叢、旗子（k：圖片名稱，x：橫向位置，sc：大小倍率）
const PROP_SC = { stage: 2.3, bleachers: 1.9, tree1: 1.7, tree2: 1.6, tree3: 1.6, bamboo: 1.7, flag: 1.2, hurdle: 1.0, cone: 0.9 };
function deco(i, k, x) { segAt(i).deco.push({ k, x }); }
(function buildDeco() {
  deco(70, 'stage', 2.0);
  for (let i = 0; i < NSEG; i += 4) {
    const home = i < 150 || i >= 1050;
    if (home) { if (!(i > 40 && i < 100) && i % 8 === 0) deco(i, 'bleachers', 2.5); }
    else if (i % 12 === 0) deco(i, pick(['tree1', 'tree2', 'tree3']), rnd(1.6, 2.2));
    if (i % 16 === 8) deco(i, 'flag', -1.38);
    if (i % 24 === 0 && !home) deco(i, pick(['tree1', 'bamboo', 'tree2']), rnd(2.6, 3.4));
    if (i % 36 === 18) deco(i, pick(['bamboo', 'tree3']), rnd(-3.2, -2.4));
  }
})();

// 跑道上的障礙物：跨欄、三角錐
let OBS = [];
function buildObs() {
  OBS = [];
  for (let n = 0; n < 22; n++) {
    const k = Math.random() < .55 ? 'hurdle' : 'cone';
    OBS.push({ k, z: rnd(60, NSEG - 20) * SEG, x: laneX(Math.floor(rnd(0, LANES))), w: k === 'hurdle' ? .33 : .18, broken: 0, h: 0, vh: 0, vx: 0, rot: 0 });
  }
}

/* ============================================================
   第 6 章：遊戲狀態與建立賽局
   ============================================================ */
let S = null, state = 'title', heroSel = 'arin', paused = false;
const keys = {}, pressed = {};
const joy = { x: 0, y: 0, on: false };
let shake = 0, flash = 0, hitStop = 0, punchX = 0, punchY = 0, punchT = 9, zoomP = 0, smackN = 0;

function makeRunner(key, isPlayer, lane, dist) {
  const d = CH[key];
  return {
    key, d, isPlayer, type: d.type, name: d.name, col: d.col, isHero: d.type === 'hero',
    hp: d.hp, hpMax: d.hp, x: laneX(lane) + rnd(-.06, .06), dist, speed: 0,
    cruise: isPlayer ? 7200 : d.cruise || (d.type === 'hero' ? rnd(7100, 7700) : rnd(5600, 7000)),
    stam: 100, tired: false, gauge: isPlayer ? 25 : rnd(0, 30),
    atkT: 0, atkCd: isPlayer ? 0 : rnd(.5, 2), atkSide: 1, atkHit: false, ko: null, sp: null, spUsed: false, inv: 0,
    finished: false, finishT: 0, anim: rnd(0, 8), kos: 0, pts: 0, downs: 0, laneT: lane, aiT: rnd(1, 3), say: null,
    trip: 0, stun: 0, hitT: 0, slowT: 0, boost: 0, lap: 0, sprintT: 0, scale: d.scale || 1,
    aggr: d.type === 'minion' ? rnd(.6, 1.2) : rnd(.8, 1.3),
  };
}
function startRace() {
  buildObs();
  const R = [], me = makeRunner(heroSel, true, 2, 0);
  const rivals = HEROES.filter(k => k !== heroSel);
  rivals.forEach((k, i) => R.push(makeRunner(k, false, 0, 0)));
  // 3D 版：7 位選手並排站在起跑線上（自己在中間），怪物照 2D 版在前面等
  [me, ...R].forEach((r, i) => { r.dist = 0; r.x = -0.9 + [3, 2, 4, 1, 5, 0, 6][i] * 0.3; });
  ['pillow', 'mosquito', 'lunch'].forEach((k, i) => R.push(makeRunner(k, false, [1, 4, 2][i], [3500, 6500, 11000][i])));
  R.push(makeRunner('boss', false, 3, 16000));
  // 小怪一小隊一小隊（4～6 隻）擋在跑道上，平均散在整圈
  for (let i = 0, sq = 0; i < N_MINION; sq++) {
    const n = Math.min(N_MINION - i, 4 + (sq % 3)), lane0 = Math.floor(rnd(0, LANES - 2)), z0 = 1100 + sq * (LEN * .92 / 7) + rnd(-200, 200);
    for (let j = 0; j < n; j++, i++) R.push(makeRunner('minion', false, lane0 + (j % 3), z0 + Math.floor(j / 3) * 140 + rnd(-50, 50)));
  }
  R.push(me);
  S = { R, me, t: 0, count: 3.4, fx: [], proj: [], nums: [], feed: [], camX: me.x * ROADW, bgOff: 0, cloudOff: 0,
        placeOrder: [], over: 0, resultShown: false, msg: null, combo: 0, comboT: 0, bestCombo: 0, target: null, targetT: 0, banner: null, warn: null };
  state = 'race'; paused = false; camD = CAMD; zoomP = 0; punchT = 9; hitStop = 0;
  SND.music('race'); SND.play('bell', .6);
  startTutorial();
}

/* ============================================================
   第 7 章：輸入（鍵盤、左邊香菇頭、右邊四顆按鈕）
   ============================================================ */
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyZ: 'atkl', KeyJ: 'atkl', KeyC: 'atkr', KeyL: 'atkr', KeyX: 'sp', KeyK: 'sp', Space: 'sp', ShiftLeft: 'up', Escape: 'esc', KeyP: 'esc', KeyM: 'mute', Enter: 'enter' };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (!k) return; e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
document.querySelectorAll('.rb').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} if (!keys[k]) pressed[k] = true; keys[k] = true; b.classList.add('on'); });
  const off = e => { e.preventDefault(); keys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
});
(function joystick() {
  const base = $('joy'), knob = $('knob'); let id = null;
  const move = e => {
    const r = base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 52}px,${dy * 52}px)`;
  };
  base.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; try { base.setPointerCapture(id); } catch (_) {} joy.on = true; move(e); });
  base.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; joy.on = false; joy.x = joy.y = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
})();
document.addEventListener('dblclick', e => e.preventDefault());
function playerInput() {
  const jx = joy.on ? joy.x : 0, jy = joy.on ? joy.y : 0;
  return {
    steer: clamp((keys.right ? 1 : 0) - (keys.left ? 1 : 0) + (Math.abs(jx) > .15 ? jx * 1.25 : 0), -1, 1),
    up: !!keys.up || jy < -.55, down: !!keys.down || jy > .6,
  };
}

/* ============================================================
   第 8 章：戰鬥（出手、命中判定、打飛、保齡球）
   ============================================================ */
function say(r, t, dur) { r.say = { t, life: dur || 1.6 }; }
function addNum(r, t, col, big) { S.nums.push({ r, t: 0, txt: t, col, big }); }
function addFeed(name, who, tag, tagCol, pts, big) { S.feed.unshift({ who, name, tag, tagCol, pts, life: 3.5, t: 0, big }); if (S.feed.length > 5) S.feed.length = 5; }
function addFx(f) { f.t = 0; S.fx.push(f); }
function addProj(p) { p.t = 0; S.proj.push(p); }
function stopFor(v) { hitStop = Math.max(hitStop, v); }
function camPunch(dir, amp, zoom) { punchX = dir * amp; punchY = -amp * .35; punchT = 0; zoomP = Math.max(zoomP, zoom); }
function vibrate(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (_) {} }
function gainGauge(r, v) {
  if (r.sp) return;
  const before = r.gauge; r.gauge = Math.min(100, r.gauge + v);
  if (r.isPlayer && before < 100 && r.gauge >= 100) SND.play('ready', .8);
}
function smack(out, heavy) { if (smackN++ < 2) SND.play(out ? 'ko' : heavy ? 'heavy' : 'hit', out ? .8 : .7); }

// 打中一個人。回傳 true 代表打倒（血量歸零）
function knock(t, dir, pow, by, dmg, chain) {
  if (t.ko || t.sp || t.inv > 0) return false;
  if (t.type === 'boss') pow *= .7;                                   // 魔王很重，比較不會飛
  const heavyT = t.type !== 'minion' && !t.isPlayer;                 // 大隻的：怪人、魔王、對手
  const light = !!by && by.isPlayer && !by.sp && pow < 1.3 && !chain;  // 玩家的普通攻擊
  const fin = light && heavyT && t.stagBy === by && t.stagT > 0 && (t.stagN || 0) >= 2;   // 連打第三下：重擊
  dmg = Math.round(dmg * rnd(.9, 1.15) * (t.isPlayer && by && by.sp ? .5 : 1) * (fin ? 1.5 : 1));
  t.hp -= dmg;
  const out = t.hp <= 0, oneShot = out && t.hp + dmg >= t.hpMax;
  const mine = (by && by.isPlayer) || t.isPlayer;

  // 玩家被普通攻擊：只踉蹌一下，不會整個倒地
  if (t.isPlayer && !out && !(by && by.sp)) {
    t.speed *= .6; t.inv = .9; t.hitT = .16; t.atkT = 0; t.x = clamp(t.x + dir * .12, -1.45, 1.45);
    addNum(t, '-' + dmg, '#ff6b6b'); SND.play('hurt', .7); smack(false);
    if (by) gainGauge(by, 8);
    addFx({ k: 'hit', fol: t, z: t.dist, x: t.x, y: 380 * t.scale, life: .15 });
    stopFor(.05); shake = Math.max(shake, .12); camPunch(dir, 7, .02); vibrate(20);
    if (Math.random() < .5) say(t, pick(['好痛！', '哇！', '可惡！', '別擋路！']), .8);
    return false;
  }
  if (by) { gainGauge(by, 8); if (by.isPlayer) { S.target = t; S.targetT = 5; } }
  if (by && !by.ko) {   // 打人的好處：打中回一點血，打倒就加速並回比較多血
    const heal = out ? (t.type === 'minion' ? 8 : t.type === 'boss' ? 40 : 20) : 2;
    const before = by.hp; by.hp = Math.min(by.hpMax, by.hp + heal);
    if (out) { by.boost = Math.max(by.boost, t.type === 'minion' ? 1.2 : 2.2); by.speed = Math.max(by.speed, by.cruise + 1500); }
    if (by.isPlayer && out && by.hp > before) addNum(by, '+' + Math.round(by.hp - before), '#5cff7a', true);
    if (by.isPlayer && out) S.boostMsg = 1;
  }
  // 大隻的被玩家普通攻擊：前兩下只硬直，第三下才打飛
  if ((light || chain) && heavyT && !out && !fin) {
    if (light) { t.stagN = t.stagBy === by && t.stagT > 0 ? (t.stagN || 0) + 1 : 1; t.stagBy = by; t.stagT = .65; }
    t.stun = chain ? .1 : t.stagN >= 2 ? .16 : .12; t.hitT = .14; t.atkT = 0; t.atkCd = Math.max(t.atkCd, .45);
    if (by) { if (t.preSp == null) t.preSp = t.speed; t.speed = by.speed; }
    t.x = clamp(t.x + dir * .03, -1.45, 1.45);
    addNum(t, '-' + dmg, by && by.isPlayer ? '#ffe14d' : '#ff6b6b'); smack(false);
    addFx({ k: 'hit', fol: t, z: t.dist, x: t.x, y: 380 * t.scale, life: .15 });
    if (mine && !chain) { stopFor(.04); camPunch(dir, 3, .012); shake = Math.max(shake, .05); vibrate(15); }
    if (t.isHero && t.d.hurtLines && Math.random() < .25) say(t, pick(t.d.hurtLines));
    return false;
  }
  // 打飛：被玩家打飛的跟著玩家一起往前飛，才看得到飛出去、落地、滑行
  const carried = !t.isPlayer && !!by && by.isPlayer;
  t.stagN = 0; t.stun = 0; t.preSp = null;
  t.ko = { t: out ? (t.isPlayer ? 2.2 : 3.2) : 1.1 + pow * .2, h: 0, vh: (out ? 1900 : 1300) * (fin ? 1.25 : 1) * pow / Math.max(1, t.scale * .9),
           vx: dir * (carried ? .75 : 1.5) * pow, spin: 0, dir, out, by: carried ? by : null, rel: out || fin ? 1500 : 1100, bowl: !!by && by.isPlayer && !chain };
  if (carried) { t.speed = by.speed + t.ko.rel; t.ko.t += t.ko.vh / 1800; } else t.speed *= .25;
  t.atkT = 0; t.gauge = Math.min(100, t.gauge + 6);
  addNum(t, '-' + dmg, by && by.isPlayer ? '#ffe14d' : '#ff6b6b', out);
  if (out) {
    t.downs++;
    if (by) {
      by.kos++; by.pts += t.d.pts || 50; gainGauge(by, t.type === 'minion' ? 10 : 18);
      if (by.isPlayer) {
        const tag = by.sp ? ['絕招', '#ad1457'] : t.type === 'boss' ? ['打倒魔王', '#6a1b9a'] : chain ? ['保齡球', '#00838f'] : oneShot ? ['一擊', '#d32f2f'] : pow >= 1.3 ? ['打飛', '#e65100'] : ['擊破', '#c62828'];
        addFeed(t.name, t.key, tag[0], tag[1], t.d.pts || 50, t.type !== 'minion');
        S.combo++; S.comboT = 3; S.comboPop = 0; S.bestCombo = Math.max(S.bestCombo, S.combo);
        if (t.type !== 'minion') { S.msg = { t: '擊破 ' + t.name + '！', life: 1.8 }; flash = .15; }
      }
    }
  }
  smack(out, fin || heavyT);
  if (fin && by && by.isPlayer) addFx({ k: 'tag', fol: t, z: t.dist, x: t.x, y: 620 * t.scale, life: .6, txt: '重擊！', col: '#ff8f00' });
  t.hitT = .14;
  addFx({ k: 'hit', fol: t, z: t.dist, x: t.x, y: 380 * t.scale, life: .2, big: out || fin || heavyT });
  if (mine && !chain) {
    const top = out && heavyT;
    stopFor(top ? .1 : (out || fin || heavyT) ? .07 : .05);
    if (by && by.isPlayer) camPunch(dir, top ? 9 : 5, top ? .035 : .02);
    vibrate(out ? 45 : 25);
  }
  if (t.isPlayer) { shake = .35; if (out) S.msg = { t: '被擊倒了！', life: 1.6 }; else if (t.d.hurtLines) say(t, pick(t.d.hurtLines)); }
  else if (by && by.isPlayer) { shake = Math.max(shake, out ? .16 : .08); if (t.isHero && t.d.hurtLines && Math.random() < .5) say(t, pick(t.d.hurtLines)); }
  return out;
}

// 找出攻擊範圍內的對象。side：-1 左打、1 右打、0 不限
function zoneTargets(r, def, side) {
  const out = [];
  for (const o of S.R) {
    if (o === r || o.ko || o.sp) continue;
    if (!r.isPlayer && !o.isPlayer && o.type === r.type && r.type !== 'hero') continue;   // 小怪不打小怪、怪人不打怪人
    if (!r.isPlayer && !r.isHero && !o.isPlayer && !o.isHero) continue;                  // 怪物只打人
    const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x;
    if (dz < -def.back || dz > def.front || Math.abs(dx) > def.dx) continue;
    if (side) { if (dz < -120) continue; if (dx * side < -.2) continue; }
    out.push({ o, dz, dx, d: Math.abs(dz) / 1000 + Math.abs(dx) });
  }
  return out.sort((a, b) => a.d - b.d);
}

const ATK_T = .34;     // 出手動作時間
function attack(r, forceSide) {
  if (r.atkCd > 0 || r.ko || r.sp || r.trip > 0 || r.stun > 0) return false;
  const def = r.d.atk, c = zoneTargets(r, def, forceSide || 0);
  const side = forceSide || (c.length ? (Math.sign(c[0].dx) || (r.x > 0 ? -1 : 1)) : r.atkSide);
  r.atkSide = side; r.atkT = ATK_T; r.atkCd = r.isPlayer ? .28 : def.cd; r.atkHit = false;
  r.atkTg = r.isPlayer ? c.map(e => e.o) : null;
  if (r.isPlayer || nearMe(r, 2500)) SND.play(def.sfx, r.isPlayer ? .9 : .35);
  if (r.isPlayer && Math.random() < .3) say(r, pick(r.d.atkLines), 1.2);
  else if (!r.isPlayer && r.type !== 'minion' && Math.random() < .25) say(r, pick(r.isHero ? r.d.atkLines : r.d.lines), 1.4);
  if (def.kind === 'proj') {   // 投射物：出手時就丟出去
    const tg = c.length ? c[0].o : null;
    addProj({ k: def.proj === 'pepper' ? pick(['pepper', 'carrot']) : def.proj, owner: r, tgt: tg, z: r.dist + 150, x: r.x + side * .1, y: 420,
              vz: r.speed + 6000, vx: tg ? (tg.x - r.x) * 2 : side * .3, life: 1.2, dmg: def.dmg, pow: def.pow || 1.1, splash: def.splash, home: true });
  }
  if (def.kind === 'cone') for (let i = 0; i < 6; i++) addFx({ k: def.fx === 'zzz' ? 'zzz' : 'ring', z: r.dist + rnd(100, def.front), x: r.x + side * rnd(0, .3), y: rnd(150, 450), vz: r.speed, vx: side * .3, vy: 80, life: .6, small: true });
  if (def.kind === 'swing' || def.kind === 'jab') addFx({ k: 'swoosh', owner: r, side, life: .19, small: r.type === 'minion' });
  if (def.kind === 'quake') { addFx({ k: 'ring', z: r.dist, x: r.x, life: .6, big: true }); if (nearMe(r, 2500)) shake = .3; }
  return true;
}
function nearMe(r, d) { return S && S.me && Math.abs(wrapRel(S.me.dist - r.dist)) < d; }
function resolveAttack(r) {
  const def = r.d.atk;
  if (def.kind === 'proj') return;
  const c = zoneTargets(r, def, def.kind === 'quake' ? 0 : r.atkSide);
  // 衝刺時對方可能已經掉到身後：出手時記下的人放寬一點判定，才不會「明明揮到卻沒中」
  if (r.atkTg) for (const o of r.atkTg) {
    if (o.ko || o.sp || c.some(e => e.o === o)) continue;
    const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x;
    if (dz > -def.back - 320 && dz < def.front + 320 && Math.abs(dx) <= def.dx + .1) c.push({ o, dz, dx, d: 9 });
  }
  let kos = 0;
  c.slice(0, def.n || 1).forEach(t => {
    if (def.slow) t.o.slowT = 1.5;      // 瞌睡泡泡：打到的人 1.5 秒內變慢
    if (knock(t.o, Math.sign(t.dx) || r.atkSide, def.pow || 1, r, def.dmg)) kos++;
  });
  if (r.isPlayer && kos >= 3) { addFeed('一整群', null, '一網打盡', '#4527a0', kos * 40, true); r.pts += kos * 40; S.msg = { t: '一次打飛 ' + kos + ' 人！', life: 1.3 }; }
}

/* ============================================================
   第 9 章：絕招與投射物
   sp.kind：shoots 竹筍、ram 衝撞、barrage 連發、pulse 震波
   ============================================================ */
const SPD = 60;   // 絕招傷害
function special(r) {
  if (r.sp || r.ko || !r.isHero || r.gauge < 100) return false;
  const d = r.d.sp;
  r.gauge = 0; r.sp = { t: 0, n: 0, d }; r.atkT = 0; r.trip = 0; r.spUsed = true;
  say(r, r.d.spLine, 2.2);
  if (r.isPlayer) { flash = .25; shake = .2; }
  if (r.isPlayer || nearMe(r, 3000)) SND.play('special', r.isPlayer ? 1 : .4);
  return true;
}
function updateSpecial(r, dt) {
  const s = r.sp, d = s.d; s.t += dt; s.n -= dt;
  if (d.kind === 'shoots') {         // 阿仁：前方地面一波波冒出竹筍
    if (s.n <= 0) {
      s.n = .14;
      addProj({ k: 'shoot', owner: r, z: r.dist + rnd(700, 2400), x: clamp(r.x + rnd(-.9, .9), -1.2, 1.2), y: 0, vz: 0, vx: 0, life: .7, dmg: SPD, pow: 1.5, ground: true });
      if (r.isPlayer && Math.random() < .5) SND.play('shoot', .5);
    }
    ram(r, 350, .45, 1.4);
  }
  if (d.kind === 'ram') {            // 小竹、胖虎：高速衝撞
    if (Math.random() < .5) addFx({ k: d.fx === 'bolt' ? 'bolt' : 'dust', fol: r, z: r.dist, x: r.x, y: d.fx === 'bolt' ? 300 : 30, life: .25 });
    if (d.fx === 'bolt' && r.isPlayer && Math.random() < .12) SND.play('bolt', .5);
    ram(r, d.front, d.dxw, d.pow);
  }
  if (d.kind === 'barrage') {        // 阿傑、小晴：往前連發
    if (s.n <= 0) {
      s.n = d.every;
      const ahead = S.R.filter(o => o !== r && !o.ko && !o.sp && wrapRel(o.dist - r.dist) > -200 && wrapRel(o.dist - r.dist) < 6000)
        .sort((a, b) => wrapRel(a.dist - r.dist) - wrapRel(b.dist - r.dist));
      const tg = ahead.length ? ahead[Math.floor(Math.random() * Math.min(4, ahead.length))] : null;
      addProj({ k: d.proj, owner: r, tgt: tg, z: r.dist + 150, x: r.x + rnd(-.15, .15), y: 480, vz: r.speed + 6000, vx: rnd(-.6, .6), life: 1.6, dmg: SPD, pow: 1.4, home: true });
      if (nearMe(r, 2500)) SND.play('pew', r.isPlayer ? .4 : .15);
    }
    ram(r, 300, .4, 1.3);
  }
  if (d.kind === 'pulse') {          // 圓圓、體育老師：連續震波
    if (s.n <= 0) {
      s.n = d.every;
      addFx({ k: d.fx, z: r.dist, x: r.x, life: .45, big: true });
      if (nearMe(r, 2500)) SND.play(d.fx === 'splash' ? 'splash' : 'whistle', r.isPlayer ? .6 : .25);
      for (const o of S.R) { if (o === r) continue; const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x; if (dz > -d.back && dz < d.front && Math.abs(dx) < d.dxw) knock(o, Math.sign(dx) || 1, 1.4, r, SPD); }
    }
  }
  if (s.t >= d.dur) { r.sp = null; r.speed = Math.min(r.speed, 10500); }
}
// 衝撞：前方範圍內的人和障礙物全部撞飛
function ram(r, front, dxw, pow) {
  for (const o of S.R) { if (o === r) continue; const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x; if (dz > -150 && dz < front && Math.abs(dx) < dxw) knock(o, Math.sign(dx) || (Math.random() < .5 ? -1 : 1), pow, r, SPD); }
  for (const ob of OBS) { if (ob.broken > 0) continue; const dz = wrapRel(ob.z - r.dist), dx = ob.x - r.x; if (dz > -100 && dz < front && Math.abs(dx) < dxw + ob.w / 2) breakObs(ob, Math.sign(dx) || 1); }
}
function breakObs(ob, dir) { ob.broken = 10; ob.h = 0; ob.vh = 1400; ob.vx = dir * 1.2; ob.rot = 0; }
function updateProj(dt) {
  for (const p of S.proj) {
    p.t += dt;
    if (p.ground) {                  // 竹筍：冒出來的那一下才有攻擊判定
      if (!p.hit && p.t > .12) {
        p.hit = true;
        for (const o of S.R) { if (o === p.owner) continue; if (Math.abs(wrapRel(o.dist - p.z)) < 260 && Math.abs(o.x - p.x) < .28) knock(o, Math.sign(o.x - p.x) || 1, p.pow, p.owner, p.dmg); }
        addFx({ k: 'dust', z: p.z, x: p.x, y: 20, life: .35 });
      }
      continue;
    }
    if (p.home && p.tgt && !p.tgt.ko) {   // 會追人的投射物
      const dz = wrapRel(p.tgt.dist - p.z);
      p.vx += clamp((p.tgt.x - p.x) * 14, -12, 12) * dt; p.vx *= Math.pow(.25, dt);
      if (dz < 0) p.vz = p.tgt.speed;
    }
    p.z += p.vz * dt; p.x += p.vx * dt;
    for (const o of S.R) {
      if (o === p.owner || o.ko || o.sp) continue;
      if (!p.owner.isPlayer && !p.owner.isHero && !o.isPlayer && !o.isHero) continue;
      if (Math.abs(wrapRel(o.dist - p.z)) < 260 && Math.abs(o.x - p.x) < .2) {
        knock(o, Math.sign(o.x - p.owner.x) || 1, p.pow, p.owner, p.dmg);
        if (p.splash) {   // 水球濺開：旁邊的人也被波及
          for (const o2 of S.R) if (o2 !== o && o2 !== p.owner && Math.abs(wrapRel(o2.dist - p.z)) < 420 && Math.abs(o2.x - p.x) < .5) knock(o2, Math.sign(o2.x - p.x) || 1, .9, p.owner, Math.round(p.dmg * .6));
          addFx({ k: 'splash', z: p.z, x: p.x, y: 200, life: .35 }); if (nearMe(o, 2500)) SND.play('splash', .5);
        } else addFx({ k: 'hit', z: p.z, x: p.x, y: 350, life: .2 });
        p.t = 99; break;
      }
    }
  }
  S.proj = S.proj.filter(p => p.t < p.life);
}

/* ============================================================
   第 10 章：電腦 AI（對手、怪人、魔王、小怪）
   ============================================================ */
function aiInput(r, dt) {
  const inp = { up: false, down: false, steer: 0 };
  if (r.finished) return inp;
  r.aiT -= dt;
  // 橡皮筋：落後太多就加速、領先太多就放慢，讓整場都有人在身邊
  const behind = S.me.dist - r.dist, base = r.cruise0 || (r.cruise0 = r.cruise);
  if (r.type === 'minion') r.cruise = clamp(base + (behind > 4000 ? 2600 : behind < -9000 ? -1500 : 0), 4500, 9800);
  else r.cruise = clamp(base + (behind > 3000 ? 1600 : behind < -6000 ? -1000 : 0), 5200, 9400);
  if (r.stam > 70 && Math.random() < dt * .35) r.sprintT = rnd(1, 2.5);
  if (r.sprintT > 0) { r.sprintT -= dt; inp.up = true; }
  // 閃避前方的障礙物（怪人和魔王直接撞過去）
  if (r.type !== 'boss' && r.type !== 'kaijin') for (const ob of OBS) {
    if (ob.broken > 0) continue;
    const dz = wrapRel(ob.z - r.dist);
    if (dz > 0 && dz < 2600 && Math.abs(ob.x - laneX(r.laneT)) < ob.w / 2 + .12) { r.laneT = clamp(r.laneT + (r.laneT < 3 ? 1 : -1) * (Math.random() < .8 ? 1 : -1), 0, LANES - 1); break; }
  }
  if (r.aiT <= 0) {
    r.aiT = rnd(1.8, 4);
    const meRel = wrapRel(S.me.dist - r.dist);
    if (!r.isHero && Math.abs(meRel) < 2500 && Math.random() < .6 * r.aggr) r.laneT = clamp(Math.round((S.me.x + 1) * LANES / 2 - .5), 0, LANES - 1);   // 怪物會靠過來找玩家
    else {
      const near = zoneTargets(r, { front: 1800, back: 600, dx: 1.2 }, 0)[0];
      if (near && Math.random() < .5 * r.aggr) r.laneT = clamp(Math.round((near.o.x + 1) * LANES / 2 - .5), 0, LANES - 1);
      else if (Math.random() < .4) r.laneT = clamp(r.laneT + (Math.random() < .5 ? -1 : 1), 0, LANES - 1);
    }
  }
  const tx = laneX(r.laneT);
  inp.steer = r.x < tx - .04 ? .8 : r.x > tx + .04 ? -.8 : 0;
  if (r.atkCd <= 0 && zoneTargets(r, r.d.atk, 0).length && Math.random() < dt * 3 * r.aggr) attack(r);
  // 對手放絕招：在玩家附近（前後 3000 以內）才放，玩家才看得到、有壓迫感；
  // 每場最多放 2 次，第二次要隔 40 秒以上。離玩家太遠太久的話，60 秒後也會放（才追得上來）
  if (r.isHero && r.gauge >= 100 && S.t > 15 && (r.spN || 0) < 2 && S.t - (r.spT || -99) > 40) {
    const near = Math.abs(wrapRel(S.me.dist - r.dist)) < 3000;
    if ((near && Math.random() < dt * 1.2) || (S.t > 60 && Math.random() < dt * .1)) { if (special(r)) { r.spN = (r.spN || 0) + 1; r.spT = S.t; } }
  }
  return inp;
}

/* ============================================================
   第 11 章：更新（每一格畫面的遊戲邏輯）
   ============================================================ */
function updateRunner(r, dt, inp) {
  r.atkCd -= dt; r.inv -= dt; r.hitT -= dt; r.slowT -= dt;
  if (r.say) { r.say.life -= dt; if (r.say.life <= 0) r.say = null; }
  if (r.stagT > 0) { r.stagT -= dt; if (r.stagT <= 0) r.stagN = 0; }

  // 被打飛：空中拋物線、落地彈一下、滑行，再爬起來
  if (r.ko) {
    const k = r.ko; k.t -= dt; k.vh -= 3600 * dt; k.h += k.vh * dt;
    if (k.h <= 0) {
      if (!k.landed) {
        k.landed = true;
        addFx({ k: 'dust', z: r.dist, x: r.x, y: 20, life: .4 });
        if (!r.isPlayer && nearMe(r, 1800)) shake = Math.max(shake, .05);
      }
      if (k.vh < -900 && !k.bounced) { k.bounced = true; k.h = 1; k.vh *= -.3; } else { k.h = 0; k.vh = 0; }
    }
    const air = k.h > 0;
    if (air && k.by && !k.bounced) { k.rel *= Math.pow(.04, dt); if (!k.by.ko) r.speed = k.by.speed + k.rel; }
    else r.speed = air ? Math.max(0, r.speed - 3600 * dt) : Math.max(0, r.speed * Math.pow(.002, dt) - 6000 * dt);
    if (air) k.airT = (k.airT || 0) + dt;
    r.x += k.vx * dt; k.vx *= Math.pow(.2, dt); k.spin += dt * (air && k.airT > .14 ? 14 : 0) * k.dir;
    r.x = clamp(r.x, -1.7, 1.7); r.dist += r.speed * dt;
    if (air && k.bowl) for (const o of S.R) {   // 人體保齡球：飛出去的人撞到前面的人
      if (o === r || o === k.by || o.ko || o.sp || o.isPlayer || o.inv > 0) continue;
      if (Math.abs(wrapRel(o.dist - r.dist)) < 170 && Math.abs(o.x - r.x) < .16) { k.bowl = false; SND.play('bowl', .6); knock(o, Math.sign(o.x - r.x) || k.dir, .9, k.by, 16, true); break; }
    }
    if (k.t <= 0) { r.ko = null; r.speed = 1500; r.inv = r.isPlayer ? 2.2 : 1; if (k.out) r.hp = r.hpMax; }
    return;
  }
  if (r.trip > 0) { r.trip -= dt; r.speed = Math.max(0, r.speed - (r.isPlayer ? 5000 : 12000) * dt); r.dist += r.speed * dt; return; }
  if (r.stun > 0) {
    r.stun -= dt; r.dist += r.speed * dt; r.anim += dt * 3;
    if (r.stun <= 0 && r.preSp != null) { r.speed = Math.min(r.speed, r.preSp * .9); r.preSp = null; }
    return;
  }
  if (r.sp) updateSpecial(r, dt);

  // 衝刺與體力
  const sprinting = inp.up && !r.tired && !r.sp && !r.finished;
  if (sprinting) { r.stam -= 24 * dt; if (r.stam <= 0) { r.stam = 0; r.tired = true; } }
  else { r.stam = Math.min(100, r.stam + 15 * dt); if (r.tired && r.stam >= 35) r.tired = false; }
  if (r.isPlayer && sprinting && !r._spr) SND.play('wind', .6);
  r._spr = sprinting;
  r.aura = clamp((r.aura || 0) + ((sprinting || r.boost > 0) ? dt * 6 : -dt * 3.5), 0, 1);

  // 目標速度
  let tgt = r.cruise;
  if (sprinting) tgt = r.isPlayer ? 10400 : r.cruise + 2400;
  if (inp.down) tgt = 3800;
  if (Math.abs(r.x) > 1.14) tgt = Math.min(tgt, 4200);          // 跑到草地上會變慢
  if (r.slowT > 0) tgt *= .6;                                    // 被瞌睡泡泡打到
  if (r.boost > 0) {
    r.boost -= dt; tgt = Math.max(tgt, (r.isPlayer ? 10400 : r.cruise + 2400) + 2600);
    if (Math.random() < .3) addFx({ k: 'dust', z: r.dist - 120, x: r.x + rnd(-.1, .1), y: 30, vz: r.speed * .5, life: .4, small: true });
  }
  if (r.sp) tgt = r.d.sp.speed;
  if (r.finished) tgt = r.isPlayer ? 3000 : 5200;
  const acc = r.speed < tgt ? (r.sp || r.boost > 0 ? 14000 : 5200) : 7000;
  r.speed = r.speed < tgt ? Math.min(tgt, r.speed + acc * dt) : Math.max(tgt, r.speed - acc * dt);

  // 左右移動，轉彎有一點離心力
  r.x += (inp.steer || 0) * (r.sp ? 1.9 : 1.45) * dt;
  r.x -= segAt(Math.floor(r.dist / SEG)).curve * (r.speed / 10000) * (r.speed / 10000) * dt * .1;
  r.x = clamp(r.x, -1.45, 1.45);
  r.dist += r.speed * dt;
  r.anim += dt * (2 + r.speed / 900);
  const stp = Math.floor(r.anim);
  // 腳步聲：只有衝刺時才有，而且很小聲，平常跑步不吵
  if (stp !== r._stp) { r._stp = stp; if (r.isPlayer && sprinting && stp % 2 === 0) SND.play('step', .35, 1.2); }
  r.gauge = Math.min(100, r.gauge + (r.isPlayer ? 2.4 : 1.5) * dt);
  if (r.isPlayer && r.gauge >= 100 && !r._full) SND.play('ready', .7);
  r._full = r.gauge >= 100;

  // 出手判定在動作進行到一半時
  if (r.atkT > 0) { r.atkT -= dt * (r.isPlayer ? 1.5 : 1); if (!r.atkHit && r.atkT < .22) { r.atkHit = true; resolveAttack(r); } }

  // 撞到障礙物
  if (!r.sp) for (const ob of OBS) {
    if (ob.broken > 0) continue;
    const dz = wrapRel(ob.z - r.dist);
    if (dz > -r.speed * dt - 10 && dz <= 0 && Math.abs(ob.x - r.x) < ob.w / 2 + .06) {
      if (r.type === 'boss' || r.type === 'kaijin') { breakObs(ob, r.x > ob.x ? -1 : 1); break; }
      r.trip = r.isPlayer ? .35 : .75; r.speed *= r.isPlayer ? .6 : .3; breakObs(ob, r.x > ob.x ? -1 : 1); ob.broken = 6;
      if (r.isPlayer) { shake = .25; SND.play('trip', .8); say(r, pick(['哎呀！', '誰放的跨欄！', '痛痛痛…']), 1.2); }
      break;
    }
  }
}

function update(dt) {
  // 起跑倒數
  if (S.count > 0) {
    const before = Math.ceil(S.count); S.count -= dt; const after = Math.ceil(S.count);
    if (after !== before && after > 0 && after <= 3) SND.play('beep');
    if (S.count <= 0) { SND.play('go'); SND.play('gun', .8); }
    return;
  }
  const me = S.me, R = S.R;
  if (me.ko || me.sp || me.trip > 0 || me.finished) me.queuedSide = 0;
  else if (pressed.atkl || pressed.atkr) me.queuedSide = pressed.atkr ? 1 : -1;
  punchT += dt; smackN = 0;
  if (hitStop > 0) {   // 命中停頓：人和跑道凍住，特效照常
    hitStop -= dt;
    for (const f of S.fx) if (f.fol) f.t = Math.min(f.life * .98, f.t + dt);
    for (const n of S.nums) n.t = Math.min(.85, n.t + dt);
    return;
  }
  zoomP *= Math.pow(.00002, dt);
  S.t += dt;
  const pin = me.finished ? { up: false, down: false, steer: 0 } : playerInput();
  if (!me.finished) {
    if (pressed.sp && special(me)) me.queuedSide = 0;
    const held = keys.atkl && keys.atkr ? me.atkSide : keys.atkl ? -1 : keys.atkr ? 1 : 0;
    const side = me.queuedSide || held;
    if (side && me.atkCd <= 0 && attack(me, side)) me.queuedSide = 0;
  }
  for (const r of R) updateRunner(r, dt, r.isPlayer ? pin : aiInput(r, dt));
  // 互相推擠，不會疊在一起
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j]; if (a.ko || b.ko) continue;
    const dz = wrapRel(a.dist - b.dist); if (dz > 160 || dz < -160) continue;
    const dx = a.x - b.x, mn = .12 * Math.max(a.scale, b.scale);
    if (Math.abs(dx) < mn) { const p = (mn - Math.abs(dx)) * .5 * (dx >= 0 ? 1 : -1); a.x += p; b.x -= p; }
  }
  // 圈數與終點
  for (const r of R) {
    const lap = Math.floor(r.dist / LEN);
    if (lap > r.lap) {
      r.lap = lap;
      if (r.isPlayer && lap < LAPS) {
        S.banner = { t: lap === LAPS - 1 ? '最後一圈' : '第 ' + (lap + 1) + ' 圈', sub: lap === LAPS - 1 ? '最後衝刺！擋路的全部打飛！' : '還剩 ' + (LAPS - lap) + ' 圈・擊破 ' + me.kos + ' 人', t0: 0 };
        SND.play('bell', .8);
        if (lap === LAPS - 1) SND.setTempo(1.15);
      }
    }
    if (!r.finished && !r.ko && r.dist >= LAPS * LEN) {
      r.finished = true; r.finishT = S.t; if (r.type !== 'minion') S.placeOrder.push(r);
      if (r.isPlayer) { S.over = .01; SND.play('finish'); S.msg = { t: '終點！第 ' + S.placeOrder.length + ' 名', life: 3 }; SND.music(S.placeOrder.length <= 3 ? 'win' : 'lose'); }
    }
  }
  // 超越字卡、怪人從後面逼近的警告
  if (!me.finished) for (const o of R) {
    if (o === me || o.type === 'minion') continue;
    const ahead = o.dist > me.dist;
    if (o._ahead != null && o._ahead !== ahead && Math.abs(o.dist - me.dist) < 600 && S.t - (o._passT || -9) > 3) {
      o._passT = S.t;
      if (ahead) addFeed(o.name, o.key, '被超越', '#6d4c9f', 0, false);
      else { addFeed(o.name, o.key, '超越', '#2e9e4f', 20, o.type !== 'hero'); me.pts += 20; }
    }
    o._ahead = ahead;
    if ((o.type === 'kaijin' || o.type === 'boss') && !o.ko) {
      const behind = me.dist - o.dist;
      if (behind > 0 && behind < 2000 && o.speed > me.speed + 200 && S.t - (o._warnT || -99) > 25) { o._warnT = S.t; S.warn = { t: '⚠ ' + o.name + '逼近！', life: 2.4, t0: 0 }; SND.play('siren', .6); }
    }
  }
  if (S.warn) { S.warn.life -= dt; S.warn.t0 += dt; if (S.warn.life <= 0) S.warn = null; }
  if (S.banner) { S.banner.t0 += dt; if (S.banner.t0 > 2) S.banner = null; }
  if (S.over > 0) { S.over += dt; if (S.over > 3 && !S.resultShown) showResult(); }
  updateProj(dt);
  updateTutorial(dt);
  for (const f of S.fx) { f.t += dt; if (f.fol) { f.z = f.fol.dist; f.x = f.fol.x; } if (f.vz != null) { f.z += f.vz * dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; } }
  S.fx = S.fx.filter(f => f.t < f.life); if (S.fx.length > 300) S.fx.splice(0, S.fx.length - 300);
  for (const n of S.nums) n.t += dt; S.nums = S.nums.filter(n => n.t < .9);
  for (const f of S.feed) { f.life -= dt; f.t += dt; } S.feed = S.feed.filter(f => f.life > 0);
  if (S.comboPop != null) S.comboPop += dt;
  if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
  if (S.targetT > 0) S.targetT -= dt;
  for (const ob of OBS) if (ob.broken > 0) {
    ob.broken -= dt; ob.vh -= 3600 * dt; ob.h = Math.max(0, ob.h + ob.vh * dt); ob.x += ob.vx * dt; ob.vx *= .97; ob.rot += dt * 8;
    if (ob.broken <= 0) { ob.h = 0; ob.x = clamp(ob.x, -.9, .9); ob.rot = 0; }
  }
  if (S.msg) { S.msg.life -= dt; if (S.msg.life <= 0) S.msg = null; }
  if (S.boostMsg > 0) S.boostMsg -= dt / .9;
  // 鏡頭：跟著主角，衝刺時視角變廣
  S.camX = lerp(S.camX, me.x * ROADW, 1 - Math.pow(.0005, dt));
  camD += (CAMD - .05 * clamp((me.speed - 8000) / 2400, 0, 1) - .03 * clamp((me.speed - 10400) / 4000, 0, 1) - camD) * Math.min(1, dt * 4);
  S.bgOff += segAt(Math.floor(me.dist / SEG)).curve * me.speed * dt * .0012;
  S.cloudOff += dt * 6;
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);
}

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
/* ============================================================
   第 14 章：HUD——「竹仁國小運動會」風格
   上方木框黑板記分板（號碼布、血量、體力、竹節絕招量表、圈數、時間）
   下面一條跑道進度條；左側便利貼擊破紀錄；右側紅色連擊印章；
   紅布條圈數、司令台大聲公廣播、起跑口令「各就各位、預備、砰！」
   ============================================================ */
const UI = {
  wood: '#8a5a2e', woodDark: '#5b3716', board: '#2f5a3c', board2: '#264a31',
  chalk: '#f4f1e6', chalkDim: '#c9d8c4', red: '#c62828', gold: '#f2b705',
  bamboo: '#6fbf3c', bambooDark: '#3d7a22', paper: '#fdf6e3', ink: '#2b2118',
};
const HUD_FONT = '"jf-openhuninn-2.0","PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
function txt(t, x, y, size, col, align, stroke) {
  g.font = size + 'px ' + FONT; g.textAlign = align || 'left'; g.lineJoin = 'round';
  g.lineWidth = stroke == null ? Math.max(3, size * .22) : stroke; g.strokeStyle = OUT; if (g.lineWidth > 0) g.strokeText(t, x, y);
  g.fillStyle = col; g.fillText(t, x, y);
}
// 粉筆字：黑板上用，沒有外框，帶一點粉筆的模糊感
function chalk(t, x, y, size, col, align) {
  g.font = size + 'px ' + HUD_FONT; g.textAlign = align || 'left';
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillText(t, x + 1, y + 1);
  g.fillStyle = col || UI.chalk; g.fillText(t, x, y);
}
function rr(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function portrait(key, x, y, s, round) {
  const im = IMG['port_' + key];
  g.save();
  if (round) { g.beginPath(); g.arc(x + s / 2, y + s / 2, s / 2, 0, 7); g.clip(); }
  g.fillStyle = '#d7ecd0'; g.fillRect(x, y, s, s);
  if (im) { g.imageSmoothingEnabled = true; g.drawImage(im, x, y, s, s); }
  else { g.fillStyle = CH[key].col; g.beginPath(); g.arc(x + s / 2, y + s / 2, s * .35, 0, 7); g.fill(); }
  g.restore();
  g.strokeStyle = UI.ink; g.lineWidth = 3;
  if (round) { g.beginPath(); g.arc(x + s / 2, y + s / 2, s / 2, 0, 7); g.stroke(); } else g.strokeRect(x, y, s, s);
}
function fmtT(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
function rankOrder() { return S.placeOrder.concat(S.R.filter(r => !r.finished && r.type !== 'minion').sort((a, b) => b.dist - a.dist)); }

// 粉筆畫的長條（血量、體力）
function chalkBar(x, y, w, h, v, col, label) {
  g.strokeStyle = UI.chalkDim; g.lineWidth = 2; rr(x, y, w, h, 4); g.stroke();
  const fw = Math.max(0, (w - 4) * clamp(v, 0, 1));
  g.fillStyle = col; rr(x + 2, y + 2, fw, h - 4, 3); g.fill();
  // 粉筆斜線紋路
  g.save(); rr(x + 2, y + 2, fw, h - 4, 3); g.clip(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2;
  for (let i = -h; i < fw; i += 7) { g.beginPath(); g.moveTo(x + 2 + i, y + h); g.lineTo(x + 2 + i + h, y); g.stroke(); }
  g.restore();
  if (label) chalk(label, x - 26, y + h - 2, 17, UI.chalk);
}
// 竹節絕招量表：5 節竹子依序長滿，滿了會閃金光
function bambooGauge(x, y, w, h, v, full) {
  const n = 5, seg = w / n;
  for (let i = 0; i < n; i++) {
    const sx = x + i * seg, f = clamp(v * n - i, 0, 1);
    g.fillStyle = '#1d3a26'; rr(sx + 1, y, seg - 4, h, 5); g.fill();
    if (f > 0) {
      const gr = g.createLinearGradient(0, y, 0, y + h);
      if (full) { const b = .5 + Math.sin(S.t * 10) * .5; gr.addColorStop(0, '#fff6c2'); gr.addColorStop(1, b > .5 ? '#f2b705' : '#e08a00'); }
      else { gr.addColorStop(0, '#b6f07c'); gr.addColorStop(1, UI.bambooDark); }
      g.fillStyle = gr; rr(sx + 1, y, (seg - 4) * f, h, 5); g.fill();
    }
    g.strokeStyle = UI.ink; g.lineWidth = 2; rr(sx + 1, y, seg - 4, h, 5); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(sx + seg - 6, y - 2, 3, h + 4);   // 竹節
  }
}

// 上方記分板
function drawScoreboard(me, place, total) {
  const x = 6, y = 6, w = Math.min(W - 12, 560), h = 92;
  // 木框＋黑板
  g.fillStyle = UI.woodDark; rr(x, y, w, h, 10); g.fill();
  g.fillStyle = UI.wood; rr(x + 3, y + 2, w - 6, h - 6, 8); g.fill();
  const bg = g.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, UI.board); bg.addColorStop(1, UI.board2);
  g.fillStyle = bg; rr(x + 9, y + 8, w - 18, h - 18, 4); g.fill();
  // 左邊：號碼布（頭像＋名次）
  const bx = x + 14, by = y + 11, bw = 116, bh = 70;
  g.save(); g.translate(bx + bw / 2, by + bh / 2); g.rotate(-.03);
  g.fillStyle = UI.paper; rr(-bw / 2, -bh / 2, bw, bh, 4); g.fill(); g.strokeStyle = '#b9ad94'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#9aa0a6'; for (const [px, py] of [[-bw / 2 + 6, -bh / 2 + 6], [bw / 2 - 6, -bh / 2 + 6], [-bw / 2 + 6, bh / 2 - 6], [bw / 2 - 6, bh / 2 - 6]]) { g.beginPath(); g.arc(px, py, 3, 0, 7); g.fill(); }   // 別針
  g.restore();
  portrait(me.key, bx + 6, by + 9, 50, true);
  g.fillStyle = UI.red; g.font = '900 40px ' + FONT; g.textAlign = 'center'; g.fillText(String(place), bx + 89, by + 44);
  g.fillStyle = UI.ink; g.font = '12px ' + HUD_FONT; g.fillText('名 / ' + total, bx + 89, by + 62);
  // 中間：血量、體力、絕招竹節
  const mx = x + 166;
  chalkBar(mx, y + 14, 196, 16, me.hp / me.hpMax, me.hp / me.hpMax < .3 ? '#ff6b5e' : '#e8574a', '血');
  chalkBar(mx, y + 38, 196, 12, me.stam / 100, me.tired ? (Math.floor(S.t * 6) % 2 ? '#e08a7a' : '#8c8c8c') : '#7cc6f2', me.tired ? '累' : '力');
  const full = me.gauge >= 100 && !me.sp;
  chalk('絕', mx - 26, y + 75, 17, full ? UI.gold : UI.chalk);
  bambooGauge(mx, y + 58, 196, 18, me.gauge / 100, full);
  // 右邊：圈數、碼錶、擊破、分數
  const rx = x + w - 14;
  chalk('第 ' + Math.min(LAPS, Math.floor(me.dist / LEN) + 1) + '/' + LAPS + ' 圈', rx, y + 30, 20, UI.chalk, 'right');
  chalk('⏱ ' + fmtT(S.t), rx, y + 54, 18, UI.chalk, 'right');
  chalk('擊破 ' + me.kos + '・' + me.pts + '分', rx, y + 77, 15, '#ffe08a', 'right');
}

// 記分板下面：跑道進度條（這一圈跑到哪裡，所有人的位置一目了然）
function drawLapStrip(me) {
  const x = 22, y = 104, w = Math.min(W - 44, 516), h = 16;
  g.fillStyle = UI.ink; rr(x - 3, y - 3, w + 6, h + 6, 9); g.fill();
  g.fillStyle = '#c9564a'; rr(x, y, w, h, 7); g.fill();
  g.strokeStyle = '#fdfaf2'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 4, y + h / 2); g.lineTo(x + w - 4, y + h / 2); g.stroke();
  // 終點旗（右端）
  g.fillStyle = '#fff'; g.fillRect(x + w - 8, y, 8, h); g.fillStyle = '#111';
  for (let i = 0; i < 4; i++) g.fillRect(x + w - 8 + (i % 2) * 4, y + i * 4, 4, 4);
  const pos = r => x + 6 + (w - 18) * ((((r.dist % LEN) + LEN) % LEN) / LEN);
  for (const r of S.R) {
    if (r.isPlayer) continue;
    const px = pos(r), big = r.type === 'boss' || r.type === 'kaijin';
    g.fillStyle = r.type === 'minion' ? 'rgba(255,255,255,.55)' : r.col;
    g.beginPath(); g.arc(px, y + h / 2, r.type === 'minion' ? 2 : big ? 5 : 4, 0, 7); g.fill();
    if (big) { g.strokeStyle = UI.ink; g.lineWidth = 1.5; g.stroke(); }
  }
  // 玩家：頭像小圓牌＋三角箭頭
  const px = pos(me);
  g.fillStyle = UI.gold; g.beginPath(); g.moveTo(px - 6, y - 2); g.lineTo(px + 6, y - 2); g.lineTo(px, y + 6); g.fill();
  portrait(me.key, px - 13, y - 30, 26, true);
}

// 左側便利貼：擊破紀錄，從左邊貼上來，微微歪斜
const NOTE_COL = ['#fff59d', '#ffcdd2', '#c8e6c9', '#bbdefb'];
function drawNotes() {
  let ny = 176;
  S.feed.forEach((f, i) => {
    const tin = Math.min(1, f.t / .2), slide = (1 - tin) * (1 - tin) * -200;
    g.save(); g.globalAlpha = clamp(f.life * 2, 0, 1);
    g.translate(14 + slide, ny); g.rotate((i % 2 ? 1 : -1) * .04);
    const w = 178, h = 34;
    g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(3, 3, w, h);
    g.fillStyle = NOTE_COL[(f.seed = f.seed ?? Math.floor(Math.random() * 4))]; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(w / 2 - 18, -5, 36, 10);    // 膠帶
    g.font = '14px ' + HUD_FONT; g.textAlign = 'left'; g.fillStyle = f.tagCol; g.fillText(f.tag, 8, 22);
    const tw = g.measureText(f.tag).width;
    g.fillStyle = UI.ink; g.font = (f.big ? '15px ' : '14px ') + HUD_FONT; g.fillText(f.name, 14 + tw, 22);
    if (f.pts) { g.textAlign = 'right'; g.fillStyle = '#b71c1c'; g.fillText('+' + f.pts, w - 7, 22); }
    g.restore(); ny += 40;
  });
}

// 右側紅色連擊印章
function drawStamp() {
  if (S.combo < 2) return;
  const cp = S.comboPop == null ? 1 : S.comboPop, sc = cp < .12 ? 1.8 - cp * 6.6 : 1;
  g.save(); g.translate(W - 74, 196); g.rotate(-.22); g.scale(sc, sc); g.globalAlpha = cp < .12 ? .6 : .92;
  g.strokeStyle = UI.red; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 46, 0, 7); g.stroke();
  g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 39, 0, 7); g.stroke();
  g.fillStyle = UI.red; g.textAlign = 'center'; g.font = '900 40px ' + FONT; g.fillText(String(S.combo), 0, 10);
  g.font = '15px ' + HUD_FONT; g.fillText('連擊', 0, 30); g.fillText(S.combo >= 10 ? '超神' : S.combo >= 5 ? '漂亮' : '不錯', 0, -22);
  g.restore();
}

// 鎖定中的目標：掛在右側的小名牌
function drawTargetTag() {
  if (!S.target || S.targetT <= 0) return;
  const t = S.target, x = W - 176, y = 260;
  g.save(); g.globalAlpha = Math.min(1, S.targetT * 2);
  g.strokeStyle = UI.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 84, y - 12); g.lineTo(x + 84, y); g.stroke();
  g.fillStyle = UI.paper; rr(x, y, 168, 46, 8); g.fill(); g.stroke();
  portrait(t.key, x + 6, y + 6, 34, true);
  g.fillStyle = UI.ink; g.font = '14px ' + HUD_FONT; g.textAlign = 'left'; g.fillText(t.name, x + 46, y + 20);
  g.fillStyle = '#ddd'; g.fillRect(x + 46, y + 28, 112, 9);
  g.fillStyle = '#e8574a'; g.fillRect(x + 46, y + 28, 112 * clamp(t.hp / t.hpMax, 0, 1), 9);
  g.strokeRect(x + 46, y + 28, 112, 9);
  g.restore();
}

// 大字：奶油色字＋竹綠粗邊＋紅色落地影（和原版的橘色漸層區隔）
function bigWord(t, y, size, p, opt) {
  opt = opt || {};
  const s = p < .15 ? .5 + p / .15 * .6 : p < .25 ? 1.1 - (p - .15) : 1, a = p > .8 ? (1 - p) / .2 : 1;
  g.save(); g.globalAlpha = clamp(a, 0, 1); g.translate(W / 2, y); g.scale(s, s);
  g.font = '900 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.fillStyle = opt.shadow || '#8e1b1b'; g.fillText(t, 4, 6);
  g.lineWidth = size * .22; g.strokeStyle = opt.edge || '#1f4d2b'; g.strokeText(t, 0, 0);
  g.fillStyle = opt.fill || '#fff8e1'; g.fillText(t, 0, 0);
  g.restore(); g.textBaseline = 'alphabetic';
}

// 起跑口令：各就各位 → 預備 → 砰！
function drawStartCall() {
  if (S.count > 0) {
    const n = Math.ceil(S.count), p = 1 - (S.count - n + 1);
    const word = n >= 3 ? '各就各位' : '預備';
    // 白色圓形碼錶面
    g.save(); g.translate(W / 2, 300);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(4, 6, 78, 0, 7); g.fill();
    g.fillStyle = UI.paper; g.beginPath(); g.arc(0, 0, 78, 0, 7); g.fill();
    g.strokeStyle = UI.ink; g.lineWidth = 6; g.stroke();
    g.strokeStyle = UI.red; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke();
    g.fillStyle = UI.ink; g.fillRect(-8, -92, 16, 14);
    g.fillStyle = UI.ink; g.font = '900 84px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n <= 3 ? String(n) : '', 0, 6);
    g.restore(); g.textBaseline = 'alphabetic';
    bigWord(word, 168, 52, Math.min(.5, p));
  } else if (S.t < 1.2) {
    // 砰！鋸齒爆炸框＋煙霧
    const p = S.t / 1.2;
    g.save(); g.translate(W / 2, 280); g.globalAlpha = p > .75 ? (1 - p) / .25 : 1;
    g.fillStyle = 'rgba(220,220,220,.8)';
    for (let i = 0; i < 7; i++) { const a = i / 7 * 7, r = 70 + p * 90; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r * .6, 26 + p * 30, 0, 7); g.fill(); }
    const sc = p < .12 ? .4 + p / .12 * .8 : 1.2 - Math.min(.2, (p - .12));
    g.scale(sc, sc); g.rotate(-.08);
    g.fillStyle = '#fff59d'; g.strokeStyle = UI.ink; g.lineWidth = 6; g.beginPath();
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, r = i % 2 ? 72 : 118; g.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * .8); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = UI.red; g.font = '900 78px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('砰！', 0, 4);
    g.restore(); g.textBaseline = 'alphabetic';
  }
}

// 圈數紅布條：從上方垂下來
function drawClothBanner() {
  const b = S.banner; if (!b) return;
  const p = b.t0 / 2, drop = p < .15 ? 1 - Math.pow(1 - p / .15, 3) : p > .85 ? 1 - (p - .85) / .15 : 1;
  const y = -120 + drop * 268, w = 430, h = 74, x = W / 2 - w / 2;
  g.save();
  g.strokeStyle = '#6d4c2f'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 20, y); g.lineTo(x + 40, y - 200); g.moveTo(x + w - 20, y); g.lineTo(x + w - 40, y - 200); g.stroke();
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 6, y + 8, w, h);
  g.fillStyle = UI.red; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < w; i += 22) g.fillRect(x + i, y, 2, h);   // 布紋
  g.fillStyle = '#fff'; g.font = '900 40px ' + FONT; g.textAlign = 'center'; g.fillText(b.t + '　加油！', W / 2, y + 50);
  g.fillStyle = UI.paper; rr(x + 40, y + h + 6, w - 80, 28, 6); g.fill();
  g.fillStyle = UI.ink; g.font = '16px ' + HUD_FONT; g.fillText(b.sub, W / 2, y + h + 26);
  g.restore();
}

// 司令台大聲公廣播（怪人從後面追上來的警告）
function drawBroadcast() {
  const wn = S.warn; if (!wn) return;
  const a = Math.min(1, wn.t0 * 5, wn.life * 3), x = 70, y = 140;
  g.save(); g.globalAlpha = a;
  const t = wn.t.replace('⚠ ', '');
  g.font = '16px ' + HUD_FONT; const w = g.measureText('廣播：' + t).width + 30;
  g.fillStyle = UI.paper; g.strokeStyle = UI.ink; g.lineWidth = 3; rr(x, y, w, 32, 16); g.fill(); g.stroke();
  g.fillStyle = UI.red; g.textAlign = 'left'; g.fillText('廣播：', x + 14, y + 22);
  g.fillStyle = UI.ink; g.fillText(t, x + 14 + g.measureText('廣播：').width, y + 22);
  // 大聲公
  const shake = Math.sin(wn.t0 * 30) * 2;
  g.translate(x - 30, y + 16 + shake); g.fillStyle = '#e0e0e0'; g.strokeStyle = UI.ink; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-14, -7); g.lineTo(14, -18); g.lineTo(14, 18); g.lineTo(-14, 7); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = UI.red; g.fillRect(-22, -7, 9, 14); g.strokeRect(-22, -7, 9, 14);
  g.strokeStyle = UI.red; g.lineWidth = 2; for (let i = 1; i <= 2; i++) { g.beginPath(); g.arc(16, 0, 6 + i * 6, -.7, .7); g.stroke(); }
  g.restore();
}

function drawSpeedLines(a, sides) {
  g.save(); g.globalAlpha = .7 * a; g.strokeStyle = '#fff'; g.lineCap = 'round';
  const cx = W / 2, cy = H * .5, t = performance.now() / 1000;
  for (let i = 0; i < 22; i++) {
    const an = i / 22 * Math.PI * 2 + Math.sin(i * 7.3) * .1, ph = (t * 3 + i * .37) % 1;
    if (sides && Math.abs(Math.cos(an)) < .62) continue;
    const r0 = 210 + ph * 330, r1 = r0 + 70 + (i % 3) * 40;
    g.lineWidth = 2 + (i % 3) * 2; g.beginPath(); g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0 * .72); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * .72); g.stroke();
  }
  g.restore();
}

function drawHUD() {
  const me = S.me, order = rankOrder(), place = order.indexOf(me) + 1, total = order.length;
  // 速度線先畫，才不會蓋到記分板
  if (me.boost > 0) drawSpeedLines(Math.min(1, me.boost * 2));
  else if (!me.ko && me.speed > 7400) drawSpeedLines(clamp((me.speed - 7400) / 2600, 0, 1) * .55, true);   // 3D 版：速度線更明顯
  drawScoreboard(me, place, total);
  drawLapStrip(me);
  drawNotes();
  drawStamp();
  drawTargetTag();
  drawBroadcast();
  drawStartCall();
  if (S.boostMsg > 0) bigWord('加速！', 255, 52, 1 - S.boostMsg, { fill: '#e8ffd6' });
  if (S.msg) bigWord(S.msg.t, 345, 40, .5);
  drawClothBanner();
  const full = me.gauge >= 100 && !me.sp, bs = $('bSp');
  bs.classList.toggle('full', full); $('spPct').textContent = full ? 'OK!' : Math.floor(me.gauge) + '%';
}


/* ============================================================
   第 14-2 章：新手引導（前兩場比賽在畫面下方提示操作）
   ============================================================ */
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const TUT = [
  { txt: IS_TOUCH ? '按「▶右打」把旁邊的考卷小怪打飛！' : '按 C 右打、Z 左打，把考卷小怪打飛！', done: me => me.kos >= 1, max: 25 },
  { txt: IS_TOUCH ? '搖桿往上推可以衝刺，體力用完會累喔' : '按 ↑ 衝刺，體力用完會累喔', done: me => me._spr, max: 15 },
  { txt: IS_TOUCH ? '絕招集滿了！按粉紅色的「絕招」' : '絕招集滿了！按 X 放絕招', done: me => !!me.sp, max: 20, wait: me => me.gauge >= 100 },
];
function startTutorial() { S.tut = store.get('runs', 0) < 2 ? { i: 0, t: 0 } : null; }
function updateTutorial(dt) {
  const tu = S.tut; if (!tu || tu.i >= TUT.length || S.count > 0) return;
  const step = TUT[tu.i];
  if (step.wait && !step.wait(S.me)) return;           // 還沒到該教的時候
  tu.t += dt;
  if (step.done(S.me) || tu.t > step.max) { tu.i++; tu.t = 0; if (tu.i <= TUT.length) SND.play('click', .6); }
}
function drawTutorial() {
  const tu = S.tut; if (!tu || tu.i >= TUT.length || S.count > 0) return;
  const step = TUT[tu.i]; if (step.wait && !step.wait(S.me)) return;
  const a = Math.min(1, tu.t * 4), bob = Math.sin(S.t * 5) * 3;
  g.save(); g.globalAlpha = a; g.font = '20px ' + FONT;
  const w = g.measureText(step.txt).width + 40, x = W / 2 - w / 2, y = H - 150 + bob;
  g.fillStyle = OUT; g.beginPath(); g.roundRect(x - 3, y - 3, w + 6, 50, 25); g.fill();
  g.fillStyle = '#fffbe0'; g.beginPath(); g.roundRect(x, y, w, 44, 22); g.fill();
  g.textAlign = 'center'; g.fillStyle = OUT; g.fillText(step.txt, W / 2, y + 29);
  g.restore();
}

/* ============================================================
   第 14-3 章：最佳紀錄（存在瀏覽器裡，換電腦或清除資料就會不見）
   ============================================================ */
const store = {
  get(k, d) { try { const v = localStorage.getItem('zhuren_' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('zhuren_' + k, JSON.stringify(v)); } catch (_) {} },
};
// 比較這一場和最佳紀錄，回傳破紀錄的項目
function saveBest(hero, run) {
  const best = store.get('best_' + hero, null), news = [];
  const merged = best ? { ...best } : {};
  if (run.finished && (!best || !best.time || run.time < best.time)) { merged.time = run.time; if (best) news.push('最快時間'); }
  if (!best || run.place < best.place) { merged.place = run.place; if (best) news.push('最佳名次'); }
  if (!best || run.pts > best.pts) { merged.pts = run.pts; if (best) news.push('最高分'); }
  if (!best || run.combo > best.combo) { merged.combo = run.combo; if (best) news.push('最高連擊'); }
  store.set('best_' + hero, merged);
  store.set('runs', store.get('runs', 0) + 1);
  return { best: merged, news, first: !best };
}

/* ============================================================
   第 15 章：畫面流程（標題、選角、暫停、結算）
   ============================================================ */
// 標題與選角畫面的背景：一群人慢慢跑
function startDemo() {
  OBS = [];
  const R = HEROES.concat(['pillow', 'mosquito', 'lunch', 'boss']).map((k, i) => makeRunner(k, false, i % LANES, 500 + i * 450));
  for (let i = 0; i < 12; i++) R.push(makeRunner('minion', false, i % LANES, rnd(300, 6000)));
  const me = makeRunner('arin', false, 2, 0); R.push(me);
  S = { R, me, t: 0, count: 0, fx: [], proj: [], nums: [], feed: [], camX: 0, bgOff: 0, cloudOff: 0, placeOrder: [], demo: true };
  camD = CAMD; zoomP = 0; punchT = 9;
}
function updateDemo(dt) {
  S.t += dt;
  for (const r of S.R) { r.speed = 5200 + (r === S.me ? 0 : (r.cruise % 7) * 60); r.dist += r.speed * dt; r.anim += dt * (2 + r.speed / 900); }
  S.bgOff += segAt(Math.floor(S.me.dist / SEG)).curve * S.me.speed * dt * .0012; S.cloudOff += dt * 6;
}
function showResult() {
  S.resultShown = true;
  const order = rankOrder(), me = S.me, place = order.indexOf(me) + 1;
  // 成績單：前三名先頒一張獎狀
  const award = ['', '第一名', '第二名', '第三名'][place] || '';
  $('resT').textContent = award ? me.name + ' 同學，表現優異！' : '第 ' + place + ' 名，下次再加油！';
  $('resStamp').textContent = place === 1 ? '冠軍' : place <= 3 ? '優秀' : '完賽';
  const cert = award ? `<div class="cert"><b>獎狀</b><div style="margin-top:4px">${me.name} 同學參加竹仁國小運動會大亂鬥<br>榮獲 <span style="color:#c62828;font-size:22px;font-weight:900">${award}</span>，特頒此狀，以資鼓勵。</div></div>` : '';
  let rows = '<tr style="color:#8a6d3b"><td>名次</td><td>選手</td><td>時間</td><td>擊破</td></tr>';
  order.slice(0, 11).forEach((r, i) => { rows += `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${r.finished ? fmtT(r.finishT) : '—'}</td><td>${r.kos}</td></tr>`; });
  // 最佳紀錄：和這個角色以前的成績比較
  const rec = saveBest(me.key, { finished: me.finished, time: me.finishT, place, pts: me.pts, combo: S.bestCombo });
  const b = rec.best;
  const newTxt = rec.news.length ? `<div style="margin-top:6px;color:#2e6417;font-size:20px;font-weight:900">★ 新紀錄：${rec.news.join('、')}！</div>` : '';
  if (rec.news.length) SND.play('ready');
  $('resBody').innerHTML = cert + `<table>${rows}</table>` +
    `<div style="margin-top:8px">分數 <b>${me.pts}</b>　擊破 <b>${me.kos}</b>　最高 <b>${S.bestCombo}</b> 連擊　被擊倒 <b>${me.downs}</b> 次</div>${newTxt}` +
    `<div style="margin-top:6px;color:#6d5a3a;font-size:15px">${me.name}的最佳紀錄：${b.time ? fmtT(b.time) : '—'}・第 ${b.place} 名・${b.pts} 分・${b.combo} 連擊</div>`;
  $('resPoster').style.display = POSTER[me.key] ? '' : 'none'; if (POSTER[me.key]) $('resPoster').src = POSTER[me.key];
  $('result').classList.add('on'); $('ctl').classList.remove('on');
  state = 'result';
}
function bestLine(k) {
  const b = store.get('best_' + k, null);
  return b ? `<div class="mv" style="color:#8e1b1b;margin-top:2px">最佳：${b.time ? fmtT(b.time) : '—'}・第 ${b.place} 名・${b.pts} 分</div>` : '';
}
function buildSelect() {
  const box = $('cards'); box.innerHTML = '';
  for (const k of HEROES) {
    const h = CH[k], d = document.createElement('div'); d.className = 'card' + (k === heroSel ? ' sel' : '');
    const src = PORT_SRC(k);
    d.innerHTML = `${src ? `<img class="pic" src="${src}">` : `<div class="pic" style="background:${h.col}"></div>`}<div class="nm pop">${h.name}</div>`;
    d.onclick = () => { heroSel = k; SND.play('click'); SND.play(h.atk.sfx, .8); document.querySelectorAll('.card').forEach(c => c.classList.remove('sel')); d.classList.add('sel'); showDetail(k); };
    box.appendChild(d);
  }
  showDetail(heroSel);
}
// 選角畫面下方：選到的角色的招式說明和最佳紀錄
function showDetail(k) {
  const h = CH[k];
  $('detail').innerHTML = `<div class="dn pop">${h.name}　<span style="font-size:18px">血量 ${h.hp}</span></div><div class="card"><div class="mv" style="background:none">${h.desc}</div></div>${bestLine(k)}`.replace('<div class="card">', '<div>');
}
function go() { SND.play('click'); $('select').classList.remove('on'); $('result').classList.remove('on'); $('ctl').classList.add('on'); startRace(); }
function toSelect() { SND.pauseAll(false); SND.play('click'); $('result').classList.remove('on'); $('pause').classList.remove('on'); $('ctl').classList.remove('on'); S = null; state = 'select'; paused = false; $('select').classList.add('on'); buildSelect(); SND.music('title'); }
function toggleMute() { $('bMute').textContent = SND.toggleMute() ? '🔇' : '🔊'; }
$('bStart').onclick = () => { SND.play('click'); $('title').classList.remove('on'); $('select').classList.add('on'); state = 'select'; buildSelect(); };
$('bGo').onclick = go;
$('bAgain').onclick = go;
$('bSel').onclick = toSelect;
$('bPause').onclick = () => { if (state !== 'race' || paused) return; paused = true; $('pause').classList.add('on'); SND.pauseAll(true); };
$('bResume').onclick = () => { paused = false; $('pause').classList.remove('on'); SND.pauseAll(false); last = performance.now(); };
// 切到別的分頁或 App：比賽中自動暫停；不在比賽中就只讓聲音停住
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'race' && S && !S.demo) $('bPause').onclick(); else SND.pauseAll(true); }
  else if (!paused) SND.pauseAll(false);
});
$('bQuit').onclick = toSelect;
$('bMute').onclick = toggleMute;


/* ============================================================
   第 16 章：縮放、主迴圈與啟動（3D 版）
   ============================================================ */
// 介面：高度固定 540，寬度跟著螢幕比例；3D 畫面鋪滿整個視窗
function fit() {
  HS = innerHeight / H; W = Math.max(720, innerWidth / HS);
  const wrap = $('wrap'); wrap.style.width = W + 'px'; wrap.style.transform = `scale(${HS})`;
  DPR = Math.min(devicePixelRatio || 1, 2);
  hudCv.width = Math.round(W * HS * DPR); hudCv.height = Math.round(H * HS * DPR);
  hudCv.style.width = W + 'px'; hudCv.style.height = H + 'px';
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  // 手機拿直的：提示轉橫，比賽中自動暫停
  const portrait = IS_TOUCH && innerHeight > innerWidth;
  $('rotate').classList.toggle('on', portrait);
  if (portrait && state === 'race' && !paused) $('bPause').onclick();
}
addEventListener('resize', fit);
// 手機按「報名參賽」時：試著全螢幕並鎖成橫向（Android 可以；iPhone Safari 不支援就略過）
async function goLandscape() {
  if (!IS_TOUCH) return;
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (_) {}
  try { await screen.orientation.lock('landscape'); } catch (_) {}
}
{ const f = $('bStart').onclick; $('bStart').onclick = () => { goLandscape(); f(); }; }
addEventListener('keydown', e => { if (e.code === 'KeyF') perfOn = !perfOn; });

let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  try {
    if (pressed.esc && state === 'race') (paused ? $('bResume') : $('bPause')).onclick();
    if (pressed.mute) toggleMute();
    if (state === 'select' && (pressed.left || pressed.right)) {
      const i = (HEROES.indexOf(heroSel) + (pressed.right ? 1 : HEROES.length - 1)) % HEROES.length;
      document.querySelectorAll('.card')[i].onclick();
    }
    if (pressed.enter) { if (state === 'title') $('bStart').onclick(); else if (state === 'select') go(); else if (state === 'result') go(); }
    if (state === 'race' && S && !S.demo) { if (!paused) update(dt); }
    else if (state === 'result' && S) { for (const r of S.R) updateRunner(r, dt, r.isPlayer ? {} : aiInput(r, dt)); }
    else { if (!S || !S.demo) startDemo(); updateDemo(dt); }
    // 衝刺時腳底揚起的灰塵（3D 版加的，增加速度感）
    if (S && !S.demo && !paused && S.count <= 0 && S.me.speed > 8800 && !S.me.ko && Math.random() < .35)
      addFx({ k: 'dust', z: S.me.dist - 120, x: S.me.x + rnd(-.08, .08), y: 20, vz: S.me.speed * .45, life: .35, small: true });
    if (S) render(paused || hitStop > 0 ? 0 : dt);
  } catch (e) { console.error(e); }
  $('tops').style.display = state === 'race' ? '' : 'none';   // 暫停／靜音鈕只在比賽中顯示
  for (const k in pressed) pressed[k] = false;
  requestAnimationFrame(loop);
}

buildWorld(); fit();
Promise.all([loadAll(), loadModels()]).then(() => {
  $('load').style.display = 'none'; $('title').classList.add('on'); state = 'title';
  SND.music && SND.music('title');
  requestAnimationFrame(loop);
});

// 測試用：給自動化測試讀狀態、快轉
window.__zr = {
  get: () => ({ state, fps: fpsVal, calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
    me: S && S.me && { key: S.me.key, dist: Math.round(S.me.dist), speed: Math.round(S.me.speed), x: +S.me.x.toFixed(2), hp: S.me.hp, stam: Math.round(S.me.stam), gauge: Math.round(S.me.gauge), kos: S.me.kos, lap: Math.floor(S.me.dist / LEN) + 1 },
    count: S && S.count, flying: S ? S.R.filter(r => r.ko && r.ko.h > 0).length : 0, n: S ? S.R.length : 0 }),
  race: k => { heroSel = k || heroSel; $('title').classList.remove('on'); $('select').classList.remove('on'); go(); },
  skip: d => { S.me.dist += d; }, count0: () => { S.count = 0; },
  perf: on => { perfOn = on; },
  sp: () => { S.me.gauge = 100; special(S.me); },
  spAll: () => S.R.filter(r => r.isHero).forEach(r => { r.gauge = 100; special(r); }),
};
