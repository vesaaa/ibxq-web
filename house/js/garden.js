// The garden: what turns the plot from a lawn with a house on it into a place someone tends.
// A walled plot with a gate and a paved path, clipped hedges, mulched beds, a few trees, a
// still pool, and the things a family leaves outside: a swing, vegetable boxes, a fire bowl
// with chairs, a bench, a shed. No animals.
//
// Cost (see README): everything static goes into one Batch (one draw call per material),
// leaf cards and grass tufts are one InstancedMesh each, and only the swing moves.
import * as THREE from '../../vendor/three.module.min.js';
import { rng, TEX, Batch, ASSET } from './util.js';
import { HW, HD } from './house.js';

// plot boundary and the gate in the south wall (in line with the front door)
export const PLOT = { x0: -13.5, x1: 15, z0: -12.5, z1: 17.5, gate: 2.87, gateW: 2.6 };

function birchBark() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), R = rng(5);
  x.fillStyle = '#e9e6de'; x.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 46; i++) {
    const y = R() * 128, w = 4 + R() * 22, h = 0.6 + R() * 1.8;
    x.fillStyle = `rgba(${40 + R() * 30 | 0},${36 + R() * 26 | 0},${32 + R() * 20 | 0},${0.35 + R() * 0.5})`;
    x.fillRect(R() * 64, y, w, h);
  }
  for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(38,34,30,0.8)'; x.beginPath(); x.ellipse(R() * 64, R() * 128, 3 + R() * 3, 1.5 + R() * 2, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// One clump of ornamental grass: blades that rise and arch outward. Normals point mostly up
