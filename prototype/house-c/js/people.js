// Segmented people: rigid parts on a small joint hierarchy, no skinning. Each frame only
// a few joint rotations change, so five animated people cost next to nothing.
// Local forward is +z, root sits at the pelvis.
import * as THREE from '../../../vendor/three.module.min.js';

const capCache = new Map();
function cap(r, len) {
  const k = r + ':' + len;
  if (!capCache.has(k)) capCache.set(k, new THREE.CapsuleGeometry(r, len, 4, 12));
  return capCache.get(k);
}
const sphere = new THREE.SphereGeometry(1, 20, 14);
const hairCap = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);

export function makePerson(o) {
  const M = {
    skin: new THREE.MeshStandardMaterial({ color: o.skin || 0xd7a68a, roughness: 0.7 }),
    top: new THREE.MeshStandardMaterial({ color: o.top, roughness: 0.92 }),
    bottom: new THREE.MeshStandardMaterial({ color: o.bottom, roughness: 0.9 }),
    hair: new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.75 }),
    shoe: new THREE.MeshStandardMaterial({ color: o.shoe || 0x2b2622, roughness: 0.6 }),
  };
  const s = o.scale || 1;
  const P = {};
  const root = new THREE.Group();
  const add = (parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = false; m.receiveShadow = false;
    parent.add(m);
    return m;
  };
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  // pelvis + legs
  add(root, cap(0.12, 0.16), M.bottom, 0, 0.02, 0, 1.25, 0.8, 0.9).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const hip = joint(root, side * 0.1, 0, 0);
    add(hip, cap(0.075, 0.3), M.bottom, 0, -0.2, 0);
    const knee = joint(hip, 0, -0.42, 0);
    add(knee, cap(0.058, 0.3), M.bottom, 0, -0.2, 0);
    const ankle = joint(knee, 0, -0.42, 0);
    add(ankle, new THREE.BoxGeometry(0.1, 0.07, 0.24), M.shoe, 0, -0.02, 0.06);
    P[side < 0 ? 'hipR' : 'hipL'] = hip;
    P[side < 0 ? 'kneeR' : 'kneeL'] = knee;
    P[side < 0 ? 'ankleR' : 'ankleL'] = ankle;
  }
  // spine → chest
  const spine = joint(root, 0, 0.08, 0);
  P.spine = spine;
  const chest = add(spine, cap(0.165, 0.28), M.top, 0, 0.24, 0, 1.12, 1, 0.72);
  P.chestMesh = chest;
  if (o.cardigan) add(spine, cap(0.17, 0.12), M.top, 0, 0.42, 0, 1.25, 0.6, 0.78);
  const neck = joint(spine, 0, 0.5, 0);
  add(neck, cap(0.05, 0.06), M.skin, 0, 0.02, 0);
  const head = joint(neck, 0, 0.1, 0);
  P.head = head;
  add(head, sphere, M.skin, 0, 0.06, 0.01, 0.095, 0.118, 0.105);
  // nose + ears hint
  add(head, sphere, M.skin, 0, 0.045, 0.105, 0.018, 0.026, 0.02);
  for (const sx of [-1, 1]) add(head, sphere, M.skin, sx * 0.093, 0.055, -0.005, 0.015, 0.03, 0.02);
  // hair
  const hs = o.hairStyle || 'short';
  if (hs === 'short' || hs === 'grey') {
    add(head, hairCap, M.hair, 0, 0.065, -0.004, 0.102, 0.125, 0.112).rotation.x = -0.25;
  } else if (hs === 'bun') {
    add(head, hairCap, M.hair, 0, 0.062, -0.006, 0.103, 0.126, 0.113).rotation.x = -0.35;
    add(head, sphere, M.hair, 0, 0.13, -0.1, 0.055, 0.05, 0.05);
  } else if (hs === 'kid') {
    add(head, hairCap, M.hair, 0, 0.062, -0.002, 0.104, 0.13, 0.115).rotation.x = -0.15;
  }
  if (o.glasses) {
    const gm = new THREE.MeshStandardMaterial({ color: 0x2a2420, metalness: 0.4, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.003, 6, 16), gm);
      r.position.set(sx * 0.036, 0.07, 0.1);
      head.add(r);
    }
  }
  // arms
  for (const side of [-1, 1]) {
    const sh = joint(spine, side * 0.2, 0.42, 0);
    add(sh, cap(0.052, 0.22), M.top, 0, -0.14, 0);
    const el = joint(sh, 0, -0.28, 0);
    add(el, cap(0.044, 0.2), o.sleeve === 'short' ? M.skin : M.top, 0, -0.13, 0);
    const wr = joint(el, 0, -0.26, 0);
    add(wr, cap(0.034, 0.06), M.skin, 0, -0.05, 0.005, 1.1, 1, 0.65);
    P[side < 0 ? 'shR' : 'shL'] = sh;
    P[side < 0 ? 'elR' : 'elL'] = el;
    P[side < 0 ? 'wrR' : 'wrL'] = wr;
  }
  root.scale.setScalar(s);
  root.userData.parts = P;
  return { root, P, M };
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
