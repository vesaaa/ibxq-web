// The shell of house C: lime-plaster walls with real openings, a standing-seam gable
// roof (ridge runs north–south) with an east dormer and a west skylight, the north bay
// window, the south balcony with × railing, the oak slats on the west study window,
// the entrance with brass IBXQ letters, the engraved step and the arrow weathervane.
// Axes: +x east, +y up, +z south. Ground at y = 0.
import * as THREE from '../../../vendor/three.module.min.js';
import { Batch, TEX, worldUV, textTexture } from './util.js';

export const HW = 5, HD = 6.2, T = 0.25;        // half width (x), half depth (z), wall thickness
// The first version was 8 x 10 m and read tall and thin. The rooms were laid out for that
// footprint, so rooms.js still writes them in those coordinates and each room moves out
// with its own outside wall by the amount below (x, z).
export const ROOM_SHIFT = {
  vstv: [-1, 1.2], vitatome: [1, -1.2], vsterm: [-1, 0], cloudroam: [0, -1.2], homealtar: [0.8, 0],
  south: [0.45, 1.2], east: [1, 0],
};
export const F1 = 0.4, F2 = 3.4, F3 = 6.4;      // finished floor levels
export const EAVE = 6.7;
export const PITCH = THREE.MathUtils.degToRad(38);
export const TANP = Math.tan(PITCH);
export const RIDGE = EAVE + HW * TANP;           // roof underside at x = 0
export const roofY = (x) => EAVE + (HW - Math.abs(x)) * TANP;
const OVER = 0.45, GOVER = 0.35, RT = 0.16;     // eave overhang, gable overhang, roof thickness

