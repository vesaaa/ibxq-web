// Shared pieces for the three homepage mockups (a.html, b.html, c.html).
// Each direction builds its own world; this file holds what they have in common:
// product copy, the WebGL check and text fallback, camera flights, HTML labels,
// the product panel, a few modelling helpers and the VsTV living room.
import * as THREE from '../../vendor/three.module.min.js';
export { THREE };

// Copy for the five products. The first three come from the product cards in /index.html;
// CloudRoam and HomeAltar from the brief. Nothing here is new product claims.
export const PRODUCTS = [
  { id: 'vita', name: 'Vitatome', zh: '健康一生', kind: '健康记录',
    blurb: '拍下化验单和体检报告，AI 帮你读懂每一项指标，按年份看出变化趋势。还能给父母和孩子分别建档，全家的健康记录放在一处。',
    url: 'https://www.vitatome.com/', host: 'vitatome.com' },
  { id: 'term', name: 'VsTerm', zh: '', kind: 'SSH 终端',
    blurb: '跨平台 SSH 终端，用 Rust 原生开发，不是 Electron。终端、SFTP 文件和传输在同一条会话里完成，还内置进程、容器、磁盘、网络路由和安全检查等运维面板。',
    url: 'https://www.vsterm.com/', host: 'vsterm.com' },
  { id: 'tv', name: 'VsTV', zh: '', kind: '电视直播',
    blurb: '给电视和盒子用的直播应用，安装包不到 10MB，秒开秒换台，没有广告。支持运营商组播、7 天回看、分屏同看和 AI 实时字幕。',
    url: 'https://www.vstvapp.com/', host: 'vstvapp.com' },
  { id: 'roam', name: 'CloudRoam', zh: '云游', kind: 'iPhone 游戏',
    blurb: 'iPhone 上的飞行游戏。御剑飞行、骑魔法扫把、驾三角翼，换着方式在云端飞，全球各地都能到达。',
    url: '', host: '' },
  { id: 'altar', name: 'HomeAltar', zh: '神前', kind: '手机应用',
    blurb: '世界很匆忙，心愿需要一个安放的地方。在你信奉的神面前，为自己、为家人，上香、祈祷、许愿，添香油，求签都可以。',
    note: '老君、佛祖、观音、财神、土地、关公、妈祖都在。',
    url: '', host: '' },
];
export const byId = id => PRODUCTS.find(p => p.id === id);

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- WebGL check + text fallback ----------
export function webglOK(){
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}
// Fills `el` with a plain list of the products and shows it. Used when WebGL is missing or the scene throws.
export function showFallback(el, reason){
  el.hidden = false;
  el.innerHTML = `<p class="fb-why">${reason || '你的浏览器没有开启 WebGL，这里显示文字版。'}</p>` +
    '<ul class="fb-list">' + PRODUCTS.map(p => `<li><h3>${p.name}${p.zh ? ` <span>${p.zh}</span>` : ''}</h3>` +
      `<p class="fb-kind">${p.kind}</p><p>${p.blurb}</p>` +
      (p.url ? `<a href="${p.url}" target="_blank" rel="noopener">${p.host} ↗</a>` : '<span class="fb-nosite">暂无官网</span>') + '</li>').join('') + '</ul>';
  document.documentElement.classList.add('no-webgl');
}

// ---------- renderer ----------
export function makeRenderer(canvas, { shadows = true, alpha = false } = {}){
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1;
  if (shadows){ r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; }
  return r;
}
// Vertical FOV that keeps at least `minH` degrees across on narrow (portrait) screens.
export function fitFov(baseV, minH, aspect){
  const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(minH) / 2) / aspect);
  return Math.max(baseV, THREE.MathUtils.radToDeg(v));
}

