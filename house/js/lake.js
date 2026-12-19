// The lake round the island, and its far shore. One flat disc, one draw call, no render pass.
//
// The far shore is not geometry: a wooded bank 760 m off and a paler range behind it are
// drawn by the sky dome's own shader (SHORE_GLSL), as heights over the compass bearing. The
// water mirrors the view vector off a rippled normal and asks the same functions what lies
// that way, so the sky, the bank, the range and the lights on the bank all appear in the
// water without anything being drawn twice. The quay and the house are mirrored the same
// way, as two plain shapes the mirrored ray is tested against; the sun's shadow of the
// island on the water uses the same test.
//
// What makes it read as a lake: dark water that takes its colour from what it mirrors, wind
// that ruffles it in slow patches with glassy lanes between, and a shore to close the view.
import * as THREE from '../../vendor/three.module.min.js';
import { rng } from './util.js';

export const WATER_Y = -1.25;    // water level; the garden is at 0
export const SHORE_R = 760;      // distance of the far bank (the camera sees 900 m)

// shoreAt(sky colour that way, ray origin, ray direction) → colour with the far shore in it
export const SHORE_GLSL = `
  uniform vec3 uBank, uRange; uniform float uVeil, uShoreLit;
  float bankH(float a){ return 23.0 + 10.0*sin(a*2.0+0.6) + 7.0*sin(a*5.0+2.1) + 4.5*sin(a*11.0+4.0) + 2.4*sin(a*23.0+1.0) + 1.4*sin(a*47.0+3.3)
    + (1.2 + 0.9*sin(a*59.0)) * abs(sin(a*331.0 + 1.6*sin(a*41.0))) + 1.1*abs(sin(a*547.0 + 1.3*sin(a*73.0))); }
  float rangeH(float a){ return 70.0 + 95.0*sin(a+3.93) + 44.0*sin(a*3.0+1.0) + 26.0*sin(a*7.0+5.0) + 13.0*sin(a*13.0+2.0) + 6.0*sin(a*29.0) + 3.0*sin(a*53.0+1.7); }
  vec3 shoreAt(vec3 c, vec3 o, vec3 dir){
    float hl = length(dir.xz);
    if (hl < 1e-4 || abs(dir.y) > 0.3 * hl) return c;
    vec2 n = dir.xz / hl; float sl = dir.y / hl;
    // the range, kilometres off: an outline most of the way to the colour of the sky behind it
    float y2 = o.y + 3000.0 * sl;
    float m2 = smoothstep(0.0, 6.0, rangeH(atan(n.y, n.x)) - y2);
    c = mix(c, mix(uRange, c, uVeil + (1.0 - uVeil) * 0.5 * smoothstep(110.0, 0.0, y2)), m2);
    // the bank: where the ray leaves the lake
    float b = dot(o.xz, n);
    float t = -b + sqrt(max(${SHORE_R * SHORE_R}.0 - dot(o.xz, o.xz) + b * b, 0.0));
    vec2 hit = o.xz + n * t; float a = atan(hit.y, hit.x);
    float y1 = o.y + t * sl - (${WATER_Y.toFixed(2)}), hb = bankH(a);
    vec3 bank = uBank * (0.72 + 0.5 * clamp(y1 / hb, 0.0, 1.0)) * (0.93 + 0.07 * sin(a * 811.0));
    bank = mix(bank, uBank * 2.1 + 0.02, smoothstep(2.4, 0.5, y1) * 0.45);      // a pale strand at the waterline
    bank = mix(bank, c, uVeil * 0.6);
    if (uShoreLit > 0.0) {      // a few lit windows over there, in two loose groups
      float u = a * 46.0, r = fract(sin(floor(u) * 12.9898) * 43758.5453);
      float town = smoothstep(0.5, 0.85, 0.5 + 0.5 * sin(a * 2.0 + 1.1) + 0.15 * sin(a * 9.0));
      vec2 dl = vec2((fract(u) - 0.25 - 0.5 * fract(r * 7.31)) * ${(SHORE_R / 46).toFixed(2)}, y1 - 2.5 - 8.0 * fract(r * 3.7));
      bank += vec3(1.0, 0.7, 0.38) * exp(-dot(dl, dl) / 2.4) * step(0.45, r) * town * uShoreLit;
    }
    return mix(c, bank, smoothstep(0.0, 1.4, hb - y1));
  }`;
