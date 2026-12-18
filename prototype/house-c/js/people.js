// Segmented people: rigid, procedurally lofted parts on a small joint hierarchy, no
// skinning. Each frame only a few joint rotations change, so five animated people cost
// next to nothing. Local forward is +z, root sits at the pelvis, +x is the person's left.
//
// Joints (names used by rooms.js): hipL/R → kneeL/R → ankleL/R, spine → neck → head,
// spine → shL/R → elL/R → wrL/R. Every limb segment ends in a half ball centred on its
// joint, so a joint can bend to any angle without opening a gap.
// Under each wrist sits a `hand` group with a baked orientation (roll / pitch / yaw) and a
// `gripL/R` anchor for props. Geometry under one joint is merged per material: a person is
// 17–18 draw calls and about 5k triangles.
//
// UVs: u runs around a part, v along it, both in metres. The u span of every loft is
// rounded to a multiple of 0.1 m, so a texture with repeat 10 / 20 / … wraps without a seam.
import * as THREE from '../../../vendor/three.module.min.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const WHITE = [1, 1, 1];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------
// Parts: plain arrays, transformed and merged before they become a BufferGeometry.
// ---------------------------------------------------------------------------------------
function newPart() { return { pos: [], uv: [], col: [], idx: [] }; }

// (nu+1)×(nv+1) vertices from fn(u, v, i, j) → { p: [x,y,z], uv?: [u,v], c?: [r,g,b] }
function grid(nu, nv, fn) {
  const part = newPart();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const o = fn(i / nu, j / nv, i, j);
    part.pos.push(o.p[0], o.p[1], o.p[2]);
    part.uv.push(o.uv ? o.uv[0] : i / nu, o.uv ? o.uv[1] : j / nv);
    const c = o.c || WHITE;
    part.col.push(c[0], c[1], c[2]);
  }
  const w = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    part.idx.push(a, c, b, c, d, b);
  }
  return part;
}

const _v = new V3();
function ringPoint(r, a, out) {
  const c = Math.cos(a), s = Math.sin(a), e = 2 / (r.n || 2);
  out.set(spow(c, e) * r.rx * (1 - (r.tp || 0) * s), 0, spow(s, e) * (s >= 0 ? r.rz : (r.rzB ?? r.rz)));
  if (r.q) out.applyQuaternion(r.q);
  if (r.p) out.add(r.p); else { out.x += r.cx || 0; out.y += r.y || 0; out.z += r.cz || 0; }
  return out;
}
const ringCentre = (r, out) => (r.p ? out.copy(r.p) : out.set(r.cx || 0, r.y || 0, r.cz || 0));

// Skin a list of rings. A ring is an ellipse / superellipse in its local xz plane:
// { y | p, cx, cz, rx, rz, rzB (back half depth), n (superellipse exponent), tp (narrower
// toward +z), q (orientation), c (colour) }. Ends are closed with a pole unless told not to.
function loft(rings, { seg = 12, a0 = Math.PI / 2, capA = true, capB = true, col = null, uq = 0.1 } = {}) {
  const R = rings.slice();
  if (capA) R.unshift({ ...R[0], rx: 0, rz: 0, rzB: 0, pole: true });
  if (capB) R.push({ ...R[R.length - 1], rx: 0, rz: 0, rzB: 0, pole: true });
  let circ = 0, cn = 0;
  for (const r of R) if (!r.pole) { circ += Math.PI * (r.rx + (r.rz + (r.rzB ?? r.rz)) / 2); cn++; }
  const U = Math.max(uq, Math.round(circ / Math.max(1, cn) / uq) * uq);
  const vs = [0];
  const a = new V3(), b = new V3();
  for (let i = 1; i < R.length; i++) {
    const d = ringCentre(R[i], a).distanceTo(ringCentre(R[i - 1], b));
    vs.push(vs[i - 1] + (d > 1e-6 ? d : Math.abs(R[i].rx - R[i - 1].rx)));
  }
  return grid(seg, R.length - 1, (u, v, i, j) => {
    const p = ringPoint(R[j], a0 + u * TAU, _v);
    return { p: [p.x, p.y, p.z], uv: [u * U, vs[j]], c: R[j].c || col || WHITE };
  });
}

// Tube along a polyline with parallel-transported frames. rad(i, t) → [rx, rz].
function sweep(pts, rad, { seg = 6, side = new V3(1, 0, 0), closed = false, capA = true, capB = true, col = null, n = 2 } = {}) {
  const N = pts.length, rings = [];
  let S = null, Tp = null;
  const q = new THREE.Quaternion(), m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const pa = pts[closed ? (i - 1 + N) % N : Math.max(0, i - 1)], pb = pts[closed ? (i + 1) % N : Math.min(N - 1, i + 1)];
    const T = pb.clone().sub(pa).normalize();
    if (!S) S = side.clone().addScaledVector(T, -side.dot(T)).normalize();
    else { q.setFromUnitVectors(Tp, T); S.applyQuaternion(q).addScaledVector(T, -S.dot(T)).normalize(); }
    Tp = T;
    const Nn = new V3().crossVectors(S, T);
    const [rx, rz] = rad(i, i / (N - 1));
    rings.push({ p: pts[i], q: new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(S, T, Nn)), rx, rz, n });
  }
  if (closed) rings.push(rings[0]);
  return loft(rings, { seg, capA: !closed && capA, capB: !closed && capB, col, a0: 0 });
}

function ball(cx, cy, cz, rx, ry, rz, { seg = 10, rows = 6, col = null } = {}) {
  return grid(seg, rows, (u, v) => {
    const th = v * Math.PI, ph = u * TAU, s = Math.sin(th);
    return { p: [cx + rx * s * Math.cos(ph), cy + ry * Math.cos(th), cz + rz * s * Math.sin(ph)], uv: [u * 0.2, v * 0.1], c: col || WHITE };
  });
}

function xf(part, m) {
  const p = part.pos;
  for (let i = 0; i < p.length; i += 3) { _v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); p[i] = _v.x; p[i + 1] = _v.y; p[i + 2] = _v.z; }
  return part;
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(
  new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
  s instanceof V3 ? s : new V3(s, s, s));
function mirrorX(part) {
  for (let i = 0; i < part.pos.length; i += 3) part.pos[i] = -part.pos[i];
  return part;
}
function clonePart(p) { return { pos: p.pos.slice(), uv: p.uv.slice(), col: p.col.slice(), idx: p.idx.slice() }; }
function tint(part, c) {
  for (let i = 0; i < part.col.length; i += 3) { part.col[i] *= c[0]; part.col[i + 1] *= c[1]; part.col[i + 2] *= c[2]; }
  return part;
}

