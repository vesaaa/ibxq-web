// Floating rock, and the one material everything far away is painted with.
//
// `Paint` merges any number of shapes into a single mesh (one draw call) whose colours live
// in the vertices. Each vertex also carries how strongly it shines at night (lit windows)
// and how much of the rock photo shows in it (cliffs: all of it, house walls: none).
import * as THREE from '../../vendor/three.module.min.js';
import { ASSET, rng } from './util.js';

// smooth value noise in 3D, -1 … 1
export function noise3(seed) {
  const R = rng(seed), P = new Float32Array(4096); for (let i = 0; i < 4096; i++) P[i] = R() * 2 - 1;
  const h = (x, y, z) => P[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7 & 4095];
  const s = (t) => t * t * (3 - 2 * t), l = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = s(x - i), v = s(y - j), w = s(z - k);
    return l(l(l(h(i, j, k), h(i + 1, j, k), u), l(h(i, j + 1, k), h(i + 1, j + 1, k), u), v),
      l(l(h(i, j, k + 1), h(i + 1, j, k + 1), u), l(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w);
  };
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Paint {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.i = []; }
  // colour: a hex number, [r,g,b], or a function (x, y, z, ny, u, v) → [r,g,b] of the placed point
  add(geo, colour, matrix, { glow = 0, rock = 0 } = {}) {
    const g = matrix ? geo.clone().applyMatrix4(matrix) : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv, o = this.p.length / 3;
    const fn = typeof colour === 'function' ? colour : null, flat = fn ? null : Array.isArray(colour) ? colour : rgb(colour);
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      this.c.push(...(fn ? fn(P.getX(i), P.getY(i), P.getZ(i), N.getY(i), uv?.getX(i), uv?.getY(i)) : flat)); this.f.push(glow, rock);
    }
    if (g.index) for (const k of g.index.array) this.i.push(o + k); else for (let i = 0; i < P.count; i++) this.i.push(o + i);
    return this;
  }
  build(material) {
    const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(this.p, 3)); g.setAttribute('normal', new F(this.n, 3)); g.setAttribute('color', new F(this.c, 3)); g.setAttribute('fx', new F(this.f, 2));
    g.setIndex(this.i); g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

let shared = null;
export function landMaterial(onTime, low) {
  if (shared) return shared;
  const rock = new THREE.TextureLoader().load(ASSET + 'tex/rock.jpg');
  rock.wrapS = rock.wrapT = THREE.RepeatWrapping; rock.anisotropy = 4;
  const U = { tRock: { value: rock }, uNight: { value: 1 }, uBounce: { value: new THREE.Color() }, uCrystal: { value: new THREE.Color() } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.envMapIntensity = 0.35;
  if (low) m.defines.LAND_FLAT = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec2 fx; varying vec2 vFx; varying vec3 vLp, vLn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFx = fx; vLp = position; vLn = normal;');
    sh.fragmentShader = 'uniform sampler2D tRock; uniform float uNight; uniform vec3 uBounce, uCrystal; varying vec2 vFx; varying vec3 vLp, vLn;\nfloat rockAt(vec3 q, vec3 w){ return texture2D(tRock, q.zy).r * w.x + texture2D(tRock, q.xz).r * w.y + texture2D(tRock, q.xy).r * w.z; }\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 landD = vec2(0.0);
        if (vFx.y > 0.01) {
          vec3 w = pow(abs(normalize(vLn)), vec3(4.0)); w /= w.x + w.y + w.z;
          float a = rockAt(vLp * 0.085, w), b = rockAt(vLp * 0.31, w);
          diffuseColor.rgb *= mix(1.0, 0.42 + a * 0.95 + b * 0.5, vFx.y);
          #ifndef LAND_FLAT
            // relief: the same photo read as heights, one pixel to either side
            vec3 px = dFdx(vLp), py = dFdy(vLp);
            landD = vec2(rockAt((vLp + px) * 0.085, w), rockAt((vLp + py) * 0.085, w)) - a;
            landD = (landD * 0.8 + (vec2(rockAt((vLp + px) * 0.31, w), rockAt((vLp + py) * 0.31, w)) - b) * 0.16) * vFx.y;
          #endif
        }`)
      .replace('#include <normal_fragment_maps>', `
        if (vFx.y > 0.01) {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (landD.x * r1 + landD.y * r2));
        }`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += vec3(1.0, 0.37, 0.06) * vFx.x * uNight * 2.2;
        totalEmissiveRadiance += diffuseColor.rgb * uBounce * (0.35 + 0.65 * clamp(-vLn.y, 0.0, 1.0)) * vFx.y;      // light thrown up by the clouds
        totalEmissiveRadiance += diffuseColor.rgb * uCrystal * smoothstep(-13.0, -25.0, vLp.y) * smoothstep(26.0, 6.0, length(vLp.xz)) * vFx.y;`);
  };
  onTime((day) => {
    U.uNight.value = day ? 0.05 : 1; U.uBounce.value.setRGB(...(day ? [0.42, 0.50, 0.62] : [0.10, 0.11, 0.24]));
    U.uCrystal.value.setRGB(...(day ? [0.0, 0.25, 0.3] : [0.05, 0.8, 1.0]));
  });
  return (shared = m);
}

