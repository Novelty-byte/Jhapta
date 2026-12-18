import * as THREE from 'three'
import { along, type Edge, type Roads } from './roads'
import { nearestEdge, rideRoute, Route } from './traffic'
import type { People, Person } from './people'
import { Bike } from '../actors/bike'
import { Avatar, type CharacterAsset } from '../actors/character'
import { ridePose, seatOn } from '../actors/player'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Street snatching (plan section 4): every few minutes in free roam a rider swerves to the kerb and grabs a
// pedestrian's phone. Bump his bike three times to make him drop it (+Izzat, +money); lose him and he's gone.

const FIRST = [50, 80] // seconds of free roam before the first one
const EVERY = [150, 230]
const BUMPS = 3
const FLEE_SPEED = 14.5 // m/s; the player's bike tops out near 19
const _p = { x: 0, z: 0, dx: 0, dz: 0 }

type Phase = 'idle' | 'approach' | 'flee' | 'down' | 'leave'

export interface PlayerBike {
  x: number
  z: number
  speed: number
  heading: number
  riding: boolean
}

export class Snatch {
  group = new THREE.Group()
  phase: Phase = 'idle'
  bumps = 0
  onSnatch: ((victim: Person) => void) | null = null
  onBump: ((n: number) => void) | null = null
  onReturn: (() => void) | null = null
  onEscape: (() => void) | null = null
  private bike: Bike
  private rider: Avatar | null = null
  private route: Route
  private victim: Person | null = null
  private wait = FIRST[0] + Math.random() * (FIRST[1] - FIRST[0])
  private t = 0
  private cool = 0
  private stuck = 0 // seconds hardly moving (against a wall)
  private backT = 0 // backing away from it
  private backSteer = 1
  private roads: Roads
  private people: People

  constructor(material: THREE.Material, roads: Roads, people: People) {
    this.roads = roads
    this.people = people
    this.bike = new Bike(material, new THREE.Color(0x1d1d1f))
    this.bike.ridden = true
    this.route = new Route(roads)
  }

  setRider(asset: CharacterAsset) {
    if (this.rider) return
    this.rider = new Avatar(asset, 1.72)
    seatOn(this.rider, this.bike)
  }

  // Starts one as soon as it can (debug).
  trigger() {
    this.wait = 0
  }

  get busy() {
    return this.phase === 'approach' || this.phase === 'flee'
  }

  get x() {
    return this.bike.x
  }

  get z() {
    return this.bike.z
  }

  // Ends whatever is going on (a mission starting, the menu) without a result.
  cancel() {
    if (this.victim) this.people.release(this.victim)
    this.victim = null
    this.end()
  }

  private end() {
    this.phase = 'idle'
    this.bike.root.removeFromParent()
    if (this.rider) {
      this.rider.root.removeFromParent()
      seatOn(this.rider, this.bike)
      this.rider.play('Idle', 0)
    }
    this.bike.lean.rotation.z = 0
    this.wait = EVERY[0] + Math.random() * (EVERY[1] - EVERY[0])
  }

  private start(p: PlayerBike, surface: Surface) {
    const v = this.people.pickVictim(p.x, p.z)
    if (!v || !this.rider) return false
    // ride in along the nearest road with the victim on the rider's left (traffic keeps left), from the
    // end farther from the player
    let best: { e: Edge; s: number } | null = null, far = -1
    for (const c of nearestEdge(this.roads, v.x, v.z, 14).slice(0, 6)) {
      if (c.s < 12) continue // too short a run-up
      along(c.e.pts, c.s, _p)
      if ((v.x - _p.x) * _p.dz - (v.z - _p.z) * _p.dx <= 0) continue
      const s0 = Math.max(0, c.s - 45)
      along(c.e.pts, s0, _p)
      const d = Math.hypot(_p.x - p.x, _p.z - p.z)
      if (d > far) { far = d; best = { e: c.e, s: s0 } }
    }
    if (!best) return false
    this.route.start(best.e, best.s)
    this.route.point(0, _p)
    this.bike.place(_p.x, _p.z, Math.atan2(_p.dx, _p.dz), surface.height(_p.x, _p.z))
    this.bike.vx = _p.dx * 9
    this.bike.vz = _p.dz * 9
    this.group.add(this.bike.root)
    this.rider.play('Idle', 0)
    this.victim = v
    v.mode = 'held'
    v.h = Math.atan2(_p.x - v.x, _p.z - v.z)
    v.play('Idle_Neutral', 0.3)
    this.phase = 'approach'
    this.t = 0
    this.bumps = 0
    return true
  }

