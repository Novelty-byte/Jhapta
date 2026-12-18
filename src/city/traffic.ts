import * as THREE from 'three'
import { along, offsetLine, polyLength, type Edge, type Roads } from './roads'
import { vehicleModels, wheelGeometry, type VehicleModel } from './vehicles'
import { Bike, blobShadow } from '../actors/bike'
import { Avatar, type CharacterAsset } from '../actors/character'
import { ridePose, seatOn } from '../actors/player'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Traffic (plan section 4): about 25 vehicles near the player on the real road lines, keeping left, turning at
// random at junctions, slowing for corners and for anything ahead. They appear out of sight and leave when far.
// Cars, rickshaws, pickups and a bus are instanced (a draw call per model and part); motorbikes are real Bikes
// ridden by street people (they join once the people have loaded).

const MIX = [9, 8, 3, 1] // saloons, rickshaws, pickups, buses
const BIKES = 4
const SPAWN_MIN = 70
const SPAWN_MAX = 165
const DESPAWN = 200
const SEEN = 150 // beyond this the haze hides a vehicle appearing
const BIKE_PAINT = [0xb71c1c, 0x1d1d1f, 0x8e1b1b, 0x263c73, 0xc9c9c4, 0x1d1d1f].map((c) => new THREE.Color(c))

export interface Source {
  x: number
  z: number
  speed: number
  kind: number
  id: number
}

export interface Obstacle {
  x: number
  z: number
  r: number
}

// A vehicle's footprint for the checks ahead: centre, heading, half width, length.
interface Foot {
  x: number
  z: number
  h: number
  half: number
  len: number
  moving: boolean
}

interface Leg {
  pts: Float32Array
  len: number
  edge: Edge
  off: number
  turn: number // how sharp the corner at its start is, radians
  end: [number, number] // trimmed end (where the next corner starts)
  raw: [number, number] // untrimmed end, at the junction
}

const _p = { x: 0, z: 0, dx: 0, dz: 0 }
const _q = { x: 0, z: 0, dx: 0, dz: 0 }
const trim = (e: Edge) => Math.min(6, e.len * 0.3)
const laneOff = (e: Edge, frac: number) => (e.oneway ? (frac * 2 - 1) * Math.max(0, e.w / 2 - 1.4) : Math.max(1.1, Math.min(3.2, e.w / 4)))

function makeLeg(prev: Leg | null, e: Edge, off: number): Leg {
  const line = offsetLine(e.pts, off)
  const L = polyLength(line)
  const r = trim(e)
  const s0 = prev ? Math.min(r, L * 0.45) : 0
  const s1 = Math.max(s0 + 0.5, L - r)
  const out: number[] = []
  along(line, s0, _p)
  const sx = _p.x, sz = _p.z
  let turn = 0
  if (prev) {
    const [ax, az] = prev.end
    const cx = (prev.raw[0] + line[0]) / 2, cz = (prev.raw[1] + line[1]) / 2
    for (let i = 0; i < 6; i++) {
      const t = i / 6, u = 1 - t
      out.push(u * u * ax + 2 * u * t * cx + t * t * sx, u * u * az + 2 * u * t * cz + t * t * sz)
    }
    const n = prev.pts.length
    const h0 = Math.atan2(prev.pts[n - 2] - prev.pts[n - 4], prev.pts[n - 1] - prev.pts[n - 3])
    const h1 = Math.atan2(_p.dx, _p.dz)
    turn = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)))
  }
  out.push(sx, sz)
  let acc = 0
  for (let i = 2; i < line.length; i += 2) {
    acc += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1])
    if (acc > s0 + 0.2 && acc < s1 - 0.2) out.push(line[i], line[i + 1])
  }
  along(line, s1, _p)
  out.push(_p.x, _p.z)
  const pts = Float32Array.from(out)
  return { pts, len: polyLength(pts), edge: e, off, turn, end: [_p.x, _p.z], raw: [line[line.length - 2], line[line.length - 1]] }
}

// Follows a chain of legs through the network.
export class Route {
  legs: Leg[] = []
  s = 0
  frac = Math.random()
  dead = false // reached a junction with no way on
  private roads: Roads
  constructor(roads: Roads) {
    this.roads = roads
  }

