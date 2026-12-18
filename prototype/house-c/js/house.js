// The shell of house C: lime-plaster walls with real openings, a standing-seam gable
// roof (ridge runs north–south) with an east dormer and a west skylight, the north bay
// window, the south balcony with × railing, the oak slats on the west study window,
// the entrance with brass IBXQ letters, the engraved step and the arrow weathervane.
// Axes: +x east, +y up, +z south. Ground at y = 0.
import * as THREE from '../../../vendor/three.module.min.js';
import { Batch, TEX, worldUV, textTexture } from './util.js';

export const HW = 4, HD = 5, T = 0.25;          // half width (x), half depth (z), wall thickness
export const F1 = 0.4, F2 = 3.4, F3 = 6.4;      // finished floor levels
export const EAVE = 6.7;
export const PITCH = THREE.MathUtils.degToRad(40);
export const TANP = Math.tan(PITCH);
export const RIDGE = EAVE + HW * TANP;           // roof underside at x = 0
export const roofY = (x) => EAVE + (HW - Math.abs(x)) * TANP;
const OVER = 0.45, GOVER = 0.35, RT = 0.16;     // eave overhang, gable overhang, roof thickness

// Window openings, by wall. u is the horizontal coordinate along the wall as seen from
// outside, v is height. Converted from world coordinates by sideU().
export const OPEN = {
  S: [
    { id: 'vstv', h0: -3.4, h1: 0.6, v0: 0.75, v1: 3.0, mull: [-1.4] },
    { id: 'door', h0: 1.55, h1: 2.6, v0: F1, v1: 2.7, door: true },
    { id: 'balcony', h0: -1.0, h1: 2.8, v0: F2 + 0.05, v1: 6.0, mull: [0.27, 1.53] },
  ],
  W: [
    { id: 'vsterm', h0: -1.1, h1: 3.4, v0: 4.35, v1: 5.75, mull: [0.4, 1.9] },
    { id: 'wc', h0: -3.6, h1: -2.6, v0: 1.3, v1: 2.6, frost: true },
  ],
  E: [
    { id: 'vitatome', h0: -3.9, h1: 0.7, v0: F1 + 0.02, v1: 2.85, mull: [-2.75, -1.6, -0.45] },
    { id: 'bed2', h0: -2.2, h1: -0.9, v0: 4.3, v1: 5.7, curtain: true },
  ],
  N: [
    { id: 'cloudroam', h0: -1.6, h1: 1.6, v0: F2 + 0.5, v1: 5.95, bay: true },
    { id: 'kitchen', h0: 0.9, h1: 3.0, v0: 1.5, v1: 2.55, mull: [1.95] },
  ],
};

// World horizontal coordinate (x for S/N, z for E/W) → wall u, and the wall transform.
export function sideU(side, h) {
  return side === 'S' ? h : side === 'N' ? -h : side === 'E' ? -h : h;
}
export function sideMatrix(side, inset = 0) {
  const m = new THREE.Matrix4();
  if (side === 'S') m.makeRotationY(0).setPosition(0, 0, HD - T + inset);
  if (side === 'N') m.makeRotationY(Math.PI).setPosition(0, 0, -HD + T - inset);
  if (side === 'E') m.makeRotationY(Math.PI / 2).setPosition(HW - T + inset, 0, 0);
  if (side === 'W') m.makeRotationY(-Math.PI / 2).setPosition(-HW + T - inset, 0, 0);
  return m;
}
export const SIDE_N = {
  S: new THREE.Vector3(0, 0, 1), N: new THREE.Vector3(0, 0, -1),
  E: new THREE.Vector3(1, 0, 0), W: new THREE.Vector3(-1, 0, 0),
};

