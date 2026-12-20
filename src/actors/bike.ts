import * as THREE from 'three'
import { GeoBuilder, STYLE, roundedExtrude } from '../world/builder'
import { LAYER } from '../world/textures'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// A 70 cc street motorbike at real size (wheelbase 1.2 m, wheels 0.58 m, seat 0.78 m), built in code.
// Model faces +Z. Handling is arcade: small-engine pull, lean into turns, light rear slide on the brake.
const C = (h: number) => new THREE.Color(h)
const RED = C(0x8e1d1a)
const BLACK = C(0x151413)
const DARK = C(0x2b2a28)
const CHROME = C(0xb9b6b0)
const ENGINE = C(0x55524d)
const TYRE = C(0x1a1918)
const LAMP = C(0xf1ead2)
const REDLAMP = C(0xa3201a)
const PLATE = C(0xe8e4d6)
const MIRROR = C(0x343638)
const AMBER = C(0xd98b1c)
const ALLOY = C(0x8d8a84)

const R_WHEEL = 0.29
const WHEELBASE = 1.2
export const SEAT_Y = 0.78
const MAX_SPEED = 19.5 // m/s where the engine stops pulling; drag holds the top speed near 64 km/h
const GEARS = [0, 4.5, 8.5, 13, MAX_SPEED + 0.5]

const solid = (seed = 0.3): [number, number, number, number] => [LAYER.concrete, STYLE.solid, seed, 0]
const metal = (seed = 0.3): [number, number, number, number] => [LAYER.rust, STYLE.prop, seed, 1]
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
function M(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz))
}
const CYL = new THREE.CylinderGeometry(1, 1, 1, 8)
const CYL16 = new THREE.CylinderGeometry(1, 1, 1, 16)
const SPHERE = new THREE.SphereGeometry(1, 10, 6)
// the headlamp: a bowl behind (dome to -z), a domed lens in front (dome to +z), a chrome rim between
const BOWL = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2)
const LENS = new THREE.SphereGeometry(1, 16, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)
const RIM = new THREE.TorusGeometry(1, 0.13, 6, 20)
// The tank: a teardrop, fuller and taller at the front, flat underneath, with dents for the knees.
const TANK = (() => {
  const g = new THREE.SphereGeometry(1, 18, 12)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i)
    const z = p.getZ(i)
    x *= (1 + 0.22 * z) * (1 - 0.1 * Math.exp(-(((z + 0.35) / 0.35) ** 2)) * (1 - y * y))
    y *= 1 + 0.12 * z
    if (y < -0.45) y = -0.45 + (y + 0.45) * 0.35
    p.setXYZ(i, x, y, z)
  }
  return g
})()
// Profiles drawn from the side, x = metres behind the tank's back (so model z = -x), extruded across the bike:
// the seat (rider, then a step up to the pillion) and the triangular side covers under it.
const SEAT = roundedExtrude([[-0.06, 0.745], [0.61, 0.745], [0.61, 0.82], [0.57, 0.862], [0.37, 0.858], [0.31, 0.838], [0, 0.826], [-0.06, 0.795]], 0.22, 0.022).rotateY(Math.PI / 2)
const COVER = roundedExtrude([[0.02, 0.745], [0.3, 0.745], [0.08, 0.52]], 0.025, 0.01, 2).rotateY(Math.PI / 2)