// Make triangles face outward (signed volume about the centroid), then smooth normals,
// welding vertices that share a position (uv seams, poles).
function finish(part) {
  const p = part.pos, ix = part.idx, n = p.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < p.length; i += 3) { cx += p[i]; cy += p[i + 1]; cz += p[i + 2]; }
  cx /= n; cy /= n; cz /= n;
  let vol = 0;
  const nor = new Float32Array(p.length);
  const A = new V3(), B = new V3(), C = new V3(), E1 = new V3(), E2 = new V3(), Nn = new V3();
  for (let pass = 0; pass < 2; pass++) {
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      A.set(p[a] - cx, p[a + 1] - cy, p[a + 2] - cz); B.set(p[b] - cx, p[b + 1] - cy, p[b + 2] - cz); C.set(p[c] - cx, p[c + 1] - cy, p[c + 2] - cz);
      Nn.crossVectors(E1.subVectors(B, A), E2.subVectors(C, A));
      if (pass === 0) vol += A.dot(Nn);
      else for (const k of [a, b, c]) { nor[k] += Nn.x; nor[k + 1] += Nn.y; nor[k + 2] += Nn.z; }
    }
    if (pass === 0 && vol < 0) for (let t = 0; t < ix.length; t += 3) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; }
  }
  const weld = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(p[i * 3] * 2e4) + ',' + Math.round(p[i * 3 + 1] * 2e4) + ',' + Math.round(p[i * 3 + 2] * 2e4);
    let w = weld.get(k);
    if (!w) weld.set(k, w = [0, 0, 0, []]);
    w[0] += nor[i * 3]; w[1] += nor[i * 3 + 1]; w[2] += nor[i * 3 + 2]; w[3].push(i);
  }
  for (const w of weld.values()) {
    const l = Math.hypot(w[0], w[1], w[2]) || 1;
    for (const i of w[3]) { nor[i * 3] = w[0] / l; nor[i * 3 + 1] = w[1] / l; nor[i * 3 + 2] = w[2] / l; }
  }
  part.nor = nor;
  return part;
}

