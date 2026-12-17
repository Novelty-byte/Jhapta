import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rng } from '../world/builder'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'
import type { MapData } from '../world/mapdata'

// A few street cats wandering about: they walk, stop, sit, and dart away from anyone fast.
// All cats are two instanced draws (bodies, legs).
const COLOURS = [0xc87533, 0x77736d, 0x1e1c1b, 0xe9e6df, 0x6b4a32, 0xd9c19a, 0xb0682c].map((c) => new THREE.Color(c))
const COUNT = 14
const ACTIVE = 150 // metres from the player

function catBody() {
  const torso = new THREE.CapsuleGeometry(0.075, 0.22, 3, 8).rotateX(Math.PI / 2).translate(0, 0.21, 0)
  const head = new THREE.SphereGeometry(0.068, 10, 7).scale(1, 0.92, 1.05).translate(0, 0.28, 0.2)
  const snout = new THREE.SphereGeometry(0.03, 6, 4).translate(0, 0.262, 0.26)
  const earL = new THREE.ConeGeometry(0.026, 0.055, 4).translate(0.035, 0.345, 0.19)
  const earR = new THREE.ConeGeometry(0.026, 0.055, 4).translate(-0.035, 0.345, 0.19)
  const tail = new THREE.CylinderGeometry(0.011, 0.016, 0.28, 5).translate(0, 0.14, 0).rotateX(-0.75).translate(0, 0.22, -0.19)
  return mergeGeometries([torso, head, snout, earL, earR, tail])!
}

interface Cat {
  x: number
  z: number
  y: number
  heading: number
  state: 'sit' | 'walk' | 'flee'
  timer: number
  tx: number
  tz: number
  speed: number
  phase: number
  sit: number // 0 standing .. 1 sitting
}

export class Cats {
  group = new THREE.Group()
  private bodies: THREE.InstancedMesh
  private legs: THREE.InstancedMesh
  cats: Cat[] = []
  private rnd = rng(0.4711)
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  private p = new THREE.Vector3()
  private s = new THREE.Vector3(1, 1, 1)
  private base = new THREE.Matrix4()
  private leg = new THREE.Matrix4()

  private col: Collision
  private surface: Surface

