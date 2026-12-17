import * as THREE from 'three'

// One fixed time of day per mission. Phase 1 uses the afternoon.
export interface Atmosphere {
  sunDir: THREE.Vector3 // towards the sun
  sunColor: THREE.Color
  sunIntensity: number
  skyLight: THREE.Color
  groundLight: THREE.Color
  hemiIntensity: number
  zenith: THREE.Color
  horizon: THREE.Color // also the haze colour
  glow: THREE.Color
  hazeDistance: number // metres where the haze reaches about 63%
  exposure: number
}

export const AFTERNOON: Atmosphere = {
  // Late afternoon sun from the west-south-west, 32° up.
  sunDir: new THREE.Vector3(-Math.cos(0.56) * 0.88, Math.sin(0.56), Math.cos(0.56) * 0.47).normalize(),
  sunColor: new THREE.Color(0xffd6a6),
  sunIntensity: 3.1,
  skyLight: new THREE.Color(0xc4cdd2),
  groundLight: new THREE.Color(0x6e5a46),
  hemiIntensity: 1.7,
  zenith: new THREE.Color(0x7d98ad),
  horizon: new THREE.Color(0xd9c2a0),
  glow: new THREE.Color(0xffd9a8),
  hazeDistance: 420,
  exposure: 1.0,
}

// Dusty haze: replaces the built-in fog curve for every material. It thickens with distance
// and reaches the full haze colour before the edge of the map, hiding where the city stops.
export function patchFog() {
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  float hazeD = vFogDepth * fogDensity;
  float fogFactor = 1.0 - exp( -pow( hazeD, 1.3 ) );
  fogFactor = max( fogFactor, smoothstep( 1.35, 2.0, hazeD ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`
}

export function applyAtmosphere(scene: THREE.Scene, renderer: THREE.WebGLRenderer, a: Atmosphere) {
  scene.fog = new THREE.FogExp2(a.horizon, 1 / a.hazeDistance)
  scene.background = a.horizon
  renderer.toneMappingExposure = a.exposure

  const hemi = new THREE.HemisphereLight(a.skyLight, a.groundLight, a.hemiIntensity)
  const sun = new THREE.DirectionalLight(a.sunColor, a.sunIntensity)
  sun.position.copy(a.sunDir).multiplyScalar(100)
  scene.add(hemi, sun, sun.target)
  return { hemi, sun }
}

// Gradient sky with sun glow, on a sphere that follows the camera.
export function createSky(a: Atmosphere, radius: number) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: a.zenith },
      uHorizon: { value: a.horizon },
      uGlow: { value: a.glow },
      uSunDir: { value: a.sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uGlow, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.75, h), 0.65));
        float s = max(dot(d, uSunDir), 0.0);
        col += uGlow * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12);
        col = mix(col, uHorizon, exp(-h * 22.0) * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat)
  sky.renderOrder = -10
  sky.frustumCulled = false
  return sky
}