function toGeometry(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { finish(p); nv += p.pos.length / 3; ni += p.idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
  const idx = new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of parts) {
    pos.set(p.pos, vo * 3); nor.set(p.nor, vo * 3); uv.set(p.uv, vo * 2); col.set(p.col, vo * 3);
    for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo;
    vo += p.pos.length / 3; io += p.idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

// Half ball of radius r centred at y = 0, opening toward −y (dir = 1) or +y (dir = −1).
// Returned as rings to splice into a loft: dome(…) at the top, dome(…, −1) at the bottom.
function dome(r, dir = 1, y0 = 0, squash = 1) {
  const out = [];
  for (const k of dir > 0 ? [0.8, 0.42] : [0.42, 0.8]) {
    const a = k * Math.PI / 2;
    out.push({ y: y0 + dir * Math.sin(a) * r * squash, rx: Math.cos(a) * r, rz: Math.cos(a) * r });
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Builds
// ---------------------------------------------------------------------------------------
// sh: shoulder joint half width, shR: shoulder ball radius, chest / waist / hip: breadth
// factors, depth: front-back factor, neck: neck radius, limb: limb thickness factor,
// head / hand: size factors, hunch: rounded upper back + forward head (0–1), hipX: hip joint x.
const BUILDS = {
  'adult-m': { sh: 0.186, shR: 0.060, chest: 1.0, waist: 1.0, hip: 1.0, depth: 1.0, neck: 0.054, limb: 1.0, head: 1.0, hand: 1.0, hunch: 0.1, hipX: 0.1 },
  'adult-f': { sh: 0.164, shR: 0.050, chest: 0.88, waist: 0.84, hip: 0.98, depth: 0.92, neck: 0.045, limb: 0.86, head: 0.955, hand: 0.9, hunch: 0.05, hipX: 0.096 },
  'elder-m': { sh: 0.178, shR: 0.056, chest: 0.96, waist: 1.05, hip: 1.0, depth: 1.03, neck: 0.052, limb: 0.93, head: 1.0, hand: 1.0, hunch: 0.75, hipX: 0.1 },
  'elder-f': { sh: 0.158, shR: 0.049, chest: 0.88, waist: 0.93, hip: 1.0, depth: 0.96, neck: 0.044, limb: 0.85, head: 0.955, hand: 0.9, hunch: 0.85, hipX: 0.096 },
  child: { sh: 0.148, shR: 0.047, chest: 0.78, waist: 0.82, hip: 0.82, depth: 0.84, neck: 0.043, limb: 0.86, head: 1.19, hand: 0.98, hunch: 0, hipX: 0.085 },
};

// ---------- torso (spine joint; origin 0.08 above the pelvis centre) ----------
function torsoParts(b, o) {
  const k = o.cardigan ? 0.007 : 0;           // thicker knit
  const cz = (y) => -b.hunch * 0.028 * Math.sin(clamp((y - 0.08) / 0.46, 0, 1) * Math.PI) + b.hunch * 0.012 * sstep(0.3, 0.5, y);
  const R = (y, rx, f, bk, n = 2.5, extra = {}) => ({
    y, rx: rx + k, rz: f * b.depth + k, rzB: bk * b.depth + k * 1.2 + b.hunch * 0.014 * Math.sin(clamp((y - 0.1) / 0.4, 0, 1) * Math.PI), n, cz: cz(y), ...extra,
  });
  const W = b.waist, C = b.chest, S = b.sh;
  const rib = [0.86, 0.86, 0.86];
  // the hem has to clear the trousers underneath
  const hemX = Math.max(0.172 * W, 0.177 * b.hip + 0.006), hemF = Math.max(0.112, 0.108 / b.depth), hemB = Math.max(0.116, 0.126 / b.depth);
  const rings = [
    R(-0.072, hemX - 0.02, hemF - 0.02, hemB - 0.02, 2.5, { c: rib }),      // hem turned under
    R(-0.08, hemX, hemF, hemB, 2.5, { c: rib }),
    R(-0.045, hemX + 0.003, hemF + 0.003, hemB + 0.002, 2.5, { c: rib }),
    R(-0.03, hemX - 0.002, hemF, hemB - 0.002),
    R(0.06, lerp(hemX, 0.168 * W, 0.8), 0.114, 0.108),
    R(0.15, 0.172 * lerp(W, C, 0.5), 0.118, 0.108),
    R(0.24, 0.186 * C, 0.124, 0.114),
    R(0.32, 0.196 * C, 0.124, 0.12, 2.4),
    R(0.385, S + 0.018, 0.116, 0.121, 2.3),
    R(0.43, S + 0.04, 0.102, 0.114, 2.25),             // shoulder seam sits over the arm's ball joint
    R(0.459, S + 0.028, 0.086, 0.102, 2.2),
    R(0.481, S * 0.86, 0.072, 0.09, 2.1),
    R(0.502, S * 0.6, 0.062, 0.078, 2.0),
    R(0.518, b.neck + 0.028, 0.057, 0.071, 2.0),
    R(0.532, b.neck + 0.012, b.neck + 0.014, b.neck + 0.018, 2.0),
  ];
  const body = loft(rings, { seg: 18, capA: true, capB: true });
  for (let i = 0; i < body.pos.length / 3; i++) {
    const x = Math.abs(body.pos[i * 3]), y = body.pos[i * 3 + 1];
    const k = 1 - 0.14 * sstep(0.1, 0.19, x) * sstep(0.44, 0.3, y) * sstep(0.02, 0.2, y) - 0.06 * sstep(0.1, -0.06, y);
    body.col[i * 3] *= k; body.col[i * 3 + 1] *= k; body.col[i * 3 + 2] *= k;
  }
  const parts = [body];
  const nz = cz(0.53) - 0.006;
  if (o.cardigan) {
    // shawl collar: a soft roll round the back of the neck, running down the chest in a V
    const pts = [];
    const cr = b.neck + 0.024;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, a = lerp(-0.62, Math.PI + 0.62, t);      // 0 = right side, π/2 = back, π = left
      pts.push(new V3(-Math.cos(a) * cr * 1.05, 0.531 - 0.014 * Math.max(0, -Math.sin(a)) * 4, nz - Math.sin(a) * cr * 1.08));
    }
    const fz = (y) => 0.118 * b.depth + k + cz(y) + 0.004;
    const down = (sx) => [new V3(sx * 0.058, 0.455, fz(0.44) - 0.028), new V3(sx * 0.042, 0.38, fz(0.38) - 0.004), new V3(sx * 0.026, 0.29, fz(0.29) + 0.002), new V3(sx * 0.014, 0.2, fz(0.2)), new V3(sx * 0.008, 0.13, fz(0.13) - 0.006)];
    const path = [...down(-1).reverse(), ...pts, ...down(1)];
    parts.push(sweep(path, (i, t) => { const e = Math.sin(t * Math.PI); const w = 0.012 + 0.014 * Math.pow(e, 0.6); return [w, w * 0.62]; }, { seg: 5, side: new V3(0, 0, -1), col: [0.93, 0.93, 0.93] }));
  } else {
    // crew collar: a ribbed ring, lower at the front
    const pts = [];
    const cr = b.neck + 0.014;
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU;
      pts.push(new V3(Math.cos(a) * cr, 0.535 - 0.012 * (Math.sin(a) > 0 ? Math.sin(a) : 0), nz + Math.sin(a) * cr * 1.08 + 0.004));
    }
    parts.push(sweep(pts, () => [0.0105, 0.0085], { seg: 6, closed: true, side: new V3(0, 1, 0), col: rib }));
  }
  return parts;
}

function neckPart(b, headZ) {
  const z0 = -b.hunch * 0.004 - 0.008;
  return loft([
    { y: 0.47, rx: b.neck * 1.12, rz: b.neck * 1.1, cz: z0 - 0.004 },
    { y: 0.54, rx: b.neck * 1.0, rz: b.neck * 1.04, cz: lerp(z0, headZ - 0.004, 0.45) },
    { y: 0.61, rx: b.neck * 0.98, rz: b.neck * 1.04, cz: headZ - 0.004 },
    { y: 0.655, rx: b.neck * 0.9, rz: b.neck * 0.95, cz: headZ },
  ], { seg: 10, col: [0.97, 0.95, 0.94] });
}

// ---------- pelvis and legs ----------
function pelvisPart(b) {
  const H = b.hip;
  return loft([
    { y: -0.094, rx: 0.1 * H, rz: 0.055, rzB: 0.075, n: 2.4 },
    { y: -0.07, rx: 0.156 * H, rz: 0.088, rzB: 0.108, n: 2.6 },
    { y: -0.02, rx: 0.177 * H, rz: 0.104, rzB: 0.122, n: 2.6 },
    { y: 0.04, rx: 0.172 * H, rz: 0.106, rzB: 0.114, n: 2.5 },
    { y: 0.1, rx: 0.155 * H, rz: 0.1, rzB: 0.102, n: 2.4 },
  ], { seg: 16 });
}
function thighPart(b) {
  const L = b.limb, r0 = 0.085 * lerp(L, b.hip, 0.5), r1 = 0.058 * L;
  return loft([
    ...dome(r0, 1),
    { y: 0, rx: r0, rz: r0 },
    { y: -0.1, rx: 0.084 * L, rz: 0.088 * L },
    { y: -0.25, rx: 0.072 * L, rz: 0.076 * L },
    { y: -0.42, rx: r1, rz: r1 },
    ...dome(r1, -1, -0.42),
  ], { seg: 10, a0: -Math.PI / 2 });
}
function shinPart(b) {
  const L = b.limb, r1 = 0.058 * L;
  return loft([
    ...dome(r1, 1),
    { y: 0, rx: r1, rz: r1 },
    { y: -0.1, rx: 0.054 * L, rz: 0.05 * L, rzB: 0.06 * L },
    { y: -0.25, rx: 0.049 * L, rz: 0.048 * L, rzB: 0.053 * L },
    { y: -0.4, rx: 0.048 * L, rz: 0.05 * L },
    { y: -0.404, rx: 0.034 * L, rz: 0.036 * L, c: [0.55, 0.55, 0.55] },
  ], { seg: 8, a0: -Math.PI / 2 });
}
const FOOT_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(-1, 0, 0), new V3(0, 0, 1), new V3(0, 1, 0)));
function footParts(b) {
  const L = lerp(b.limb, 1, 0.4), sole = -0.074;
  const R = (z, rx, top) => ({ p: new V3(0, (top + sole) / 2, z * L), q: FOOT_Q, rx: rx * L, rz: (top - sole) / 2, n: 3 });
  return [
    loft([{ y: 0.045, rx: 0.031 * L, rz: 0.033 * L }, { y: -0.04, rx: 0.033 * L, rz: 0.036 * L }], { seg: 6 }),
    loft([R(-0.068, 0.02, -0.035), R(-0.056, 0.031, -0.008), R(-0.025, 0.037, 0.0), R(0.03, 0.041, -0.014), R(0.09, 0.046, -0.034), R(0.145, 0.043, -0.046), R(0.178, 0.031, -0.053), R(0.192, 0.016, -0.06)], { seg: 8 }),
  ];
}

// ---------- arms ----------
function upperArmPart(b) {
  const r0 = b.shR, rE = 0.045 * b.limb;
  return loft([
    ...dome(r0, 1, 0, 0.78),
    { y: 0, rx: r0, rz: r0 * 1.02 },
    { y: -0.08, rx: r0 * 0.9, rz: r0 * 0.96 },
    { y: -0.18, rx: lerp(r0, rE, 0.62), rz: lerp(r0, rE, 0.56) },
    { y: -0.28, rx: rE, rz: rE },
    ...dome(rE, -1, -0.28),
  ], { seg: 8, a0: 0 });
}
function forearmPart(b, bare) {
  const L = b.limb, rE = 0.045 * L;
  const rings = [
    ...dome(rE, 1),
    { y: 0, rx: rE, rz: rE },
    { y: -0.06, rx: 0.046 * L, rz: 0.045 * L },
    { y: -0.15, rx: 0.04 * L, rz: 0.037 * L },
  ];
  if (bare) rings.push({ y: -0.225, rx: 0.031 * L, rz: 0.025 * L }, { y: -0.262, rx: 0.028 * L, rz: 0.02 * L });
  else {
    const rib = [0.86, 0.86, 0.86];
    rings.push({ y: -0.218, rx: 0.036 * L, rz: 0.032 * L }, { y: -0.224, rx: 0.039 * L, rz: 0.034 * L, c: rib }, { y: -0.25, rx: 0.038 * L, rz: 0.033 * L, c: rib }, { y: -0.253, rx: 0.03 * L, rz: 0.024 * L, c: [0.5, 0.5, 0.5] });
  }
  return loft(rings, { seg: 8, a0: 0 });
}