export const shoreUniforms = () => ({ uBank: { value: new THREE.Color() }, uRange: { value: new THREE.Color() }, uVeil: { value: 0.5 }, uShoreLit: { value: 0 } });

// A small tileable field of sines with whole-number frequencies. r, g: the slope of short
// waves that mostly run one way, as wind makes them. b: slow blobs, for the wind patches.
function rippleTexture() {
  const n = 128, R = rng(41), waves = [], blobs = [];
  for (let i = 0; i < 16; i++) {
    const fx = Math.round((R() - 0.5) * 11), fy = Math.round(1 + R() * 7);
    waves.push([fx, fy, R() * 6.283, 1 / Math.hypot(fx, fy)]);
  }
  for (let i = 0; i < 6; i++) blobs.push([Math.round((R() - 0.5) * 5), Math.round((R() - 0.5) * 5) || 1, R() * 6.283]);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dx = 0, dy = 0, g = 0;
    for (const [fx, fy, ph, a] of waves) { const c = Math.cos((fx * x + fy * y) / n * 6.2832 + ph) * a; dx += c * fx; dy += c * fy; }
    for (const [fx, fy, ph] of blobs) g += Math.sin((fx * x + fy * y) / n * 6.2832 + ph);
    const i = (y * n + x) * 4;
    data[i] = 128 + Math.max(-127, Math.min(127, dx * 24)); data[i + 1] = 128 + Math.max(-127, Math.min(127, dy * 24));
    data[i + 2] = Math.max(0, Math.min(255, 128 + g * 38)); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// `sky`: the dome's uniforms (shared, so the water follows it); `skyGLSL`: skyAt + shoreAt.
// `rect`: the island's footprint [centre x, centre z, half width, half depth].
// `house`: [half width, eaves height, half depth, tan(roof pitch)], centred on the origin.
export function buildLake({ root, sky, skyGLSL, uTime, rect, house, onTime, weather }) {
  const col = () => ({ value: new THREE.Color() });
  const U = {
    ...sky,
    tRipple: { value: rippleTexture() }, uTime,
    uRect: { value: new THREE.Vector4(...rect) }, uHouse: { value: new THREE.Vector4(...house) },
    uDeep: col(), uShallow: col(), uGlint: col(), uStone: col(), uWall: col(), uGable: col(), uRoof: col(),
    uLight: { value: new THREE.Vector3(0, 1, 0) }, uShade: { value: 0 }, uAmb: { value: 0.5 }, uWarm: { value: 0 },
    uChop: { value: weather === 'wind' ? 0.46 : weather === 'rain' ? 0.36 : 0.26 },
    uCalm: { value: weather === 'wind' ? 0.6 : weather === 'rain' ? 0.75 : 0.2 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `${skyGLSL}
      uniform sampler2D tRipple; uniform float uTime, uWarm, uChop, uCalm, uShade, uAmb; uniform vec4 uRect, uHouse;
      uniform vec3 uDeep, uShallow, uLight, uGlint, uStone, uWall, uGable, uRoof; varying vec3 vW;
      const mat2 TURN = mat2(0.906, 0.423, -0.423, 0.906);
      // the quay and garden wall as one box: distance along the ray to its side, or -1
      float quayHit(vec3 o, vec3 d, out vec3 nrm){
        vec3 bc = vec3(uRect.x, -0.2, uRect.y), bh = vec3(uRect.z, 1.13, uRect.w);
        vec3 dd = d + step(abs(d), vec3(1e-5)) * 1e-5, t0 = (bc - bh - o) / dd, t1 = (bc + bh - o) / dd;
        vec3 tn = min(t0, t1), tf = max(t0, t1);
        float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);
        nrm = tn.x > tn.z ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(d.z));
        return a < b && a > 0.0 ? a : -1.0;
      }
      // the house: walls to the eaves, the two gables, the two roof slopes. x: distance or -1; y: 1 wall, 2 gable, 3 roof
      vec2 houseHit(vec3 o, vec3 d, out vec3 nrm){
        float tb = 1e9, kind = 0.0, ridge = uHouse.y + uHouse.x * uHouse.w;
        if (abs(d.x) > 1e-4) {
          float s = -sign(d.x), t = (s * uHouse.x - o.x) / d.x; vec3 q = o + d * t;
          if (t > 0.0 && abs(q.z) < uHouse.z && q.y > 0.0 && q.y < uHouse.y) { tb = t; kind = 1.0; nrm = vec3(s, 0.0, 0.0); }
          // the slope on the side the ray comes from
          float den = d.y + s * d.x * uHouse.w; t = (ridge - s * o.x * uHouse.w - o.y) / den; q = o + d * t;
          if (den < -1e-4 && t > 0.0 && t < tb && s * q.x > 0.0 && s * q.x < uHouse.x + 0.45 && abs(q.z) < uHouse.z + 0.35) { tb = t; kind = 3.0; nrm = normalize(vec3(s * uHouse.w, 1.0, 0.0)); }
        }
        if (abs(d.z) > 1e-4) {
          float s = -sign(d.z), t = (s * uHouse.z - o.z) / d.z; vec3 q = o + d * t;
          if (t > 0.0 && t < tb && abs(q.x) < uHouse.x && q.y > 0.0 && q.y < uHouse.y + (uHouse.x - abs(q.x)) * uHouse.w) { tb = t; kind = q.y > uHouse.y ? 2.0 : 1.0; nrm = vec3(0.0, 0.0, s); }
        }
        return vec2(kind > 0.0 ? tb : -1.0, kind);
      }
      void main(){
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
        vec2 p = vW.xz; vec3 o = vec3(p.x, vW.y, p.y);
        // wind: slow patches of ruffled water, glassy lanes between them
        float g = texture2D(tRipple, p * 0.0047 + uTime * vec2(0.0021, 0.0013)).b * 0.62 + texture2D(tRipple, vec2(p.y, -p.x) * 0.0113 - uTime * vec2(0.0017, 0.0026)).b * 0.38;
        float ruffle = mix(uCalm, 1.0, smoothstep(0.4, 0.6, g));
        // three sizes of wave from the one field: wavelets, short waves, a low long one
        vec2 w0 = texture2D(tRipple, p * 0.83 + uTime * vec2(0.02, 0.085)).xy - 0.5;
        vec2 w1 = texture2D(tRipple, (TURN * p) * 0.27 + uTime * vec2(-0.008, 0.034)).xy - 0.5;
        vec2 w2 = texture2D(tRipple, (p * TURN) * 0.071 + uTime * vec2(0.004, 0.011)).xy - 0.5;
        vec2 slope = (w0 * 1.0 + (w1 * TURN) * 0.8 + (TURN * w2) * 0.3) * uChop * ruffle;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 R0 = reflect(-V, N); R0.y = abs(R0.y) + 0.004;
        // far off the waves are smaller than a pixel: ruffled water there mirrors what is higher up
        vec3 Rr = normalize(R0 + vec3(0.0, smoothstep(15.0, 220.0, dist) * ruffle * uChop * 0.24, 0.0));
        vec3 mirror = shoreAt(skyAt(Rr, 0.0), o, Rr);
        vec3 nb; float tq = quayHit(o, Rr, nb);
        if (tq > 0.0) mirror = (o.y + tq * Rr.y < 0.0 ? uStone : uStone * 0.72) * mix(uAmb, 1.0, smoothstep(-0.1, 0.5, dot(nb, uLight)));
        else {
          vec2 hh = houseHit(o, Rr, nb);
          if (hh.x > 0.0) mirror = (hh.y > 2.5 ? uRoof : hh.y > 1.5 ? uGable : uWall) * mix(uAmb, 1.0, smoothstep(-0.1, 0.5, dot(nb, uLight)));
        }
        // ruffled water never turns into a full mirror, however low the eye: its facets face every way
        float fres = 0.02 + 0.98 * pow(1.0 - min(max(dot(V, N), 0.0) + ruffle * uChop * 0.55, 1.0), 5.0);
        // the water's own colour: dark, a little paler over the footing of the quay
        vec2 q = abs(p - uRect.xy) - uRect.zw;
        float d = max(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), 0.0);
        vec3 body = mix(uDeep, uShallow, exp(-d * 0.55));
        // the island's shadow on the water
        float lit = 1.0;
        if (uShade > 0.0) {
          vec3 os = o + vec3(slope.x, 0.0, slope.y) * 2.0, n2;
          if (quayHit(os, uLight, n2) > 0.0 || houseHit(os, uLight, n2).x > 0.0) lit = 0.0;
        }
        body *= 1.0 - uShade * (1.0 - lit) * 0.45;
        vec3 c = mix(body, mirror, fres);
        c *= 1.0 - 0.28 * exp(-d * 2.2);                                   // dark where it meets the stone
        c += vec3(1.0, 0.62, 0.3) * uWarm * exp(-d * 0.22) * (0.7 + w1.x);   // lit windows, at night
        float s = max(dot(normalize(R0), uLight), 0.0);
        c += uGlint * (pow(s, 420.0) * 3.0 + pow(s, 40.0) * 0.1) * lit;     // sun or moon on the water
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(SHORE_R + 12, 64).rotateX(-Math.PI / 2), mat);
  lake.position.y = WATER_Y; lake.frustumCulled = false; lake.matrixAutoUpdate = false; lake.updateMatrix();
  root.add(lake);
  const rainy = weather === 'rain';
  onTime((day) => {
    if (day) {
      U.uDeep.value.setHex(rainy ? 0x1c2a2e : 0x0f3033); U.uShallow.value.setHex(rainy ? 0x33474a : 0x2f5c58);
      U.uLight.value.copy(sky.uSun.value); U.uGlint.value.setRGB(1.0, 0.95, 0.85).multiplyScalar(rainy ? 0 : 1);
      U.uStone.value.setHex(0x8e8a82); U.uWall.value.setHex(0xd6cdba); U.uGable.value.setHex(0x9c5a2c); U.uRoof.value.setHex(0x3b4049);
      U.uShade.value = rainy ? 0 : 1; U.uAmb.value = 0.45; U.uWarm.value = 0;
      sky.uBank.value.setHex(0x263f2a); sky.uRange.value.setHex(0x5f7d9c); sky.uVeil.value = rainy ? 0.8 : 0.45; sky.uShoreLit.value = 0;
    } else {
      U.uDeep.value.setHex(0x040a14); U.uShallow.value.setHex(0x0c2029);
      U.uLight.value.set(160, 120, -170).normalize(); U.uGlint.value.setRGB(0.5, 0.56, 0.7).multiplyScalar(rainy ? 0.1 : 1);
      U.uStone.value.setHex(0x262b3a); U.uWall.value.setHex(0x6a5644); U.uGable.value.setHex(0x3a2619); U.uRoof.value.setHex(0x121722);
      U.uShade.value = 0; U.uAmb.value = 0.8; U.uWarm.value = 0.03;
      sky.uBank.value.setHex(0x0a101b); sky.uRange.value.setHex(0x1b2240); sky.uVeil.value = rainy ? 0.7 : 0.3; sky.uShoreLit.value = rainy ? 0.5 : 1.4;
    }
  });
  return lake;
}