  start(e: Edge, s: number) {
    this.legs = [makeLeg(null, e, laneOff(e, this.frac))]
    this.s = Math.min(s, this.legs[0].len - 0.5)
    this.dead = false
    this.fill()
  }

  private next(e: Edge): Edge | null {
    const outs = this.roads.nodes[e.b].out
    const on = outs.filter((o) => !(o.b === e.a && o.pts.length === e.pts.length))
    const pool = on.length ? on : outs
    if (!pool.length) return null
    let sum = 0
    for (const o of pool) sum += o.cruise
    let r = Math.random() * sum
    for (const o of pool) if ((r -= o.cruise) <= 0) return o
    return pool[pool.length - 1]
  }

  private fill() {
    while (this.legs.length < 3 && !this.dead) {
      const last = this.legs[this.legs.length - 1]
      const n = this.next(last.edge)
      if (!n) this.dead = true
      else this.legs.push(makeLeg(last, n, laneOff(n, this.frac)))
    }
  }

  advance(ds: number) {
    this.s += ds
    while (this.legs.length > 1 && this.s > this.legs[0].len) {
      this.s -= this.legs[0].len
      this.legs.shift()
    }
    this.fill()
  }

  // at the end of the road (dead end with no way on)
  get finished() {
    return this.dead && this.legs.length === 1 && this.s >= this.legs[0].len - 0.3
  }

  point(ds: number, out: typeof _p) {
    let s = this.s + ds, i = 0
    while (s > this.legs[i].len && i < this.legs.length - 1) s -= this.legs[i++].len
    if (s < 0) s = 0
    return along(this.legs[i].pts, s, out)
  }

  // speed limit for the corner coming up
  cornerLimit() {
    const rest = this.legs[0].len - this.s
    const n = this.legs[1]
    if (!n || n.turn < 0.45 || rest > 18) return Infinity
    return 3.5 + rest * 0.45 + (1.6 - Math.min(1.6, n.turn)) * 3
  }

  get edge() {
    return this.legs[0].edge
  }
}

// Rides a bike along a route: the route's point runs a little ahead and the bike steers for it (or for aim).
export function rideRoute(bk: Bike, route: Route, target: number, dt: number, col: Collision, surface: Surface, aim?: { x: number; z: number }) {
  route.point(0, _p)
  const lead = Math.hypot(_p.x - bk.x, _p.z - bk.z)
  const reach = 3.5 + Math.abs(bk.speed) * 0.25
  if (lead < reach + 0.5) route.advance(Math.max(target, 1) * dt * (lead < reach - 1 ? 1.3 : 1))
  route.point(3, _q)
  const tx = aim ? aim.x : _q.x, tz = aim ? aim.z : _q.z
  let dh = Math.atan2(tx - bk.x, tz - bk.z) - bk.heading
  dh = Math.atan2(Math.sin(dh), Math.cos(dh))
  let thr = Math.abs(dh) > 0.9 ? 0.25 : 1
  if (bk.speed > target) thr = bk.speed > target + 1.5 ? -0.7 : 0
  bk.update(dt, { x: Math.max(-1, Math.min(1, -dh * 2.2)), y: thr, brake: target < 0.5 && bk.speed > 0.5 }, col, surface)
}

// Edges passing within maxD of a point, nearest first, with the distance along each to the nearest spot.
export function nearestEdge(roads: Roads, x: number, z: number, maxD: number): { e: Edge; s: number; d: number }[] {
  const out: { e: Edge; s: number; d: number }[] = []
  for (const e of roads.edges) {
    let acc = 0, best = Infinity, bs = 0
    for (let i = 2; i < e.pts.length; i += 2) {
      const ax = e.pts[i - 2], az = e.pts[i - 1], bx = e.pts[i], bz = e.pts[i + 1]
      const l = Math.hypot(bx - ax, bz - az)
      if (l > 1e-3) {
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l)))
        const d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z)
        if (d < best) { best = d; bs = acc + t * l }
      }
      acc += l
    }
    if (best < maxD) out.push({ e, s: bs, d: best })
  }
  return out.sort((a, b) => a.d - b.d)
}

