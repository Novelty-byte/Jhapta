import * as THREE from 'three'
import { Avatar, type CharacterAsset } from '../actors/character'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Guards for the stealth missions (plan section 3: missions 4, 5 and 6). Each walks a path, stops at the ends to
// look around, and sees along a cone drawn on the ground (cut short by walls). Inside the cone and in plain
// view, the alert fills, faster up close and when you run; when it's full, you're spotted.
const RAYS = 18
const WALK_SPEED = 1.25

export interface Seen {
  x: number
  z: number
  running: boolean
  riding: boolean
}

export class Guard {
  avatar: Avatar
  x: number
  z: number
  heading: number
  alert = 0
  private path: [number, number][]
  private leg = 1
  private dir = 1
  private wait = 0
  private look = 0
  private range: number
  private half: number
  private cone: THREE.Mesh
  private pos: THREE.BufferAttribute
  private mat: THREE.MeshBasicMaterial
  private bar: THREE.Sprite

  constructor(asset: CharacterAsset, path: [number, number][], parent: THREE.Object3D, range = 11, half = 0.6) {
    this.path = path
    this.range = range
    this.half = half
    this.avatar = new Avatar(asset, 1.78)
    ;[this.x, this.z] = path[0]
    const nx = path[Math.min(1, path.length - 1)]
    this.heading = Math.atan2(nx[0] - this.x, nx[1] - this.z) || 0
    if (path.length < 2) this.leg = 0
    this.avatar.play(path.length > 1 ? 'Walk' : 'Idle', 0)
    const geo = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 3), 3)
    geo.setAttribute('position', this.pos)
    const idx: number[] = []
    for (let i = 0; i < RAYS; i++) idx.push(0, i + 2, i + 1)
    geo.setIndex(idx)
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.22, depthWrite: false, fog: false, side: THREE.DoubleSide })
    this.cone = new THREE.Mesh(geo, this.mat)
    this.cone.frustumCulled = false
    this.cone.renderOrder = 2
    // the alert meter over the guard's head
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    const g = c.getContext('2d')!
    g.fillStyle = '#ffcf3a'
    g.font = '900 56px system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText('!', 32, 54)
    this.bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false }))
    this.bar.scale.setScalar(0.6)
    this.bar.visible = false
    parent.add(this.avatar.root, this.cone, this.bar)
  }

  // Returns true when the guard has seen enough: spotted.
  update(dt: number, p: Seen, col: Collision, surface: Surface) {
    const a = this.avatar
    // suspicious: stop and turn to the noise
    const dx = p.x - this.x, dz = p.z - this.z
    const d = Math.hypot(dx, dz)
    if (this.alert > 0.35) {
      let dh = Math.atan2(dx, dz) - this.heading
      dh = Math.atan2(Math.sin(dh), Math.cos(dh))
      this.heading += dh * Math.min(1, dt * 2.5)
      this.look *= 1 - Math.min(1, dt * 4)
      a.play('Idle', 0.3)
    } else if (this.wait > 0) {
      this.wait -= dt
      this.look = Math.sin((2.4 - this.wait) * 1.6) * 0.9 // looking around
      a.play('Idle', 0.3)
    } else if (this.path.length > 1) {
      const [tx, tz] = this.path[this.leg]
      const ex = tx - this.x, ez = tz - this.z
      const el = Math.hypot(ex, ez)
      if (el < 0.4) {
        if (this.leg + this.dir < 0 || this.leg + this.dir >= this.path.length) {
          this.dir = -this.dir
          this.wait = 2.4
        }
        this.leg += this.dir
      } else {
        let dh = Math.atan2(ex, ez) - this.heading
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        this.heading += dh * Math.min(1, dt * 5)
        this.x += (ex / el) * WALK_SPEED * dt
        this.z += (ez / el) * WALK_SPEED * dt
        this.look *= 1 - Math.min(1, dt * 3)
        a.play('Walk', 0.3)
      }
    } else {
      this.look = Math.sin(performance.now() * 0.0004) * 0.8 // standing watch, looking side to side
    }
    a.update(dt)
    a.root.position.set(this.x, surface.height(this.x, this.z), this.z)
    a.root.rotation.y = this.heading
    a.look(this.look * 0.6, 0)

    // the cone, cut short by walls
    const face = this.heading + this.look
    const y = surface.height(this.x, this.z) + 0.06
    this.pos.setXYZ(0, this.x, y, this.z)
    for (let i = 0; i <= RAYS; i++) {
      const ang = face - this.half + (2 * this.half * i) / RAYS
      const ex = this.x + Math.sin(ang) * this.range, ez = this.z + Math.cos(ang) * this.range
      const f = col.ray(this.x, this.z, ex, ez)
      this.pos.setXYZ(i + 1, this.x + (ex - this.x) * f, y, this.z + (ez - this.z) * f)
    }
    this.pos.needsUpdate = true
    this.cone.geometry.computeBoundingSphere()

    // seeing the player
    let dh = Math.atan2(dx, dz) - face
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    const reach = this.range * (p.running || p.riding ? 1.35 : 1)
    const inCone = d < reach && (Math.abs(dh) < this.half || d < 1.6) && col.ray(this.x, this.z, p.x, p.z) >= 1
    if (inCone) this.alert += dt * (0.9 + 2.6 * (1 - d / reach)) * (p.running || p.riding ? 1.6 : 1)
    else this.alert = Math.max(0, this.alert - dt * 0.35)
    this.mat.color.setRGB(1, 0.82 * (1 - this.alert), 0.29 * (1 - this.alert))
    this.mat.opacity = 0.2 + 0.2 * this.alert
    this.bar.visible = this.alert > 0.15
    this.bar.position.set(this.x, y + 2.35, this.z)
    this.bar.material.opacity = Math.min(1, this.alert * 1.5)
    return this.alert >= 1
  }

  remove() {
    this.avatar.root.removeFromParent()
    this.cone.removeFromParent()
    this.bar.removeFromParent()
  }
}
