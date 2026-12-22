// The launch from the lake, with a gasbag over it: the mahogany runabout of boat.js hangs
// under a small striped envelope, moored at the jetty. Also the shape of the airship that
// passes in the distance.
import * as THREE from '../../vendor/three.module.min.js';
import { Batch } from './util.js';
import { buildBoat } from './boat.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const L = 9.4, RAD = 1.42;
const radius = (u) => RAD * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 1.0 - 0.18 * (1 - u)))), 0.62);      // u: 0 stern … 1 bow

// v runs round the envelope: 0 at the bottom, 0.25 to starboard (+x), 0.5 on top
export function envelope(nu = 40, nv = 28) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = 0.5 - 0.5 * Math.cos(i / nu * Math.PI), a = j / nv * 6.28318, r = radius(u) * (1 + 0.012 * Math.abs(Math.sin(a * 8)) - 0.006);
    pos.push(Math.sin(a) * r, -Math.cos(a) * r, (u - 0.5) * L); uv.push(u, j / nv);
    if (i < nu && j < nv) { const A = i * (nv + 1) + j, B = A + nv + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function skin() {
  const w = 1024, h = 512, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = '#efe5d0'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#b4552c'; x.fillRect(0, 0, w * 0.13, h); x.fillRect(w * 0.9, 0, w, h); x.fillRect(w * 0.16, 0, 10, h); x.fillRect(w * 0.87, 0, 10, h);
  x.fillStyle = 'rgba(90,60,30,0.16)'; for (let i = 0; i < 16; i++) x.fillRect(0, i * h / 16, w, 1.6);
  for (let i = 1; i < 12; i++) { x.fillStyle = 'rgba(90,60,30,0.10)'; x.fillRect(i * w / 12, 0, 2, h); }
  // the name, once on each side; the canvas is wrapped round, so each needs its own mirroring
  x.fillStyle = '#2b2a2c'; x.font = '900 92px "Noto Serif SC", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const [v, sx, sy] of [[0.75, 1, 1], [0.25, -1, -1]]) { x.save(); x.translate(w * 0.5, h * v); x.scale(sx, sy); x.fillText('I B X Q', 0, 0); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildAirship({ M, rope }) {
  const { boat, bow, stern, beam } = buildBoat({ M });
  const g = new THREE.Group(); g.add(boat);
  const map = skin(), bag = new THREE.MeshStandardMaterial({ map, roughness: 0.8 }); bag.envMapIntensity = 0.4;
  document.fonts?.load?.('900 92px "Noto Serif SC"', 'IBXQ').then(() => { map.image = skin().image; map.needsUpdate = true; }).catch(() => {});
  const Y = 3.55, env = new THREE.Mesh(envelope(), bag); env.position.set(0, Y, -0.1); env.castShadow = true; g.add(env);
  const B = new Batch();
  const line = (a, b, r = 0.012) => B.add(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 5), rope, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), b.clone().sub(a).normalize()), V3(1, 1, 1)));
  // slings: hoops round the bag, lines down to the gunwale
  for (const z of [-2.6, -1.2, 0.3, 1.7]) {
    const u = (z + 0.1) / L + 0.5, r = radius(u) + 0.012;
    B.add(new THREE.TorusGeometry(r, 0.016, 5, 36), rope, new THREE.Matrix4().makeTranslation(0, Y, z));
    for (const s of [-1, 1]) line(V3(s * r * 0.94, Y - r * 0.36, z), V3(s * (beam / 2 - 0.12) * (z > 1 ? 0.86 : 1), 0.66, z * 0.92));
  }
  // tail fins, and a screw on a bracket behind the transom
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(1.9, 0.15); fin.quadraticCurveTo(1.0, 1.25, -0.25, 1.35); fin.lineTo(-0.5, 0.25);
  const cloth = new THREE.MeshStandardMaterial({ color: 0xb4552c, roughness: 0.85, side: THREE.DoubleSide }); cloth.envMapIntensity = 0.4;
  for (let k = 0; k < 4; k++) B.add(new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: false }).translate(0, 0.42, -0.025).rotateY(-Math.PI / 2), cloth, new THREE.Matrix4().makeRotationZ(k * Math.PI / 2 + Math.PI / 4).setPosition(0, Y, -L / 2 + 0.55));
  B.add(new THREE.CylinderGeometry(0.17, 0.12, 0.6, 14).rotateX(Math.PI / 2), M.brass, new THREE.Matrix4().makeTranslation(0, 0.95, -3.45)); B.box(0.06, 0.6, 0.08, M.brass, 0, 0.7, -3.3);
  B.build(g, { castShadow: true });
  const prop = new THREE.Group(), PB = new Batch();
  for (let k = 0; k < 3; k++) PB.add(new THREE.BoxGeometry(0.13, 0.62, 0.02).translate(0, 0.36, 0), M.oakDark, new THREE.Matrix4().makeRotationZ(k * 2.094).multiply(new THREE.Matrix4().makeRotationY(0.4)));
  PB.add(new THREE.SphereGeometry(0.075, 10, 8), M.brass); PB.build(prop); prop.position.set(0, 0.95, -3.8); g.add(prop);
  return { ship: g, bow, stern, beam, prop };
}
