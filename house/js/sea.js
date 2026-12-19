// The sea around the island: one flat disc out to the horizon, one draw call, no render pass.
// The fragment shader mirrors the view vector off a rippled normal and looks the result up in
// the same sky the dome shows, so the water always matches the sky above it (day, blue hour,
// rain) and meets it without a seam at the horizon. Near the island the water turns shallow
// and a thin line of foam moves against the quay.
import * as THREE from '../../vendor/three.module.min.js';
import { rng } from './util.js';

export const SEA_Y = -1.25;      // water level; the garden is at 0

// A small tileable height field (sines with whole-number frequencies), stored as its slope.
function rippleTexture() {
  const n = 128, R = rng(41), waves = [];
  for (let i = 0; i < 14; i++) {
    const fx = Math.round((R() - 0.5) * 14), fy = Math.round((R() - 0.5) * 14);
    if (fx || fy) waves.push([fx, fy, R() * 6.283, 1 / Math.hypot(fx, fy)]);
  }
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dx = 0, dy = 0;
    for (const [fx, fy, ph, a] of waves) { const c = Math.cos((fx * x + fy * y) / n * 6.2832 + ph) * a; dx += c * fx; dy += c * fy; }
    const i = (y * n + x) * 4;
    data[i] = 128 + Math.max(-127, Math.min(127, dx * 26)); data[i + 1] = 128 + Math.max(-127, Math.min(127, dy * 26)); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// `sky`: the dome's uniforms (shared, so the water follows it) and the GLSL that samples it.
// `rect`: the island's footprint [centre x, centre z, half width, half depth].
export function buildSea({ root, sky, skyGLSL, uTime, rect, onTime, weather }) {
  const U = {
    ...sky,
    tRipple: { value: rippleTexture() }, uTime,
    uRect: { value: new THREE.Vector4(...rect) },
    uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() },
    uLight: { value: new THREE.Vector3(0, 1, 0) }, uGlint: { value: new THREE.Color() },
    uFoam: { value: 0 }, uWarm: { value: 0 }, uChop: { value: weather === 'wind' ? 0.5 : weather === 'rain' ? 0.42 : 0.3 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `${skyGLSL}
      uniform sampler2D tRipple; uniform float uTime, uFoam, uWarm, uChop; uniform vec4 uRect;
      uniform vec3 uDeep, uShallow, uLight, uGlint; varying vec3 vW;
      void main(){
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
        vec2 p = vW.xz;
        // three scales of the same ripple field, drifting different ways
        vec2 r0 = texture2D(tRipple, vec2(p.y, -p.x) * 0.29 + uTime * vec2(0.021, -0.016)).xy - 0.5;
        vec2 r1 = texture2D(tRipple, p * 0.085 + uTime * vec2(0.011, 0.007)).xy - 0.5;
        vec2 r2 = texture2D(tRipple, (p + p.yx * 0.31) * 0.019 - uTime * vec2(0.004, 0.006)).xy - 0.5;
        vec2 slope = (vec2(-r0.y, r0.x) * 0.55 / (1.0 + dist * 0.05) + r1 * 0.8 + r2 * 0.7) * uChop / (1.0 + dist * 0.012);
        vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 Rr = reflect(-V, N); Rr.y = abs(Rr.y) + 0.002;
        vec3 mirror = skyAt(normalize(Rr), 0.0);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, N), 0.0), 5.0);
        // how far from the island: shallow water over the footing, then deep
        vec2 q = abs(p - uRect.xy) - uRect.zw;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        float shallow = exp(-max(d, 0.0) * 0.2);
        vec3 body = mix(uDeep, uShallow, shallow * (0.9 + r2.x * 0.2));
        vec3 c = mix(body, mirror, fres);
        c *= 1.0 - 0.3 * exp(-max(d, 0.0) * 1.1);                         // the quay darkens the water at its foot
        c += vec3(1.0, 0.62, 0.3) * uWarm * exp(-max(d, 0.0) * 0.1) * (0.6 + r1.x);   // lit windows, at night
        float s = max(dot(normalize(Rr), uLight), 0.0);
        c += uGlint * (pow(s, 260.0) * 2.2 + pow(s, 28.0) * 0.1);          // sun or moon on the water
        float foam = smoothstep(0.2, 0.0, d - 0.02 + (r0.x + r1.y) * 0.22 + 0.05 * sin(uTime * 0.7 + p.x * 0.6 + p.y * 0.4)) * step(0.0, d);
        c = mix(c, vec3(0.93, 0.95, 0.94) * uFoam, foam * 0.5);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(860, 40).rotateX(-Math.PI / 2), mat);
  sea.position.y = SEA_Y; sea.frustumCulled = false; sea.matrixAutoUpdate = false; sea.updateMatrix();
  root.add(sea);
  const rainy = weather === 'rain';
  onTime((day) => {
    if (day) {
      U.uDeep.value.setHex(rainy ? 0x24333c : 0x0b3a52); U.uShallow.value.setHex(rainy ? 0x3b5458 : 0x2a8f96);
      U.uLight.value.copy(sky.uSun.value); U.uGlint.value.setRGB(1.0, 0.95, 0.85);
      U.uFoam.value = 1; U.uWarm.value = 0;
    } else {
      U.uDeep.value.setHex(0x050d1c); U.uShallow.value.setHex(0x0e2a3c);
      U.uLight.value.set(160, 120, -170).normalize(); U.uGlint.value.setRGB(0.5, 0.56, 0.7).multiplyScalar(rainy ? 0.1 : 1);
      U.uFoam.value = 0.3; U.uWarm.value = 0.05;
    }
  });
  return sea;
}
