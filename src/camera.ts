import * as THREE from 'three'
import type { Collision } from './world/collision'

// Third-person follow camera: swings in behind the heading when moving, can be dragged round,
// widens a little with speed, and is pulled in rather than passing through walls.
export class FollowCam {
  yaw = 0
  shake = 0 // a jolt (0..1) that dies away
  private pos = new THREE.Vector3()
  private look = new THREE.Vector3()
  private dist = 4.2
  private started = false

  private camera: THREE.PerspectiveCamera
  col: Collision // swapped when the level changes

  constructor(camera: THREE.PerspectiveCamera, col: Collision) {
    this.camera = camera
    this.col = col
  }

  // heading: the direction the player or bike faces; speed in m/s; lookPx: drag this frame.
  update(dt: number, target: THREE.Vector3, heading: number, speed: number, riding: boolean, lookPx: number, sinceLook: number) {
    this.yaw -= lookPx * 0.006
    const moving = Math.abs(speed) > 0.6
    if (moving && sinceLook > 1500) {
      // ease in behind the direction of travel (faster on the bike)
      let d = heading - this.yaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      if (!riding && Math.abs(d) > 1) d = 0
      this.yaw += d * Math.min(1, dt * (riding ? 2.6 : 1.4) * Math.min(1, Math.abs(speed) / 3))
    }
    const wantDist = riding ? 4.6 + Math.min(1.6, Math.abs(speed) * 0.09) : 3.6
    const height = riding ? 1.75 : 1.55
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw)
    const head = this.look.set(target.x, target.y + (riding ? 1.35 : 1.45), target.z)
    let dist = wantDist
    // keep the camera out of walls: shorten the boom to the first wall behind the player
    const t = this.col.ray(head.x, head.z, head.x - fx * (dist + 0.4), head.z - fz * (dist + 0.4))
    if (t < 1) dist = Math.max(0.9, t * (dist + 0.4) - 0.4)
    this.dist += (dist - this.dist) * Math.min(1, dt * (dist < this.dist ? 14 : 3))
    const want = new THREE.Vector3(head.x - fx * this.dist, target.y + height + (this.dist < 2 ? 0.25 : 0), head.z - fz * this.dist)
    if (!this.started) {
      this.pos.copy(want)
      this.started = true
    }
    this.pos.lerp(want, 1 - Math.exp(-dt * 10))
    this.camera.position.copy(this.pos)
    this.camera.lookAt(head)
    if (this.shake > 0) {
      const k = this.shake * this.shake * 0.05
      this.camera.rotateX((Math.random() - 0.5) * k)
      this.camera.rotateY((Math.random() - 0.5) * k)
      this.shake = Math.max(0, this.shake - dt * 2.5)
    }
    const fov = 58 + Math.min(8, Math.max(0, Math.abs(speed) - 4) * 0.55) * (riding ? 1 : 0)
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3)
      this.camera.updateProjectionMatrix()
    }
  }
}
