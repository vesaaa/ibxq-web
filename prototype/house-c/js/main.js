// IBXQ homepage prototype, house C ("七点钟的房子").
// Outside: drag to orbit 360°, wheel / pinch to zoom, camera always stays outside.
// Tap a lit window (or a room chip) → fly to that window, fade, and land on the room's
// fixed camera, where only a small look-around is allowed. No auto-rotation anywhere.
import * as THREE from '../../../vendor/three.module.min.js';
import { makeTextures, TEX, clamp, ease, smooth, lerp } from './util.js';
import { buildHouse } from './house.js';
import { buildRooms, ROOM_CAMS } from './rooms.js';
import { buildYard, pickWeather, SWAY } from './yard.js';
import { PRODUCTS, ORDER } from './products.js';

const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const DEBUG = Q.has('debug');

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

function showFallback(reason) {
  document.documentElement.classList.add('no-webgl');
  const el = $('#fallback');
  el.hidden = false;
  el.querySelector('.why').textContent = reason;
  el.querySelector('ul').innerHTML = ORDER.map((id) => {
    const p = PRODUCTS[id];
    return `<li><img src="./assets/icon-${p.icon}.png" alt="" width="40" height="40"><div><b>${p.name}</b> <span>${p.tag}</span><p>${p.desc}</p></div></li>`;
  }).join('');
}

if (!webglOK()) showFallback('你的浏览器没有开启 WebGL，这里显示静态图和文字版。');
else {
  try { start(); } catch (e) { console.error(e); showFallback('3D 场景没能启动，这里显示静态图和文字版。'); }
}

