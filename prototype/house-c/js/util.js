// Small helpers shared by the house prototype: seeded random, procedural canvas
// textures, and a geometry batcher that merges static parts into one mesh per material.
import * as THREE from '../../../vendor/three.module.min.js';

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (t) => t * t * (3 - 2 * t);
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTex(c, { repeat = 1, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Value-noise speckle used by most surfaces.
function speckle(ctx, w, h, r, n, alphaMax, light) {
  for (let i = 0; i < n; i++) {
    const a = r() * alphaMax;
    ctx.fillStyle = light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    const s = 1 + r() * 2.2;
    ctx.fillRect(r() * w, r() * h, s, s);
  }
}

function blotches(ctx, w, h, r, n, rad, alpha, light) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rr = rad * (0.4 + r());
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    const c = light ? '255,255,255' : '0,0,0';
    g.addColorStop(0, `rgba(${c},${alpha * r()})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
}

export const TEX = {};

// Lime plaster: off-white with soft trowel blotches and fine grain.
export function makeTextures(quality) {
  const R = rng(7);
  const S = quality === 'low' ? 256 : 512;
  {
    const c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#e9e4da'; x.fillRect(0, 0, S, S);
    blotches(x, S, S, R, 60, S * 0.18, 0.025, false);
    blotches(x, S, S, R, 40, S * 0.12, 0.04, true);
    speckle(x, S, S, R, S * 40, 0.06, false);
    speckle(x, S, S, R, S * 20, 0.08, true);
    TEX.plaster = toTex(c);
    const b = canvas(S, S), y = b.getContext('2d');
    y.fillStyle = '#808080'; y.fillRect(0, 0, S, S);
    blotches(y, S, S, R, 120, S * 0.08, 0.12, true);
    blotches(y, S, S, R, 120, S * 0.08, 0.12, false);
    speckle(y, S, S, R, S * 60, 0.35, false);
    TEX.plasterBump = toTex(b, { srgb: false });
  }
  // Standing-seam metal roof: seams run down the slope (texture v axis).
  {
    const c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#3a3f45'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i++) {
      x.fillStyle = `rgba(255,255,255,${0.015 + 0.02 * Math.sin(i * 0.7)})`;
      x.fillRect(0, i, 256, 1);
    }
    speckle(x, 256, 256, R, 3000, 0.08, false);
    for (let k = 0; k < 2; k++) {
      const sx = k * 128;
      x.fillStyle = '#23272c'; x.fillRect(sx, 0, 5, 256);
      x.fillStyle = '#5b636c'; x.fillRect(sx + 5, 0, 3, 256);
    }
    TEX.roof = toTex(c);
  }
  // Oak: long grain along u.
  {
    const c = canvas(512, 128), x = c.getContext('2d');
    x.fillStyle = '#a8784a'; x.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 160; i++) {
      const y0 = R() * 128;
      x.strokeStyle = `rgba(${R() < 0.5 ? '70,40,20' : '220,170,120'},${0.08 + R() * 0.18})`;
      x.lineWidth = 0.6 + R() * 1.6;
      x.beginPath(); x.moveTo(0, y0);
      for (let u = 0; u <= 512; u += 32) x.lineTo(u, y0 + Math.sin(u * 0.012 + i) * 3 * R());
      x.stroke();
    }
    TEX.oak = toTex(c);
  }
  // Floor planks.
  {
    const c = canvas(512, 512), x = c.getContext('2d');
    for (let row = 0; row < 8; row++) {
      let u = -R() * 300;
      while (u < 512) {
        const len = 180 + R() * 220, tone = 120 + R() * 40;
        x.fillStyle = `rgb(${tone + 40},${tone},${tone - 45})`;
        x.fillRect(u, row * 64, len, 64);
        for (let g = 0; g < 14; g++) {
          x.fillStyle = `rgba(60,35,15,${R() * 0.12})`;
          x.fillRect(u, row * 64 + R() * 64, len, 1 + R());
        }
        x.fillStyle = 'rgba(30,18,8,0.5)';
        x.fillRect(u, row * 64, 2, 64);
        u += len;
      }
      x.fillStyle = 'rgba(30,18,8,0.45)'; x.fillRect(0, row * 64, 512, 2);
    }
    TEX.planks = toTex(c);
  }
  // Gravel with a few larger pebbles.
  {
    const G = quality === 'low' ? 256 : 512;
    const c = canvas(G, G), x = c.getContext('2d');
    x.fillStyle = '#8d877d'; x.fillRect(0, 0, G, G);
    for (let i = 0; i < G * 14; i++) {
      const t = 90 + R() * 120;
      x.fillStyle = `rgb(${t},${t - 4},${t - 12})`;
      const s = 1 + R() * 3.5;
      x.beginPath(); x.ellipse(R() * G, R() * G, s, s * (0.6 + R() * 0.4), R() * 3, 0, 7); x.fill();
    }
    speckle(x, G, G, R, G * 30, 0.3, false);
    TEX.gravel = toTex(c, { repeat: 1 });
  }
  // Stone (steps, wall copings).
  {
    const c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#b9b3a8'; x.fillRect(0, 0, 256, 256);
    blotches(x, 256, 256, R, 40, 50, 0.08, false);
    speckle(x, 256, 256, R, 9000, 0.12, false);
    speckle(x, 256, 256, R, 4000, 0.12, true);
    TEX.stone = toTex(c);
  }
  // Fabric weave.
  {
    const c = canvas(128, 128), x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) {
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, i, 128, 1);
      x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(i, 0, 1, 128);
    }
    speckle(x, 128, 128, R, 1500, 0.15, false);
    TEX.fabric = toTex(c, { srgb: false, repeat: 6 });
  }
  // Soft round glow (window/lamp halos, light pools).
  {
    const c = canvas(128, 128), x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    TEX.glow = new THREE.CanvasTexture(c);
  }
  // Maple leaf (alpha) for foliage cards and falling leaves.
  {
    const c = canvas(64, 64), x = c.getContext('2d');
    x.translate(32, 36);
    x.fillStyle = '#fff';
    x.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 === 0 ? 27 : 11;
      x.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.95);
    }
    x.closePath(); x.fill();
    x.fillRect(-1, 8, 2, 20);
    TEX.leaf = new THREE.CanvasTexture(c);
  }
  // Generic soft leaf cluster card for shrubs/background trees.
  {
    const c = canvas(128, 128), x = c.getContext('2d');
    for (let i = 0; i < 260; i++) {
      const a = R() * Math.PI * 2, d = Math.pow(R(), 0.7) * 54;
      const px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d;
      const t = 140 + R() * 115;
      x.fillStyle = `rgb(${t},${t},${t})`;
      x.beginPath(); x.ellipse(px, py, 4 + R() * 4, 2 + R() * 2, R() * 3, 0, 7); x.fill();
    }
    TEX.cluster = new THREE.CanvasTexture(c);
  }
  return TEX;
}

// Text drawn into a canvas, for the engraved slogan.
export function textTexture(text, { w = 1024, h = 128, font = '600 64px "Noto Serif SC", Georgia, serif', bg = '#b9b3a8', engrave = true } = {}) {
  const c = canvas(w, h), x = c.getContext('2d');
  x.drawImage(TEX.stone.image, 0, 0, w, h);
  x.fillStyle = bg; x.globalAlpha = 0.35; x.fillRect(0, 0, w, h); x.globalAlpha = 1;
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (engrave) {
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillText(text, w / 2 + 1.5, h / 2 + 2);
    x.fillStyle = 'rgba(45,40,34,0.85)'; x.fillText(text, w / 2, h / 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- Geometry batching ----------
// Collects (geometry, matrix) per material and merges them, so the static shell is a
// handful of draw calls instead of hundreds.
export class Batch {
  constructor() { this.map = new Map(); }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    return this;
  }
  box(w, h, d, mat, x, y, z, ry = 0, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1));
    const g = new THREE.BoxGeometry(w, h, d);
    worldUV(g, w, h, d);
    return this.add(g, mat, m);
  }
  build(parent, { castShadow = false, receiveShadow = true } = {}) {
    const meshes = [];
    for (const [mat, list] of this.map) {
      const geo = mergeList(list);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.map.clear();
    return meshes;
  }
}

export function mergeList(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    uv.set(g.attributes.uv.array, o * 2);
    o += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// Box UVs in metres so tiled textures keep their scale on any box size.
export function worldUV(g, w, h, d) {
  const uv = g.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z ; 4 verts each (indexed).
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
    }
  }
  return g;
}

export function mat4(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(s, s, s));
}

export function loadTex(url, srgb = true) {
  const t = new THREE.TextureLoader().load(url);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
