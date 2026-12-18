import * as THREE from 'three'
import { Bike } from '../actors/bike'
import { Avatar, loadCharacter, type CharacterAsset } from '../actors/character'
import { ridePose, seatOn } from '../actors/player'
import { Siren } from '../audio/sfx'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Police heat (plan section 4): 0 to 3 sirens. Each level puts a police bike on the player's tail; they follow
// the road the player took (a trail of points, so they never cut through buildings) and go straight for him
// when he's in sight and close. Out of their sight for 4 s per level (in the Zainab Market lanes; 2.5 times
// longer elsewhere) drops a level. Close to a cop while (nearly) stopped for a second means caught.
// Patrol bikes (mission 1) ride up and down a fixed path and only care about being touched.
const PAINT = new THREE.Color(0xd8d4c8)
const TOP = 16 // m/s, a little under the player's top speed (about 17.8)
const LOSE = 4 // seconds out of sight per heat level, inside the zone
const SPACING = 2 // metres between trail points

export interface Target {
  x: number
  z: number
  speed: number
  vx: number
  vz: number
}

class Cop {
  bike: Bike
  avatar: Avatar
  siren: Siren | null
  trail = 0
  stuck = 0
  path: [number, number][] | null = null // patrol path, ridden back and forth
  leg = 1
  dir = 1

  constructor(asset: CharacterAsset, material: THREE.Material, chase: boolean, paint: THREE.Color, police: boolean) {
    this.bike = new Bike(material, paint, police)
    this.bike.ridden = true
    this.avatar = new Avatar(asset)
    seatOn(this.avatar, this.bike)
    this.avatar.play('Idle', 0)
    this.siren = chase && police ? new Siren() : null
  }
}

export class Police {
  heat = 0
  group = new THREE.Group()
  cops: Cop[] = []
  patrols: Cop[] = []
  asset: CharacterAsset | null = null
  zone: { x: number; z: number; r: number } | null = null
  lost = 0 // 0..1 of the way to dropping a level
  onCaught: (() => void) | null = null
  onTouch: (() => void) | null = null
  // A gang instead of the police (Tariq's bikers, Jaggu): their own riders and paint, no beacons or sirens.
  riders: CharacterAsset[] = []
  paint = PAINT
  private isPolice: boolean
  private trail: { x: number; z: number }[] = []
  private caughtT = 0
  private grace = 0 // seconds before new cops can catch you
  material: THREE.Material // the world's (it changes with the level)

  constructor(material: THREE.Material, police = true) {
    this.material = material
    this.isPolice = police
  }

  private rider(k: number) {
    return this.riders.length ? this.riders[k % this.riders.length] : this.asset
  }

  async load() {
    this.asset ??= await loadCharacter('/characters/police.glb')
    return this.asset
  }

  // Sets the heat; new cops start at `from` (a naka) or back along the player's trail.
  setHeat(n: number, from?: { x: number; z: number; heading: number }) {
    n = Math.max(0, Math.min(3, n))
    if (!this.rider(0)) return
    while (this.cops.length < n) {
      const k = this.cops.length
      const c = new Cop(this.rider(k)!, this.material, true, this.paint, this.isPolice)
      if (from) {
        const rx = -Math.cos(from.heading), rz = Math.sin(from.heading)
        const off = (k - 0.5) * 2.4
        c.bike.place(from.x + rx * off, from.z + rz * off, from.heading)
        c.trail = Math.max(0, this.trail.length - 1)
      } else this.behind(c, 45 + k * 8)
      this.cops.push(c)
      this.group.add(c.bike.root)
    }
    while (this.cops.length > n) this.remove(this.cops.pop()!)
    if (n > this.heat) this.grace = 3
    this.heat = n
    this.lost = 0
  }

