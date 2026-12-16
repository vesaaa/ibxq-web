// The hero orrery in WebGL (three.js). Loaded on demand by index.html; if it fails to load or WebGL
// is unavailable, the page keeps its 2D canvas version.
//
// The heart is the star. Each product is a small model that says what it is:
//   Vitatome      an atom: nucleus and two electron rings
//   VsTerm        a terminal window with a blinking prompt
//   VsTV          a television showing a split screen
//   CloudRoam     a cloud with a flying sword and its rider circling it
//   HomeAltar     an incense burner: three sticks, glowing tips, rising smoke
import * as THREE from './vendor/three.module.min.js';

const TAU = Math.PI * 2;
let GLOW = null;   // shared soft-dot texture, made once in start()
const col = c => new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255);

function glowTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(0.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function tvTexture(){
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#120B08'; x.fillRect(0, 0, 256, 160);
  const pane = (px, py, w, h, a, b) => { const g = x.createLinearGradient(px, py, px + w, py + h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(px, py, w, h); };
  pane(6, 6, 160, 148, '#F7B26F', '#B2482A'); pane(172, 6, 78, 71, '#6FA2F0', '#34407F'); pane(172, 83, 78, 71, '#9C8EF2', '#40306F');
  x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(26, 122, 104, 6); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(26, 134, 70, 5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---- product models: each returns a group about 1 unit in radius, with an optional tick(seconds) ----
const std = (color, glow = 0.3, rough = 0.45) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: rough, metalness: 0.05 });
const models = {
  vita(c){
    const g = new THREE.Group(), light = c.clone().lerp(new THREE.Color(1, 1, 1), 0.45);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 24), std(c, 0.35, 0.3)));
    const rings = [[1.1, 0.3], [-0.9, -0.5]].map(([rx, rz], i) => {
      const pivot = new THREE.Group(); pivot.rotation.set(rx, 0, rz);
      pivot.add(new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.045, 8, 64), new THREE.MeshBasicMaterial({ color: light })));
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pivot.add(e); g.add(pivot); return { e, sp: i ? -1.7 : 1.3 };
    });
    g.userData.tick = t => { for (const r of rings){ const a = t * r.sp; r.e.position.set(Math.cos(a) * 1.45, Math.sin(a) * 1.45, 0); } g.rotation.y = t * 0.25; };
    return g;
  },
  term(c){
    const g = new THREE.Group(); g.userData.face = true;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.75, 0.34), std(c, 0.25)));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.28), new THREE.MeshBasicMaterial({ color: 0x110E26 })); screen.position.set(0, -0.1, 0.175); g.add(screen);
    const ink = new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(1, 1, 1), 0.55) });
    const bar = (w, x, y, rot) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.11), ink); m.position.set(x, y, 0.18); m.rotation.z = rot; g.add(m); return m; };
    bar(0.42, -0.66, 0.02, -0.6); bar(0.42, -0.66, -0.2, 0.6);             // the ">" prompt
    const cursor = bar(0.42, -0.1, -0.33, 0);
    g.userData.tick = t => { cursor.visible = (t * 1.6) % 1 < 0.6; };
    return g;
  },
  tv(c){
    const g = new THREE.Group(); g.userData.face = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.66, 0.3), std(c, 0.25)); body.position.y = 0.2; g.add(body);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 1.42), new THREE.MeshBasicMaterial({ map: tvTexture() })); screen.position.set(0, 0.2, 0.155); g.add(screen);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 12), std(c, 0.2)); neck.position.y = -0.78; g.add(neck);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.09, 0.5), std(c, 0.2)); foot.position.y = -0.98; g.add(foot);
    return g;
  },
  roam(c){
    const g = new THREE.Group();
    const cloud = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: 0xF6FBFF, emissive: c, emissiveIntensity: 0.32, roughness: 1 });
    for (const [x, y, z, r] of [[-0.72, -0.12, 0, 0.56], [-0.12, 0.2, 0, 0.76], [0.58, 0, 0.05, 0.6], [0.1, -0.22, 0.3, 0.55], [1.02, -0.2, 0, 0.36], [-0.3, -0.2, -0.3, 0.5]]){
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), white); m.position.set(x, y, z); cloud.add(m);
    }
    cloud.scale.setScalar(0.92); g.add(cloud);
    const pivot = new THREE.Group(); pivot.rotation.set(0.5, 0, 0.28); g.add(pivot);
    // a flying sword with its rider, circling the cloud
    const sword = new THREE.Group(), steel = new THREE.MeshBasicMaterial({ color: 0xEAFBFF }), rose = new THREE.MeshBasicMaterial({ color: 0xFF9CAB });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.05, 0.17), steel);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.42), rose); guard.position.x = -0.5;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.1), rose); grip.position.x = -0.7;
    const rider = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), rose); rider.position.set(-0.05, 0.2, 0);
    sword.add(blade, guard, grip, rider); pivot.add(sword);
    g.userData.tick = t => { const a = t * 1.1; sword.position.set(Math.cos(a) * 1.8, 0, -Math.sin(a) * 1.8); sword.rotation.set(0, a + Math.PI / 2, 0); cloud.position.y = Math.sin(t * 0.9) * 0.06; };
    return g;
  },
  altar(c){
    const g = new THREE.Group(); g.userData.face = true;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.6, 0.72, 28), std(c, 0.3, 0.3)); bowl.position.y = -0.5; g.add(bowl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.07, 10, 40), std(c, 0.45, 0.25)); rim.rotation.x = Math.PI / 2; rim.position.y = -0.14; g.add(rim);
    for (const x of [-0.5, 0.5]){ const foot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), std(c, 0.3, 0.3)); foot.position.set(x, -0.95, 0.2); g.add(foot); }
    const wood = new THREE.MeshBasicMaterial({ color: 0xA9603A }), sticks = [];
    [[-0.32, 0.16], [0, 0], [0.32, -0.16]].forEach(([x, lean], i) => {
      const stick = new THREE.Group(); stick.position.set(x, -0.14, 0); stick.rotation.z = lean;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 6), wood); rod.position.y = 0.62; stick.add(rod);
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFB45E })); ember.position.y = 1.26; stick.add(ember);
      const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); stick.add(smoke);
      g.add(stick); sticks.push({ ember, smoke, ph: i / 3 });
    });
    g.userData.tick = t => sticks.forEach(s => {
      const f = (t * 0.28 + s.ph) % 1;
      s.smoke.position.set(Math.sin(f * 5 + s.ph * 9) * 0.12, 1.35 + f * 1.1, 0); s.smoke.scale.setScalar(0.35 + f * 0.7); s.smoke.material.opacity = 0.4 * Math.sin(f * Math.PI);
      s.ember.scale.setScalar(0.9 + 0.3 * Math.sin(t * 2.4 + s.ph * 6));
    });
    return g;
  },
};