// so the clump is lit evenly, like the plant cards.
function tuftGeometry(R, blades) {
  const pos = [], nor = [], uv = [];
  for (let j = 0; j < blades; j++) {
    const a = R() * 6.283, lean = 0.2 + R() * 0.6, h = 0.55 + R() * 0.45, w = 0.03 + R() * 0.02;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const pt = (k) => { const o = lean * k * k * 0.9 + 0.05 * k; return [dx * o, h * (k - 0.25 * k * k * lean), dz * o]; };
    const N = 3;
    for (let i = 0; i < N; i++) {
      const k0 = i / N, k1 = (i + 1) / N, p0 = pt(k0), p1 = pt(k1);
      const w0 = w * (1 - k0 * 0.8), w1 = i === N - 1 ? 0.002 : w * (1 - k1 * 0.8);
      const q = [[p0[0] - px * w0, p0[1], p0[2] - pz * w0], [p0[0] + px * w0, p0[1], p0[2] + pz * w0], [p1[0] + px * w1, p1[1], p1[2] + pz * w1], [p1[0] - px * w1, p1[1], p1[2] - pz * w1]];
      for (const v of [0, 1, 2, 0, 2, 3]) { pos.push(...q[v]); nor.push(dx * 0.4, 0.92, dz * 0.4); uv.push(v === 1 || v === 2 ? 1 : 0, v >= 2 ? k1 : k0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function buildGarden({ root, M, low, photo, addSway, lampLift, pave, glowPool, onTime, spot, bloom, twoTone }) {
  const R = rng(23);
  const B = new Batch();
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const mat = {
    hedge: S({ map: TEX.hedge, roughness: 0.92, color: 0x66735c }),
    mulch: S({ map: TEX.gravel, bumpMap: TEX.gravel, bumpScale: 3, roughness: 1, color: 0x5d4737 }),
    asphalt: S({ map: TEX.gravel, roughness: 0.95, color: 0x54575d }),
    water: S({ color: 0x0d1d26, roughness: 0.05, metalness: 0, envMapIntensity: 1.5 }),
    birch: S({ map: birchBark(), roughness: 0.85 }),
    bark: S({ color: 0x4a3c32, roughness: 0.9 }),
    rope: S({ color: 0xb9a888, roughness: 1 }),
    lantern: new THREE.MeshBasicMaterial({ color: 0xffdfae, toneMapped: false }),
    ember: new THREE.MeshBasicMaterial({ color: 0xff8a3a, toneMapped: false }),
  };
  mat.hedge.envMapIntensity = 0.3; mat.mulch.envMapIntensity = 0.2;
  const { x0, x1, z0, z1, gate, gateW } = PLOT;
  const T4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
  // a box placed in the frame of `base` (used for the gate leaves, chairs, swing, shed)
  const part = (base, w, h, d, m, x, y, z, ry = 0, rx = 0, rz = 0) => B.add(new THREE.BoxGeometry(w, h, d), m, base.clone().multiply(T4(x, y, z, ry, rx, rz)));

  // ---------- boundary: low stone wall all round, piers and an open gate to the south ----------
  const wall = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), ry = -Math.atan2(bz - az, bx - ax), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    B.box(len + 0.4, 0.85, 0.4, M.stoneDark, cx, 0.425, cz, ry);
    B.box(len + 0.5, 0.08, 0.5, M.stone, cx, 0.89, cz, ry);
  };
  const gl = gate - gateW / 2, gr = gate + gateW / 2;
  wall(x0, z1, x0, z0); wall(x0, z0, x1, z0); wall(x1, z0, x1, z1);
  wall(x0, z1, gl - 0.45, z1); wall(gr + 0.45, z1, x1, z1);
  const lanterns = [];
  for (const px of [gl - 0.25, gr + 0.25]) {
    B.box(0.55, 1.55, 0.55, M.stoneDark, px, 0.775, z1);
    B.box(0.68, 0.09, 0.68, M.stone, px, 1.595, z1);
    // lantern on the pier: four bars, a cap, a lit core
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(0.016, 0.24, 0.016, M.blackMetal, px + ax * 0.085, 1.76, z1 + az * 0.085);
    B.box(0.23, 0.03, 0.23, M.blackMetal, px, 1.895, z1);
    B.box(0.14, 0.2, 0.14, mat.lantern, px, 1.75, z1);
    lanterns.push([px, z1]);
  }
  // gate leaves, swung open into the garden
  for (const s of [-1, 1]) {
    const hinge = T4(gate + s * (gateW / 2), 0, z1 - 0.1, s * 1.25);
    const L = gateW / 2 - 0.04;
    part(hinge, L, 0.05, 0.035, M.blackMetal, -s * L / 2, 1.18, 0); part(hinge, L, 0.05, 0.035, M.blackMetal, -s * L / 2, 0.16, 0);
    for (const k of [0.02, 0.98]) part(hinge, 0.045, 1.2, 0.045, M.blackMetal, -s * L * k, 0.66, 0);
    for (let i = 1; i < 8; i++) part(hinge, 0.018, 1.02, 0.018, M.blackMetal, -s * L * i / 8, 0.67, 0);
  }
  // the lane outside the gate
  B.box(90, 0.02, 4.4, mat.asphalt, 0, 0.0, z1 + 3.3);
  B.box(90, 0.05, 0.14, M.stone, 0, 0.02, z1 + 1.05);
  B.box(gateW + 0.2, 0.02, 1.2, M.stoneDark, gate, 0.004, z1 + 0.5);
  // letter box by the gate
  B.box(0.07, 1.0, 0.07, M.blackMetal, gr + 1.0, 0.5, z1 + 0.42);
  B.box(0.34, 0.24, 0.2, M.blackMetal, gr + 1.0, 1.1, z1 + 0.42);
  B.box(0.24, 0.02, 0.006, M.brass, gr + 1.0, 1.14, z1 + 0.523);

  // ---------- hedges: tall along the back (west, north), low along the front and the east ----------
  const hedge = (ax, az, bx, bz, h, w = 0.7) => B.box(Math.abs(bx - ax) + (ax === bx ? w : 0), h, Math.abs(bz - az) + (az === bz ? w : 0), mat.hedge, (ax + bx) / 2, h / 2, (az + bz) / 2);
  hedge(x0 + 0.75, z0 + 0.4, x0 + 0.75, z1 - 0.4, 1.7);
  hedge(x0 + 1.1, z0 + 0.75, x1 - 0.4, z0 + 0.75, 1.7);
  hedge(x1 - 0.75, z0 + 1.1, x1 - 0.75, z1 - 0.4, 0.95, 0.6);
  hedge(x0 + 1.1, z1 - 0.75, gl - 0.85, z1 - 0.75, 0.95, 0.6); hedge(gr + 0.85, z1 - 0.75, x1 - 1.05, z1 - 0.75, 0.95, 0.6);

  const ball = (x, z, r) => {
    const g = new THREE.SphereGeometry(r, 14, 9), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.283, uv.getY(i) * r * 3.14);
    B.add(g, mat.hedge, T4(x, r * 0.9, z));
  };

  // ---------- front path: stone flags from the gate to the stepping stones ----------
  const pz0 = 12.75, pz1 = z1 - 0.2, rows = 6, slabD = (pz1 - pz0) / rows;
  pave(gate - 1.2, gate + 1.2, pz0 - 0.15, z1 + 0.1);
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) B.box(1.04, 0.05, slabD - 0.05, M.stone, gate + s * 0.545, 0.03, pz0 + (i + 0.5) * slabD);
  for (const s of [-1, 1]) {
    hedge(gate + s * 1.5, pz0, gate + s * 1.5, pz1 - 0.9, 0.5, 0.42);                                   // box edging
    for (let z = pz0 + 0.4; z < pz1 - 1.0; z += 0.95) spot(gate + s * 2.15, z, 0.3, 0, 3);               // lavender behind it
    B.box(0.75, 0.035, pz1 - 0.9 - pz0, mat.mulch, gate + s * 2.12, 0.012, (pz0 + pz1 - 0.9) / 2);
    // a clipped ball at each end of the edging
    ball(gate + s * 1.5, pz0 - 0.35, 0.42); ball(gate + s * 1.5, pz1 - 0.5, 0.42);
  }

  // ---------- mulched beds under the planting ----------
  const bed = (ax, bx, az, bz) => B.box(bx - ax, 0.04, bz - az, mat.mulch, (ax + bx) / 2, 0.014, (az + bz) / 2);
  bed(-HW - 1.42, -HW - 0.32, -6.0, 6.0);                 // west side of the house
  bed(-HW - 0.1, 1.2, HD + 0.12, HD + 1.5);               // south, under the living-room window
  bed(HW + 0.3, HW + 1.35, 0.45, HD + 0.2);               // east, south of the terrace
  bed(-4.2, -1.95, -HD - 1.45, -HD - 0.3); bed(1.95, 4.95, -HD - 1.45, -HD - 0.3);     // north, either side of the bay
  // the maple's bed: an island with the boulder, grasses and clipped balls
  const tufts = [];
  const tuft = (x, z, s = 1) => tufts.push([x, z, s]);
  {
    const g = new THREE.CircleGeometry(1, 30).rotateX(-Math.PI / 2).scale(3.3, 1, 2.9);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.6, uv.getY(i) * 5.8);
    B.add(g, mat.mulch, T4(-8.5, 0.016, 7.7));
    for (const [x, z, r] of [[-10.3, 9.3, 0.5], [-6.6, 6.4, 0.38], [-9.9, 5.9, 0.42]]) ball(x, z, r);
    for (const [x, z, s] of [[-7.9, 9.6, 1.1], [-9.2, 9.9, 0.9], [-6.2, 7.9, 1.0], [-10.6, 7.6, 1.2], [-8.9, 5.5, 0.9], [-7.2, 5.6, 0.8]]) tuft(x, z, s);
  }
  // bench by the maple, facing the house
  {
    const b = T4(-11.2, 0, 5.2, Math.PI / 2 - 0.35);
    for (let i = 0; i < 4; i++) part(b, 1.5, 0.03, 0.09, M.cedar, 0, 0.45, -0.17 + i * 0.11);
    for (let i = 0; i < 3; i++) part(b, 1.5, 0.09, 0.03, M.cedar, 0, 0.62 + i * 0.12, -0.25 - i * 0.025, 0, -0.2);
    for (const s of [-1, 1]) { part(b, 0.04, 0.45, 0.4, M.blackMetal, s * 0.66, 0.225, 0); part(b, 0.04, 0.5, 0.04, M.blackMetal, s * 0.66, 0.68, -0.26, 0, -0.2); }
  }

  // ---------- north border: flowers and grasses in front of the tall hedge ----------
  bed(-8.0, 9.2, z0 + 1.15, z0 + 2.55);
  for (let x = -7.4, i = 0; x < 9; x += 1.15, i++) {
    if (i % 4 === 3) tuft(x, z0 + 1.9, 1.15);
    else spot(x, z0 + 1.75 + (i % 2) * 0.35, 0.36 + R() * 0.18, 0, 1 + (i % 3));
  }

  // ---------- vegetable boxes (north lawn) ----------
  for (const cx of [2.4, 4.75, 7.1]) {
    const cz = -9.6, w = 1.9, d = 0.95, h = 0.34;
    for (const s of [-1, 1]) { B.box(w, h, 0.045, M.cedar, cx, h / 2, cz + s * d / 2); B.box(0.045, h, d, M.cedar, cx + s * w / 2, h / 2, cz); }
    B.box(w - 0.06, 0.03, d - 0.06, mat.mulch, cx, h - 0.05, cz);
    for (let i = 0; i < 5; i++) spot(cx - 0.72 + i * 0.36, cz + (i % 2 ? 0.16 : -0.16), 0.19, h - 0.06, 0);
  }
  B.add(new THREE.CylinderGeometry(0.1, 0.085, 0.2, 12), M.aluLight, T4(8.5, 0.1, -9.0));          // watering can
  B.add(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), M.aluLight, T4(8.66, 0.17, -9.0, 0, 0, -0.9));

  // ---------- swing and a ball (north lawn, below the child's window) ----------
  const swing = new THREE.Group();
  {
    const cx = -3.3, cz = -10.0, hgt = 2.25, span = 2.3;
    for (const s of [-1, 1]) for (const t of [-1, 1]) B.box(0.09, hgt + 0.12, 0.09, M.cedar, cx + s * span / 2, hgt / 2, cz + t * 0.4, 0, -t * 0.35);
    B.box(span + 0.3, 0.1, 0.1, M.cedar, cx, hgt, cz);
    swing.position.set(cx, hgt - 0.05, cz);
    const SB = new Batch();
    for (const s of [-1, 1]) SB.box(0.016, 1.62, 0.016, mat.rope, s * 0.24, -0.81, 0);
    SB.box(0.56, 0.035, 0.19, M.cedar, 0, -1.63, 0);
    SB.build(swing, { castShadow: true });
    swing.rotation.x = 0.08;
    root.add(swing);
    B.add(new THREE.SphereGeometry(0.11, 14, 10), M.ceramic, T4(-1.4, 0.11, -8.9));
  }

  // ---------- fire bowl and chairs on a gravel circle (west lawn) ----------
  const fire = new THREE.Vector3(-10.0, 0.42, -2.3);
  {
    const g = new THREE.CircleGeometry(2.0, 32).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 4);
    pave.add(g, T4(fire.x, 0.008, fire.z));
    for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; B.box(0.6, 0.07, 0.13, M.stone, fire.x + Math.cos(a) * 2.03, 0.03, fire.z + Math.sin(a) * 2.03, -a + Math.PI / 2); }
    B.add(new THREE.CylinderGeometry(0.5, 0.3, 0.22, 18, 1, true), M.iron, T4(fire.x, 0.33, fire.z));
    B.add(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 18), M.iron, T4(fire.x, 0.23, fire.z));
    for (let i = 0; i < 3; i++) B.box(0.035, 0.24, 0.035, M.iron, fire.x + Math.cos(i * 2.094) * 0.24, 0.12, fire.z + Math.sin(i * 2.094) * 0.24);
    const em = new THREE.Mesh(new THREE.CircleGeometry(0.4, 18).rotateX(-Math.PI / 2), mat.ember); em.position.set(fire.x, 0.4, fire.z); root.add(em);
    for (let i = 0; i < 3; i++) B.add(new THREE.CylinderGeometry(0.045, 0.05, 0.5, 6), mat.bark, T4(fire.x + (i - 1) * 0.1, 0.41, fire.z + (i % 2) * 0.06, i * 1.1, 0, Math.PI / 2 - 0.15));
    // three low timber chairs facing the fire
    for (const a of [0.5, 2.5, 4.4]) {
      const c = T4(fire.x + Math.cos(a) * 1.35, 0, fire.z + Math.sin(a) * 1.35, -a - Math.PI / 2);
      part(c, 0.56, 0.035, 0.52, M.cedar, 0, 0.33, 0.02, 0, 0.14);
      part(c, 0.56, 0.72, 0.035, M.cedar, 0, 0.62, -0.3, 0, -0.32);
      for (const s of [-1, 1]) { part(c, 0.09, 0.03, 0.62, M.cedar, s * 0.32, 0.52, -0.02); part(c, 0.05, 0.52, 0.05, M.cedar, s * 0.32, 0.26, 0.24); part(c, 0.05, 0.4, 0.05, M.cedar, s * 0.3, 0.2, -0.24); }
    }
    for (const [x, z] of [[-7.15, -2.3], [-7.75, -2.42]]) B.add(new THREE.CylinderGeometry(0.27, 0.27, 0.045, 14), M.stone, T4(x, 0.022, z));
    tuft(-11.9, -3.7, 1.2); tuft(-12.0, -1.0, 1.0); tuft(-8.4, -4.2, 0.9);
  }

  // ---------- still pool (east lawn, beside the terrace) ----------
  {
    const ax = 10.5, bx = 12.5, az = -5.7, bz = -0.5, k = 0.26;
    B.box(bx - ax + 2 * k, 0.12, k, M.stone, (ax + bx) / 2, 0.06, az - k / 2); B.box(bx - ax + 2 * k, 0.12, k, M.stone, (ax + bx) / 2, 0.06, bz + k / 2);
    B.box(k, 0.12, bz - az, M.stone, ax - k / 2, 0.06, (az + bz) / 2); B.box(k, 0.12, bz - az, M.stone, bx + k / 2, 0.06, (az + bz) / 2);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(bx - ax, bz - az).rotateX(-Math.PI / 2), mat.water);
    w.position.set((ax + bx) / 2, 0.075, (az + bz) / 2); root.add(w);
    for (const [x, z] of [[9.95, -1.7], [9.95, -2.5]]) B.box(0.62, 0.045, 0.62, M.stone, x, 0.022, z);       // from the terrace
    bed(bx + k + 0.05, bx + k + 0.95, az, bz);
    for (let z = az + 0.4; z < bz; z += 0.85) tuft(bx + k + 0.5, z, 0.95 + R() * 0.3);
    tuft(ax - 0.5, az - 0.6, 1.0); tuft(bx + 0.3, bz + 0.7, 1.1);
  }

  // ---------- round bed with a stone urn (south-east lawn) ----------
  {
    const cx = 9.6, cz = 12.2;
    const g = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(1.7, 1, 1.7);
    { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.4, uv.getY(i) * 3.4); }
    B.add(g, mat.mulch, T4(cx, 0.016, cz));
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; B.box(0.58, 0.07, 0.1, M.stone, cx + Math.cos(a) * 1.72, 0.03, cz + Math.sin(a) * 1.72, -a + Math.PI / 2); }
    B.box(0.5, 0.5, 0.5, M.stone, cx, 0.25, cz); B.box(0.6, 0.06, 0.6, M.stone, cx, 0.53, cz);
    const pts = [[0.14, 0], [0.2, 0.05], [0.3, 0.22], [0.36, 0.36], [0.33, 0.4], [0.3, 0.38]].map(([r, y]) => new THREE.Vector2(r, y));
    B.add(new THREE.LatheGeometry(pts, 16), M.stone, T4(cx, 0.56, cz));
    spot(cx, cz, 0.34, 0.94, 1);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + 0.3; spot(cx + Math.cos(a) * 1.05, cz + Math.sin(a) * 1.05, 0.3, 0, i % 2 ? 3 : 2); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 1.1; tuft(cx + Math.cos(a) * 0.55, cz + Math.sin(a) * 0.55, 0.7); }
  }

  // ---------- garden shed (north-east corner) ----------
  {
    const s = T4(12.4, 0, -10.3, -Math.PI / 2);
    const w = 2.5, d = 1.9, h = 2.05;
    part(s, w, h, d, M.cedar, 0, h / 2, 0);
    part(s, w + 0.3, 0.07, d + 0.4, M.roofTrim, 0, h + 0.1, 0.05, 0, 0.09);
    part(s, 0.8, 1.75, 0.04, M.oakDoor, -0.55, 0.9, d / 2 + 0.01);
    part(s, 0.03, 0.12, 0.03, M.blackMetal, -0.25, 0.95, d / 2 + 0.045);
    part(s, 0.7, 0.55, 0.03, M.skyGlass, 0.6, 1.35, d / 2 + 0.01);
    part(s, 0.78, 0.045, 0.06, M.blackMetal, 0.6, 1.05, d / 2 + 0.02);
    part(s, w + 0.1, 0.06, d + 0.1, M.stoneDark, 0, 0.03, 0);
  }

  // ---------- trees ----------
  // Green leaf cards for every tree but the maple: one instanced mesh.
  const cards = [];
  const leafCard = (p, size, v) => cards.push([p, size, v]);
  // birches in the north-west corner: slim white trunks, light hanging crowns
  for (const [x, z, h] of [[-10.7, -9.6, 7.2], [-11.7, -8.0, 6.4], [-9.3, -10.6, 6.7]]) {
    const lean = (R() - 0.5) * 0.08;
    const g = new THREE.CylinderGeometry(0.035, 0.105, h, 7, 4);
    { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, uv.getY(i) * h * 0.6); }
    B.add(g, mat.birch, T4(x, h / 2, z, 0, lean, lean * 0.6));
    for (let i = 0; i < 6; i++) {
      const y = h * (0.42 + i * 0.09), a = R() * 6.283, len = 0.9 + R() * 0.8;
      B.add(new THREE.CylinderGeometry(0.008, 0.022, len, 4), mat.bark, T4(x + Math.cos(a) * len * 0.36, y + len * 0.3, z + Math.sin(a) * len * 0.36, -a, 0, 0.95));
    }
    const n = low ? 50 : 120;
    for (let i = 0; i < n; i++) {
      const u = R(), y = h * (0.36 + u * 0.68), wide = (0.3 + 1.2 * Math.sin(Math.min(1, u * 1.25) * Math.PI)) * Math.sqrt(R()), a = R() * 6.283;
      leafCard(new THREE.Vector3(x + Math.cos(a) * wide, y, z + Math.sin(a) * wide), 0.42 + R() * 0.3, (0.7 + R() * 0.4) * (0.75 + 0.25 * wide));
    }
  }
  // a broad tree and a cherry, grown the same way as the maple
  const grow = (p, dir, len, r, depth, tips, m) => {
    const end = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(end, 0.5).add(new THREE.Vector3((R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2));
    B.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, mid, end), 3, r, 6, false), m);
    if (depth === 0) { tips.push(end); return; }
    const n = depth > 2 ? 2 : 3;
    for (let i = 0; i < n; i++) grow(end, dir.clone().add(new THREE.Vector3((R() - 0.5) * 1.5, 0.25 + R() * 0.4, (R() - 0.5) * 1.5)).normalize(), len * (0.62 + R() * 0.15), r * 0.62, depth - 1, tips, m);
  };
  const crown = (base, len, r, n, size, tone, spread) => {
    const tips = [];
    grow(base, new THREE.Vector3((R() - 0.5) * 0.2, 1, (R() - 0.5) * 0.2).normalize(), len, r, 3, tips, mat.bark);
    for (let i = 0; i < n; i++) {
      const tip = tips[Math.floor(R() * tips.length)];
      leafCard(tip.clone().add(new THREE.Vector3((R() - 0.5) * spread, (R() - 0.3) * spread * 0.6, (R() - 0.5) * spread)), size * (0.75 + R() * 0.5), tone * (0.8 + R() * 0.35));
    }
    return tips;
  };
  crown(new THREE.Vector3(10.4, 0, -8.6), 2.3, 0.17, low ? 160 : 420, 0.85, 0.85, 2.3);
  {
    const base = new THREE.Vector3(-10.4, 0, 13.4);
    const tips = crown(base, 1.45, 0.11, low ? 60 : 150, 0.5, 0.95, 1.5);
    const c = tips.reduce((a, t) => a.add(t), new THREE.Vector3()).multiplyScalar(1 / tips.length);
    bloom(c.x, c.z, 1.75, c.y - 1.2, 2, low ? 160 : 420, 1.2);      // in blossom
    const g = new THREE.CircleGeometry(1, 22).rotateX(-Math.PI / 2).scale(1.5, 1, 1.5);
    B.add(g, mat.mulch, T4(base.x, 0.016, base.z));
    tuft(base.x + 1.0, base.z + 0.6, 0.8); tuft(base.x - 0.9, base.z - 0.8, 0.9);
  }
  {
    const lm = addSway(S({
      map: photo(ASSET + 'tex/leaf.jpg'), alphaMap: photo(ASSET + 'tex/maple-a.png', { srgb: false }),
      alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8,
    }), 1.5, 5.0, 1.3);
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), lm, cards.length);
    const tt = twoTone(mesh, cards.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), eu = new THREE.Euler();
    cards.forEach(([p, size, v], i) => {
      q.setFromEuler(eu.set(-Math.PI / 2 + (R() - 0.5) * 2.0, R() * 6.28, (R() - 0.5) * 1.6, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(size)));
      const g = 0.92 + R() * 0.16, b = 0.62 + R() * 0.2, k = 0.4 * v, lift = lampLift(p.x, p.y, p.z, 5) * 0.8, dv = v * 0.72;
      tt.set(i, [dv * 0.95, dv * g, dv * b], [k * 0.8 + lift, k * g + lift * 0.8, k * (b + 0.2) + lift * 0.4]);
    });
    tt.done();
    mesh.castShadow = true;
    root.add(mesh);
  }
  // ornamental grasses: one instanced mesh, a few clump shapes would cost more than they show
  {
    const tm = addSway(S({ side: THREE.DoubleSide, roughness: 0.85 }), 0.0, 1.0, 1.6);
    const mesh = new THREE.InstancedMesh(tuftGeometry(R, low ? 10 : 18), tm, tufts.length);
    const tt = twoTone(mesh, tufts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    tufts.forEach(([x, z, sc], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.283);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0.02, z), q, s.set(sc, sc * (0.9 + R() * 0.3), sc)));
      const v = 0.75 + R() * 0.25, gold = R() * 0.35, lift = lampLift(x, 0.4, z, 3.2) * 0.9;
      const c = [0.42 + gold * 0.5, 0.55 + gold * 0.25, 0.22];
      tt.set(i, c.map((k) => k * v), [c[0] * v * 0.42 + lift, c[1] * v * 0.44 + lift * 0.8, c[2] * v * 0.6 + lift * 0.4]);
    });
    tt.done();
    mesh.castShadow = true;
    root.add(mesh);
  }

  for (const m of B.build(root, { castShadow: true, receiveShadow: true })) if (m.material === mat.lantern || m.material === mat.asphalt) m.castShadow = false;

  // ---------- what changes between day and night ----------
  const glows = [];
  for (const [x, z] of lanterns) glows.push(glowPool(x, z - 0.9, 3.6, 3.6, 0.42));
  const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xff9a4a, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  fireGlow.position.copy(fire).setY(0.62); fireGlow.scale.setScalar(1.7); root.add(fireGlow);
  glows.push(fireGlow, glowPool(fire.x, fire.z, 5.2, 5.2, 0.5));
  onTime((day) => {
    mat.lantern.color.setHex(day ? 0xd9d4c8 : 0xffdfae);
    mat.ember.color.setHex(day ? 0x2c2724 : 0xff8a3a);
    mat.water.color.setHex(day ? 0x16323c : 0x0d1d26); mat.water.envMapIntensity = day ? 1.5 : 0.9;
    mat.hedge.color.setHex(day ? 0xdfe4cf : 0x66735c);
    for (const g of glows) g.visible = !day;
  });

  return {
    update(t, wind) {
      swing.rotation.x = 0.03 + Math.sin(t * 1.35) * 0.05 * (0.4 + wind);
      if (fireGlow.visible) fireGlow.material.opacity = 0.62 + 0.13 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
    },
  };
}
