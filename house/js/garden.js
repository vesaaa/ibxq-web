// The garden: a walled plot on top of the island (skyland.js is everything below it). Kept
// deliberately spare — two trees (the red maple by the forecourt, a white birch behind the
// terrace), lavender along the path, a clipped hedge on the two sheltered sides — plus the
// things a family leaves outside: a swing, a fire bowl with chairs, a bench, a still pool, and
// a jetty at the gate with a small airship. No animals.
//
// Cost (see README): everything static goes into one Batch (one draw call per material),
// leaf cards and grass tufts are one InstancedMesh each; only the swing and the airship move.
import * as THREE from '../../vendor/three.module.min.js';
import { rng, TEX, Batch, ASSET } from './util.js';
import { HW, HD } from './house.js';
import { buildAirship } from './airship.js';
import { buildSkyland, outline, CZ, PLOT, RIM } from './skyland.js';
export { PLOT };

function birchBark() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d'), R = rng(5);
  x.scale(2, 2);
  x.fillStyle = '#e6e2d9'; x.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 70; i++) {
    const y = R() * 128, w = 3 + R() * 18, h = 0.4 + R() * 1.2;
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

export function buildGarden({ root, M, low, lite, photo, addSway, lampLift, pave, glowPool, onTime, spot, twoTone, uTime }) {
  const R = rng(23);
  const B = new Batch();
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const tint = (m, o) => { const c = m.clone(); c.setValues(o); return c; };
  const mat = {
    hedge: S({ map: TEX.hedge, roughness: 0.92, color: 0x66735c }),
    mulch: S({ map: TEX.gravel, bumpMap: TEX.gravel, bumpScale: 3, roughness: 1, color: 0x5d4737 }),
    water: S({ color: 0x0d1d26, roughness: 0.05, metalness: 0, envMapIntensity: 1.5 }),
    // weathered timber: grey, the oak photo only as relief
    jetty: S({ color: 0x9c948a, bumpMap: TEX.oak, bumpScale: 2, roughness: 0.92 }),
    pile: S({ color: 0x5f5850, bumpMap: TEX.oak, bumpScale: 2, roughness: 0.95 }),
    birch: S({ map: birchBark(), roughness: 0.85 }),
    bark: S({ color: 0x4a3c32, roughness: 0.9 }),
    rope: S({ color: 0xb9a888, roughness: 1 }),
    lantern: new THREE.MeshBasicMaterial({ color: 0xffdfae, toneMapped: false }),
    ember: new THREE.MeshBasicMaterial({ color: 0xff8a3a, toneMapped: false }),
  };
  mat.hedge.envMapIntensity = 0.3; mat.mulch.envMapIntensity = 0.2;
  mat.jetty.userData.grain = mat.pile.userData.grain = true;
  const { x0, x1, z0, z1, gate, gateW } = PLOT;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const T4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(1, 1, 1));
  // a box placed in the frame of `base` (used for the gate leaves, chairs, bench)
  const part = (base, w, h, d, m, x, y, z, ry = 0, rx = 0, rz = 0) => B.add(new THREE.BoxGeometry(w, h, d), m, base.clone().multiply(T4(x, y, z, ry, rx, rz)));
  // a round bar from a to b, through an optional sagging middle
  const line = (batch, m, a, b, r, sag = 0, seg = 1) => {
    const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
    batch.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), seg, r, 5, false), m);
  };

  // ---------- the stone walk on top of the terrace, outside the garden wall ----------
  const ox0 = x0 - RIM, ox1 = x1 + RIM, oz0 = z0 - RIM, oz1 = z1 + RIM, ocx = (ox0 + ox1) / 2;
  const OW = ox1 - ox0, lip = 0.2, top = 0.012;
  {
    const t = 0.14, yc = top - t / 2, w = RIM + 0.2 + lip;
    B.box(OW + 2 * lip, t, w, M.stone, ocx, yc, oz1 + lip - w / 2); B.box(OW + 2 * lip, t, w, M.stone, ocx, yc, oz0 - lip + w / 2);
    B.box(w, t, z1 - z0 - 0.4, M.stone, ox0 - lip + w / 2, yc, (z0 + z1) / 2); B.box(w, t, z1 - z0 - 0.4, M.stone, ox1 + lip - w / 2, yc, (z0 + z1) / 2);
  }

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

  // ---------- jetty: boards on struts, straight out from the gate over the edge of the island ----------
  const jz0 = oz1 + lip, jl = 10.6, jw = 1.9, pitch = 0.168, posts = [];
  {
    for (let i = 0, n = Math.round(jl / pitch); i < n; i++) B.box(jw, 0.045, pitch - 0.018, mat.jetty, gate, top - 0.022, jz0 + (i + 0.5) * pitch);
    for (const s of [-1, 1]) B.box(0.14, 0.26, jl, mat.pile, gate + s * 0.68, top - 0.175, jz0 + jl / 2);
    const edge = CZ + outline(Math.PI / 2 - 0.12);
    [1.3, 4.3, 7.3, 10.3].forEach((dz) => {
      const z = jz0 + dz;
      B.box(jw + 0.56, 0.15, 0.15, mat.pile, gate, top - 0.36, z);
      for (const s of [-1, 1]) {
        const x = gate + s * (jw / 2 + 0.13), y0 = z < edge - 0.6 ? -5.4 : -0.55, tall = 0.95;
        B.add(new THREE.CylinderGeometry(0.075, 0.095, tall - y0, 10), mat.pile, T4(x, (tall + y0) / 2, z));
        B.add(new THREE.CylinderGeometry(0.06, 0.085, 0.03, 10), mat.jetty, T4(x, tall + 0.015, z));
        if (z >= edge - 0.6) line(B, mat.pile, V3(x, -0.3, z), V3(x, -4.6 - (z - edge) * 0.35, edge - 0.9), 0.085);      // struts back to the rock
        posts.push(V3(x, tall, z));
      }
    });
    // rope rails: all along the east side, and to the west as far as the airship
    for (const s of [-1, 1]) { const row = posts.filter((p) => (p.x - gate) * s > 0); for (let i = 0; i + 1 < row.length - (s < 0 ? 1 : 0); i++) for (const h of [0.08, 0.45]) line(B, mat.rope, row[i].clone().setY(row[i].y - h), row[i + 1].clone().setY(row[i + 1].y - h), 0.016, 0.14, 8); }
    // a lamp at the end of the jetty
    const e = posts[7]; B.box(0.05, 0.9, 0.05, M.blackMetal, e.x, 1.4, e.z); B.box(0.24, 0.03, 0.24, M.blackMetal, e.x, 2.08, e.z); B.box(0.15, 0.2, 0.15, mat.lantern, e.x, 1.95, e.z);
  }

  // ---------- the airship, moored alongside (airship.js) ----------
  const { ship, bow, stern, beam: BW, prop } = buildAirship({ M, rope: mat.rope });
  const shipAt = V3(gate - jw / 2 - 0.55 - BW / 2, -0.72, jz0 + 8.4);
  {
    ship.position.copy(shipAt); ship.rotation.y = -0.05; root.add(ship);
    const west = posts.filter((p) => p.x < gate), w = (v) => v.clone().applyAxisAngle(V3(0, 1, 0), ship.rotation.y).add(ship.position);
    line(B, mat.rope, w(bow), west[3].clone().setY(west[3].y - 0.14), 0.014, 0.12, 8);
    line(B, mat.rope, w(stern), west[1].clone().setY(west[1].y - 0.12), 0.014, 0.12, 8);
  }

  // ---------- hedge: clipped, along the two sheltered sides (west, north); the rest looks out over the water ----------
  const hedge = (ax, az, bx, bz, h, w = 0.7) => B.box(Math.abs(bx - ax) + (ax === bx ? w : 0), h, Math.abs(bz - az) + (az === bz ? w : 0), mat.hedge, (ax + bx) / 2, h / 2, (az + bz) / 2);
  hedge(x0 + 0.75, z0 + 0.4, x0 + 0.75, z1 - 0.4, 1.5);
  hedge(x0 + 1.1, z0 + 0.75, x1 - 0.4, z0 + 0.75, 1.5);

  const ball = (x, z, r) => {
    const g = new THREE.SphereGeometry(r, 16, 10), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.283, uv.getY(i) * r * 3.14);
    B.add(g, mat.hedge, T4(x, r * 0.9, z));
  };

  // ---------- front path: stone flags from the gate to the stepping stones ----------
  const pz0 = 12.75, pz1 = z1 - 0.2, rows = 4, slabD = (pz1 - pz0) / rows;
  pave(gate - 1.2, gate + 1.2, pz0 - 0.15, z1 + 0.1);
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) B.box(1.04, 0.05, slabD - 0.05, M.stone, gate + s * 0.545, 0.03, pz0 + (i + 0.5) * slabD);
  for (const s of [-1, 1]) {
    hedge(gate + s * 1.5, pz0, gate + s * 1.5, pz1 - 0.9, 0.5, 0.42);                                   // box edging
    for (let z = pz0 + 0.3; z < pz1 - 1.0; z += 0.72) spot(gate + s * 2.15, z, 0.3, 0, 3);               // lavender behind it
    B.box(0.75, 0.035, pz1 - 0.9 - pz0, mat.mulch, gate + s * 2.12, 0.012, (pz0 + pz1 - 0.9) / 2);
    ball(gate + s * 1.5, pz0 - 0.35, 0.42);                                                              // a clipped ball where the edging starts
  }

  // ---------- mulched beds under the planting ----------
  const bed = (ax, bx, az, bz) => B.box(bx - ax, 0.04, bz - az, mat.mulch, (ax + bx) / 2, 0.014, (az + bz) / 2);
  bed(-HW - 1.42, -HW - 0.32, -5.6, 5.7);                 // west side of the house
  bed(-HW - 0.1, 1.2, HD + 0.12, HD + 1.5);               // south, under the living-room window
  bed(HW + 0.3, HW + 1.35, 1.4, HD + 0.2);                // east, south of the terrace
  bed(-4.1, -2.5, -HD - 1.45, -HD - 0.3); bed(2.6, 4.2, -HD - 1.45, -HD - 0.3);     // north, either side of the bay
  // the maple's bed: an island with the boulder, grasses and two clipped balls
  const tufts = [];
  const tuft = (x, z, s = 1, y = 0) => tufts.push([x, z, s, y]);
  {
    const g = new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2).scale(3.3, 1, 2.9);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.6, uv.getY(i) * 5.8);
    B.add(g, mat.mulch, T4(-8.5, 0.016, 7.7));
    for (const [x, z, r] of [[-10.3, 9.3, 0.5], [-6.6, 6.4, 0.38]]) ball(x, z, r);
    for (const [x, z, s] of [[-7.9, 9.6, 1.1], [-6.2, 7.9, 1.0], [-10.6, 7.6, 1.2], [-8.9, 5.5, 0.9]]) tuft(x, z, s);
  }
  // bench by the maple, facing the house
  {
    const b = T4(-11.2, 0, 5.2, Math.PI / 2 - 0.35);
    for (let i = 0; i < 4; i++) part(b, 1.5, 0.03, 0.09, M.cedar, 0, 0.45, -0.17 + i * 0.11);
    for (let i = 0; i < 3; i++) part(b, 1.5, 0.09, 0.03, M.cedar, 0, 0.62 + i * 0.12, -0.25 - i * 0.025, 0, -0.2);
    for (const s of [-1, 1]) { part(b, 0.04, 0.45, 0.4, M.blackMetal, s * 0.66, 0.225, 0); part(b, 0.04, 0.5, 0.04, M.blackMetal, s * 0.66, 0.68, -0.26, 0, -0.2); }
  }

  // ---------- swing and a ball (north lawn, below the child's window) ----------
  const swing = new THREE.Group();
  {
    const cx = -4.3, cz = -9.6, hgt = 2.25, span = 2.3;
    for (const s of [-1, 1]) for (const t of [-1, 1]) B.box(0.09, hgt + 0.12, 0.09, M.cedar, cx + s * span / 2, hgt / 2, cz + t * 0.4, 0, -t * 0.35);
    B.box(span + 0.3, 0.1, 0.1, M.cedar, cx, hgt, cz);
    swing.position.set(cx, hgt - 0.05, cz);
    const SB = new Batch();
    for (const s of [-1, 1]) SB.box(0.016, 1.62, 0.016, mat.rope, s * 0.24, -0.81, 0);
    SB.box(0.56, 0.035, 0.19, M.cedar, 0, -1.63, 0);
    SB.build(swing, { castShadow: true });
    swing.rotation.x = 0.08;
    root.add(swing);
    B.add(new THREE.SphereGeometry(0.11, 14, 10), M.ceramic, T4(-2.2, 0.11, -8.9));
  }

  // ---------- fire bowl and chairs on a gravel circle (west lawn) ----------
  const fire = V3(-10.0, 0.42, -2.3);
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
    tuft(-11.9, -3.9, 1.2); tuft(-11.95, -0.8, 1.0);
  }

  // ---------- still pool (east lawn, beside the terrace) ----------
  {
    const ax = 10.5, bx = 12.5, az = -5.7, bz = -0.5, k = 0.26;
    B.box(bx - ax + 2 * k, 0.12, k, M.stone, (ax + bx) / 2, 0.06, az - k / 2); B.box(bx - ax + 2 * k, 0.12, k, M.stone, (ax + bx) / 2, 0.06, bz + k / 2);
    B.box(k, 0.12, bz - az, M.stone, ax - k / 2, 0.06, (az + bz) / 2); B.box(k, 0.12, bz - az, M.stone, bx + k / 2, 0.06, (az + bz) / 2);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(bx - ax, bz - az).rotateX(-Math.PI / 2), mat.water);
    w.position.set((ax + bx) / 2, 0.075, (az + bz) / 2); root.add(w);
    for (const [x, z] of [[9.95, -1.7], [9.95, -2.5]]) B.box(0.62, 0.045, 0.62, M.stone, x, 0.022, z);       // from the terrace
    bed(bx + k + 0.05, bx + k + 0.9, az, -3.75); bed(bx + k + 0.05, bx + k + 0.9, -2.45, bz);
    for (let z = az + 0.45; z < bz; z += 1.05) if (Math.abs(z + 3.1) > 0.75) tuft(bx + k + 0.47, z, 0.95 + R() * 0.3);
  }

  // ---------- trees ----------
  // Green leaf cards for the birch (the maple has its own, in yard.js): one instanced mesh.
  const cards = [];
  const leafCard = (p, size, v) => cards.push([p, size, v]);
  // A white birch behind the terrace: three stems from one stool, each a little bowed, with
  // thin branches that rise, arch over and let their leaves hang.
  {
    const bx = 11.3, bz = -9.0;
    const g0 = new THREE.CircleGeometry(1.25, 28).rotateX(-Math.PI / 2);
    { const uv = g0.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.5, uv.getY(i) * 2.5); }
    B.add(g0, mat.mulch, T4(bx, 0.016, bz));
    tuft(bx + 0.85, bz + 0.5, 0.8); tuft(bx - 0.7, bz + 0.75, 0.7);
    for (const [az, lean, h] of [[0.5, 0.075, 7.6], [2.7, 0.11, 6.7], [4.6, 0.09, 7.0]]) {
      const dx = Math.cos(az), dz = Math.sin(az), wob = R() * 6;
      // where the stem is at height k (0 … 1): out from the stool, then straightening
      const at = (k) => V3(bx + dx * (0.12 + lean * h * Math.pow(k, 1.5)) + Math.sin(k * 5 + wob) * 0.04, h * k, bz + dz * (0.12 + lean * h * Math.pow(k, 1.5)) + Math.cos(k * 4 + wob) * 0.04);
      const g = new THREE.CylinderGeometry(0.022, 0.1, h, 9, 12).translate(0, h / 2, 0);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const c = at(p.getY(i) / h); p.setXYZ(i, p.getX(i) + c.x, p.getY(i), p.getZ(i) + c.z); }
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, uv.getY(i) * h * 0.55);
      g.computeVertexNormals();
      B.add(g, mat.birch);
      const nb = low ? 8 : 13;
      for (let i = 0; i < nb; i++) {
        const k = 0.36 + 0.6 * (i + R() * 0.6) / nb, a = az + (R() - 0.5) * 4.4, len = (1.5 - k) * (0.9 + R() * 0.6);
        const o = V3(Math.cos(a), 0, Math.sin(a)), p0 = at(k);
        const p1 = p0.clone().addScaledVector(o, len * 0.5).setY(p0.y + len * 0.55), p2 = p0.clone().addScaledVector(o, len).setY(p0.y + len * 0.3);
        B.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, p1, p2), 5, 0.011 + 0.012 * (1 - k), 4, false), mat.bark);
        // leaves: along the outer half of the branch and hanging below its end
        const nl = low ? 7 : 15;
        for (let j = 0; j < nl; j++) {
          const u = 0.35 + 0.65 * R(), c = new THREE.QuadraticBezierCurve3(p0, p1, p2).getPoint(u);
          c.x += (R() - 0.5) * 0.5; c.z += (R() - 0.5) * 0.5; c.y -= R() * R() * 1.1 * u;
          leafCard(c, 0.36 + R() * 0.26, 0.75 + R() * 0.4);
        }
      }
      for (let j = 0, n = low ? 6 : 14; j < n; j++) leafCard(at(0.86 + R() * 0.14).add(V3((R() - 0.5) * 0.7, (R() - 0.5) * 0.5, (R() - 0.5) * 0.7)), 0.34 + R() * 0.2, 0.9 + R() * 0.3);
    }
  }
  // everything below the garden: the arcade, the lower lawn, the rock, the water (skyland.js)
  const land = buildSkyland({ root, B, M, mat, low, lite, leafCard, spot, tuft, pave, onTime, uTime });
  {
    const lm = addSway(S({
      map: photo(ASSET + 'tex/leaf.jpg'), alphaMap: photo(ASSET + 'tex/maple-a.png', { srgb: false }),
      alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8,
    }), 1.5, 5.0, 1.3);
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), lm, cards.length);
    const tt = twoTone(mesh, cards.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V3(), eu = new THREE.Euler();
    cards.forEach(([p, size, v], i) => {
      // hanging sprays: closer to upright than to flat
      q.setFromEuler(eu.set(-0.5 + (R() - 0.5) * 1.3, R() * 6.28, (R() - 0.5) * 1.2, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(p, q, s.set(size, size * 1.25, size)));
      const g = 0.92 + R() * 0.16, b = 0.58 + R() * 0.2, k = 0.4 * v, lift = lampLift(p.x, p.y, p.z, 5) * 0.8, dv = v * 0.7;
      tt.set(i, [dv * 0.95, dv * g, dv * b], [k * 0.8 + lift, k * g + lift * 0.8, k * (b + 0.2) + lift * 0.4]);
    });
    tt.done();
    mesh.castShadow = true;
    root.add(mesh);
  }
  // ornamental grasses: one instanced mesh, a few clump shapes would cost more than they show
  {
    const tm = addSway(S({ side: THREE.DoubleSide, roughness: 0.85 }), 0.0, 1.0, 1.6);
    const mesh = new THREE.InstancedMesh(tuftGeometry(R, low ? 12 : 22), tm, tufts.length);
    const tt = twoTone(mesh, tufts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V3();
    tufts.forEach(([x, z, sc, y0], i) => {
      q.setFromAxisAngle(V3(0, 1, 0), R() * 6.283);
      mesh.setMatrixAt(i, m.compose(V3(x, y0 + 0.02, z), q, s.set(sc, sc * (0.9 + R() * 0.3), sc)));
      const v = 0.75 + R() * 0.25, gold = R() * 0.35, lift = lampLift(x, y0 + 0.4, z, 3.2) * 0.9;
      const c = [0.42 + gold * 0.5, 0.55 + gold * 0.25, 0.22];
      tt.set(i, c.map((k) => k * v), [c[0] * v * 0.42 + lift, c[1] * v * 0.44 + lift * 0.8, c[2] * v * 0.6 + lift * 0.4]);
    });
    tt.done();
    mesh.castShadow = true;
    root.add(mesh);
  }

  for (const m of B.build(root, { castShadow: true, receiveShadow: true })) if (m.material === mat.lantern) m.castShadow = false;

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
    mist: land.mist,
    update(t, wind) {
      swing.rotation.x = 0.03 + Math.sin(t * 1.35) * 0.05 * (0.4 + wind);
      ship.position.y = shipAt.y + Math.sin(t * 0.55) * 0.07; ship.position.x = shipAt.x + Math.sin(t * 0.31) * 0.05;
      ship.rotation.z = Math.sin(t * 0.43) * 0.012; ship.rotation.x = Math.sin(t * 0.37 + 1) * 0.008;
      prop.rotation.z = t * 1.1;
      land.update(t);
      if (fireGlow.visible) fireGlow.material.opacity = 0.62 + 0.13 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
    },
  };
}
