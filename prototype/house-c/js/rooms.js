// The five rooms: furniture, the person, the product screen, one warm light, a fixed
// room-mode camera, and a small behaviour loop that makes person and product interact.
import * as THREE from '../../../vendor/three.module.min.js';
import { Batch, worldUV, TEX, clamp, smooth, photoTex } from './util.js';
import { F1, F2, F3, HW as HWN, HD as HDN, PITCH, roofY, ROOM_SHIFT, DORMER, OPEN, sideU, sideMatrix } from './house.js';
// The room blocks below are written in the coordinates of the first, 8 x 10 m house; each
// block is then moved out with its outside wall by ROOM_SHIFT (see enter()). HWN / HDN are
// the real half sizes, used for the shared floors and partitions.
const HW = 4, HD = 5;
import { makePerson, poseSeated, poseCrossLegged, poseKneeling } from './people.js';
import { makeTV, makeLaptop, makeIPad, makeFlip, labReport, folderLabel } from './screens.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Fixed camera per room (position, look target). Look-around limits are applied in main.js.
export const ROOM_CAMS = {
  vstv: { pos: V(0.62, F1 + 1.56, 2.3), target: V(-3.7, F1 + 1.3, 3.55), fov: 40 },
  vsterm: { pos: V(-2.16, F2 + 1.32, -0.36), target: V(-2.8, F2 + 0.88, -1.45), fov: 27 },
  cloudroam: { pos: V(1.3, F2 + 1.3, -4.92), target: V(0.3, F2 + 0.98, -5.13), fov: 44 },
  homealtar: { pos: V(2.92, F3 + 1.06, 1.12), target: V(2.1, F3 + 0.8, -0.62), fov: 31 },
  vitatome: { pos: V(1.77, F1 + 1.5, -1.02), target: V(2.48, F1 + 0.83, -1.54), fov: 36 },
};

for (const [id, c] of Object.entries(ROOM_CAMS)) {
  const [sx, sz] = ROOM_SHIFT[id];
  c.pos.x += sx; c.pos.z += sz; c.target.x += sx; c.target.z += sz;
}

