// The island itself, below the garden: the plot stands on an arcaded terrace of cut stone;
// round its foot runs a lower lawn with a few cottages; under that hangs the rock, with the
// crystals that hold it all up. Two streams leave the terrace and fall into the clouds.
//
// Static parts go into the garden's Batch (materials the house already uses), the rock is one
// painted mesh, falling water is one mesh, the crystals are one mesh.
import * as THREE from '../../vendor/three.module.min.js';
import { rng, TEX, ASSET, worldUV } from './util.js';
import { noise3, hangingRock, rockColour, landMaterial, Paint } from './land.js';
import { cloudTexture, CLOUD_TOP } from './clouds.js';

// plot boundary (the garden wall) and the gate in the south wall, in line with the front door
export const PLOT = { x0: -13.5, x1: 14, z0: -11.8, z1: 16, gate: 2.87, gateW: 2.6 };
export const RIM = 1.15;         // stone walk outside the garden wall
export const LOW_Y = -5.2;       // the lower lawn
export const CX = (PLOT.x0 + PLOT.x1) / 2, CZ = (PLOT.z0 + PLOT.z1) / 2;
const AX = (PLOT.x1 - PLOT.x0) / 2 + RIM, AZ = (PLOT.z1 - PLOT.z0) / 2 + RIM;      // half size of the terrace

const N1 = noise3(31);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bump = (a, at, w) => Math.exp(-((wrap(a - at) / w) ** 2));
// distance from the centre to the edge of the terrace / to the edge of the island, by angle
const inner = (a) => 1 / Math.pow(Math.abs(Math.cos(a) / AX) ** 14 + Math.abs(Math.sin(a) / AZ) ** 14, 1 / 14);
export const outline = (a) => inner(a) + 3.1 + 5.8 * bump(a, 0.12, 0.5) + 6.2 * bump(a, Math.PI, 0.5) + 6.4 * bump(a, -Math.PI / 2, 0.52)
  + 1.0 * (bump(a, 0.8, 0.16) + bump(a, 2.35, 0.14) + bump(a, -2.35, 0.14) + bump(a, -0.8, 0.14))
  + 1.6 * bump(a, 1.95, 0.22) + 0.8 * N1(Math.cos(a) * 3, Math.sin(a) * 3, 0) + 0.35 * N1(Math.cos(a) * 9, Math.sin(a) * 9, 4);
const ISLE_DEPTH = 19;

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const T4 = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(1, 1, 1));

// Falling water. Each fall is a few overlapping sheets; the pattern runs along the time of
// the fall, so it stretches as the water speeds up. Ends dissolve into spray.
export class Falls {
  constructor() { this.p = []; this.u = []; this.a = []; this.i = []; }
  // from the lip at (x, y, z), heading (dx, dz), `h` metres down, `w0` wide at the lip, `w1` at the foot
  add({ x, y, z, dx, dz, h, w0, w1, v = 1.2, sheets = 3, end = 0, k = 1 }) {
    const n = 26, m = 4, sx = -dz, sz = dx;
    for (let s = 0; s < sheets; s++) {
      const o = this.p.length / 3, off = (s - (sheets - 1) / 2), ww = 1 - Math.abs(off) * 0.22;
      for (let j = 0; j <= n; j++) {
        const f = j / n, tm = f * Math.sqrt(2 * h / 9.8), d = 4.9 * tm * tm, out = v * tm * (1 + off * 0.16) + off * 0.1;
        const w = (w0 + (w1 - w0) * f) * ww;
        for (let i = 0; i <= m; i++) {
          const q = i / m - 0.5, bow = (0.25 - q * q) * w * 0.35;
          this.p.push(x + dx * (out + bow) + sx * q * w, y - d + 0.02, z + dz * (out + bow) + sz * q * w);
          this.u.push(i / m, tm * 1.6 + s * 0.37, w, s + x * 0.1);
          this.a.push((end > 0 ? 1 - THREE.MathUtils.smoothstep(f, 1 - end, 1) : 1) * k * (s === 0 ? 1 : 0.75));
          if (j < n && i < m) { const A = o + j * (m + 1) + i; this.i.push(A, A + m + 1, A + 1, A + 1, A + m + 1, A + m + 2); }
        }
      }
    }
    return this;
  }
  build(root, uTime, onTime) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 4)); g.setAttribute('aA', new THREE.Float32BufferAttribute(this.a, 1));
    g.setIndex(this.i);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
      uniforms: { tCloud: { value: cloudTexture() }, uTime, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() } },
      vertexShader: 'attribute vec4 aU; attribute float aA; varying vec4 vU; varying float vA; void main(){ vU = aU; vA = aA; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D tCloud; uniform float uTime; uniform vec3 uLit, uShade; varying vec4 vU; varying float vA;
        void main(){
          float s = vU.x * vU.z, t = vU.y - uTime * 1.6;
          float a = texture2D(tCloud, vec2(s * 0.16 + vU.w * 0.31, t * 0.075)).g, b = texture2D(tCloud, vec2(s * 0.42 + vU.w * 0.7, t * 0.16)).g, c = texture2D(tCloud, vec2(s * 0.05 + vU.w, t * 0.11)).b;
          float k = a * 0.5 + b * 0.5, e = 1.0 - abs(vU.x * 2.0 - 1.0);
          float al = smoothstep(0.0, 0.35, e + (k - 0.5) * 0.7) * smoothstep(1.05 - vA * 0.95, 1.55 - vA * 0.95, k + c * 0.5 + 0.18) * min(vA * 1.6, 1.0);
          gl_FragColor = vec4(mix(uShade, uLit, smoothstep(0.3, 0.72, k)), al * 0.92);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.matrixAutoUpdate = false; root.add(mesh);
    onTime((day) => { m.uniforms.uLit.value.setRGB(...(day ? [0.95, 0.98, 1.0] : [0.36, 0.38, 0.58])); m.uniforms.uShade.value.setRGB(...(day ? [0.42, 0.62, 0.78] : [0.07, 0.11, 0.26])); });
    return mesh;
  }
}

