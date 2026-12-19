import * as THREE from 'three'
import { Avatar } from './character'
import { Bike, blobShadow } from './bike'
import type { Input } from '../ui/input'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Shani: walks (1.4 m/s), runs (5 m/s), gets on and off the bike.
const WALK = 1.4
const RUN = 5
const RADIUS = 0.3
// playback speeds at which the clips' feet match the ground (found by eye)
const WALK_CLIP = 1.25
const RUN_CLIP = 4.2

// hands on the grips (tuned by eye): the knuckles KNUCKLE_UP above and KNUCKLE_FWD in front of the bar's
// centre, the back of the hand sloping HAND_DOWN below level, the fingers closed by GRIP_CURL
const KNUCKLE_UP = 0.028
const KNUCKLE_FWD = 0.015
const HAND_DOWN = 0.45
const GRIP_CURL = 0.9
const _g = new THREE.Vector3()
const _o = new THREE.Vector3()
const _d = new THREE.Vector3()
const _in = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

// Sitting on a bike with the hands round the grips (they move with the handlebar). Call after avatar.update().
export function ridePose(a: Avatar, bike: Bike) {
  a.riderPose(bike.steer, bike.rest)
  for (const [s, side] of [['L', 1], ['R', -1]] as const) {
    bike.grip(side, _g)
    _in.subVectors(bike.grip(-side, _o), _g).normalize() // along the bar, towards the middle
    bike.backDir(_d).multiplyScalar(-Math.cos(HAND_DOWN)).addScaledVector(_up, -Math.sin(HAND_DOWN))
    _d.addScaledVector(_in, -_d.dot(_in)).normalize()
    _g.addScaledVector(_up, KNUCKLE_UP).addScaledVector(bike.backDir(_o), -KNUCKLE_FWD)
    a.gripBar(s, _g, _d, _in, GRIP_CURL)
  }
}

// Seats an avatar on a bike (it then moves with the bike).
export function seatOn(a: Avatar, bike: Bike) {
  bike.seat.add(a.root)
  a.root.position.set(0, -a.hipsHeight + 0.08, 0)
  a.root.rotation.set(0, 0, 0)
}

export type PlayerState = 'walk' | 'mount' | 'ride' | 'dismount'

export class Player {
  state: PlayerState = 'walk'
  x = 0
  z = 0
  y = 0
  heading = 0
  vx = 0
  vz = 0
  private sp = 0 // walking speed
  private lookYaw = 0 // the head's turn towards where the camera looks
  private shadow: THREE.Mesh
  private t = 0 // progress of getting on or off
  private from = new THREE.Vector3()
  private fromHeading = 0
  private mountSide = 1 // getting on from the bike's left (1) or right (-1)
  private walkIn = false // getting on: still walking to the bike's side

  avatar: Avatar
  bike: Bike

  constructor(avatar: Avatar, bike: Bike, scene: THREE.Scene) {
    this.avatar = avatar
    this.bike = bike
    scene.add(avatar.root, bike.root)
    this.shadow = blobShadow(0.7, 0.7)
    scene.add(this.shadow)
    avatar.play('Idle', 0)
  }

  get speed() {
    return this.state === 'ride' ? Math.abs(this.bike.speed) : Math.hypot(this.vx, this.vz)
  }
  get riding() {
    return this.state === 'ride' || this.state === 'mount'
  }
  nearBike() {
    return this.state === 'walk' && Math.hypot(this.bike.x - this.x, this.bike.z - this.z) < 2.2
  }

  place(x: number, z: number, heading: number, surface: Surface) {
    this.x = x
    this.z = z
    this.y = surface.height(x, z)
    this.heading = heading
    // the model and its shadow too, so Shani stands there before his first update (behind the title and menus)
    this.avatar.root.position.set(x, this.y, z)
    this.avatar.root.rotation.y = heading
    this.shadow.position.set(x, this.y + 0.02, z)
  }