class Vehicle {
  route: Route
  speed = 0
  cruise = 8
  x = 0
  z = 0
  h = 0
  roll = 0
  stuck = 0
  honkT = 0
  blockedByPlayer = 0
  alive = false
  color = new THREE.Color()
  foot: Foot
  model: number
  constructor(model: number, roads: Roads, m: VehicleModel) {
    this.model = model
    this.route = new Route(roads)
    this.foot = { x: 0, z: 0, h: 0, half: m.width / 2, len: m.length, moving: false }
  }
}

class TBike {
  bike: Bike
  rider: Avatar
  route: Route
  alive = false
  stuck = 0
  cruise = 10
  frame = 0
  foot: Foot = { x: 0, z: 0, h: 0, half: 0.4, len: 1.9, moving: false }
  constructor(material: THREE.Material, asset: CharacterAsset, roads: Roads, paint: THREE.Color) {
    this.bike = new Bike(material, paint)
    this.bike.ridden = true
    this.rider = new Avatar(asset, 1.68 + Math.random() * 0.1)
    seatOn(this.rider, this.bike)
    this.rider.play('Idle', 0)
    this.route = new Route(roads)
  }
}

const _m = new THREE.Matrix4()
const _w = new THREE.Matrix4()
const _r = new THREE.Matrix4()
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _scale = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _zAxis = new THREE.Vector3(0, 0, 1)
const _v = new THREE.Vector3()

export class Traffic {
  group = new THREE.Group()
  vehicles: Vehicle[] = []
  bikes: TBike[] = []
  models: VehicleModel[]
  onHorn: ((x: number, z: number, bus: boolean) => void) | null = null
  private paint: (THREE.InstancedMesh | null)[] = []
  private fixed: THREE.InstancedMesh[] = []
  private wheels: THREE.InstancedMesh
  private shadows: THREE.InstancedMesh
  private frustum = new THREE.Frustum()
  private filled = false
  private obstacles: Foot[] = []

  private material: THREE.Material
  private roads: Roads

  constructor(material: THREE.Material, roads: Roads) {
    this.material = material
    this.roads = roads
    this.models = vehicleModels()
    const max = Math.max(...MIX)
    this.models.forEach((m, i) => {
      const n = MIX[i]
      if (m.paint) {
        const p = new THREE.InstancedMesh(m.paint, material, n)
        p.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
        this.paint.push(p)
      } else this.paint.push(null)
      this.fixed.push(new THREE.InstancedMesh(m.fixed, material, n))
      for (let k = 0; k < n; k++) this.vehicles.push(new Vehicle(i, roads, m))
    })
    this.wheels = new THREE.InstancedMesh(wheelGeometry(), material, max * 4 * MIX.length)
    const blob = blobShadow(1, 1)
    this.shadows = new THREE.InstancedMesh(blob.geometry, blob.material, this.vehicles.length)
    this.shadows.renderOrder = 1
    for (const m of [...this.paint, ...this.fixed, this.wheels, this.shadows]) {
      if (!m) continue
      m.frustumCulled = false // instances move: the bounds would go stale
      m.count = 0
      this.group.add(m)
    }
  }

  // Motorbikes join once the street people have loaded (their riders).
  addRiders(assets: CharacterAsset[]) {
    if (this.bikes.length || !assets.length) return
    for (let i = 0; i < BIKES; i++) {
      const b = new TBike(this.material, assets[i % assets.length], this.roads, BIKE_PAINT[i % BIKE_PAINT.length])
      this.bikes.push(b)
    }
  }

  private visible(x: number, z: number, cam: THREE.Vector3, col: Collision) {
    const d = Math.hypot(x - cam.x, z - cam.z)
    if (d > SEEN) return false
    if (!this.frustum.containsPoint(_v.set(x, 1.2, z))) return false
    return col.ray(cam.x, cam.z, x, z) >= 1
  }