// ---------- hands ----------
// Canonical right hand: wrist at the origin, fingers toward −y, palm facing −z, thumb on +x.
// Finger curl is [knuckle, middle, tip] in radians toward the palm.
const FINGERS = [
  { b: [0.029, -0.092, 0.0005], l: [0.042, 0.025, 0.021], r: 0.0089 },
  { b: [0.0095, -0.098, 0.0015], l: [0.046, 0.028, 0.022], r: 0.0091 },
  { b: [-0.0105, -0.094, 0.001], l: [0.042, 0.026, 0.021], r: 0.0086 },
  { b: [-0.029, -0.084, -0.001], l: [0.033, 0.019, 0.019], r: 0.0076 },
];
const HAND_POSES = {
  relaxed: { curl: [[0.28, 0.5, 0.28], [0.36, 0.6, 0.32], [0.44, 0.66, 0.34], [0.5, 0.66, 0.34]], spread: [0.07, 0.0, -0.06, -0.14], thumb: [[0.046, -0.052, -0.014], [0.058, -0.08, -0.021], [0.062, -0.103, -0.028]], grip: [0, -0.08, -0.03] },
  type: { curl: [[0.3, 0.62, 0.36], [0.26, 0.7, 0.4], [0.34, 0.66, 0.38], [0.36, 0.6, 0.36]], spread: [0.13, 0.02, -0.09, -0.22], thumb: [[0.05, -0.045, -0.012], [0.068, -0.068, -0.02], [0.076, -0.09, -0.027]], grip: [0, -0.08, -0.03] },
  flat: { curl: [[0.04, 0.06, 0.04], [0.03, 0.05, 0.04], [0.04, 0.06, 0.04], [0.06, 0.08, 0.05]], spread: [0.035, 0.0, -0.03, -0.07], thumb: [[0.045, -0.054, -0.005], [0.051, -0.083, -0.006], [0.052, -0.106, -0.007]], grip: [0, -0.1, -0.016] },
  // palms together: fingers closed up, thumb lying against the index finger
  pray: { curl: [[0.05, 0.07, 0.05], [0.04, 0.06, 0.05], [0.05, 0.07, 0.05], [0.07, 0.09, 0.06]], spread: [-0.02, 0.0, 0.025, 0.06], thumb: [[0.043, -0.054, -0.004], [0.046, -0.083, -0.005], [0.045, -0.106, -0.006]], grip: [0, -0.1, -0.016] },
  // a flat object (tablet / phone edge) between the fingers behind it and the thumb in front
  hold: { curl: [[0.1, 0.16, 0.12], [0.1, 0.18, 0.12], [0.12, 0.18, 0.12], [0.14, 0.2, 0.14]], spread: [0.09, 0.02, -0.06, -0.15], thumb: [[0.043, -0.046, -0.024], [0.04, -0.07, -0.036], [0.031, -0.09, -0.038]], grip: [0, -0.09, -0.024] },
  // a phone lying diagonally in the hand: index finger flat behind it, the others hooked
  // round its far edge, thumb along the near edge, bottom corner in the heel of the palm.
  // Anchor: x across the phone, y up the phone, z out of the screen.
  phone: { curl: [[0.06, 0.1, 0.1], [0.08, 0.15, 0.7], [0.1, 0.5, 0.9], [0.15, 0.9, 0.8]], spread: [0.1, 0.02, -0.06, -0.15], thumb: [[0.047, -0.046, -0.018], [0.056, -0.068, -0.024], [0.056, -0.092, -0.026]],
    grip: [0.012, -0.105, -0.0135], frame: [[0.82, 0.57, 0], [0.57, -0.82, 0], [0, 0, -1]] },
  // a remote held the same way: index finger behind it, the others hooked round its far
  // edge, thumb on the buttons. Anchor: z along the remote (pointing away), y out of the buttons.
  remote: { curl: [[0.08, 0.12, 0.12], [0.1, 0.9, 0.6], [0.15, 1.1, 0.6], [0.5, 1.0, 0.6]], spread: [0.09, 0.02, -0.05, -0.12], thumb: [[0.047, -0.046, -0.02], [0.05, -0.07, -0.033], [0.034, -0.094, -0.038]],
    grip: [0.034, -0.145, -0.02], frame: [[-0.82, -0.57, 0], [0, 0, -1], [0.57, -0.82, 0]] },
};
function handParts(poseName, size) {
  const pose = HAND_POSES[poseName] || HAND_POSES.relaxed;
  const skin = [1, 0.97, 0.955], knuckle = [1, 0.9, 0.87];
  const parts = [];
  // wrist + palm
  parts.push(loft([
    { y: 0.045, rx: 0.025, rz: 0.019, n: 2.3 },
    { y: 0.0, rx: 0.0265, rz: 0.0185, n: 2.4 },
    { y: -0.022, rx: 0.033, rz: 0.0175, n: 2.6, cx: 0.002, cz: -0.001 },
    { y: -0.05, rx: 0.04, rz: 0.016, n: 2.8, cx: 0.001, cz: -0.0015 },
    { y: -0.078, rx: 0.042, rz: 0.014, n: 3, cz: -0.001 },
    { y: -0.097, rx: 0.04, rz: 0.0115, n: 3, c: knuckle },
  ], { seg: 8, a0: Math.PI / 2, col: skin }));
  // fingers
  FINGERS.forEach((f, i) => {
    const sp = pose.spread[i], c = pose.curl[i];
    const d0 = new V3(Math.sin(sp), -Math.cos(sp), 0);
    const dir = (phi) => d0.clone().multiplyScalar(Math.cos(phi)).add(new V3(0, 0, -Math.sin(phi)));
    const p0 = new V3(...f.b);
    const d1 = dir(c[0]), d2 = dir(c[0] + c[1]), d3 = dir(c[0] + c[1] + c[2]);
    const p1 = p0.clone().addScaledVector(d1, f.l[0]), p2 = p1.clone().addScaledVector(d2, f.l[1]), p3 = p2.clone().addScaledVector(d3, f.l[2]);
    const pts = [p0.clone().addScaledVector(d0, -0.012), p0, p0.clone().lerp(p1, 0.55), p1, p1.clone().lerp(p2, 0.5), p2, p3];
    const rr = [1.02, 1.06, 0.96, 0.98, 0.9, 0.9, 0.62];
    const cols = [skin, knuckle, skin, knuckle, skin, knuckle, knuckle];
    const pt = sweep(pts, (k) => [f.r * rr[k], f.r * rr[k] * 0.9], { seg: 5, side: new V3(-1, 0, 0), capA: false });
    for (let v = 0; v < pt.col.length / 3; v++) { const cc = cols[clamp(Math.floor(v / 6), 0, 6)]; pt.col[v * 3] = cc[0]; pt.col[v * 3 + 1] = cc[1]; pt.col[v * 3 + 2] = cc[2]; }
    parts.push(pt);
  });
  // thumb: fleshy base in the palm, then two segments
  {
    const t = pose.thumb.map((p) => new V3(...p));
    const base = new V3(0.017, -0.018, -0.006);
    const pts = [base, base.clone().lerp(t[0], 0.55), t[0], t[0].clone().lerp(t[1], 0.5), t[1], t[2]];
    const rr = [0.016, 0.0135, 0.0112, 0.0102, 0.0098, 0.0062];
    parts.push(sweep(pts, (k) => [rr[k], rr[k] * 0.88], { seg: 5, side: new V3(0, 0, 1), col: skin }));
  }
  const m = new THREE.Matrix4().makeScale(size, size, size);
  for (const p of parts) xf(p, m);
  return { parts, grip: pose.grip.map((v) => v * size), frame: pose.frame };
}