  // For checkpoints: Shani on the bike, or standing with the bike parked on his right (left if that's a wall).
  reset(x: number, z: number, heading: number, riding: boolean, surface: Surface, col: Collision) {
    this.vx = this.vz = this.sp = 0
    const a = this.avatar
    if (riding) {
      this.bike.place(x, z, heading, surface.height(x, z))
      this.bike.ridden = true
      seatOn(a, this.bike)
      this.state = 'ride'
      this.x = x
      this.z = z
      this.heading = heading
      a.play('Idle', 0)
      return
    }
    if (a.root.parent === this.bike.seat) this.bike.root.parent!.add(a.root)
    this.bike.ridden = false
    this.state = 'walk'
    this.place(x, z, heading, surface)
    const rx = -Math.cos(heading), rz = Math.sin(heading)
    let bx = x + rx * 1.8, bz = z + rz * 1.8
    if (col.inside(bx, bz) || col.ray(x, z, bx, bz) < 1) { bx = x - rx * 1.8; bz = z - rz * 1.8 }
    this.bike.place(bx, bz, heading + 0.35, surface.height(bx, bz))
    a.play('Idle', 0)
    a.update(0) // the idle pose at once, not the bind pose, while the game is paused
  }

  update(dt: number, input: Input, camYaw: number, col: Collision, surface: Surface) {
    const a = this.avatar
    if (this.state === 'walk') {
      if (input.tapped('use') && this.nearBike() && Math.abs(this.bike.speed) < 1) {
        this.state = 'mount'
        this.t = 0
        this.walkIn = true // first walking to the bike's side
        // get on from the side he's on (left first if level), or the other one if that's against a wall
        const [fx, fz] = this.bike.forward()
        const mine = (this.x - this.bike.x) * fz - (this.z - this.bike.z) * fx < -0.1 ? -1 : 1
        this.mountSide = mine
        for (const s of [mine, -mine]) {
          const px = this.bike.x + fz * s * 0.62, pz = this.bike.z - fx * s * 0.62
          if (!col.inside(px, pz) && col.ray(this.x, this.z, px, pz) > 0.5) { this.mountSide = s; break }
        }
      }
    } else if (this.state === 'ride') {
      if (input.tapped('use') && Math.abs(this.bike.speed) < 4) {
        this.state = 'dismount'
        this.t = 0
        this.bike.ridden = false
      }
    }

    if (this.state === 'walk') this.walk(dt, input, camYaw, col, surface)
    this.bike.update(dt, this.state === 'ride' ? { x: input.move.x, y: input.move.y, brake: input.brake } : null, col, surface)

    if (this.state === 'mount') {
      const [fx, fz] = this.bike.forward()
      const s = this.mountSide
      const mx = this.bike.x + fz * s * 0.62 - fx * 0.05, mz = this.bike.z - fx * s * 0.62 - fz * 0.05
      if (this.walkIn) {
        // walk to the bike's side, then turn to face along it
        const dx = mx - this.x, dz = mz - this.z, d = Math.hypot(dx, dz)
        const step = WALK * dt
        let dh = this.bike.heading - this.heading
        if (d > step) {
          this.x += (dx / d) * step
          this.z += (dz / d) * step
          dh = Math.atan2(dx, dz) - this.heading
          a.play('Walk', 0.15)
          a.setTimeScale(WALK / WALK_CLIP)
        } else {
          this.x = mx
          this.z = mz
          a.play('Idle', 0.2)
        }
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        this.heading += dh * Math.min(1, dt * 10)
        this.y = surface.height(this.x, this.z)
        this.t += dt
        if ((d <= step && Math.abs(dh) < 0.08) || this.t > 3) {
          this.walkIn = false
          this.t = 0
          this.from.set(this.x, this.y, this.z)
          this.fromHeading = this.heading
        }
      } else {
        // the leg goes over, then he slides across onto the seat and sits
        this.t += dt / 0.95
        const k = Math.min(1, this.t)
        const ease = (p: number, q: number) => { const t = Math.min(1, Math.max(0, (k - p) / (q - p))); return t * t * (3 - 2 * t) }
        const across = ease(0.3, 0.85)
        const seat = this.bike.seat.getWorldPosition(new THREE.Vector3())
        this.x = this.from.x + (this.bike.x - this.from.x) * across
        this.z = this.from.z + (this.bike.z - this.from.z) * across
        this.y = this.from.y + (seat.y - a.hipsHeight + 0.08 - this.from.y) * ease(0.45, 1) + 0.06 * Math.sin(Math.PI * ease(0.05, 0.6))
        let dh = this.bike.heading - this.fromHeading
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        this.heading = this.fromHeading + dh * ease(0, 0.5)
        if (this.t >= 1) {
          this.state = 'ride'
          this.bike.ridden = true
          this.bike.rest = 1 // the left foot is already on the road
          seatOn(a, this.bike)
          a.play('Idle', 0.1)
        }
      }
    } else if (this.state === 'dismount') {
      this.t += dt / 0.35
      if (this.t >= 1) {
        // stand up beside the bike on its left, clear of walls
        const [fx, fz] = this.bike.forward()
        const lx = fz, lz = -fx
        const sd = this.bike.side
        const p = { x: this.bike.x + lx * sd, z: this.bike.z + lz * sd }
        col.resolve(p, RADIUS)
        if (col.inside(p.x, p.z)) {
          p.x = this.bike.x - lx * sd
          p.z = this.bike.z - lz * sd
          col.resolve(p, RADIUS)
        }
        this.x = p.x
        this.z = p.z
        this.y = surface.height(p.x, p.z)
        this.heading = this.bike.heading
        this.vx = this.vz = this.sp = 0
        this.avatar.root.removeFromParent()
        this.bike.root.parent!.add(this.avatar.root)
        this.state = 'walk'
        a.play('Idle', 0.2)
      }
    }

    if (this.state === 'ride' || this.state === 'dismount') {
      this.x = this.bike.x
      this.z = this.bike.z
      this.heading = this.bike.heading
      this.y = this.bike.y
    }

    a.update(dt)
    if (this.state === 'ride' || this.state === 'dismount') ridePose(a, this.bike)
    else if (this.state === 'mount' && !this.walkIn) a.mountPose(Math.min(1, this.t), this.mountSide)
    // the head turns towards where the camera looks (within reach): looking round turns Shani's head too
    let want = 0
    if (this.state === 'walk' || this.state === 'ride') {
      const d = Math.atan2(Math.sin(camYaw - this.heading), Math.cos(camYaw - this.heading))
      if (Math.abs(d) < 2.2) want = Math.max(-1, Math.min(1, d)) * (this.state === 'ride' ? 0.6 : 0.85)
    }
    this.lookYaw += (want - this.lookYaw) * Math.min(1, dt * 5)
    if (Math.abs(this.lookYaw) > 0.01) a.look(this.lookYaw)
    if (this.state === 'walk' || this.state === 'mount') {
      a.root.position.set(this.x, this.y, this.z)
      a.root.rotation.y = this.heading
    }
    this.shadow.visible = this.state === 'walk'
    this.shadow.position.set(this.x, this.y + 0.02, this.z)
  }