export function buildSkyland({ root, B, M, mat, low, lite, leafCard, spot, tuft, pave, onTime, uTime }) {
  const R = rng(61);
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const ashTex = new THREE.TextureLoader().load(ASSET + 'tex/ashlar.jpg');
  ashTex.colorSpace = THREE.SRGBColorSpace; ashTex.wrapS = ashTex.wrapT = THREE.RepeatWrapping; ashTex.anisotropy = 8; ashTex.repeat.set(1 / 2.3, 1 / 2.3);
  const ash = S({ map: ashTex, bumpMap: ashTex, bumpScale: 2.2, roughness: 0.95, color: 0xd6cfc2 }); ash.envMapIntensity = 0.4;
  const pane = new THREE.MeshBasicMaterial({ map: paneTexture(), color: 0xffc58a });
  const roofTile = S({ map: TEX.patina, color: 0x6b7480, metalness: 0.2, roughness: 0.6 });
  const x0 = CX - AX, x1 = CX + AX, z0 = CZ - AZ, z1 = CZ + AZ, H = -LOW_Y;

  // ---------- the arcade: four sides, blind arches, some of them lived in ----------
  const side = (mx, len, n, skip = () => false) => {
    const place = (g, m) => B.add(g, m, mx), box = (w, h, d, m, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); worldUV(g, w, h, d); B.add(g, m, mx.clone().multiply(T4(x, y, z))); };
    const bay = len / n, w = bay * 0.62, spring = LOW_Y + 2.75, r = w / 2;
    const s = new THREE.Shape([[-len / 2, LOW_Y - 0.4], [len / 2, LOW_Y - 0.4], [len / 2, -0.12], [-len / 2, -0.12]].map((p) => new THREE.Vector2(...p)));
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * bay;
      if (skip(x)) continue;
      const h = new THREE.Path(); h.moveTo(x - r, LOW_Y + 0.2); h.lineTo(x - r, spring); h.absarc(x, spring, r, Math.PI, 0, true); h.lineTo(x + r, LOW_Y + 0.2); h.closePath();
      s.holes.push(h);
      // what is behind the arch: a glazed room, or a shaded niche
      const lit = R() < 0.55, bz = -0.72, g = new THREE.PlaneGeometry(w + 0.1, 2.75 + r), uv = g.attributes.uv;
      if (!lit) for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w, uv.getY(k) * 4);
      B.add(g, lit ? pane : ash, mx.clone().multiply(T4(x, LOW_Y + 0.2 + (2.75 + r) / 2 - 0.1, bz)));
      if (lit) {
        for (const k of [-0.5, 0, 0.5]) box(k ? 0.05 : 0.08, 2.6 + r * (k ? 0.86 : 1), 0.06, M.alu, x + k * w * 0.62, LOW_Y + 0.2 + (2.6 + r * (k ? 0.86 : 1)) / 2, bz + 0.05);
        for (const y of [1.0, 2.55]) box(w, 0.06, 0.06, M.alu, x, LOW_Y + 0.2 + y, bz + 0.05);
      } else if (R() < 0.5) { box(0.7, 0.55, 0.45, M.terracotta, x, LOW_Y + 0.45, -0.34); spot(...toW(mx, x, -0.34), 0.42, LOW_Y + 0.7, 1 + (R() * 3 | 0)); }
      box(0.26, 0.42, 0.14, M.stone, x, spring + r + 0.12, 0.03);       // keystone
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.75, bevelEnabled: false, curveSegments: low ? 6 : 10 }); g.translate(0, 0, -0.75); place(g, ash);
    for (let i = 0; i <= n; i++) if (!skip(-len / 2 + i * bay - 0.01)) { box(0.46, H - 0.6, 0.16, ash, -len / 2 + i * bay, LOW_Y + (H - 0.6) / 2, 0.07); box(0.6, 0.12, 0.26, M.stone, -len / 2 + i * bay, spring + 0.04, 0.09); }
    box(len, 0.2, 0.24, M.stone, 0, -0.62, 0.1); box(len, 0.36, 0.2, M.stone, 0, LOW_Y + 0.16, 0.08);
  };
  const toW = (mx, x, z) => { const v = V3(x, 0, z).applyMatrix4(mx); return [v.x, v.z]; };
  const sx0 = 5.4, sx1 = 13.4;      // the stairs run down along the south face between these
  side(T4(CX, 0, z1, 0), 2 * AX, 9, (x) => x + CX > sx0 - 1.2 && x + CX < sx1 + 0.6);
  side(T4(x1, 0, CZ, Math.PI / 2), 2 * AZ, 9, (x) => Math.abs(CZ - x + 3.1) < 1.65);
  side(T4(CX, 0, z0, Math.PI), 2 * AX, 9); side(T4(x0, 0, CZ, -Math.PI / 2), 2 * AZ, 9);

  // stairs from the walk down to the lower lawn
  {
    const n = 26, run = (sx1 - sx0) / n;
    for (let i = 0; i < n; i++) { const top = -(i + 1) * H / (n + 1), h = top - LOW_Y + 0.3; B.box(run + 0.02, h, 1.5, i % 1 ? M.stone : ash, sx0 + (i + 0.5) * run, top - h / 2, z1 + 0.75); B.box(run + 0.05, 0.05, 1.54, M.stone, sx0 + (i + 0.5) * run, top + 0.02, z1 + 0.76); }
    const L = Math.hypot(sx1 - sx0, H), a = -Math.atan2(H, sx1 - sx0);
    B.add(new THREE.BoxGeometry(L, 0.05, 0.05), M.blackMetal, T4((sx0 + sx1) / 2, -H / 2 + 0.88, z1 + 1.46, 0, 0, a));
    for (let i = 0; i <= n; i += 2) B.box(0.025, 0.95, 0.025, M.blackMetal, sx0 + (i + 0.5) * run, -(i + 1) * H / (n + 1) + 0.46, z1 + 1.46);
  }

  // ---------- corners: three turrets and an open lookout ----------
  const drum = (x, z, r0, r1, ya, yb, m, seg = 28) => {
    const g = new THREE.CylinderGeometry(r1, r0, yb - ya, seg, 1, true), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(6.283 * r0 / 2.3) * 2.3, uv.getY(i) * (yb - ya));
    B.add(g, m, T4(x, (ya + yb) / 2, z));
  };
  const disc = (x, y, z, r, m, seg = 28) => { const g = new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * r, uv.getY(i) * 2 * r); B.add(g, m, T4(x, y, z)); };
  // where a corner stands out over the rock it is carried on a corbel: rings that step inwards
  const foot = (x, z, r) => {
    const a = Math.atan2(CZ - z, CX - x), n = 6; let y = LOW_Y - 0.5, q = r;
    for (let i = 0; i < n; i++) { const h = 0.62 + i * 0.12, w = r * Math.pow(1 - (i + 1) / (n + 0.6), 0.75), o = i * 0.34, ox = x + Math.cos(a) * o, oz = z + Math.sin(a) * o; drum(ox, oz, q + 0.1, q + 0.1, y - 0.2, y, M.stone); drum(ox, oz, w, q, y - 0.2 - h, y - 0.2, ash); y -= 0.2 + h; q = w; }
  };
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1]]) {
    foot(x, z, 2.0); drum(x, z, 2.0, 1.8, LOW_Y - 0.5, LOW_Y + 0.6, ash); drum(x, z, 1.8, 1.8, LOW_Y + 0.6, 0.55, ash);
    drum(x, z, 1.98, 1.98, LOW_Y + 0.6, LOW_Y + 0.85, M.stone); disc(x, LOW_Y + 0.85, z, 1.98, M.stone);
    drum(x, z, 1.8, 2.12, 0.55, 0.85, M.stone); drum(x, z, 2.12, 2.12, 0.85, 1.0, M.stone); disc(x, 1.0, z, 2.12, M.stone);
    drum(x, z, 1.72, 1.72, 1.0, 2.15, M.plaster);
    const cone = new THREE.ConeGeometry(2.3, 2.35, 16, 1, true); B.add(cone, roofTile, T4(x, 2.15 + 1.17, z)); disc(x, 2.15, z, 2.3, M.soffit);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + Math.PI / 16 * 0; B.add(new THREE.CylinderGeometry(0.018, 0.03, Math.hypot(2.3, 2.35), 4).rotateZ(Math.atan2(2.3, 2.35)).translate(1.15, 0, 0), M.roofSeam, T4(x, 2.15 + 1.19, z, a)); }
    B.add(new THREE.SphereGeometry(0.13, 10, 8), M.brass, T4(x, 4.56, z)); B.box(0.03, 0.5, 0.03, M.brass, x, 4.75, z);
    for (let i = 0; i < 8; i++) {      // windows: the drum above, slits below
      const a = i / 8 * 6.283 + 0.39, c = Math.sin(a), s = Math.cos(a);
      B.add(new THREE.PlaneGeometry(0.62, 0.72), pane, T4(x + c * 1.73, 1.6, z + s * 1.73, a)); B.box(0.05, 0.72, 0.04, M.alu, x + c * 1.75, 1.6, z + s * 1.75, a);
      if (i % 2) { B.add(new THREE.PlaneGeometry(0.26, 0.95), pane, T4(x + c * 1.83, -1.9 - (i % 4) * 0.5, z + s * 1.83, a)); }
    }
  }
  {
    const x = x1 + 0.7, z = z1 + 0.7, r = 2.7;
    foot(x, z, 2.8); drum(x, z, 2.8, 2.55, LOW_Y - 0.5, LOW_Y + 0.6, ash); drum(x, z, 2.55, 2.55, LOW_Y + 0.6, -0.5, ash); drum(x, z, 2.55, r + 0.1, -0.5, -0.14, M.stone); drum(x, z, r + 0.1, r + 0.1, -0.14, 0.03, M.stone); disc(x, 0.03, z, r + 0.1, M.stone);
    drum(x, z, 2.63, 2.63, -2.75, -2.55, M.stone); disc(x, -2.55, z, 2.63, M.stone);
    for (const a of [-0.35, 0.3, 0.95, 1.6]) {      // tall lit windows in the drum, towards the open side
      const c = Math.sin(a), s = Math.cos(a), w = 0.72, h = 1.35, y = -4.55;
      const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, h); sh.absarc(0, h, w / 2, Math.PI, 0, true); sh.lineTo(w / 2, 0);
      const g = new THREE.ShapeGeometry(sh, 8), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / (h + w / 2));
      B.add(g, pane, T4(x + c * 2.6, y, z + s * 2.6, a));
      const f = T4(x + c * 2.6, y, z + s * 2.6, a), bar = (bw, bh, px, py, m, d = 0.08) => B.add(new THREE.BoxGeometry(bw, bh, d), m, f.clone().multiply(T4(px, py, 0.02)));
      bar(0.045, h + w / 2, 0, (h + w / 2) / 2, M.alu); bar(w, 0.045, 0, h * 0.55, M.alu); bar(w, 0.045, 0, h, M.alu); bar(w + 0.34, 0.12, 0, -0.06, M.stone, 0.26);
      B.add(new THREE.TorusGeometry(w / 2 + 0.07, 0.075, 6, 12, Math.PI), M.stone, f.clone().multiply(T4(0, h, 0.03))); for (const e of [-1, 1]) bar(0.15, h, e * (w / 2 + 0.07), h / 2, M.stone, 0.16);
    }
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * 6.283, c = Math.cos(a), s = Math.sin(a);
      if (c + s < -0.75) continue;      // open towards the walk
      B.add(new THREE.CylinderGeometry(0.05, 0.075, 0.62, 7), M.stone, T4(x + c * r * 0.95, 0.34, z + s * r * 0.95)); B.box(0.6, 0.1, 0.24, M.stone, x + c * r * 0.95, 0.7, z + s * r * 0.95, -a + Math.PI / 2);
    }
    // a brass telescope on a tripod
    const t = V3(x + 0.7, 0, z + 0.6); for (let i = 0; i < 3; i++) { const a = i * 2.094; B.add(new THREE.CylinderGeometry(0.02, 0.028, 1.25, 6), M.oakDark, T4(t.x + Math.cos(a) * 0.23, 0.63, t.z + Math.sin(a) * 0.23, -a, 0, 0.37)); }
    const tube = T4(t.x, 1.33, t.z, 0.8, -0.16); B.add(new THREE.CylinderGeometry(0.075, 0.055, 1.2, 14).rotateX(Math.PI / 2), M.brass, tube); B.add(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 14).rotateX(Math.PI / 2), M.brass, tube.clone().multiply(T4(0, 0, 0.6)));
  }

  // ---------- the lower lawn ----------
  const turf = S({ map: TEX.lawn, roughness: 1, color: 0x86948a }); turf.envMapIntensity = 0.2;
  const ground = (x, z) => { const a = Math.atan2(z - CZ, x - CX), k = (Math.hypot(x - CX, z - CZ) - inner(a)) / 6; return LOW_Y + Math.max(0, Math.min(1, k)) * 0.35 * N1(x * 0.16, 0, z * 0.16); };
  {
    const nu = 144, nv = 9, pos = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = (i % nu) / nu * 6.28318, f = Math.min(1, j / (nv - 2)), ra = inner(a) - 1.2, r = ra + (outline(a) - ra) * f + (j === nv ? -0.5 : j === nv - 1 ? 0.12 : 0);
      const x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r;
      pos.push(x, ground(x, z) - (j === nv ? 1.15 : j === nv - 1 ? 0.3 : 0), z); uv.push(x / 3, z / 3);
      if (j < nv && i < nu) { const A = j * (nu + 1) + i, C = A + nu + 1; idx.push(A, A + 1, C, A + 1, C + 1, C); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, turf); m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m);
  }
  // a gravel path round the foot of the arcade, up on the lawn by a hair
  {
    const strip = (ax, bx, az, bz) => { const g = new THREE.PlaneGeometry(bx - ax, bz - az), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (bx - ax), uv.getY(i) * (bz - az)); pave.add(g, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition((ax + bx) / 2, LOW_Y + 0.07, (az + bz) / 2)); };
    strip(x0 - 1.7, x0 - 0.1, z0 + 1, z1 - 1); strip(x1 + 0.1, x1 + 1.7, z0 + 1, -5.2); strip(x1 + 0.1, x1 + 1.7, -1.0, z1 - 1); strip(x0 + 1, x1 - 1, z0 - 1.7, z0 - 0.1); strip(x0 + 1, sx0, z1 + 0.1, z1 + 1.5); strip(sx1, sx1 + 1.2, z1 - 0.2, z1 + 1.6);
  }

  // ---------- cottages ----------
  const cottage = (x, z, ry, w, d, h, chimney = 1) => {
    const y = LOW_Y - 0.05, b = T4(x, y, z, ry), add = (g, m, t) => B.add(g, m, b.clone().multiply(t));
    const box = (bw, bh, bd, m, px, py, pz, ax = 0, az = 0) => { const g = new THREE.BoxGeometry(bw, bh, bd); worldUV(g, bw, bh, bd, !!m.userData.grain); add(g, m, T4(px, py, pz, 0, ax, az)); };
    const rise = w * 0.42, ang = Math.atan2(rise, w / 2), sl = Math.hypot(rise, w / 2) + 0.3;
    const sh = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h + rise], [-w / 2, h]].map((p) => new THREE.Vector2(...p)));
    add(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }), M.plaster, T4(0, 0, -d / 2));
    box(w + 0.12, 0.36, d + 0.12, M.stoneDark, 0, 0.18, 0);
    for (const s of [-1, 1]) { box(sl, 0.12, d + 0.6, roofTile, s * (w / 4 + 0.09), h + rise / 2 - 0.02, 0, 0, -s * ang); for (let i = 0; i < 6; i++) box(sl, 0.04, 0.035, M.roofSeam, s * (w / 4 + 0.09) + s * 0.05, h + rise / 2 + 0.06, -d / 2 - 0.2 + (i + 0.5) * (d + 0.4) / 6, 0, -s * ang); }
    const win = (px, py, pz, r, ww, hh) => { const t = T4(px, py, pz, r); add(new THREE.PlaneGeometry(ww, hh), pane, t); for (const [q, bw, bh] of [[-ww / 2, 0.06, hh], [ww / 2, 0.06, hh], [0, 0.04, hh]]) add(new THREE.BoxGeometry(bw, bh, 0.05), M.alu, t.clone().multiply(T4(q, 0, 0.01))); for (const q of [-hh / 2, hh / 2]) add(new THREE.BoxGeometry(ww + 0.06, 0.06, 0.07), M.alu, t.clone().multiply(T4(0, q, 0.01))); };
    box(0.85, 1.85, 0.08, M.oakDoor, -w * 0.2, 0.3 + 0.93, d / 2 + 0.02); box(1.2, 0.2, 0.6, M.stone, -w * 0.2, 0.2, d / 2 + 0.3);
    win(w * 0.22, 1.45, d / 2 + 0.03, 0, 0.95, 1.0); win(0, h + rise * 0.3, d / 2 + 0.03, 0, 0.6, 0.6); win(0, 1.5, -d / 2 - 0.03, Math.PI, 1.1, 1.0);
    for (const s of [-1, 1]) for (const k of [-0.24, 0.24]) win(s * (w / 2 + 0.03), 1.45, k * d, s * Math.PI / 2, 0.8, 1.0);
    if (chimney) { box(0.5, 1.5, 0.5, M.stoneDark, w * 0.24, h + rise * 0.75, -d * 0.25); box(0.62, 0.1, 0.62, M.stone, w * 0.24, h + rise * 0.75 + 0.78, -d * 0.25); }
  };
  cottage(-19.6, 5.6, Math.PI / 2 + 0.25, 3.5, 4.4, 2.5); cottage(-19.9, -2.2, Math.PI / 2 - 0.2, 3.3, 3.9, 2.35);
  cottage(-4.8, -18.0, Math.PI + 0.1, 3.6, 4.2, 2.45); cottage(4.6, -17.6, Math.PI - 0.22, 3.3, 3.8, 2.4); cottage(20.3, 5.9, -Math.PI / 2 - 0.35 + Math.PI, 3.4, 4.2, 2.4);

  // ---------- water: from the garden pool through the wall, and from a sluice in the arcade ----------
  const F = new Falls(), WB = [];
  const water = (w, d, x, y, z, ry = 0) => WB.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).applyMatrix4(T4(x, y, z, ry)));
  const mist = [];
  const cz = -3.1;
  {
    // runnel from the pool to the edge of the terrace
    B.box(x1 + 0.3 - 12.7, 0.1, 0.16, M.stone, (12.7 + x1 + 0.3) / 2, 0.06, cz - 0.5); B.box(x1 + 0.3 - 12.7, 0.1, 0.16, M.stone, (12.7 + x1 + 0.3) / 2, 0.06, cz + 0.5);
    B.box(0.75, 0.3, 1.5, M.stone, x1 + 0.15, -0.13, cz); water(x1 + 0.5 - 12.4, 0.86, (12.4 + x1 + 0.5) / 2, 0.075, cz);
    F.add({ x: x1 + 0.5, y: 0.07, z: cz, dx: 1, dz: 0, h: H - 0.1, w0: 0.86, w1: 1.15, v: 1.1, sheets: 2 });
  }
  // basin(centre), then a channel to the edge of the island and the long fall
  const course = (bx, bz, r, dx, dz, w, seedW) => {
    const a = Math.atan2(bz - CZ, bx - CX), y = LOW_Y + 0.2;
    { const g = new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2); WB.push(g.applyMatrix4(T4(bx, y, bz))); }
    const n = 26; for (let i = 0; i < n; i++) { const q = i / n * 6.283, c = Math.cos(q), s = Math.sin(q); if (c * dx + s * dz > Math.cos(w / 2 / r + 0.06)) continue; B.box(6.283 * r / n + 0.07, 0.46, 0.3, M.stone, bx + c * (r + 0.12), y - 0.1, bz + s * (r + 0.12), -q + Math.PI / 2); }
    // where the channel meets the edge
    let L = r; while (L < 20) { const x = bx + dx * L, z = bz + dz * L, b = Math.atan2(z - CZ, x - CX); if (Math.hypot(x - CX, z - CZ) > outline(b) + 0.35) break; L += 0.1; }
    const mid = (r + L) / 2 - 0.1, len = L - r + 0.5, ry = -Math.atan2(dz, dx);
    water(len, w, bx + dx * mid, y - 0.01, bz + dz * mid, ry);
    for (const s of [-1, 1]) B.box(len, 0.42, 0.28, M.stone, bx + dx * mid - dz * s * (w / 2 + 0.12), y - 0.12, bz + dz * mid + dx * s * (w / 2 + 0.12), ry);
    B.box(0.5, 0.5, w + 0.7, M.stone, bx + dx * (L - 0.1), y - 0.3, bz + dz * (L - 0.1), ry);
    const ex = bx + dx * (L + 0.18), ez = bz + dz * (L + 0.18), h = y - CLOUD_TOP - 1;
    F.add({ x: ex, y, z: ez, dx, dz, h, w0: w, w1: w * 2.6, v: 1.7, sheets: 3, end: 0.55 });
    mist.push([ex + dx * 3.4, CLOUD_TOP + 4.5, ez + dz * 3.4, 13, 8, 0.7], [bx - dx * r * 0.45, LOW_Y + 0.55, bz - dz * r * 0.45, 3.2, 1.7, 0.5]);
    void a; void seedW;
  };
  course(x1 + 2.3, cz, 1.75, 1, 0.0, 1.7);
  {
    // the sluice: a dark culvert mouth half way up the south face
    const sx = -7.1, sy = -2.5;
    B.box(2.0, 0.24, 1.0, M.stone, sx, sy - 0.12, z1 + 0.35); for (const s of [-1, 1]) B.box(0.26, 1.5, 0.7, M.stone, sx + s * 0.86, sy + 0.6, z1 + 0.2); B.box(2.0, 0.28, 0.75, M.stone, sx, sy + 1.45, z1 + 0.2);
    B.box(1.5, 1.4, 0.3, M.black, sx, sy + 0.65, z1 + 0.02); water(1.44, 0.95, sx, sy + 0.06, z1 + 0.42);
    F.add({ x: sx, y: sy + 0.05, z: z1 + 0.88, dx: 0, dz: 1, h: H + sy - 0.1, w0: 1.4, w1: 1.6, v: 0.8, sheets: 2 });
    course(sx, z1 + 2.05, 1.35, 0, 1, 1.5);
  }
  {
    const g = new THREE.BufferGeometry(), pos = [], nor = [];
    for (const q of WB) { const n = q.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(g, mat.water); m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m);
  }
  F.build(root, uTime, onTime);

  // ---------- planting: cypresses, a few round trees, shrubs, ivy over the arcade ----------
  const keepIn = (x, z, m) => { const a = Math.atan2(z - CZ, x - CX), d = Math.hypot(x - CX, z - CZ), k = Math.min(1, (outline(a) - m) / d); return [CX + (x - CX) * k, CZ + (z - CZ) * k]; };
  const cypress = (px, pz, h, r, y = null) => {
    const [x, z] = keepIn(px, pz, 0.9);
    const g = new THREE.SphereGeometry(1, 12, 12), p = g.attributes.position, uv = g.attributes.uv, yb = y ?? ground(x, z);
    for (let i = 0; i < p.count; i++) { const k = (p.getY(i) + 1) / 2, w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + k * 0.94) ** 0.62), 0.8), a = Math.atan2(p.getZ(i), p.getX(i)), b = 1 + 0.12 * N1(Math.cos(a) * 2 + x, k * 5, Math.sin(a) * 2 + z), s = Math.max(1e-6, Math.hypot(p.getX(i), p.getZ(i))); p.setXYZ(i, p.getX(i) / s * w * r * b, k * h, p.getZ(i) / s * w * r * b); uv.setXY(i, uv.getX(i) * r * 6.28, k * h); }
    g.computeVertexNormals(); B.add(g, mat.hedge, T4(x, yb + 0.15, z)); B.add(new THREE.CylinderGeometry(0.07, 0.1, 0.5, 6), mat.bark, T4(x, yb + 0.1, z));
  };
  for (const [x, z, h, r] of [[17.6, -9.4, 4.6, 0.62], [19.3, -7.6, 3.8, 0.55], [17.4, 9.4, 4.4, 0.6], [22.6, 2.0, 3.5, 0.52], [-17.3, 9.8, 4.6, 0.62], [-18.5, 11.2, 3.7, 0.54], [-22.4, 1.8, 4.0, 0.56], [-17.4, -7.6, 4.5, 0.6], [-0.4, -19.0, 4.4, 0.6], [1.0, -20.2, 3.6, 0.52], [9.2, -15.7, 4.2, 0.58], [-10.4, -15.9, 4.4, 0.58], [-12.3, 19.3, 3.6, 0.52]]) cypress(x, z, h, r);
  const tree = (px, pz, h, r) => {
    const [x, z] = keepIn(px, pz, 1.4), y = ground(x, z);
    B.add(new THREE.CylinderGeometry(0.07, 0.15, h * 0.7, 7), mat.bark, T4(x, y + h * 0.35, z, 0, 0.05, 0.04));
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + x; B.add(new THREE.CylinderGeometry(0.02, 0.05, r * 1.1, 5).translate(0, r * 0.55, 0), mat.bark, T4(x, y + h * 0.55, z, a, 0.75)); }
    for (let i = 0, n = low ? 26 : 60; i < n; i++) { const a = R() * 6.283, e = Math.acos(1 - 1.5 * R()), q = r * (0.55 + 0.45 * Math.sqrt(R())); leafCard(V3(x + Math.cos(a) * Math.sin(e) * q, y + h * 0.78 + Math.cos(e) * q * 0.8, z + Math.sin(a) * Math.sin(e) * q), 0.62 + R() * 0.45, 0.65 + R() * 0.45); }
  };
  tree(21.3, -5.6, 3.6, 1.5); tree(18.7, 11.6, 3.3, 1.35); tree(-21.6, 8.7, 3.8, 1.6); tree(-20.6, -6.6, 3.5, 1.5); tree(8.2, -18.6, 3.5, 1.45); tree(-9.0, -18.8, 3.4, 1.4);
  for (let i = 0; i < (low ? 14 : 30); i++) { const a = R() * 6.283, r = outline(a) - 0.7 - R() * 0.8, x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; if ((x > 15 && Math.abs(z - cz) < 1.6) || (z > 17 && Math.abs(x + 7.1) < 1.6)) continue; if (i % 3) spot(x, z, 0.35 + R() * 0.3, ground(x, z), i % 2 ? 1 + (i % 3) : 0); else tuft(x, z, 0.9 + R() * 0.5, ground(x, z)); }
  // ivy: strands that hang from the walk over the arcade, and from the lawn over the rock
  const strand = (x, y, z, nx, nz, len) => { for (let d = 0; d < len; d += 0.26) leafCard(V3(x + nx * (0.1 + R() * 0.12) + (R() - 0.5) * 0.34 * -nz, y - d, z + nz * (0.1 + R() * 0.12) + (R() - 0.5) * 0.34 * nx), 0.34 + R() * 0.2 - d / len * 0.1, 0.42 + R() * 0.3); };
  for (let i = 0, n = low ? 16 : 46; i < n; i++) {
    const s = i % 4, c = Math.floor(R() * 5) / 5 + R() * 0.09, f = c * 1.8 - 0.85, len = 0.6 + R() * R() * 3.2;
    if (s === 0) { const x = CX + f * AX; if (x < sx0 - 0.5 && Math.abs(x + 7.1) > 1.3 && Math.abs(x - PLOT.gate) > 1.4) strand(x, -0.05, z1 + 0.08, 0, 1, len); }
    else if (s === 1) { const z = CZ + f * AZ; if (Math.abs(z - cz) > 1.3) strand(x1 + 0.08, -0.05, z, 1, 0, len); }
    else if (s === 2) strand(CX + f * AX, -0.05, z0 - 0.08, 0, -1, len); else strand(x0 - 0.08, -0.05, CZ + f * AZ, -1, 0, len);
  }
  for (let i = 0, n = low ? 18 : 54; i < n; i++) { const a = i / n * 6.283 + R() * 0.08, r = outline(a) + 0.05, c = Math.cos(a), s = Math.sin(a), x = CX + c * r, z = CZ + s * r; if ((c > 0.9 && Math.abs(z - cz) < 1.8) || (s > 0.8 && Math.abs(x + 7.1) < 1.6)) continue; strand(x, LOW_Y - 0.35, z, c, s, 0.7 + R() * R() * 3.6); }

  // ---------- the rock, loose stones around it ----------
  const land = landMaterial(onTime, low), P = new Paint();
  P.add(hangingRock({ rho: (a) => outline(a) - 0.25, cx: CX, cz: CZ, y0: LOW_Y - 0.55, depth: ISLE_DEPTH, nu: low ? 84 : lite ? 112 : 160, nv: low ? 26 : lite ? 34 : 46, seed: 5 }), rockColour(LOW_Y, ISLE_DEPTH, 5), null, { rock: 1 });
  const rock = P.build(land); rock.matrixAutoUpdate = false; rock.receiveShadow = true; root.add(rock);
  const stones = [];
  for (let i = 0; i < (low ? 5 : 11); i++) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, q = i * 3.1;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), f = 1 + 0.34 * N1(x * 1.3 + q, y * 1.3, z * 1.3) + 0.16 * N1(x * 3 + q, y * 3, z * 3); p.setXYZ(k, x * f, y * f * (y < 0 ? 1.35 : 0.7), z * f); }
    g.computeVertexNormals();
    const s = 0.5 + R() * R() * 1.9, a = R() * 6.283, d = outline(a) + 2.5 + R() * 7, y = -8 - R() * 14, SP = new Paint();
    if (Math.abs(wrap(a - Math.PI / 2)) < 0.5) continue;      // keep the way to the jetty clear
    g.scale(s, s, s); SP.add(g, rockColour(0.5 * s, 7 * s, 8), T4(0, 0, 0, R() * 6), { rock: 0.9 });
    const m = SP.build(land); m.position.set(CX + Math.cos(a) * d, y, CZ + Math.sin(a) * d); m.userData = { y, ph: R() * 6 }; root.add(m); stones.push(m);
  }

  // ---------- crystals ----------
  const cry = crystals(root, onTime, uTime, low);

  onTime((day) => {
    turf.color.setHex(day ? 0xc9cfae : 0x6f7f78);
    pane.color.setHex(day ? 0x56636f : 0xffc58a);
    roofTile.color.setHex(day ? 0x6b7480 : 0x767f8c);
  });
  return {
    mist,
    update(t) { for (const m of stones) { m.position.y = m.userData.y + Math.sin(t * 0.32 + m.userData.ph) * 0.45; m.rotation.y = t * 0.02 + m.userData.ph; } cry.update(t); },
  };
}