// ---------- head ----------
// Profile keys: y, half breadth, front z, back z, front taper. Origin = head joint (top of
// the neck); chin −0.06, crown 0.179.
const HEAD_KEYS = [
  [-0.0550, 0.021, 0.089, 0.052, 0.00],
  [-0.0460, 0.038, 0.0965, 0.026, 0.04],
  [-0.0320, 0.051, 0.0985, -0.010, 0.08],
  [-0.0140, 0.060, 0.0985, -0.040, 0.11],
  [0.0050, 0.0655, 0.0975, -0.064, 0.13],
  [0.0250, 0.0710, 0.0965, -0.081, 0.13],
  [0.0450, 0.0745, 0.0960, -0.091, 0.12],
  [0.0650, 0.0765, 0.0955, -0.097, 0.11],
  [0.0850, 0.0772, 0.0995, -0.1005, 0.10],
  [0.1050, 0.0770, 0.1005, -0.1015, 0.10],
  [0.1250, 0.0748, 0.0975, -0.0995, 0.10],
  [0.1450, 0.0690, 0.0875, -0.0915, 0.09],
  [0.1600, 0.0585, 0.0700, -0.0760, 0.07],
  [0.1710, 0.0420, 0.0460, -0.0520, 0.04],
  [0.1770, 0.0215, 0.0225, -0.0250, 0.00],
];
const HEAD_TOP = 0.1792;
function headProf(y, out) {
  const K = HEAD_KEYS;
  let i = 0;
  while (i < K.length - 2 && y > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], pa = K[Math.max(0, i - 1)], pb = K[Math.min(K.length - 1, i + 2)];
  const t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1), t2 = t * t, t3 = t2 * t;
  for (let c = 1; c < 5; c++) {
    const m0 = (b[c] - pa[c]) / (b[0] - pa[0]) * (b[0] - a[0]), m1 = (pb[c] - a[c]) / (pb[0] - a[0]) * (b[0] - a[0]);
    out[c - 1] = (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[c] + (t3 - t2) * m1;
  }
  return out;
}
const _hp = [0, 0, 0, 0];
function headPt(y, a, out) {
  if (y >= HEAD_TOP) return out.set(0, HEAD_TOP, -0.002);
  const [rx, zf, zb, tp] = headProf(y, _hp);
  const c = Math.cos(a), s = Math.sin(a);
  let x = c * rx * (1 - tp * s), z = (zf + zb) / 2 + s * (zf - zb) / 2;
  if (s > 0.3) {                                   // eye sockets, a hint of cheek and mouth corners
    const ex = Math.abs(x) - 0.031, ey = y - 0.066;
    z -= 0.0075 * Math.exp(-(ex * ex) / 0.00022 - (ey * ey) / 0.00012);
  }
  return out.set(x, y, z);
}
const _n1 = new V3(), _n2 = new V3(), _n3 = new V3();
function headNormal(y, a, out) {
  if (y >= HEAD_TOP - 0.0005) return out.set(0, 1, 0);
  headPt(y, a, _n1); headPt(Math.min(HEAD_TOP - 1e-4, y + 0.003), a, _n2); headPt(y, a + 0.03, _n3);
  return out.crossVectors(_n2.sub(_n1), _n3.sub(_n1)).normalize();
}

function headSkinParts(o) {
  const rows = [-0.0562, -0.055, -0.048, -0.038, -0.027, -0.014, 0.0, 0.013, 0.026, 0.04, 0.054, 0.066, 0.078, 0.09, 0.106, 0.126, 0.148, 0.165, HEAD_TOP];
  const seg = 22, p = new V3();
  const parts = [];
  parts.push(grid(seg, rows.length - 1, (u, v, i, j) => {
    if (j === 0) return { p: [0, rows[0], 0.0705], uv: [u * 0.5, 0] };
    headPt(rows[j], Math.PI / 2 + u * TAU, p);
    // soft shading: under the jaw and in the eye sockets
    const sh = 1 - 0.1 * sstep(-0.02, -0.054, p.y) * sstep(0.1, 0.02, p.z);
    return { p: [p.x, p.y, p.z], uv: [u * 0.5, rows[j] + 0.07], c: [sh, sh * 0.97, sh * 0.955] };
  }));
  // nose: leans forward from the bridge to the tip
  {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.36, 0, 0));
    const R = (t, rx, rz, cz) => ({ p: new V3(0, 0.077, 0.0935).add(new V3(0, -t, cz).applyQuaternion(q)), q, rx, rz, n: 2.2 });
    parts.push(loft([R(0, 0.006, 0.005, 0), R(0.02, 0.0064, 0.0068, 0.0005), R(0.04, 0.0088, 0.009, 0.0005), R(0.052, 0.0135, 0.011, -0.002), R(0.059, 0.0145, 0.0095, -0.0055), R(0.063, 0.0095, 0.006, -0.009)], { seg: 6, col: [1, 0.95, 0.93] }));
  }
  // lips; eyes sit in shadow: a dark almond under a lid
  parts.push(ball(0, -0.0088, 0.0948, 0.0205, 0.0036, 0.0075, { seg: 6, rows: 3, col: [0.93, 0.72, 0.69] }));
  parts.push(ball(0, -0.0148, 0.0938, 0.018, 0.0046, 0.0075, { seg: 6, rows: 3, col: [0.95, 0.76, 0.73] }));
  for (const sx of [-1, 1]) {
    parts.push(ball(sx * 0.031, 0.0652, 0.0872, 0.0128, 0.0046, 0.005, { seg: 8, rows: 3, col: [0.2, 0.14, 0.12] }));
    parts.push(xf(ball(0, 0, 0, 0.0148, 0.0036, 0.0058, { seg: 6, rows: 2, col: [0.86, 0.8, 0.78] }), M4(sx * 0.031, 0.0702, 0.0878, 0.25, 0, -sx * 0.06)));   // upper lid
  }
  // ears
  const ear = earPart();
  parts.push(xf(clonePart(ear), EAR_M), mirrorX(xf(ear, EAR_M)));
  return parts;
}