  // A patrol bike riding up and down a path (mission 1).
  addPatrol(path: [number, number][]) {
    const asset = this.rider(this.patrols.length)
    if (!asset || path.length < 2) return
    const c = new Cop(asset, this.material, false, this.paint, this.isPolice)
    c.path = path
    c.bike.place(path[0][0], path[0][1], Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]))
    this.patrols.push(c)
    this.group.add(c.bike.root)
  }

  // Everything off the street (mission end, quit, restart).
  clear() {
    for (const c of [...this.cops, ...this.patrols]) this.remove(c)
    this.cops = []
    this.patrols = []
    this.heat = 0
    this.lost = 0
    this.caughtT = 0
    this.trail = []
  }

  private remove(c: Cop) {
    c.siren?.stop()
    c.bike.root.removeFromParent()
  }

  private behind(c: Cop, metres: number) {
    const i = Math.max(0, this.trail.length - 1 - Math.round(metres / SPACING))
    const p = this.trail[i], q = this.trail[Math.min(this.trail.length - 1, i + 1)]
    if (!p) return
    c.bike.place(p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z) || 0)
    c.trail = i
  }

  update(dt: number, time: number, p: Target, col: Collision, surface: Surface) {
    // the player's trail
    const last = this.trail[this.trail.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > SPACING) {
      if (last && Math.hypot(p.x - last.x, p.z - last.z) > 30) this.trail = [] // teleported
      this.trail.push({ x: p.x, z: p.z })
      if (this.trail.length > 700) {
        this.trail.splice(0, 100)
        for (const c of this.cops) c.trail = Math.max(0, c.trail - 100)
      }
    }

    let seen = false
    let close = false
    for (const c of this.cops) {
      const b = c.bike
      const d = Math.hypot(p.x - b.x, p.z - b.z)
      const sight = d < 90 && col.ray(b.x, b.z, p.x, p.z) >= 1
      seen ||= sight
      // follow the trail: skip ahead to the nearest of the next few points
      let best = c.trail, bd = Infinity
      for (let i = c.trail; i < Math.min(this.trail.length, c.trail + 12); i++) {
        const t = this.trail[i]
        const dd = Math.hypot(t.x - b.x, t.z - b.z)
        if (dd < bd) { bd = dd; best = i }
      }
      c.trail = Math.min(this.trail.length - 1, best + (bd < 6 ? 2 : 0))
      let tx: number, tz: number
      if (sight && d < 28) {
        tx = p.x + p.vx * 0.4
        tz = p.z + p.vz * 0.4
      } else {
        const t = this.trail[c.trail] ?? p
        tx = t.x
        tz = t.z
      }
      this.drive(c, dt, tx, tz, d < 7 && sight ? p.speed : d > 70 ? TOP * 1.08 : TOP, col, surface)
      if (b.speed < 0.8 && d > 8) {
        c.stuck += dt
        if (c.stuck > 2.5) {
          this.behind(c, 50)
          c.stuck = 0
        }
      } else c.stuck = 0
      c.siren?.volume(Math.max(0, 1 - d / 140) * 0.1)
      if (d < 2.6 && p.speed < 2.5) close = true
      this.pose(c, dt, time)
    }

    for (const c of this.patrols) {
      const path = c.path!
      const [tx, tz] = path[c.leg]
      if (Math.hypot(tx - c.bike.x, tz - c.bike.z) < 3) {
        if (c.leg + c.dir < 0 || c.leg + c.dir >= path.length) c.dir = -c.dir
        c.leg += c.dir
      }
      this.drive(c, dt, tx, tz, 6, col, surface)
      if (Math.hypot(p.x - c.bike.x, p.z - c.bike.z) < 1.8) this.onTouch?.()
      this.pose(c, dt, time)
    }

    // losing them
    if (this.heat > 0) {
      const inZone = !!this.zone && Math.hypot(p.x - this.zone.x, p.z - this.zone.z) < this.zone.r
      if (!seen) this.lost += (dt * (inZone ? 1 : 0.4)) / LOSE
      else this.lost = Math.max(0, this.lost - dt * 0.5)
      if (this.lost >= 1) this.setHeat(this.heat - 1)
      this.grace -= dt
      this.caughtT = close && this.grace <= 0 ? this.caughtT + dt : Math.max(0, this.caughtT - dt)
      if (this.caughtT > 1.2) {
        this.caughtT = 0
        this.onCaught?.()
      }
    }
  }

  private drive(c: Cop, dt: number, tx: number, tz: number, top: number, col: Collision, surface: Surface) {
    const b = c.bike
    let d = Math.atan2(tx - b.x, tz - b.z) - b.heading
    d = Math.atan2(Math.sin(d), Math.cos(d))
    const steer = Math.max(-1, Math.min(1, -d * 2.2))
    let thr = Math.abs(d) > 0.9 ? 0.25 : 1
    if (b.speed > top) thr = b.speed > top + 2 ? -0.6 : 0
    b.update(dt, { x: steer, y: thr, brake: false }, col, surface)
  }

  private pose(c: Cop, dt: number, time: number) {
    c.avatar.update(dt)
    ridePose(c.avatar, c.bike)
    c.bike.flash(time)
  }

  // Bumps cops off the player's bike (so they don't sit inside it).
  push(x: number, z: number) {
    for (const c of [...this.cops, ...this.patrols]) {
      const dx = c.bike.x - x, dz = c.bike.z - z
      const d = Math.hypot(dx, dz)
      if (d < 1.3 && d > 1e-3) {
        c.bike.x = x + (dx / d) * 1.3
        c.bike.z = z + (dz / d) * 1.3
      }
    }
  }
}
