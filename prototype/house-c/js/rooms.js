// The five rooms: furniture, the person, the product screen, one warm light, a fixed
// room-mode camera, and a small behaviour loop that makes person and product interact.
import * as THREE from '../../../vendor/three.module.min.js';
import { Batch, worldUV, TEX, clamp, smooth } from './util.js';
import { F1, F2, F3, HW, HD } from './house.js';
import { makePerson, poseSeated, poseCrossLegged, poseKneeling } from './people.js';
import { makeTV, makeLaptop, makeIPad, makeFlip, labReport, folderLabel } from './screens.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Fixed camera per room (position, look target). Look-around limits are applied in main.js.
export const ROOM_CAMS = {
  vstv: { pos: V(0.82, F1 + 1.62, 2.02), target: V(-3.7, F1 + 1.2, 3.25), fov: 42 },
  vsterm: { pos: V(-2.12, F2 + 1.36, -0.38), target: V(-2.86, F2 + 0.84, -1.5), fov: 40 },
  cloudroam: { pos: V(1.3, F2 + 1.5, -4.9), target: V(0.4, F2 + 0.8, -5.4), fov: 42 },
  homealtar: { pos: V(3.05, F3 + 1.22, 0.98), target: V(2.08, F3 + 0.72, -0.62), fov: 44 },
  vitatome: { pos: V(0.72, F1 + 1.95, -2.42), target: V(2.2, F1 + 0.74, -1.42), fov: 44 },
};