// lamp light behind a pane: brighter low down, uneven, a hint of curtain at the sides
function paneTexture() {
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), d = im.data;
  for (let i = 0; i < n * n; i++) { const u = (i % n) / n, v = ((i / n) | 0) / n, cur = Math.abs(u - 0.5) > 0.36 ? 0.8 + 0.12 * Math.sin(u * 150) : 1, k = cur * (0.5 + 0.38 * v + 0.35 * Math.exp(-((u - 0.4) ** 2 * 14 + (v - 0.55) ** 2 * 9))); d[i * 4] = Math.min(255, 255 * k); d[i * 4 + 1] = Math.min(255, 240 * k); d[i * 4 + 2] = Math.min(255, 215 * k); d[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Six-sided crystals: a bundle hanging from the tip of the rock and a few breaking out of its
// sides. Lit from inside; the light breathes slowly.
function crystals(root, onTime, uTime, low) {
  const R = rng(19), pos = [], nor = [], ah = [], v = V3(0, 0, 0), a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0);
  const one = (x, y, z, dir, len, r) => {
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir), P = (k, h, rr) => V3(Math.cos(k * 1.0472) * rr, h, Math.sin(k * 1.0472) * rr).applyQuaternion(q).add(v.set(x, y, z));
    const face = (...t) => { a.copy(t[1][0]).sub(t[0][0]); b.copy(t[2][0]).sub(t[0][0]); c.crossVectors(b, a).normalize(); for (const [p, h] of t) { pos.push(p.x, p.y, p.z); nor.push(c.x, c.y, c.z); ah.push(h); } };
    const o = R() * 0.3, tip = [P(0, len, r * o), 1];
    for (let i = 0; i < 6; i++) { const p0 = [P(i, -len * 0.2, r * 0.8), 0], p1 = [P(i + 1, -len * 0.2, r * 0.8), 0], p2 = [P(i, len * 0.74, r), 0.75], p3 = [P(i + 1, len * 0.74, r), 0.75]; face(p0, p1, p2); face(p1, p3, p2); face(p2, p3, tip); }
  };
  const base = LOW_Y - 0.55 - ISLE_DEPTH;
  for (let i = 0; i < 17; i++) { const k = i / 17, t = 0.12 + k * 0.95, az = i * 2.4; one(CX + Math.cos(az) * k * 2.6, base + 3.2 + k * 1.7, CZ + Math.sin(az) * k * 2.6, V3(Math.cos(az) * Math.sin(t), -Math.cos(t), Math.sin(az) * Math.sin(t)), 8.6 * (1 - k * 0.62) * (0.8 + R() * 0.4), 0.95 * (1 - k * 0.5)); }
  // side clusters: [bearing, height below the lawn, distance from the axis]
  for (const [az, y, r] of [[0.75, -13.5, 12.2], [1.35, -19.5, 7.6], [2.6, -14.5, 12.0], [-2.4, -15, 11.0], [-0.9, -15.5, 11.2], [0.15, -20.5, 6.6]])
    for (let i = 0; i < (low ? 4 : 7); i++) { const aa = az + (R() - 0.5) * 0.24, t = 0.7 + R() * 0.9; one(CX + Math.cos(aa) * r, y + (R() - 0.5) * 1.6, CZ + Math.sin(aa) * r, V3(Math.cos(aa + (R() - 0.5)) * Math.sin(t), -Math.cos(t), Math.sin(aa + (R() - 0.5)) * Math.sin(t)).normalize(), 1.6 + R() * 2.2, 0.2 + R() * 0.24); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(ah, 1));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, uniforms: { uTime, uGlow: { value: 1 }, uSky: { value: new THREE.Color() } },
    vertexShader: 'attribute float aH; varying float vH; varying vec3 vN, vW; void main(){ vH = aH; vN = normal; vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uGlow; uniform vec3 uSky; varying float vH; varying vec3 vN, vW;
      void main(){ vec3 V = normalize(cameraPosition - vW), N = normalize(vN); N *= sign(dot(N, V)); float f = dot(N, V), fr = pow(1.0 - f, 3.0);
        float pulse = 0.88 + 0.12 * sin(uTime * 0.7 + vW.x * 0.3 + vW.y * 0.2);
        vec3 c = mix(vec3(0.02, 0.30, 0.42), vec3(0.16, 0.85, 0.92), 0.25 + 0.5 * vH + 0.25 * N.y * N.x) * (0.5 + 0.5 * f);
        c += vec3(0.25, 0.95, 1.0) * (0.25 + 0.75 * (1.0 - vH)) * uGlow * pulse * 0.55 + uSky * fr * 0.8 + vec3(0.7, 1.0, 1.0) * pow(max(0.0, dot(reflect(-V, N), normalize(vec3(0.3, 0.8, 0.5)))), 18.0) * 0.5;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; root.add(mesh);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0x4fe6ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.set(CX, base - 0.5, CZ); halo.scale.setScalar(24); halo.renderOrder = 4; root.add(halo);
  let k = 0.5;
  onTime((day) => { m.uniforms.uGlow.value = day ? 0.4 : 0.62; m.uniforms.uSky.value.setRGB(...(day ? [0.6, 0.75, 0.9] : [0.2, 0.2, 0.4])); k = day ? 0.14 : 0.36; });
  return { update(t) { halo.material.opacity = k * (0.88 + 0.12 * Math.sin(t * 0.7)); } };
}
