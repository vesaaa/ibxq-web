// Lighting for the house, in two looks: night (blue hour, the original) and day.
//
// Outside: a near-neutral sky dome light with a warm ground bounce, plus one soft
// "afterglow" directional light from the west that gives the walls form and a static
// shadow map (eaves, slats, balcony). The shadow map is rendered once, not per frame.
//
// Inside: the sky light must not reach the rooms, otherwise every room is flat and blue.
// three.js has no per-object light masks, so one shader chunk shared by all standard
// materials is patched: a fragment inside the building volume gets its ambient term turned
// into a dim warm fill, and the rooms' own point lights do the rest. The same patch adds a
// cheap contact darkening at the wall base and under the eaves outdoors.
//
// By day the same directional light is the sun (same direction, so the one static shadow map
// serves both looks) and the indoor fill turns from warm lamp light to neutral daylight. The
// shader tells the two apart by the strength of that light, so no material needs recompiling.
import * as THREE from '../../vendor/three.module.min.js';
import { HW, HD, T, F1, EAVE, TANP, DORMER } from './house.js';

const f = (v) => v.toFixed(3);

export function installZoneLighting() {
  if (THREE.ShaderChunk.__houseZones) return;
  THREE.ShaderChunk.__houseZones = true;
  THREE.ShaderChunk.aomap_fragment += `
#ifdef STANDARD
{
  vec3 hzP = ( - vViewPosition - viewMatrix[3].xyz ) * mat3( viewMatrix );   // world position
  float hzX = abs( hzP.x ), hzZ = abs( hzP.z );
  float hzRoof = ${f(EAVE)} + ( ${f(HW)} - hzX ) * ${f(TANP)};                 // roof underside
  float hzMain = step( hzX, ${f(HW - T + 0.03)} ) * step( hzZ, ${f(HD - T + 0.03)} ) * step( ${f(F1 - 0.3)}, hzP.y ) * step( hzP.y, hzRoof + 0.04 );
  float hzBay = step( hzX, 1.72 ) * step( hzP.z, ${f(-HD + 0.3)} ) * step( ${f(-HD - 0.82)}, hzP.z ) * step( 3.7, hzP.y ) * step( hzP.y, 6.1 );
  float hzDormer = step( ${f(DORMER.xBack - 0.1)}, hzP.x ) * step( hzP.x, ${f(DORMER.xFront + 0.02)} ) * step( -0.77, hzP.z ) * step( hzP.z, 1.37 ) * step( 6.4, hzP.y ) * step( hzP.y, 8.95 );
  float hzIn = max( hzMain, max( hzBay, hzDormer ) );
  float hzNear = step( hzX, ${f(HW + 0.7)} ) * step( hzZ, ${f(HD + 0.7)} ) * step( -0.3, hzP.y );      // not the rock under the house
  float hzBase = mix( 0.62, 1.0, smoothstep( 0.0, 1.3, hzP.y ) );
  float hzEave = mix( 1.0, 0.55, smoothstep( hzRoof - 1.1, hzRoof - 0.05, hzP.y ) * step( hzP.y, hzRoof + 0.03 ) );
  float hzOut = mix( 1.0, hzBase * hzEave, hzNear );
  float hzDay = 0.0;
  #if NUM_DIR_LIGHTS > 0
    hzDay = smoothstep( 1.0, 2.4, directionalLights[ 0 ].color.g );
  #endif
  vec3 hzFill = mix( vec3( 0.62, 0.46, 0.31 ), vec3( 0.80, 0.80, 0.84 ), hzDay );
  reflectedLight.indirectDiffuse *= mix( vec3( hzOut ), hzFill, hzIn );
  reflectedLight.indirectSpecular *= mix( hzOut, 0.2, hzIn );
}
#endif
`;
}

// Outdoor light for each look. `in*` are the factors applied in room mode: at night a camera
// exposed for lamp light sees the dusk outside as dark blue; by day the garden stays bright.
export const TIMES = {
  // `from`: where the directional light stands. Night: afterglow from the west-south-west.
  // Day: the sun in the south, a little east, so the front is in full light and the terrace
  // side in softer light.
  night: { sky: 0xb4c0da, ground: 0x8f7862, hemi: 1.3, sun: 0xffe6cf, sunI: 0.62, from: [-19, 17, 9], inHemi: 0.5, inSun: 0.4, exposure: 1.12 },
  day: { sky: 0xcfe0ff, ground: 0x8f8c70, hemi: 0.8, sun: 0xfff1dc, sunI: 5.0, from: [7, 21, 15], inHemi: 1.0, inSun: 0.8, exposure: 0.74 },
};

export function buildLights(scene, renderer, quality) {
  installZoneLighting();
  // sky: slightly cool grey-blue from above, warm bounce from lamp-lit gravel below
  const hemi = new THREE.HemisphereLight(0xb4c0da, 0x8f7862, 1.3);
  scene.add(hemi);
  // afterglow from the west-south-west, where the sky is still bright
  const glow = new THREE.DirectionalLight(0xffe6cf, 0.62);
  glow.position.set(-19, 17, 9);
  glow.target.position.set(0, 3, 0);
  scene.add(glow, glow.target);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;       // static scene: one depth pass, then reuse
  glow.castShadow = true;
  const s = glow.shadow;
  s.mapSize.setScalar(quality === 'low' ? 1024 : 2048);
  const c = s.camera;
  c.left = -27; c.right = 27; c.top = 24; c.bottom = -25; c.near = 2; c.far = 90;      // the garden and the lower lawn
  c.updateProjectionMatrix();
  s.bias = -0.0006; s.normalBias = 0.035; s.radius = 2.5;
  const base = { hemi: hemi.intensity, glow: glow.intensity };
  let T = TIMES.night, indoor = false;
  const apply = () => {
    hemi.intensity = base.hemi * (indoor ? T.inHemi : 1);
    glow.intensity = base.glow * (indoor ? T.inSun : 1);
  };
  return {
    hemi, glow, base,
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
    // Room mode. The switch happens behind the fade, so nothing pops.
    // (The rooms' fill is derived from the sky light, so at night it halves too: lamp light takes over.)
    setIndoor(on) { indoor = on; apply(); },
    setTime(name) {
      T = TIMES[name];
      hemi.color.setHex(T.sky); hemi.groundColor.setHex(T.ground); glow.color.setHex(T.sun);
      glow.position.fromArray(T.from);
      base.hemi = T.hemi; base.glow = T.sunI;
      renderer.toneMappingExposure = T.exposure;
      apply();
    },
  };
}