export function buildHouse(scene, M) {
  const root = new THREE.Group();
  root.name = 'house';
  scene.add(root);
  const B = new Batch();
  const glass = new Batch();
  const out = { root, hit: {}, windows: {}, anim: [] };

  // ---------- walls ----------
  const wallShape = (side) => {
    const s = new THREE.Shape();
    const L = side === 'S' || side === 'N' ? HW : HD - T;
    s.moveTo(-L, -0.15); s.lineTo(L, -0.15);
    if (side === 'S' || side === 'N') { s.lineTo(L, EAVE); s.lineTo(0, RIDGE); s.lineTo(-L, EAVE); }
    else { s.lineTo(L, EAVE); s.lineTo(-L, EAVE); }
    s.closePath();
    for (const o of OPEN[side]) {
      let a = sideU(side, o.h0), b = sideU(side, o.h1);
      if (a > b) [a, b] = [b, a];
      const p = new THREE.Path();
      p.moveTo(a, o.v0); p.lineTo(a, o.v1); p.lineTo(b, o.v1); p.lineTo(b, o.v0); p.closePath();
      s.holes.push(p);
    }
    return s;
  };
  for (const side of ['S', 'N', 'E', 'W']) {
    const g = new THREE.ExtrudeGeometry(wallShape(side), { depth: T, bevelEnabled: false, curveSegments: 1 });
    B.add(g, M.plaster, sideMatrix(side));
    // plinth band
    const L = side === 'S' || side === 'N' ? HW + 0.02 : HD + 0.02;
    const pg = new THREE.BoxGeometry(L * 2, 0.35, 0.06); worldUV(pg, L * 2, 0.35, 0.06);
    const pm = sideMatrix(side, 0).multiply(new THREE.Matrix4().makeTranslation(0, 0.13, T + 0.03));
    B.add(pg, M.stoneDark, pm);
  }

  // Windows: frames, sills, glass, reveal liners.
  const frameW = 0.06;
  for (const side of ['S', 'N', 'E', 'W']) {
    for (const o of OPEN[side]) {
      if (o.bay) continue;
      let a = sideU(side, o.h0), b = sideU(side, o.h1);
      if (a > b) [a, b] = [b, a];
      const w = b - a, h = o.v1 - o.v0, cx = (a + b) / 2, cy = (o.v0 + o.v1) / 2;
      const base = sideMatrix(side);
      const at = (x, y, z) => base.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
      if (o.door) {
        // oak door slab, slightly recessed
        const dg = new THREE.BoxGeometry(w, h, 0.06); worldUV(dg, w, h, 0.06);
        B.add(dg, M.oakDoor, at(cx, cy, 0.08));
        const hg = new THREE.BoxGeometry(0.03, 0.32, 0.05);
        B.add(hg, M.black, at(a + 0.12, 1.05 + F1 * 0.2, 0.16));
        continue;
      }
      const fz = T * 0.55;
      const bar = (bw, bh, x, y) => B.add(new THREE.BoxGeometry(bw, bh, 0.09), M.alu, at(x, y, fz));
      bar(w, frameW, cx, o.v0 + frameW / 2);
      bar(w, frameW, cx, o.v1 - frameW / 2);
      bar(frameW, h, a + frameW / 2, cy);
      bar(frameW, h, b - frameW / 2, cy);
      for (const mh of o.mull || []) {
        const mu = sideU(side, mh);
        bar(0.045, h, mu, cy);
      }
      // sill
      const sg = new THREE.BoxGeometry(w + 0.1, 0.05, 0.16); worldUV(sg, w + 0.1, 0.05, 0.16);
      B.add(sg, M.alu, at(cx, o.v0 - 0.02, T + 0.05));
      // glass pane
      const gg = new THREE.PlaneGeometry(w - 0.04, h - 0.04);
      glass.add(gg, o.frost ? M.frost : M.glass, at(cx, cy, fz));
      // world-space info used by rooms, labels and camera flights
      const centre = new THREE.Vector3(cx, cy, T + 0.02).applyMatrix4(base);
      out.windows[o.id] = { side, centre, normal: SIDE_N[side].clone(), w, h };
      // invisible hit box for room windows
      if (['vstv', 'vsterm', 'vitatome', 'cloudroam'].includes(o.id)) addHit(o.id, centre, side, w, h);
    }
  }

  function addHit(id, centre, side, w, h, depth = 0.6) {
    const n = SIDE_N[side];
    const g = new THREE.BoxGeometry(side === 'E' || side === 'W' ? depth : w, h, side === 'E' || side === 'W' ? w : depth);
    const m = new THREE.Mesh(g, M.hit);
    m.position.copy(centre).addScaledVector(n, -depth / 2 + 0.05);
    m.visible = false;
    m.userData.room = id;
    root.add(m);
    (out.hit[id] ||= []).push(m);
  }

  // ---------- floor slabs ----------
  B.box(HW * 2 - 0.02, 0.25, HD * 2 - 0.02, M.slab, 0, F2 - 0.125, 0);
  B.box(HW * 2 - 0.02, 0.25, HD * 2 - 0.02, M.slab, 0, F3 - 0.125, 0);
  B.box(HW * 2 - 0.02, 0.4, HD * 2 - 0.02, M.slab, 0, F1 - 0.2, 0);

  // ---------- roof ----------
  // Slab shape in slope coordinates: X along the ridge, Y down the slope from the ridge.
  const sMax = (HW + OVER) / Math.cos(PITCH);
  const zr0 = -HD - GOVER, zr1 = HD + GOVER;
  const roofSlab = (east) => {
    const s = new THREE.Shape();
    const X = (z) => (east ? z : -z);
    const xa = Math.min(X(zr0), X(zr1)), xb = Math.max(X(zr0), X(zr1));
    s.moveTo(xa, 0); s.lineTo(xb, 0); s.lineTo(xb, sMax); s.lineTo(xa, sMax); s.closePath();
    const hole = (z0, z1, x0, x1) => {
      const a = Math.min(X(z0), X(z1)), b = Math.max(X(z0), X(z1));
      const s0 = x0 / Math.cos(PITCH), s1 = x1 / Math.cos(PITCH);
      const p = new THREE.Path();
      p.moveTo(a, s0); p.lineTo(a, s1); p.lineTo(b, s1); p.lineTo(b, s0); p.closePath();
      s.holes.push(p);
    };
    if (east) hole(DORMER.z0, DORMER.z1, DORMER.xBack, DORMER.xFront);
    else hole(SKY.z0, SKY.z1, SKY.x0, SKY.x1);
    const g = new THREE.ExtrudeGeometry(s, { depth: RT, bevelEnabled: false, curveSegments: 1 });
    const sx = east ? 1 : -1;
    const ex = new THREE.Vector3(0, 0, east ? 1 : -1);
    const ey = new THREE.Vector3(sx * Math.cos(PITCH), -Math.sin(PITCH), 0);
    const ez = new THREE.Vector3(sx * Math.sin(PITCH), Math.cos(PITCH), 0);
    const m = new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(0, RIDGE, 0);
    B.add(g, M.roof, m);
  };
  roofSlab(true); roofSlab(false);
  // ridge cap
  B.box(0.32, 0.12, zr1 - zr0, M.roofTrim, 0, RIDGE + RT / Math.cos(PITCH) + 0.02, 0);
  // gutters + downpipes
  for (const sx of [-1, 1]) {
    const gx = sx * (HW + OVER - 0.02), gy = EAVE - OVER * TANP - 0.05;
    const gg = new THREE.CylinderGeometry(0.075, 0.075, zr1 - zr0, 10, 1, true, 0, Math.PI);
    B.add(gg, M.roofTrim, new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationZ(0)).setPosition(gx, gy, 0));
    for (const sz of [-1, 1]) {
      const px = sx * (HW + 0.08), pz = sz * (HD - 0.25);
      B.add(new THREE.CylinderGeometry(0.045, 0.045, gy, 8), M.roofTrim, new THREE.Matrix4().makeTranslation(px, gy / 2, pz));
      const arm = new THREE.CylinderGeometry(0.045, 0.045, OVER, 8);
      B.add(arm, M.roofTrim, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(sx * (HW + OVER / 2), gy - 0.05, pz));
    }
  }

  // ---------- dormer (east slope, attic shrine) ----------
  {
    const { z0, z1, xBack, xFront, eave, ridge } = DORMER;
    const zc = (z0 + z1) / 2, hw = (z1 - z0) / 2;
    // front wall (faces +x) with window hole
    const s = new THREE.Shape();
    const vb = roofY(xFront) - 0.12;
    s.moveTo(-hw, vb); s.lineTo(hw, vb); s.lineTo(hw, eave); s.lineTo(0, ridge); s.lineTo(-hw, eave); s.closePath();
    const win = DORMER.win;
    const p = new THREE.Path();
    p.moveTo(-win.hw, win.v0); p.lineTo(-win.hw, win.v1); p.lineTo(win.hw, win.v1); p.lineTo(win.hw, win.v0); p.closePath();
    s.holes.push(p);
    const fm = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(xFront - 0.18, 0, zc);
    B.add(new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: false }), M.plaster, fm);
    // cheek walls: triangles under the dormer eave down to the main roof
    for (const zz of [z0, z1 - 0.14]) {
      const c = new THREE.Shape();
      c.moveTo(xBack, roofY(xBack)); c.lineTo(xFront, roofY(xFront) - 0.12); c.lineTo(xFront, eave); c.lineTo(xBack, eave); c.closePath();
      // shape lies in x/y; extrude along +z
      B.add(new THREE.ExtrudeGeometry(c, { depth: 0.14, bevelEnabled: false }), M.plaster, new THREE.Matrix4().makeTranslation(0, 0, zz));
    }
    // dormer roof: two slabs, ridge along x
    const dp = Math.atan2(ridge - eave, hw);
    const rx0 = xBack - 0.65, rx1 = xFront + 0.3, len = rx1 - rx0;
    const sl = Math.hypot(hw + 0.25, (hw + 0.25) * Math.tan(dp));
    for (const sz of [-1, 1]) {
      const g = new THREE.BoxGeometry(len, 0.1, sl); worldUV(g, len, 0.1, sl);
      const m = new THREE.Matrix4().makeRotationX(sz * dp).setPosition(
        (rx0 + rx1) / 2, (ridge + eave) / 2 - 0.06, zc + sz * (hw + 0.25) / 2);
      B.add(g, M.roof, m);
    }
    // window frame + glass
    const wcx = xFront + 0.005, wcy = (win.v0 + win.v1) / 2, wh = win.v1 - win.v0;
    const fr = (w, h, y, z) => B.add(new THREE.BoxGeometry(0.08, h, w), M.alu, new THREE.Matrix4().makeTranslation(wcx - 0.06, y, zc + z));
    fr(win.hw * 2, 0.05, win.v0 + 0.025, 0); fr(win.hw * 2, 0.05, win.v1 - 0.025, 0);
    fr(0.05, wh, wcy, -win.hw + 0.025); fr(0.05, wh, wcy, win.hw - 0.025); fr(0.04, wh, wcy, 0);
    glass.add(new THREE.PlaneGeometry(win.hw * 2 - 0.04, wh - 0.04), M.glass,
      new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(wcx - 0.06, wcy, zc));
    const centre = new THREE.Vector3(xFront, wcy, zc);
    out.windows.homealtar = { side: 'E', centre, normal: new THREE.Vector3(1, 0, 0), w: win.hw * 2, h: wh };
    addHit('homealtar', centre, 'E', win.hw * 2, wh, 0.9);
  }

  // ---------- skylight (west slope) ----------
  {
    const { z0, z1, x0, x1 } = SKY;
    const sx = -1;
    const ex = new THREE.Vector3(0, 0, -1);
    const ey = new THREE.Vector3(sx * Math.cos(PITCH), -Math.sin(PITCH), 0);
    const ez = new THREE.Vector3(sx * Math.sin(PITCH), Math.cos(PITCH), 0);
    const s0 = x0 / Math.cos(PITCH), s1 = x1 / Math.cos(PITCH);
    const m = new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(0, RIDGE, 0);
    const local = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const zc = -(z0 + z1) / 2, sc = (s0 + s1) / 2, w = z1 - z0, l = s1 - s0;
    B.add(new THREE.BoxGeometry(w + 0.12, 0.06, 0.2), M.roofTrim, local(zc, s0, RT + 0.05));
    B.add(new THREE.BoxGeometry(w + 0.12, 0.06, 0.2), M.roofTrim, local(zc, s1, RT + 0.05));
    B.add(new THREE.BoxGeometry(0.06, l, 0.2), M.roofTrim, local(-z0, sc, RT + 0.05));
    B.add(new THREE.BoxGeometry(0.06, l, 0.2), M.roofTrim, local(-z1, sc, RT + 0.05));
    glass.add(new THREE.PlaneGeometry(w, l), M.skyGlass, local(zc, sc, RT + 0.1));
  }

  // ---------- north bay window (child) ----------
  {
    const o = OPEN.N[0];
    const x0 = o.h0 - 0.08, x1 = o.h1 + 0.08, zf = -HD - 0.78, v0 = o.v0 - 0.12, v1 = o.v1 + 0.1;
    B.box(x1 - x0 + 0.1, 0.16, -HD - zf + 0.05, M.plaster, (x0 + x1) / 2, v0 - 0.08, (zf - HD) / 2);
    B.box(x1 - x0 + 0.2, 0.14, -HD - zf + 0.12, M.roofTrim, (x0 + x1) / 2, v1 + 0.07, (zf - HD) / 2 - 0.03);
    // posts
    for (const x of [x0, x1]) B.box(0.07, v1 - v0, 0.07, M.alu, x, (v0 + v1) / 2, zf);
    for (const x of [x0, x1]) B.box(0.07, v1 - v0, 0.07, M.alu, x, (v0 + v1) / 2, -HD - 0.02);
    B.box(0.05, v1 - v0, 0.05, M.alu, 0, (v0 + v1) / 2, zf);
    for (const y of [v0 + 0.02, v1 - 0.02]) {
      B.box(x1 - x0, 0.05, 0.06, M.alu, (x0 + x1) / 2, y, zf);
      for (const x of [x0, x1]) B.box(0.06, 0.05, -HD - zf, M.alu, x, y, (zf - HD) / 2);
    }
    const gh = v1 - v0 - 0.08, gy = (v0 + v1) / 2;
    glass.add(new THREE.PlaneGeometry(x1 - x0, gh), M.glass, new THREE.Matrix4().makeRotationY(Math.PI).setPosition((x0 + x1) / 2, gy, zf));
    for (const [x, r] of [[x0, -Math.PI / 2], [x1, Math.PI / 2]])
      glass.add(new THREE.PlaneGeometry(-HD - zf, gh), M.glass, new THREE.Matrix4().makeRotationY(r).setPosition(x, gy, (zf - HD) / 2));
    const centre = new THREE.Vector3(0, gy, zf);
    out.windows.cloudroam = { side: 'N', centre, normal: new THREE.Vector3(0, 0, -1), w: x1 - x0, h: gh };
    addHit('cloudroam', centre, 'N', x1 - x0, gh, 1.4);
    // bay seat board inside the opening
    B.box(x1 - x0 - 0.1, 0.06, -HD - zf + T, M.oak, 0, v0 + 0.05, zf / 2 - HD / 2 + T / 2);
  }

  // ---------- south balcony with × railing ----------
  {
    const x0 = -1.5, x1 = 3.3, z0 = HD, z1 = HD + 1.15, y = F2 - 0.05;
    B.box(x1 - x0, 0.22, z1 - z0, M.plaster, (x0 + x1) / 2, y - 0.11, (z0 + z1) / 2);
    const top = y + 1.0, bot = y + 0.12;
    // rails on three sides
    const runs = [
      { a: [x0, z1], b: [x1, z1] },
      { a: [x0, z0 + 0.05], b: [x0, z1] },
      { a: [x1, z0 + 0.05], b: [x1, z1] },
    ];
    for (const r of runs) {
      const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx);
      for (const yy of [top, bot]) B.box(len + 0.08, 0.08, 0.09, M.oak, (r.a[0] + r.b[0]) / 2, yy, (r.a[1] + r.b[1]) / 2, ry);
      const n = Math.max(1, Math.round(len / 0.95));
      for (let i = 0; i <= n; i++) {
        const t = i / n, px = r.a[0] + dx * t, pz = r.a[1] + dz * t;
        B.box(0.09, top - bot + 0.08, 0.09, M.oak, px, (top + bot) / 2, pz);
        if (i < n) {
          const t2 = (i + 0.5) / n, cx = r.a[0] + dx * t2, cz = r.a[1] + dz * t2;
          const bw = len / n, bh = top - bot;
          const dl = Math.hypot(bw, bh), ang = Math.atan2(bh, bw);
          for (const s of [1, -1]) {
            const m = new THREE.Matrix4().compose(new THREE.Vector3(cx, (top + bot) / 2, cz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, s * ang, 'YXZ')), new THREE.Vector3(1, 1, 1));
            const g = new THREE.BoxGeometry(dl - 0.06, 0.06, 0.05); worldUV(g, dl, 0.06, 0.05);
            B.add(g, M.oak, m);
          }
        }
      }
    }
  }

  // ---------- oak slats in front of the west study window ----------
  {
    const xs = -HW - 0.16;
    for (let z = -1.55; z <= 3.85; z += 0.24) {
      B.box(0.06, 2.55, 0.09, M.oak, xs, 4.95, z);
    }
    B.box(0.1, 0.08, 5.5, M.oak, xs + 0.06, 6.2, 1.15);
    B.box(0.1, 0.08, 5.5, M.oak, xs + 0.06, 3.7, 1.15);
  }

  // ---------- entrance: steps, canopy, brass letters, lamp ----------
  {
    const dx0 = 0.95, dx1 = 3.9;
    B.box(dx1 - dx0, 0.2, 1.0, M.stone, (dx0 + dx1) / 2, 0.3, HD + 0.5);
    B.box(dx1 - dx0 + 0.3, 0.2, 1.4, M.stone, (dx0 + dx1) / 2, 0.1, HD + 0.7);
    // engraved slogan on the riser of the upper step
    const slogan = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.17),
      new THREE.MeshStandardMaterial({ map: textTexture('Indie Build × Quality'), roughness: 0.9 }));
    slogan.position.set((dx0 + dx1) / 2, 0.3, HD + 1.0 + 0.003);
    slogan.receiveShadow = true;
    root.add(slogan);
    // stepping stones south
    for (let i = 0; i < 5; i++) B.box(0.9, 0.06, 0.55, M.stone, 2.25 + (i % 2) * 0.25 - 0.1, 0.03, HD + 2.0 + i * 0.95, i * 0.07);
    // flat canopy over the door
    B.box(1.9, 0.12, 0.9, M.plaster, 2.1, 2.95, HD + 0.45);
    // brass IBXQ
    const letters = makeIBXQ(M.brass);
    letters.position.set(3.33, 1.72, HD + 0.005);
    letters.scale.setScalar(0.25);
    root.add(letters);
    out.ibxq = letters;
    // wall lamp above letters
    const lamp = new THREE.Group();
    lamp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.14, 16), M.blackMetal));
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), M.bulb);
    bulb.rotation.x = Math.PI / 2; bulb.position.y = -0.071;
    lamp.add(bulb);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.18), M.blackMetal);
    arm.position.set(0, 0.05, -0.09); lamp.add(arm);
    lamp.position.set(3.45, 2.35, HD + 0.2);
    root.add(lamp);
    out.lampSpot = lamp.position.clone();
  }

  // ---------- east deck ----------
  {
    for (let i = 0; i < 18; i++) {
      B.box(2.5, 0.05, 0.27, M.deck, HW + 1.27, 0.35, -4.3 + i * 0.3);
    }
    B.box(2.5, 0.3, 5.4, M.stoneDark, HW + 1.27, 0.17, -1.75);
  }

  // ---------- weathervane on the south ridge end ----------
  {
    const vz = HD + 0.05, vy = RIDGE + 0.2;
    B.add(new THREE.CylinderGeometry(0.018, 0.025, 1.1, 8), M.iron, new THREE.Matrix4().makeTranslation(0, vy + 0.55, vz));
    B.add(new THREE.SphereGeometry(0.055, 12, 8), M.iron, new THREE.Matrix4().makeTranslation(0, vy + 0.5, vz));
    for (const r of [0, Math.PI / 2]) B.add(new THREE.BoxGeometry(0.5, 0.012, 0.012), M.iron, new THREE.Matrix4().makeRotationY(r).setPosition(0, vy + 0.72, vz));
    const VB = new Batch();
    VB.add(new THREE.BoxGeometry(1.1, 0.018, 0.018), M.iron);
    VB.add(new THREE.ConeGeometry(0.06, 0.18, 4).scale(1, 1, 0.25), M.iron, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(0.62, 0, 0));
    for (const s of [1, -1]) VB.add(new THREE.BoxGeometry(0.26, 0.022, 0.014), M.iron, new THREE.Matrix4().makeRotationZ(s * Math.PI / 4).setPosition(-0.52, 0, 0));
    const vane = new THREE.Group();
    vane.position.set(0, vy + 1.05, vz);
    VB.build(vane);
    vane.children.forEach((c) => { c.matrixAutoUpdate = true; });
    root.add(vane);
    out.vane = vane;
  }

  // Interior side of the shell has no extra liner: the plaster reads as painted walls.
  const shellMeshes = B.build(root, { castShadow: true, receiveShadow: true });
  const glassMeshes = glass.build(root, { castShadow: false, receiveShadow: false });
  for (const g of glassMeshes) g.renderOrder = 2;
  out.shellMeshes = shellMeshes;
  return out;
}

