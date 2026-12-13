/* ============================================================
   竹仁跑跑 連線主機（第 1 步：連線測試版）
   在老師的 Windows 電腦執行；平板連同一個 Wi-Fi，掃 QR Code 進來
   ------------------------------------------------------------
   第 1 章：設定、找出這台電腦在 Wi-Fi 上的網址
   第 2 章：網頁（平板頁 /、大螢幕頁 /host、QR Code、之後的遊戲檔放在 www 資料夾）
   第 3 章：連線管理（加入、斷線重連、量延遲）
   第 4 章：壓力測試：模擬 30 人比賽的資料量（每秒 15 次位置更新）
   第 5 章：啟動
   ============================================================ */
const http = require('http'), os = require('os'), path = require('path'), fs = require('fs');
const { exec, execSync } = require('child_process');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const HOST_HTML = require('./public/host.html');
const JOIN_HTML = require('./public/join.html');

// ------------------------------------------------------------
// 第 1 章：設定
// ------------------------------------------------------------
const PORT = +(process.env.PORT || 8790);
const VERSION = '30 人連線版 1.0';
const BASE = process.pkg ? path.dirname(process.execPath) : __dirname;   // 打包成 exe 時，www 資料夾放在 exe 旁邊
const WWW = path.join(BASE, 'www');
if (process.platform === 'win32') { try { execSync('chcp 65001', { stdio: 'ignore' }); } catch (_) {} }   // 讓命令視窗顯示中文

function lanAddresses() {
  // 找出所有 IPv4 網址；家用與學校 Wi-Fi 通常是 192.168.x.x、10.x.x.x、172.16～31.x.x
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      const virt = /vmware|virtual|vbox|hyper-v|vethernet|docker|wsl|loopback|bluetooth|^utun|^bridge|^awdl|^llw|^anpi/i.test(name);   // 虛擬網卡、Mac 的 VPN／AirDrop 介面
      const priv = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      out.push({ name, address: a.address, score: (priv ? 2 : 0) + (virt ? -3 : 0) + (/wi-?fi|wlan|無線|^en0$/i.test(name) ? 1 : 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
const ADDRS = lanAddresses();
const MAIN_IP = ADDRS.length ? ADDRS[0].address : 'localhost';
const JOIN_URL = `http://${MAIN_IP}:${PORT}/`;

// ------------------------------------------------------------
// 第 2 章：網頁
// ------------------------------------------------------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ico': 'image/x-icon' };
let qrSvg = '';
QRCode.toString(JOIN_URL, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(s => { qrSvg = s; });
const hasGame = () => fs.existsSync(path.join(WWW, 'index.html'));
const isLocal = req => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  if (url === '/' || url === '/join') return send(200, MIME['.html'], JOIN_HTML);
  if (url === '/host' || url === '/test') {
    // 大螢幕頁只給這台電腦自己開（避免學生的平板開到老師的控制台）
    if (!isLocal(req)) return send(403, MIME['.html'], '<meta charset="utf-8"><h2 style="font-family:sans-serif">大螢幕頁只能在主機電腦上開喔</h2>');
    // /host：有遊戲就打開「大螢幕比賽頁」；/test：連線測試頁
    if (url === '/host' && hasGame()) { res.writeHead(302, { Location: '/index.html?net=host' }); return res.end(); }
    return send(200, MIME['.html'], HOST_HTML);
  }
  if (url === '/qr.svg') return send(200, MIME['.svg'], qrSvg);
  if (url === '/game' || url === '/game/') { res.writeHead(302, { Location: '/index.html' }); return res.end(); }   // www 裡的 3D 遊戲（目前是單人版）
  if (url === '/hasgame') return send(200, MIME['.json'], JSON.stringify({ ok: hasGame() }));
  if (url === '/info') return send(200, MIME['.json'], JSON.stringify({ version: VERSION, joinUrl: JOIN_URL, addrs: ADDRS.map(a => `${a.name}：${a.address}`) }));
  // 之後的遊戲檔：放在 exe 旁邊的 www 資料夾
  const f = path.normalize(path.join(WWW, url));
  if (!f.startsWith(WWW)) return send(403, 'text/plain', 'no');
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) return send(404, 'text/plain; charset=utf-8', '找不到檔案');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size });
    fs.createReadStream(f).pipe(res);
  });
});

