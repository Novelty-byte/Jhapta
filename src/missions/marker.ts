import * as THREE from 'three'

// Mission marker (plan section 12): a glowing beam with a scrolling pattern, and a ring on the ground.
// Additive and unfogged, so it shows through the haze from across the map.
const beamMat = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, color: { value: new THREE.Color(0xf2b64a) } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying float vEdge;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vec3 n = normalize(mat3(modelMatrix) * normal);
      vEdge = 1.0 - abs(dot(n, normalize(cameraPosition - wp.xyz)));
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */ `
    uniform float time;
    uniform vec3 color;
    varying vec2 vUv;
    varying float vEdge;
    void main() {
      float bands = smoothstep(0.35, 0.5, fract(vUv.y * 18.0 - time * 0.9)) * smoothstep(0.95, 0.8, fract(vUv.y * 18.0 - time * 0.9));
      float a = pow(1.0 - vUv.y, 1.6) * (0.25 + 0.45 * bands) * (0.35 + 0.65 * vEdge);
      gl_FragColor = vec4(color * a, 1.0);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
})

const ringMat = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, color: beamMat.uniforms.color },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform float time;
    uniform vec3 color;
    varying vec2 vUv;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float ring = smoothstep(0.78, 0.86, r) * smoothstep(1.0, 0.92, r);
      float pulse = smoothstep(0.0, 0.1, fract(time * 0.6) - r * 0.6 + 0.4) * smoothstep(0.5, 0.1, fract(time * 0.6) - r * 0.6 + 0.4);
      gl_FragColor = vec4(color * (ring * 0.9 + pulse * 0.25 * step(r, 1.0)), 1.0);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
})

export class Marker {
  group = new THREE.Group()
  x = 0
  z = 0
  radius = 2
  private ring: THREE.Mesh

  constructor() {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 40, 20, 1, true).translate(0, 20, 0), beamMat)
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringMat)
    ring.position.y = 0.06
    ring.renderOrder = 2
    beam.renderOrder = 3
    this.group.add(beam, ring)
    this.group.visible = false
    this.ring = ring
  }

  show(x: number, z: number, y: number, radius: number) {
    this.x = x
    this.z = z
    this.radius = radius
    this.group.position.set(x, y, z)
    this.ring.scale.setScalar(radius * 2)
    this.group.visible = true
  }

  hide() {
    this.group.visible = false
  }

  get visible() {
    return this.group.visible
  }

  update(t: number) {
    beamMat.uniforms.time.value = t
    ringMat.uniforms.time.value = t
  }
}