export const DORMER = {
  z0: -0.75, z1: 1.35, xBack: 2.0, xFront: 3.4, eave: 8.35, ridge: 8.9,
  win: { hw: 0.72, v0: 7.3, v1: 8.18 },
};
export const SKY = { z0: -3.3, z1: -2.1, x0: 1.1, x1: 2.2 };

// ---------- brass letters ----------
function makeIBXQ(mat) {
  const shapes = [];
  let x = 0;
  const gap = 0.16;
  const rect = (x0, y0, x1, y1) => {
    const s = new THREE.Shape();
    s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
    return s;
  };
  // I with slab serifs
  shapes.push(rect(x + 0.16, 0, x + 0.34, 1));
  shapes.push(rect(x, 0, x + 0.5, 0.1));
  shapes.push(rect(x, 0.9, x + 0.5, 1));
  x += 0.5 + gap;
  // B
  {
    const s = new THREE.Shape();
    s.moveTo(x, 0); s.lineTo(x + 0.36, 0);
    s.absarc(x + 0.36, 0.265, 0.265, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(x + 0.34, 0.53);
    s.absarc(x + 0.34, 0.765, 0.235, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(x, 1); s.closePath();
    const h1 = new THREE.Path();
    h1.moveTo(x + 0.17, 0.1); h1.lineTo(x + 0.36, 0.1);
    h1.absarc(x + 0.36, 0.265, 0.165, -Math.PI / 2, Math.PI / 2, false);
    h1.lineTo(x + 0.17, 0.43); h1.closePath();
    const h2 = new THREE.Path();
    h2.moveTo(x + 0.17, 0.63); h2.lineTo(x + 0.34, 0.63);
    h2.absarc(x + 0.34, 0.765, 0.135, -Math.PI / 2, Math.PI / 2, false);
    h2.lineTo(x + 0.17, 0.9); h2.closePath();
    s.holes.push(h1, h2);
    shapes.push(s);
    x += 0.62 + gap;
  }
  // X: two bars
  {
    const w = 0.72, t = 0.17;
    const bar = (flip) => {
      const s = new THREE.Shape();
      const X = (u) => (flip ? x + w - u : x + u);
      s.moveTo(X(0), 0); s.lineTo(X(t), 0); s.lineTo(X(w), 1); s.lineTo(X(w - t), 1); s.closePath();
      return s;
    };
    shapes.push(bar(false), bar(true));
    x += w + gap;
  }
  // Q
  {
    const s = new THREE.Shape();
    s.absarc(x + 0.48, 0.5, 0.5, 0, Math.PI * 2, false);
    const h = new THREE.Path();
    h.absarc(x + 0.48, 0.5, 0.34, 0, Math.PI * 2, true);
    s.holes.push(h);
    shapes.push(s);
    const tail = new THREE.Shape();
    tail.moveTo(x + 0.55, 0.28); tail.lineTo(x + 0.7, 0.28); tail.lineTo(x + 1.02, -0.08); tail.lineTo(x + 0.87, -0.08); tail.closePath();
    shapes.push(tail);
    x += 1.02;
  }
  const g = new THREE.ExtrudeGeometry(shapes, { depth: 0.12, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 18 });
  g.translate(-x / 2, 0, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