function boxAt(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color, rx = 0, info = solid()) {
  // box() puts the bottom at y, so centre it
  g.box(M(x, y - h / 2, z, rx), w, h, d, col, info)
}
function rod(g: GeoBuilder, a: THREE.Vector3, b: THREE.Vector3, r: number, col: THREE.Color, info = solid(), geo = CYL) {
  const d = b.clone().sub(a)
  const len = d.length()
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
  _m.compose(a.clone().add(b).multiplyScalar(0.5), _q, _s.set(r, len, r))
  g.geometry(geo, _m, col, info)
}
// A mudguard: a band with rolled edges over a wheel whose axle (along x) is at (y, z), from angle a0 to a1
// (0 = behind, PI / 2 = on top, PI = in front).
function guard(g: GeoBuilder, y: number, z: number, r: number, halfWidth: number, a0: number, a1: number, col: THREE.Color) {
  const t = new THREE.TorusGeometry(r, 0.012, 5, 20, a1 - a0)
  t.scale(1, 1, halfWidth / 0.012).rotateZ(a0).rotateY(Math.PI / 2)
  g.geometry(t, M(0, y, z), col, solid(0.5))
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function wheel() {
  const g = new GeoBuilder()
  g.geometry(new THREE.TorusGeometry(R_WHEEL - 0.045, 0.045, 6, 18), M(0, 0, 0, 0, Math.PI / 2), TYRE, solid(0.1))
  g.geometry(new THREE.TorusGeometry(R_WHEEL - 0.085, 0.012, 4, 18), M(0, 0, 0, 0, Math.PI / 2), CHROME, metal())
  g.geometry(CYL, M(0, 0, 0, 0, 0, Math.PI / 2, 0.05, 0.11, 0.05), ENGINE, metal())
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const side = i % 2 ? 0.035 : -0.035
    rod(g, V(side, 0, 0), V(0, Math.cos(a) * (R_WHEEL - 0.09), Math.sin(a) * (R_WHEEL - 0.09)), 0.0035, CHROME, metal())
  }
  return g
}

function body(paint: THREE.Color) {
  const g = new GeoBuilder()
  const rz = -WHEELBASE / 2, fz = WHEELBASE / 2
  // frame: backbone from the steering head down under the tank to the swingarm pivot; seat rails
  rod(g, V(0, 0.86, fz - 0.18), V(0, 0.52, -0.05), 0.03, paint)
  rod(g, V(0, 0.52, -0.05), V(0, 0.42, -0.18), 0.03, paint)
  for (const s of [-0.08, 0.08]) rod(g, V(s, 0.6, -0.06), V(s, 0.74, -0.6), 0.012, DARK)
  // swingarm and rear shocks
  for (const s of [-0.09, 0.09]) {
    rod(g, V(s, 0.36, -0.18), V(s, R_WHEEL, rz), 0.018, DARK)
    rod(g, V(s, R_WHEEL + 0.03, rz + 0.06), V(s, 0.72, -0.32), 0.022, CHROME, metal())
    rod(g, V(s, 0.47, -0.36), V(s, 0.6, -0.3), 0.032, DARK)
  }
  // engine: crankcase with a round cover each side, cylinder head with fins; gear and kick levers
  boxAt(g, 0, 0.36, 0.04, 0.24, 0.2, 0.3, ENGINE, 0, metal(0.6))
  for (let i = 0; i < 4; i++) boxAt(g, 0, 0.42 + i * 0.035, 0.2 - i * 0.012, 0.2, 0.018, 0.16, ENGINE, -0.55, metal(0.6))
  g.geometry(CYL16, M(-0.13, 0.3, -0.02, 0, 0, Math.PI / 2, 0.11, 0.04, 0.11), CHROME, metal())
  g.geometry(SPHERE, M(0.12, 0.33, 0.04, 0, 0, 0, 0.035, 0.1, 0.11), ALLOY, metal())
  rod(g, V(-0.15, 0.28, 0), V(-0.18, 0.29, 0.14), 0.01, DARK)
  rod(g, V(0.16, 0.36, -0.1), V(0.19, 0.24, -0.26), 0.012, DARK)
  // tank with its cap and knee pads; side covers and the box between them; the seat
  g.geometry(TANK, M(0, 0.86, 0.24, 0.12, 0, 0, 0.15, 0.1, 0.25), paint, solid(0.5))
  g.geometry(CYL16, M(0, 0.955, 0.28, 0, 0, 0, 0.035, 0.02, 0.035), CHROME, metal())
  for (const s of [-1, 1]) g.geometry(SPHERE, M(s * 0.11, 0.84, 0.12, 0, 0, 0, 0.012, 0.045, 0.07), BLACK, solid(0.2))
  for (const s of [-0.1, 0.1]) g.geometry(COVER, M(s, 0, 0), paint, solid(0.5))
  boxAt(g, 0, 0.65, -0.13, 0.17, 0.16, 0.2, DARK)
  g.geometry(SEAT, M(0, 0, 0), BLACK, solid(0.2))
  // rear mudguard; a tubular carrier and grab rail; tail light and number plate
  guard(g, R_WHEEL, rz, 0.335, 0.065, 0.28, Math.PI / 2 + 0.5, paint)
  for (const s of [-0.125, 0.125]) rod(g, V(s, 0.765, -0.4), V(s, 0.775, -0.8), 0.01, CHROME, metal())
  rod(g, V(-0.125, 0.775, -0.8), V(0.125, 0.775, -0.8), 0.01, CHROME, metal())
  for (const z of [-0.66, -0.73]) rod(g, V(-0.125, 0.775, z), V(0.125, 0.775, z), 0.008, DARK)
  boxAt(g, 0, 0.585, -0.84, 0.12, 0.05, 0.06, REDLAMP)
  g.box(M(0, 0.47, rz - 0.3, -0.25), 0.26, 0.14, 0.01, PLATE, solid(0.9))
  // exhaust from the head, along the right side, into a round silencer
  rod(g, V(-0.06, 0.4, 0.22), V(-0.13, 0.26, 0.05), 0.022, CHROME, metal())
  rod(g, V(-0.13, 0.26, 0.05), V(-0.15, 0.3, -0.45), 0.024, CHROME, metal())
  rod(g, V(-0.15, 0.3, -0.45), V(-0.15, 0.36, -0.72), 0.042, CHROME, metal(), CYL16)
  rod(g, V(-0.15, 0.36, -0.72), V(-0.15, 0.362, -0.74), 0.03, DARK, solid(), CYL16)
  // chain guard, footrests with rubber pegs, pillion pegs
  boxAt(g, 0.11, 0.33, -0.3, 0.02, 0.06, 0.62, DARK, -0.12)
  rod(g, V(-0.22, 0.3, -0.02), V(0.22, 0.3, -0.02), 0.012, DARK)
  for (const s of [-1, 1]) {
    rod(g, V(s * 0.15, 0.3, -0.02), V(s * 0.24, 0.3, -0.02), 0.02, BLACK)
    rod(g, V(s * 0.12, 0.38, -0.42), V(s * 0.22, 0.38, -0.42), 0.016, BLACK)
  }
  return g
}

