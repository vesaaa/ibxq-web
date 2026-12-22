// IBXQ homepage: a house on an island in the sky.
// Outside: drag to orbit 360°, wheel / pinch to zoom, camera always stays outside.
// Tap a lit window (or a room chip) → fly to that window, fade, and land on the room's
// fixed camera, where only a small look-around is allowed. No auto-rotation anywhere.
// Two looks: day while it is day on the visitor's clock, night (the blue hour) otherwise.
import * as THREE from '../../vendor/three.module.min.js';
import { makeTextures, loadPhotoTextures, TEX, ASSET, clamp, ease, smooth, lerp } from './util.js';
import { buildLights } from './lighting.js';
import { buildHouse } from './house.js';
import { buildRooms, ROOM_CAMS } from './rooms.js';
import { buildYard, pickWeather, SWAY } from './yard.js';
import { PRODUCTS, ORDER } from './products.js';

const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const DEBUG = Q.has('debug');

// Polish phase (2026-12): the yard extras are parked until the basics look right.
// Weather is pinned to clear and the cat / bird / plane events do not fire.
// The code stays; `?ambient=1` turns both back on for a look.
const AMBIENT = Q.get('ambient') === '1';
const FEATURES = { weather: AMBIENT, events: AMBIENT };

// ---------- quality tier ----------
function detectQuality() {
  const q = Q.get('q');
  if (['low', 'mid', 'high'].includes(q)) return q;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (mobile && (cores <= 4 || mem <= 3)) return 'low';
  if (mobile) return 'mid';
  return 'high';
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

// Without WebGL the page falls back to what it already is underneath: a picture of the
// house and the text of the "about" sheet, laid out as an ordinary page (html.static).
function showFallback(reason) {
  document.documentElement.classList.add('static');
  const why = $('#why');
  why.textContent = reason; why.hidden = false;
}

if (!webglOK()) showFallback('你的浏览器没有开启 WebGL，这里是图文版。');
else {
  try { start(); } catch (e) { console.error(e); showFallback('3D 场景没能启动，这里是图文版。'); }
}

function start() {
  let quality = detectQuality();
  const weather = FEATURES.weather ? pickWeather(Q.get('weather')) : 'clear';
  document.documentElement.dataset.weather = weather;

  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
  let dprCap = quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1;
  let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = weather === 'rain' ? 0.95 : 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(weather === 'rain' ? 0x2c3444 : 0x2a3d63, weather === 'rain' ? 0.012 : 0.0042);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 900);

  makeTextures(quality);
  // light: blue-hour sky + western afterglow with a static shadow map; rooms add their own
  // warm point lights and are shielded from the sky light (see lighting.js)
  const lights = buildLights(scene, renderer, quality);
  if (weather === 'rain') { lights.base.hemi = lights.hemi.intensity = 1.1; lights.base.glow = lights.glow.intensity = 0.15; }
  loadPhotoTextures(quality);
  const M = makeMaterials(weather);

  const house = buildHouse(scene, M);
  const R = buildRooms(scene, M, quality);
  const yard = buildYard(scene, M, { quality, weather, reduced, events: FEATURES.events });
  // Soft halo on the wall around each lit room window: one merged additive mesh (1 draw
  // call) standing in for the bloom a camera would give these windows at dusk.
  {
    const pos = [], uv = [];
    const up = new THREE.Vector3(0, 1, 0), c = new THREE.Vector3(), r = new THREE.Vector3();
    for (const id of ORDER) {
      const w = house.windows[id];
      r.crossVectors(up, w.normal).normalize();
      c.copy(w.centre).addScaledVector(w.normal, id === 'cloudroam' ? 0.06 : 0.3);
      const hw = w.w / 2 + 0.9, hh = w.h / 2 + 0.8;
      const P = (sx, sy) => [c.x + r.x * sx * hw, c.y + sy * hh, c.z + r.z * sx * hw];
      pos.push(...P(-1, -1), ...P(1, -1), ...P(1, 1), ...P(-1, -1), ...P(1, 1), ...P(-1, 1));
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const halo = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xffb774, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.renderOrder = 4;
    scene.add(halo);
    house.windowHalo = halo;
  }
  // porch: the gooseneck lamp lights the door, the letters and the step
  const porch = new THREE.PointLight(0xffb673, 2.6, 6, 2);
  porch.position.copy(house.lampSpot);
  scene.add(porch);
  // the lantern on the terrace table: a glow sprite, no light
  {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xffb870, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.copy(house.lantern); sp.scale.setScalar(1.5); scene.add(sp);
    house.lanternGlow = sp;
  }
  // Everything indoors must receive the shadow of the shell, or the afterglow would shine
  // straight through the roof onto furniture and people.
  R.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) o.receiveShadow = true; });
  lights.refreshShadows();
  for (const ms of [1500, 4000, 9000]) setTimeout(lights.refreshShadows, ms);     // again once the foliage photos are in

  // environment reflections from the sky dome, rendered once per look
  let timeNow = 'night';
  const makeEnv = () => {
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(yard.sky.clone());
    const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 16), new THREE.MeshBasicMaterial({ color: timeNow === 'day' ? 0x7d8b9c : 0x1a2036 }));      // light coming up from the clouds
    ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
    envScene.add(ground);
    // by day the sky would flood every surface with ambient light and flatten the sun: it
    // goes into the environment map at half strength
    yard.sky.material.uniforms.uGain.value = timeNow === 'day' ? 0.5 : 1;
    scene.environment?.dispose();
    scene.environment = pm.fromScene(envScene, 0.04, 0.1, 1000).texture;
    yard.sky.material.uniforms.uGain.value = 1;
    pm.dispose();
  };
  makeEnv();
  Promise.all([yard.skyReady, yard.bankReady]).then(makeEnv);

  // ---------- day and night ----------
  // Which one to open with is decided in index.html (clock, `?time=`, or the visitor's own
  // choice this visit) and left in <html data-time>. Everything that differs is set here in
  // one go; a switch happens behind the fade.
  const roomLights = [];
  R.root.traverse((o) => { if (o.isPointLight) roomLights.push([o, o.intensity, o.color.clone()]); });
  const dayWhite = new THREE.Color(0xfff3e4);
  function applyTime(name) {
    const day = name === 'day';
    timeNow = name;
    document.documentElement.dataset.time = name;
    lights.setTime(name);
    if (weather !== 'rain') { scene.fog.color.setHex(day ? 0xb9cfe8 : 0x2a3d63); scene.fog.density = day ? 0.0026 : 0.0036; }
    yard.setTime(day);
    // lamps indoors: off by day, a little neutral fill stands in for daylight bouncing round the room
    for (const [l, i, c] of roomLights) { l.intensity = i * (day ? 0.32 : 1); l.color.copy(c); if (day) l.color.lerp(dayWhite, 0.65); }
    porch.intensity = day ? 0 : 2.6;
    for (const o of [house.windowHalo, house.lanternGlow, ...(house.washes || [])]) if (o) o.visible = !day;
    M.frost.color.setHex(day ? 0xc6d0d6 : 0xd9a46a);
    M.curtainGlow.color.setHex(day ? 0xd8d2c6 : 0xc98a4c);
    M.sheer.emissiveIntensity = day ? 0.1 : 0.75; M.curtain.emissiveIntensity = day ? 0.06 : 0.55;
    M.shade.emissiveIntensity = day ? 0.18 : 1.15; M.skyGlass.emissiveIntensity = day ? 0 : 0.35; M.lampShade.emissiveIntensity = day ? 0 : 0.6;
    M.bulb.color.setHex(day ? 0xe4dfd3 : 0xffdfae); M.paperLantern.color.setHex(day ? 0xe6dcc8 : 0xffd9a3);
    M.glass.envMapIntensity = day ? 2.0 : 2.6;
    makeEnv();
    lights.refreshShadows();
  }
  {
    const first = document.documentElement.dataset.time === 'day' ? 'day' : 'night';
    applyTime(first);
  }

  // ---------- room metadata: window, camera, label ----------
  const ROOMS = {};
  for (const id of ORDER) {
    const w = house.windows[id];
    const cam = ROOM_CAMS[id];
    const approach = w.centre.clone().addScaledVector(w.normal, id === 'homealtar' ? 4.2 : 3.4);
    approach.y += id === 'homealtar' ? 0.4 : 0.15;
    ROOMS[id] = { id, win: w, cam, approach, room: R.rooms[id], hit: house.hit[id] || [] };
  }
  const hitTargets = ORDER.flatMap((id) => ROOMS[id].hit);

  // ---------- UI ----------
  // The outside view carries no captions on people: the house is there to be explored.
  // `?labels=1` brings the window labels back for a look.
  const labelsEl = $('#labels');
  for (const id of (Q.get('labels') === '1' ? ORDER : [])) {
    const p = PRODUCTS[id];
    const b = document.createElement('button');
    b.className = 'label'; b.type = 'button';
    b.innerHTML = `<i style="background-image:url(${ASSET}icon-${p.icon}.png)"></i><span>${p.who}<em>${p.name}</em></span>`;
    b.addEventListener('click', () => enterRoom(id));
    labelsEl.appendChild(b);
    ROOMS[id].label = b;
  }
  const chips = $('#chips');
  for (const id of ORDER) {
    const p = PRODUCTS[id];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip';
    b.innerHTML = `<img src="${ASSET}icon-${p.icon}.png" alt="" width="22" height="22"><span>${p.name}</span>`;
    b.addEventListener('click', () => enterRoom(id));
    chips.appendChild(b);
  }
  // "about" sheet: the studio, the five products as text, contact
  const about = $('#about'), aboutBtn = $('#aboutBtn');
  const aboutOpen = () => document.body.classList.contains('about-open');
  function setAbout(open) {
    document.body.classList.toggle('about-open', open);
    aboutBtn.setAttribute('aria-expanded', String(open));
    (open ? about.querySelector('.close') : aboutBtn).focus({ preventScroll: true });
  }
  aboutBtn.addEventListener('click', () => setAbout(!aboutOpen()));
  about.querySelector('.close').addEventListener('click', () => setAbout(false));
  for (const b of about.querySelectorAll('.go')) b.addEventListener('click', () => { setAbout(false); enterRoom(b.closest('article').dataset.id); });
  const panel = $('#panel');
  $('#back').addEventListener('click', () => exitRoom());
  $('#prev').addEventListener('click', () => stepRoom(-1));
  $('#next').addEventListener('click', () => stepRoom(1));
  const fade = $('#fade');

  // ---------- orbit (outside) ----------
  const target = new THREE.Vector3(0.8, 4.3, 0), pivot = target.clone();
  // Opening view: from the south-east, far enough back to show the whole island hanging in
  // the air, with the entrance, the terrace side and the falls towards the camera.
  const orbit = { theta: 0.84, phi: 0.21, r: 56, vt: 0, vp: 0 };
  const LIM = { phiMax: THREE.MathUtils.degToRad(55), rMin: 17, rMax: 68 };
  // Close in, the camera looks at the house; further out it looks at the island as a whole.
  const targetY = (r) => lerp(4.3, -3.2, smooth(clamp((r - 24) / 32, 0, 1)));
  // Near the island the camera stays above the turrets and the airship; from further away it
  // may sink below the edge and look up at the rock.
  const phiMin = (r) => Math.asin(clamp(((r < 36 ? lerp(5.5, 6.4, smooth(clamp((r - 20) / 6, 0, 1))) : lerp(6.4, -15, smooth(clamp((r - 36) / 14, 0, 1)))) - targetY(r)) / r, -0.5, 0.9));
  function fitRadius() {
    const a = camera.aspect;
    camera.fov = a < 0.8 ? 52 : 40;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const need = Math.min(78, Math.max(23.5 / (halfH * Math.min(a, 1.5)), 22.6 / halfH));
    LIM.rMax = Math.max(68, need * 1.1);
    return clamp(need, LIM.rMin, LIM.rMax);
  }
  // The arrival: once, as the page opens, the camera drifts the last stretch in. It ends by
  // itself, and any touch, key or click hands the camera over where it is.
  const arrive = { k: reduced || Q.has('view') || Q.has('room') ? 0 : 1, on: false };
  const settle = () => { if (!arrive.k) return; const e = smooth(arrive.k); orbit.r *= 1 + 0.14 * e; orbit.theta += 0.14 * e; orbit.phi += 0.05 * e; arrive.k = 0; };
  function orbitPose(o, outPos) {
    const e = smooth(arrive.k), r = o.r * (1 + 0.14 * e), ph = o.phi + 0.05 * e, th = o.theta + 0.14 * e;
    target.y = targetY(r);
    return outPos.set(
      target.x + r * Math.cos(ph) * Math.sin(th),
      target.y + r * Math.sin(ph),
      target.z + r * Math.cos(ph) * Math.cos(th));
  }

  // ---------- mode state ----------
  let mode = 'outside';     // outside | flying | room
  let cur = null;           // current room id
  const look = { yaw: 0, pitch: 0 };
  let saved = null;
  const tmpV = new THREE.Vector3(), tmpL = new THREE.Vector3();
  const anim = { t: 0, dur: 0, from: null, to: null, fromL: null, toL: null, fov0: 40, fov1: 40, done: null, active: false };

  // Flights interpolate in orbit coordinates around the house (yaw, pitch, distance), so the
  // camera swings around the outside instead of cutting through walls.
  const toOrbit = (p) => { const d = p.clone().sub(pivot); const r = d.length(); return { theta: Math.atan2(d.x, d.z), phi: Math.asin(clamp(d.y / r, -1, 1)), r }; };
  function flyTo(pos, lookAt, fov, dur, done) {
    const a = toOrbit(camera.position), b = toOrbit(pos);
    let dth = b.theta - a.theta;
    dth = ((dth + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    anim.a = a; anim.b = { ...b, theta: a.theta + dth };
    camera.getWorldDirection(tmpV);
    anim.fromL = camera.position.clone().addScaledVector(tmpV, camera.position.distanceTo(target));
    anim.toL = lookAt.clone();
    anim.fov0 = camera.fov; anim.fov1 = fov;
    anim.t = 0; anim.dur = reduced ? 0.01 : dur; anim.done = done; anim.active = true;
  }
  function fadeTo(op, dur) {
    return new Promise((res) => {
      fade.style.transition = `opacity ${reduced ? 0.15 : dur}s ease`;
      requestAnimationFrame(() => { fade.style.opacity = op; });
      setTimeout(res, (reduced ? 0.15 : dur) * 1000 + 30);
    });
  }
  function applyOffset() {
    const w = innerWidth, h = innerHeight;
    if (document.body.classList.contains('in-room')) {
      if (w > 720) camera.setViewOffset(w, h, Math.min(200, w * 0.14), 0, w, h);
      else camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function setRoomCamera(id, back = 0) {
    const c = ROOMS[id].cam;
    const dir = c.target.clone().sub(c.pos).normalize();
    camera.position.copy(c.pos).addScaledVector(dir, -back);
    camera.fov = c.fov * (camera.aspect < 0.8 ? 1.25 : 1);
    camera.lookAt(c.target);
    camera.updateProjectionMatrix();
  }
  // ---------- switching between day and night ----------
  const timeBtn = $('#timeBtn');
  let timeBusy = false;
  const syncTimeBtn = () => { const t = timeNow === 'day' ? '切换到夜晚' : '切换到白天'; timeBtn.setAttribute('aria-label', t); timeBtn.title = t; };
  async function setTime(name, byUser) {
    if (name === timeNow || timeBusy || mode === 'flying') return;
    timeBusy = true;
    if (byUser) { try { sessionStorage.setItem('ibxq-time', name); } catch { /* private mode */ } }
    await fadeTo(1, 0.3);
    applyTime(name); syncTimeBtn();
    await fadeTo(0, 0.5);
    timeBusy = false;
  }
  timeBtn.addEventListener('click', () => setTime(timeNow === 'day' ? 'night' : 'day', true));
  syncTimeBtn();
  // Follow the clock while the page stays open, unless the visitor (or the address) chose.
  setInterval(() => {
    let chosen = Q.get('time');
    try { chosen ||= sessionStorage.getItem('ibxq-time'); } catch { /* private mode */ }
    if (chosen === 'day' || chosen === 'night') return;
    const h = new Date().getHours();
    setTime(h >= 6 && h < 18 ? 'day' : 'night', false);
  }, 60000);

  async function enterRoom(id) {
    if (mode === 'flying' || timeBusy) return;
    if (mode === 'room') { if (id !== cur) await switchRoom(id); return; }
    settle();
    mode = 'flying'; cur = id;
    saved = { ...orbit };
    document.body.classList.add('busy');
    const r = ROOMS[id];
    await new Promise((res) => flyTo(r.approach, r.win.centre, 40, 1.1, res));
    await fadeTo(1, 0.25);
    look.yaw = 0; look.pitch = 0;
    showRoom(id);
    setRoomCamera(id, 0.3);
    anim.active = false;
    roomIntro = 1;
    await fadeTo(0, 0.45);
    mode = 'room';
    document.body.classList.remove('busy');
  }
  async function switchRoom(id) {
    mode = 'flying';
    await fadeTo(1, 0.22);
    cur = id; look.yaw = 0; look.pitch = 0;
    showRoom(id);
    setRoomCamera(id, 0.3); roomIntro = 1;
    await fadeTo(0, 0.4);
    mode = 'room';
  }
  function stepRoom(d) {
    const i = ORDER.indexOf(cur);
    enterRoom(ORDER[(i + d + ORDER.length) % ORDER.length]);
  }
  async function exitRoom() {
    if (mode !== 'room') return;
    mode = 'flying';
    document.body.classList.add('busy');
    await fadeTo(1, 0.22);
    const r = ROOMS[cur];
    hideRoom();
    camera.position.copy(r.approach); camera.fov = 40; camera.lookAt(r.win.centre); camera.updateProjectionMatrix();
    await fadeTo(0, 0.3);
    Object.assign(orbit, saved, { vt: 0, vp: 0 });
    await new Promise((res) => flyTo(orbitPose(orbit, new THREE.Vector3()), target, fitFov(), 1.0, res));
    mode = 'outside'; cur = null;
    document.body.classList.remove('busy');
  }
  function fitFov() { return camera.aspect < 0.8 ? 52 : 40; }
  function roomPose(id, back) {
    const c = ROOMS[id].cam;
    const dir = c.target.clone().sub(c.pos).normalize();
    return { pos: c.pos.clone().addScaledVector(dir, -back), look: c.target.clone() };
  }
  let roomIntro = 0;
  function showRoom(id) {
    const p = PRODUCTS[id];
    panel.querySelector('.icon').src = `${ASSET}icon-${p.icon}.png`;
    panel.querySelector('h2').textContent = p.name;
    panel.querySelector('.tag').textContent = `${p.tag} · ${p.who}${p.doing}`;
    panel.querySelector('.desc').innerHTML = p.desc.map((d) => `<p>${d}</p>`).join('');
    panel.querySelector('.specs').innerHTML = p.specs.map((s) => `<span>${s}</span>`).join('');
    const a = panel.querySelector('.link');
    if (p.url) { a.href = p.url; a.textContent = p.urlText; a.hidden = false; } else a.hidden = true;
    document.body.classList.add('in-room');
    lights.setIndoor(true);
    panel.hidden = false;
    applyOffset();
    // hide what cannot be seen from inside: the yard ambient keeps its last frame
    for (const k of ORDER) R.rooms[k].group.visible = true;
  }
  function hideRoom() {
    document.body.classList.remove('in-room');
    lights.setIndoor(false);
    panel.hidden = true;
    applyOffset();
    R.rooms.cloudroam.pad.pause();
  }

  // ---------- input ----------
  const ptrs = new Map();
  let downAt = null, moved = 0, pinch0 = 0, r0 = 0;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());      // a long press on a phone is a drag that has not moved yet
  canvas.addEventListener('pointerdown', (e) => {
    if (aboutOpen()) setAbout(false);
    settle();
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; orbit.vt = orbit.vp = 0; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); r0 = orbit.r; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) { hover(e); return; }
    const p = ptrs.get(e.pointerId);
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (mode === 'outside' && pinch0 > 0) orbit.r = clamp(r0 * pinch0 / d, LIM.rMin, LIM.rMax);
      return;
    }
    const k = 1 / Math.max(300, Math.min(innerWidth, innerHeight));
    if (mode === 'outside') {
      orbit.vt = -dx * k * 3.2; orbit.vp = dy * k * 2.2;
      orbit.theta += orbit.vt; orbit.phi = clamp(orbit.phi + orbit.vp, phiMin(orbit.r), LIM.phiMax);
    } else if (mode === 'room') {
      look.yaw = clamp(look.yaw + dx * k * 1.4, -0.436, 0.436);       // ±25°
      look.pitch = clamp(look.pitch + dy * k * 1.0, -0.175, 0.175);   // ±10°
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0 && downAt && moved < 8 && performance.now() - downAt.t < 500 && mode === 'outside') tap(e);
    if (ptrs.size < 2) pinch0 = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); settle();
    if (mode === 'outside') orbit.r = clamp(orbit.r * Math.exp(e.deltaY * 0.0012), LIM.rMin, LIM.rMax);
  }, { passive: false });
  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(hitTargets, false);
    if (!hits.length) return null;
    // only count windows that face the camera
    const id = hits[0].object.userData.room;
    return facing(id) > 0.15 ? id : null;
  }
  function tap(e) { const id = pick(e); if (id) enterRoom(id); }
  let hoverId = null;
  function hover(e) {
    if (mode !== 'outside' || e.pointerType === 'touch') return;
    const id = pick(e);
    if (id !== hoverId) {
      if (hoverId) ROOMS[hoverId].label?.classList.remove('hot');
      hoverId = id;
      if (id) ROOMS[id].label?.classList.add('hot');
      canvas.style.cursor = id ? 'pointer' : '';
    }
  }
  addEventListener('keydown', (e) => {
    if (aboutOpen()) { if (e.key === 'Escape') setAbout(false); return; }
    if (e.key === 'Escape') exitRoom();
    if (/^[1-5]$/.test(e.key)) enterRoom(ORDER[+e.key - 1]);
    if (mode === 'outside') {
      if (e.key.startsWith('Arrow')) settle();
      if (e.key === 'ArrowLeft') orbit.theta -= 0.15;
      if (e.key === 'ArrowRight') orbit.theta += 0.15;
      if (e.key === 'ArrowUp') orbit.phi = clamp(orbit.phi + 0.08, phiMin(orbit.r), LIM.phiMax);
      if (e.key === 'ArrowDown') orbit.phi = clamp(orbit.phi - 0.08, phiMin(orbit.r), LIM.phiMax);
    }
  });

  function facing(id) {
    const w = ROOMS[id].win;
    tmpV.copy(camera.position).sub(w.centre).normalize();
    return tmpV.dot(w.normal);
  }

  // ---------- resize ----------
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (mode === 'outside') { camera.fov = fitFov(); orbit.r = clamp(orbit.r, LIM.rMin, Math.max(LIM.rMax, fitRadius())); }
    else if (mode === 'room' && cur) camera.fov = ROOMS[cur].cam.fov * (camera.aspect < 0.8 ? 1.25 : 1);
    applyOffset();
    if (yard.stars) yard.stars.material.uniforms.uPx.value = dpr;
    yard.lampHalo.material.uniforms.uH.value = renderer.domElement.height / 2;
  }
  addEventListener('resize', resize);
  resize();
  orbit.r = fitRadius();
  camera.fov = fitFov(); camera.updateProjectionMatrix();
  orbitPose(orbit, camera.position); camera.lookAt(target);

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let t = 0, frames = 0, acc = 0, perfChecked = false;
  const dbg = DEBUG ? $('#debug') : null;
  if (dbg) dbg.hidden = false;
  if (FEATURES.events && Q.get('event')) setTimeout(() => yard.forceEvent(Q.get('event')), 600);
  if (Q.get('room')) setTimeout(() => enterRoom(Q.get('room')), 300);
  if (Q.has('view')) { const v = Q.get('view').split(',').map(Number); orbit.theta = v[0] * Math.PI / 180; orbit.phi = (v[1] ?? 12) * Math.PI / 180; if (v[2]) orbit.r = v[2]; }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;

    if (mode === 'outside') {
      if (arrive.on && arrive.k) arrive.k = Math.max(0, arrive.k - dt / 6);
      if (!ptrs.size) {     // inertia after release (stops quickly; never self-starts)
        orbit.vt *= Math.pow(0.04, dt); orbit.vp *= Math.pow(0.04, dt);
        if (Math.abs(orbit.vt) > 1e-5) orbit.theta += orbit.vt;
        if (Math.abs(orbit.vp) > 1e-5) orbit.phi = clamp(orbit.phi + orbit.vp, phiMin(orbit.r), LIM.phiMax);
      }
      orbit.phi = Math.max(orbit.phi, phiMin(orbit.r));      // zooming in from below lifts the camera over the edge
      orbitPose(orbit, camera.position);
      camera.lookAt(target);
    } else if (anim.active) {
      anim.t += dt / anim.dur;
      const k = ease(Math.min(1, anim.t));
      const kr = smooth(clamp((k - 0.15) / 0.85, 0, 1));     // close in after most of the swing
      const th = lerp(anim.a.theta, anim.b.theta, k), ph = lerp(anim.a.phi, anim.b.phi, k), rr = lerp(anim.a.r, anim.b.r, kr);
      camera.position.set(pivot.x + rr * Math.cos(ph) * Math.sin(th), pivot.y + rr * Math.sin(ph), pivot.z + rr * Math.cos(ph) * Math.cos(th));
      {     // coming up from below: over the edge of the terrace first, then down to the window
        const d = Math.hypot(camera.position.x, camera.position.z);
        const floor = d > 16 ? lerp(-32, 6, smooth(clamp((40 - d) / 14, 0, 1))) : lerp(1.3, 6, smooth(clamp((d - 11) / 5, 0, 1)));
        camera.position.y = Math.max(camera.position.y, floor);
      }
      tmpL.lerpVectors(anim.fromL, anim.toL, k * k);
      camera.lookAt(tmpL);
      camera.fov = lerp(anim.fov0, anim.fov1, k); camera.updateProjectionMatrix();
      if (anim.t >= 1) { anim.active = false; anim.done?.(); }
    } else if (mode === 'room' || (mode === 'flying' && cur && document.body.classList.contains('in-room'))) {
      const c = ROOMS[cur].cam;
      roomIntro = Math.max(0, roomIntro - dt * 1.1);
      const dir = c.target.clone().sub(c.pos).normalize();
      camera.position.copy(c.pos).addScaledVector(dir, -0.3 * smooth(roomIntro));
      const base = new THREE.Spherical().setFromVector3(dir);
      base.theta -= look.yaw; base.phi = clamp(base.phi + look.pitch, 0.2, Math.PI - 0.2);
      tmpL.setFromSpherical(base).add(camera.position);
      camera.lookAt(tmpL);
    }

    // debug hook for automated checks: window.__peek = [[x,y,z],[lx,ly,lz]] pins the camera
    if (DEBUG && window.__peek) { camera.position.fromArray(window.__peek[0]); camera.lookAt(...window.__peek[1]); }

    // rooms: animate only what can be seen
    for (const id of ORDER) {
      const r = ROOMS[id];
      let active;
      if (document.body.classList.contains('in-room')) active = id === cur;
      else active = facing(id) > 0.2 && camera.position.distanceTo(r.win.centre) < 48;
      r.room.group.visible = document.body.classList.contains('in-room') ? id === cur : facing(id) > -0.05;
      r.room.update(t, dt, active);
      if (r.label) {
        const show = mode === 'outside' && facing(id) > 0.35;
        if (show) {
          tmpV.copy(r.win.centre).addScaledVector(r.win.normal, 0.2);
          tmpV.y += r.win.h / 2 + 0.25;
          tmpV.project(camera);
          const x = (tmpV.x * 0.5 + 0.5) * innerWidth, y = (-tmpV.y * 0.5 + 0.5) * innerHeight;
          r.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
          r.label.classList.toggle('on', tmpV.z < 1 && x > 0 && x < innerWidth && y > 40 && y < innerHeight - 40);
        } else r.label.classList.remove('on');
      }
    }
    // the yard (weather, sway, animals) runs only outside
    if (!document.body.classList.contains('in-room')) {
      SWAY.uTime.value = t;
      yard.update(t, dt, house);
    }

    if (window.__house?.shot) { const [p, l, f] = window.__house.shot; camera.position.fromArray(p); camera.lookAt(...l); if (f) { camera.fov = f; camera.updateProjectionMatrix(); } }      // ?debug: a free camera for checking details
    renderer.render(scene, camera);

    // adaptive resolution: if the first seconds are slow, drop the pixel ratio once or twice
    frames++; acc += dt;
    if (!perfChecked && t > 3 && frames > 90) {
      const avg = acc / frames;
      if (avg > 1 / 40 && yard.clouds.steps > 13) { yard.clouds.setSteps(13); frames = 0; acc = 0; }      // the clouds are the largest cost
      else if (avg > 1 / 40 && dpr > 1) { dpr = Math.max(1, dpr * 0.75); renderer.setPixelRatio(dpr); resize(); frames = 0; acc = 0; }
      else perfChecked = true;
    }
    if (dbg && frames % 15 === 0) {
      const i = renderer.info.render;
      dbg.textContent = `${quality} · ${weather} · dpr ${dpr.toFixed(2)} · ${(1000 * acc / Math.max(1, frames)).toFixed(1)} ms · calls ${i.calls} · tris ${(i.triangles / 1000).toFixed(1)}k`;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // The poster stays up until the photo textures and screens are in (8 s at most), so the
  // first thing a visitor sees is the finished house, not grey placeholder surfaces.
  const bar = $('#loader i');
  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    lights.refreshShadows();
    requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.classList.add('ready'); arrive.on = true; }));
  };
  THREE.DefaultLoadingManager.onProgress = (_url, n, total) => { bar.style.transform = `scaleX(${(n / total).toFixed(3)})`; };
  THREE.DefaultLoadingManager.onLoad = reveal;
  setTimeout(reveal, 8000);
  window.__house = { renderer, scene, camera, enterRoom, exitRoom, setTime, orbit, look, yard, lights, M, info: () => renderer.info.render };
}

