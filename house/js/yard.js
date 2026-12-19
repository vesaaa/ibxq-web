// Yard and sky, in two looks (night and day, see setTime). Performance rules: sway runs in
// the vertex shader, repeated plants are InstancedMesh, each particle system is one draw
// call, everything pauses in room mode. The garden itself is in garden.js.
import * as THREE from '../../vendor/three.module.min.js';
import { rng, TEX, Batch, clamp, smooth, lerp, ASSET } from './util.js';
import { HW, HD, F2, PLANTERS } from './house.js';
import { buildGarden, PLOT } from './garden.js';
import { TIMES } from './lighting.js';

export const WEATHERS = { clear: 0.7, wind: 0.2, rain: 0.1 };
export function pickWeather(forced) {
  if (forced && WEATHERS[forced] !== undefined) return forced;
  let r = Math.random();
  for (const [k, w] of Object.entries(WEATHERS)) { if ((r -= w) <= 0) return k; }
  return 'clear';
}

// Shared uniforms for every swaying material.
export const SWAY = { uTime: { value: 0 }, uWind: { value: 0.3 } };

function addSway(mat, base, height, amp = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SWAY.uTime; sh.uniforms.uWind = SWAY.uWind;
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 swW = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      #else
        vec4 swW = modelMatrix * vec4(transformed, 1.0);
      #endif
      float swH = clamp((swW.y - ${base.toFixed(2)}) / ${height.toFixed(2)}, 0.0, 1.0);
      float swP = uTime * 1.25 + swW.x * 0.35 + swW.z * 0.27;
      float g = sin(swP) + 0.45 * sin(swP * 2.3 + 1.7) + 0.25 * sin(uTime * 5.1 + swW.y * 3.0);
      transformed.x += g * uWind * swH * swH * ${(0.06 * amp).toFixed(3)};
      transformed.z += cos(swP * 0.8) * uWind * swH * swH * ${(0.04 * amp).toFixed(3)};
    `);
  };
  mat.customProgramCacheKey = () => 'sway' + base + height + amp;
  return mat;
}

export function buildYard(scene, M, { quality, weather, reduced, events: eventsOn = true }) {
  const R = rng(11);
  const root = new THREE.Group(); root.name = 'yard'; scene.add(root);
  const B = new Batch();
  const out = { root, update: () => {} };
  const low = quality === 'low';
  // what differs between night and day registers here; out.setTime runs them all
  const timeSwaps = [];
  const onTime = (fn) => timeSwaps.push(fn);
  // Instance colours in two sets. Night colours carry the warm lift near the garden lamps,
  // day colours do not.
  const twoTone = (mesh, n) => {
    const N = new Float32Array(n * 3), D = new Float32Array(n * 3);
    return {
      set(i, day, night) { D.set(day, i * 3); N.set(night, i * 3); },
      done() {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N), 3);
        onTime((isDay) => { mesh.instanceColor.array.set(isDay ? D : N); mesh.instanceColor.needsUpdate = true; });
      },
    };
  };
  // garden lamp positions (built further down). Plants near a lamp get a warm lift in their
  // instance colour instead of a real light: free at run time.
  const LAMPS = [[1.9, HD + 2.6], [4.0, HD + 4.4], [-5.8, HD + 2.6], [-HW - 1.7, -1.0], [HW + 4.4, 1.6], [HW + 4.4, -6.6], [-2.6, -HD - 2.0], [2.9, -HD - 2.2]];
  const lampLift = (x, y, z, reach = 2.6) => {
    let k = 0;
    for (const [lx, lz] of LAMPS) { const d = Math.hypot(x - lx, y - 0.5, z - lz); k = Math.max(k, Math.max(0, 1 - d / reach)); }
    return k * k;
  };

  // ---------- sky dome ----------
  const skyCols = weather === 'rain'
    ? { top: 0x0d1424, mid: 0x26324a, hor: 0x4a5568, warm: 0x5a5560 }
    : { top: 0x081633, mid: 0x1f3f78, hor: 0x8ea6c8, warm: 0xd7a47c };
  // The clear sky is a blue-hour photo wrapped around the dome (mirrored, so it has no seam):
  // the warm band at its bottom edge is stretched up above the trees in the west and tucked
  // below the horizon elsewhere. Rain, and the moment before the photo arrives, use the
  // four-colour gradient.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      cTop: { value: new THREE.Color(skyCols.top) }, cMid: { value: new THREE.Color(skyCols.mid) },
      cHor: { value: new THREE.Color(skyCols.hor) }, cWarm: { value: new THREE.Color(skyCols.warm) },
      tSky: { value: null }, uPhoto: { value: 0 },
      tDay: { value: null }, uDay: { value: 0 }, uGain: { value: 1 }, uSun: { value: new THREE.Vector3(...TIMES.day.from).normalize() },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 cTop,cMid,cHor,cWarm,uSun; uniform sampler2D tSky,tDay; uniform float uPhoto,uDay,uGain; varying vec3 vP;
      void main(){ float h = clamp(vP.y,0.0,1.0);
        vec3 c = mix(cHor, cMid, smoothstep(0.0,0.28,h)); c = mix(c, cTop, smoothstep(0.25,0.85,h));
        float west = max(0.0, dot(normalize(vec3(vP.x,0.0,vP.z)), normalize(vec3(-0.8,0.0,-0.3))));
        float w = pow(west, 3.0) * (1.0-smoothstep(0.0,0.22,h));
        c = mix(c, cWarm, w*0.55);
        if (uPhoto > 0.5) {
          float ww = west * west;
          float v = mix(0.2 + 0.8 * pow(h, 0.7), 0.97 * pow(h, 1.5), ww);
          c = texture2D(tSky, vec2(atan(vP.z, vP.x) * 0.3183, clamp(v, 0.01, 0.99))).rgb;
        }
        if (uDay > 0.5) {
          c = texture2D(tDay, vec2(atan(vP.z, vP.x) * 0.3183, 0.02 + 0.96 * pow(h, 0.8))).rgb;
          float s = max(dot(normalize(vP), uSun), 0.0);
          c += vec3(1.0, 0.96, 0.88) * (pow(s, 900.0) * 4.0 + pow(s, 24.0) * 0.22);
        }
        gl_FragColor = vec4(c * uGain,1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
  sky.frustumCulled = false;
  root.add(sky);
  out.sky = sky;
  out.skyReady = new Promise((res) => {
    if (weather === 'rain') return;
    new THREE.TextureLoader().load(ASSET + 'tex/sky.jpg', (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.MirroredRepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
      skyMat.uniforms.tSky.value = t; skyMat.uniforms.uPhoto.value = 1; res();
    }, undefined, () => {});
  });
  // the day sky is fetched the first time it is needed
  let dayReady = null;
  out.skyFor = (day) => {
    if (!day) return out.skyReady;
    return dayReady ||= new Promise((res) => {
      new THREE.TextureLoader().load(ASSET + 'tex/sky-day.jpg', (t) => {
        t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.MirroredRepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
        skyMat.uniforms.tDay.value = t; res();
      }, undefined, () => res());
    });
  };
  onTime((day) => { skyMat.uniforms.uDay.value = day && skyMat.uniforms.tDay.value ? 1 : 0; });
  // one image, several textures (each with its own repeat) — used by the woods and plants
  const photo = (url, { srgb = true, onLoad } = {}) => {
    const t = new THREE.Texture();
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    (photo.cache[url] ||= new Promise((res) => new THREE.ImageLoader().load(url, res, undefined, () => {}))).then((img) => { t.image = img; t.needsUpdate = true; onLoad?.(t); });
    return t;
  };
  photo.cache = {};

  // stars: fade in over the first ~40 s, twinkle in the shader
  let stars = null;
  if (weather !== 'rain') {
    const n = low ? 400 : 900;
    const pos = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, e = 0.12 + Math.pow(R(), 0.7) * 1.35;
      pos[i * 3] = Math.cos(a) * Math.cos(e) * 380; pos[i * 3 + 1] = Math.sin(e) * 380; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 380;
      ph[i] = R() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
    const sm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: SWAY.uTime, uFade: { value: 0 }, uPx: { value: 1 } },
      vertexShader: `attribute float ph; uniform float uTime, uFade, uPx; varying float vA;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_Position.z = gl_Position.w*0.9999;
          float h = normalize(position).y;
          vA = uFade * smoothstep(0.1,0.5,h) * (0.55 + 0.45*sin(uTime*(1.0+fract(ph)*2.0)+ph)) * (0.4+fract(ph*7.3)*0.6);
          gl_PointSize = (1.2 + fract(ph*3.1)*1.6) * uPx; }`,
      fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord-0.5; float a = smoothstep(0.5,0.0,length(d)); gl_FragColor = vec4(vec3(0.9,0.94,1.0), a*vA); }',
    });
    stars = new THREE.Points(g, sm);
    stars.frustumCulled = false;
    root.add(stars);
    onTime((day) => { stars.visible = !day; });
  }
  out.stars = stars;

  // moon
  {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    let g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,250,235,1)'); g.addColorStop(0.17, 'rgba(250,245,225,1)'); g.addColorStop(0.2, 'rgba(220,230,255,0.35)'); g.addColorStop(1, 'rgba(160,190,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: weather === 'rain' ? 0.15 : 1 }));
    moon.position.set(160, 120, -170); moon.scale.setScalar(70);
    root.add(moon);
    onTime((day) => { moon.visible = !day; });
  }

  // ---------- ground ----------
  // Gravel only where people walk: an apron round the house and a forecourt to the south
  // (garden.js adds the path to the gate and the fire circle). The rest of the plot is lawn.
  const gm = new THREE.MeshStandardMaterial({ map: TEX.gravel, bumpMap: TEX.gravel, bumpScale: 2.5, roughness: weather === 'rain' ? 0.45 : 0.95, color: 0xa9a49e });
  const GB = new Batch();
  const pave = (x0, x1, z0, z1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (z1 - z0));
    GB.add(g, gm, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition((x0 + x1) / 2, 0.004, (z0 + z1) / 2));
  };
  pave.add = (g, m) => GB.add(g, gm, m);
  const FORE = HD + 4.4;      // south edge of the forecourt
  pave(-HW - 1.5, HW + 4.6, -HD - 1.5, HD);
  pave(-HW - 2.6, HW + 3.4, HD, FORE);
  {
    // A slow light/dark pattern, drawn once on a canvas that spans the whole surface, is
    // multiplied into the ground colour: mown stripes on the lawn, patchiness on the meadow.
    // It hides the repeat of the 3 m turf tile.
    const patterned = (color, draw) => {
      const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n;
      const cx = cv.getContext('2d'), im = cx.createImageData(n, n), d = im.data;
      for (let i = 0; i < n * n; i++) { const k = draw((i % n) / n, ((i / n) | 0) / n); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = k * 255; d[i * 4 + 3] = 255; }
      cx.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(cv); t.channel = 1;
      const m = new THREE.MeshStandardMaterial({ map: TEX.lawn, lightMap: t, lightMapIntensity: 0, roughness: 1, color });
      m.envMapIntensity = 0.2;
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#ifdef USE_LIGHTMAP\n  { float st = texture2D( lightMap, vLightMapUv ).g; reflectedLight.indirectDiffuse *= st; reflectedLight.directDiffuse *= st; }\n#endif');
      };
      return m;
    };
    const ph = [R() * 6, R() * 6, R() * 6, R() * 6];
    const drift = (u, v, f) => 0.5 + 0.25 * Math.sin(u * f + ph[0] + Math.sin(v * f * 0.7 + ph[1]) * 1.6) + 0.25 * Math.sin(v * f * 1.3 + ph[2] + Math.sin(u * f * 0.9 + ph[3]) * 1.4);
    const flat = (w, d, tile) => {
      const g = new THREE.PlaneGeometry(w, d), uv = g.attributes.uv, uv1 = new Float32Array(uv.count * 2);
      for (let i = 0; i < uv.count; i++) { uv1[i * 2] = uv.getX(i); uv1[i * 2 + 1] = uv.getY(i); uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile); }
      g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
      return g.rotateX(-Math.PI / 2);
    };
    // lawn inside the garden wall: mown in bands about 1.3 m wide
    const pw = PLOT.x1 - PLOT.x0, pd = PLOT.z1 - PLOT.z0;
    const turfMat = patterned(0x86948a, (u, v) => 0.8 + (Math.floor(u * pw / 1.3) & 1) * 0.11 + (drift(u, v, 9) - 0.5) * 0.12 + (R() - 0.5) * 0.04);
    const turf = new THREE.Mesh(flat(pw, pd, 3), turfMat);
    turf.position.set((PLOT.x0 + PLOT.x1) / 2, -0.002, (PLOT.z0 + PLOT.z1) / 2); turf.receiveShadow = true;
    root.add(turf);
    // rough meadow from the wall to the woods: the same turf photo, larger, drier, patchy
    const meadow = patterned(0x566153, (u, v) => 0.62 + drift(u, v, 23) * 0.38 + (R() - 0.5) * 0.05);
    const field = new THREE.Mesh(flat(300, 300, 7), meadow);
    field.position.y = -0.012; field.receiveShadow = true;
    root.add(field);
    // contact shadow around the house (cheap AO instead of a shadow map)
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
    x.shadowColor = '#fff'; x.shadowBlur = 14; x.fillStyle = '#fff'; x.fillRect(30, 26, 68, 76);
    const at = new THREE.CanvasTexture(c);
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 * 1.45, HD * 2 * 1.4), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: at, transparent: true, opacity: 0.55, depthWrite: false }));
    ao.rotation.x = -Math.PI / 2; ao.position.y = 0.012;
    root.add(ao);
    onTime((day) => { turfMat.color.setHex(day ? 0xd9dcc6 : 0x86948a); meadow.color.setHex(day ? 0xf2e9b4 : 0x566153); ao.material.opacity = day ? 0.3 : 0.55; });
  }

  // window light pools on the ground in front of the lit ground-floor windows
  const pools = [];
  const pool = (x, z, sx, sz, op) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xffb070, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); root.add(m); pools.push(m); return m;
  };
  onTime((day) => { for (const m of pools) m.visible = !day; });
  pool(-1.9, HD + 1.9, 8.4, 5.0, 0.5);
  pool(HW + 2.2, -2.8, 6.0, 7.4, 0.45);
  pool(2.9, -HD - 1.2, 3.4, 2.6, 0.25);
  pool(3.4, HD + 1.3, 4.2, 3.2, 0.4);      // porch lamp and step lights

  // ---------- the garden: boundary, hedges, beds, trees, pool, furniture ----------
  const extraSpots = [], bloomSpots = [];
  const garden = buildGarden({
    root, M, low, photo, addSway, lampLift, pave, glowPool: pool, onTime, twoTone,
    spot: (...a) => extraSpots.push(a), bloom: (...a) => bloomSpots.push(a),
  });
  for (const m of GB.build(root, { receiveShadow: true })) m.matrixAutoUpdate = false;
  // stone kerb where gravel meets lawn
  {
    const a0 = -HW - 1.5, a1 = HW + 4.6, n0 = -HD - 1.5, f0 = -HW - 2.6, f1 = HW + 3.4, s1 = FORE, k = 0.12;
    const run = (ax, az, bx, bz) => B.box(Math.abs(bx - ax) + k, 0.07, Math.abs(bz - az) + k, M.stone, (ax + bx) / 2, 0.03, (az + bz) / 2);
    run(a0, n0, a1, n0); run(a0, n0, a0, HD); run(a1, n0, a1, HD);
    run(f0, HD, a0, HD); run(f1, HD, a1, HD); run(f0, HD, f0, s1); run(f1, HD, f1, s1); run(f0, s1, f1, s1);
  }

  // boulder by the maple
  {
    // smooth-shaded: an indexed sphere pushed around by a few sine lobes
    const g = new THREE.SphereGeometry(0.6, 18, 12);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const f = 0.9 + 0.12 * Math.sin(v.x * 4.1 + 1) * Math.cos(v.z * 3.3) + 0.08 * Math.sin(v.y * 6 + v.x * 2);
      v.multiplyScalar(f); v.y *= 0.62; v.x *= 1.25;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.2); }
    B.add(g, M.boulder, new THREE.Matrix4().makeTranslation(-7.1, 0.2, 8.6));
  }
  B.build(root, { castShadow: true, receiveShadow: true });

  // ---------- Japanese maple (south-west) ----------
  {
    const base = new THREE.Vector3(-8.4, 0, 6.9);
    const bark = new THREE.MeshStandardMaterial({ color: 0x3a2e28, roughness: 0.9 });
    const branches = new Batch();
    const tips = [];
    const grow = (p, dir, len, r, depth) => {
      const end = p.clone().addScaledVector(dir, len);
      const mid = p.clone().lerp(end, 0.5).add(new THREE.Vector3((R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2));
      const curve = new THREE.QuadraticBezierCurve3(p, mid, end);
      branches.add(new THREE.TubeGeometry(curve, 4, r, 6, false), bark);
      if (depth === 0) { tips.push(end); return; }
      const n = depth > 2 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const d = dir.clone().add(new THREE.Vector3((R() - 0.5) * 1.5, 0.25 + R() * 0.4, (R() - 0.5) * 1.5)).normalize();
        grow(end, d, len * (0.62 + R() * 0.15), r * 0.62, depth - 1);
      }
    };
    grow(base, new THREE.Vector3(0.12, 1, -0.05).normalize(), 1.4, 0.13, 3);
    grow(base.clone().add(new THREE.Vector3(0.05, 0.6, 0)), new THREE.Vector3(-0.5, 0.8, 0.3).normalize(), 1.1, 0.08, 2);
    const bm = branches.build(root);
    void bm;
    // Leaves: cards carrying a photo of a whole twig of maple leaves (about 25 per card),
    // so the crown has real leaf shapes at a fraction of the instances single leaves need.
    const n = low ? 180 : 340;
    const leafMat = addSway(new THREE.MeshStandardMaterial({
      map: photo(ASSET + 'tex/maple.jpg'), alphaMap: photo(ASSET + 'tex/maple-a.png', { srgb: false }),
      alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75, emissive: 0x3a0e05, emissiveIntensity: 0.45,
    }), 1.0, 3.5, 1.4);
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), leafMat, n);
    const tt = twoTone(leaves, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const eu = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const tip = tips[Math.floor(R() * tips.length)];
      const off = new THREE.Vector3((R() - 0.5) * 1.5, (R() - 0.35) * 0.9, (R() - 0.5) * 1.5);
      const p = tip.clone().add(off);
      // twigs lean every way but mostly hang outward and down, in loose tiers
      q.setFromEuler(eu.set(-Math.PI / 2 + (R() - 0.5) * 2.0, R() * 6.28, (R() - 0.5) * 1.6, 'YXZ'));
      s.setScalar(0.6 + R() * 0.6);
      m.compose(p, q, s);
      leaves.setMatrixAt(i, m);
      // the photo is crimson; pull it toward the deep red-orange of the concept, darker
      // inside the crown, lifted where a garden lamp shines up from below
      const v0 = 0.5 + R() * 0.45, v = v0 + lampLift(p.x, p.y, p.z, 5.5) * 1.3, g = 0.62 + R() * 0.3, b = 0.3 + R() * 0.25, d = v0 * 1.45;
      tt.set(i, [d, d * g, d * b], [v, v * g, v * b]);
    }
    tt.done();
    onTime((day) => { leafMat.emissiveIntensity = day ? 0.08 : 0.45; });
    leaves.castShadow = true;
    root.add(leaves);
    out.mapleTips = tips;
    out.maple = base;
  }

  // ---------- shrubs around the foundation + yard ----------
  {
    const spots = [];
    // S(x, z, radius, base height, blooms): blooms picks a flower colour set, 0 = none
    const S = (x, z, r, y = 0, fl = 0) => spots.push([x, z, r, y, fl]);
    for (let z = -5.4; z <= 5.4; z += 1.35) S(-HW - 0.9, z, 0.5 + R() * 0.2, 0, Math.abs(z) < 1 ? 2 : 0);
    S(-HW + 0.25, HD + 0.9, 0.5, 0, 1); S(-3.2, HD + 0.85, 0.4, 0, 1); S(-1.6, HD + 0.85, 0.42, 0, 3); S(0.1, HD + 0.85, 0.4, 0, 1);
    S(HW + 0.7, HD - 0.5, 0.6); S(HW + 0.8, 3.6, 0.5, 0, 2); S(HW + 0.8, 1.0, 0.45, 0, 2);
    for (let x = -3.4; x <= 4.4; x += 1.3) if (Math.abs(x) > 1.9) S(x, -HD - 1.0, 0.5, 0, x > 0 ? 3 : 0);
    S(-11.0, 2.0, 0.75); S(-12.0, -4.5, 0.85); S(-9.5, -10.8, 0.75, 0, 2); S(7.5, -11.0, 0.8); S(10.8, 7.5, 0.75, 0, 3); S(-5.6, 12.0, 0.6); S(8.2, 11.0, 0.65);
    S(-9.6, 7.6, 0.5, 0, 1); S(-7.4, 5.4, 0.45, 0, 3); S(-6.3, 9.3, 0.4, 0, 1);      // round the maple and the boulder
    S(HW + 4.6, -3.0, 0.5, 0, 1); S(HW + 4.5, -0.6, 0.42, 0, 3); S(HW + 4.6, -5.2, 0.45, 0, 2);   // garden side of the terrace
    // planted boxes and pots on the house
    for (const x of PLANTERS.balcony) { S(x - 0.3, HD + 1.47, 0.3, F2 + 0.62, 1); S(x + 0.32, HD + 1.47, 0.28, F2 + 0.62, 3); }
    S(4.22, HD + 0.5, 0.42, 0.9); S(1.93, HD + 0.48, 0.3, 0.78, 2);
    for (const z of PLANTERS.deck) S(HW + 3.22, z, 0.4, 0.83, 1);
    for (const a of extraSpots) S(...a);      // the garden's beds
    const per = low ? 6 : 9;
    const n = spots.length * per;
    const mat = addSway(new THREE.MeshStandardMaterial({
      map: photo(ASSET + 'tex/shrub.jpg'), alphaMap: photo(ASSET + 'tex/shrub-a.png', { srgb: false }),
      alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85,
    }), 0.0, 1.4, 0.8);
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
    const tt = twoTone(mesh, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), c = new THREE.Color();
    let k = 0;
    for (const [x, z, r, y0] of spots) {
      const shape = 0.7 + R() * 0.9;      // low mound … upright bush
      for (let i = 0; i < per; i++) {
        // upright cards fanned around the centre, each a little off-axis and at its own height
        // upright cards fanned around the centre; each has its own size, lean and roll so the
        // clump gets an irregular outline instead of a clipped ball
        const a = (i / per) * Math.PI + R() * 0.5, d = r * R() * 0.8, hgt = r * (0.55 + R() * 0.9) * shape;
        const p = new THREE.Vector3(x + Math.cos(a * 2.3) * d, y0 + hgt * 0.5 + R() * r * 0.2, z + Math.sin(a * 2.3) * d);
        q.setFromEuler(new THREE.Euler((R() - 0.5) * 0.7, a, (R() - 0.5) * 1.4, 'YXZ'));
        sc.set(r * (1.1 + R() * 1.1), hgt * (1.2 + R() * 0.5), 1);
        m.compose(p, q, sc);
        mesh.setMatrixAt(k, m);
        const v = 0.38 + R() * 0.3, lift = lampLift(p.x, p.y, p.z) * 1.6, cr = 0.8 + R() * 0.25, cb = 0.75 + R() * 0.2, dv = v * 1.55;
        tt.set(k, [dv * cr, dv, dv * cb], [v * cr + lift, v + lift * 0.8, v * cb + lift * 0.42]);
        k++;
      }
    }
    tt.done();
    mesh.castShadow = true;
    root.add(mesh);

    // Blooms on some of the bushes: small faceted beads in four colourways, one instanced
    // mesh. This is where the garden gets its colour.
    const SETS = [null, [0xf4efe4, 0xf7e9d2, 0xe9e2d0], [0xeaa6b6, 0xf2c4cc, 0xd98aa0], [0xb8a4dc, 0xd3c6ec, 0x9c8fd0]];
    const nPer = low ? 14 : 28;
    // [x, z, radius, base height, colour set, how many]; trees in blossom come from the garden
    const fs = [...spots.filter((sp) => sp[4]).map((sp) => [...sp, nPer]), ...bloomSpots];
    const total = fs.reduce((a, f) => a + f[5], 0);
    const blooms = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true }), total);
    const bt = twoTone(blooms, total);
    let b = 0;
    for (const [x, z, r, y0, fl, cnt, big = 1] of fs) {
      for (let i = 0; i < cnt; i++) {
        const a = R() * Math.PI * 2, rr = r * (0.25 + R() * 0.75), h = r * (0.55 + R() * 0.75) * (1 - 0.35 * (rr / r) * (rr / r));
        const p = new THREE.Vector3(x + Math.cos(a) * rr, y0 + h, z + Math.sin(a) * rr);
        q.setFromEuler(new THREE.Euler(R() * 3, R() * 3, 0));
        const s = (0.02 + R() * 0.022) * big;
        m.compose(p, q, sc.set(s * 1.2, s * 0.85, s * 1.2));
        blooms.setMatrixAt(b, m);
        const lift = 0.62 + lampLift(p.x, p.y, p.z, 3.2) * 0.9;
        c.setHex(SETS[fl][i % 3]);
        bt.set(b, [c.r, c.g, c.b], [c.r * lift, c.g * lift, c.b * lift]);
        b++;
      }
    }
    bt.done();
    root.add(blooms);
  }

  // ---------- background woods ----------
  // Two rings of a keyed woodland-edge photo (colour JPEG + 8-bit alpha), mirrored around
  // the yard: 2 draw calls, 192 triangles, no per-frame work. The far ring is taller, bluer
  // and offset, which gives the tree line some depth as the camera orbits.
  {
    const ring = (radius, height, y0, repeats, offset, tint, dayTint) => {
      const set = (t) => { t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.x = repeats; t.offset.x = offset; };
      const map = photo(ASSET + 'tex/treeline.jpg'), alpha = photo(ASSET + 'tex/treeline-a.png', { srgb: false });
      set(map); set(alpha);
      const mat = new THREE.MeshBasicMaterial({ map, alphaMap: alpha, alphaTest: 0.5, color: tint, side: THREE.BackSide });
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 48, 1, true), mat);
      mesh.position.y = y0 + height / 2;
      root.add(mesh);
      // the photo was taken at dusk: by day it is lifted and warmed, the far ring hazed
      onTime((day) => { if (day) mat.color.setRGB(...dayTint); else mat.color.setHex(tint); });
    };
    ring(64, 17, -0.6, 8, 0.13, weather === 'rain' ? 0x4a5058 : 0x7c8894, [1.95, 1.8, 1.3]);
    ring(98, 27, -0.6, 8, 0.61, weather === 'rain' ? 0x3a4048 : 0x55657e, [1.6, 1.7, 1.55]);
  }

  // ---------- garden lamps (switch on one by one) ----------
  // 8 lamps in 4 draw calls: posts (batch), heads (instanced colours), halos (one points
  // object) and ground pools (one merged mesh). Per-lamp brightness lives in uOn[8].
  const lampOn = { value: new Array(8).fill(0) };
  const lamps = [];
  {
    const spots = LAMPS;
    const LB = new Batch();
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.092, 0.155, 0.092), new THREE.MeshBasicMaterial({ toneMapped: false }), spots.length);
    const hp = new Float32Array(spots.length * 3), hi = new Float32Array(spots.length);
    const poolGeos = [];
    spots.forEach(([x, z], i) => {
      // bollard: slim post, four-sided glass lantern between corner bars, flat cap
      LB.box(0.09, 0.42, 0.09, M.blackMetal, x, 0.21, z);
      for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) LB.box(0.014, 0.16, 0.014, M.blackMetal, x + ax * 0.05, 0.5, z + az * 0.05);
      LB.box(0.14, 0.025, 0.14, M.blackMetal, x, 0.59, z);
      heads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.5, z));
      heads.setColorAt(i, new THREE.Color(0x2a2018));
      hp.set([x, 0.5, z], i * 3); hi[i] = i;
      const pg = new THREE.PlaneGeometry(4.2, 4.2).rotateX(-Math.PI / 2).translate(x, 0.025, z);
      pg.setAttribute('aIdx', new THREE.BufferAttribute(new Float32Array(4).fill(i), 1));
      poolGeos.push(pg);
      lamps.push({ i, on: -1 });
    });
    LB.build(root);
    root.add(heads);
    out.lampHeads = heads;
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
    hg.setAttribute('aIdx', new THREE.BufferAttribute(hi, 1));
    const halo = new THREE.Points(hg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uOn: lampOn, uPx: { value: 1 }, uH: { value: 800 } },
      vertexShader: 'attribute float aIdx; uniform float uOn[8]; uniform float uPx, uH; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; vA = uOn[int(aIdx)]; gl_PointSize = uH * 0.9 * projectionMatrix[1][1] / -mv.z; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = pow(max(0.0,1.0-d),2.2); gl_FragColor = vec4(vec3(1.0,0.76,0.48)*a*vA*0.8, 1.0); }',
    }));
    halo.frustumCulled = false;
    root.add(halo);
    out.lampHalo = halo;
    const ng = new THREE.BufferGeometry();
    const n = poolGeos.length * 6;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Float32Array(n);
    poolGeos.forEach((g, k) => { const ni = g.toNonIndexed(); pos.set(ni.attributes.position.array, k * 18); uv.set(ni.attributes.uv.array, k * 12); idx.set(ni.attributes.aIdx.array, k * 6); });
    ng.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    ng.setAttribute('aIdx', new THREE.BufferAttribute(idx, 1));
    const pools = new THREE.Mesh(ng, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uOn: lampOn, uMap: { value: TEX.glow } },
      vertexShader: 'attribute float aIdx; uniform float uOn[8]; varying float vA; varying vec2 vUv; void main(){ vUv = uv; vA = uOn[int(aIdx)]; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D uMap; varying float vA; varying vec2 vUv; void main(){ float a = texture2D(uMap, vUv).a; gl_FragColor = vec4(vec3(1.0,0.66,0.38)*a*vA*0.85, 1.0); }',
    }));
    root.add(pools);
  }

  // ---------- weather particles ----------
  let leavesFall = null, rain = null, ripples = null;
  if (weather === 'wind') {
    const n = low ? 40 : 90;
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(0.12, 0.12));
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { seed[i * 4] = R(); seed[i * 4 + 1] = R(); seed[i * 4 + 2] = R(); seed[i * 4 + 3] = R(); }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      transparent: false, side: THREE.DoubleSide,
      uniforms: { uTime: SWAY.uTime, uMap: { value: TEX.leaf }, uOrigin: { value: out.maple.clone().add(new THREE.Vector3(0, 0, 0)) } },
      vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform vec3 uOrigin; varying vec2 vUv; varying vec3 vCol;
        mat3 rot(vec3 a){ float cx=cos(a.x),sx=sin(a.x),cy=cos(a.y),sy=sin(a.y),cz=cos(a.z),sz=sin(a.z);
          return mat3(cy*cz, cy*sz, -sy, sx*sy*cz-cx*sz, sx*sy*sz+cx*cz, sx*cy, cx*sy*cz+sx*sz, cx*sy*sz-sx*cz, cx*cy); }
        void main(){ vUv = uv;
          float T = 9.0 + aSeed.w*6.0; float t = mod(uTime + aSeed.x*T, T)/T;
          vec3 start = uOrigin + vec3((aSeed.y-0.5)*2.6, 2.2 + aSeed.z*1.6, (aSeed.x-0.5)*2.6);
          vec3 p = start + vec3(t*7.0 + sin(t*12.0+aSeed.y*6.0)*0.5, -t*(start.y-0.03), t*3.0 + cos(t*9.0+aSeed.z*6.0)*0.4);
          p.y = max(p.y, 0.03);
          vec3 lp = rot(vec3(uTime*(1.0+aSeed.y*2.0), uTime*(0.7+aSeed.z), aSeed.w*6.0)) * position;
          if (p.y <= 0.031) lp = vec3(lp.x, 0.0, lp.y);
          vCol = mix(vec3(0.55,0.09,0.05), vec3(0.75,0.28,0.08), aSeed.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(p + lp, 1.0); }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vCol; void main(){ float a = texture2D(uMap, vUv).a; if (a < 0.45) discard; gl_FragColor = vec4(vCol*0.55, 1.0); }',
    });
    leavesFall = new THREE.Mesh(g, mat);
    leavesFall.frustumCulled = false;
    root.add(leavesFall);
  }
  if (weather === 'rain') {
    const n = low ? 700 : 1600;
    const pos = new Float32Array(n * 6), sd = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = (R() - 0.5) * 40, z = (R() - 0.5) * 40, s = R();
      pos.set([x, 0, z, x, 1, z], i * 6);
      sd[i * 2] = s; sd[i * 2 + 1] = s;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(sd, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: SWAY.uTime },
      vertexShader: `attribute float aS; uniform float uTime; varying float vA;
        void main(){ float H = 22.0; float y = mod(H - (uTime*11.0 + aS*H*7.0), H);
          vec3 p = vec3(position.x + position.y*0.12, y + position.y*0.55, position.z);
          vA = 0.18 + 0.2*fract(aS*13.0);
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.75,0.8,0.9,vA); }',
    });
    rain = new THREE.LineSegments(g, mat);
    rain.frustumCulled = false;
    root.add(rain);
    // puddle ripples: a few decals with expanding rings
    const rm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: SWAY.uTime },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float ring(vec2 c, float t){ float r = length(vUv-c); float rad = fract(t)*0.22; return smoothstep(0.012,0.0,abs(r-rad))*(1.0-fract(t)); }
        void main(){ float a = 0.0;
          for (int i=0;i<5;i++){ float fi=float(i); vec2 c = vec2(fract(sin(fi*12.9)*43.7), fract(sin(fi*78.2)*12.3))*0.6+0.2; a += ring(c, uTime*0.8 + fi*0.37); }
          float puddle = smoothstep(0.5,0.3,length(vUv-0.5));
          gl_FragColor = vec4(vec3(0.6,0.7,0.85)*a*puddle*0.5 + vec3(0.05,0.07,0.1)*puddle*0.0, a*puddle*0.5); }`,
    });
    ripples = [];
    for (const [x, z, s] of [[0.5, HD + 3.5, 2.2], [-3.2, HD + 2.4, 1.6], [HW + 2.2, 3.0, 1.8], [-HW - 2.2, -2.5, 1.7], [2.5, -HD - 2.6, 1.6]]) {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.7), rm);
      pm.rotation.x = -Math.PI / 2; pm.position.set(x, 0.03, z); root.add(pm); ripples.push(pm);
      const dark = new THREE.Mesh(new THREE.CircleGeometry(s * 0.36, 24), new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 }));
      dark.rotation.x = -Math.PI / 2; dark.scale.y = 0.7; dark.position.set(x, 0.025, z); root.add(dark);
    }
  }

  // ---------- random events: aircraft lights crossing the night sky (off unless ?ambient=1) ----------
  const events = { plane: null, current: null, next: 7 + Math.random() * 5 };
  function startEvent() { events.plane ||= makePlane(root); events.current = planeEvent(events.plane); }
  out.forceEvent = (k) => { events.current?.stop?.(); events.current = null; if (k === 'plane') startEvent(); };

  let age = 0, isDay = false, lampT0 = 0;
  // Night and day. Lamps, stars and window glows are night things; by day the sky, the
  // woods and the plant colours change. Called behind a fade, so everything switches at once.
  out.setTime = (day) => {
    if (isDay && !day) lampT0 = age;      // lamps come on one by one again at dusk
    isDay = day;
    for (const fn of timeSwaps) fn(day);
  };
  const windBase = weather === 'wind' ? 1.0 : weather === 'rain' ? 0.55 : 0.28;
  out.vaneAngle = 0;
  out.update = (t, dt, house) => {
    age += dt;
    SWAY.uWind.value = reduced ? 0 : windBase * (0.75 + 0.25 * Math.sin(t * 0.13) + 0.15 * Math.sin(t * 0.71));
    if (stars) stars.material.uniforms.uFade.value = reduced ? 1 : smooth(clamp((age - lampT0 - 2) / 40, 0, 1)) * (weather === 'wind' ? 0.8 : 1);
    garden.update(t, SWAY.uWind.value);
    // lamps come on one after another during the first seconds
    lamps.forEach((l, i) => {
      const k = isDay ? 0 : reduced ? 1 : smooth(clamp((age - lampT0 - 1.2 - i * 0.55) / 0.6, 0, 1));
      if (k !== l.on) {
        l.on = k;
        lampOn.value[i] = k;
        out.lampHeads.setColorAt(i, new THREE.Color(lerp(0.16, 1.0, k), lerp(0.12, 0.84, k), lerp(0.09, 0.58, k)));
        out.lampHeads.instanceColor.needsUpdate = true;
      }
    });
    // weathervane: slow, follows the wind with some hunting
    if (house.vane) {
      const target = -0.9 + Math.sin(t * 0.05) * 0.6 + Math.sin(t * 0.37) * 0.12 * SWAY.uWind.value;
      out.vaneAngle += (target - out.vaneAngle) * Math.min(1, dt * 0.8);
      house.vane.rotation.y = out.vaneAngle;
    }
    if (reduced || !eventsOn || isDay) return;
    if (events.current) {
      if (events.current.update(dt, t) === false) { events.current = null; events.next = 20 + Math.random() * 40; }
    } else {
      events.next -= dt;
      if (events.next <= 0) startEvent();
    }
  };
  return out;
}

// ---------- aircraft lights crossing the sky ----------
function makePlane(root) {
  const g = new THREE.Group();
  const mk = (c, x) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.position.x = x; s.scale.setScalar(2.2); g.add(s); return s; };
  const red = mk(0xff3030, -1.2), green = mk(0x30ff60, 1.2), white = mk(0xffffff, 0);
  g.visible = false;
  root.add(g);
  return { g, red, green, white };
}
function planeEvent(pl) {
  const a = Math.random() * Math.PI * 2;
  const from = new THREE.Vector3(Math.cos(a) * 260, 95 + Math.random() * 30, Math.sin(a) * 260);
  const to = from.clone().multiplyScalar(-1); to.y = from.y + 10;
  let t = 0;
  pl.g.visible = true;
  return {
    stop() { pl.g.visible = false; },
    update(dt) {
      t += dt / 32;
      pl.g.position.copy(from).lerp(to, t);
      pl.g.lookAt(to);
      const blink = (t * 32) % 1.2 < 0.08;
      pl.white.material.opacity = blink ? 1 : 0.0;
      pl.red.material.opacity = 0.8; pl.green.material.opacity = 0.8;
      if (t >= 1) { pl.g.visible = false; return false; }
    },
  };
}