// Ear in its own plane: u forward, v up, h outward. One closed-θ grid running from the
// concha over the rim and down the back of the ear into the head.
const EAR_M = M4(0.0808, 0.0615, -0.013, -0.14, -0.4, 0, 1);
function earPart() {
  const rows = [  // [r, side]  side 0 = front face, 1 = back
    [0.0, 0], [0.3, 0], [0.52, 0], [0.7, 0], [0.86, 0], [0.97, 0], [1.0, 0.5], [0.93, 1], [0.62, 1], [0.3, 1],
  ];
  const seg = 10;
  return grid(seg, rows.length - 1, (u, v, i, j) => {
    const [r, side] = rows[j];
    const th = u * TAU, c = Math.cos(th), s = Math.sin(th);     // 0 front, π/2 top, π back, 3π/2 lobe
    const top = Math.max(0, s), low = Math.max(0, -s);
    const W = 0.0172 * (1 - 0.3 * low) * (1 + 0.06 * top), H = s >= 0 ? 0.0325 : 0.031;
    const back = sstep(0.75, -0.2, c);                           // 0 at the front root, 1 round top / back
    const rimOn = back * (1 - 0.75 * sstep(0.5, 1, low));        // rim fades into the lobe
    let h, col;
    let uu = c * W * r, vv = s * H * r;
    if (side === 0) {
      const rim = Math.exp(-Math.pow((r - 0.9) / 0.1, 2)) * 0.0042 * rimOn;
      const anti = Math.exp(-Math.pow((r - 0.56) / 0.12, 2)) * 0.0024 * back * (1 - low);
      const concha = -0.0072 * Math.exp(-Math.pow(r / 0.42, 2));
      const fossa = -0.0028 * Math.exp(-Math.pow((r - 0.74) / 0.08, 2)) * rimOn;
      h = 0.0015 + rim + anti + concha + fossa;
      const d = clamp(1 - (rim + anti) / 0.004 + (concha + fossa) / -0.012, 0, 1.4);
      col = [1 - 0.3 * d, 0.92 - 0.34 * d, 0.89 - 0.34 * d];
    } else if (side === 0.5) { h = -0.0008; col = [0.98, 0.9, 0.87]; }
    else {
      // back of the ear: sinks toward the head as it nears the root
      h = lerp(-0.0038, -0.02, sstep(0.95, 0.3, r));
      uu = c * W * r + 0.004 * (1 - r); vv = s * H * r;
      const d = sstep(0.9, 0.3, r);
      col = [0.98 - 0.2 * d, 0.9 - 0.24 * d, 0.87 - 0.24 * d];
    }
    return { p: [h, vv, uu], uv: [u * 0.1, v * 0.1], c: col };
  });
}

// Hairline: lowest y of the hair shell by angle from the front (degrees).
const HAIRLINES = {
  short: [[0, 0.141], [28, 0.145], [48, 0.136], [63, 0.104], [74, 0.066], [82, 0.064], [89, 0.094], [100, 0.099], [112, 0.094], [124, 0.052], [142, 0.016], [180, 0.0]],
  grey: [[0, 0.16], [26, 0.157], [44, 0.146], [60, 0.114], [73, 0.074], [82, 0.07], [89, 0.095], [100, 0.099], [112, 0.094], [124, 0.056], [142, 0.03], [180, 0.014]],
  bun: [[0, 0.142], [30, 0.139], [50, 0.124], [64, 0.096], [75, 0.07], [82, 0.068], [89, 0.094], [100, 0.099], [112, 0.094], [124, 0.058], [142, 0.03], [180, 0.016]],
  kid: [[0, 0.098], [30, 0.095], [52, 0.088], [66, 0.074], [76, 0.058], [84, 0.06], [91, 0.08], [100, 0.083], [112, 0.076], [124, 0.046], [142, 0.016], [180, 0.002]],
};
// thickness at the crown / sides / hairline edge, extra lift at the front top, strand contrast
const HAIR_STYLE = {
  short: { top: 0.012, side: 0.0085, edge: 0.004, quiff: 0.008, jitter: 0.14, streak: 0.5, sheen: 0.35 },
  grey: { top: 0.006, side: 0.0065, edge: 0.003, quiff: 0.0, jitter: 0.12, streak: 0.2, sheen: 0.1 },
  bun: { top: 0.0075, side: 0.0075, edge: 0.0035, quiff: 0.002, jitter: 0.06, streak: 0.5, sheen: 0.45 },
  kid: { top: 0.014, side: 0.012, edge: 0.008, quiff: 0.003, jitter: 0.1, streak: 0.5, sheen: 0.35 },
};
function keyed(keys, x) {
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  return lerp(a[1], b[1], t * t * (3 - 2 * t));
}
function hairParts(style, seed, o) {
  const line = HAIRLINES[style] || HAIRLINES.short, st = HAIR_STYLE[style] || HAIR_STYLE.short;
  const R = rng(seed);
  const seg = 24, rowsT = [0, 0.13, 0.27, 0.42, 0.58, 0.74, 0.89, 1.0];
  const jit = [], str = [];
  for (let i = 0; i < seg; i++) { jit.push(1 + (R() - 0.5) * st.jitter); str.push(1 + st.streak * (R() * 1.6 - 0.6)); }
  jit.push(jit[0]); str.push(str[0]);
  const p = new V3(), n = new V3();
  const parts = [];
  parts.push(grid(seg, rowsT.length, (u, v, i, j) => {
    const a = Math.PI / 2 + u * TAU;
    let phi = Math.abs(((u * 360 + 180) % 360) - 180);
    const yl = keyed(line, phi);
    const last = j === rowsT.length;                 // closing row tucked onto the scalp
    const t = last ? 1 : rowsT[j];
    const y = lerp(HEAD_TOP, yl, Math.pow(t, 1.75));    // even spacing along the curve of the skull
    headPt(y, a, p); headNormal(y, a, n);
    const front = Math.max(0, Math.cos(phi * Math.PI / 180));
    let th = lerp(st.top, st.side, sstep(0.05, 0.6, t));
    th += st.quiff * front * front * sstep(0.75, 0.25, Math.abs(t - 0.45) * 2);
    th = lerp(th, st.edge, sstep(0.7, 1, t)) * (j === 0 ? 1 : lerp(jit[i], 1, sstep(0.6, 1, t)));
    if (last) th = -0.0012;
    const k = (j === 0 ? 0.94 : str[i]) * (1 + st.sheen * sstep(0.1, 0.3, t) * sstep(0.62, 0.38, t)) * (1 - 0.1 * sstep(0.6, 1, t)) * (last ? 0.7 : 1);
    return { p: [p.x + n.x * th, p.y + n.y * th + (last ? 0.002 : 0), p.z + n.z * th], uv: [u * 0.6, t * 0.2], c: [k, k, k] };
  }));
  if (style === 'bun') {
    const low = o.build === 'elder-f';
    // elders: a low bun at the nape; otherwise a fuller one high on the back of the crown
    const c = low ? [0, 0.058, -0.112] : [0, 0.138, -0.093];
    const r = low ? [0.043, 0.036, 0.036] : [0.05, 0.041, 0.043];
    const b = grid(10, 6, (u, v) => {
      const th = v * Math.PI, ph = u * TAU, s = Math.sin(th);
      const k = (low ? 0.8 : 1.0) + (low ? 0.2 : 0.5) * Math.sin(u * TAU * 5 + v * 5);           // twisted strands
      return { p: [c[0] + r[0] * s * Math.cos(ph), c[1] + r[1] * Math.cos(th), c[2] + r[2] * s * Math.sin(ph)], uv: [u * 0.3, v * 0.1], c: [k, k, k] };
    });
    const turn = M4(0, 0, 0, low ? 0.5 : -0.75, 0, 0).premultiply(M4(...c)).multiply(M4(-c[0], -c[1], -c[2]));
    parts.push(xf(b, turn));
    // hair tie round the base of the bun (lighter on dark hair, darker on grey)
    const ring = [], tk = low ? 0.5 : 2.3;
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ring.push(new V3(c[0] + Math.cos(a) * r[0] * 0.74, c[1] - r[1] * 0.72, c[2] + Math.sin(a) * r[2] * 0.74)); }
    parts.push(xf(sweep(ring, () => [0.0055, 0.0055], { seg: 4, closed: true, side: new V3(0, 1, 0), col: [tk, tk * 0.92, tk * 0.85] }), turn));
  }
  // eyebrows
  const bk = style === 'grey' ? 1.0 : 0.8;
  for (const sx of [-1, 1]) parts.push(xf(ball(0, 0, 0, 0.0165, 0.0032, 0.0045, { seg: 6, rows: 2, col: [bk, bk, bk] }), M4(sx * 0.032, 0.0815, 0.0975, 0, sx * 0.22, -sx * 0.1)));
  return parts;
}