function fork(paint: THREE.Color) {
  // everything that turns with the handlebar, around the steering axis at the origin
  const g = new GeoBuilder()
  for (const s of [-0.075, 0.075]) rod(g, V(s, 0.1, 0.02), V(s, -0.55, 0.22), 0.022, CHROME, metal())
  guard(g, R_WHEEL - 0.86, 0.2, 0.33, 0.05, Math.PI / 2 - 0.45, Math.PI / 2 + 1.2, paint) // front mudguard
  // round headlamp: black bowl on brackets from the fork, chrome rim, domed lens; indicators on stalks
  g.geometry(BOWL, M(0, 0, 0.19, 0, 0, 0, 0.085, 0.085, 0.075), DARK, solid(0.3))
  g.geometry(RIM, M(0, 0, 0.19, 0, 0, 0, 0.085, 0.085, 0.085), CHROME, metal())
  g.geometry(LENS, M(0, 0, 0.19, 0, 0, 0, 0.077, 0.077, 0.025), LAMP, solid(0.95))
  for (const s of [-1, 1]) {
    rod(g, V(s * 0.075, 0, 0.05), V(s * 0.07, 0, 0.16), 0.008, DARK)
    rod(g, V(s * 0.08, 0.04, 0.07), V(s * 0.17, 0.04, 0.09), 0.006, DARK)
    g.geometry(SPHERE, M(s * 0.185, 0.04, 0.095, 0, 0, 0, 0.028, 0.022, 0.034), AMBER, solid(0.6))
  }
  // speedometer on the handlebar clamp, its face tilted to the rider
  g.geometry(CYL16, M(0, 0.19, 0.04, -0.6, 0, 0, 0.048, 0.035, 0.048), DARK, solid(0.3))
  g.geometry(CYL16, M(0, 0.2049, 0.0298, -0.6, 0, 0, 0.04, 0.004, 0.04), PLATE, solid(0.9))
  rod(g, V(-0.33, 0.24, -0.04), V(0.33, 0.24, -0.04), 0.012, CHROME, metal()) // handlebar
  rod(g, V(-0.33, 0.24, -0.04), V(-0.27, 0.13, 0.04), 0.012, CHROME, metal())
  rod(g, V(0.33, 0.24, -0.04), V(0.27, 0.13, 0.04), 0.012, CHROME, metal())
  for (const s of [-1, 1]) {
    rod(g, V(s * 0.31, 0.24, -0.04), V(s * 0.38, 0.24, -0.04), 0.018, BLACK) // grips
    rod(g, V(s * 0.22, 0.25, -0.03), V(s * 0.27, 0.46, -0.03), 0.006, CHROME, metal()) // mirror stems
    g.geometry(CYL, M(s * 0.28, 0.5, -0.03, Math.PI / 2, 0, 0, 0.045, 0.012, 0.045), MIRROR, solid(0.1))
  }
  return g
}