// ---------- easing + tweens ----------
export const ease = {
  inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  // slow start, long gentle landing: feels like a camera operator, not a spring
  glide: t => t < .5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2,
  out: t => 1 - Math.pow(1 - t, 3),
  lin: t => t,
};
export function tween(ms, fn, e = ease.inOut){
  if (reduceMotion) ms = Math.min(ms, 400);
  return new Promise(res => {
    if (ms <= 0){ fn(1); res(); return; }
    const t0 = performance.now();
    const step = now => {
      // rAF timestamps can be a little older than t0, so clamp at both ends (a negative k breaks curve lookups)
      const k = Math.max(0, Math.min(1, (now - t0) / ms));
      fn(e(k));
      k < 1 ? requestAnimationFrame(step) : res();
    };
    requestAnimationFrame(step);
  });
}
// Fly a camera along a smooth curve through `pos` while its aim follows `look`. Both are arrays of Vector3
// (at least two). `fov` optional [from, to]. Resolves when the shot lands.
export function fly(cam, { pos, look, dur = 2400, e = ease.glide, fov, onStep }){
  const pc = pos.length > 2 ? new THREE.CatmullRomCurve3(pos, false, 'centripetal') : null;
  const lc = look.length > 2 ? new THREE.CatmullRomCurve3(look, false, 'centripetal') : null;
  const p = new THREE.Vector3(), l = new THREE.Vector3();
  return tween(dur, k => {
    pc ? pc.getPoint(k, p) : p.lerpVectors(pos[0], pos[1], k);
    lc ? lc.getPoint(k, l) : l.lerpVectors(look[0], look[1], k);
    cam.position.copy(p); cam.lookAt(l);
    if (fov){ cam.fov = fov[0] + (fov[1] - fov[0]) * k; cam.updateProjectionMatrix(); }
    onStep && onStep(k);
  }, e);
}