// ------------------------------------------------------------
// 第 3 章：連線管理
// ------------------------------------------------------------
const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });
const players = new Map();      // id → { ws, name, seat, ua, rtt, inputs, lastIn, stat, online, taps }
const hosts = new Set();
let gameWs = null;     // 大螢幕的比賽頁（整場比賽在那裡算）
const toGame = o => { if (gameWs && gameWs.readyState === 1) gameWs.send(JSON.stringify(o)); };
const gameRoster = () => [...players.entries()].map(([id, p]) => ({ id, name: p.name, seat: p.seat, online: p.online, key: p.key || null }));
const pushRoster = () => toGame({ t: 'roster', list: gameRoster() });
let nextId = 1;
const now = () => Number(process.hrtime.bigint() / 1000000n);
const sendTo = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const toHosts = o => { const s = JSON.stringify(o); for (const h of hosts) if (h.readyState === 1) h.send(s); };
const toPlayers = o => { const s = JSON.stringify(o); for (const p of players.values()) if (p.online && p.ws.readyState === 1) p.ws.send(s); };

function roster() {
  return [...players.entries()].map(([id, p]) => ({ id, name: p.name, seat: p.seat, ua: p.ua, rtt: p.rtt, online: p.online,
    inHz: p.inHz || 0, snapHz: p.stat ? p.stat.snapHz : 0, fps: p.stat ? p.stat.fps : 0, gap: p.stat ? p.stat.gap : 0, taps: p.taps }));
}
setInterval(pushRoster, 3000);
setInterval(() => toHosts({ t: 'roster', list: roster(), stress: !!stress, ips: ADDRS.map(a => a.address), joinUrl: JOIN_URL }), 1000);

wss.on('connection', (ws, req) => {
  let me = null, role = null;
  ws.on('message', buf => {
    let m; try { m = JSON.parse(buf); } catch (_) { return; }
    if (m.t === 'hello') {
      if (m.role === 'host') {
        if (!isLocal(req)) return ws.close();
        role = 'host'; hosts.add(ws); sendTo(ws, { t: 'welcome', role, joinUrl: JOIN_URL, version: VERSION }); return;
      }
      if (m.role === 'game') {
        if (!isLocal(req)) return ws.close();
        if (gameWs && gameWs !== ws) try { gameWs.close(); } catch (_) {}
        role = 'game'; gameWs = ws; sendTo(ws, { t: 'welcome', role, joinUrl: JOIN_URL, version: VERSION }); pushRoster();
        console.log('  ★ 大螢幕比賽頁已連上'); return;
      }
      role = 'player';
      // 斷線重連：用平板記住的 token 找回原本的位置
      let id = [...players.entries()].find(([, p]) => p.token && p.token === m.token)?.[0];
      if (!id) { id = nextId++; players.set(id, { taps: 0 }); }
      me = id; const p = players.get(id);
      Object.assign(p, { ws, name: String(m.name || '同學').slice(0, 12), seat: String(m.seat || '').slice(0, 4), ua: String(m.ua || '').slice(0, 60),
        token: m.token, online: true, rtt: p.rtt || 0, inputs: 0, inHz: 0 });
      if (m.key !== undefined) p.key = m.key;
      sendTo(ws, { t: 'welcome', role, id, version: VERSION, stress: !!stress });
      pushRoster(); toGame({ t: 'joined', id });
      console.log(`  ＋ ${p.seat ? p.seat + '號 ' : ''}${p.name} 加入（目前 ${[...players.values()].filter(q => q.online).length} 台）`);
      return;
    }
    if (role === 'player' && me) {
      const p = players.get(me);
      if (m.t === 'pong') p.rtt = Math.max(0, now() - m.ts);
      else if (m.t === 'echo') sendTo(ws, { t: 'echo', id: m.id });          // 平板自己量延遲用
      else if (m.t === 'tap') { p.taps++; toHosts({ t: 'tap', id: me, name: p.name, seat: p.seat }); }
      else if (m.t === 'in') { p.inputs++; if (stress) { const b = stress.ents[me]; if (b) { b.x = m.x; b.k = m.k; } } else toGame({ t: 'p', id: me, m }); }
      else if (m.t === 'stat') p.stat = { snapHz: m.snapHz, fps: m.fps, gap: m.gap };
      else if (m.t === 'flashed') toHosts({ t: 'flashed', id: me, ms: now() - m.ts });
      else if (m.t === 'pick') { p.key = m.key || null; pushRoster(); }
      else if (m.t === 'act') toGame({ t: 'p', id: me, m });   // 平板的攻擊、絕招 → 大螢幕（移動在上面那行）
    }
    if (role === 'game') {     // 大螢幕 → 平板（已經是字串，直接轉送）
      if (m.t === 'to') { const p = players.get(m.id); if (p && p.online && p.ws.readyState === 1) p.ws.send(m.s); }
      else if (m.t === 'all') { for (const p of players.values()) if (p.online && p.ws.readyState === 1) p.ws.send(m.s); }
      return;
    }
    if (role === 'host') {
      if (m.t === 'msg') toPlayers({ t: 'msg', text: String(m.text || '').slice(0, 60) });
      else if (m.t === 'flash') toPlayers({ t: 'flash', ts: now() });
      else if (m.t === 'stress') m.on ? startStress(m.secs || 30) : stopStress();
      else if (m.t === 'kick') { const p = players.get(m.id); if (p) { if (p.ws) p.ws.close(); players.delete(m.id); } }
      else if (m.t === 'clear') { for (const [id, p] of players) if (!p.online) players.delete(id); }
    }
  });
  ws.on('close', () => {
    if (role === 'host') hosts.delete(ws);
    if (role === 'game' && gameWs === ws) { gameWs = null; console.log('  ☆ 大螢幕比賽頁關掉了'); }
    if (role === 'player' && me && players.get(me)) {
      const p = players.get(me);
      if (p.ws === ws) { p.online = false; console.log(`  － ${p.name} 離線`); pushRoster(); }
    }
  });
});
// 每 2 秒量一次每台平板的來回延遲；每秒算一次每台送上來的操作次數
setInterval(() => { const ts = now(); for (const p of players.values()) if (p.online) sendTo(p.ws, { t: 'ping', ts }); }, 2000);
setInterval(() => { for (const p of players.values()) { p.inHz = p.inputs || 0; p.inputs = 0; } }, 1000);