const HARD = 2.5 // m/s into a wall or vehicle: above this the bike is knocked back

export class Bike {
  root = new THREE.Group() // position and heading
  lean = new THREE.Group() // roll into turns
  seat = new THREE.Group() // the rider sits on this
  private steerG = new THREE.Group()
  private frontW: THREE.Mesh
  private rearW: THREE.Mesh
  shadow: THREE.Mesh

  x = 0
  z = 0
  y = 0
  heading = 0
  vx = 0
  vz = 0
  speed = 0 // signed, along the heading
  steer = 0
  leanAngle = 0
  rest = 0 // 0..1, ridden and stopped: the rider's left foot goes down and the bike leans onto it
  rpm = 0
  throttle = 0
  gear = 1
  ridden = false
  bump = 0 // set on a wall hit, 0..1
  impact = 0 // this frame's hardest hit, m/s into the wall (0: none)
  jolt = 0 // 0..1 after a hard hit: the bike and rider pitch forward and settle
  stun = 0 // seconds after a hard hit with the throttle cut, so the knock-back is felt

  private beacon: THREE.Mesh[] = []
  // As the Suzuki pickup (mission 5): the same handling with a van's body, size and top speed.
  private van: THREE.Object3D | null = null
  private reach = [0.55, 0.5]
  private radii = [0.36, 0.34, 0.32]
  private top = MAX_SPEED
  side = 0.75 // how far beside it the rider stands when off