  // a free spot on the network for a new vehicle
  private spot(px: number, pz: number, cam: THREE.Vector3, col: Collision, anywhere: boolean): [Edge, number] | null {
    const edges = this.roads.edges
    for (let tries = 0; tries < 14; tries++) {
      const e = edges[Math.floor(Math.random() * edges.length)]
      const s = Math.random() * e.len
      along(e.pts, s, _p)
      const d = Math.hypot(_p.x - px, _p.z - pz)
      if (d > SPAWN_MAX || d < (anywhere ? 12 : SPAWN_MIN)) continue
      if (!anywhere && this.visible(_p.x, _p.z, cam, col)) continue
      if (this.obstacles.some((o) => Math.hypot(o.x - _p.x, o.z - _p.z) < 14)) continue
      return [e, s]
    }
    return null
  }

  // Gap to the nearest thing ahead in this lane (metres), and whether it's the player.
  private ahead(x: number, z: number, h: number, half: number, len: number, self: Foot, others: Obstacle[], player: Obstacle | null) {
    const fx = Math.sin(h), fz = Math.cos(h)
    let gap = Infinity, isPlayer = false
    for (const o of this.obstacles) {
      if (o === self) continue
      const rx = o.x - x, rz = o.z - z
      const a = rx * fx + rz * fz
      if (a <= 0 || a > 30) continue
      const dh = o.h - h, c = Math.abs(Math.cos(dh)), s = Math.abs(Math.sin(dh))
      if (Math.abs(rx * fz - rz * fx) > half + c * o.half + s * o.len * 0.5 + 0.3) continue
      if (c < 0.5 && !o.moving) continue
      gap = Math.min(gap, a - len / 2 - (c * o.len * 0.5 + s * o.half))
    }
    for (const o of player ? [player, ...others] : others) {
      const rx = o.x - x, rz = o.z - z
      const a = rx * fx + rz * fz
      if (a <= 0 || a > 30 || Math.abs(rx * fz - rz * fx) > half + o.r + 0.4) continue
      const g = a - len / 2 - o.r
      if (g < gap) {
        gap = g
        isPlayer = o === player
      }
    }
    return { gap, isPlayer }
  }

  update(dt: number, player: Obstacle, others: Obstacle[], camera: THREE.Camera, col: Collision, surface: Surface) {
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cam = camera.position
    // everyone's footprint, for the checks ahead
    this.obstacles.length = 0
    for (const v of this.vehicles) if (v.alive) this.obstacles.push(v.foot)
    for (const b of this.bikes) if (b.alive) this.obstacles.push(b.foot)

    const anywhere = !this.filled
    for (const v of this.vehicles) {
      const m = this.models[v.model]
      if (!v.alive) {
        const at = this.spot(player.x, player.z, cam, col, anywhere)
        if (!at) continue
        v.route.start(at[0], at[1])
        v.route.point(0, _p)
        v.x = _p.x
        v.z = _p.z
        v.h = Math.atan2(_p.dx, _p.dz)
        v.cruise = Math.min(m.top, at[0].cruise) * (0.85 + Math.random() * 0.3)
        v.speed = anywhere ? v.cruise * 0.6 : v.cruise * 0.8
        v.color.copy(m.colors[Math.floor(Math.random() * m.colors.length)])
        v.stuck = 0
        v.alive = true
        Object.assign(v.foot, { x: v.x, z: v.z, h: v.h, moving: true })
        this.obstacles.push(v.foot)
        continue
      }
      const d = Math.hypot(v.x - player.x, v.z - player.z)
      const seen = this.visible(v.x, v.z, cam, col)
      if ((d > DESPAWN && !seen) || (v.route.finished && !seen) || (v.stuck > 12 && !seen)) {
        v.alive = false
        continue
      }
      // speed: cruise, corners, and the gap ahead
      let target = Math.min(v.cruise, v.route.cornerLimit())
      const { gap, isPlayer } = this.ahead(v.x, v.z, v.h, m.width / 2, m.length, v.foot, others, player)
      if (gap < 18) target = Math.min(target, Math.max(0, (gap - 2.2) * 0.8))
      if (v.route.finished) target = 0
      v.speed += Math.max(-7 * dt, Math.min(2.2 * dt, target - v.speed))
      if (v.speed < 0) v.speed = 0
      v.stuck = v.speed < 0.3 ? v.stuck + dt : 0
      // horns: held up by the player, or now and then near him
      v.honkT -= dt
      v.blockedByPlayer = isPlayer && gap < 6 && v.speed < 1 ? v.blockedByPlayer + dt : 0
      if (v.honkT <= 0 && d < 60 && (v.blockedByPlayer > 1.2 || Math.random() < dt / 45)) {
        this.onHorn?.(v.x, v.z, m.name === 'bus')
        v.honkT = 3 + Math.random() * 4
      }
      v.route.advance(v.speed * dt)
      v.roll += v.speed * dt
      v.route.point(0, _p)
      v.route.point(-1.6, _q)
      const a = v.route.point(1.6, { x: 0, z: 0, dx: 0, dz: 0 })
      v.x = _p.x
      v.z = _p.z
      if (Math.hypot(a.x - _q.x, a.z - _q.z) > 0.05) {
        const want = Math.atan2(a.x - _q.x, a.z - _q.z)
        v.h += Math.atan2(Math.sin(want - v.h), Math.cos(want - v.h)) * Math.min(1, dt * 10)
      }
      Object.assign(v.foot, { x: v.x, z: v.z, h: v.h, moving: v.speed > 0.5 })
    }
    this.filled = true

    for (const b of this.bikes) this.updateBike(b, dt, player, others, cam, col, surface, anywhere)
    this.draw(surface)
  }