// A small framed print for the living room: soft dusk hills, drawn once into a canvas.
// Woven blue plaid for the bay seat: one 24 cm repeat, drawn once on a small canvas.
function makePlaid() {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d');
  x.fillStyle = '#8d97a8'; x.fillRect(0, 0, n, n);
  const band = (a, w, col) => { x.fillStyle = col; x.fillRect(a, 0, w, n); x.fillRect(0, a, n, w); };
  band(8, 40, 'rgba(52,66,96,0.5)'); band(74, 22, 'rgba(230,224,212,0.42)');
  band(26, 4, 'rgba(232,226,214,0.5)'); band(110, 3, 'rgba(40,52,80,0.55)'); band(60, 2, 'rgba(40,52,80,0.4)');
  const d = x.getImageData(0, 0, n, n), a = d.data;      // weave: alternate threads a little lighter and darker
  for (let i = 0; i < n * n; i++) {
    const u = i % n, v = (i / n) | 0, k = (((u + v) & 1) ? 7 : -7) + ((u * 37 + v * 91) % 11) - 5;
    a[i * 4] += k; a[i * 4 + 1] += k; a[i * 4 + 2] += k;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// Lit curtain seen from outside: pleats, brighter low down where the lamp is.
function makeDrape() {
  const w = 128, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
  for (let i = 0; i < w * h; i++) {
    const u = (i % w) / w, v = ((i / w) | 0) / h;
    const pleat = 0.78 + 0.22 * Math.sin(u * Math.PI * 2 * 9 + Math.sin(v * 5) * 0.4);
    const lamp = Math.exp(-((u - 0.62) ** 2 * 7 + (v - 0.68) ** 2 * 5));
    const k = pleat * (0.42 + 0.3 * v + 0.55 * lamp), gap = Math.abs(u - 0.5) < 0.012 ? 0.55 : 1;
    d[i * 4] = Math.min(255, 255 * k * gap); d[i * 4 + 1] = Math.min(255, 235 * k * gap); d[i * 4 + 2] = Math.min(255, 205 * k * gap); d[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makePrint() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 180;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 180);
  g.addColorStop(0, '#e9dcc6'); g.addColorStop(0.55, '#e7c9a6'); g.addColorStop(1, '#c9b79a');
  x.fillStyle = g; x.fillRect(0, 0, 256, 180);
  const hills = [['#b9b39c', 105, 18], ['#8f9a86', 122, 24], ['#66786c', 142, 16], ['#465a52', 160, 10]];
  hills.forEach(([col, base, amp], k) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, 180);
    for (let u = 0; u <= 256; u += 8) x.lineTo(u, base - Math.sin(u * 0.02 + k * 1.7) * amp - Math.sin(u * 0.055 + k) * amp * 0.35);
    x.lineTo(256, 180); x.fill();
  });
  x.fillStyle = 'rgba(255,240,215,0.9)'; x.beginPath(); x.arc(178, 62, 13, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeMaterials(weather) {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const W = (o) => { const m = S(o); m.userData.grain = true; return m; };   // wood: grain-aware UVs
  const wet = weather === 'rain';
  const M = {
    // lime render: warm white. The photo is slightly yellow, the tint pulls it to ivory.
    plaster: S({ map: TEX.plaster, bumpMap: TEX.plaster, bumpScale: 1.2, roughness: 0.96, color: 0xfff6ea }),
    paint: S({ color: 0xf6ecdc, roughness: 0.95 }),
    slab: S({ color: 0xf1e8da, roughness: 1 }),
    stone: S({ map: TEX.stone, roughness: wet ? 0.5 : 0.88 }),
    boulder: S({ map: TEX.stone, bumpMap: TEX.stone, bumpScale: 3, color: 0x8f8b86, roughness: 0.95 }),
    stoneDark: S({ map: TEX.stone, color: 0x9a948a, roughness: wet ? 0.5 : 0.95 }),
    oak: W({ map: TEX.oak, roughness: 0.6, color: 0xe9dccb }),
    cedar: W({ map: TEX.oak, roughness: 0.7, color: 0xcf9c6c }),
    wash: new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xffb070, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
    oakDark: W({ map: TEX.walnut, color: 0xffffff, roughness: 0.5 }),
    oakDoor: W({ map: TEX.oak, color: 0xe2b27c, roughness: 0.5 }),
    deck: W({ map: TEX.oak, color: 0xb08a66, roughness: wet ? 0.4 : 0.8 }),
    planks: S({ map: TEX.planks, roughness: 0.5, color: 0xf0dcc0 }),
    planksPale: S({ map: TEX.planks, color: 0xfff0dc, roughness: 0.6 }),
    alu: S({ color: 0x1b1c1e, metalness: 0.55, roughness: 0.45 }),
    aluLight: S({ color: 0xb9bdc3, metalness: 0.85, roughness: 0.3 }),
    // Glass only adds its reflection (black base, additive): faint head-on, stronger at a
    // glancing angle, so the rooms stay clear and the panes still read as glass.
    glass: S({ color: 0x000000, roughness: 0.06, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.6 }),
    frost: new THREE.MeshBasicMaterial({ color: 0xd9a46a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    skyGlass: S({ color: 0x1a2436, metalness: 0.3, roughness: 0.05, emissive: 0x5a4a38, emissiveIntensity: 0.35 }),
    // zinc: plain colour with a little tonal patina; the standing seams are real geometry
    roof: S({ map: TEX.patina, metalness: 0.3, roughness: wet ? 0.28 : 0.55, color: 0x7d838c }),
    roofTrim: S({ color: 0x3a3d42, metalness: 0.4, roughness: 0.5 }),
    roofSeam: S({ color: 0x8a9099, metalness: 0.3, roughness: 0.5 }),
    gutter: S({ color: 0x3a3d42, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide }),
    soffit: S({ color: 0xe9e2d6, roughness: 1 }),
    lampShade: S({ color: 0x18191b, metalness: 0.7, roughness: 0.45, side: THREE.DoubleSide, emissive: 0x3a2a18, emissiveIntensity: 0.6 }),
    brass: S({ color: 0xd2a861, metalness: 1, roughness: 0.3, envMapIntensity: 1.4 }),
    black: S({ color: 0x0f1012, roughness: 0.45 }),
    blackMetal: S({ color: 0x18191b, metalness: 0.7, roughness: 0.45 }),
    iron: S({ color: 0x23262b, metalness: 0.85, roughness: 0.45 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xffdfae, toneMapped: false }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffc46a, toneMapped: false }),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
    fabricGreen: S({ map: TEX.boucle, color: 0xcfe0c4, roughness: 1 }),
    fabricGrey: S({ map: TEX.linen, color: 0x6c6f74, roughness: 1 }),
    fabricCream: S({ map: TEX.linen, color: 0xfff6e6, roughness: 1 }),
    fabricBlue: S({ map: TEX.linen, color: 0x7f9dc0, roughness: 1 }),
    fabricRed: S({ map: TEX.linen, color: 0xa03a34, roughness: 1 }),
    rug: S({ map: TEX.linen, color: 0xb9a78e, roughness: 1 }),
    rugKid: S({ map: TEX.linen, color: 0xc2d0de, roughness: 1 }),
    tatami: S({ map: TEX.linen, color: 0xd9c27e, roughness: 0.95 }),
    ceramic: S({ color: 0xf1eee8, roughness: 0.3 }),
    ceramicDark: S({ color: 0x3e4a52, roughness: 0.4 }),
    shade: S({ map: TEX.linen, color: 0xfff1db, emissive: 0xffc68a, emissiveMap: TEX.linen, emissiveIntensity: 1.15, side: THREE.DoubleSide, roughness: 1 }),
    shadeDark: S({ color: 0x24272b, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }),
    paintingA: S({ color: 0x7a8d9a, roughness: 0.8 }),
    bookA: S({ color: 0x7a2e2a, roughness: 0.8 }),
    bookB: S({ color: 0x2f4d6b, roughness: 0.8 }),
    bookC: S({ color: 0xc4b089, roughness: 0.8 }),
    sail: S({ color: 0xd45a30, side: THREE.DoubleSide, roughness: 0.8 }),
    leafStem: S({ color: 0x3d5a2a }),
    curtainGlow: new THREE.MeshBasicMaterial({ map: makeDrape(), color: 0xc98a4c, side: THREE.DoubleSide }),
    sheer: S({ color: 0xf2e2c6, emissive: 0xb88550, emissiveIntensity: 0.75, transparent: true, opacity: 0.82, side: THREE.DoubleSide, roughness: 1 }),
    paperLantern: new THREE.MeshBasicMaterial({ color: 0xffd9a3, toneMapped: false }),
    curtain: S({ map: TEX.linen, color: 0xfff4e2, roughness: 1, side: THREE.DoubleSide, emissive: 0x7a5630, emissiveIntensity: 0.55 }),
    terracotta: S({ color: 0xb06a48, roughness: 0.85 }),
    twig: S({ color: 0x4a3626, roughness: 0.9 }),
    blossom: S({ color: 0xf6d5d0, roughness: 0.7 }),
    blossomWhite: S({ color: 0xfbf6ea, roughness: 0.7 }),
    wicker: S({ map: TEX.linen, color: 0xc49a5e, roughness: 0.9 }),
    tea: S({ color: 0x8a4a14, roughness: 0.15 }),
    teaGlass: S({ color: 0xd08a3a, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.6, envMapIntensity: 1.5 }),
    globe: S({ color: 0x9c8a62, roughness: 0.6 }),
    print: S({ map: makePrint(), roughness: 0.9 }),
    plaid: (() => { const t = makePlaid(); t.repeat.set(1 / 0.24, 1 / 0.24); return S({ map: t, roughness: 1 }); })(),
    plaidPillow: (() => { const t = makePlaid(); t.repeat.set(5, 3); return S({ map: t, roughness: 1 }); })(),
  };
  M.plaster.envMapIntensity = 0.5; M.paint.envMapIntensity = 0.4; M.slab.envMapIntensity = 0.4;
  return M;
}
