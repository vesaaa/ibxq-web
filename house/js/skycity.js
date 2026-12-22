// The rest of the city: islands that float round ours, too far to visit. One large town in
// tiers with a clock tower and a dome, and smaller ones — a windmill, a lighthouse, two
// islets joined by an aqueduct, gardens. Each island is one painted mesh (land.js), one
// draw call, skipped when it is out of view; the mill sails, the clock hands and a passing airship move. The clock is right.
import * as THREE from '../../vendor/three.module.min.js';
import { rng } from './util.js';
import { noise3, hangingRock, rockColour, landMaterial, Paint, rgb } from './land.js';
import { Falls } from './skyland.js';
import { envelope } from './airship.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const T4 = (x, y, z, ry = 0, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? V3(...s) : V3(s, s, s));
const C = { ivory: rgb(0xeee3cf), sand: rgb(0xd9c6a6), stone: rgb(0xb9b0a2), zinc: rgb(0x55606e), slate: rgb(0x3f4c60), tile: rgb(0xb06242), copper: rgb(0x79ab9c), wood: rgb(0x8a5530), dark: rgb(0x2b3440), brass: rgb(0xd2a861), leaf: rgb(0x587a3a), pine: rgb(0x33573a), white: rgb(0xf6f2ea) };
const ROOFS = [C.zinc, C.slate, C.tile, C.zinc, C.tile];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export function buildCity({ root, onTime, uTime, low, reduced }) {
  const R = rng(83), parts = [], F = new Falls(), mist = [], N = noise3(12);
  let P = null;      // the island being painted
  const pick = (a) => a[Math.floor(R() * a.length)];
  // walls are a little darker towards the foot, as if the street threw no light back
  const wall = (c, y0, h) => (x, y) => mul(c, 0.72 + 0.28 * Math.min(1, (y - y0) / Math.min(3, h)));
  const win = (m, x, y, z, ry, w, h, p = 0.7) => P.add(new THREE.PlaneGeometry(w, h), C.dark, m.clone().multiply(T4(x, y, z, ry)), { glow: R() < p ? 0.7 + R() * 0.6 : 0.04 });

  // a house with a gable roof, standing at the origin of `m`
  const house = (m, w, d, h, roof = pick(ROOFS), body = R() < 0.8 ? C.ivory : C.sand) => {
    const y0 = m.elements[13], rise = w * (0.42 + R() * 0.16), sh = new THREE.Shape([[-w / 2, -1.5], [w / 2, -1.5], [w / 2, h], [0, h + rise], [-w / 2, h]].map((p) => new THREE.Vector2(...p)));
    P.add(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), wall(body, y0, h), m);
    const sl = Math.hypot(rise, w / 2) + 0.45, a = Math.atan2(rise, w / 2);
    for (const s of [-1, 1]) P.add(new THREE.BoxGeometry(sl, 0.22, d + 0.7), roof, m.clone().multiply(T4(s * (w / 4 + 0.13), h + rise / 2, 0, 0, 0, -s * a)));
    const floors = Math.max(1, Math.round(h / 2.7));
    for (let f = 0; f < floors; f++) {
      const y = (f + 0.55) * h / floors;
      for (const e of [-1, 1]) { const n = Math.max(1, Math.round(w / 2.4)); for (let i = 0; i < n; i++) win(m, ((i + 0.5) / n - 0.5) * w * 0.86, y, e * (d / 2 + 0.04), e < 0 ? Math.PI : 0, 0.8, 1.25); }
      for (const e of [-1, 1]) { const n = Math.max(1, Math.round(d / 2.6)); for (let i = 0; i < n; i++) win(m, e * (w / 2 + 0.04), y, ((i + 0.5) / n - 0.5) * d * 0.86, e * Math.PI / 2, 0.8, 1.25); }
    }
    if (R() < 0.6) P.add(new THREE.BoxGeometry(0.8, 2.4, 0.8), C.stone, m.clone().multiply(T4(w * 0.22, h + rise * 0.7, (R() - 0.5) * d * 0.6)));
  };
  const round = (m, r, h, roof = C.zinc, body = C.ivory, cone = 1.9) => {
    const y0 = m.elements[13], seg = 16;
    P.add(new THREE.CylinderGeometry(r, r * 1.08, h + 2, seg, 1, true), wall(body, y0, h), m.clone().multiply(T4(0, h / 2 - 1, 0)));
    P.add(new THREE.CylinderGeometry(r * 1.22, r, r * 0.3, seg, 1, true), C.stone, m.clone().multiply(T4(0, h - r * 0.15, 0)));
    P.add(new THREE.ConeGeometry(r * 1.38, r * cone, seg), roof, m.clone().multiply(T4(0, h + r * cone / 2, 0)));
    P.add(new THREE.SphereGeometry(r * 0.1, 8, 6), C.brass, m.clone().multiply(T4(0, h + r * cone, 0)));
    for (let f = 0, n = Math.max(1, Math.floor(h / 4)); f < n; f++) for (let i = 0; i < 6; i++) { const a = i * 1.047 + f * 0.5; win(m, Math.sin(a) * r * 1.045, (f + 0.6) * h / n, Math.cos(a) * r * 1.045, a, r * 0.24, r * 0.5); }
  };
  const tree = (x, y, z, s) => {
    if (R() < 0.45) P.add(new THREE.ConeGeometry(0.9 * s, 4.4 * s, 7), (a, b) => mul(C.pine, 0.6 + 0.6 * Math.min(1, (b - y) / (4 * s))), T4(x, y + 2.3 * s, z, R() * 6));
    else {
      const g = new THREE.IcosahedronGeometry(1.5 * s, 1), p = g.attributes.position, q = R() * 50, v = V3(0, 0, 0);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.3 * N(v.x / s * 1.4 + q, v.y / s * 1.4, v.z / s * 1.4)); p.setXYZ(i, v.x, v.y * 0.9, v.z); }
      g.computeVertexNormals(); const k = 0.8 + R() * 0.4;
      P.add(g, (a, b) => mul(C.leaf, k * (0.45 + 0.65 * Math.min(1, Math.max(0, (b - y - 0.6 * s) / (2.6 * s))))), T4(x, y + 2.2 * s, z)); P.add(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.6 * s, 5, 1, true), C.wood, T4(x, y + 0.5 * s, z));
    }
  };
  // an island: rock underneath, grass on top. Returns the outline.
  const island = (x, y, z, r, depth, seed) => {
    parts.push(P = new Paint());
    const S = noise3(seed), rho = (a) => r * (1 + 0.16 * S(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0) + 0.07 * S(Math.cos(a) * 4, Math.sin(a) * 4, 3));
    P.add(hangingRock({ rho, cx: x, cz: z, y0: y - 0.5, depth, nu: low ? 36 : 52, nv: low ? 12 : 17, seed }), rockColour(y, depth, seed), null, { rock: 1 });
    const nu = low ? 40 : 72, pos = [x, y + 0.3, z], idx = [];
    for (const [k, d] of [[0.55, 0.25], [0.97, 0], [1.005, -0.35], [0.98, -1.0]]) for (let i = 0; i < nu; i++) { const a = i / nu * 6.28318, q = rho(a) * k; pos.push(x + Math.cos(a) * q, y + d, z + Math.sin(a) * q); }
    for (let i = 0; i < nu; i++) { const j = (i + 1) % nu; idx.push(0, 1 + j, 1 + i); for (let k = 0; k < 3; k++) { const A = 1 + k * nu + i, B = 1 + k * nu + j; idx.push(A, B, A + nu, B, B + nu, A + nu); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    P.add(g, (a, b, c) => mul([0.20, 0.30, 0.085], 0.85 + 0.35 * N(a * 0.3, 0, c * 0.3)));
    return rho;
  };
  // a round terrace wall with arches of light
  const tier = (x, y, z, r, h, arches = true) => {
    const seg = 48;
    P.add(new THREE.CylinderGeometry(r, r * 1.02, h, seg, 1, true), wall(C.stone, y, h), T4(x, y + h / 2, z), { rock: 0.25 });
    P.add(new THREE.CylinderGeometry(r * 1.025, r * 1.025, 0.5, seg, 1, false), C.sand, T4(x, y + h, z));
    if (!arches) return;
    const n = Math.floor(r * 6.283 / 4.2), s = new THREE.Shape(); s.moveTo(-0.95, 0); s.lineTo(-0.95, h * 0.42); s.absarc(0, h * 0.42, 0.95, Math.PI, 0, true); s.lineTo(0.95, 0);
    const g = new THREE.ShapeGeometry(s, 5);
    for (let i = 0; i < n; i++) { const a = i / n * 6.283; P.add(g, C.dark, T4(x + Math.sin(a) * r * 1.02, y + 0.3, z + Math.cos(a) * r * 1.02, a), { glow: R() < 0.6 ? 0.5 + R() * 0.4 : 0.03 }); }
  };
  const ring = (x, y, z, r, n, fn) => { for (let i = 0; i < n; i++) { const a = (i + (R() - 0.5) * 0.3) / n * 6.283; fn(T4(x + Math.sin(a) * r, y, z + Math.cos(a) * r, a), a); } };
  // where an island stands: bearing from the opening camera's line of sight, distance from ours
  const at = (deg, d) => { const a = 0.8 + Math.PI + deg * Math.PI / 180; return [Math.sin(a) * d, Math.cos(a) * d]; };

  // ---------- the town ----------
  let clock = null;
  {
    const [x, z] = at(27, 142), y = -7;
    const rho = island(x, y, z, 33, 32, 3);
    ring(x, y, z, 27.5, low ? 15 : 24, (m, a) => { if (Math.sin(a * 2.5) > -0.75) house(m, 4 + R() * 1.8, 4.5 + R() * 2, 4 + R() * 3); });
    tier(x, y, z, 22.5, 6.5);
    ring(x, y + 6.5, z, 18, low ? 10 : 16, (m) => house(m, 4 + R() * 1.6, 4.4 + R() * 2, 4.5 + R() * 3.5));
    ring(x, y - 0.5, z, 22.8, 4, (m) => round(m, 2.2, 12 + R() * 2, C.slate));
    tier(x, y + 6.5, z, 13.5, 6.5);
    ring(x, y + 13, z, 10.6, low ? 7 : 11, (m) => { if (R() < 0.85) house(m, 3.6 + R(), 3.8 + R(), 4.2 + R() * 2.5); });
    tier(x, y + 13, z, 7.4, 5, true);
    // the hall and its dome
    P.add(new THREE.CylinderGeometry(4.6, 4.8, 5, 24, 1, true), wall(C.ivory, y + 18, 4), T4(x, y + 20.5, z));
    ring(x, y + 18, z, 4.72, 14, (m) => { win(m, 0, 2.7, 0.05, 0, 0.9, 3.2, 0.95); P.add(new THREE.CylinderGeometry(0.2, 0.2, 5, 6), C.white, m.clone().multiply(T4(1.0, 2.5, 0.18))); });
    P.add(new THREE.CylinderGeometry(5.25, 5.25, 0.5, 24), C.sand, T4(x, y + 23.1, z)); P.add(new THREE.SphereGeometry(4.6, 24, 10, 0, 6.2832, 0, 1.5708), C.copper, T4(x, y + 23.3, z, 0, 0, 0, [1, 1.08, 1]));
    for (let i = 0; i < 12; i++) P.add(new THREE.TorusGeometry(4.66, 0.09, 4, 12, 1.5708), mul(C.copper, 0.7), T4(x, y + 23.3, z, i / 12 * 6.283, 0, 0, [1, 1.08, 1]));
    P.add(new THREE.CylinderGeometry(0.9, 1.0, 2, 10, 1, true), C.ivory, T4(x, y + 29.1, z)); ring(x, y + 28.6, z, 0.98, 5, (m) => win(m, 0, 0.5, 0.03, 0, 0.5, 1.1, 1)); P.add(new THREE.ConeGeometry(1.25, 2.0, 10), C.copper, T4(x, y + 31.0, z)); P.add(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), C.brass, T4(x, y + 32.8, z));
    // the clock tower, on the side that faces our house
    const face = Math.atan2(-x, -z), cx = x + Math.sin(face + 0.75) * 15.5, cz = z + Math.cos(face + 0.75) * 15.5, m = T4(cx, y + 6.5, cz, Math.atan2(-cx, -cz)), h = 21;
    P.add(new THREE.BoxGeometry(4.6, h + 2, 4.6), wall(C.ivory, y + 6.5, 9), m.clone().multiply(T4(0, h / 2 - 1, 0)));
    for (const q of [h * 0.62, h]) P.add(new THREE.BoxGeometry(5.3, 0.5, 5.3), C.sand, m.clone().multiply(T4(0, q, 0)));
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P.add(new THREE.BoxGeometry(0.7, 4.2, 0.7), C.ivory, m.clone().multiply(T4(a * 1.9, h + 2.1, b * 1.9))); P.add(new THREE.ConeGeometry(0.5, 1.7, 4), C.slate, m.clone().multiply(T4(a * 2.2, h + 5.4, b * 2.2, Math.PI / 4))); }
    P.add(new THREE.BoxGeometry(2.7, 3.6, 2.7), C.dark, m.clone().multiply(T4(0, h + 2, 0)), { glow: 0.5 }); P.add(new THREE.BoxGeometry(5.2, 0.5, 5.2), C.sand, m.clone().multiply(T4(0, h + 4.4, 0))); P.add(new THREE.ConeGeometry(3.4, 7.5, 4), C.slate, m.clone().multiply(T4(0, h + 8.3, 0, Math.PI / 4))); P.add(new THREE.CylinderGeometry(0.06, 0.06, 2, 5), C.brass, m.clone().multiply(T4(0, h + 12.7, 0)));
    for (const e of [0, 1, 2, 3]) for (const q of [0.12, 0.3, 0.48]) win(m, Math.sin(e * 1.5708) * 2.34, h * q + 0.6, Math.cos(e * 1.5708) * 2.34, e * 1.5708, 0.8, 1.8);
    const hands = [];
    for (const e of [0, 1, 3]) {
      const f = m.clone().multiply(T4(Math.sin(e * 1.5708) * 2.36, h * 0.81, Math.cos(e * 1.5708) * 2.36, e * 1.5708));
      P.add(new THREE.CircleGeometry(1.75, 28), rgb(0xf7edd8), f, { glow: 0.55 }); P.add(new THREE.TorusGeometry(1.8, 0.14, 6, 28), C.brass, f);
      for (let i = 0; i < 12; i++) P.add(new THREE.PlaneGeometry(0.1, i % 3 ? 0.22 : 0.42), C.dark, f.clone().multiply(T4(Math.sin(i * 0.5236) * 1.45, Math.cos(i * 0.5236) * 1.45, 0.03, 0, 0, -i * 0.5236)));
      hands.push(f.clone().multiply(T4(0, 0, 0.08)));
    }
    const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.05).translate(0, 0.42, 0), new THREE.MeshBasicMaterial({ color: 0x1c2027 }), hands.length * 2); hm.frustumCulled = false; root.add(hm);
    let last = -1;
    clock = () => { const d = new Date(), k = d.getHours() * 60 + d.getMinutes(); if (k === last) return; last = k; hands.forEach((f, i) => { hm.setMatrixAt(i * 2, f.clone().multiply(T4(0, 0, 0, 0, 0, -k / 720 * 6.28318, [0.19, 0.95, 1]))); hm.setMatrixAt(i * 2 + 1, f.clone().multiply(T4(0, 0, 0.04, 0, 0, -(k % 60) / 60 * 6.28318, [0.12, 1.4, 1]))); }); hm.instanceMatrix.needsUpdate = true; };
    for (let i = 0; i < (low ? 26 : 60); i++) { const a = R() * 6.283, r = rho(a) * (0.9 + R() * 0.06); tree(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.7 + R() * 0.7); }
    ring(x, y + 13, z, 12.6, 14, (q) => tree(q.elements[12], y + 13, q.elements[14], 0.5)); ring(x, y + 6.5, z, 21.6, 20, (q) => R() < 0.6 && tree(q.elements[12], y + 6.5, q.elements[14], 0.55));
    // water steps down the tiers and off the edge, towards us
    for (const [da, w] of [[-0.35, 3], [1.5, 2.4]]) {
      const a = face + da, dx = Math.sin(a), dz = Math.cos(a), re = rho(Math.atan2(dz, dx));
      F.add({ x: x + dx * 13.9, y: y + 12.6, z: z + dz * 13.9, dx, dz, h: 6, w0: w * 0.7, w1: w * 0.9, v: 1, sheets: 1 }).add({ x: x + dx * 23.2, y: y + 6.4, z: z + dz * 23.2, dx, dz, h: 6.6, w0: w, w1: w * 1.2, v: 1, sheets: 1 });
      F.add({ x: x + dx * re, y: y + 0.2, z: z + dz * re, dx, dz, h: 25, w0: w * 1.2, w1: w * 3, v: 2.2, sheets: 2, end: 0.5 }); mist.push([x + dx * (re + 4), y - 24, z + dz * (re + 4), 24, 14, 0.7]);
    }
  }

  // ---------- the windmill ----------
  const mill = new THREE.Group();
  {
    const [x, z] = at(-29, 104), y = 1.5, rho = island(x, y, z, 11.5, 15, 17), f = Math.atan2(-x, -z) + 0.35, m = T4(x, y, z, f);
    P.add(new THREE.CylinderGeometry(2.3, 3.4, 10, 16, 1, true), wall(C.white, y, 6), m.clone().multiply(T4(0, 5, 0))); P.add(new THREE.CylinderGeometry(3.7, 3.7, 0.25, 16), C.wood, m.clone().multiply(T4(0, 3.6, 0)));
    P.add(new THREE.SphereGeometry(2.55, 16, 8, 0, 6.2832, 0, 1.5708), C.slate, m.clone().multiply(T4(0, 9.9, 0, 0, 0, 0, [1, 1.05, 1]))); P.add(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 8).rotateX(Math.PI / 2), C.wood, m.clone().multiply(T4(0, 10.4, 2.6)));
    for (let i = 0; i < 6; i++) for (const q of [1.6, 6.2]) win(m, Math.sin(i * 1.047 + q) * (3.44 - q * 0.11), q, Math.cos(i * 1.047 + q) * (3.44 - q * 0.11), i * 1.047 + q, 0.8, 1.2);
    house(T4(x + Math.sin(f + 1.2) * 6.4, y, z + Math.cos(f + 1.2) * 6.4, f + 0.5), 3.8, 5, 3, C.tile); house(T4(x + Math.sin(f - 1.5) * 6.8, y, z + Math.cos(f - 1.5) * 6.8, f - 0.3), 3.4, 4.2, 2.8, C.tile);
    for (let i = 0; i < 12; i++) { const a = R() * 6.283, r = rho(a) * (0.8 + R() * 0.12); tree(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.6 + R() * 0.45); }
    const SP = new Paint();      // four lattice sails with canvas
    for (let k = 0; k < 4; k++) { const q = T4(0, 0, 0, 0, 0, k * Math.PI / 2); SP.add(new THREE.BoxGeometry(0.2, 7.6, 0.16), C.wood, q.clone().multiply(T4(0, 3.8, 0))); SP.add(new THREE.BoxGeometry(1.5, 5.8, 0.05), rgb(0xf2ead8), q.clone().multiply(T4(0.85, 4.5, 0, 0.16))); for (let i = 0; i < 7; i++) SP.add(new THREE.BoxGeometry(1.7, 0.09, 0.12), C.wood, q.clone().multiply(T4(0.8, 1.6 + i * 0.97, 0.03, 0.16))); }
    SP.add(new THREE.SphereGeometry(0.4, 10, 8), C.wood); const sm = SP.build(landMaterial(onTime, low)); mill.add(sm);
    mill.position.copy(V3(0, 10.4, 3.75).applyMatrix4(m)); mill.rotation.y = f; root.add(mill);
    const a = f + 0.5, dx = Math.sin(a), dz = Math.cos(a), re = rho(Math.atan2(dz, dx)); F.add({ x: x + dx * re, y: y + 0.1, z: z + dz * re, dx, dz, h: 24, w0: 1.2, w1: 3.4, v: 1.6, sheets: 2, end: 0.6 });
  }

  // ---------- two islets joined by an aqueduct that lets its water go into the air ----------
  {
    const [x, z] = at(-118, 126), [x2, z2] = at(-92, 128), y = -3;
    const ra = island(x, y, z, 13, 17, 23), rb = island(x2, y - 1, z2, 10, 13, 29); void rb;
    const dx = x2 - x, dz = z2 - z, L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx), n = 9, bay = (L + 6) / n, top = 9.5;
    const s = new THREE.Shape([[-(L + 6) / 2, -8], [(L + 6) / 2, -8], [(L + 6) / 2, top], [-(L + 6) / 2, top]].map((p) => new THREE.Vector2(...p)));
    for (let i = 0; i < n; i++) { const c = -(L + 6) / 2 + (i + 0.5) * bay, r = bay * 0.38, h = new THREE.Path(), over = i > 1 && i < n - 2; h.moveTo(c - r, over ? -7.9 + Math.abs(i - 4) * 1.6 : -1); h.lineTo(c - r, 4.6); h.absarc(c, 4.6, r, Math.PI, 0, true); h.lineTo(c + r, over ? -7.9 + Math.abs(i - 4) * 1.6 : -1); h.closePath(); s.holes.push(h); }
    const m = T4((x + x2) / 2, y, (z + z2) / 2, ry);
    P.add(new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -1), C.sand, m, { rock: 0.3 }); P.add(new THREE.BoxGeometry(L + 7, 0.6, 2.8), C.ivory, m.clone().multiply(T4(0, top, 0)));
    const e = V3((L + 7) / 2, top + 0.2, 0).applyMatrix4(m); F.add({ x: e.x, y: e.y, z: e.z, dx: dx / L, dz: dz / L, h: 9.6, w0: 1.7, w1: 2.2, v: 1.6, sheets: 2 });
    for (let i = 0; i < 5; i++) { const a = i * 1.1 + 2; house(T4(x + Math.cos(a) * 7.5, y, z + Math.sin(a) * 7.5, -a + 1.57), 3.8, 4.6, 3.6 + R() * 2); } round(T4(x, y, z), 2.6, 11, C.tile);
    for (let i = 0; i < 18; i++) { const a = R() * 6.283, r = ra(a) * (0.82 + R() * 0.1); tree(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.7 + R() * 0.5); }
    for (let i = 0; i < 12; i++) { const a = R() * 6.283, r = 3 + R() * 5; tree(x2 + Math.cos(a) * r, y - 1, z2 + Math.sin(a) * r, 0.7 + R() * 0.7); }
  }

  // ---------- the lighthouse, a wooded islet, a garden with a temple, a hamlet ----------
  {
    const [x, z] = at(158, 118), y = -10, rho = island(x, y, z, 10, 14, 37);
    P.add(new THREE.CylinderGeometry(1.5, 2.3, 15, 16, 6, true), (a, b) => (Math.floor((b - y) / 2.5) % 2 ? C.tile : C.white), T4(x, y + 7.5, z)); P.add(new THREE.CylinderGeometry(2.1, 2.1, 0.3, 16), C.stone, T4(x, y + 15, z)); P.add(new THREE.CylinderGeometry(1.05, 1.05, 2, 12, 1, true), C.dark, T4(x, y + 16.1, z), { glow: 1.6 }); P.add(new THREE.ConeGeometry(1.6, 1.5, 12), C.slate, T4(x, y + 17.8, z));
    house(T4(x + 4.6, y, z + 2, 0.4), 3.8, 5, 3, C.tile); for (let i = 0; i < 10; i++) { const a = R() * 6.283, r = rho(a) * 0.86; tree(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.6 + R() * 0.3); }
  }
  for (const [deg, d, y, r, dep, seed, kind] of [[5, 262, 34, 13, 17, 41, 'temple'], [-60, 205, 17, 14, 19, 43, 'hamlet'], [72, 128, 9, 9, 13, 47, 'wood'], [118, 150, 14, 15, 20, 53, 'hamlet'], [-155, 170, 21, 12, 16, 59, 'temple'], [-14, 330, 8, 17, 22, 61, 'hamlet']]) {
    const [x, z] = at(deg, d), rho = island(x, y, z, r, dep, seed), f = Math.atan2(-x, -z);
    if (kind === 'temple') {
      P.add(new THREE.CylinderGeometry(5.4, 5.8, 0.9, 20), C.sand, T4(x, y + 0.6, z)); for (let i = 0; i < 10; i++) { const a = i * 0.6283; P.add(new THREE.CylinderGeometry(0.34, 0.4, 5, 8), C.white, T4(x + Math.cos(a) * 4.4, y + 3.5, z + Math.sin(a) * 4.4)); }
      P.add(new THREE.CylinderGeometry(5.1, 5.1, 0.7, 20), C.ivory, T4(x, y + 6.3, z)); P.add(new THREE.SphereGeometry(4.6, 20, 8, 0, 6.2832, 0, 1.5708), C.copper, T4(x, y + 6.6, z, 0, 0, 0, [1, 0.75, 1])); P.add(new THREE.SphereGeometry(1, 10, 8), C.dark, T4(x, y + 2.4, z), { glow: 1.6 });
    }
    if (kind === 'hamlet') { round(T4(x, y, z), 2.2, 10 + R() * 4, pick([C.slate, C.tile])); for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.3; house(T4(x + Math.cos(a) * r * 0.55, y, z + Math.sin(a) * r * 0.55, -a + 1.57), 3.6 + R(), 4.4 + R(), 3 + R() * 2.5); } }
    for (let i = 0, n = kind === 'wood' ? 26 : 13; i < n; i++) { const a = R() * 6.283, q = rho(a) * (kind === 'wood' ? 0.2 + R() * 0.7 : 0.82 + R() * 0.1); tree(x + Math.cos(a) * q, y, z + Math.sin(a) * q, 0.75 + R() * 0.7); }
    const a = f + (R() - 0.5) * 1.4, dx = Math.sin(a), dz = Math.cos(a), re = rho(Math.atan2(dz, dx)); F.add({ x: x + dx * re, y: y + 0.1, z: z + dz * re, dx, dz, h: 26, w0: 1.4, w1: 4, v: 1.8, sheets: 2, end: 0.65 });
  }

  const land = landMaterial(onTime, low);
  for (const p of parts) { const mesh = p.build(land); mesh.matrixAutoUpdate = false; root.add(mesh); }
  F.build(root, uTime, onTime);

  // ---------- an airship on its rounds ----------
  const far = new THREE.Group();
  {
    const A = new Paint(), g = envelope(24, 16);
    A.add(g, (x, y, z, ny, u) => (u < 0.14 || u > 0.89 ? rgb(0xb4552c) : rgb(0xf1e8d6)), T4(0, 3.2, 0));
    for (let k = 0; k < 4; k++) A.add(new THREE.BoxGeometry(0.06, 1.3, 1.5), rgb(0xb4552c), T4(0, 3.2, 0, 0, 0, k * 1.5708 + 0.785).multiply(T4(0, 0.95, -4.1)));
    A.add(new THREE.CapsuleGeometry(0.62, 3.2, 4, 12).rotateX(Math.PI / 2), C.wood, T4(0, 1.15, 0.3)); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) A.add(new THREE.PlaneGeometry(0.42, 0.34), C.dark, T4(s * 0.64, 1.25, -0.9 + i * 0.6, s * 1.5708), { glow: 1.2 });
    const m = A.build(land); m.scale.setScalar(2.1); far.add(m); root.add(far);
  }
  return {
    mist,
    update(t, wind) {
      if (!reduced) {
        mill.rotation.z = -t * 0.32;
        const a = 2.95 - t * 0.0085, r = 104 + Math.sin(a * 2) * 8;
        far.position.set(Math.sin(a) * r, 17 + Math.sin(t * 0.09) * 1.5, Math.cos(a) * r); far.rotation.y = a - Math.PI / 2;
      } else if (!far.position.x) { far.position.set(-70, 17, -40); far.rotation.y = 0.6; }
      clock();
      void wind;
    },
  };
}