export function buildRooms(scene, M, quality) {
  const rooms = {};
  const mainB = new Batch();
  const mainRoot = new THREE.Group(); mainRoot.name = 'rooms'; scene.add(mainRoot);
  // enter(id): everything the helpers add from here on is moved by that room's shift.
  // Geometry still goes into the one shared batch, so this costs no draw calls.
  let B = mainB, root = mainRoot;
  const enter = (id) => {
    const [sx, sz] = ROOM_SHIFT[id];
    const T = new THREE.Matrix4().makeTranslation(sx, 0, sz);
    root = new THREE.Group(); root.position.set(sx, 0, sz); mainRoot.add(root);
    B = {
      add: (geo, mat, m) => mainB.add(geo, mat, m ? T.clone().multiply(m) : T),
      box: (w, h, d, mat, x, y, z, ry, rx, rz) => mainB.box(w, h, d, mat, x + sx, y, z + sz, ry, rx, rz),
    };
  };
  const leave = () => { B = mainB; root = mainRoot; };
  const box = (w, h, d, mat, x, y, z, ry = 0, rx = 0, rz = 0) => B.box(w, h, d, mat, x, y, z, ry, rx, rz);
  const cyl = (r0, r1, h, mat, x, y, z, seg = 16) => B.add(new THREE.CylinderGeometry(r0, r1, h, seg), mat, new THREE.Matrix4().makeTranslation(x, y, z));
  const floor = (x0, x1, z0, z1, y, mat = M.planks) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (z1 - z0));
    B.add(g, mat, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition((x0 + x1) / 2, y + 0.004, (z0 + z1) / 2));
  };
  const wallX = (x, z0, z1, y0, y1, mat = M.paint) => box(0.12, y1 - y0, z1 - z0, mat, x, (y0 + y1) / 2, (z0 + z1) / 2);
  const wallZ = (z, x0, x1, y0, y1, mat = M.paint) => box(x1 - x0, y1 - y0, 0.12, mat, (x0 + x1) / 2, (y0 + y1) / 2, z);
  const light = (x, y, z, color, intensity, dist) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    root.add(l);
    return l;
  };
  const glowSprite = (x, y, z, s, color, op = 0.55) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(x, y, z); sp.scale.setScalar(s);
    root.add(sp);
    return sp;
  };
  const C1 = F2 - 0.25, C2 = F3 - 0.25;   // ceilings
  // Photo detail on the people: knit or woven cloth on the clothes, strands on the hair.
  // The maps are mid-grey, so colours are lifted a little to land where they were; hair gets
  // a lower roughness so lamp light picks out a sheen instead of leaving a flat dark cap.
  const dress = (person, top = 'knit') => {
    const { M: pm } = person;
    const set = (m, map, gain, bump) => { if (!m) return; m.map = map; m.bumpMap = map; m.bumpScale = bump; m.color.multiplyScalar(gain); m.needsUpdate = true; };
    set(pm.top, top === 'knit' ? TEX.knit : TEX.cloth, 1.5, top === 'knit' ? 2.2 : 0.8);
    set(pm.bottom, TEX.cloth, 1.5, 0.8);
    set(pm.hair, TEX.hair, 2.1, 1.6);
    if (pm.hair) { pm.hair.roughness = 0.48; pm.hair.emissiveMap = TEX.hair; }      // the strands stay readable on the side the lamp does not reach
  };
  // pleated curtain panel; axis 'x' hangs along x (in front of a north/south wall), 'z' along z
  const curtain = (axis, a0, a1, at, y0, y1) => {
    const w = a1 - a0, g = new THREE.PlaneGeometry(w, y1 - y0, Math.max(8, Math.round(w * 40)), 1);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { p.setZ(i, Math.sin(p.getX(i) * 44) * 0.022); uv.setXY(i, uv.getX(i) * w * 1.6, uv.getY(i) * (y1 - y0)); }
    g.computeVertexNormals();
    const m = new THREE.Matrix4();
    if (axis === 'z') m.makeRotationY(Math.PI / 2);
    m.setPosition(axis === 'x' ? (a0 + a1) / 2 : at, (y0 + y1) / 2, axis === 'x' ? at : (a0 + a1) / 2);
    B.add(g, M.curtain, m);
  };
  // house plants: a few alpha cards of the shrub photo (one shared material for all rooms)
  const leafMat = new THREE.MeshStandardMaterial({ map: photoTex('shrub.jpg'), alphaMap: photoTex('shrub-a.png', false), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, color: 0xc8d8b0 });
  const plant = (x, y, z, r, n = 4, drop = 0) => {
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(r * 2, r * 2 + drop);
      // every card gets the same up-facing normal: with real face normals a double-sided
      // card is lit on one side only and the bush splits into a bright and a dark half
      { const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0); }
      B.add(g, leafMat, new THREE.Matrix4().makeRotationY((i / n) * Math.PI + 0.3).setPosition(x + Math.sin(i * 2.4) * r * 0.25, y + r * 0.8 - drop / 2 + Math.cos(i * 1.7) * r * 0.15, z + Math.cos(i * 2.4) * r * 0.25));
    }
  };
  const ball = (r, mat, x, y, z, sy = 1, seg = 12) => B.add(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)).scale(1, sy, 1), mat, new THREE.Matrix4().makeTranslation(x, y, z));

  // ============ partitions shared by all rooms (real coordinates) ============
  // ground floor
  wallZ(2.4, -HWN + 0.25, HWN - 0.25, F1, C1);                 // living | hall and dining
  wallX(1.0, 2.4, HDN - 0.25, F1, C1);                         // living | entrance hall
  wallX(0.5, -HDN + 0.25, 2.4, F1, C1);                        // dining | utility
  // first floor
  wallZ(-1.8, -HWN + 0.25, -2.2, F2, C2);                      // study | landing
  wallZ(-3.0, -HWN + 0.25, HWN - 0.25, F2, C2);                // landing | child and bedrooms
  wallX(-2.2, -1.8, HDN - 0.25, F2, C2);                       // study | south room
  wallZ(3.2, -2.2, HWN - 0.25, F2, C2);                        // south room | east bedroom
  wallX(-2.25, -HDN + 0.25, -3.0, F2, C2);                     // closet | child
  wallX(2.25, -HDN + 0.25, -3.0, F2, C2);                      // child | east bedroom
  floor(-HWN + 0.25, HWN - 0.25, -HDN + 0.25, HDN - 0.25, F1);
  floor(-HWN + 0.25, HWN - 0.25, -HDN + 0.25, HDN - 0.25, F2);
  floor(-HWN + 0.25, HWN - 0.25, -HDN + 0.25, HDN - 0.25, F3, M.planksPale);

  // ============ 1. Living room · grandpa · VsTV ============
  {
    enter('vstv');
    const tv = makeTV();
    const tz = 3.05, ty = F1 + 1.5;
    const TW = 1.88, TH = 1.058;                    // 85-inch panel
    box(0.035, TH + 0.03, TW + 0.03, M.black, -HW + 0.285, ty, tz);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), tv.mat);
    scr.rotation.y = Math.PI / 2; scr.position.set(-HW + 0.305, ty, tz); root.add(scr);
    const ov = new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), tv.ovMat);
    ov.rotation.y = Math.PI / 2; ov.position.set(-HW + 0.307, ty, tz); ov.renderOrder = 3; root.add(ov);
    // walnut console on legs, three doors
    const cx = -HW + 0.5;
    box(0.44, 0.38, 2.5, M.oakDark, cx, F1 + 0.37, tz);
    box(0.46, 0.025, 2.54, M.oakDark, cx, F1 + 0.572, tz);
    for (const dz of [-0.42, 0.42]) box(0.006, 0.34, 0.008, M.black, cx + 0.222, F1 + 0.37, tz + dz);
    for (const dz of [-1.1, 1.1]) for (const dx of [-0.15, 0.15]) box(0.035, 0.18, 0.035, M.oakDark, cx + dx, F1 + 0.09, tz + dz);
    // on the console: vase with a blossom branch, a brass pot, two books
    cyl(0.045, 0.07, 0.24, M.ceramicDark, cx, F1 + 0.705, tz - 1.02, 14);
    ball(0.065, M.ceramicDark, cx, F1 + 0.66, tz - 1.02, 1.1);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, len = 0.42 + (i % 3) * 0.1, tx = Math.sin(a) * 0.16, tzz = Math.cos(a) * 0.14;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(cx + tx * 0.5, F1 + 0.82 + len / 2, tz - 1.02 + tzz * 0.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tzz * 1.2, 0, -tx * 1.2)), new THREE.Vector3(1, 1, 1));
      B.add(new THREE.CylinderGeometry(0.003, 0.005, len, 4), M.twig, m);
      for (let k = 0; k < 5; k++) ball(0.016, M.blossom, cx + tx * (0.55 + k * 0.13) + Math.sin(k * 5 + i) * 0.02, F1 + 0.95 + k * len * 0.17, tz - 1.02 + tzz * (0.55 + k * 0.13) + Math.cos(k * 3 + i) * 0.02, 1, 6);
    }
    ball(0.085, M.brass, cx + 0.02, F1 + 0.655, tz - 0.6, 0.85, 14);
    cyl(0.04, 0.05, 0.03, M.brass, cx + 0.02, F1 + 0.735, tz - 0.6, 12);
    box(0.2, 0.035, 0.28, M.bookC, cx, F1 + 0.602, tz + 0.95, 0.1);
    box(0.19, 0.03, 0.26, M.bookB, cx, F1 + 0.634, tz + 0.96, -0.08);
    // oak shelf above the TV with books, pots and a trailing plant
    const sy = ty + TH / 2 + 0.3;
    box(0.24, 0.035, 2.3, M.oak, -HW + 0.37, sy, tz);
    for (let i = 0; i < 7; i++) box(0.17, 0.2 + (i % 3) * 0.025, 0.035 + (i % 2) * 0.012, [M.bookA, M.bookC, M.bookB, M.bookC][i % 4], -HW + 0.36, sy + 0.12 + (i % 3) * 0.012, tz - 0.25 + i * 0.052);
    cyl(0.07, 0.055, 0.12, M.ceramic, -HW + 0.37, sy + 0.08, tz + 0.55, 12);
    ball(0.07, M.ceramicDark, -HW + 0.37, sy + 0.08, tz - 0.62, 0.9);
    cyl(0.075, 0.06, 0.11, M.terracotta, -HW + 0.38, sy + 0.073, tz + 1.0, 12);
    plant(-HW + 0.4, sy + 0.1, tz + 1.0, 0.2, 4);
    plant(-HW + 0.42, sy - 0.02, tz + 1.12, 0.17, 3, 0.75);
    // rug, coffee table with a tea set
    box(2.6, 0.012, 2.2, M.rug, -1.95, F1 + 0.006, 3.1);
    box(0.62, 0.04, 1.0, M.oakDark, -1.6, F1 + 0.4, 3.75);
    for (const [dx, dz] of [[-0.26, -0.44], [0.26, -0.44], [-0.26, 0.44], [0.26, 0.44]]) box(0.04, 0.38, 0.04, M.oakDark, -1.6 + dx, F1 + 0.19, 3.75 + dz);
    cyl(0.15, 0.15, 0.012, M.wicker, -1.55, F1 + 0.426, 3.62, 20);
    ball(0.075, M.ceramicDark, -1.55, F1 + 0.49, 3.62, 0.8, 14);
    cyl(0.02, 0.03, 0.02, M.ceramicDark, -1.55, F1 + 0.555, 3.62, 10);
    B.add(new THREE.CylinderGeometry(0.01, 0.016, 0.09, 6), M.ceramicDark, new THREE.Matrix4().makeRotationX(-0.9).setPosition(-1.55, F1 + 0.5, 3.54));
    cyl(0.042, 0.03, 0.05, M.ceramic, -1.72, F1 + 0.445, 3.88, 12);
    cyl(0.062, 0.062, 0.008, M.ceramic, -1.72, F1 + 0.424, 3.88, 14);
    cyl(0.036, 0.036, 0.004, M.tea, -1.72, F1 + 0.466, 3.88, 12);
    box(0.17, 0.03, 0.24, M.bookA, -1.5, F1 + 0.435, 4.05, 0.3);
    // armchair (green fabric), facing west
    const ax = -0.45, az = tz;
    box(0.78, 0.42, 0.82, M.fabricGreen, ax, F1 + 0.21, az);
    box(0.2, 0.86, 0.86, M.fabricGreen, ax + 0.36, F1 + 0.6, az, 0, 0, -0.12);
    box(0.78, 0.6, 0.14, M.fabricGreen, ax, F1 + 0.52, az - 0.42);
    box(0.78, 0.6, 0.14, M.fabricGreen, ax, F1 + 0.52, az + 0.42);
    // floor lamp by the armchair, tripod lamp beside the TV, a potted plant, a framed print
    cyl(0.012, 0.012, 1.45, M.blackMetal, 0.1, F1 + 0.72, 4.3, 8);
    cyl(0.16, 0.16, 0.02, M.blackMetal, 0.1, F1 + 0.01, 4.3, 16);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.3, 20, 1, true), M.shade);
    shade.position.set(0.1, F1 + 1.55, 4.3); root.add(shade);
    glowSprite(0.1, F1 + 1.5, 4.3, 0.9, 0xffc27a, 0.5);
    {
      const lx = -3.28, lz = 4.38, top = F1 + 1.18;
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.5, fx = Math.cos(a) * 0.24, fz = Math.sin(a) * 0.24;
        const d = new THREE.Vector3(-fx, top - F1, -fz), len = d.length();
        const m = new THREE.Matrix4().compose(new THREE.Vector3(lx + fx / 2, F1 + (top - F1) / 2, lz + fz / 2),
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
        B.add(new THREE.CylinderGeometry(0.014, 0.018, len, 6), M.oak, m);
      }
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.36, 24, 1, true), M.shade);
      sh.position.set(lx, top + 0.2, lz); root.add(sh);
      glowSprite(lx, top + 0.16, lz, 1.1, 0xffc27a, 0.55);
    }
    cyl(0.2, 0.15, 0.36, M.terracotta, -3.3, F1 + 0.18, 1.72, 16);
    plant(-3.3, F1 + 0.42, 1.72, 0.42, 5);
    box(0.9, 0.66, 0.03, M.oak, -1.6, F1 + 1.62, 1.275);
    box(0.82, 0.58, 0.012, M.print, -1.6, F1 + 1.62, 1.292);
    curtain('x', -3.46, -2.95, HD - 0.37, F1 + 0.03, F1 + 2.68);
    curtain('x', 1.14, 1.56, HD - 0.37, F1 + 0.03, F1 + 2.68);
    const l = light(-1.5, F1 + 1.95, 4.15, 0xffc48a, 8.5, 8);
    const tvGlow = light(-3.0, ty, tz, 0x8fb0d0, 1.6, 3.2);
    const P = makePerson({ top: 0x8a7458, bottom: 0x6f6a62, hair: 0xb8b4ad, hairStyle: 'grey', skin: 0xd3a487, glasses: true, cardigan: true, build: 'elder-m', handR: 'remote', handL: { pose: 'relaxed', roll: 0.3 } });
    dress(P, 'knit');
    const g = P.root;
    g.position.set(ax - 0.02, F1 + 0.5, az); g.rotation.y = -Math.PI / 2;
    poseSeated(P.P, { knee: 1.45 });
    P.P.spine.rotation.x = -0.18;
    P.P.shR.rotation.set(-0.25, 0.35, 0.12); P.P.elR.rotation.set(-1.05, 0, 0);
    P.P.shL.rotation.set(-0.12, 0, -0.1); P.P.elL.rotation.set(-0.95, 0.3, 0);     // left hand rests on the thigh
    const remote = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.17), M.black);
    // the hand's prop anchor: z along the remote, y out of the buttons. Aim it at the TV,
    // buttons toward his eyes (spine frame: x left, y up, z forward)
    P.hold('R', null, [0.05, 0.25, 0.97], [0, 0.9, -0.3]);
    P.P.gripR.add(remote);
    root.add(g);
    let timer = 4, phase = 0, pt = 0, guidePending = false;
    rooms.vstv = {
      id: 'vstv', group: g, light: l, screens: [scr],
      update(t, dt, active) {
        tv.update(dt);
        const S = P.P;
        S.spine.rotation.x = -0.18 + Math.sin(t * 1.5) * 0.008;
        S.head.rotation.y = Math.sin(t * 0.21) * 0.08;
        S.head.rotation.x = 0.06 + Math.sin(t * 0.37) * 0.03;
        if (!active) return;
        timer -= dt;
        if (phase === 0 && timer <= 0) { phase = 1; pt = 0; }
        if (phase === 1) {           // raise remote
          pt += dt / 0.45;
          S.shR.rotation.x = -0.25 - smooth(clamp(pt, 0, 1)) * 0.45;
          S.elR.rotation.x = -1.05 - smooth(clamp(pt, 0, 1)) * 0.35;
          if (pt >= 1) {
            phase = 2; pt = 0;
            if (!guidePending && Math.random() < 0.3) { tv.guide(); guidePending = true; }
            else { tv.next(); guidePending = false; }
            tvGlow.color.setHex(tv.tint());
          }
        } else if (phase === 2) {    // hold, then lower
          pt += dt;
          if (pt > (guidePending ? 1.6 : 0.6)) {
            if (guidePending) { phase = 1; pt = 0.4; return; }
            phase = 3; pt = 0;
          }
        } else if (phase === 3) {
          pt += dt / 0.6;
          S.shR.rotation.x = -0.7 + smooth(clamp(pt, 0, 1)) * 0.45;
          S.elR.rotation.x = -1.4 + smooth(clamp(pt, 0, 1)) * 0.35;
          if (pt >= 1) { phase = 0; timer = 6 + Math.random() * 5; }
        }
        tvGlow.intensity = 1.4 + Math.sin(t * 7.3) * 0.12 + Math.sin(t * 3.1) * 0.1;
      },
    };
  }

  // ============ 2. Dining · mom · Vitatome ============
  {
    enter('vitatome');
    const tx = 2.7, tz = -1.7;      // close to the east doors, so she reads from outside
    box(0.95, 0.05, 2.1, M.oak, tx, F1 + 0.74, tz);
    for (const [dx, dz] of [[-0.4, -0.95], [0.4, -0.95], [-0.4, 0.95], [0.4, 0.95]]) box(0.06, 0.72, 0.06, M.oak, tx + dx, F1 + 0.36, tz + dz);
    // chairs
    const chair = (x, z, ry) => {
      const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
      const part = (w, h, d, px, py, pz) => { const gg = new THREE.BoxGeometry(w, h, d); worldUV(gg, w, h, d); B.add(gg, M.oak, m.clone().multiply(new THREE.Matrix4().makeTranslation(px, py, pz))); };
      part(0.44, 0.04, 0.42, 0, F1 + 0.45, 0);
      part(0.44, 0.42, 0.03, 0, F1 + 0.68, -0.2);
      for (const [a, b] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) part(0.035, 0.45, 0.035, a, F1 + 0.22, b);
    };
    chair(tx - 0.72, tz + 0.2, Math.PI / 2);
    chair(tx + 0.72, tz - 0.5, -Math.PI / 2);
    chair(tx + 0.72, tz + 0.5, -Math.PI / 2);
    chair(tx, tz - 1.35, 0);
    // kitchen run on the north wall
    box(3.2, 0.86, 0.6, M.oakDark, 2.05, F1 + 0.43, -HD + 0.55);
    box(3.24, 0.04, 0.64, M.stone, 2.05, F1 + 0.88, -HD + 0.55);
    box(1.4, 0.04, 0.3, M.oak, 0.55, F1 + 1.75, -HD + 0.42);
    cyl(0.06, 0.05, 0.18, M.ceramic, 0.3, F1 + 1.86, -HD + 0.42, 12);
    cyl(0.05, 0.05, 0.14, M.ceramicDark, 0.7, F1 + 1.84, -HD + 0.42, 12);
    // shelves on the utility wall
    for (let i = 0; i < 3; i++) box(0.28, 0.03, 1.6, M.oak, -0.36, F1 + 1.1 + i * 0.42, -2.2);
    // table things: reports, folders, glasses, tea
    const rep = (seed, title, x, z, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.297), new THREE.MeshStandardMaterial({ map: labReport(seed, title), roughness: 0.95 }));
      m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, F1 + 0.768 + seed * 0.0004, z);
      root.add(m); return m;
    };
    rep(1, '检验报告单', tx - 0.12, tz + 0.12, Math.PI / 2 + 0.1);
    const slide = rep(2, '血脂四项', tx + 0.05, tz - 0.22, Math.PI / 2 - 0.18);
    rep(3, '体检报告', tx + 0.18, tz + 0.5, Math.PI / 2 + 0.25);
    const fold = (txt, x, z, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.31), new THREE.MeshStandardMaterial({ map: folderLabel(txt), roughness: 0.9 }));
      m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, F1 + 0.767, z); root.add(m);
    };
    fold('爸爸', tx + 0.25, tz - 0.75, Math.PI / 2 - 0.05);
    fold('奶奶', tx + 0.3, tz - 0.42, Math.PI / 2 + 0.08);
    fold('爷爷', tx - 0.1, tz + 0.85, Math.PI / 2 - 0.12);
    // glass of tea on a saucer, a vase of white blossom at the far end, curtains at the doors
    cyl(0.04, 0.034, 0.085, M.teaGlass, tx + 0.02, F1 + 0.81, tz - 0.52, 14);
    cyl(0.06, 0.06, 0.008, M.ceramic, tx + 0.02, F1 + 0.77, tz - 0.52, 14);
    cyl(0.04, 0.06, 0.2, M.teaGlass, tx - 0.1, F1 + 0.87, tz - 0.86, 12);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1, sx = Math.sin(a) * 0.13, sz = Math.cos(a) * 0.12, len = 0.34 + (i % 3) * 0.07;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(tx - 0.1 + sx * 0.5, F1 + 0.92 + len / 2, tz - 0.86 + sz * 0.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(sz * 1.3, 0, -sx * 1.3)), new THREE.Vector3(1, 1, 1));
      B.add(new THREE.CylinderGeometry(0.003, 0.004, len, 4), M.twig, m);
      for (let k = 0; k < 5; k++) ball(0.017, M.blossomWhite, tx - 0.1 + sx * (0.5 + k * 0.14) + Math.sin(k * 4 + i) * 0.02, F1 + 1.02 + k * len * 0.16, tz - 0.86 + sz * (0.5 + k * 0.14) + Math.cos(k * 5 + i) * 0.02, 1, 6);
    }
    curtain('z', -3.95, -3.5, HW - 0.37, F1 + 0.04, F1 + 2.52);
    curtain('z', 0.3, 0.74, HW - 0.37, F1 + 0.04, F1 + 2.52);
    // pendant
    const pend = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 24, 1, true), M.shadeDark);
    pend.position.set(tx, F1 + 1.85, tz); root.add(pend);
    cyl(0.006, 0.006, C1 - F1 - 1.95, M.black, tx, (C1 + F1 + 1.95) / 2, tz, 6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), M.bulb);
    bulb.position.set(tx, F1 + 1.78, tz); root.add(bulb);
    glowSprite(tx, F1 + 1.74, tz, 0.8, 0xffc27a, 0.45);
    const l = light(tx, F1 + 1.7, tz, 0xffcf9c, 7, 7);
    // (the frosted and curtained windows get their glow planes at the end of this file)
    const P = makePerson({ top: 0xe6dccb, bottom: 0x4c5466, hair: 0x2e231c, hairStyle: 'bun', skin: 0xe0b297, glasses: true, sleeve: 'long', build: 'adult-f', handR: 'phone', handL: { pose: 'flat', roll: 0.2 } });
    dress(P, 'knit');
    const g = P.root;
    g.position.set(tx - 0.74, F1 + 0.5, tz + 0.2); g.rotation.y = Math.PI / 2;
    poseSeated(P.P, { knee: 1.5 });
    P.P.spine.rotation.x = 0.12;
    P.P.shL.rotation.set(-0.8, 0, -0.12); P.P.elL.rotation.set(-0.75, 0, 0);
    const vita = makeFlip('vita-1.jpg', 'vita-2.jpg');
    const phone = new THREE.Group();
    phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.155, 0.008), M.black));
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.069, 0.148), vita.mat);
    ps.position.z = 0.0045; phone.add(ps);
    // the phone lies in her right hand above the table edge, screen tilted up toward her eyes
    // (spine frame: x left, y up, z forward): phone centre, screen normal, phone-up, elbow side
    P.hold('R', [0, 0.336, 0.362], [0, 0.763, -0.646], [0, 0.646, 0.763], [-0.6, -1, -0.2]);
    P.P.gripR.add(phone);
    root.add(g);
    let timer = 3, phase = 0, pt = 0;
    const slide0 = slide.position.clone();
    rooms.vitatome = {
      id: 'vitatome', group: g, light: l, screens: [ps],
      update(t, dt, active) {
        const S = P.P;
        S.spine.rotation.x = 0.12 + Math.sin(t * 1.4) * 0.008;
        if (!active) return;
        timer -= dt;
        if (phase === 0) {               // reading the phone
          S.head.rotation.set(0.5, 0.18, 0);
          if (timer <= 0) { phase = 1; pt = 0; }
        } else if (phase === 1) {        // look down to the reports, slide one across
          pt += dt;
          const k = smooth(clamp(pt / 0.8, 0, 1));
          S.head.rotation.set(0.5 + k * 0.12, 0.18 - k * 0.45, 0);
          S.shL.rotation.x = -0.8 - k * 0.15;
          S.elL.rotation.y = k * 0.4;
          if (pt > 1.0 && pt < 2.2) slide.position.z = slide0.z + smooth((pt - 1.0) / 1.2) * 0.14;
          if (pt > 3.5) { phase = 2; pt = 0; }
        } else if (phase === 2) {        // back to the phone, tap to the next screen
          pt += dt;
          const k = 1 - smooth(clamp(pt / 0.7, 0, 1));
          S.head.rotation.set(0.5 + k * 0.12, 0.18 - k * 0.45, 0);
          S.shL.rotation.x = -0.8 - k * 0.15;
          S.elL.rotation.y = k * 0.4;
          S.wrR.rotation.x = pt > 0.9 && pt < 1.1 ? -0.12 : 0;
          if (pt > 1.0 && pt - dt <= 1.0) vita.flip();
          if (pt > 1.6) { phase = 0; timer = 4 + Math.random() * 3; if (Math.random() < 0.5) slide.position.copy(slide0); }
        }
      },
    };
  }

  // ============ 3. Study · dad · VsTerm ============
  {
    enter('vsterm');
    const dz = -1.8;
    box(1.95, 0.04, 0.66, M.oak, -2.6, F2 + 0.74, dz + 0.36);
    box(0.04, 0.72, 0.6, M.oak, -3.55, F2 + 0.36, dz + 0.36);
    box(0.04, 0.72, 0.6, M.oak, -1.65, F2 + 0.36, dz + 0.36);
    // MacBook
    const lap = makeLaptop();
    const mb = new THREE.Group();
    mb.position.set(-2.72, F2 + 0.762, dz + 0.4); mb.rotation.y = 0.22;
    const baseG = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.012, 0.215), M.aluLight); mb.add(baseG);
    const kb = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.1), M.black);
    kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.0065, 0.03); mb.add(kb);
    const lid = new THREE.Group(); lid.position.set(0, 0.006, -0.105); lid.rotation.x = -0.28; mb.add(lid);
    const lidB = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.205, 0.006), M.aluLight);
    lidB.position.y = 0.1025; lid.add(lidB);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.286, 0.179), lap.mat);
    scr.position.set(0, 0.104, 0.0035); lid.add(scr);
    root.add(mb);
    // brass desk lamp
    cyl(0.07, 0.08, 0.02, M.brass, -3.32, F2 + 0.77, dz + 0.3, 16);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), M.brass);
    arm.position.set(-3.3, F2 + 1.0, dz + 0.36); arm.rotation.x = 0.35; root.add(arm);
    const ls = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.13, 18, 1, true), M.brass);
    ls.position.set(-3.27, F2 + 1.22, dz + 0.5); ls.rotation.x = 0.5; root.add(ls);
    glowSprite(-3.27, F2 + 1.15, dz + 0.55, 0.5, 0xffc27a, 0.5);
    cyl(0.042, 0.036, 0.085, M.ceramicDark, -2.08, F2 + 0.803, dz + 0.5, 14);
    cyl(0.036, 0.036, 0.004, M.tea, -2.08, F2 + 0.842, dz + 0.5, 12);
    B.add(new THREE.TorusGeometry(0.026, 0.006, 6, 12, Math.PI), M.ceramicDark, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(-2.038, F2 + 0.803, dz + 0.5));
    // wall shelf over the desk: books, a small plant, a globe
    box(1.7, 0.03, 0.22, M.oak, -2.55, F2 + 1.72, dz + 0.17);
    for (let i = 0; i < 11; i++) box(0.035 + (i % 3) * 0.01, 0.21 + (i % 4) * 0.02, 0.16, [M.bookB, M.bookC, M.bookA, M.paintingA][i % 4], -3.3 + i * 0.052, F2 + 1.845 + (i % 4) * 0.01, dz + 0.16);
    cyl(0.06, 0.05, 0.1, M.terracotta, -2.25, F2 + 1.785, dz + 0.17, 12);
    plant(-2.25, F2 + 1.8, dz + 0.19, 0.17, 4);
    ball(0.085, M.globe, -1.9, F2 + 1.86, dz + 0.17, 1, 16);
    cyl(0.05, 0.06, 0.035, M.brass, -1.9, F2 + 1.752, dz + 0.17, 12);
    // books on the desk + a tall shelf on the east wall
    for (let i = 0; i < 6; i++) box(0.04, 0.24 + (i % 3) * 0.02, 0.17, [M.bookA, M.bookB, M.bookC][i % 3], -1.82 - i * 0.045, F2 + 0.88, dz + 0.16);
    box(0.32, 2.2, 1.8, M.oakDark, -1.4, F2 + 1.1, 1.4);
    for (let r = 0; r < 5; r++) for (let i = 0; i < 12; i++) box(0.22, 0.25 + ((i * 7 + r) % 4) * 0.025, 0.05 + (i % 3) * 0.012, [M.bookA, M.bookB, M.bookC, M.paintingA][(i + r) % 4], -1.48, F2 + 0.3 + r * 0.42, 0.62 + i * 0.13);
    // office chair
    cyl(0.25, 0.25, 0.06, M.black, -2.62, F2 + 0.47, -0.55, 18);
    cyl(0.03, 0.03, 0.4, M.blackMetal, -2.62, F2 + 0.24, -0.55, 8);
    box(0.46, 0.5, 0.05, M.fabricGrey, -2.62, F2 + 0.78, -0.3, 0, -0.12);
    // plant by the window
    cyl(0.14, 0.11, 0.3, M.ceramic, -3.45, F2 + 0.15, 3.9, 14);
    const l = light(-3.1, F2 + 1.4, -0.9, 0xffc48a, 4.5, 6);
    const back = light(-1.9, F2 + 2.2, 0.5, 0xffc890, 3.4, 5);   // ceiling light behind the desk: lifts his back and shoulders
    void back;
    const P = makePerson({ top: 0x6c6e72, bottom: 0x2e3440, hair: 0x1d1a18, hairStyle: 'short', skin: 0xd6a688, glasses: true, build: 'adult-m', handR: { pose: 'type', roll: 0.15 }, handL: { pose: 'type', roll: 0.15 } });
    dress(P, 'cloth');
    const g = P.root;
    g.position.set(-2.68, F2 + 0.55, -0.76); g.rotation.y = Math.PI;     // close enough for the fingers to reach the keys
    poseSeated(P.P, { knee: 1.6 });
    P.P.spine.rotation.x = 0.1;
    for (const s of ['L', 'R']) { P.P['sh' + s].rotation.set(-0.62, 0, s === 'L' ? -0.18 : 0.18); P.P['el' + s].rotation.set(-1.05, 0, 0); }
    root.add(g);
    let mode = 'type', mt = 5 + Math.random() * 3;
    rooms.vsterm = {
      id: 'vsterm', group: g, light: l, screens: [scr],
      update(t, dt, active) {
        const S = P.P;
        if (!active) { S.wrL.rotation.x = S.wrR.rotation.x = 0; return; }
        mt -= dt;
        if (mt <= 0) {
          mode = mode === 'type' ? 'think' : 'type';
          mt = mode === 'type' ? 5 + Math.random() * 4 : 2.5 + Math.random() * 2;
        }
        const typing = mode === 'type';
        lap.update(dt, typing);
        const k = typing ? 1 : 0;
        S.wrL.rotation.x = k * Math.sin(t * 23) * 0.12;
        S.wrR.rotation.x = k * Math.sin(t * 19 + 1.3) * 0.12;
        const lean = typing ? 0.1 : -0.04;
        S.spine.rotation.x += (lean - S.spine.rotation.x) * Math.min(1, dt * 2.5);
        const hy = typing ? 0.12 : 0.55 * Math.sin(t * 0.3 + 1) + 0.1;   // glances toward the window
        S.head.rotation.y += (hy - S.head.rotation.y) * Math.min(1, dt * 2);
        S.head.rotation.x = typing ? 0.22 : 0.05;
        for (const s of ['L', 'R']) {
          const target = typing ? -0.62 : -0.38;
          S['sh' + s].rotation.x += (target - S['sh' + s].rotation.x) * Math.min(1, dt * 3);
        }
      },
    };
  }

  // ============ 4. Child's room · CloudRoam on iPad ============
  {
    enter('cloudroam');
    box(0.95, 0.35, 1.9, M.fabricCream, -1.7, F2 + 0.18, -3.6);
    box(0.95, 0.08, 1.9, M.oak, -1.7, F2 + 0.02, -3.6);
    box(1.6, 0.012, 1.2, M.rugKid, 0.2, F2 + 0.006, -3.3);
    // shelf with toys
    box(0.3, 1.2, 0.9, M.oak, 2.05, F2 + 0.6, -3.0);
    for (let i = 0; i < 4; i++) box(0.12, 0.12, 0.12, [M.bookA, M.bookB, M.bookC, M.paintingA][i], 2.0, F2 + 1.27, -3.3 + i * 0.2);
    // cushion + pillows on the bay seat
    const seatY = F2 + 0.5 + 0.02;
    box(3.1, 0.1, 0.95, M.plaid, 0, seatY + 0.05, -HD - 0.3);
    for (const [mat, x, z, ry, w] of [[M.plaidPillow, -0.92, -HD - 0.45, 0.25, 0.22], [M.fabricCream, -1.38, -HD - 0.3, -0.5, 0.2]]) {
      const g = new THREE.SphereGeometry(1, 14, 10).scale(w, w * 0.78, 0.075);
      B.add(g, mat, new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationX(-0.25)).setPosition(x, seatY + 0.27, z));
    }
    // paper lantern lamp on a stool by the bay
    cyl(0.16, 0.16, 0.03, M.oak, -1.25, F2 + 0.42, -4.45, 16);
    for (const [dx, dz2] of [[-0.1, -0.1], [0.1, -0.1], [0, 0.12]]) cyl(0.015, 0.015, 0.42, M.oak, -1.25 + dx, F2 + 0.21, -4.45 + dz2, 6);
    { const lan = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12), M.paperLantern); lan.scale.y = 1.15; lan.position.set(-1.25, F2 + 0.62, -4.45); root.add(lan); }
    glowSprite(-1.25, F2 + 0.62, -4.45, 0.9, 0xffc27a, 0.45);
    // hanging hang-glider model
    const glider = new THREE.Group();
    const wing = new THREE.Shape(); wing.moveTo(0, 0.35); wing.lineTo(0.55, -0.12); wing.lineTo(0, -0.02); wing.lineTo(-0.55, -0.12); wing.closePath();
    const wm = new THREE.Mesh(new THREE.ShapeGeometry(wing), M.sail);
    wm.rotation.x = -Math.PI / 2; glider.add(wm);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.5), M.oak); glider.add(keel);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.45, 4), M.black); str.position.y = 0.23; glider.add(str);
    glider.position.set(0.2, C2 - 0.5, -3.3); glider.rotation.x = 0.1;
    root.add(glider);
    const l = light(0.1, F2 + 2.2, -3.2, 0xffbd85, 5, 6);
    const pad = makeIPad();
    const P = makePerson({ top: 0x76826f, bottom: 0x62636b, hair: 0x1a1512, hairStyle: 'kid', skin: 0xe3b79c, shoe: 0xcfcac0, scale: 0.7, build: 'child', handR: 'hold', handL: 'hold' });   // shoe colour = socks: nobody wears shoes on the window seat
    dress(P, 'knit');
    const g = P.root;
    g.position.set(0.8, seatY + 0.15, -HD - 0.32); g.rotation.y = -Math.PI / 2;
    poseCrossLegged(P.P);
    P.P.spine.rotation.x = 0.12;
    const ipad = new THREE.Group();
    ipad.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.18, 0.008), M.black));
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.168), pad.mat);
    ps.position.z = 0.0045; ipad.add(ps);
    ipad.rotation.set(1.0, Math.PI, 0); ipad.scale.setScalar(1 / 0.7);
    // The iPad and both hands move as one. The hands are placed from the iPad's own frame
    // (spine coordinates: centre, normal toward the face, u to the child's left, v to the top
    // edge) and placed again whenever the child steers by turning it about its normal:
    // palms behind the side edges, fingers flat on the back, thumbs wrapped onto the bezel.
    const padHW = 0.125 / 0.7, padC = V(0.035, 0.28, 0.42);
    const padN = V(0, Math.sin(1.0), -Math.cos(1.0)), padU0 = V(1, 0, 0), padV0 = V(0, Math.cos(1.0), Math.sin(1.0));
    const padU = V(0, 0, 0), padV = V(0, 0, 0), padW = V(0, 0, 0), padF = V(0, 0, 0);
    const padHint = { L: [1, -0.7, -0.3], R: [-1, -0.7, -0.3] };
    const ipadHolder = new THREE.Group(); ipadHolder.position.copy(padC); ipadHolder.add(ipad);
    P.P.spine.add(ipadHolder);
    const holdPad = (psi) => {
      const c = Math.cos(psi), sn = Math.sin(psi);
      padU.copy(padU0).multiplyScalar(c).addScaledVector(padV0, -sn);
      padV.copy(padV0).multiplyScalar(c).addScaledVector(padU0, sn);
      ipadHolder.quaternion.setFromAxisAngle(padN, psi);
      for (const side of ['L', 'R']) {
        const k = side === 'L' ? 1 : -1;
        // wrists below the lower corners, 3 cm outside the edge; fingers run inward and up at 45°
        padW.copy(padC).addScaledVector(padU, k * (padHW + 0.03)).addScaledVector(padV, -0.1).addScaledVector(padN, -0.027);
        padF.copy(padU).multiplyScalar(-k * 0.697).addScaledVector(padV, 0.717);
        P.handAt(side, padW, padF, padN, padHint[side]);
      }
    };
    holdPad(0);
    root.add(g);
    glowSprite(0.4, seatY + 0.55, -HD - 0.32, 0.6, 0x9fc8ff, 0.25);
    let bounce = 0, nextBounce = 6;
    rooms.cloudroam = {
      id: 'cloudroam', group: g, light: l, screens: [ps], pad,
      update(t, dt, active) {
        glider.rotation.y = Math.sin(t * 0.15) * 0.5;
        const S = P.P;
        if (!active) { pad.pause(); return; }
        pad.play();
        const steer = Math.sin(t * 0.9) * 0.1 + Math.sin(t * 2.3) * 0.035;
        S.spine.rotation.z = steer;
        S.spine.rotation.x = 0.12 + Math.sin(t * 0.5) * 0.03;
        holdPad(-steer * 0.9);
        S.head.rotation.z = -steer * 0.5;
        S.head.rotation.x = 0.35;
        nextBounce -= dt;
        if (nextBounce <= 0) { bounce = 1; nextBounce = 7 + Math.random() * 8; }
        if (bounce > 0) { bounce = Math.max(0, bounce - dt * 1.4); g.position.y = seatY + 0.15 + Math.abs(Math.sin(bounce * Math.PI * 3)) * 0.03 * bounce; }
      },
    };
  }

  // ============ 5. Attic shrine · grandma · HomeAltar ============
  {
    enter('homealtar');
    // tatami platform under the dormer
    box(2.4, 0.3, 2.2, M.tatami, 2.2, F3 + 0.15, 0.3);
    // low oak altar table on two slab legs
    box(1.05, 0.05, 0.46, M.oak, 2.2, F3 + 0.575, -0.52);
    for (const dx of [-0.42, 0.42]) box(0.07, 0.25, 0.4, M.oak, 2.2 + dx, F3 + 0.425, -0.52);
    // exposed rafters under the east slope
    for (const z of [-2.4, -1.58, -0.86, 1.46, 2.2, 3.0]) {
      // rafters follow the real roof, so they are placed in real coordinates
      const x0 = 0.35, x1 = z > DORMER.z0 - 0.05 && z < DORMER.z1 + 0.05 ? DORMER.xBack - 0.05 : HWN - 0.3, len = (x1 - x0) / Math.cos(PITCH), xm = (x0 + x1) / 2;
      mainB.box(len, 0.13, 0.07, M.oak, xm, roofY(xm) - 0.09, z, 0, 0, -PITCH);
    }
    const altar = makeFlip('altar-1.jpg', 'altar-2.jpg');
    const tab = new THREE.Group();
    tab.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.012), M.black));
    const ts = new THREE.Mesh(new THREE.PlaneGeometry(0.184, 0.384), altar.mat);
    ts.position.z = 0.0065; tab.add(ts);
    tab.position.set(2.2, F3 + 0.82, -0.62); tab.rotation.x = -0.12;
    root.add(tab);
    // oil lamp, flower, cushion
    cyl(0.045, 0.03, 0.05, M.brass, 1.88, F3 + 0.625, -0.45, 12);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.flame);
    flame.scale.set(1, 2.2, 1); flame.position.set(1.88, F3 + 0.675, -0.45); root.add(flame);
    const fg = glowSprite(1.88, F3 + 0.68, -0.45, 0.35, 0xffa040, 0.8);
    cyl(0.025, 0.035, 0.14, M.ceramic, 2.52, F3 + 0.67, -0.5, 10);
    // a white lily: six long petals opening from the stem top, two leaves
    {
      const fx = 2.5, fy = F3 + 0.87, fz = -0.5;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3, tilt = 0.95 + (i % 2) * 0.2;
        const g = new THREE.SphereGeometry(1, 8, 6).scale(0.014, 0.05, 0.006).translate(0, 0.045, 0);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(fx, fy, fz), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, a, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
        B.add(g, M.blossomWhite, m);
      }
      ball(0.008, M.brass, fx, fy + 0.02, fz, 1.5, 6);
      for (const [ry, y] of [[0.5, 0.74], [3.4, 0.79]]) {
        const g = new THREE.SphereGeometry(1, 8, 6).scale(0.012, 0.055, 0.004).translate(0, 0.05, 0);
        B.add(g, M.leafStem, new THREE.Matrix4().compose(new THREE.Vector3(fx + 0.005, F3 + y, fz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.8, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
      }
    }
    cyl(0.004, 0.004, 0.22, M.leafStem, 2.5, F3 + 0.76, -0.5, 4);
    cyl(0.24, 0.26, 0.08, M.fabricRed, 2.2, F3 + 0.34, 0.42, 20);
    const l = light(2.0, F3 + 0.95, -0.25, 0xffa65a, 3.2, 4.5);
    const sky = light(-1.4, F3 + 2.4, -2.6, 0x7088b8, 1.0, 5);
    void sky;
    const P = makePerson({ top: 0x7a565c, bottom: 0x3a3438, hair: 0xc9c4bc, hairStyle: 'bun', skin: 0xd6a98d, cardigan: true, build: 'elder-f', handR: 'pray', handL: 'pray' });
    dress(P, 'knit');
    const g = P.root;
    g.position.set(2.2, F3 + 0.3 + 0.24, 0.5); g.rotation.y = Math.PI;
    poseKneeling(P.P);
    // palms together in front of the chest, fingertips just under the chin (spine frame)
    P.handAt('R', [-0.0143, 0.365, 0.25], [0, 0.95, 0.31], [1, 0, 0], [-0.45, -1, 0.15]);
    P.handAt('L', [0.0143, 0.365, 0.25], [0, 0.95, 0.31], [-1, 0, 0], [0.45, -1, 0.15]);
    root.add(g);
    let bt = 0, next = 3;
    rooms.homealtar = {
      id: 'homealtar', group: g, light: l, screens: [ts],
      update(t, dt, active) {
        const f = 0.85 + Math.sin(t * 13) * 0.06 + Math.sin(t * 7.7) * 0.06 + Math.sin(t * 23) * 0.03;
        l.intensity = 3.2 * f; fg.material.opacity = 0.7 * f; flame.scale.y = 2.2 * f;
        if (!active) return;
        const S = P.P;
        next -= dt;
        if (next <= 0 && bt === 0) bt = 0.0001;
        if (bt > 0) {
          bt += dt / 3.2;
          const k = Math.sin(Math.min(1, bt) * Math.PI);
          S.spine.rotation.x = 0.05 + k * 0.42;
          S.head.rotation.x = 0.1 + k * 0.25;
          if (bt >= 1) { bt = 0; next = 6 + Math.random() * 4; if (Math.random() < 0.5) altar.flip(); }
        } else {
          S.spine.rotation.x = 0.05 + Math.sin(t * 1.2) * 0.006;
          S.head.rotation.x = 0.1;
        }
      },
    };
  }

  // ============ the other windows: curtains and soft glow ============
  {
    enter('south');
    // south first-floor room behind the balcony: sheer curtains, a paper lantern
    const cur = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.45), M.sheer);
    cur.position.set(0.9, F2 + 1.3, HD - 0.4); root.add(cur);
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.8), M.curtainGlow);
    backWall.position.set(1.25, F2 + 1.4, 2.08); root.add(backWall);
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), M.paperLantern);
    lan.position.set(0.9, F2 + 2.1, 3.6); root.add(lan);
    glowSprite(0.9, F2 + 2.1, 3.6, 1.0, 0xffc27a, 0.4);
    // every window without a room behind it: a warm plane just inside the glass
    leave();
    for (const side of ['S', 'N', 'E', 'W']) for (const o of OPEN[side]) {
      if (!(o.frost || o.blind || o.curtain)) continue;
      let a = sideU(side, o.h0), b = sideU(side, o.h1);
      if (a > b) [a, b] = [b, a];
      mainB.add(new THREE.PlaneGeometry(b - a + 0.3, o.v1 - o.v0 + 0.3), M.curtainGlow,
        sideMatrix(side).multiply(new THREE.Matrix4().makeTranslation((a + b) / 2, (o.v0 + o.v1) / 2, -0.14)));
    }
  }

  leave();
  const meshes = B.build(root, { castShadow: false, receiveShadow: false });
  return { rooms, root, meshes };
}
