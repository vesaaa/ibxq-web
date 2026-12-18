// Product screens. All are real product screenshots or the CloudRoam promo footage,
// plus canvas overlays for the parts that change (channel bar, typed commands).
// Textures are re-uploaded only when content changes, never every frame.
import * as THREE from '../../../vendor/three.module.min.js';
import { rng } from './util.js';

const A = './assets/';
const imgCache = new Map();
export function img(name) {
  if (!imgCache.has(name)) {
    const im = new Image();
    im.decoding = 'async';
    im.src = A + name;
    imgCache.set(name, new Promise((res, rej) => { im.onload = () => res(im); im.onerror = rej; }));
  }
  return imgCache.get(name);
}

function screenMat(tex) {
  return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
}
function canvasTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { c, x: c.getContext('2d'), t };
}

// ---------- VsTV ----------
// Channels: the real player shot, the real guide, and three scenic channels drawn in the
// same layout (channel names are the fictional ones from the VsTV demo playlist).
export function makeTV() {
  const W = 1024, H = 576;
  const bg = canvasTex(W, H);
  const ov = canvasTex(W, H);
  const mat = screenMat(bg.t);
  const ovMat = new THREE.MeshBasicMaterial({ map: ov.t, transparent: true, toneMapped: false, depthWrite: false });
  const chans = [
    { kind: 'img', src: 'tv-player.jpg', bar: null },
    { kind: 'draw', scene: 'lake', bar: ['002', '山海卫视', '纪录片：大河之源', '20:00–21:00'] },
    { kind: 'draw', scene: 'sea', bar: ['006', '云岭卫视', '旅行日记', '20:30–21:30'] },
    { kind: 'draw', scene: 'city', bar: ['004', '蓝湾都市', '城市夜话', '20:00–21:00'] },
  ];
  const guide = { kind: 'img', src: 'tv-guide.jpg', bar: null, guide: true };
  let logo = null;
  img('vstv-banner.png').then((im) => { logo = im; drawOverlay(); });
  const R = rng(3);
  const drawn = {};
  function drawScene(kind) {
    if (drawn[kind]) return drawn[kind];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    if (kind === 'lake') {
      let g = x.createLinearGradient(0, 0, 0, H * 0.55);
      g.addColorStop(0, '#6f9fd1'); g.addColorStop(1, '#e8d9c4');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      ridge(x, W, H * 0.36, H * 0.2, '#8c9cb4', R, 0.9);
      snow(x, W, H * 0.36, R);
      ridge(x, W, H * 0.47, H * 0.12, '#4c6070', R, 0.6);
      ridge(x, W, H * 0.53, H * 0.06, '#2e4236', R, 0.4);
      g = x.createLinearGradient(0, H * 0.55, 0, H);
      g.addColorStop(0, '#5d7f9c'); g.addColorStop(1, '#22384a');
      x.fillStyle = g; x.fillRect(0, H * 0.55, W, H);
      x.save(); x.globalAlpha = 0.35; x.translate(0, H * 1.1); x.scale(1, -1); x.drawImage(c, 0, 0, W, H * 0.55, 0, 0, W, H * 0.55); x.restore();
      for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${R() * 0.25})`; x.fillRect(R() * W, H * 0.56 + R() * H * 0.44, 20 + R() * 60, 1); }
    } else if (kind === 'sea') {
      let g = x.createLinearGradient(0, 0, 0, H * 0.6);
      g.addColorStop(0, '#2b3d73'); g.addColorStop(0.6, '#e78a5a'); g.addColorStop(1, '#ffd28f');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      const sx = W * 0.62, sy = H * 0.57;
      g = x.createRadialGradient(sx, sy, 0, sx, sy, 160);
      g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.15, 'rgba(255,210,150,0.9)'); g.addColorStop(1, 'rgba(255,160,90,0)');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 18; i++) { x.fillStyle = `rgba(255,190,150,${0.1 + R() * 0.2})`; x.beginPath(); x.ellipse(R() * W, R() * H * 0.4, 60 + R() * 120, 6 + R() * 10, 0, 0, 7); x.fill(); }
      g = x.createLinearGradient(0, H * 0.6, 0, H);
      g.addColorStop(0, '#6b4a6a'); g.addColorStop(1, '#1d2440');
      x.fillStyle = g; x.fillRect(0, H * 0.6, W, H);
      for (let i = 0; i < 260; i++) {
        const y = H * 0.6 + Math.pow(R(), 1.6) * H * 0.4, w = 8 + R() * 50 * (y / H);
        const near = Math.abs(R() * W - sx) < 120;
        x.fillStyle = `rgba(255,${near ? 210 : 170},140,${near ? 0.6 : 0.15})`;
        x.fillRect(sx - 140 + R() * 280 * (near ? 1 : 3) - (near ? 0 : 280), y, w, 1.5);
      }
    } else {
      x.fillStyle = '#0b1226'; x.fillRect(0, 0, W, H);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0b1430'); g.addColorStop(0.6, '#24305a'); g.addColorStop(1, '#0a0d18');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      let px = 0;
      while (px < W) {
        const bw = 30 + R() * 70, bh = H * (0.2 + R() * 0.45);
        x.fillStyle = `rgb(${12 + R() * 14},${16 + R() * 14},${30 + R() * 20})`;
        x.fillRect(px, H * 0.78 - bh, bw, bh + H);
        for (let wy = H * 0.78 - bh + 8; wy < H * 0.76; wy += 9) for (let wx = px + 5; wx < px + bw - 6; wx += 8) {
          if (R() < 0.35) { x.fillStyle = R() < 0.8 ? 'rgba(255,214,150,0.85)' : 'rgba(170,210,255,0.8)'; x.fillRect(wx, wy, 4, 5); }
        }
        px += bw + 2;
      }
      x.fillStyle = '#05070d'; x.fillRect(0, H * 0.78, W, H);
      for (let i = 0; i < 80; i++) { x.fillStyle = `rgba(255,200,120,${R() * 0.3})`; x.fillRect(R() * W, H * 0.8 + R() * H * 0.2, 2 + R() * 30, 1); }
    }
    drawn[kind] = c;
    return c;
  }
  let cur = 0, showing = chans[0];
  async function show(ch) {
    showing = ch;
    if (ch.kind === 'img') {
      const im = await img(ch.src);
      if (showing !== ch) return;
      bg.x.drawImage(im, 0, 0, W, H);
    } else {
      bg.x.drawImage(drawScene(ch.scene), 0, 0);
    }
    bg.t.needsUpdate = true;
    drawOverlay();
  }
  function drawOverlay() {
    const x = ov.x;
    x.clearRect(0, 0, W, H);
    if (showing.guide) { ov.t.needsUpdate = true; return; }
    if (logo) x.drawImage(logo, 22, 18, 128, 72);
    const b = showing.bar;
    if (b) {
      const bx = 22, by = H - 118, bw = 290, bh = 82;
      x.fillStyle = 'rgba(12,16,28,0.72)';
      round(x, bx, by, bw, bh, 14); x.fill();
      x.font = '600 28px "Noto Sans SC", sans-serif';
      x.fillStyle = '#6fb6ff'; x.fillText(b[0], bx + 18, by + 38);
      x.fillStyle = '#fff'; x.fillText(b[1], bx + 82, by + 38);
      x.font = '400 21px "Noto Sans SC", sans-serif';
      x.fillStyle = 'rgba(255,255,255,0.82)';
      x.fillText(b[2] + '   ' + b[3], bx + 18, by + 68);
    }
    ov.t.needsUpdate = true;
  }
  show(chans[0]);
  // Slow push-in so a still channel reads as live video. Only uv offsets change.
  bg.t.wrapS = bg.t.wrapT = THREE.ClampToEdgeWrapping;
  let kb = 0;
  return {
    mat, ovMat,
    next() { cur = (cur + 1) % chans.length; kb = 0; return show(chans[cur]); },
    guide() { kb = 0; return show(guide); },
    back() { return show(chans[cur]); },
    update(dt) {
      if (showing.guide) { bg.t.repeat.set(1, 1); bg.t.offset.set(0, 0); return; }
      kb += dt;
      const z = 1 - Math.min(0.08, kb * 0.006);
      bg.t.repeat.set(z, z);
      bg.t.offset.set((1 - z) * 0.55, (1 - z) * 0.4);
    },
    tint() { return showing.kind === 'draw' ? ({ lake: 0x8fb0d0, sea: 0xffa070, city: 0x6070c0 })[showing.scene] : 0x40a080; },
  };
}

function round(x, a, b, w, h, r) {
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function ridge(x, W, base, amp, col, R, rough) {
  const n = 129, ys = new Array(n).fill(0);
  ys[0] = R(); ys[n - 1] = R();
  (function sub(a, b, s) { if (b - a < 2) return; const m = (a + b) >> 1; ys[m] = (ys[a] + ys[b]) / 2 + (R() - 0.5) * s; sub(a, m, s * rough); sub(m, b, s * rough); })(0, n - 1, 1);
  x.fillStyle = col; x.beginPath(); x.moveTo(0, base + amp);
  for (let i = 0; i < n; i++) x.lineTo((i / (n - 1)) * W, base - ys[i] * amp);
  x.lineTo(W, base + amp * 3); x.lineTo(0, base + amp * 3); x.closePath(); x.fill();
}
function snow(x, W, base, R) {
  x.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 40; i++) x.fillRect(R() * W, base - 80 + R() * 60, 6 + R() * 26, 2);
}

// ---------- VsTerm on the MacBook ----------
// Draws over the real VsTerm screenshot: new commands are typed at the prompt on line 24.
export function makeLaptop() {
  const W = 1280, H = 800;
  const cv = canvasTex(W, H);
  const mat = screenMat(cv.t);
  let base = null, procs = null;
  img('term-1.jpg').then((im) => { base = im; reset(); });
  img('term-2.jpg').then((im) => { procs = im; });
  const SCRIPT = [
    { cmd: 'uptime', out: [' 20:14:07 up 41 days,  3:12,  1 user,  load average: 0.08, 0.11, 0.09'] },
    { cmd: 'systemctl is-active nginx redis', out: ['active', 'active'] },
    { cmd: 'free -h | head -2', out: ['               total   used   free  shared  buff/cache  available', 'Mem:            16Gi  3.1Gi  9.4Gi   210Mi       3.5Gi       12Gi'] },
  ];
  let line = 24, step = 0, typed = '', state = 'type', wait = 1.2, mode = 'term', blink = 0, cursorOn = true;
  const LH = 14.62, Y0 = 439 - 23 * LH, PX = 531, TX = 405, NX = 494;
  function ly(n) { return Y0 + (n - 1) * LH; }
  function reset() {
    if (!base) return;
    cv.x.drawImage(base, 0, 0, W, H);
    line = 24; step = 0; typed = ''; state = 'type'; wait = 1.0; mode = 'term';
    redrawLine();
  }
  function clearLine(n, hl) {
    cv.x.fillStyle = hl ? '#e9eef6' : '#ffffff';
    cv.x.fillRect(404, ly(n) - 8, 856, LH);
  }
  function drawGutter(n, hl) {
    const x = cv.x;
    x.font = '400 11.5px "JetBrains Mono", monospace';
    x.textBaseline = 'middle';
    x.fillStyle = hl ? '#c2185b' : '#8a94a6';
    x.fillText('[20:14:' + String(5 + n).padStart(2, '0') + ']', TX, ly(n));
    x.fillStyle = hl ? '#c2185b' : '#3e8bbf';
    x.textAlign = 'right'; x.fillText(String(n), NX, ly(n)); x.textAlign = 'left';
  }
  function redrawLine() {
    const x = cv.x;
    clearLine(line, true);
    drawGutter(line, true);
    x.font = '400 12.4px "JetBrains Mono", monospace';
    x.fillStyle = '#20242c';
    x.fillText('root@vm:~# ' + typed, PX, ly(line));
    if (cursorOn) {
      const w = x.measureText('root@vm:~# ' + typed).width;
      x.fillStyle = '#f5a623'; x.fillRect(PX + w + 1, ly(line) - 7, 7, 14);
    }
    cv.t.needsUpdate = true;
  }
  function commitOutput(lines) {
    const x = cv.x;
    clearLine(line, false); drawGutter(line, false);
    x.font = '400 12.4px "JetBrains Mono", monospace'; x.fillStyle = '#20242c';
    x.fillText('root@vm:~# ' + typed, PX, ly(line));
    for (const o of lines) {
      line++;
      clearLine(line, false); drawGutter(line, false);
      x.fillStyle = o === 'active' ? '#2e9d4f' : '#20242c';
      x.fillText(o, PX, ly(line));
    }
    line++; typed = '';
  }
  return {
    mat,
    // `typing` is driven by the dad's hands: text only advances while he types.
    update(dt, typing) {
      if (!base) return;
      blink += dt;
      if (blink > 0.5) { blink = 0; cursorOn = !cursorOn; if (mode === 'term') redrawLine(); }
      wait -= dt;
      if (wait > 0) return;
      if (mode === 'procs') { reset(); return; }
      if (state === 'type') {
        if (!typing) return;
        const s = SCRIPT[step];
        if (typed.length < s.cmd.length) { typed = s.cmd.slice(0, typed.length + 1); wait = 0.07 + Math.random() * 0.1; redrawLine(); }
        else { state = 'enter'; wait = 0.35; }
      } else if (state === 'enter') {
        commitOutput(SCRIPT[step].out);
        step++;
        if (step >= SCRIPT.length || line > 32) {
          // open the Processes tab for a while, like checking the server panel
          if (procs) { cv.x.drawImage(procs, 0, 0, W, H); cv.t.needsUpdate = true; mode = 'procs'; wait = 7; }
          else reset();
        } else { state = 'type'; wait = 1.2 + Math.random(); redrawLine(); }
      }
    },
    isTyping() { return mode === 'term' && state === 'type' && wait <= 0.25; },
  };
}

// ---------- CloudRoam on the iPad: promo footage of sword flight ----------
export function makeIPad() {
  const poster = new THREE.TextureLoader().load(A + 'roam-poster.jpg');
  poster.colorSpace = THREE.SRGBColorSpace;
  const mat = screenMat(poster);
  let video = null, vtex = null;
  return {
    mat,
    play() {
      if (!video) {
        video = document.createElement('video');
        video.src = A + 'roam.mp4';
        video.muted = true; video.loop = true; video.playsInline = true;
        video.setAttribute('playsinline', ''); video.preload = 'auto';
        vtex = new THREE.VideoTexture(video);
        vtex.colorSpace = THREE.SRGBColorSpace;
        video.addEventListener('playing', () => { mat.map = vtex; mat.needsUpdate = true; }, { once: true });
      }
      video.play().catch(() => {});
    },
    pause() { if (video && !video.paused) video.pause(); },
  };
}

// ---------- HomeAltar tablet and Vitatome phone: two real screens each ----------
export function makeFlip(a, b) {
  const ta = new THREE.TextureLoader().load(A + a), tb = b ? new THREE.TextureLoader().load(A + b) : ta;      // b is optional
  for (const t of [ta, tb]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
  const mat = screenMat(ta);
  let which = 0;
  return {
    mat,
    flip() { which ^= 1; mat.map = which ? tb : ta; },
    set(i) { which = i; mat.map = which ? tb : ta; },
  };
}

// Paper lab report (generic, no names) for the dining table.
export function labReport(seed, title) {
  const R = rng(seed);
  const c = document.createElement('canvas'); c.width = 256; c.height = 360;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f5ef'; x.fillRect(0, 0, 256, 360);
  x.fillStyle = '#2a2a2a'; x.font = '600 18px "Noto Sans SC", sans-serif'; x.textAlign = 'center';
  x.fillText(title, 128, 34);
  x.fillStyle = '#999'; x.fillRect(16, 46, 224, 1.5);
  x.textAlign = 'left'; x.font = '400 11px "Noto Sans SC", sans-serif';
  const items = ['白细胞计数', '红细胞计数', '血红蛋白', '血小板计数', '总胆固醇', '甘油三酯', '空腹血糖', '尿酸', '谷丙转氨酶', '肌酐', '低密度脂蛋白', '高密度脂蛋白'];
  for (let i = 0; i < 12; i++) {
    const y = 70 + i * 22;
    x.fillStyle = '#333'; x.fillText(items[(i + seed) % items.length], 18, y);
    const v = (2 + R() * 8).toFixed(2), hi = R() < 0.18;
    x.fillStyle = hi ? '#c0392b' : '#333'; x.fillText(v + (hi ? ' ↑' : ''), 150, y);
    x.fillStyle = '#bbb'; x.fillRect(16, y + 7, 224, 0.6);
  }
  if (seed % 2) { x.strokeStyle = 'rgba(200,40,40,0.6)'; x.lineWidth = 2; x.beginPath(); x.ellipse(170, 70 + 4 * 22 - 4, 34, 11, 0, 0, 7); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function folderLabel(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const x = c.getContext('2d');
  x.fillStyle = '#b98d5a'; x.fillRect(0, 0, 256, 320);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(90,60,30,${Math.random() * 0.12})`; x.fillRect(Math.random() * 256, Math.random() * 320, 2, 2); }
  x.fillStyle = '#efe6d4'; x.fillRect(70, 40, 116, 44);
  x.fillStyle = '#3b2c1c'; x.font = '600 26px "Noto Sans SC", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 63);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