function glassesParts() {
  const parts = [];
  const z = 0.1095;
  for (const sx of [-1, 1]) {
    const rim = [];
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU, x = sx * 0.0335 + spow(Math.cos(a), 0.8) * 0.0225;
      rim.push(new V3(x, 0.0665 + spow(Math.sin(a), 0.8) * 0.0185, z - Math.abs(x) * 0.1 + 0.003));
    }
    parts.push(sweep(rim, () => [0.0017, 0.0014], { seg: 4, closed: true, side: new V3(0, 0, 1) }));
    const tpl = [new V3(sx * 0.056, 0.074, z - 0.003), new V3(sx * 0.0685, 0.076, 0.08), new V3(sx * 0.0765, 0.079, 0.04), new V3(sx * 0.0795, 0.083, 0.004), new V3(sx * 0.079, 0.079, -0.016), new V3(sx * 0.0775, 0.064, -0.029), new V3(sx * 0.076, 0.05, -0.033)];
    parts.push(sweep(tpl, (i) => [i > 3 ? 0.0019 : 0.0013, i > 3 ? 0.0017 : 0.002], { seg: 4, side: new V3(1, 0, 0) }));
  }
  parts.push(sweep([new V3(-0.0115, 0.072, z + 0.0015), new V3(-0.005, 0.0765, z + 0.003), new V3(0.005, 0.0765, z + 0.003), new V3(0.0115, 0.072, z + 0.0015)], () => [0.0015, 0.0013], { seg: 4, side: new V3(0, 0, 1) }));
  return parts;
}