  update(dt: number, p: PlayerBike, roam: boolean, col: Collision, surface: Surface) {
    if (this.phase === 'idle') {
      if (!roam || !this.rider) return
      this.wait -= dt
      if (this.wait <= 0 && !this.start(p, surface)) this.wait = 10
      return
    }
    if (!roam && this.busy) return this.cancel()
    this.t += dt
    this.cool -= dt
    const bk = this.bike
    const d = Math.hypot(bk.x - p.x, bk.z - p.z)
    if (this.phase === 'approach') {
      const v = this.victim!
      const dv = Math.hypot(v.x - bk.x, v.z - bk.z)
      // swerve for the victim once they're close and ahead (a gentle line, so he can carry on afterwards)
      let ang = Math.atan2(v.x - bk.x, v.z - bk.z) - bk.heading
      ang = Math.atan2(Math.sin(ang), Math.cos(ang))
      rideRoute(bk, this.route, 11, dt, col, surface, dv < 16 && Math.abs(ang) < 0.7 ? v : undefined)
      if (dv < 1.5) {
        // the grab
        this.phase = 'flee'
        this.t = 0
        v.play('HitRecieve', 0.1)
        v.h = bk.heading - Math.PI / 2
        this.onSnatch?.(v)
      } else if (this.t > 20) this.cancel()
    } else if (this.phase === 'flee') {
      if (this.t > 1.2 && this.victim) this.victim.play('Wave', 0.3)
      if (this.backT > 0) {
        // jammed against something: back off, then pick up the nearest road again
        this.backT -= dt
        bk.update(dt, { x: this.backSteer, y: -1, brake: false }, col, surface)
        if (this.backT <= 0) this.reroute(p)
      } else {
        rideRoute(bk, this.route, this.route.cornerLimit() < 8 ? Math.max(8, this.route.cornerLimit() + 2) : FLEE_SPEED, dt, col, surface)
        this.stuck = Math.abs(bk.speed) < 1 && this.cool < 0 ? this.stuck + dt : 0
        if (this.stuck > 0.7) {
          this.stuck = 0
          this.backT = 0.9
          this.backSteer = Math.random() < 0.5 ? 1 : -1
        }
      }
      // the player's bike knocking into his
      if (p.riding && d < 1.35 && this.cool <= 0) {
        this.cool = 0.9
        this.bumps++
        bk.vx *= 0.45
        bk.vz *= 0.45
        bk.heading += (Math.random() < 0.5 ? -1 : 1) * 0.3
        bk.bump = 1
        this.onBump?.(this.bumps)
        if (this.bumps >= BUMPS) this.fall()
      }
      if (this.phase === 'flee' && (d > 170 || this.t > 75)) {
        if (this.victim) this.people.release(this.victim)
        this.victim = null
        this.end()
        this.onEscape?.()
        return
      }
    } else if (this.phase === 'down') {
      // the bike lies where it fell; the rider gets up and runs off
      bk.lean.rotation.z += (1.35 * Math.sign(bk.lean.rotation.z || 1) - bk.lean.rotation.z) * Math.min(1, dt * 8)
      if (this.t > 1.4 && this.rider) {
        this.phase = 'leave'
        this.t = 0
        this.rider.play('Run', 0.3)
      }
    } else if (this.phase === 'leave' && this.rider) {
      const r = this.rider.root
      const away = Math.atan2(r.position.x - p.x, r.position.z - p.z)
      r.rotation.y = away
      const pos = { x: r.position.x + Math.sin(away) * 5 * dt, z: r.position.z + Math.cos(away) * 5 * dt }
      col.resolve(pos, 0.3)
      r.position.set(pos.x, surface.height(pos.x, pos.z), pos.z)
      if (this.t > 6) this.end()
    }
    if (this.rider) {
      this.rider.update(dt)
      if (this.phase === 'approach' || this.phase === 'flee') ridePose(this.rider, bk)
    }
  }

  // A fresh route from the nearest road heading away from the player.
  private reroute(p: PlayerBike) {
    const bk = this.bike
    let best: { e: Edge; s: number } | null = null, score = -Infinity
    for (const c of nearestEdge(this.roads, bk.x, bk.z, 25).slice(0, 8)) {
      along(c.e.pts, c.s, _p)
      const away = (_p.x - p.x) * _p.dx + (_p.z - p.z) * _p.dz
      const sc = (away > 0 ? 10 : 0) - c.d
      if (sc > score) { score = sc; best = { e: c.e, s: Math.min(c.s + 4, c.e.len - 0.5) } }
    }
    if (best) this.route.start(best.e, best.s)
  }

  private fall() {
    this.phase = 'down'
    this.t = 0
    this.bike.lean.rotation.z = Math.sign(this.bike.steer || 1) * 0.3
    if (this.rider) {
      // off the bike, onto the road beside it
      const r = this.rider.root
      r.removeFromParent()
      r.position.set(this.bike.x + Math.cos(this.bike.heading) * 1.1, this.bike.y, this.bike.z - Math.sin(this.bike.heading) * 1.1)
      r.rotation.set(0, this.bike.heading, 0)
      this.group.add(r)
      this.rider.play('Death', 0.1)
    }
    if (this.victim) {
      this.people.release(this.victim)
      this.victim = null
    }
    this.onReturn?.()
  }
}