// Window openings, by wall. u is the horizontal coordinate along the wall as seen from
// outside, v is height. Converted from world coordinates by sideU().
export const OPEN = {
  S: [
    { id: 'vstv', h0: -4.4, h1: 0.6, v0: 0.75, v1: 3.0, mull: [-2.73, -1.07] },
    { id: 'door', h0: 2.35, h1: 3.4, v0: F1, v1: 2.7, door: true },
    { id: 'balcony', h0: -1.2, h1: 3.9, v0: F2 + 0.05, v1: 6.0, mull: [0.075, 1.35, 2.625] },
  ],
  W: [
    { id: 'vsterm', h0: -1.1, h1: 3.4, v0: 4.35, v1: 5.75, mull: [0.4, 1.9] },
    { id: 'wc', h0: -4.8, h1: -3.8, v0: 1.3, v1: 2.6, frost: true },
    { id: 'hallW', h0: 0.55, h1: 1.65, v0: 1.25, v1: 2.6, blind: true },
  ],
  E: [
    { id: 'vitatome', h0: -5.1, h1: -0.5, v0: F1 + 0.02, v1: 2.85, mull: [-3.95, -2.8, -1.65] },
    { id: 'bed2', h0: -2.2, h1: -0.9, v0: 4.3, v1: 5.7, curtain: true, slats: true },
    { id: 'bed3', h0: 2.3, h1: 3.9, v0: 4.3, v1: 5.7, curtain: true, slats: true, mull: [3.1] },
    { id: 'hallE', h0: 1.6, h1: 2.7, v0: 1.25, v1: 2.6, blind: true },
  ],
  N: [
    { id: 'cloudroam', h0: -1.6, h1: 1.6, v0: F2 + 0.5, v1: 5.95, bay: true },
    { id: 'kitchen', h0: 1.9, h1: 4.0, v0: 1.5, v1: 2.55, mull: [2.95] },
    { id: 'utility', h0: -3.9, h1: -2.9, v0: 1.3, v1: 2.6, frost: true },
    { id: 'bedN', h0: -4.0, h1: -2.8, v0: 4.4, v1: 5.7, curtain: true },
    { id: 'bedN2', h0: 2.8, h1: 4.0, v0: 4.4, v1: 5.7, curtain: true },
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
  const UP = new THREE.Vector3(0, 1, 0);
  // round bar between two points (downpipes, lamp arms)
  const tube = (a, b, r, mat, seg = 8) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
    B.add(new THREE.CylinderGeometry(r, r, len, seg), mat,
      new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  };
  const P3 = (x, y, z) => new THREE.Vector3(x, y, z);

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
    // Stone base up to the living-room sill with a lighter capping course, broken where an
    // opening reaches the floor (door, dining slider).
    const L = side === 'S' || side === 'N' ? HW + 0.03 : HD + 0.03;
    const low = OPEN[side].filter((o) => o.v0 < 0.74).map((o) => {
      const a = sideU(side, o.h0), b = sideU(side, o.h1); return a < b ? [a, b] : [b, a];
    }).sort((p, q) => p[0] - q[0]);
    const segs = []; let x = -L;
    for (const [a, b] of low) { if (a > x) segs.push([x, a]); x = b; }
    if (x < L) segs.push([x, L]);
    for (const [a, b] of segs) {
      const w = b - a;
      const pg = new THREE.BoxGeometry(w, 0.7, 0.06); worldUV(pg, w, 0.7, 0.06);
      B.add(pg, M.stoneDark, sideMatrix(side).multiply(new THREE.Matrix4().makeTranslation((a + b) / 2, 0.35, T + 0.03)));
      const cg = new THREE.BoxGeometry(w + 0.02, 0.045, 0.1); worldUV(cg, w, 0.045, 0.1);
      B.add(cg, M.stone, sideMatrix(side).multiply(new THREE.Matrix4().makeTranslation((a + b) / 2, 0.722, T + 0.05)));
    }
  }

  // Timber-clad gable ends above the eave line: vertical cedar boards with shadow gaps over
  // a dark backing, and a metal flashing where they meet the render.
  for (const sz of [1, -1]) {
    const y0 = EAVE + 0.06, z = sz * (HD + 0.026);
    B.box(HW * 2 + 0.06, 0.06, 0.08, M.roofTrim, 0, y0 - 0.03, sz * (HD + 0.04));
    const tri = new THREE.Shape(); tri.moveTo(-HW, y0); tri.lineTo(HW, y0); tri.lineTo(0, RIDGE); tri.closePath();
    B.add(new THREE.ExtrudeGeometry(tri, { depth: 0.01, bevelEnabled: false }), M.roofTrim, new THREE.Matrix4().makeTranslation(0, 0, sz > 0 ? HD : -HD - 0.01));
    for (let x = -HW + 0.085; x < HW; x += 0.16) {
      // cut to the higher edge: the few centimetres above the soffit disappear inside the roof slab
      const h = Math.min(RIDGE, EAVE + (HW - Math.abs(x) + 0.074) * TANP + 0.02) - y0;
      if (h > 0.06) B.box(0.148, h, 0.028, M.cedar, x, y0 + h / 2, z);
    }
  }

  // chimney on the west slope: rendered stack, stone capping, metal cowl
  {
    const cx = -2.3, cz = -1.2, cw = 0.7, cd = 1.0, ct = RIDGE + 0.9;
    B.box(cw, ct - F3, cd, M.plaster, cx, (ct + F3) / 2, cz);
    B.box(cw + 0.14, 0.09, cd + 0.14, M.stone, cx, ct + 0.045, cz);
    B.box(cw - 0.22, 0.14, cd - 0.3, M.roofTrim, cx, ct + 0.16, cz);
    B.box(cw - 0.08, 0.03, cd - 0.14, M.roofTrim, cx, ct + 0.3, cz);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.03, 0.1, 0.03, M.roofTrim, cx + ax * (cw / 2 - 0.1), ct + 0.25, cz + az * (cd / 2 - 0.12));
    const top = (x) => roofY(Math.abs(x)) + RT / Math.cos(PITCH);        // roof surface
    B.box(cw + 0.1, top(cx + cw / 2) - top(cx - cw / 2) + 0.24, cd + 0.1, M.roofTrim, cx, (top(cx + cw / 2) + top(cx - cw / 2)) / 2 + 0.06, cz);   // flashing collar
  }

  // Windows: frames, sills, glass, reveal liners.
  const frameW = 0.07;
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
        // dark frame, oak slab of six vertical boards with shadow gaps, lever handle, threshold
        const dz = 0.1, fw = 0.055;
        B.add(new THREE.BoxGeometry(w, fw, 0.12), M.alu, at(cx, o.v1 - fw / 2, dz));
        for (const x of [a + fw / 2, b - fw / 2]) B.add(new THREE.BoxGeometry(fw, h, 0.12), M.alu, at(x, cy, dz));
        const sw = w - fw * 2 - 0.012, sh = h - fw - 0.02, sy = o.v0 + 0.012 + sh / 2, nb = 6;
        for (let i = 0; i < nb; i++) {
          const bw = sw / nb - 0.006;
          const dg = new THREE.BoxGeometry(bw, sh, 0.05); worldUV(dg, bw, sh, 0.05, true);
          B.add(dg, M.oakDoor, at(cx - sw / 2 + (i + 0.5) * sw / nb, sy, dz));
        }
        B.add(new THREE.BoxGeometry(sw, sh, 0.03), M.black, at(cx, sy, dz - 0.012));
        B.add(new THREE.BoxGeometry(w + 0.06, 0.03, 0.2), M.stone, at(cx, o.v0 + 0.005, 0.16));
        const hx = a + fw + 0.1, hy = o.v0 + 1.02;
        B.add(new THREE.BoxGeometry(0.036, 0.22, 0.008), M.blackMetal, at(hx, hy, dz + 0.03));
        B.add(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8).rotateX(Math.PI / 2), M.blackMetal, at(hx, hy + 0.05, dz + 0.055));
        B.add(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8).rotateZ(Math.PI / 2), M.blackMetal, at(hx + 0.05, hy + 0.05, dz + 0.078));
        B.add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 10).rotateX(Math.PI / 2), M.brass, at(hx, hy - 0.06, dz + 0.036));
        continue;
      }
      // The frame sits 11 cm back in the reveal: a deep outer frame, slimmer sashes just
      // inside it, mullions, and a folded metal sill that projects past the render.
      const fz = T * 0.5;
      const bar = (bw, bh, x, y, dep = 0.11, dz = 0) => B.add(new THREE.BoxGeometry(bw, bh, dep), M.alu, at(x, y, fz + dz));
      bar(w, frameW, cx, o.v0 + frameW / 2);
      bar(w, frameW, cx, o.v1 - frameW / 2);
      bar(frameW, h, a + frameW / 2, cy);
      bar(frameW, h, b - frameW / 2, cy);
      const cuts = [a + frameW, ...(o.mull || []).map((mh) => sideU(side, mh)).sort((p, q) => p - q), b - frameW];
      for (let i = 1; i < cuts.length - 1; i++) bar(0.06, h - frameW * 2, cuts[i], cy);
      for (let i = 0; i < cuts.length - 1; i++) {     // sash rails inside each light
        const x0 = cuts[i] + (i ? 0.03 : 0), x1 = cuts[i + 1] - (i < cuts.length - 2 ? 0.03 : 0), sw = 0.032;
        bar(x1 - x0, sw, (x0 + x1) / 2, o.v0 + frameW + sw / 2, 0.06, -0.015);
        bar(x1 - x0, sw, (x0 + x1) / 2, o.v1 - frameW - sw / 2, 0.06, -0.015);
        bar(sw, h - frameW * 2, x0 + sw / 2, cy, 0.06, -0.015);
        bar(sw, h - frameW * 2, x1 - sw / 2, cy, 0.06, -0.015);
      }
      // sill: sloped sheet from the frame to 6 cm past the wall face, with a drip edge
      const floorLevel = Math.abs(o.v0 - F1) < 0.1 || Math.abs(o.v0 - F2) < 0.1;
      const sd = T - fz + (floorLevel ? 0.02 : 0.06);
      B.add(new THREE.BoxGeometry(w + (floorLevel ? 0 : 0.08), 0.022, sd), M.alu, at(cx, o.v0 - 0.004, fz + sd / 2).multiply(new THREE.Matrix4().makeRotationX(0.07)));
      if (!floorLevel) B.add(new THREE.BoxGeometry(w + 0.08, 0.05, 0.012), M.alu, at(cx, o.v0 - 0.035, fz + sd - 0.004));
      // timber venetian blind behind the glass
      if (o.blind) for (let y = o.v0 + frameW + 0.04; y < o.v1 - frameW; y += 0.075) {
        const bg = new THREE.BoxGeometry(w - frameW * 2 - 0.02, 0.006, 0.05); worldUV(bg, w, 0.006, 0.05);
        B.add(bg, M.oak, at(cx, y, fz - 0.07).multiply(new THREE.Matrix4().makeRotationX(0.5)));
      }
      // oak slat screen in front of the window (the bedrooms on the east side)
      if (o.slats) {
        // evenly spaced fins from below the sill to above the head, carried on two rails
        // that stay hidden behind them
        const zs = T + 0.17, y0 = o.v0 - 0.32, y1 = o.v1 + 0.32, x0 = a - 0.34, x1 = b + 0.34;
        const n = Math.round((x1 - x0) / 0.17), st = (x1 - x0) / n;
        for (let i = 0; i <= n; i++) {
          const fg = new THREE.BoxGeometry(0.05, y1 - y0, 0.12); worldUV(fg, 0.05, y1 - y0, 0.12, true);
          B.add(fg, M.cedar, at(x0 + i * st, (y0 + y1) / 2, zs));
        }
        for (const y of [y0 + 0.12, y1 - 0.12]) B.add(new THREE.BoxGeometry(x1 - x0 - 0.02, 0.06, 0.06), M.roofTrim, at(cx, y, zs - 0.09));
      }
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
    const loc = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    // standing seams every 45 cm, interrupted at the dormer / skylight
    const cut = east ? { a: Math.min(X(DORMER.z0), X(DORMER.z1)) - 0.3, b: Math.max(X(DORMER.z0), X(DORMER.z1)) + 0.3, s0: (DORMER.xBack - 0.75) / Math.cos(PITCH), s1: sMax + 1 }
      : { a: Math.min(X(SKY.z0), X(SKY.z1)) - 0.08, b: Math.max(X(SKY.z0), X(SKY.z1)) + 0.08, s0: SKY.x0 / Math.cos(PITCH) - 0.1, s1: SKY.x1 / Math.cos(PITCH) + 0.1 };
    const n = Math.round((xb - xa) / 0.45), step = (xb - xa) / n;
    for (let i = 0; i <= n; i++) {
      const x = xa + i * step;
      const segs = x > cut.a && x < cut.b ? [[0.1, cut.s0], [cut.s1, sMax]] : [[0.1, sMax]];
      for (const [y0, y1] of segs) if (y1 - y0 > 0.05) B.add(new THREE.BoxGeometry(0.028, y1 - y0, 0.04), M.roofSeam, loc(x, (y0 + y1) / 2, RT + 0.018));
    }
    // fascia along the eave and bargeboards up the gables: the crisp dark edge of the roof
    B.add(new THREE.BoxGeometry(xb - xa + 0.06, 0.03, RT + 0.11), M.roofTrim, loc((xa + xb) / 2, sMax + 0.013, (RT + 0.11) / 2 - 0.08));
    for (const x of [xa - 0.014, xb + 0.014]) B.add(new THREE.BoxGeometry(0.03, sMax + 0.02, RT + 0.11), M.roofTrim, loc(x, sMax / 2, (RT + 0.11) / 2 - 0.08));
    // painted lining under the whole slab: the attic ceiling inside, the soffit outside
    B.add(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 1 }), M.soffit, loc(0, 0, -0.02));
  };
  roofSlab(true); roofSlab(false);
  // ridge cap
  B.box(0.3, 0.05, zr1 - zr0 + 0.04, M.roofTrim, 0, RIDGE + RT / Math.cos(PITCH) - 0.03, 0);
  B.box(0.07, 0.07, zr1 - zr0 + 0.04, M.roofTrim, 0, RIDGE + RT / Math.cos(PITCH) + 0.02, 0);
  // gutters + downpipes: half-round gutter on brackets, swan-neck at the top, clips on the
  // wall, a kicked-out shoe at the bottom
  for (const sx of [-1, 1]) {
    const gx = sx * (HW + OVER + 0.05), gy = EAVE - OVER * TANP - 0.02;
    const gg = new THREE.CylinderGeometry(0.07, 0.07, zr1 - zr0, 10, 1, true, sx > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI);
    B.add(gg, M.gutter, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(gx, gy, 0));
    for (const z of [zr0, zr1]) B.add(new THREE.CircleGeometry(0.07, 10, 0, Math.PI).rotateZ(Math.PI), M.gutter, new THREE.Matrix4().makeTranslation(gx, gy, z));
    for (let z = zr0 + 0.4; z < zr1; z += 1.2) B.box(0.16, 0.012, 0.03, M.roofTrim, gx - sx * 0.02, gy + 0.004, z);
    for (const sz of [-1, 1]) {
      const pz = sz * (HD - 0.32), wx = sx * (HW + 0.075), r = 0.04;
      tube(P3(gx, gy - 0.05, pz), P3(gx, gy - 0.2, pz), r, M.roofTrim);
      tube(P3(gx, gy - 0.18, pz), P3(wx, gy - 0.52, pz), r, M.roofTrim);
      tube(P3(wx, gy - 0.5, pz), P3(wx, 0.3, pz), r, M.roofTrim);
      tube(P3(wx, 0.33, pz), P3(wx + sx * 0.14, 0.12, pz), r, M.roofTrim);
      for (const y of [gy - 0.2, gy - 0.52, 0.33]) B.add(new THREE.SphereGeometry(r * 1.02, 8, 6), M.roofTrim, new THREE.Matrix4().makeTranslation(y > 1 && y > gy - 0.3 ? gx : wx, y, pz));
      for (const y of [1.3, 3.4, 5.4]) B.box(0.11, 0.035, 0.1, M.roofTrim, wx - sx * 0.01, y, pz);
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
    const x0 = -1.75, x1 = 4.6, z0 = HD, z1 = HD + 1.3, y = F2 - 0.05;
    B.box(x1 - x0, 0.22, z1 - z0, M.plaster, (x0 + x1) / 2, y - 0.11, (z0 + z1) / 2);
    B.box(x1 - x0 + 0.06, 0.035, z1 - z0 + 0.03, M.stone, (x0 + x1) / 2, y + 0.017, (z0 + z1) / 2 + 0.015);     // coping / drip edge
    for (let i = 0; i < 9; i++) B.box(x1 - x0 - 0.2, 0.025, 0.125, M.deck, (x0 + x1) / 2, y + 0.05, z0 + 0.1 + i * 0.135);     // deck boards
    const top = y + 1.02, bot = y + 0.17;
    // rails on three sides
    const runs = [
      { a: [x0, z1], b: [x1, z1] },
      { a: [x0, z0 + 0.05], b: [x0, z1] },
      { a: [x1, z0 + 0.05], b: [x1, z1] },
    ];
    for (const r of runs) {
      const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx);
      for (const yy of [top, bot]) B.box(len + 0.08, 0.07, 0.08, M.oak, (r.a[0] + r.b[0]) / 2, yy, (r.a[1] + r.b[1]) / 2, ry);
      B.box(len + 0.16, 0.035, 0.14, M.oak, (r.a[0] + r.b[0]) / 2, top + 0.052, (r.a[1] + r.b[1]) / 2, ry);     // handrail cap
      const n = Math.max(1, Math.round(len / 0.95));
      for (let i = 0; i <= n; i++) {
        const t = i / n, px = r.a[0] + dx * t, pz = r.a[1] + dz * t;
        B.box(0.09, top - y + 0.01, 0.09, M.oak, px, (top + y) / 2 + 0.03, pz);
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
    const dx0 = 1.55, dx1 = 4.6;
    B.box(dx1 - dx0, 0.2, 1.0, M.stone, (dx0 + dx1) / 2, 0.3, HD + 0.5);
    B.box(dx1 - dx0 + 0.3, 0.2, 1.4, M.stone, (dx0 + dx1) / 2, 0.1, HD + 0.7);
    // engraved slogan on the riser of the upper step
    const slogan = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.17),
      new THREE.MeshStandardMaterial({ map: textTexture('Indie Build × Quality'), roughness: 0.9, transparent: true, depthWrite: false }));
    slogan.position.set((dx0 + dx1) / 2, 0.3, HD + 1.0 + 0.003);
    slogan.receiveShadow = true;
    root.add(slogan);
    // stepping stones south
    for (let i = 0; i < 5; i++) B.box(0.9, 0.06, 0.55, M.stone, 2.87 + (i % 2) * 0.25 - 0.1, 0.03, HD + 2.0 + i * 0.95, i * 0.07);
    // the balcony slab is the porch roof: a recessed downlight in its soffit over the door
    {
      const dl = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), M.bulb);
      dl.rotation.x = Math.PI / 2; dl.position.set(2.87, F2 - 0.275, HD + 0.6); root.add(dl);
      B.add(new THREE.RingGeometry(0.06, 0.085, 16).rotateX(Math.PI / 2), M.blackMetal, new THREE.Matrix4().makeTranslation(2.87, F2 - 0.274, HD + 0.6));
    }
    // brass IBXQ
    const letters = makeIBXQ(M.brass);
    letters.position.set(4.08, 1.72, HD + 0.005);
    letters.scale.setScalar(0.25);
    root.add(letters);
    out.ibxq = letters;
    // gooseneck wall lamp above the letters
    {
      const lx = 4.08, ly = 2.52, lz = HD;
      B.add(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 16).rotateX(Math.PI / 2), M.blackMetal, new THREE.Matrix4().makeTranslation(lx, ly, lz + 0.008));
      const curve = new THREE.CatmullRomCurve3([P3(lx, ly, lz), P3(lx, ly + 0.07, lz + 0.12), P3(lx, ly + 0.1, lz + 0.24), P3(lx, ly + 0.03, lz + 0.31), P3(lx, ly - 0.03, lz + 0.31)]);
      B.add(new THREE.TubeGeometry(curve, 14, 0.011, 6, false), M.blackMetal);
      const sy = ly - 0.085;
      B.add(new THREE.CylinderGeometry(0.03, 0.125, 0.11, 20, 1, true), M.lampShade, new THREE.Matrix4().makeTranslation(lx, sy, lz + 0.31));
      B.add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), M.blackMetal, new THREE.Matrix4().makeTranslation(lx, sy + 0.06, lz + 0.31));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), M.bulb);
      bulb.position.set(lx, sy - 0.02, lz + 0.31); root.add(bulb);
      out.lampSpot = new THREE.Vector3(lx, sy - 0.08, lz + 0.34);
    }
  }

  // entrance details: light strips under the step nosings, door mat, two planted pots
  {
    const dx0 = 1.55, dx1 = 4.6, cx = (dx0 + dx1) / 2;
    B.box(dx1 - dx0 - 0.3, 0.016, 0.02, M.bulb, cx, 0.392, HD + 1.012);
    B.box(dx1 - dx0, 0.016, 0.02, M.bulb, cx, 0.192, HD + 1.412);
    B.box(0.9, 0.016, 0.5, M.rug, 2.875, 0.408, HD + 0.42);
    B.add(new THREE.CylinderGeometry(0.27, 0.19, 0.5, 20), M.ceramicDark, new THREE.Matrix4().makeTranslation(4.22, 0.65, HD + 0.5));
    B.add(new THREE.CylinderGeometry(0.2, 0.15, 0.38, 18), M.terracotta, new THREE.Matrix4().makeTranslation(1.93, 0.59, HD + 0.48));
    // planters hung outside the balcony rail
    for (const x of PLANTERS.balcony) B.box(1.3, 0.2, 0.24, M.cedar, x, F2 + 0.57, HD + 1.47);
  }

  // ---------- east terrace: deck, cedar pergola, outdoor seating ----------
  {
    const x0 = HW + 0.02, w = 3.6, xc = x0 + w / 2, z0 = -5.9, z1 = 0.3, zc = (z0 + z1) / 2, top = 0.375;
    for (let i = 0; i < 21; i++) B.box(w, 0.05, 0.27, M.deck, xc, 0.35, z0 + 0.15 + i * 0.295);
    B.box(w, 0.3, z1 - z0, M.stoneDark, xc, 0.17, zc);
    B.box(w + 0.5, 0.14, 0.5, M.stone, xc, 0.07, z1 + 0.25);          // a step down to the garden
    // pergola: posts, outer beam, wall ledger, rafters
    const px = x0 + w - 0.15, by = 3.02;
    // two posts only: the camera flies in through the middle of the terrace on its way to the dining window
    for (const z of [z0 + 0.15, z1 - 0.15]) B.box(0.15, by - top, 0.15, M.cedar, px, (by + top) / 2, z);
    B.box(0.12, 0.26, z1 - z0 + 0.5, M.cedar, px, by + 0.1, zc);
    B.box(0.06, 0.2, z1 - z0 + 0.5, M.cedar, HW + 0.03, by + 0.1, zc);
    for (let z = z0 - 0.1; z <= z1 + 0.11; z += 0.515) B.box(w + 0.45, 0.16, 0.055, M.cedar, xc + 0.1, by + 0.28, z);
    // sofa at the north end, facing south
    const sz = z0 + 0.62;
    B.box(2.2, 0.22, 0.84, M.cedar, xc, top + 0.19, sz);
    for (const dx of [-0.53, 0.53]) {
      B.box(1.02, 0.15, 0.74, M.fabricCream, xc + dx, top + 0.375, sz + 0.03);
      B.box(1.0, 0.42, 0.17, M.fabricCream, xc + dx, top + 0.62, sz - 0.3, 0, -0.16);
    }
    B.box(2.2, 0.62, 0.08, M.cedar, xc, top + 0.5, sz - 0.42);
    for (const dx of [-1.06, 1.06]) B.box(0.09, 0.46, 0.84, M.cedar, xc + dx, top + 0.43, sz);
    // two armchairs facing it, a low table with a lantern between
    for (const dx of [-0.75, 0.75]) {
      const cz = sz + 2.5, cxx = xc + dx;
      B.box(0.78, 0.22, 0.78, M.cedar, cxx, top + 0.19, cz, dx * 0.16);
      B.box(0.68, 0.14, 0.66, M.fabricCream, cxx, top + 0.37, cz - 0.02, dx * 0.16);
      B.box(0.78, 0.56, 0.08, M.cedar, cxx + dx * 0.07, top + 0.5, cz + 0.37, dx * 0.16);
      B.box(0.64, 0.36, 0.14, M.fabricCream, cxx + dx * 0.05, top + 0.6, cz + 0.27, dx * 0.16, 0.14);
    }
    const tz = sz + 1.25;
    B.box(1.0, 0.045, 0.58, M.cedar, xc, top + 0.36, tz);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.05, 0.34, 0.05, M.cedar, xc + ax * 0.43, top + 0.17, tz + az * 0.22);
    B.box(0.15, 0.02, 0.15, M.blackMetal, xc + 0.2, top + 0.392, tz);
    B.box(0.15, 0.02, 0.15, M.blackMetal, xc + 0.2, top + 0.63, tz);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.012, 0.23, 0.012, M.blackMetal, xc + 0.2 + ax * 0.066, top + 0.51, tz + az * 0.066);
    const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.15, 10), M.paperLantern);
    lan.position.set(xc + 0.2, top + 0.49, tz); root.add(lan);
    out.lantern = new THREE.Vector3(xc + 0.2, top + 0.52, tz);
    // pots at the garden corners of the deck
    for (const z of PLANTERS.deck) B.add(new THREE.CylinderGeometry(0.26, 0.19, 0.46, 18), M.ceramicDark, new THREE.Matrix4().makeTranslation(px - 0.25, top + 0.23, z));
  }

  // ---------- light on the walls ----------
  // Small downlights under the eaves and a few ground spots, each with a soft additive wash
  // on the wall. No real lights: one merged mesh, one draw call.
  {
    const WB = new Batch();
    // plane whose glow is brightest at one edge (top for downlights, bottom for uplights)
    const wash = (w, h, down, m) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, down ? uv.getY(i) * 0.5 : 0.5 + uv.getY(i) * 0.5);
      WB.add(g, M.wash, m);
    };
    for (const sx of [-1, 1]) for (const z of [-5, -2.5, 0, 2.5, 5]) {
      const x = sx * (HW + 0.2), y = EAVE - 0.2 * TANP - 0.05;
      B.box(0.09, 0.02, 0.09, M.bulb, x, y, z, 0, 0, -sx * PITCH);
      wash(2.0, 3.6, true, new THREE.Matrix4().makeRotationY(sx * Math.PI / 2).setPosition(sx * (HW + 0.2 * 0 + 0.045), y - 1.8, z));
    }
    const up = (x, z, ry, w, h) => {
      B.box(0.11, 0.07, 0.11, M.blackMetal, x, 0.035, z);
      B.box(0.07, 0.01, 0.07, M.bulb, x, 0.075, z);
      wash(w, h, false, new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0.25 + h / 2, z + (ry ? 0.19 : -0.19)));
    };
    up(1.47, HD + 0.3, 0, 1.7, 2.9);                    // between the living-room window and the door
    for (const x of [-1.9, 0.9]) up(x, -HD - 0.3, Math.PI, 1.8, 3.0);
    wash(6.4, 3.6, false, new THREE.Matrix4().makeTranslation(1.4, EAVE + 1.7, HD + 0.06));           // gable above the balcony
    wash(5.2, 3.2, false, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, EAVE + 1.5, -HD - 0.06));
    const wm = WB.build(root, { castShadow: false, receiveShadow: false });
    for (const m of wm) m.renderOrder = 3;
    out.washes = wm;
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

// The dormer keeps its heights; its front and back follow the roof plane (the front wall
// stands where the roof is 0.5 m above the eave, the dormer eave meets the roof at xBack).
export const DORMER = {
  z0: -0.75, z1: 1.35, xBack: HW - (8.378 - EAVE) / TANP, xFront: HW - 0.5 / TANP, eave: 8.35, ridge: 8.9,
  win: { hw: 0.72, v0: 7.3, v1: 8.18 },
};
export const SKY = { z0: -3.3, z1: -2.1, x0: 1.1, x1: 2.2 };
// where the planted boxes and pots are; yard.js puts the plants and flowers in them
export const PLANTERS = { balcony: [-0.75, 1.43, 3.6], deck: [-5.6, 0.0] };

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