// ---------- labels ----------
// One <button> per product, pinned to a 3D point. `anchors` maps id -> Object3D (label sits at its world position).
export function makeLabels(layer, anchors, onPick, render = p => `<b>${p.name}</b>${p.zh ? `<span>${p.zh}</span>` : ''}`){
  const els = {};
  for (const p of PRODUCTS){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tag'; b.dataset.id = p.id;
    b.innerHTML = render(p);
    b.setAttribute('aria-label', `${p.name}${p.zh ? ' ' + p.zh : ''}：${p.kind}`);
    b.addEventListener('click', () => onPick(p.id));
    layer.appendChild(b); els[p.id] = b;
  }
  const v = new THREE.Vector3();
  return {
    els,
    update(cam, w, h){
      for (const id in els){
        anchors[id].getWorldPosition(v); v.project(cam);
        const el = els[id], off = v.z > 1 || v.z < -1;
        el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%,0)`;
        el.classList.toggle('off', off);
      }
    },
    hover(id){ for (const k in els) els[k].classList.toggle('hot', k === id); },
  };
}

// ---------- picking ----------
// Clicks/taps on the canvas resolve to a product id through invisible hit boxes (userData.pid).
export function makePicker(canvas, cam, hitboxes, { onPick, onHover, enabled }){
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  const at = e => {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, cam());
    const hit = ray.intersectObjects(hitboxes, false)[0];
    return hit ? hit.object.userData.pid : null;
  };
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!enabled() || !down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
    if (moved > 8) return;
    const id = at(e); if (id) onPick(id);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const id = enabled() ? at(e) : null;
    canvas.style.cursor = id ? 'pointer' : '';
    onHover && onHover(id);
  });
}
export function hitbox(pid, w, h, d, y = h / 2){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
  m.visible = false; m.position.y = y; m.userData.pid = pid;
  return m;
}

// ---------- product panel ----------
// Overlay with name, a line or two, the site link and a back button. Styled by each page.
export function makePanel(el, onBack){
  el.innerHTML = `<div class="pn-in"><p class="pn-kind"></p><h2 class="pn-name"></h2><p class="pn-blurb"></p><p class="pn-note"></p>
    <div class="pn-act"><a class="pn-go" target="_blank" rel="noopener"></a><span class="pn-nosite">暂无官网</span>
    <button type="button" class="pn-back">返回全景</button></div><p class="pn-draft"></p></div>`;
  const q = s => el.querySelector(s);
  q('.pn-back').addEventListener('click', onBack);
  return {
    show(id, { draft = '' } = {}){
      const p = byId(id);
      q('.pn-kind').textContent = p.kind;
      q('.pn-name').innerHTML = `${p.name}${p.zh ? `<span>${p.zh}</span>` : ''}`;
      q('.pn-blurb').textContent = p.blurb;
      q('.pn-note').textContent = p.note || ''; q('.pn-note').hidden = !p.note;
      const go = q('.pn-go');
      go.hidden = !p.url; q('.pn-nosite').hidden = !!p.url;
      if (p.url){ go.href = p.url; go.textContent = `访问 ${p.host} ↗`; }
      q('.pn-draft').textContent = draft; q('.pn-draft').hidden = !draft;
      el.dataset.id = id; el.hidden = false;
      requestAnimationFrame(() => el.classList.add('on'));
      setTimeout(() => q('.pn-back').focus({ preventScroll: true }), 50);
    },
    hide(){ el.classList.remove('on'); setTimeout(() => { if (!el.classList.contains('on')) el.hidden = true; }, 400); },
  };
}

// ---------- modelling helpers ----------
// A box with rounded vertical edges and bevelled top/bottom, centred on its origin.
export function rbox(w, h, d, r = 0.04, seg = 3){
  r = Math.max(1e-4, Math.min(r, w / 2 - 1e-3, d / 2 - 1e-3, h / 2 - 1e-3));
  // inner outline; the bevel grows it by r on every side
  const iw = w - 2 * r, id = d - 2 * r, c = Math.max(0, Math.min(r * 0.8, iw / 2 - 1e-4, id / 2 - 1e-4));
  const s = new THREE.Shape(), x0 = -iw / 2, z0 = -id / 2;
  if (c > 1e-4){
    s.moveTo(x0 + c, z0); s.lineTo(x0 + iw - c, z0); s.absarc(x0 + iw - c, z0 + c, c, -Math.PI / 2, 0);
    s.lineTo(x0 + iw, z0 + id - c); s.absarc(x0 + iw - c, z0 + id - c, c, 0, Math.PI / 2);
    s.lineTo(x0 + c, z0 + id); s.absarc(x0 + c, z0 + id - c, c, Math.PI / 2, Math.PI);
    s.lineTo(x0, z0 + c); s.absarc(x0 + c, z0 + c, c, Math.PI, Math.PI * 1.5);
  } else { s.moveTo(x0, z0); s.lineTo(x0 + iw, z0); s.lineTo(x0 + iw, z0 + id); s.lineTo(x0, z0 + id); s.lineTo(x0, z0); }
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, h - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: seg, curveSegments: seg * 2 });
  g.rotateX(-Math.PI / 2); g.translate(0, -(h - 2 * r) / 2, 0);
  g.computeVertexNormals();
  return g;
}
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
export function mesh(geo, material, x = 0, y = 0, z = 0, cast = true, receive = true){
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive; return m;
}
export function canvasTex(w, h, draw){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData = { ctx: x, w, h };
  return t;
}
export function softDot(){
  return canvasTex(64, 64, (x, w) => {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, w);
  });
}

// Incense smoke: a few soft sprites rising and fading in a loop. Returns { group, tick(t) }.
export function smoke({ count = 14, height = 1, width = 0.18, color = 0xffffff, opacity = 0.35, size = 0.22 } = {}){
  const g = new THREE.Group(), tex = softDot(), ps = [];
  for (let i = 0; i < count; i++){
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData.k = i / count; ps.push(s); g.add(s);
  }
  return { group: g, tick(t){
    for (const s of ps){
      const k = (s.userData.k + t * 0.07) % 1;
      s.position.set(Math.sin(k * 7 + s.userData.k * 20) * width * k, k * height, Math.cos(k * 5 + s.userData.k * 9) * width * 0.5 * k);
      const sc = size * (0.4 + k * 1.6); s.scale.set(sc, sc, sc);
      s.material.opacity = opacity * Math.sin(Math.PI * k) * (1 - k * 0.4);
    }
  } };
}

// ---------- the VsTV living room ----------
// Real-world metres, floor at y=0, centred on x/z. TV wall at -z, sofa faces it from +z.
// Options:
//   pal       colours { wall, floor, sofa, rug, wood, accent, trim }
//   back      opening in the +z wall: { type: 'door'|'window', x, w, h, sill } or 'none' (no wall) or null (solid)
//   cutaway   hide the +x and +z walls and the ceiling (a dollhouse seen from the front-right); see userData.cut
//   ceiling   add a ceiling (ignored with cutaway)
// userData: seat (eye point on the sofa), look (TV centre), lamp (PointLight), tick(t) for the TV picture.
export function livingRoom({ pal = {}, back = null, cutaway = false, ceiling = true, windowView = '#cfd9e3' } = {}){
  const P = { wall: '#e9e3d8', floor: '#b58a63', sofa: '#8c9a8a', rug: '#d8cbb6', wood: '#6e4f37', accent: '#c46a4a', trim: '#f4efe6', ...pal };
  const room = new THREE.Group();
  const W = 5, D = 4.4, H = 2.7, T = 0.12;
  const mWall = mat(P.wall, { roughness: 0.92 }), mFloor = mat(P.floor, { roughness: 0.6 }), mWood = mat(P.wood, { roughness: 0.55 });
  const mSofa = mat(P.sofa, { roughness: 0.95 }), mTrim = mat(P.trim, { roughness: 0.8 });
  room.add(mesh(new THREE.BoxGeometry(W + T * 2, 0.08, D + T * 2), mFloor, 0, -0.04, 0, false, true));
  // planks: faint lines so the floor reads as wood
  const plank = mat(new THREE.Color(P.floor).multiplyScalar(0.78), { roughness: 0.7 });
  for (let i = -W / 2 + 0.24; i < W / 2; i += 0.24) room.add(mesh(new THREE.BoxGeometry(0.006, 0.002, D), plank, i, 0.001, 0, false, false));
  const wall = (w, h, x, y, z, ry = 0) => { const m = mesh(new THREE.BoxGeometry(w, h, T), mWall, x, y, z); m.rotation.y = ry; room.add(m); return m; };
  wall(W + T * 2, H, 0, H / 2, -D / 2 - T / 2);                       // TV wall
  // left wall with a window
  const wz = -0.3, ww = 1.6, wh = 1.4, ws = 0.8;
  wall(D / 2 + wz - ww / 2, H, -W / 2 - T / 2, H / 2, (-D / 2 + wz - ww / 2) / 2, Math.PI / 2);
  wall(D / 2 - wz - ww / 2, H, -W / 2 - T / 2, H / 2, (D / 2 + wz + ww / 2) / 2, Math.PI / 2);
  wall(ww, ws, -W / 2 - T / 2, ws / 2, wz, Math.PI / 2);
  wall(ww, H - ws - wh, -W / 2 - T / 2, H - (H - ws - wh) / 2, wz, Math.PI / 2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: windowView }));
  glass.position.set(-W / 2 - T, ws + wh / 2, wz); glass.rotation.y = Math.PI / 2; room.add(glass);
  for (const dz of [-ww / 2, 0, ww / 2]) room.add(mesh(new THREE.BoxGeometry(0.05, wh, 0.05), mTrim, -W / 2 - 0.02, ws + wh / 2, wz + dz, false));
  for (const dy of [0, wh / 2, wh]) room.add(mesh(new THREE.BoxGeometry(0.05, 0.05, ww + 0.05), mTrim, -W / 2 - 0.02, ws + dy, wz, false));
  // sheer curtain
  const curtain = mat('#f3eee6', { transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 1 });
  room.add(mesh(new THREE.BoxGeometry(0.02, H - 0.25, 0.5), curtain, -W / 2 + 0.08, (H - 0.25) / 2 + 0.05, wz + ww / 2 + 0.25, false));
  // right wall, back wall (with its opening) and ceiling. In a cutaway they start hidden, with their own
  // fading material, and are listed in userData.cut so a page can close the dollhouse around the camera.
  const cut = [];
  const mCut = cutaway ? mWall.clone() : mWall;
  if (cutaway){ mCut.transparent = true; mCut.opacity = 0; }
  const cwall = (w, h, x, y, z, ry = 0) => { const m = mesh(new THREE.BoxGeometry(w, h, T), mCut, x, y, z, !cutaway); m.rotation.y = ry; room.add(m); cut.push(m); return m; };
  cwall(D + T * 2, H, W / 2 + T / 2, H / 2, 0, Math.PI / 2);
  if (back !== 'none'){
    const z = D / 2 + T / 2;
    if (back && back.type){
      const { x = 0, w = 1, h = 2.1, sill = 0 } = back;
      const l = x - w / 2 + W / 2 + T, r = W / 2 + T - (x + w / 2);
      cwall(l, H, -W / 2 - T + l / 2, H / 2, z);
      cwall(r, H, W / 2 + T - r / 2, H / 2, z);
      cwall(w, H - sill - h, x, H - (H - sill - h) / 2, z);
      if (sill > 0) cwall(w, sill, x, sill / 2, z);
      room.add(mesh(new THREE.BoxGeometry(w + 0.1, 0.06, T + 0.04), mTrim, x, sill + h + 0.03, z, false));
      for (const s of [-1, 1]) room.add(mesh(new THREE.BoxGeometry(0.05, h, T + 0.04), mTrim, x + s * (w / 2 + 0.025), sill + h / 2, z, false));
      if (sill > 0) room.add(mesh(new THREE.BoxGeometry(w + 0.1, 0.04, T + 0.08), mTrim, x, sill, z, false));
    } else cwall(W + T * 2, H, 0, H / 2, z);
  }
  if (ceiling || cutaway){
    const mc = mat('#f2eee8', { roughness: 1, emissive: '#f2e9dc', emissiveIntensity: 0.28 }); if (cutaway){ mc.transparent = true; mc.opacity = 0; }
    const c = mesh(new THREE.BoxGeometry(W + T * 2, 0.08, D + T * 2), mc, 0, H + 0.04, 0, !cutaway, false); room.add(c); cut.push(c);
  }
  if (cutaway) for (const m of cut) m.visible = false;
  // skirting on the TV wall
  room.add(mesh(new THREE.BoxGeometry(W, 0.08, 0.02), mTrim, 0, 0.04, -D / 2 + 0.01, false));

  // rug
  room.add(mesh(rbox(3.0, 0.015, 2.2, 0.006), mat(P.rug, { roughness: 1 }), 0, 0.008, 0.25, false, true));
  // TV console + TV
  const cz = -D / 2 + 0.24;
  room.add(mesh(rbox(2.1, 0.42, 0.42, 0.03), mWood, 0, 0.29, cz));
  for (const sx of [-0.9, 0.9]) room.add(mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.08, 8), mat('#222'), sx, 0.04, cz));
  for (const sx of [-0.52, 0, 0.52]) room.add(mesh(new THREE.BoxGeometry(0.5, 0.004, 0.005), mat('#3a2a1e'), sx, 0.3, cz + 0.212, false));
  const tvY = 1.28, tvW = 1.46, tvH = 0.84;
  room.add(mesh(rbox(tvW + 0.03, tvH + 0.03, 0.045, 0.012), mat('#161616', { roughness: 0.4, metalness: 0.3 }), 0, tvY, -D / 2 + 0.04));
  const tvTex = canvasTex(640, 368, () => {});
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(tvW, tvH), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }));
  screen.position.set(0, tvY, -D / 2 + 0.064); room.add(screen);
  const tvGlow = new THREE.PointLight('#9fb8ff', 0.6, 4, 2); tvGlow.position.set(0, tvY, -D / 2 + 0.6); room.add(tvGlow);
  // small set-top box and a vase on the console
  room.add(mesh(rbox(0.16, 0.035, 0.12, 0.01), mat('#1d1d1d', { roughness: 0.3 }), 0.55, 0.518, cz));
  room.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.24, 20), mat(P.accent, { roughness: 0.5 }), -0.75, 0.62, cz));
  room.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.35, 4), mat('#5b6b4a'), -0.75, 0.85, cz, false));

  // sofa
  const sofa = new THREE.Group(); sofa.position.set(0, 0, 1.35); room.add(sofa);
  sofa.add(mesh(rbox(2.3, 0.26, 0.95, 0.06), mSofa, 0, 0.2, 0));
  for (const s of [-1, 1]) sofa.add(mesh(rbox(0.22, 0.62, 0.95, 0.08), mSofa, s * 1.04, 0.31, 0));
  sofa.add(mesh(rbox(2.3, 0.56, 0.24, 0.08), mSofa, 0, 0.55, 0.36));
  const cush = mat(new THREE.Color(P.sofa).lerp(new THREE.Color('#ffffff'), 0.08), { roughness: 1 });
  for (const s of [-0.62, 0, 0.62]) sofa.add(mesh(rbox(0.6, 0.14, 0.7, 0.06), cush, s, 0.4, -0.06));
  for (const s of [-0.48, 0.48]) { const c = mesh(rbox(0.86, 0.42, 0.16, 0.07), cush, s, 0.66, 0.22); c.rotation.x = -0.18; sofa.add(c); }
  const pillow = mesh(rbox(0.38, 0.36, 0.12, 0.06), mat(P.accent, { roughness: 1 }), 0.78, 0.6, 0.12); pillow.rotation.set(-0.25, -0.3, 0.12); sofa.add(pillow);
  for (const sx of [-1.05, 1.05]) for (const sz of [-0.4, 0.4]) sofa.add(mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.07, 8), mWood, sx, 0.035, sz));

  // coffee table, with a remote and a cup
  room.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 48), mWood, 0, 0.4, 0.15));
  room.add(mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.38, 20), mWood, 0, 0.19, 0.15));
  room.add(mesh(rbox(0.05, 0.018, 0.17, 0.008), mat('#222', { roughness: 0.4 }), 0.12, 0.43, 0.2));
  room.add(mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.08, 20), mat('#f2efe9', { roughness: 0.3 }), -0.15, 0.46, 0.05));

  // floor lamp (right of the sofa)
  const lx = 1.7, lz = 1.65;
  room.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 32), mat('#2b2b2b', { metalness: 0.6, roughness: 0.4 }), lx, 0.015, lz));
  room.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 8), mat('#2b2b2b', { metalness: 0.6, roughness: 0.4 }), lx, 0.76, lz));
  const shade = mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#f3e6cf', emissive: '#ffcf8a', emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 1 }), lx, 1.58, lz, false);
  room.add(shade);
  const lamp = new THREE.PointLight('#ffc98a', 2.2, 7, 1.6); lamp.position.set(lx, 1.5, lz); room.add(lamp);

  // plant in the corner
  const px = -1.95, pz = -1.75;
  room.add(mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.42, 24), mat('#d9d2c5', { roughness: 0.9 }), px, 0.21, pz));
  const leaf = mat('#5f7a55', { roughness: 0.85 });
  [[0, 0.75, 0, 0.3], [0.14, 1.0, 0.06, 0.24], [-0.12, 1.12, -0.04, 0.22], [0.04, 1.32, 0.02, 0.17], [-0.16, 0.9, 0.1, 0.2]]
    .forEach(([x, y, z, r]) => room.add(mesh(new THREE.SphereGeometry(r, 16, 12), leaf, px + x, y, pz + z)));
  room.add(mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.6, 6), mWood, px, 0.6, pz, false));

  // framed print on the right wall (or above the sofa in a cutaway)
  const art = canvasTex(256, 320, (x, w, h) => {
    x.fillStyle = '#f4efe6'; x.fillRect(0, 0, w, h);
    x.fillStyle = P.accent; x.beginPath(); x.arc(w * 0.55, h * 0.42, 62, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2f3a34'; x.fillRect(28, h * 0.62, w - 56, 6); x.fillStyle = '#9aa89a'; x.fillRect(28, h * 0.7, (w - 56) * 0.6, 4);
  });
  const frame = new THREE.Group();
  frame.add(mesh(new THREE.BoxGeometry(0.62, 0.78, 0.03), mat('#2b211a'), 0, 0, 0, false));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.7), new THREE.MeshStandardMaterial({ map: art, roughness: 0.9 })); pic.position.z = 0.017; frame.add(pic);
  if (cutaway){ frame.position.set(-1.3, 1.5, -D / 2 + 0.02); }
  else { frame.position.set(W / 2 - 0.02, 1.55, -0.4); frame.rotation.y = -Math.PI / 2; }
  room.add(frame);

  // what the TV is showing: three channels, switching every few seconds (VsTV: 秒换台; AI 实时字幕)
  const CH = [
    { no: '07', name: '纪录', sub: 'AI 字幕 · 山谷里的清晨，雾正在慢慢散去。', sky: ['#f6c38b', '#7f9cc0'], hills: ['#5d6f7d', '#3c4b58', '#25303a'] },
    { no: '12', name: '自然', sub: 'AI 字幕 · 退潮之后，海鸟沿着沙滩觅食。', sky: ['#bfe0ea', '#5f97b5'], hills: ['#d9c7a2', '#4f86a3', '#2c5c78'] },
    { no: '03', name: '旅行', sub: 'AI 字幕 · 傍晚的老城，灯一盏一盏亮起来。', sky: ['#f19f7a', '#4b3e6b'], hills: ['#3d3550', '#2a2440', '#1a1630'] },
  ];
  const ctx = tvTex.userData.ctx, TW = 640, TH = 368;
  let lastDraw = -1;
  function drawTV(t){
    const ci = Math.floor(t / 6) % CH.length, c = CH[ci], local = t % 6;
    const g = ctx.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, c.sky[0]); g.addColorStop(1, c.sky[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, TW, TH);
    ctx.fillStyle = 'rgba(255,244,220,.85)'; ctx.beginPath(); ctx.arc(TW * 0.68 - t * 2 % 80, TH * 0.36, 26, 0, Math.PI * 2); ctx.fill();
    c.hills.forEach((col, i) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, TH);
      for (let x = 0; x <= TW; x += 16) ctx.lineTo(x, TH * (0.55 + i * 0.12) + Math.sin(x / (90 - i * 18) + i * 2 + t * 0.05 * (i + 1)) * (22 - i * 4));
      ctx.lineTo(TW, TH); ctx.fill();
    });
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, TH - 64, TW, 64);
    ctx.fillStyle = '#fff'; ctx.font = '500 20px "PingFang SC","Noto Sans CJK SC","Noto Serif CJK SC",sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(c.sub, TW / 2, TH - 26);
    if (local < 2.2){
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(22, 22, 122, 42);
      ctx.fillStyle = '#fff'; ctx.font = '600 22px "JetBrains Mono",monospace'; ctx.fillText(c.no, 34, 51);
      ctx.font = '500 19px "PingFang SC","Noto Sans CJK SC","Noto Serif CJK SC",sans-serif'; ctx.fillText(c.name, 78, 50);
    }
    if (local < 0.12){ ctx.fillStyle = 'rgba(10,10,12,.85)'; ctx.fillRect(0, 0, TW, TH); }
    tvTex.needsUpdate = true;
  }
  drawTV(0);
  room.userData = {
    cut, seat: new THREE.Vector3(0, 1.1, 1.42), look: new THREE.Vector3(0, 1.18, -D / 2), lamp, tvGlow, screen, size: { W, D, H },
    tick(t){ const f = Math.floor(t * 12); if (f !== lastDraw){ lastDraw = f; drawTV(t); } },
  };
  return room;
}