  constructor(map: MapData, col: Collision, surface: Surface) {
    this.col = col
    this.surface = surface
    const mat = new THREE.MeshLambertMaterial()
    this.bodies = new THREE.InstancedMesh(catBody(), mat, COUNT)
    this.legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.032, 0.2, 0.032).translate(0, -0.1, 0), mat, COUNT * 4)
    this.bodies.frustumCulled = this.legs.frustumCulled = false
    this.group.add(this.bodies, this.legs)

    // start at random shop fronts across the playable box
    const fronts = map.buildings.filter((b) => !b.x && b.e.length)
    for (let i = 0; i < COUNT; i++) {
      // a spot just off a shop front, on open ground (some fronts back onto other buildings)
      let x = 0, z = 0
      for (let tries = 0; tries < 30; tries++) {
        const b = fronts[Math.floor(this.rnd() * fronts.length)]
        const e = b.e[Math.floor(this.rnd() * b.e.length)]
        const n = b.r.length / 2
        const ax = b.r[e * 2] / 10, az = b.r[e * 2 + 1] / 10
        const bx = b.r[((e + 1) % n) * 2] / 10, bz = b.r[((e + 1) % n) * 2 + 1] / 10
        const t = 0.2 + this.rnd() * 0.6
        const len = Math.hypot(bx - ax, bz - az) || 1
        x = ax + (bx - ax) * t + ((bz - az) / len) * 0.8
        z = az + (bz - az) * t - ((bx - ax) / len) * 0.8
        if (!col.inside(x, z)) break
      }
      this.cats.push({ x, z, y: surface.height(x, z), heading: this.rnd() * 6.28, state: 'sit', timer: this.rnd() * 5, tx: x, tz: z, speed: 0, phase: this.rnd() * 6, sit: 1 })
      const c = COLOURS[i % COLOURS.length]
      this.bodies.setColorAt(i, c)
      for (let k = 0; k < 4; k++) this.legs.setColorAt(i * 4 + k, c)
    }
    this.bodies.instanceColor!.needsUpdate = true
    this.legs.instanceColor!.needsUpdate = true
    this.update(0, 0, 0, 0)
  }

  update(dt: number, px: number, pz: number, pSpeed: number) {
    const r = this.rnd
    this.cats.forEach((c, i) => {
      const near = Math.hypot(c.x - px, c.z - pz)
      if (near < ACTIVE && dt > 0) {
        c.timer -= dt
        if (near < 3.5 && pSpeed > 2.2 && c.state !== 'flee') {
          c.state = 'flee'
          c.timer = 1.6
          const a = Math.atan2(c.x - px, c.z - pz) + (r() - 0.5) * 0.8
          c.tx = c.x + Math.sin(a) * 8
          c.tz = c.z + Math.cos(a) * 8
        } else if (c.timer <= 0) {
          if (c.state === 'walk' || c.state === 'flee' || r() < 0.35) {
            c.state = 'sit'
            c.timer = 2 + r() * 7
          } else {
            c.state = 'walk'
            c.timer = 3 + r() * 6
            const a = r() * Math.PI * 2, d = 3 + r() * 7
            c.tx = c.x + Math.sin(a) * d
            c.tz = c.z + Math.cos(a) * d
          }
        }
        const want = c.state === 'flee' ? 3.4 : c.state === 'walk' ? 0.55 : 0
        c.speed += (want - c.speed) * Math.min(1, dt * 5)
        if (c.state !== 'sit') {
          const dx = c.tx - c.x, dz = c.tz - c.z
          const d = Math.hypot(dx, dz)
          if (d < 0.3) c.timer = Math.min(c.timer, 0)
          else {
            let turn = Math.atan2(dx, dz) - c.heading
            turn = Math.atan2(Math.sin(turn), Math.cos(turn))
            c.heading += turn * Math.min(1, dt * 6)
          }
        }
        const ox = c.x, oz = c.z
        c.x += Math.sin(c.heading) * c.speed * dt
        c.z += Math.cos(c.heading) * c.speed * dt
        const pos = { x: c.x, z: c.z }
        if (this.col.resolve(pos, 0.18) > 0.001) {
          // blocked: pick somewhere else
          c.tx = c.x - Math.sin(c.heading) * 4 + (r() - 0.5) * 6
          c.tz = c.z - Math.cos(c.heading) * 4 + (r() - 0.5) * 6
        }
        c.x = pos.x
        c.z = pos.z
        if (this.col.inside(c.x, c.z)) {
          c.x = ox
          c.z = oz
        }
        c.y += (this.surface.height(c.x, c.z) - c.y) * Math.min(1, dt * 12)
        c.phase += c.speed * dt * 9
        c.sit += ((c.state === 'sit' ? 1 : 0) - c.sit) * Math.min(1, dt * 4)
      }

      // body: pitched up at the front when sitting
      const pitch = -0.5 * c.sit
      this.base.compose(this.p.set(c.x, c.y - 0.05 * c.sit, c.z), this.q.setFromEuler(this.e.set(pitch, c.heading, 0, 'YXZ')), this.s)
      this.bodies.setMatrixAt(i, this.base)
      const swing = Math.sin(c.phase) * Math.min(0.6, c.speed * 0.9)
      const hips: [number, number, number, number][] = [
        [0.045, 0.2, 0.12, swing],
        [-0.045, 0.2, 0.12, -swing],
        [0.045, 0.2, -0.11, -swing - c.sit * 1.3],
        [-0.045, 0.2, -0.11, swing - c.sit * 1.3],
      ]
      hips.forEach(([lx, ly, lz, a], k) => {
        this.leg.compose(this.p.set(lx, ly, lz), this.q.setFromEuler(this.e.set(a + (k < 2 ? c.sit * 0.5 : 0), 0, 0)), this.s)
        this.m.multiplyMatrices(this.base, this.leg)
        this.legs.setMatrixAt(i * 4 + k, this.m)
      })
    })
    this.bodies.instanceMatrix.needsUpdate = true
    this.legs.instanceMatrix.needsUpdate = true
  }
}