// ------------------------------------------------------------
// 第 4 章：壓力測試：跟真正比賽一樣的資料量
//   每台平板每秒送 15 次操作；主機每秒 15 次把「所有選手＋怪物」的位置送給每一台
//   人數不到 45 時，用電腦選手補到 45 個（真正比賽 30 人＋怪物大約這麼多）
// ------------------------------------------------------------
let stress = null;
function startStress(secs) {
  stopStress();
  const ents = {};
  for (const id of players.keys()) ents[id] = { x: 0, d: 0, k: 0, bot: false };
  for (let i = 0; Object.keys(ents).length < 45; i++) ents['b' + i] = { x: Math.random() * 2 - 1, d: Math.random() * 3000, k: 0, bot: true };
  stress = { ents, tick: 0, until: now() + secs * 1000 };
  stress.timer = setInterval(() => {
    stress.tick++;
    const list = [];
    for (const [id, e] of Object.entries(ents)) {
      e.d += 7200 / 15 * (0.9 + Math.random() * 0.2);
      if (e.bot) e.x = Math.max(-1, Math.min(1, e.x + (Math.random() - 0.5) * 0.1));
      list.push([id, Math.round(e.d), +e.x.toFixed(3), e.k | 0, 100, 0]);   // id、距離、左右、動作、血量、狀態（跟真正比賽的欄位差不多大）
    }
    toPlayers({ t: 'snap', tick: stress.tick, ts: now(), e: list });
    if (now() > stress.until) stopStress();
  }, 1000 / 15);
  toPlayers({ t: 'stress', on: true, secs }); console.log(`  ▶ 壓力測試開始（${secs} 秒）`);
}
function stopStress() {
  if (!stress) return;
  clearInterval(stress.timer); stress = null;
  toPlayers({ t: 'stress', on: false }); console.log('  ■ 壓力測試結束');
}

// ------------------------------------------------------------
// 第 5 章：啟動
// ------------------------------------------------------------
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.log(`\n  ✗ ${PORT} 這個連接埠被占用了：可能主機程式已經開著一個。請先關掉另一個視窗再開。`);
  else console.log('\n  ✗ 啟動失敗：', e.message);
  setTimeout(() => process.exit(1), 15000);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  ============================================');
  console.log(`   竹仁跑跑 連線主機（${VERSION}）`);
  console.log('  ============================================');
  console.log(`   平板請連同一個 Wi-Fi，打開：${JOIN_URL}`);
  if (ADDRS.length > 1) { console.log('   （這台電腦有好幾個網址，平板連不上時可以試試其他的）'); for (const a of ADDRS.slice(1)) console.log(`     http://${a.address}:${PORT}/   ← ${a.name}`); }
  console.log(`   大螢幕頁：http://localhost:${PORT}/host（已自動打開，投影這一頁）`);
  console.log(`   連線測試：http://localhost:${PORT}/test`);
  console.log('   要結束：直接關掉這個視窗');
  console.log('  ============================================\n');
  const hostUrl = `http://localhost:${PORT}/host`;
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${hostUrl}"` : process.platform === 'darwin' ? `open "${hostUrl}"` : `xdg-open "${hostUrl}"`;
    exec(cmd, () => {});
  }
});