  private updateBike(b: TBike, dt: number, player: Obstacle, others: Obstacle[], cam: THREE.Vector3, col: Collision, surface: Surface, anywhere: boolean) {
    if (!b.alive) {
      const at = this.spot(player.x, player.z, cam, col, anywhere)
      if (!at) return
      b.route.start(at[0], at[1])
      b.route.point(0, _p)
      b.bike.place(_p.x, _p.z, Math.atan2(_p.dx, _p.dz), surface.height(_p.x, _p.z))
      b.cruise = Math.min(12, at[0].cruise + 1.5) * (0.85 + Math.random() * 0.3)
      b.alive = true
      b.stuck = 0
      Object.assign(b.foot, { x: _p.x, z: _p.z, h: b.bike.heading, moving: true })
      this.group.add(b.bike.root)
      return
    }
    const bk = b.bike
    const d = Math.hypot(bk.x - player.x, bk.z - player.z)
    const seen = this.visible(bk.x, bk.z, cam, col)
    if ((d > DESPAWN && !seen) || (b.route.finished && !seen) || (b.stuck > 6 && !seen)) {
      b.alive = false
      bk.root.removeFromParent()
      return
    }
    let target = Math.min(b.cruise, b.route.cornerLimit() + 1)
    const { gap } = this.ahead(bk.x, bk.z, bk.heading, 0.4, 1.9, b.foot, others, player)
    if (gap < 14) target = Math.min(target, Math.max(0, (gap - 1.5) * 0.9))
    rideRoute(bk, b.route, target, dt, col, surface)
    b.stuck = bk.speed < 0.4 && target > 2 ? b.stuck + dt : 0
    Object.assign(b.foot, { x: bk.x, z: bk.z, h: bk.heading, moving: bk.speed > 0.5 })
    // riders far away are posed less often
    b.frame++
    const every = d < 30 ? 1 : d < 70 ? 2 : 4
    if (b.frame % every === 0) {
      b.rider.update(dt * every)
      ridePose(b.rider, bk)
    }
  }