// One orbit: two crossed ribbons (flat and upright) so it has width from any angle. Brightest just behind
// the planet, fading over a full lap. The mesh is simply rotated to follow the planet.
function orbit(r, c, w0){
  const n = 220, pos = [], colr = [], idx = [], white = new THREE.Color(1, 1, 1), tmp = new THREE.Color();
  for (let pass = 0; pass < 3; pass++){
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++){
      const f = i / n, a = -f * TAU, e = Math.pow(1 - f, 2.6), x = Math.cos(a), z = Math.sin(a);
      const w = (pass === 2 ? w0 * 4.5 : w0) * (0.3 + 0.7 * e), k = pass === 2 ? 0.10 * e : 0.62 * e + 0.05;
      if (pass === 1) pos.push(x * r, -w, z * r, x * r, w, z * r); else pos.push(x * (r - w), 0, z * (r - w), x * (r + w), 0, z * (r + w));
      tmp.copy(c).lerp(white, pass === 2 ? 0 : 0.45 * e * e * e).multiplyScalar(k);
      colr.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
    }
    for (let i = 0; i < n; i++){ const p = base + i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
}

function heartGeometry(){
  const pts = [];
  for (let i = 0; i < 72; i++){
    const t = i / 72 * TAU;
    pts.push(new THREE.Vector2(Math.pow(Math.sin(t), 3), (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16));
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.24, bevelSize: 0.17, bevelSegments: 10, curveSegments: 24 });
  geo.center();
  return geo;
}

export function start({ canvas, box, planets, love, getActive, setActive, onPick, reduce }){
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });   // throws if WebGL is unavailable
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const FOV = 28, ELEV = 0.46, ROLL = -0.2;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  const glow = GLOW = glowTexture(), loveC = col(love);

  scene.add(new THREE.HemisphereLight(0xC8D4FF, 0x1A1030, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); scene.add(key);
  scene.add(new THREE.PointLight(0xFFD0D8, 2.2, 0, 0));                                 // the heart lights the planets

  // heart
  const heartPivot = new THREE.Group(); scene.add(heartPivot);
  const heart = new THREE.Mesh(heartGeometry(), new THREE.MeshPhysicalMaterial({ color: 0xF0607C, emissive: 0xB02A50, emissiveIntensity: 0.3, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15 }));
  heartPivot.add(heart);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: loveC, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
  halo.scale.setScalar(1.5); scene.add(halo);

  // ripples sent out by a heartbeat
  const ripples = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.992, 1.008, 160), new THREE.MeshBasicMaterial({ color: loveC, blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.userData.t0 = -1e9; scene.add(m); return m;
  });
  const RIPPLE = 6500; let beatAt = -1e9, nextBeat = 1800, rip = 0;

  // planets
  const items = planets.map(p => {
    const c = col(p.c), model = models[p.id](c), holder = new THREE.Group();
    holder.add(model); scene.add(holder);
    let ring;
    if (p.hollow){
      const pts = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos(i / 128 * TAU) * p.r, 0, Math.sin(i / 128 * TAU) * p.r));
      ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: c, dashSize: 0.012, gapSize: 0.03, transparent: true, opacity: 0.45 }));
      ring.computeLineDistances();
    } else {
      ring = orbit(p.r, c, 0.0042);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
      s.scale.setScalar(p.s3 * 7); holder.add(s);
    }
    scene.add(ring);
    const label = document.createElement('span'); label.className = 'olabel'; label.textContent = p.name; box.appendChild(label);
    return { p, model, holder, ring, label, scale: 1, sx: 0, sy: 0 };
  });

  let W = 0, H = 0, visible = true, last = 0, raf = 0;
  const v = new THREE.Vector3();
  function resize(){
    const b = box.getBoundingClientRect(); W = b.width; H = b.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const t = Math.tan(FOV * Math.PI / 360), d = Math.max(1.13 / (t * camera.aspect), 0.7 / t);
    camera.position.set(0, d * Math.sin(ELEV), d * Math.cos(ELEV)); camera.lookAt(0, 0, 0); camera.rotateZ(ROLL);
    camera.updateProjectionMatrix();
    key.position.copy(camera.position).add(new THREE.Vector3(-2.5, 3, 0));
  }

  function render(now){
    const dt = Math.min(50, now - last); last = now;
    const still = reduce.matches, t = still ? 0 : now / 1000, active = getActive();

    // heartbeat: rest, then lub-dub and two ripples
    let b = 0;
    if (!still){
      if (now > nextBeat){ beatAt = now; ripples[rip++ % 4].userData.t0 = now + 160; ripples[rip++ % 4].userData.t0 = now + 560; nextBeat = now + 5500 + Math.random() * 3500; }
      const x = (now - beatAt) / 1000;
      b = Math.exp(-Math.pow((x - 0.16) / 0.10, 2)) + 0.6 * Math.exp(-Math.pow((x - 0.56) / 0.13, 2));
    }
    heartPivot.quaternion.copy(camera.quaternion);
    heart.rotation.y = Math.sin(t * 0.5) * 0.4;
    heartPivot.scale.setScalar(0.125 * (1 + 0.1 * b));
    halo.material.opacity = 0.7 + 0.25 * b; halo.scale.setScalar(1.5 + 0.3 * b);
    for (const m of ripples){
      const f = (now - m.userData.t0) / RIPPLE;
      if (still || f < 0 || f > 1){ m.material.opacity = 0; continue; }
      m.scale.setScalar(0.1 + (1 - Math.pow(1 - f, 2)) * 0.95); m.material.opacity = 0.55 * Math.pow(1 - f, 2);
    }

    for (const it of items){
      const p = it.p, on = active === p.id;
      if (!still) p.a += dt * p.speed;
      it.holder.position.set(Math.cos(p.a) * p.r, 0, Math.sin(p.a) * p.r);
      it.scale += ((on ? 1.35 : 1) - it.scale) * (still ? 1 : 0.15);
      it.model.scale.setScalar(p.s3 * it.scale);
      if (it.model.userData.face){ it.model.quaternion.copy(camera.quaternion); it.model.rotateY(Math.sin(t * 0.7 + p.r * 9) * 0.35); }
      if (it.model.userData.tick) it.model.userData.tick(t + p.r * 5);
      if (p.hollow) it.ring.material.opacity = on ? 0.9 : 0.45;
      else { it.ring.rotation.y = -p.a; it.ring.material.color.setScalar(on ? 1.7 : 1); }

      v.copy(it.holder.position).project(camera);
      it.sx = (v.x + 1) / 2 * W; it.sy = (1 - v.y) / 2 * H;
      const rpx = p.s3 * it.scale * 1.5 * H / (2 * Math.tan(FOV * Math.PI / 360) * camera.position.distanceTo(it.holder.position));
      const right = it.sx < W - 130;
      it.label.style.transform = 'translate(' + (it.sx + (right ? rpx + 8 : -rpx - 8)).toFixed(1) + 'px,' + (it.sy - 9).toFixed(1) + 'px)' + (right ? '' : ' translateX(-100%)');
      it.label.style.color = on ? 'rgb(' + p.c.map(n => Math.round(n + (255 - n) * 0.4)).join(',') + ')' : '';
      it.label.style.fontWeight = on ? 500 : 400;
    }
    renderer.render(scene, camera);
  }
  function loop(now){ raf = 0; if (visible) render(now); if (!reduce.matches && visible) raf = requestAnimationFrame(loop); }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  resize(); render(performance.now());
  new ResizeObserver(() => { resize(); kick(); }).observe(box);
  new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }).observe(box);
  reduce.addEventListener('change', kick);

  const hit = e => {
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let id = null, best = 30;
    for (const it of items){ const d = Math.hypot(it.sx - mx, it.sy - my); if (d < best){ best = d; id = it.p.id; } }
    return id;
  };
  canvas.addEventListener('pointermove', e => { const id = hit(e); if (id !== getActive()) setActive(id); canvas.style.cursor = id ? 'pointer' : 'default'; });
  canvas.addEventListener('pointerleave', () => setActive(null));
  canvas.addEventListener('click', e => { const id = hit(e); if (id) onPick(id); });
  kick();
  return { refresh: kick };
}
