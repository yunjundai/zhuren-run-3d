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
