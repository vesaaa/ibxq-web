// The sea of clouds under the city, the cumulus towers on the horizon and the wisps that
// drift between the islands.
//
// The towers are a picture: ray-marched once, offline, through a 3D noise volume
// (scripts/build-sky-textures.py) and stored as light, not colour — how much of the day sun
// and of the evening glow each point receives — so one picture serves both looks. The sky
// dome's shader puts it on the horizon (CLOUD_GLSL).
//
// The sea is one flat disc, one draw call. Its shader marches each view ray down through a
// layer of cloud whose height comes from a tileable picture, so the heaps cover each other,
// shade each other and slide past each other as the camera moves. `STEPS` is the cost knob;
// main.js lowers it while running (`setSteps`) if the machine is slow.
import * as THREE from '../../vendor/three.module.min.js';
import { rng, ASSET } from './util.js';

export const CLOUD_TOP = -33;       // the highest heaps reach this level; the garden is at 0
const DEPTH = 19, SEA_R = 860;
const STEPS = { low: 9, mid: 15, high: 24 };

// needs skyAt(direction, disc) in front of it
export const CLOUD_GLSL = `
  uniform sampler2D tBank; uniform float uBankOn, uDusk, uHazeMix; uniform vec3 uBankLit, uBankShade, uHaze;
  // what the far distance fades to, in the compass direction of dir
  vec3 horizonAt(vec3 dir){ return mix(skyAt(normalize(vec3(dir.x, 0.0, dir.z)), 0.0), uHaze, uHazeMix); }
  // the cloud towers in front of the sky colour c
  vec3 bankAt(vec3 c, vec3 dir){
    float e = asin(clamp(dir.y, -1.0, 1.0));
    vec3 hz = horizonAt(dir);
    c = mix(c, hz, exp(-max(e, 0.0) * 16.0) * 0.6);
    if (uBankOn > 0.5 && e < 0.332) {
      vec3 b = texture2D(tBank, vec2(atan(dir.z, dir.x) * 0.1591549 + 0.5, clamp((e + 0.017453) / 0.349066, 0.004, 0.996))).rgb;
      float a = smoothstep(0.02, 0.98, b.b);
      vec3 cl = uBankShade * a + uBankLit * mix(b.r, b.g, uDusk);
      c = c * (1.0 - a) + mix(cl, hz * a, 0.18 + 0.62 * exp(-max(e, 0.0) * 20.0));
    }
    return mix(c, hz, smoothstep(0.0, -0.02, e));
  }`;
export const cloudUniforms = () => ({
  tBank: { value: null }, uBankOn: { value: 0 }, uDusk: { value: 0 }, uHazeMix: { value: 0.5 },
  uBankLit: { value: new THREE.Color() }, uBankShade: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() },
});

let cloudTex = null;
// the tileable noise, shared by the sea, the wisps and the waterfalls
export function cloudTexture() {
  if (cloudTex) return cloudTex;
  cloudTex = new THREE.TextureLoader().load(ASSET + 'tex/cloud.jpg');
  cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;
  return cloudTex;
}