  // paint: tank and mudguards; beacon: a red and blue flashing lamp on the carrier (police bikes, no insignia)
  constructor(material: THREE.Material, paint = RED, beacon = false) {
    const add = (g: GeoBuilder, parent: THREE.Object3D) => {
      const mesh = new THREE.Mesh(g.build(), material)
      parent.add(mesh)
      return mesh
    }
    this.root.add(this.lean)
    add(body(paint), this.lean)
    this.rearW = add(wheel(), this.lean)
    this.rearW.position.set(0, R_WHEEL, -WHEELBASE / 2)
    // steering head (turns about the vertical; the fork tubes are drawn raked)
    this.steerG.position.set(0, 0.86, WHEELBASE / 2 - 0.2)
    this.lean.add(this.steerG)
    add(fork(paint), this.steerG)
    this.frontW = add(wheel(), this.steerG)
    this.frontW.position.set(0, R_WHEEL - 0.86, 0.2)
    this.seat.position.set(0, SEAT_Y, -0.2)
    this.lean.add(this.seat)
    this.shadow = blobShadow(0.55, 1.25)
    this.root.add(this.shadow)
    if (beacon) {
      const lamp = new THREE.BoxGeometry(0.07, 0.08, 0.07)
      for (const [x, c] of [[0.07, 0xff2a1a], [-0.07, 0x2a6bff]] as const) {
        const m = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: c }))
        m.position.set(x, 0.815, -0.7)
        this.lean.add(m)
        this.beacon.push(m)
      }
    }
  }

  // The pickup body (local +x forward, ground at 0), or null for the bike again. The rider sits hidden in the cab.
  setVan(model: THREE.Object3D | null) {
    this.van?.removeFromParent()
    this.van = model
    this.lean.visible = !model
    this.shadow.visible = !model
    if (model) {
      model.rotation.y = -Math.PI / 2
      this.root.add(model)
    }
    this.reach = model ? [1.2, 1.2] : [0.55, 0.5]
    this.radii = model ? [0.8, 0.8, 0.8] : [0.36, 0.34, 0.32]
    this.top = model ? 15 : MAX_SPEED
    this.side = model ? 1.45 : 0.75
  }
  get isVan() {
    return this.van !== null
  }

  // Flashes the beacon (t in seconds).
  flash(t: number) {
    this.beacon.forEach((m, i) => (m.visible = Math.floor(t * 5 + i) % 2 === 0))
  }

  place(x: number, z: number, heading: number, y = 0) {
    this.x = x
    this.z = z
    this.y = y
    this.heading = heading
    this.vx = this.vz = this.speed = 0
    this.sync(0)
  }

  backDir(out: THREE.Vector3) {
    return out.set(-Math.sin(this.heading), 0, -Math.cos(this.heading))
  }

  forward() {
    return [Math.sin(this.heading), Math.cos(this.heading)] as const
  }

  update(dt: number, ctl: { x: number; y: number; brake: boolean } | null, col: Collision, surface: Surface) {
    const [fx, fz] = this.forward()
    const rx = -fz, rz = fx // right of the heading
    let vf = this.vx * fx + this.vz * fz
    let vl = this.vx * rx + this.vz * rz
    this.impact = 0
    this.stun = Math.max(0, this.stun - dt)
    this.jolt = Math.max(0, this.jolt - dt * 3)
    const thr = ctl && this.stun <= 0 ? Math.max(0, ctl.y) : 0
    const brk = ctl ? Math.max(0, -ctl.y) : 0
    const hand = ctl?.brake ?? false
    this.throttle += (thr - this.throttle) * Math.min(1, dt * 6)

    // engine pull fades toward top speed; brakes; slow reverse when stopped.
    // Throttle while rolling back stops the bike first (quickly), and the brake runs on into reverse.
    if (thr > 0) {
      if (vf < 0) vf = Math.min(0, vf + thr * 9 * dt)
      else vf += thr * 3.4 * Math.max(0, 1 - Math.pow(vf / this.top, 2)) * dt
    }
    if (brk > 0) {
      if (vf > 0.3) vf -= brk * 7.5 * dt
      else vf = Math.max(-2.5, vf - brk * 4 * dt)
    }
    if (hand) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 8.5 * dt)
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), (0.15 + 0.0012 * vf * vf + (thr > 0 ? 0 : 0.6) + (ctl ? 0 : 1.5)) * dt)

    // steering: tighter at low speed, limited by grip at high speed
    const st = ctl ? ctl.x : 0
    this.steer += (st - this.steer) * Math.min(1, dt * 7)
    const av = Math.abs(vf)
    const yawRate = this.steer * Math.min((av / WHEELBASE) * Math.tan(0.62), 10 / Math.max(av, 0.1)) * Math.sign(vf || 1)
    this.heading -= yawRate * dt
    // rear grip: lower on the hand brake gives a short slide
    vl *= Math.exp(-(hand && av > 6 ? 2.2 : 14) * dt)

    const [nfx, nfz] = this.forward()
    const nrx = -nfz, nrz = nfx
    this.vx = nfx * vf + nrx * vl
    this.vz = nfz * vf + nrz * vl
    // (collision circles are 0.32 to 0.36 m, so each step stays well under that)
    const steps = Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * dt) / 0.12))
    for (let i = 0; i < steps; i++) this.step(dt / steps, nfx, nfz, col)
    if (this.impact > HARD) this.knock(this.impact)
    this.speed = this.vx * nfx + this.vz * nfz
    this.bump = Math.max(0, this.bump - dt * 3)

    // gears for the engine note
    const s = Math.abs(this.speed)
    while (this.gear < 4 && s > GEARS[this.gear]) this.gear++
    while (this.gear > 1 && s < GEARS[this.gear - 1] - 1) this.gear--
    const lo = GEARS[this.gear - 1], hi = GEARS[this.gear]
    const target = this.ridden ? 0.18 + 0.82 * Math.min(1, Math.max(0, (s - lo * 0.7) / (hi - lo * 0.7))) * (0.6 + 0.4 * this.throttle) : 0
    this.rpm += (target - this.rpm) * Math.min(1, dt * 5)

    // lean from the turn (or onto the rider's foot when stopped), small bob over kerbs
    this.rest += ((this.ridden && s < 0.4 && thr < 0.05 ? 1 : 0) - this.rest) * Math.min(1, dt * 5)
    const turnLean = Math.max(-0.55, Math.min(0.55, Math.atan((this.speed * yawRate) / 9.8)))
    const leanTarget = this.ridden ? turnLean * (1 - this.rest) - 0.07 * this.rest : -0.12
    this.leanAngle += (leanTarget - this.leanAngle) * Math.min(1, dt * 6)
    const gy = surface.height(this.x, this.z)
    this.y += (gy - this.y) * Math.min(1, dt * 14)
    this.sync(dt)
  }

  // collision: circles along the bike; slide along walls, lose speed into them
  private step(dt: number, nfx: number, nfz: number, col: Collision) {
    this.x += this.vx * dt
    this.z += this.vz * dt
    // three overlapping circles, so a wall corner can't slip in between them
    const [rf, rb] = this.reach, [cf, cm, cb] = this.radii
    const front = { x: this.x + nfx * rf, z: this.z + nfz * rf }
    const mid = { x: this.x, z: this.z }
    const back = { x: this.x - nfx * rb, z: this.z - nfz * rb }
    const f0x = front.x, f0z = front.z, b0x = back.x, b0z = back.z
    col.resolve(front, cf)
    col.resolve(mid, cm)
    col.resolve(back, cb)
    // the largest push wins along each axis, so one circle in a wall isn't averaged away by the others
    const pick = (...v: number[]) => v.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0)
    const px = pick(front.x - f0x, mid.x - this.x, back.x - b0x), pz = pick(front.z - f0z, mid.z - this.z, back.z - b0z)
    const pl = Math.hypot(px, pz)
    if (pl < 1e-5) return
    this.x += px
    this.z += pz
    const nx = px / pl, nz = pz / pl
    const vn = this.vx * nx + this.vz * nz
    if (vn < 0) {
      this.vx -= nx * vn
      this.vz -= nz * vn
      const loss = Math.min(0.6, -vn * 0.06)
      this.vx *= 1 - loss
      this.vz *= 1 - loss
      this.bump = Math.min(1, this.bump + -vn * 0.15)
      // a hard hit bounces back off the wall a little
      if (-vn > HARD) {
        this.vx -= nx * vn * 0.3
        this.vz -= nz * vn * 0.3
        this.impact = Math.max(this.impact, -vn)
      }
    }
  }

  // after a hard hit (m/s): the jolt, and a moment without throttle
  knock(speed: number) {
    this.jolt = Math.max(this.jolt, Math.min(1, speed / 9))
    this.stun = 0.4
  }

  // the middle of a handlebar grip in world space (side 1 = left, -1 = right)
  grip(side: number, out: THREE.Vector3) {
    return this.steerG.localToWorld(out.set(side * 0.345, 0.24, -0.04))
  }

  private sync(dt: number) {
    this.root.position.set(this.x, this.y, this.z)
    this.root.rotation.y = this.heading
    this.lean.rotation.z = this.leanAngle
    this.lean.rotation.x = 0.09 * this.jolt * this.jolt // nose dips on a hard hit, then settles
    this.lean.position.y = Math.sin(performance.now() * 0.03) * 0.003 * this.rpm
    this.steerG.rotation.y = -this.steer * (0.45 - 0.37 * Math.min(1, Math.abs(this.speed) / 12))
    const spin = (this.speed / R_WHEEL) * dt
    this.frontW.rotation.x += spin
    this.rearW.rotation.x += spin
  }
}

// A soft dark blob on the ground under people and vehicles (Low quality shadow, plan section 12).
let blobTex: THREE.Texture | null = null
export function blobShadow(w: number, l: number) {
  if (!blobTex) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32)
    grd.addColorStop(0, 'rgba(0,0,0,0.55)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 64, 64)
    blobTex = new THREE.CanvasTexture(c)
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  )
  m.position.y = 0.02
  m.renderOrder = 1
  return m
}
