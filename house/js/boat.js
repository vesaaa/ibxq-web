// The launch at the jetty, which now hangs under a gasbag (airship.js): a varnished mahogany runabout of the classic kind. Planked decks
// with pale seams, a cream waterline and cream benches, a raked wraparound windscreen in a
// chrome frame, chrome rail and fittings. Four draw calls (wood, cream, chrome, glass).
//
// Local frame: bow towards +z, y = 0 is the waterline. She was built for a lake, whose
// flat sheet passed straight through the hull; so the cockpit sole sits above 0.
import * as THREE from '../../vendor/three.module.min.js';
import { Batch } from './util.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const T4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(1, 1, 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One tile is one plank: mahogany with a little streaking, a pale seam along one edge.
// Surfaces that should show no seams keep their v inside the tile.
function plankTexture() {
  const w = 256, h = 64, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d');
  x.fillStyle = '#6b2f18'; x.fillRect(0, 0, w, h);
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const y = R() * h, len = 40 + R() * 180, x0 = R() * w, dark = R() < 0.6;
    x.fillStyle = dark ? `rgba(48,16,6,${0.06 + R() * 0.14})` : `rgba(190,104,58,${0.05 + R() * 0.1})`;
    for (const dx of [0, -w]) x.fillRect(x0 + dx, y, len, 0.6 + R() * 1.6);
  }
  x.fillStyle = '#dcc9a2'; x.fillRect(0, 0, w, 4);
  x.fillStyle = 'rgba(40,14,6,0.35)'; x.fillRect(0, 4, w, 1);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