  private draw(surface: Surface) {
    const counts = this.models.map(() => 0)
    let wheels = 0, shadows = 0
    for (const v of this.vehicles) {
      if (!v.alive) continue
      const m = this.models[v.model]
      const i = counts[v.model]++
      const y = surface.height(v.x, v.z)
      _quat.setFromAxisAngle(_up, v.h - Math.PI / 2)
      _m.compose(_pos.set(v.x, y, v.z), _quat, _scale.set(1, 1, 1))
      this.paint[v.model]?.setMatrixAt(i, _m)
      this.paint[v.model]?.setColorAt(i, v.color)
      this.fixed[v.model].setMatrixAt(i, _m)
      for (const wh of m.wheels) {
        _r.compose(_pos.set(wh.x, wh.r, wh.z), _quat.setFromAxisAngle(_zAxis, -v.roll / wh.r), _scale.set(wh.r, wh.r, wh.w))
        this.wheels.setMatrixAt(wheels++, _w.multiplyMatrices(_m, _r))
      }
      _quat.setFromAxisAngle(_up, v.h - Math.PI / 2)
      _w.compose(_pos.set(v.x, y + 0.03, v.z), _quat, _scale.set(m.length * 1.15, 1, m.width * 1.5))
      this.shadows.setMatrixAt(shadows++, _w)
    }
    this.models.forEach((_, k) => {
      const p = this.paint[k]
      if (p) {
        p.count = counts[k]
        p.instanceMatrix.needsUpdate = true
        if (p.instanceColor) p.instanceColor.needsUpdate = true
      }
      this.fixed[k].count = counts[k]
      this.fixed[k].instanceMatrix.needsUpdate = true
    })
    this.wheels.count = wheels
    this.wheels.instanceMatrix.needsUpdate = true
    this.shadows.count = shadows
    this.shadows.instanceMatrix.needsUpdate = true
  }

  // Pushes a circle (the player) out of the vehicles. Returns the speed of the vehicle hit, or -1.
  collide(p: { x: number; z: number }, r: number): number {
    let hit = -1
    for (const v of this.vehicles) {
      if (!v.alive) continue
      const m = this.models[v.model]
      const fx = Math.sin(v.h), fz = Math.cos(v.h)
      const rx = p.x - v.x, rz = p.z - v.z
      const a = rx * fx + rz * fz, l = rx * fz - rz * fx
      const ca = Math.max(-m.length / 2, Math.min(m.length / 2, a)), cl = Math.max(-m.width / 2, Math.min(m.width / 2, l))
      const dx = a - ca, dl = l - cl
      const d = Math.hypot(dx, dl)
      if (d >= r) continue
      let nx: number, nz: number, push: number
      if (d > 1e-4) {
        nx = (dx * fx + dl * fz) / d
        nz = (dx * fz - dl * fx) / d
        push = r - d
      } else {
        // inside: out through the nearest side
        const ox = m.length / 2 - Math.abs(a), ol = m.width / 2 - Math.abs(l)
        if (ox < ol) { nx = Math.sign(a) * fx; nz = Math.sign(a) * fz; push = ox + r }
        else { nx = Math.sign(l) * fz; nz = -Math.sign(l) * fx; push = ol + r }
      }
      p.x += nx * push
      p.z += nz * push
      hit = Math.max(hit, v.speed)
      v.stuck = 0
    }
    for (const b of this.bikes) {
      if (!b.alive) continue
      const dx = b.bike.x - p.x, dz = b.bike.z - p.z
      const d = Math.hypot(dx, dz)
      if (d < r + 0.5 && d > 1e-3) {
        b.bike.x = p.x + (dx / d) * (r + 0.5)
        b.bike.z = p.z + (dz / d) * (r + 0.5)
        hit = Math.max(hit, 0)
      }
    }
    return hit
  }

  // Every vehicle for the street sounds: position, speed, kind (0 car or pickup, 1 rickshaw or bike, 2 bus)
  // and a number that stays with the vehicle.
  sources(out: Source[]) {
    out.length = 0
    this.vehicles.forEach((v, i) => {
      if (v.alive) out.push({ x: v.x, z: v.z, speed: v.speed, kind: this.models[v.model].name === 'bus' ? 2 : this.models[v.model].name === 'rickshaw' ? 1 : 0, id: i })
    })
    this.bikes.forEach((b, i) => {
      if (b.alive) out.push({ x: b.bike.x, z: b.bike.z, speed: Math.abs(b.bike.speed), kind: 1, id: 1000 + i })
    })
    return out
  }

  get count() {
    return this.vehicles.filter((v) => v.alive).length + this.bikes.filter((b) => b.alive).length
  }
}