// `sky`: the dome's uniforms (shared); `skyGLSL`: skyAt + the block above.
// `isle`: [centre x, centre z, radius] of the main island, for its shadow and its glow.
export function buildClouds({ root, sky, skyGLSL, uTime, isle, quality, onTime, weather, mist }) {
  const col = () => ({ value: new THREE.Color() });
  const U = {
    ...sky, tCloud: { value: cloudTexture() }, uTime, uIsle: { value: new THREE.Vector3(...isle) },
    uL: { value: new THREE.Vector3(0, 1, 0) }, uLit: col(), uAmb: col(), uShade: col(), uDeep: col(), uGlow: col(), uCast: { value: 0 },
    uSide: { value: new THREE.Vector2() }, uForm: { value: 3 }, uSteps: { value: STEPS[quality] },
  };
  const f = (v) => v.toFixed(3);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(SEA_R, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, fog: false, extensions: { shaderTextureLOD: true },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `${skyGLSL}
      uniform sampler2D tCloud; uniform float uTime, uCast, uForm, uSteps; uniform vec2 uSide; uniform vec3 uIsle, uL, uLit, uAmb, uShade, uDeep, uGlow; varying vec3 vW;
      const mat2 TURN = mat2(0.819, 0.574, -0.574, 0.819);
      vec2 drift;
      float swell(vec2 p, float lod){ float s = texture2DLodEXT(tCloud, (p + drift) * 0.00236, lod).r; return s * (0.45 + 0.7 * s); }
      float heap(vec2 p, float lod, float s){ return s * 0.74 + texture2DLodEXT(tCloud, (TURN * p + drift * 1.4) * 0.0104, lod + 2.1).r * 0.36 - 0.02; }
      void main(){
        vec3 o = cameraPosition, d = vW - o; float dist = length(d); d /= dist;
        drift = uTime * vec2(0.85, 0.3);
        vec3 hz = horizonAt(d);
        float far = 1.0 - exp(-pow(dist / 520.0, 2.0));
        if (far > 0.985) { gl_FragColor = vec4(hz, 1.0); }
        else {
          float down = max(-d.y, 0.02), len = min(${f(DEPTH)} / down, 260.0), ds = len / uSteps;
          float lod = max(0.0, log2(dist * 0.0012 / sqrt(down)));
          // each pixel starts at its own offset, which turns banding into fine grain
          float t = ds * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float T = 1.0; vec3 c = vec3(0.0);
          for (int i = 0; i < ${STEPS[quality]}; i++) {
            vec3 p = vW + d * t; float y = 1.0 + (p.y - (${f(CLOUD_TOP)})) / ${f(DEPTH)};
            float s0 = swell(p.xz, lod), h = 0.0, k = 0.0;
            if (s0 * 0.74 + 0.34 > y) { h = heap(p.xz, lod, s0); k = clamp((h - y) * 5.0, 0.0, 1.0); }      // clear air above even the tallest heap here: skip
            if (k > 0.0) {
              // light: is there a heap between here and the sun?
              vec3 r = uL * 26.0; float oc = swell(p.xz + r.xz, lod + 0.5) * 0.95 - (y + r.y / ${f(DEPTH)});
              // and does the heap lean towards the sun or away from it?
              float lean = s0 - swell(p.xz + uSide * 8.0, lod) + (h - s0 * 0.74 - 0.16) * 0.5;
              float lit = clamp(0.5 + lean * uForm, 0.0, 1.0) * (1.0 - 0.8 * smoothstep(-0.25, 0.25, oc)) * mix(1.0, 0.6, k * k * 0.6) * (0.55 + 0.45 * smoothstep(0.1, 0.8, y));
              if (uCast > 0.0) {      // the island's own shadow
                vec2 s = p.xz + uL.xz * ((-6.0 - p.y) / max(uL.y, 0.2)) - uIsle.xy;
                lit *= 1.0 - uCast * smoothstep(uIsle.z * 1.15, uIsle.z * 0.6, length(s));
              }
              vec3 g = mix(uShade, uAmb, smoothstep(0.05, 0.85, y)) + uLit * lit;
              vec2 e = p.xz - uIsle.xy; g += uGlow * exp(-dot(e, e) / 420.0) * (0.35 + y);
              float a = 1.0 - exp(-k * 0.42 * ds);
              c += T * a * g; T *= 1.0 - a;
            }
            t += ds;
            if (T < 0.02 || float(i) + 1.5 > uSteps) break;
          }
          c += T * mix(uDeep, hz, smoothstep(0.24, 0.07, down));
          gl_FragColor = vec4(mix(c, hz, far), 1.0);
        }
        #include <colorspace_fragment>
      }`,
  }));
  sea.position.y = CLOUD_TOP; sea.frustumCulled = false; sea.matrixAutoUpdate = false; sea.updateMatrix(); sea.renderOrder = 1;
  root.add(sea);

  // ---------- wisps: soft cards that always face the camera, one draw call ----------
  // [x, y, z, width, height, strength, drifts (1) or stays (0)]. `mist` are the ones that
  // hang where the waterfalls land.
  const R = rng(77), W = [...mist.map((m) => [...m, 0])];
  const nW = quality === 'low' ? 9 : 20;
  for (let i = 0; i < nW; i++) {
    const a = i / nW * 6.283 + R() * 0.4, near = i % 3 !== 0, r = near ? 30 + R() * 34 : 86 + R() * 60, w = near ? 17 + R() * 16 : 34 + R() * 34;
    W.push([Math.cos(a) * r, near ? -29 + R() * 11 : -26 + R() * 34, Math.sin(a) * r, w, w * (0.34 + R() * 0.14), near ? 0.55 + R() * 0.3 : 0.6 + R() * 0.35, 1]);
  }
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(W.flatMap((w) => w.slice(0, 4))), 4));
  g.setAttribute('aQ', new THREE.InstancedBufferAttribute(new Float32Array(W.flatMap((w) => [w[4], w[5], w[6], R()])), 4));
  g.instanceCount = W.length;
  const wm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { tCloud: U.tCloud, uTime, uLit: col(), uShade: col() },
    vertexShader: `attribute vec4 aP, aQ; uniform float uTime; varying vec2 vUv, vS; varying float vA, vK;
      void main(){
        float a = uTime * 0.0035 * aQ.z, c = cos(a), s = sin(a);
        vec3 p = vec3(aP.x * c - aP.z * s, aP.y + sin(uTime * 0.11 + aQ.w * 6.28) * 0.7 * aQ.z, aP.x * s + aP.z * c);
        vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z;
        mv.xy += position.xy * vec2(aP.w, aQ.x);
        vUv = position.xy * 2.0; vS = vec2(aQ.w * 7.0, aQ.w * 3.0) + position.xy * vec2(aP.w, aQ.x) * 0.008; vK = aQ.w;
        vA = aQ.y * smoothstep(8.0, 24.0, d) * mix(1.0, 0.75, smoothstep(80.0, 300.0, d));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tCloud; uniform float uTime; uniform vec3 uLit, uShade; varying vec2 vUv, vS; varying float vA, vK;
      void main(){
        vec3 n = texture2D(tCloud, vS + vec2(uTime * 0.0012, 0.0)).rgb; float m = texture2D(tCloud, vS * 2.7 - vec2(uTime * 0.002, 0.0)).g;
        vec2 q = vUv; q.y = q.y < 0.0 ? q.y * 1.35 : q.y;           // flatter below than above
        float a = smoothstep(0.0, 0.75, 1.0 - length(q) - 0.55 + n.r * 0.5 + n.b * 0.35 - (1.0 - m) * 0.28) * smoothstep(1.0, 0.7, length(vUv));
        if (a * vA < 0.004) discard;
        gl_FragColor = vec4(mix(uShade, uLit, clamp(0.45 + vUv.y * 0.55 + (m - 0.5) * 0.7, 0.0, 1.0)), a * vA);
        #include <colorspace_fragment>
      }`,
  });
  const wisps = new THREE.Mesh(g, wm); wisps.frustumCulled = false; wisps.renderOrder = 6;
  root.add(wisps);

  const rainy = weather === 'rain';
  onTime((day) => {
    U.uForm.value = day ? 2.6 : 3.2;
    const set = (u, r, gr, b, k = 1) => u.value.setRGB(r * k, gr * k, b * k);
    if (day) {
      U.uL.value.copy(sky.uSun.value);
      set(U.uLit, 0.86, 0.78, 0.65, rainy ? 0.15 : 1); set(U.uAmb, 0.235, 0.345, 0.54); set(U.uShade, 0.075, 0.165, 0.37); set(U.uDeep, 0.045, 0.14, 0.34); set(U.uGlow, 0, 0, 0);
      U.uCast.value = rainy ? 0 : 0.6;
      set(sky.uBankLit, 0.86, 0.76, 0.62); set(sky.uBankShade, 0.25, 0.37, 0.58); set(sky.uHaze, 0.66, 0.78, 0.90); sky.uHazeMix.value = 0.35; sky.uDusk.value = 0;
      set(wm.uniforms.uLit, 0.98, 0.97, 0.95); set(wm.uniforms.uShade, 0.52, 0.62, 0.77);
    } else {
      U.uL.value.set(-0.9, 0.2, 0.28).normalize();      // the last of the evening light, low in the west
      set(U.uLit, 0.42, 0.19, 0.18, rainy ? 0.2 : 1); set(U.uAmb, 0.05, 0.078, 0.20); set(U.uShade, 0.012, 0.022, 0.08); set(U.uDeep, 0.008, 0.014, 0.05); set(U.uGlow, 0.03, 0.22, 0.26);
      U.uCast.value = 0;
      set(sky.uBankLit, 0.46, 0.20, 0.18); set(sky.uBankShade, 0.028, 0.05, 0.155); set(sky.uHaze, 0.075, 0.09, 0.23); sky.uHazeMix.value = 0.62; sky.uDusk.value = 1;
      set(wm.uniforms.uLit, 0.20, 0.17, 0.33); set(wm.uniforms.uShade, 0.05, 0.075, 0.19);
    }
    U.uSide.value.set(U.uL.value.x, U.uL.value.z).normalize();
  });
  return { sea, wisps, get steps() { return U.uSteps.value; }, setSteps(n) { U.uSteps.value = n; } };
}