// Upholstery: pleats about 11 cm wide, as a soft dark line where two meet. u = 0 is the
// middle of a pleat, so anything cream that is not a cushion (uv 0, 0) stays plain.
function pleatTexture() {
  const n = 32, cv = document.createElement('canvas'); cv.width = n; cv.height = 4;
  const x = cv.getContext('2d');
  for (let i = 0; i < n; i++) { const k = Math.round(255 * (1 - 0.17 * Math.pow(1 - Math.abs(2 * (i + 0.5) / n - 1), 4))); x.fillStyle = `rgb(${k},${k},${k})`; x.fillRect(i, 0, 1, 4); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
const noUV = (g) => { g.attributes.uv.array.fill(0); return g; };

// a box with its edges eased off, shaded as a soft cushion; pleats run across its width
function cushion(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal;
  const H = [w / 2, h / 2, d / 2], v = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    let len = 0;
    for (let k = 0; k < 3; k++) {
      const a = p.getComponent(i, k);
      v[k] = Math.abs(a) > H[k] * 0.9 ? Math.sign(a) * H[k] : Math.sign(a) * (H[k] - r);
      c[k] = clamp(v[k], -(H[k] - r), H[k] - r); len += (v[k] - c[k]) ** 2;
    }
    len = Math.sqrt(len);
    for (let k = 0; k < 3; k++) {
      const dir = len > 0 ? (v[k] - c[k]) / len : 0;
      p.setComponent(i, k, len > 0 ? c[k] + dir * r : v[k]);
      if (len > 0) n.setComponent(i, k, dir);
    }
    g.attributes.uv.setXY(i, p.getX(i) / 0.11 + 0.5, 0);
  }
  return g;
}

// `M`: the shared materials (for the glass). Returns the group and where the lines make fast.
export function buildBoat({ M }) {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const wood = S({ map: plankTexture(), roughness: 0.2, side: THREE.DoubleSide }); wood.envMapIntensity = 1.1;
  const cream = S({ color: 0xe6dbc3, map: pleatTexture(), roughness: 0.6, side: THREE.DoubleSide });
  const chrome = S({ color: 0xeef0f2, metalness: 0.85, roughness: 0.2, side: THREE.DoubleSide }); chrome.envMapIntensity = 1.25;
  const B = new Batch();

  // ---------- the lines of the hull ----------
  const L = 6.4, Bm = 1.0, NT = 22, WL = 0.11, SOLE = 0.16, tA = 0.2, tW = 0.6, SIDE = 0.17;
  const half = (t) => Bm * (t < 0.42 ? 0.86 + 0.14 * Math.sin(t / 0.42 * Math.PI / 2) : Math.pow(Math.max(Math.cos((t - 0.42) / 0.58 * Math.PI / 2), 0), 0.62));
  const sheer = (t) => 0.6 + 0.3 * Math.pow(t, 2.4) + 0.03 * (1 - t) ** 2;
  const chine = (t) => 0.05 + 0.5 * Math.pow(Math.max(t - 0.5, 0) / 0.5, 2);
  const keel = (t) => -0.3 + (chine(1) + 0.3) * Math.pow(Math.max(t - 0.7, 0) / 0.3, 2);
  // half breadth at a height: a vee bottom out to the chine, flared topsides above it
  const xAt = (t, y) => {
    const hs = half(t), hc = hs * (0.97 - 0.3 * Math.pow(t, 1.5)), k = keel(t), c = Math.max(chine(t), k + 1e-3), sh = sheer(t);
    if (y <= k) return 0;
    return y < c ? hc * Math.pow((y - k) / (c - k), 1 / 1.3) : hc + (hs - hc) * Math.pow(clamp((y - c) / (sh - c), 0, 1), 0.8);
  };
  // the stem rakes forward as it rises, the transom leans aft
  const zAt = (t, y) => (t - 0.5) * L + 0.42 * clamp(y / 0.9, 0, 1) * Math.pow(t, 6) + 0.2 * (1 - clamp(y / sheer(0), 0, 1)) * Math.pow(1 - t, 8);
  const hullPt = (t, y, s) => V3(s * xAt(t, y), y, zAt(t, y));
  const deckPt = (t, f) => { const hs = half(t), sh = sheer(t); return V3(f * hs, sh + 0.05 * (1 - f * f) * Math.min(1, hs / 0.4), zAt(t, sh)); };
  const xin = (t) => half(t) - SIDE;                       // the cockpit's edge
  const plank = (p) => [p.z / 1.2, p.x / 0.09 + 0.5];      // deck planking, laid fore and aft
  const plain = (row) => (p) => [p.z / 1.2, 0.25 + 0.5 * row];

  // a sheet through rows of points; uv from the point
  const sheet = (rows, uvf) => {
    const nu = rows.length - 1, nv = rows[0].length - 1, pos = [], uv = [], idx = [];
    rows.forEach((r, i) => r.forEach((p, j) => { pos.push(p.x, p.y, p.z); uv.push(...(uvf ? uvf(j / nv)(p) : [0, 0])); }));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const ts = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const tube = (m, a, b, r, sides = 5) => {
    const d = b.clone().sub(a), len = d.length();
    B.add(new THREE.CylinderGeometry(r, r, len, sides, 1, true), m, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.divideScalar(len)), V3(1, 1, 1)));
  };
  const wbox = (w, h, d, m4) => {      // plain varnished wood: no seams
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) / 1.2, 0.3 + 0.4 * (p.getY(i) / h + 0.5));
    B.add(g, wood, m4);
  };

  // ---------- hull: cream to the waterline, varnish above; a chrome rail at the sheer ----------
  const upperYs = (t) => { const a = Math.max(WL, keel(t)), sh = sheer(t), b = clamp(chine(t), a + 0.02, sh - 0.12); return [a, b, (b + sh) / 2, sh]; };
  const lowerYs = (t) => { const a = Math.max(WL, keel(t)); return [Math.min(Math.max(keel(t), -0.07), a), a]; };
  for (const s of [-1, 1]) {
    B.add(sheet(ts(0, 1, NT).map((t) => upperYs(t).map((y) => hullPt(t, y, s))), plain), wood);
    B.add(sheet(ts(0, 1, NT).map((t) => lowerYs(t).map((y) => hullPt(t, y, s)))), cream);
    B.add(sheet(ts(0, 1, NT).map((t) => { const sh = sheer(t), z = zAt(t, sh), x = s * (half(t) + 0.012); return [V3(x, sh - 0.034, z), V3(x, sh + 0.008, z)]; })), chrome);
  }
  // transom
  {
    const up = upperYs(0), lo = lowerYs(0);
    B.add(sheet(up.map((y) => ts(-1, 1, 6).map((f) => V3(f * xAt(0, y), y, zAt(0, y)))), () => (p) => [p.x / 1.2, 0.25 + 0.5 * (p.y - WL) / 0.55]), wood);
    B.add(sheet(lo.map((y) => ts(-1, 1, 6).map((f) => V3(f * xAt(0, y), y, zAt(0, y))))), cream);
  }
  // a chrome band down the stem
  { const pts = [0.95, 0.75, 0.55, 0.35].map((y) => V3(0, y, zAt(1, y) + 0.008)); for (let i = 0; i + 1 < pts.length; i++) tube(chrome, pts[i], pts[i + 1], 0.012); }

  // ---------- decks: planked fore and aft, covering boards beside the cockpit ----------
  B.add(sheet(ts(tW, 1, 9).map((t) => ts(-1, 1, 10).map((f) => deckPt(t, f))), () => plank), wood);
  B.add(sheet(ts(0, tA, 3).map((t) => ts(-1, 1, 10).map((f) => deckPt(t, f))), () => plank), wood);
  for (const s of [-1, 1]) {
    B.add(sheet(ts(tA, tW, 8).map((t) => [deckPt(t, s * xin(t) / half(t)), deckPt(t, s)]), plain), wood);
    // cockpit side, down to the sole
    B.add(sheet(ts(tA, tW, 8).map((t) => { const p = deckPt(t, s * xin(t) / half(t)); return [p, V3(p.x, SOLE, p.z)]; }), plain), wood);
  }
  for (const t of [tA, tW]) B.add(sheet(ts(-1, 1, 6).map((f) => { const p = deckPt(t, f * xin(t) / half(t)); return [p, V3(p.x, SOLE, p.z)]; }), plain), wood);
  B.add(sheet(ts(tA, tW, 8).map((t) => { const z = zAt(t, sheer(t)); return [V3(-xin(t), SOLE, z), V3(xin(t), SOLE, z)]; }), () => plank), wood);

  // ---------- two benches ----------
  const zW = zAt(tW, sheer(tW)), zA = zAt(tA, sheer(tA));
  const bench = (z, w) => {
    wbox(w, 0.2, 0.5, T4(0, SOLE + 0.1, z));
    B.add(cushion(w + 0.02, 0.13, 0.54, 0.05), cream, T4(0, SOLE + 0.265, z + 0.01));
    for (const s of [-1, 1]) B.add(cushion(w / 2 - 0.01, 0.38, 0.12, 0.05), cream, T4(s * (w / 4 + 0.005), SOLE + 0.47, z - 0.29, 0, -0.26));
  };
  bench(zW - 0.92, 2 * xin(0.46) - 0.06);
  bench(zA + 0.52, 2 * xin(0.29) - 0.06);

  // ---------- windscreen: raked, swept round at the sides, in a chrome frame ----------
  {
    const w = half(tW) - 0.1, N = 10, base = [], topE = [];
    for (let i = 0; i <= N; i++) {
      const f = i / N * 2 - 1, x = f * w, z = zW + 0.08 - 0.4 * f * f, t = clamp((z + L / 2) / L, 0, 1);
      const y = sheer(t) + 0.05 * (1 - (x / half(t)) ** 2);
      base.push(V3(x, y + 0.005, z)); topE.push(V3(x * 0.95, y + 0.42 - 0.06 * f * f, z - 0.23));
    }
    B.add(sheet(base.map((p, i) => [p, topE[i]])), M.glass);
    for (let i = 0; i < N; i++) { tube(chrome, topE[i], topE[i + 1], 0.017, 6); tube(chrome, base[i], base[i + 1], 0.013); }
    for (const i of [0, N / 2, N]) tube(chrome, base[i], topE[i], 0.015, 6);
  }

  // ---------- helm: a cream wheel on chrome spokes, three dials ----------
  {
    const wx = -0.4, wy = 0.66, wz = zW - 0.2, tilt = T4(wx, wy, wz, Math.PI, -0.38);
    B.add(noUV(new THREE.TorusGeometry(0.17, 0.014, 6, 18)), cream, tilt);
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.52; tube(chrome, V3(0, 0, 0).applyMatrix4(tilt), V3(Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0).applyMatrix4(tilt), 0.006, 4); }
    tube(chrome, V3(0, 0, -0.012).applyMatrix4(tilt), V3(0, 0, -0.26).applyMatrix4(tilt), 0.016, 6);
    for (const dx of [-0.13, 0, 0.13]) {
      B.add(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12), chrome, T4(0.32 + dx, 0.5, zW - 0.006, 0, Math.PI / 2));
      B.add(noUV(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 12)), cream, T4(0.32 + dx, 0.5, zW - 0.008, 0, Math.PI / 2));
    }
  }

  // ---------- fittings ----------
  const onDeck = (t, f, up = 0) => deckPt(t, f).add(V3(0, up, 0));
  const cleat = (p) => {
    B.add(new THREE.BoxGeometry(0.03, 0.03, 0.05), chrome, T4(p.x, p.y + 0.015, p.z));
    tube(chrome, p.clone().add(V3(0, 0.036, -0.085)), p.clone().add(V3(0, 0.036, 0.085)), 0.011, 6);
  };
  const bow = onDeck(0.87, 0), stern = onDeck(0.05, -0.62);
  cleat(bow); cleat(stern); cleat(onDeck(0.05, 0.62));
  B.add(new THREE.SphereGeometry(0.04, 8, 5).scale(0.8, 0.9, 1.9), chrome, T4(0, onDeck(0.95, 0).y + 0.02, onDeck(0.95, 0).z));        // bow light
  for (const s of [-1, 1]) { const p = onDeck(0.12, s * 0.45); B.add(new THREE.SphereGeometry(0.07, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.8, 0.7, 1.5), chrome, T4(p.x, p.y, p.z)); }   // engine vents
  { const p = onDeck(0.012, 0); tube(chrome, p, p.clone().add(V3(0, 0.5, -0.16)), 0.008); B.add(new THREE.SphereGeometry(0.016, 6, 4), chrome, T4(p.x, p.y + 0.5, p.z - 0.16)); }      // staff
  // fenders on the jetty side
  for (const t of [0.26, 0.6]) {
    const p = deckPt(t, -1).add(V3(-0.1, 0, 0));
    B.add(noUV(new THREE.CapsuleGeometry(0.085, 0.3, 3, 10)), cream, T4(p.x, 0.3, p.z));
    tube(chrome, V3(p.x, 0.5, p.z), V3(p.x + 0.09, p.y, p.z), 0.006, 4);
  }

  const boat = new THREE.Group();
  for (const m of B.build(boat, { castShadow: true })) if (m.material === M.glass) m.castShadow = false;
  return { boat, bow: bow.add(V3(0, 0.036, 0)), stern: stern.add(V3(0, 0.036, 0)), length: L, beam: Bm * 2 };
}