// The underside of an island: a mountain hanging upside down. `rho(angle)` is the outline of
// the top edge (angle from +x towards +z), so the ground above and the rock below meet.
export function hangingRock({ rho, cx = 0, cz = 0, y0, depth, nu, nv, seed = 1 }) {
  const N = noise3(seed), ridge = (x, y, z) => 1 - Math.abs(N(x, y, z)) * 2;
  const g = new THREE.BufferGeometry(), pos = [], idx = [];
  const S = Math.max(8, rho(0)) / 22;
  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    for (let i = 0; i < nu; i++) {
      const a = i / nu * 6.28318, c = Math.cos(a), s = Math.sin(a), R0 = rho(a);
      // buttresses run down from the rim and hang lower than the gullies between them
      const spur = ridge(c * 2.3 + 9, s * 2.3, t * 0.9 + 3), mid = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      let y = y0 - depth * (0.1 * t + 0.9 * Math.pow(t, 1.25)) - mid * spur * depth * 0.10;
      let r = R0 * (Math.pow(1 - t, 0.62) * (1 - 0.17 * Math.min(1, t * 5)) + 0.16 * mid * spur - 0.05 * mid);
      // ledges, then smaller breaks
      const k = 0.16 / S, x = r * c * k, z = r * s * k, yy = y * k, fade = Math.min(1, t * 9) * (0.35 + 0.65 * Math.min(1, r / (4 * S)));
      r += S * fade * (1.7 * ridge(x, yy * 1.6, z) + 0.9 * ridge(x * 2.7 + 5, yy * 4.4, z * 2.7) + 0.35 * N(x * 7, yy * 9, z * 7) - 1.1);
      y += S * fade * 0.7 * N(x * 2.2 + 4, yy * 2.2, z * 2.2 + 8);
      if (j === nv) r = 0;
      pos.push(cx + Math.max(0, r) * c, y, cz + Math.max(0, r) * s);
      if (j < nv) { const i1 = (i + 1) % nu, A = j * nu + i, B = j * nu + i1, C = A + nu, D = B + nu; idx.push(A, B, C, B, D, C); }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const EARTH = rgb(0xa68f74), PALE = rgb(0xbdb09c), DARK = rgb(0x75727c), MOSS = rgb(0x7f9450);
// strata in warm and cool greys, moss where water runs down from the grass
export function rockColour(y0, depth, seed) {
  const N = noise3(seed + 50);
  return (x, y, z, ny) => {
    const t = clamp01((y0 - y) / depth), band = 0.5 + 0.5 * Math.sin(y * 0.9 + N(x * 0.08, y * 0.1, z * 0.08) * 4);
    let c = mix3(mix3(EARTH, PALE, band * 0.8), DARK, clamp01(t * 0.75 + N(x * 0.15, y * 0.15, z * 0.15) * 0.25));
    const moss = clamp01((1 - t * 3.2) * 0.8 + N(x * 0.3, y * 0.12, z * 0.3) * 0.8) * clamp01(0.75 + ny * 1.4);
    return mix3(c, MOSS, moss * 0.8);
  };
}