export function buildRooms(scene, M, quality) {
  const rooms = {};
  const B = new Batch();
  const root = new THREE.Group(); root.name = 'rooms'; scene.add(root);
  const box = (w, h, d, mat, x, y, z, ry = 0, rx = 0, rz = 0) => B.box(w, h, d, mat, x, y, z, ry, rx, rz);
  const cyl = (r0, r1, h, mat, x, y, z, seg = 16) => B.add(new THREE.CylinderGeometry(r0, r1, h, seg), mat, new THREE.Matrix4().makeTranslation(x, y, z));
  const floor = (x0, x1, z0, z1, y, mat = M.planks) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) * 0.5, uv.getY(i) * (z1 - z0) * 0.5);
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

  // ============ partitions shared by all rooms ============
  // ground floor
  wallZ(1.2, -HW + 0.25, HW - 0.25, F1, C1);                 // living | dining
  wallX(1.0, 1.2, HD - 0.25, F1, C1);                          // living | hall
  wallX(-0.5, -HD + 0.25, 1.2, F1, C1);                        // dining | utility
  // first floor
  wallZ(-1.8, -HW + 0.25, HW - 0.25, F2, C2);                  // study/bed | child
  wallX(-1.2, -1.8, HD - 0.25, F2, C2);                        // study | south room
  wallZ(2.0, -1.2, HW - 0.25, F2, C2);                         // south room | east bedroom
  wallX(-2.25, -HD + 0.25, -1.8, F2, C2);                      // closet | child
  wallX(2.25, -HD + 0.25, -1.8, F2, C2);                       // child | east bedroom
  floor(-HW + 0.25, HW - 0.25, -HD + 0.25, HD - 0.25, F1);
  floor(-HW + 0.25, HW - 0.25, -HD + 0.25, HD - 0.25, F2);
  floor(-HW + 0.25, HW - 0.25, -HD + 0.25, HD - 0.25, F3, M.planksPale);

  // ============ 1. Living room · grandpa · VsTV ============
  {
    const tv = makeTV();
    const tz = 3.05, ty = F1 + 1.45;
    box(0.05, 0.86, 1.5, M.black, -HW + 0.29, ty, tz);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.81), tv.mat);
    scr.rotation.y = Math.PI / 2; scr.position.set(-HW + 0.32, ty, tz); root.add(scr);
    const ov = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.81), tv.ovMat);
    ov.rotation.y = Math.PI / 2; ov.position.set(-HW + 0.322, ty, tz); ov.renderOrder = 3; root.add(ov);
    // console, rug, coffee table, tea
    box(0.42, 0.44, 1.9, M.oakDark, -HW + 0.48, F1 + 0.22, tz);
    box(0.4, 0.02, 1.86, M.black, -HW + 0.48, F1 + 0.23, tz);
    box(2.6, 0.012, 2.0, M.rug, -1.95, F1 + 0.006, 3.0);
    box(0.62, 0.04, 1.0, M.oak, -1.6, F1 + 0.4, 3.75);
    for (const [dx, dz] of [[-0.26, -0.44], [0.26, -0.44], [-0.26, 0.44], [0.26, 0.44]]) box(0.04, 0.38, 0.04, M.oak, -1.6 + dx, F1 + 0.19, 3.75 + dz);
    cyl(0.07, 0.08, 0.1, M.ceramic, -1.55, F1 + 0.47, 3.6, 14);
    cyl(0.035, 0.03, 0.05, M.ceramic, -1.72, F1 + 0.445, 3.85, 10);
    cyl(0.035, 0.03, 0.05, M.ceramic, -1.45, F1 + 0.445, 3.95, 10);
    // armchair (green fabric), facing west
    const ax = -0.45, az = tz;
    box(0.78, 0.42, 0.82, M.fabricGreen, ax, F1 + 0.21, az);
    box(0.2, 0.86, 0.86, M.fabricGreen, ax + 0.36, F1 + 0.6, az, 0, 0, -0.12);
    box(0.78, 0.6, 0.14, M.fabricGreen, ax, F1 + 0.52, az - 0.42);
    box(0.78, 0.6, 0.14, M.fabricGreen, ax, F1 + 0.52, az + 0.42);
    // floor lamp + plant + painting
    cyl(0.015, 0.015, 1.45, M.blackMetal, 0.1, F1 + 0.72, 4.3, 8);
    cyl(0.16, 0.16, 0.02, M.blackMetal, 0.1, F1 + 0.01, 4.3, 16);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.3, 20, 1, true), M.shade);
    shade.position.set(0.1, F1 + 1.55, 4.3); root.add(shade);
    glowSprite(0.1, F1 + 1.5, 4.3, 0.9, 0xffc27a, 0.5);
    cyl(0.17, 0.13, 0.36, M.ceramicDark, -3.3, F1 + 0.18, 4.35, 16);
    box(1.0, 0.7, 0.03, M.paintingA, -1.6, F1 + 1.65, 1.27);
    const l = light(-0.4, F1 + 2.1, 4.0, 0xffb46b, 7, 7.5);
    const tvGlow = light(-3.0, ty, tz, 0x8fb0d0, 1.6, 3.2);
    const P = makePerson({ top: 0x8a7458, bottom: 0x6f6a62, hair: 0xb8b4ad, hairStyle: 'grey', skin: 0xd3a487, glasses: true, cardigan: true });
    const g = P.root;
    g.position.set(ax - 0.02, F1 + 0.5, az); g.rotation.y = -Math.PI / 2;
    poseSeated(P.P, { knee: 1.45 });
    P.P.spine.rotation.x = -0.18;
    P.P.shR.rotation.set(-0.25, 0, 0.12); P.P.elR.rotation.set(-1.05, 0, 0);
    P.P.shL.rotation.set(-0.3, 0, -0.1); P.P.elL.rotation.set(-1.15, 0.3, 0);
    const remote = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.17), M.black);
    remote.position.set(0, -0.07, 0.06); remote.rotation.x = Math.PI / 2;
    P.P.wrR.add(remote);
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
    const tx = 2.1, tz = -1.7;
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
    cyl(0.04, 0.035, 0.09, M.ceramic, tx - 0.25, F1 + 0.81, tz - 0.45, 12);
    // pendant
    const pend = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 24, 1, true), M.shadeDark);
    pend.position.set(tx, F1 + 1.85, tz); root.add(pend);
    cyl(0.006, 0.006, C1 - F1 - 1.95, M.black, tx, (C1 + F1 + 1.95) / 2, tz, 6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), M.bulb);
    bulb.position.set(tx, F1 + 1.78, tz); root.add(bulb);
    glowSprite(tx, F1 + 1.74, tz, 0.8, 0xffc27a, 0.45);
    const l = light(tx, F1 + 1.7, tz, 0xffbf80, 7, 7);
    // utility room behind frosted glass: just a warm glow plane
    const fr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.4), M.curtainGlow);
    fr.rotation.y = Math.PI / 2; fr.position.set(-HW + 0.55, 1.95, -3.1); root.add(fr);
    const P = makePerson({ top: 0xe6dccb, bottom: 0x4c5466, hair: 0x2e231c, hairStyle: 'bun', skin: 0xe0b297, glasses: true, sleeve: 'long' });
    const g = P.root;
    g.position.set(tx - 0.74, F1 + 0.5, tz + 0.2); g.rotation.y = Math.PI / 2;
    poseSeated(P.P, { knee: 1.5 });
    P.P.spine.rotation.x = 0.12;
    P.P.shR.rotation.set(-0.55, 0, 0.1); P.P.elR.rotation.set(-1.0, 0, 0);
    P.P.shL.rotation.set(-0.8, 0, -0.12); P.P.elL.rotation.set(-0.75, 0, 0);
    const vita = makeFlip('vita-1.jpg', 'vita-2.jpg');
    const phone = new THREE.Group();
    phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.155, 0.008), M.black));
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.069, 0.148), vita.mat);
    ps.position.z = 0.0045; phone.add(ps);
    // the phone sits in her right hand just above the table, screen tilted up toward her
    {
      const n = new THREE.Vector3(-0.55, 1, 0.1).normalize();
      const up = new THREE.Vector3(1, 0, -0.15); up.addScaledVector(n, -up.dot(n)).normalize();
      const right = new THREE.Vector3().crossVectors(up, n);
      phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
      phone.position.set(tx - 0.36, F1 + 0.86, tz + 0.2);
      root.add(phone);
    }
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
    cyl(0.07, 0.06, 0.1, M.ceramicDark, -2.05, F2 + 0.81, dz + 0.5, 12);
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
    const l = light(-3.1, F2 + 1.4, -0.9, 0xffb46b, 4.5, 6);
    const back = light(-2.4, F2 + 2.3, 2.4, 0xffc890, 2.2, 5);
    void back;
    const P = makePerson({ top: 0x48523f, bottom: 0x2e3440, hair: 0x1d1a18, hairStyle: 'short', skin: 0xd6a688, glasses: true });
    const g = P.root;
    g.position.set(-2.62, F2 + 0.55, -0.55); g.rotation.y = Math.PI;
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
    box(0.95, 0.35, 1.9, M.fabricCream, -1.7, F2 + 0.18, -3.6);
    box(0.95, 0.08, 1.9, M.oak, -1.7, F2 + 0.02, -3.6);
    box(1.6, 0.012, 1.2, M.rugKid, 0.2, F2 + 0.006, -3.3);
    // shelf with toys
    box(0.3, 1.2, 0.9, M.oak, 2.05, F2 + 0.6, -3.0);
    for (let i = 0; i < 4; i++) box(0.12, 0.12, 0.12, [M.bookA, M.bookB, M.bookC, M.paintingA][i], 2.0, F2 + 1.27, -3.3 + i * 0.2);
    // cushion + pillows on the bay seat
    const seatY = F2 + 0.5 + 0.02;
    box(3.1, 0.1, 0.95, M.fabricCream, 0, seatY + 0.05, -HD - 0.3);
    box(0.4, 0.3, 0.14, M.fabricBlue, 1.38, seatY + 0.25, -HD - 0.35, 0.3);
    box(0.35, 0.28, 0.12, M.fabricGreen, -1.35, seatY + 0.24, -HD - 0.3, -0.4);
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
    const P = makePerson({ top: 0xe0b33f, bottom: 0x3e5a7a, hair: 0x1a1512, hairStyle: 'kid', skin: 0xe3b79c, scale: 0.7 });
    const g = P.root;
    g.position.set(0.8, seatY + 0.15, -HD - 0.32); g.rotation.y = -Math.PI / 2;
    poseCrossLegged(P.P);
    for (const s of ['L', 'R']) { P.P['sh' + s].rotation.set(-0.9, 0, s === 'L' ? -0.35 : 0.35); P.P['el' + s].rotation.set(-0.85, 0, s === 'L' ? 0.45 : -0.45); }
    const ipad = new THREE.Group();
    ipad.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.18, 0.008), M.black));
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.236, 0.168), pad.mat);
    ps.position.z = 0.0045; ipad.add(ps);
    ipad.position.set(0.06, 0.28, 0.42); ipad.rotation.set(1.0, Math.PI, 0); ipad.scale.setScalar(1 / 0.7);
    const ipadHolder = new THREE.Group(); ipadHolder.add(ipad);
    P.P.spine.add(ipadHolder);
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
        ipadHolder.rotation.z = steer * 1.3;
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
    // tatami platform under the dormer
    box(2.4, 0.3, 2.2, M.tatami, 2.2, F3 + 0.15, 0.3);
    box(0.9, 0.3, 0.42, M.oakDark, 2.2, F3 + 0.45, -0.52);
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
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.ceramic);
    flower.position.set(2.5, F3 + 0.86, -0.5); root.add(flower);
    cyl(0.004, 0.004, 0.2, M.leafStem, 2.51, F3 + 0.76, -0.5, 4);
    cyl(0.24, 0.26, 0.08, M.fabricRed, 2.2, F3 + 0.34, 0.42, 20);
    const l = light(2.0, F3 + 0.95, -0.25, 0xffa65a, 3.2, 4.5);
    const sky = light(-1.4, F3 + 2.4, -2.6, 0x7088b8, 1.0, 5);
    void sky;
    const P = makePerson({ top: 0x5b3f44, bottom: 0x3a3438, hair: 0xc9c4bc, hairStyle: 'bun', skin: 0xd6a98d, cardigan: true });
    const g = P.root;
    g.position.set(2.2, F3 + 0.3 + 0.24, 0.5); g.rotation.y = Math.PI;
    poseKneeling(P.P);
    for (const s of ['L', 'R']) { P.P['sh' + s].rotation.set(-0.42, 0, s === 'L' ? -0.38 : 0.38); P.P['el' + s].rotation.set(-1.95, 0, s === 'L' ? 0.5 : -0.5); }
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
    // south first-floor room behind the balcony: sheer curtains, a paper lantern
    const cur = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.45), M.sheer);
    cur.position.set(0.9, F2 + 1.3, HD - 0.4); root.add(cur);
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.8), M.curtainGlow);
    backWall.position.set(1.25, F2 + 1.4, 2.08); root.add(backWall);
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), M.paperLantern);
    lan.position.set(0.9, F2 + 2.1, 3.6); root.add(lan);
    glowSprite(0.9, F2 + 2.1, 3.6, 1.0, 0xffc27a, 0.4);
    // east bedroom curtain
    const c2 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.5), M.curtainGlow);
    c2.rotation.y = -Math.PI / 2; c2.position.set(HW - 0.35, F2 + 1.6, -1.55); root.add(c2);
  }

  const meshes = B.build(root, { castShadow: false, receiveShadow: false });
  return { rooms, root, meshes };
}