  private walk(dt: number, input: Input, camYaw: number, col: Collision, surface: Surface) {
    const mx = input.move.x, my = input.move.y
    const mag = Math.min(1, Math.hypot(mx, my))
    // camera-relative: forward is where the camera looks, right is screen right
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw)
    const rx = -fz, rz = fx
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx
    const dl = Math.hypot(dx, dz)
    if (dl > 0) { dx /= dl; dz /= dl }
    const top = (input.run ? RUN : WALK) * (input.touch && !input.run ? Math.max(0.35, mag) : 1)
    const want = mag > 0.08 ? top : 0
    // speed eases, direction follows the stick at once, so reversing doesn't stop first
    this.sp += (want - this.sp) * Math.min(1, dt * (want > this.sp ? 8 : 10))
    if (dl > 0) { this.vx = dx * this.sp; this.vz = dz * this.sp }
    else { const v = Math.hypot(this.vx, this.vz) || 1; this.vx *= this.sp / v; this.vz *= this.sp / v }
    this.x += this.vx * dt
    this.z += this.vz * dt
    const p = { x: this.x, z: this.z }
    col.resolve(p, RADIUS)
    // the parked bike is in the way too
    const bx = p.x - this.bike.x, bz = p.z - this.bike.z
    const bd = Math.hypot(bx, bz)
    const sd = this.bike.side
    if (bd < sd && bd > 1e-4) { p.x = this.bike.x + (bx / bd) * sd; p.z = this.bike.z + (bz / bd) * sd }
    this.x = p.x
    this.z = p.z
    this.y += (surface.height(this.x, this.z) - this.y) * Math.min(1, dt * 16)
    const sp = Math.hypot(this.vx, this.vz)
    if (sp > 0.2) {
      let d = Math.atan2(this.vx, this.vz) - this.heading
      d = Math.atan2(Math.sin(d), Math.cos(d))
      this.heading += d * Math.min(1, dt * 16)
    }
    const a = this.avatar
    if (sp < 0.15) a.play('Idle', 0.25)
    else if (sp < 2.6) {
      a.play('Walk', 0.2)
      a.setTimeScale(sp / WALK_CLIP)
    } else {
      a.play('Run', 0.2)
      a.setTimeScale(sp / RUN_CLIP)
    }
  }
}