// ---------------------------------------------------------------------------------------
// makePerson
// ---------------------------------------------------------------------------------------
// o: top / bottom / hair / skin / shoe colours, hairStyle ('short' | 'grey' | 'bun' | 'kid'),
// build ('adult-m' | 'adult-f' | 'elder-m' | 'elder-f' | 'child'), glasses, cardigan,
// sleeve ('short' → bare forearms), scale, handL / handR: a pose name or
// { pose, roll, pitch, yaw } where roll 0 = palm toward the forearm's back (typing with a
// bent elbow), π/2 = thumb up, π = palm up.
export function makePerson(o) {
  const b = BUILDS[o.build] || BUILDS['adult-m'];
  const S = (p) => new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
  const M = {
    skin: S({ color: o.skin || 0xd7a68a, roughness: 0.62 }),
    top: S({ color: o.top, roughness: 0.95 }),
    bottom: S({ color: o.bottom, roughness: 0.92 }),
    hair: S({ color: o.hair, roughness: 0.55 }),
    shoe: S({ color: o.shoe || 0x2b2622, roughness: 0.7 }),
  };
  // optional tileable textures: o.maps = { top, bottom, hair, skin, shoe } (THREE.Texture with
  // RepeatWrapping; UVs are in metres, so set texture.repeat to 1 / tile size in metres and
  // keep it a multiple of 10 so the seams close)
  if (o.maps) for (const k of Object.keys(M)) if (o.maps[k]) M[k].map = o.maps[k];
  M.skin.envMapIntensity = 0.35; M.top.envMapIntensity = 0.3; M.bottom.envMapIntensity = 0.3; M.hair.envMapIntensity = 0.5;
  const P = {};
  const root = new THREE.Group();
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const mesh = (parent, mat, parts) => {
    const m = new THREE.Mesh(toGeometry(parts), mat);
    m.castShadow = false; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // pelvis + legs
  mesh(root, M.bottom, [pelvisPart(b)]);
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'R' : 'L';
    const hip = joint(root, side * b.hipX, 0, 0);
    mesh(hip, M.bottom, [thighPart(b)]);
    const knee = joint(hip, 0, -0.42, 0);
    mesh(knee, M.bottom, [shinPart(b)]);
    const ankle = joint(knee, 0, -0.42, 0);
    mesh(ankle, M.shoe, footParts(b));
    P['hip' + s] = hip; P['knee' + s] = knee; P['ankle' + s] = ankle;
  }

  // spine → torso, neck
  const spine = joint(root, 0, 0.08, 0);
  P.spine = spine;
  const headZ = b.hunch * 0.024;
  P.chestMesh = mesh(spine, M.top, torsoParts(b, o));
  mesh(spine, M.skin, [neckPart(b, headZ)]);
  const neck = joint(spine, 0, 0.5, 0);
  P.neck = neck;
  const head = joint(neck, 0, 0.1, headZ);
  P.head = head;
  const hs = new THREE.Matrix4().makeScale(b.head, b.head, b.head).setPosition(0, -0.008, 0);    // sits a touch low on the neck
  const style = o.hairStyle || 'short';
  mesh(head, M.skin, headSkinParts(o).map((p) => xf(p, hs)));
  mesh(head, M.hair, hairParts(style, (o.hair ^ 0x9e37) + style.length, o).map((p) => xf(p, hs)));
  if (o.glasses) {
    const gm = new THREE.MeshStandardMaterial({ color: o.glassesColor || 0x2a2420, metalness: 0.5, roughness: 0.35, vertexColors: true });
    M.glasses = gm;
    mesh(head, gm, glassesParts().map((p) => xf(p, hs)));
  }

  // arms + hands
  const shZ = b.hunch * 0.016;
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'R' : 'L';
    const sh = joint(spine, side * b.sh, 0.42, shZ);
    mesh(sh, M.top, [upperArmPart(b)]);
    const el = joint(sh, 0, -0.28, 0);
    mesh(el, o.sleeve === 'short' ? M.skin : M.top, [forearmPart(b, o.sleeve === 'short')]);
    const wr = joint(el, 0, -0.26, 0);
    const ho = o['hand' + s];
    const hp = typeof ho === 'string' ? { pose: ho } : (ho || {});
    const hand = new THREE.Group();
    const roll = hp.roll ?? Math.PI / 2;
    // right hand: canonical; left hand: mirrored geometry and mirrored rotations
    hand.quaternion.setFromEuler(new THREE.Euler(hp.pitch || 0, side * roll, -side * (hp.yaw || 0), 'YXZ'));
    wr.add(hand);
    const H = handParts(hp.pose || 'relaxed', b.hand * (0.92 + 0.08 * b.limb));
    if (side > 0) H.parts.forEach(mirrorX);
    mesh(hand, M.skin, H.parts);
    // prop anchor; on a left hand its position and frame are mirrored (frame kept right-handed)
    const grip = new THREE.Group();
    grip.position.set(-side * H.grip[0], H.grip[1], H.grip[2]);
    if (H.frame) {
      const f = H.frame.map((v) => new V3(-side * v[0], v[1], v[2]).normalize());
      if (side > 0) f[0].negate();
      grip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f[0], f[1], f[2]));
    }
    hand.add(grip);
    P['sh' + s] = sh; P['el' + s] = el; P['wr' + s] = wr; P['hand' + s] = hand; P['grip' + s] = grip;
  }
  root.scale.setScalar(o.scale || 1);
  root.userData.parts = P;

  // ---- placing hands. All points and directions are in the spine's frame: x to the
  // person's left, y up, z forward, origin at the spine joint (0.08 above the pelvis). ----
  const sideOf = (s) => (s === 'R' ? -1 : 1);
  const vec = (a) => (a.isVector3 ? a.clone() : new V3(a[0], a[1], a[2]));
  const frameQ = (y, z) => {              // orthonormal frame from an exact z and an approximate y
    const Z = vec(z).normalize(), Y = vec(y); Y.addScaledVector(Z, -Y.dot(Z)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3().crossVectors(Y, Z), Y, Z));
  };
  const wristQ = (s) => P['sh' + s].quaternion.clone().multiply(P['el' + s].quaternion).multiply(P['wr' + s].quaternion);
  // Two-bone reach: puts the wrist on `target`; `hint` says which way the elbow points.
  function reach(s, target, hint = [sideOf(s) * 0.4, -1, -0.3]) {
    const sh = P['sh' + s], el = P['el' + s], L1 = 0.28, L2 = 0.26;
    const d = vec(target).sub(sh.position);
    const len = clamp(d.length(), 0.1, L1 + L2 - 0.004);
    const th = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - len * len) / (2 * L1 * L2), -1, 1));
    el.rotation.set(-th, 0, 0);
    const a0 = new V3(0, -L1 - L2 * Math.cos(th), L2 * Math.sin(th)).normalize();
    const b0 = new V3(0, -1, 0).addScaledVector(a0, a0.y).normalize();
    const a = d.normalize(), b = vec(hint); b.addScaledVector(a, -b.dot(a)).normalize();
    const M0 = new THREE.Matrix4().makeBasis(a0, b0, new V3().crossVectors(a0, b0));
    const M1 = new THREE.Matrix4().makeBasis(a, b, new V3().crossVectors(a, b));
    sh.quaternion.setFromRotationMatrix(M1.multiply(M0.transpose()));
  }
  // Turn the hand so its fingers point along `fingers` and its palm faces `palm`.
  function aimHand(s, fingers, palm) {
    // hand y = −fingers (kept exact), z = −palm
    const Y = vec(fingers).negate().normalize(), Z = vec(palm).negate(); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3().crossVectors(Y, Z), Y, Z));
    P['hand' + s].quaternion.copy(wristQ(s).invert().multiply(q));
  }
  // Wrist on a point, hand turned as in aimHand.
  function handAt(s, wrist, fingers, palm, hint) { reach(s, wrist, hint); aimHand(s, fingers, palm); }
  // Put the hand's prop anchor (P.gripL / gripR) at `centre` with its z along zDir and its y
  // near yDir, and bend the arm to suit. With centre = null only the hand turns.
  function hold(s, centre, zDir, yDir, hint) {
    const g = P['grip' + s];
    const qh = frameQ(yDir, zDir).multiply(g.quaternion.clone().invert());    // wanted hand orientation
    if (centre) reach(s, vec(centre).sub(g.position.clone().applyQuaternion(qh)), hint);
    P['hand' + s].quaternion.copy(wristQ(s).invert().multiply(qh));
  }
  return { root, P, M, reach, aimHand, handAt, hold };
}

// Pose helpers. Angles in radians; forward rotation of a limb is negative x.
export function poseSeated(P, { knee = 1.5, spread = 0.08 } = {}) {
  P.hipL.rotation.set(-1.5, 0, -spread);
  P.hipR.rotation.set(-1.5, 0, spread);
  P.kneeL.rotation.set(knee, 0, 0);
  P.kneeR.rotation.set(knee, 0, 0);
  P.ankleL.rotation.set(0.05, 0, 0);
  P.ankleR.rotation.set(0.05, 0, 0);
}
export function poseCrossLegged(P) {
  P.hipL.rotation.set(-1.45, 0, -1.05);
  P.hipR.rotation.set(-1.45, 0, 1.05);
  P.kneeL.rotation.set(2.45, 0, 0);
  P.kneeR.rotation.set(2.45, 0, 0);
}
// seiza: sitting back on the heels, shins flat under the thighs
export function poseKneeling(P) {
  P.hipL.rotation.set(-1.42, 0, -0.06);
  P.hipR.rotation.set(-1.42, 0, 0.06);
  P.kneeL.rotation.set(2.95, 0, 0);
  P.kneeR.rotation.set(2.95, 0, 0);
  P.ankleL.rotation.set(0.9, 0, 0);
  P.ankleR.rotation.set(0.9, 0, 0);
}
