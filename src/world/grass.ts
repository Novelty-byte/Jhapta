import * as THREE from 'three'
import { GeoBuilder, STYLE, type Vec3 } from './builder'
import { LAYER } from './textures'
import type { Surface } from './surface'
import type { Collision } from './collision'

// Grass blades on the green patches around the eye: one clump of blades per cell of a grid that moves with the
// player, drawn as one instanced mesh. Clumps shrink away towards the edge, so there's no line where the grass
// stops; beyond it the grass texture on the ground carries on. Blade tips sway in the wind.

const STEP = 0.8 // metres between clumps
const R = 24 // radius of the grassy patch
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const BASE = new THREE.Color(0x3c4a22)
const TIPS = [0x7f8c3e, 0x95984a, 0x72843a, 0xa39a58, 0x889448].map((c) => new THREE.Color(c))

const hash = (x: number, z: number, k: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453
  return v - Math.floor(v)
}

// About 16 blades leaning out from a centre, each a bent triangle seen from both sides; dark at the root.
function clump() {
  const g = new GeoBuilder()
  const w0: Vec3 = [0, 0, 0]
  let seed = 0.37
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.4
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r
    const h = 0.12 + rnd() * 0.2
    const lean = 0.2 + rnd() * 0.45
    const tx = bx + Math.cos(a) * h * lean, tz = bz + Math.sin(a) * h * lean
    const pw = 0.014 + rnd() * 0.01
    const px = -Math.sin(a) * pw, pz = Math.cos(a) * pw
    const A: Vec3 = [bx - px, 0, bz - pz], B: Vec3 = [bx + px, 0, bz + pz], T: Vec3 = [tx, h, tz]
    const tip = TIPS[Math.floor(rnd() * TIPS.length)].clone().multiplyScalar(0.85 + rnd() * 0.3)
    const root: [number, number, number, number] = [LAYER.concrete, STYLE.solid, 0, 0]
    const top: [number, number, number, number] = [LAYER.concrete, STYLE.solid, 0, 0.05]
    // normals tipped up, so blades read as lit from above on both sides
    const n1: Vec3 = [-Math.cos(a) * 0.3, 0.95, -Math.sin(a) * 0.3]
    const n2: Vec3 = [Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3]
    g.vert(A, n1, BASE, w0, root); g.vert(B, n1, BASE, w0, root); g.vert(T, n1, tip, w0, top)
    g.vert(A, n2, BASE, w0, root); g.vert(T, n2, tip, w0, top); g.vert(B, n2, BASE, w0, root)
  }
  return g.build()
}

export class Grass {
  mesh: THREE.InstancedMesh
  private cx = Infinity
  private cz = Infinity
  private max: number
  private surface: Surface
  private col: Collision
  private known = new Map<number, boolean>() // cell -> grows grass (worked out once per cell)

  constructor(material: THREE.Material, surface: Surface, col: Collision) {
    this.surface = surface
    this.col = col
    const n = Math.ceil(R / STEP)
    this.max = (2 * n + 1) * (2 * n + 1)
    this.mesh = new THREE.InstancedMesh(clump(), material, this.max)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
  }

  private grows(ix: number, iz: number, x: number, z: number) {
    const k = (ix + 32768) * 65536 + (iz + 32768)
    let v = this.known.get(k)
    if (v === undefined) {
      v = this.surface.isGreen(x, z) && !this.col.inside(x, z)
      this.known.set(k, v)
    }
    return v
  }

  // Re-seeds the clumps when the eye has moved a couple of metres.
  update(x: number, z: number) {
    if (Math.hypot(x - this.cx, z - this.cz) < 2.5) return
    this.cx = x
    this.cz = z
    const n = Math.ceil(R / STEP)
    const ox = Math.round(x / STEP), oz = Math.round(z / STEP)
    let c = 0
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const ix = ox + i, iz = oz + j
        const px = (ix + hash(ix, iz, 1) - 0.5) * STEP, pz = (iz + hash(ix, iz, 2) - 0.5) * STEP
        const d = Math.hypot(px - x, pz - z)
        if (d > R || !this.grows(ix, iz, px, pz)) continue
        const fade = 1 - THREE.MathUtils.smoothstep(d, R * 0.6, R)
        const s = (0.75 + hash(ix, iz, 3) * 0.6) * (0.25 + 0.75 * fade)
        _q.setFromAxisAngle(_up, hash(ix, iz, 4) * Math.PI * 2)
        _m.compose(_p.set(px, 0, pz), _q, _s.set(s, s * (0.8 + hash(ix, iz, 5) * 0.5), s))
        this.mesh.setMatrixAt(c++, _m)
      }
    this.mesh.count = c
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.known.size > 400000) this.known.clear()
  }
}