function start() {
  let quality = detectQuality();
  const weather = pickWeather(Q.get('weather'));
  document.documentElement.dataset.weather = weather;

  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
  let dprCap = quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1;
  let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = weather === 'rain' ? 0.95 : 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(weather === 'rain' ? 0x2c3444 : 0x30466c, weather === 'rain' ? 0.02 : 0.011);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 900);

  makeTextures(quality);
  const M = makeMaterials(weather);

  // light: blue-hour sky + moon; rooms add their own warm point lights
  const hemi = new THREE.HemisphereLight(0x7d97c4, 0x3a3228, weather === 'rain' ? 1.3 : 1.75);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xb3c6ea, weather === 'rain' ? 0.2 : 0.75);
  moon.position.set(16, 12, -17);
  scene.add(moon);

  const house = buildHouse(scene, M);
  const R = buildRooms(scene, M, quality);
  const yard = buildYard(scene, M, { quality, weather, reduced });

  // environment reflections from the sky dome, rendered once
  {
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(yard.sky.clone());
    const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 16), new THREE.MeshBasicMaterial({ color: 0x15171a }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
    envScene.add(ground);
    scene.environment = pm.fromScene(envScene, 0.04, 0.1, 1000).texture;
    pm.dispose();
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
  const labelsEl = $('#labels');
  for (const id of ORDER) {
    const p = PRODUCTS[id];
    const b = document.createElement('button');
    b.className = 'label'; b.type = 'button';
    b.innerHTML = `<i style="background-image:url(./assets/icon-${p.icon}.png)"></i><span>${p.who}<em>${p.name}</em></span>`;
    b.addEventListener('click', () => enterRoom(id));
    labelsEl.appendChild(b);
    ROOMS[id].label = b;
  }
  const chips = $('#chips');
  for (const id of ORDER) {
    const p = PRODUCTS[id];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip';
    b.innerHTML = `<img src="./assets/icon-${p.icon}.png" alt="" width="22" height="22"><span>${p.name}</span>`;
    b.addEventListener('click', () => enterRoom(id));
    chips.appendChild(b);
  }
  const panel = $('#panel');
  $('#back').addEventListener('click', () => exitRoom());
  $('#prev').addEventListener('click', () => stepRoom(-1));
  $('#next').addEventListener('click', () => stepRoom(1));
  const fade = $('#fade');

  // ---------- orbit (outside) ----------
  const target = new THREE.Vector3(0, 3.7, 0);
  const orbit = { theta: -0.72, phi: 0.2, r: 24, vt: 0, vp: 0 };
  const LIM = { phiMin: THREE.MathUtils.degToRad(4), phiMax: THREE.MathUtils.degToRad(55), rMin: 15, rMax: 38 };
  function fitRadius() {
    const a = camera.aspect;
    camera.fov = a < 0.8 ? 52 : 40;
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const need = Math.max(7.2 / (halfH * Math.min(a, 1.5)), 6.5 / halfH);
    LIM.rMax = Math.max(38, need * 1.35);
    return clamp(need, LIM.rMin, LIM.rMax);
  }
  function orbitPose(o, outPos) {
    return outPos.set(
      target.x + o.r * Math.cos(o.phi) * Math.sin(o.theta),
      target.y + o.r * Math.sin(o.phi),
      target.z + o.r * Math.cos(o.phi) * Math.cos(o.theta));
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
  const toOrbit = (p) => { const d = p.clone().sub(target); const r = d.length(); return { theta: Math.atan2(d.x, d.z), phi: Math.asin(clamp(d.y / r, -1, 1)), r }; };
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
  async function enterRoom(id) {
    if (mode === 'flying') return;
    if (mode === 'room') { if (id !== cur) await switchRoom(id); return; }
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
    panel.querySelector('.icon').src = `./assets/icon-${p.icon}.png`;
    panel.querySelector('h2').textContent = p.name;
    panel.querySelector('.tag').textContent = `${p.tag} · ${p.who}${p.doing}`;
    panel.querySelector('.desc').innerHTML = p.desc.map((d) => `<p>${d}</p>`).join('');
    panel.querySelector('.specs').innerHTML = p.specs.map((s) => `<span>${s}</span>`).join('');
    const a = panel.querySelector('.link');
    if (p.url) { a.href = p.url; a.textContent = p.urlText; a.hidden = false; } else a.hidden = true;
    document.body.classList.add('in-room');
    panel.hidden = false;
    applyOffset();
    // hide what cannot be seen from inside: the yard ambient keeps its last frame
    for (const k of ORDER) R.rooms[k].group.visible = true;
  }
  function hideRoom() {
    document.body.classList.remove('in-room');
    panel.hidden = true;
    applyOffset();
    R.rooms.cloudroam.pad.pause();
  }

  // ---------- input ----------
  const ptrs = new Map();
  let downAt = null, moved = 0, pinch0 = 0, r0 = 0;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  canvas.addEventListener('pointerdown', (e) => {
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
      orbit.theta += orbit.vt; orbit.phi = clamp(orbit.phi + orbit.vp, LIM.phiMin, LIM.phiMax);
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
    e.preventDefault();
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
      if (hoverId) ROOMS[hoverId].label.classList.remove('hot');
      hoverId = id;
      if (id) ROOMS[id].label.classList.add('hot');
      canvas.style.cursor = id ? 'pointer' : '';
    }
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') exitRoom();
    if (/^[1-5]$/.test(e.key)) enterRoom(ORDER[+e.key - 1]);
    if (mode === 'outside') {
      if (e.key === 'ArrowLeft') orbit.theta -= 0.15;
      if (e.key === 'ArrowRight') orbit.theta += 0.15;
      if (e.key === 'ArrowUp') orbit.phi = clamp(orbit.phi + 0.08, LIM.phiMin, LIM.phiMax);
      if (e.key === 'ArrowDown') orbit.phi = clamp(orbit.phi - 0.08, LIM.phiMin, LIM.phiMax);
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
  if (Q.get('event')) setTimeout(() => yard.forceEvent(Q.get('event')), 600);
  if (Q.get('room')) setTimeout(() => enterRoom(Q.get('room')), 300);
  if (Q.has('view')) { const v = Q.get('view').split(',').map(Number); orbit.theta = v[0] * Math.PI / 180; orbit.phi = (v[1] ?? 12) * Math.PI / 180; if (v[2]) orbit.r = v[2]; }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;

    if (mode === 'outside') {
      if (!ptrs.size) {     // inertia after release (stops quickly; never self-starts)
        orbit.vt *= Math.pow(0.04, dt); orbit.vp *= Math.pow(0.04, dt);
        if (Math.abs(orbit.vt) > 1e-5) orbit.theta += orbit.vt;
        if (Math.abs(orbit.vp) > 1e-5) orbit.phi = clamp(orbit.phi + orbit.vp, LIM.phiMin, LIM.phiMax);
      }
      orbitPose(orbit, camera.position);
      camera.position.y = Math.max(camera.position.y, 0.8);
      camera.lookAt(target);
    } else if (anim.active) {
      anim.t += dt / anim.dur;
      const k = ease(Math.min(1, anim.t));
      const kr = smooth(clamp((k - 0.15) / 0.85, 0, 1));     // close in after most of the swing
      const th = lerp(anim.a.theta, anim.b.theta, k), ph = lerp(anim.a.phi, anim.b.phi, k), rr = lerp(anim.a.r, anim.b.r, kr);
      camera.position.set(target.x + rr * Math.cos(ph) * Math.sin(th), target.y + rr * Math.sin(ph), target.z + rr * Math.cos(ph) * Math.cos(th));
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

    renderer.render(scene, camera);

    // adaptive resolution: if the first seconds are slow, drop the pixel ratio once or twice
    frames++; acc += dt;
    if (!perfChecked && t > 3 && frames > 90) {
      const avg = acc / frames;
      if (avg > 1 / 40 && dpr > 1) { dpr = Math.max(1, dpr * 0.75); renderer.setPixelRatio(dpr); resize(); frames = 0; acc = 0; }
      else perfChecked = true;
    }
    if (dbg && frames % 15 === 0) {
      const i = renderer.info.render;
      dbg.textContent = `${quality} · ${weather} · dpr ${dpr.toFixed(2)} · ${(1000 * acc / Math.max(1, frames)).toFixed(1)} ms · calls ${i.calls} · tris ${(i.triangles / 1000).toFixed(1)}k`;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.documentElement.classList.add('ready');
  window.__house = { renderer, scene, camera, enterRoom, exitRoom, orbit, yard, info: () => renderer.info.render };
}

function makeMaterials(weather) {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const wet = weather === 'rain';
  TEX.plaster.repeat.set(0.45, 0.45); TEX.plasterBump.repeat.set(0.45, 0.45);
  const M = {
    plaster: S({ map: TEX.plaster, bumpMap: TEX.plasterBump, bumpScale: 0.35, roughness: 0.95, color: 0xfaf6ee }),
    paint: S({ color: 0xece4d6, roughness: 0.95 }),
    slab: S({ color: 0xebe5da, roughness: 1 }),
    stone: S({ map: TEX.stone, roughness: wet ? 0.5 : 0.9 }),
    stoneDark: S({ map: TEX.stone, color: 0x8a857c, roughness: wet ? 0.5 : 0.95 }),
    oak: S({ map: TEX.oak, roughness: 0.62 }),
    oakDark: S({ map: TEX.oak, color: 0x7d5c42, roughness: 0.6 }),
    oakDoor: S({ map: TEX.oak, color: 0xd09a62, roughness: 0.55 }),
    deck: S({ map: TEX.oak, color: 0x9a7556, roughness: wet ? 0.4 : 0.8 }),
    planks: S({ map: TEX.planks, roughness: 0.55 }),
    planksPale: S({ map: TEX.planks, color: 0xe8dcc8, roughness: 0.6 }),
    alu: S({ color: 0x1c1e21, metalness: 0.6, roughness: 0.42 }),
    aluLight: S({ color: 0xb9bdc3, metalness: 0.85, roughness: 0.3 }),
    glass: S({ color: 0x9fb2c6, transparent: true, opacity: 0.1, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }),
    frost: new THREE.MeshBasicMaterial({ color: 0xd9a46a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    skyGlass: S({ color: 0x1a2436, metalness: 0.3, roughness: 0.05, emissive: 0x5a4a38, emissiveIntensity: 0.35 }),
    roof: S({ map: TEX.roof, metalness: 0.55, roughness: wet ? 0.28 : 0.45 }),
    roofTrim: S({ color: 0x2a2e33, metalness: 0.5, roughness: 0.5 }),
    brass: S({ color: 0xd2a861, metalness: 1, roughness: 0.3, envMapIntensity: 1.4 }),
    black: S({ color: 0x0f1012, roughness: 0.45 }),
    blackMetal: S({ color: 0x18191b, metalness: 0.7, roughness: 0.45 }),
    iron: S({ color: 0x23262b, metalness: 0.85, roughness: 0.45 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xffdfae, toneMapped: false }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffc46a, toneMapped: false }),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
    fabricGreen: S({ color: 0x3e5a3d, roughness: 1, bumpMap: TEX.fabric, bumpScale: 0.6 }),
    fabricGrey: S({ color: 0x55595f, roughness: 1 }),
    fabricCream: S({ color: 0xdcd2c0, roughness: 1, bumpMap: TEX.fabric, bumpScale: 0.5 }),
    fabricBlue: S({ color: 0x6f8fb3, roughness: 1 }),
    fabricRed: S({ color: 0x8c2e2a, roughness: 1 }),
    rug: S({ color: 0x8b7c69, roughness: 1, bumpMap: TEX.fabric, bumpScale: 0.8 }),
    rugKid: S({ color: 0xb6c6d6, roughness: 1 }),
    tatami: S({ color: 0xbfae73, roughness: 0.95, bumpMap: TEX.fabric, bumpScale: 0.6 }),
    ceramic: S({ color: 0xf1eee8, roughness: 0.3 }),
    ceramicDark: S({ color: 0x3e4a52, roughness: 0.4 }),
    shade: S({ color: 0xfff1db, emissive: 0xffc68a, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 1 }),
    shadeDark: S({ color: 0x24272b, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }),
    paintingA: S({ color: 0x7a8d9a, roughness: 0.8 }),
    bookA: S({ color: 0x7a2e2a, roughness: 0.8 }),
    bookB: S({ color: 0x2f4d6b, roughness: 0.8 }),
    bookC: S({ color: 0xc4b089, roughness: 0.8 }),
    sail: S({ color: 0xd45a30, side: THREE.DoubleSide, roughness: 0.8 }),
    leafStem: S({ color: 0x3d5a2a }),
    curtainGlow: new THREE.MeshBasicMaterial({ color: 0xa8743f, side: THREE.DoubleSide }),
    sheer: S({ color: 0xf2e2c6, emissive: 0xb88550, emissiveIntensity: 0.75, transparent: true, opacity: 0.82, side: THREE.DoubleSide, roughness: 1 }),
    paperLantern: new THREE.MeshBasicMaterial({ color: 0xffd9a3, toneMapped: false }),
  };
  M.plaster.envMapIntensity = 0.5; M.paint.envMapIntensity = 0.4; M.slab.envMapIntensity = 0.4;
  return M;
}
