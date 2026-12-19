import * as THREE from 'three'
import { along, type Roads } from './roads'
import { Avatar, type CharacterAsset } from '../actors/character'
import { blobShadow } from '../actors/bike'
import type { Stall, StallKind } from '../world/street'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'
import { nightCharacter } from '../world/material'

// Street people (plan section 4): about 20 near the player, walking the footpaths, stopping at stalls, jumping
// out of the way of fast bikes; vendors stand at their carts and call out as you pass. Low-poly crowd models
// (one draw each); the nearest are animated every frame, farther ones every 2nd or 3rd, unseen ones not at all.

const WALKERS = 16
const VENDORS = 5
const WOMAN = 4 // crowd5 is the only woman; vendors are men (the recorded stall calls are men's voices)
const NEAR = 80 // walkers live within this of the player
const FAR = 110
const SEE = 95 // drawn up to here
const FULL = 8 // animated every frame

export const CALLS: Record<StallKind, [string, string][]> = {
  fruit: [['Kele le lo, taaza kele!', 'Bananas! Fresh bananas!'], ['Amrood, kinnu, sasta laga diya!', 'Guavas, oranges, cheap today!']],
  corn: [['Garam garam bhutta!', 'Hot roasted corn!'], ['Bhutta, nimbu masala wala!', 'Corn with lemon and spice!']],
  chai: [['Chai pee lo, thakan utaro!', 'Have some chai, rest a bit!'], ['Doodh patti, garam garam!', 'Milky tea, piping hot!']],
  phone: [['Cover, charger, sab milega!', 'Covers, chargers, everything!'], ['Screen guard lagwa lo!', 'Get a screen guard!']],
}

type Mode = 'walk' | 'stop' | 'flee' | 'down' | 'vendor' | 'held'

export class Person {
  avatar: Avatar
  x = 0
  z = 0
  h = 0
  mode: Mode = 'walk'
  alive = false
  line = 0
  s = 0
  dir = 1
  off = 0.5
  speed = 1.3
  t = 0 // time left in the current stop, run or fall
  stall: Stall | null = null
  callT = 0
  dodge = true // jumps out of the way of fast bikes (some are looking at their phones)
  frame = 0
  seen = false
  lookYaw = 0 // the head's turn towards Shani (radians, to the left positive)
  private clip = ''
  female = false
  constructor(asset: CharacterAsset) {
    this.avatar = new Avatar(asset, 1.6 + Math.random() * 0.18)
    this.avatar.root.visible = false
  }
  play(name: string, fade = 0.25, scale = 1) {
    if (name !== this.clip || scale !== 1) this.avatar.play(name, fade, scale)
    this.clip = name
  }
}

export interface Rider {
  x: number
  z: number
  speed: number
  heading: number
}

const _p = { x: 0, z: 0, dx: 0, dz: 0 }
const _v = new THREE.Vector3()
const _s = new THREE.Sphere(new THREE.Vector3(), 1.1)
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _one = new THREE.Vector3(1, 1, 1)

export class People {
  group = new THREE.Group()
  list: Person[] = []
  onHit: ((p: Person) => void) | null = null
  onCall: ((p: Person, line: [string, string]) => void) | null = null
  private shadows: THREE.InstancedMesh
  private frustum = new THREE.Frustum()
  private roads: Roads
  private stalls: Stall[]
  private col: Collision
  private surface: Surface
  private lastCall = 0
  private nearLines: number[] = [] // footpath lines passing near the player (refreshed every second)
  private nearT = 0

  constructor(roads: Roads, stalls: Stall[], col: Collision, surface: Surface) {
    this.roads = roads
    this.stalls = stalls
    this.col = col
    this.surface = surface
    const blob = blobShadow(1, 1)
    this.shadows = new THREE.InstancedMesh(blob.geometry, blob.material, WALKERS + VENDORS)
    this.shadows.frustumCulled = false
    this.shadows.count = 0
    this.shadows.renderOrder = 1
    this.group.add(this.shadows)
  }

  // The crowd models, shared with the traffic riders. Their glTF material is swapped for a plainer one:
  // a crowd covers a lot of the screen and the full physical shading isn't worth its cost at street distance.
  addAssets(assets: CharacterAsset[]) {
    if (this.list.length || !assets.length || !this.roads.walks.length) return
    for (const a of assets) {
      a.scene.traverse((o) => {
        const m = o as THREE.Mesh
        const src = m.material as THREE.MeshStandardMaterial
        if (!m.isMesh || !src.isMeshStandardMaterial) return
        m.material = new THREE.MeshLambertMaterial({ map: src.map, color: src.color, alphaTest: 0.5, side: THREE.DoubleSide })
        nightCharacter(m.material as THREE.Material)
        src.dispose()
      })
    }
    for (let i = 0; i < WALKERS + VENDORS; i++) {
      let k = (i * 3) % assets.length
      if (i >= WALKERS && k === WOMAN) k = (k + 1) % assets.length
      const p = new Person(assets[k])
      p.female = k === WOMAN
      this.list.push(p)
      this.group.add(p.avatar.root)
    }
  }

  private spawnWalker(p: Person, px: number, pz: number, cam: THREE.Vector3, any: boolean) {
    const walks = this.roads.walks
    if (!this.nearLines.length) return
    for (let tries = 0; tries < 10; tries++) {
      const i = this.nearLines[Math.floor(Math.random() * this.nearLines.length)]
      const w = walks[i]
      const s = Math.random() * w.len
      along(w.pts, s, _p)
      const d = Math.hypot(_p.x - px, _p.z - pz)
      if (d > NEAR || d < (any ? 6 : 18)) continue
      if (!any && d < SEE && this.frustum.containsPoint(_v.set(_p.x, 1, _p.z)) && this.col.ray(cam.x, cam.z, _p.x, _p.z) >= 1) continue
      p.line = i
      p.s = s
      p.dir = Math.random() < 0.5 ? 1 : -1
      p.off = 0.25 + Math.random() * 0.6
      p.speed = 1.15 + Math.random() * 0.4
      p.dodge = Math.random() < 0.75
      p.mode = 'walk'
      p.alive = true
      p.stall = null
      this.place(p)
      p.play('Walk', 0, p.speed / 1.3)
      return
    }
  }

  // Position on the footpath line (kept to its left side of the walking direction), pushed out of walls.
  private place(p: Person) {
    const w = this.roads.walks[p.line]
    along(w.pts, p.s, _p)
    const dx = _p.dx * p.dir, dz = _p.dz * p.dir
    const pos = { x: _p.x + dz * p.off, z: _p.z - dx * p.off }
    this.col.resolve(pos, 0.3)
    p.x = pos.x
    p.z = pos.z
    return Math.atan2(dx, dz)
  }

  update(dt: number, player: Rider, camera: THREE.Camera, riding: boolean) {
    if (!this.list.length) return
    this.frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cam = camera.position
    this.lastCall -= dt
    this.nearT -= dt
    if (this.nearT <= 0) {
      this.nearT = 1
      this.nearLines.length = 0
      this.roads.walks.forEach((w, i) => {
        for (let k = 0; k < w.pts.length; k += 2) {
          if (Math.abs(w.pts[k] - player.x) < NEAR && Math.abs(w.pts[k + 1] - player.z) < NEAR) {
            this.nearLines.push(i)
            break
          }
        }
      })
    }
    // vendors: the stalls nearest the player get one each
    const vendors = this.list.slice(WALKERS)
    for (const v of vendors) if (v.stall && Math.hypot(v.stall.x - player.x, v.stall.z - player.z) > FAR) { v.alive = false; v.stall = null }
    const taken = new Set(vendors.map((v) => v.stall))
    const free = vendors.filter((v) => !v.stall)
    if (free.length) {
      const near = this.stalls.filter((s) => !taken.has(s) && Math.hypot(s.x - player.x, s.z - player.z) < NEAR).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))
      for (const v of free) {
        const s = near.shift()
        if (!s) break
        Object.assign(v, { stall: s, x: s.x, z: s.z, h: s.h, mode: 'vendor', alive: true, callT: 0 })
        v.play(Math.random() < 0.5 ? 'Idle' : 'Idle_Neutral', 0)
      }
    }

    const any = !this.list.slice(0, WALKERS).some((p) => p.alive) // the first fill may use the whole area
    let full = 0
    const order = this.list.filter((p) => p.alive).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))
    for (const p of this.list.slice(0, WALKERS)) {
      if (!p.alive) this.spawnWalker(p, player.x, player.z, cam, any)
    }
    let shadows = 0
    for (const p of order) {
      const d = Math.hypot(p.x - player.x, p.z - player.z)
      if (p.mode !== 'vendor' && p.mode !== 'held' && d > FAR) {
        p.alive = false
        p.avatar.root.visible = false
        continue
      }
      this.think(p, dt, player, riding, d)
      const y = this.surface.height(p.x, p.z)
      _s.center.set(p.x, y + 0.9, p.z)
      p.seen = d < SEE && this.frustum.intersectsSphere(_s)
      p.avatar.root.visible = p.seen
      if (!p.seen) continue
      p.avatar.root.position.set(p.x, y, p.z)
      p.avatar.root.rotation.y = p.h
      // the nearest few every frame, the rest every 2nd or 3rd
      p.frame++
      const every = full < FULL ? 1 : d < 45 ? 2 : 3
      if (every === 1) full++
      if (p.frame % every === 0) {
        p.avatar.update(dt * every)
        // a glance at Shani as he comes by: the head turns to him when he is close and in front or beside
        let want = 0
        if (d < 7 && (p.mode === 'walk' || p.mode === 'stop' || p.mode === 'vendor')) {
          const a = Math.atan2(player.x - p.x, player.z - p.z) - p.h
          const yaw = Math.atan2(Math.sin(a), Math.cos(a))
          if (Math.abs(yaw) < 1.7) want = Math.max(-1.1, Math.min(1.1, yaw))
        }
        p.lookYaw += (want - p.lookYaw) * Math.min(1, dt * every * 4)
        if (Math.abs(p.lookYaw) > 0.01) p.avatar.look(p.lookYaw)
      }
      _m.compose(_v.set(p.x, y + 0.03, p.z), _q.identity(), _one).scale(_v.set(0.7, 1, 0.7))
      this.shadows.setMatrixAt(shadows++, _m)
    }
    this.shadows.count = shadows
    this.shadows.instanceMatrix.needsUpdate = true
  }

  private think(p: Person, dt: number, r: Rider, riding: boolean, d: number) {
    const fast = riding && Math.abs(r.speed) > 6
    // hit by the player's bike: down, then up again
    if (riding && Math.abs(r.speed) > 3 && d < 0.75 && p.mode !== 'down') {
      p.mode = 'down'
      p.t = 3.2
      p.h = r.heading + Math.PI
      p.play('Death', 0.1)
      this.onHit?.(p)
      return
    }
    if (p.mode === 'down') {
      p.t -= dt
      if (p.t < 0.8) p.play('Idle', 0.8)
      if (p.t <= 0) p.mode = p.stall ? 'vendor' : 'walk'
      if (p.t <= 0 && p.mode === 'walk') p.play('Walk', 0.3, p.speed / 1.3)
      return
    }
    if (p.mode === 'held') return // the snatch victim: the snatch code drives them
    // a fast bike coming at them: jump out of its way
    if (fast && p.dodge && d < 10 && p.mode !== 'flee') {
      const fx = Math.sin(r.heading), fz = Math.cos(r.heading)
      const rx = p.x - r.x, rz = p.z - r.z
      const ahead = rx * fx + rz * fz, side = rx * fz - rz * fx
      if (ahead > 0 && Math.abs(side) < 2.2) {
        p.mode = 'flee'
        p.t = 1.4
        const away = side >= 0 ? 1 : -1
        p.h = Math.atan2(fz * away + fx * 0.4, -fx * away + fz * 0.4)
        p.play('Run', 0.12)
      }
    }
    if (p.mode === 'flee') {
      p.t -= dt
      const pos = { x: p.x + Math.sin(p.h) * 4.2 * dt, z: p.z + Math.cos(p.h) * 4.2 * dt }
      this.col.resolve(pos, 0.3)
      p.x = pos.x
      p.z = pos.z
      if (p.t <= 0) {
        if (p.stall) {
          Object.assign(p, { x: p.stall.x, z: p.stall.z, h: p.stall.h, mode: 'vendor' })
          p.play('Idle', 0.4)
        } else {
          // back onto the footpath line, nearest point
          p.mode = 'walk'
          p.play('Walk', 0.3, p.speed / 1.3)
        }
      }
      return
    }
    if (p.mode === 'vendor') {
      // call out when the player comes by; one voice at a time
      p.callT -= dt
      const want = Math.atan2(r.x - p.x, r.z - p.z)
      if (d < 9) {
        let dh = want - p.h
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        if (Math.abs(dh) < 1.8) p.h += dh * Math.min(1, dt * 2)
        if (p.callT <= 0 && this.lastCall <= 0) {
          const lines = CALLS[p.stall!.kind]
          this.onCall?.(p, lines[Math.floor(Math.random() * lines.length)])
          p.play('Wave', 0.2)
          p.callT = 14
          this.lastCall = 3
        }
      } else {
        let dh = p.stall!.h - p.h
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        p.h += dh * Math.min(1, dt)
        if (p.callT < 11) p.play('Idle', 0.5)
      }
      return
    }
    if (p.mode === 'stop') {
      p.t -= dt
      if (p.t <= 0) {
        p.mode = 'walk'
        p.play('Walk', 0.3, p.speed / 1.3)
      }
      return
    }
    // walking: keep a step behind anyone ahead going the same way
    let speed = p.speed
    const fx = Math.sin(p.h), fz = Math.cos(p.h)
    for (const o of this.list) {
      if (o === p || !o.alive) continue
      const rx = o.x - p.x, rz = o.z - p.z
      const a = rx * fx + rz * fz
      if (a > 0 && a < 1.2 && Math.abs(rx * fz - rz * fx) < 0.5) speed = Math.min(speed, (a - 0.6) * 2)
    }
    if (speed < p.speed * 0.4) speed = 0
    const w = this.roads.walks[p.line]
    p.s += speed * p.dir * dt
    if (p.s < 0 || p.s > w.len) {
      // the end of this stretch of footpath: carry on along a connected one, or turn back
      const end = p.s > w.len ? 1 : 0
      const next = w.next[end]
      if (next.length && Math.random() < 0.85) {
        const k = next[Math.floor(Math.random() * next.length)]
        p.line = k >> 1
        const n = this.roads.walks[p.line]
        p.s = k & 1 ? n.len - 0.1 : 0.1
        p.dir = k & 1 ? -1 : 1
      } else {
        p.dir = -p.dir
        p.s = Math.max(0, Math.min(w.len, p.s))
      }
    }
    const want = this.place(p)
    let dh = want - p.h
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    p.h += dh * Math.min(1, dt * 6)
    // now and then stop at a stall for a look
    if (Math.random() < dt * 0.5) {
      for (const s of this.stalls) {
        if (Math.hypot(s.x - p.x, s.z - p.z) < 2.2) {
          p.mode = 'stop'
          p.t = 4 + Math.random() * 6
          p.h = s.h + Math.PI
          p.play(Math.random() < 0.5 ? 'Idle' : 'Idle_Neutral', 0.4)
          break
        }
      }
    }
  }

  // Keeps people out of the player's way on foot.
  push(x: number, z: number, r: number) {
    for (const p of this.list) {
      if (!p.alive || p.mode === 'down') continue
      const dx = p.x - x, dz = p.z - z
      const d = Math.hypot(dx, dz)
      if (d < r + 0.3 && d > 1e-3) {
        p.x = x + (dx / d) * (r + 0.3)
        p.z = z + (dz / d) * (r + 0.3)
      }
    }
  }

  // Walkers the traffic should stop for.
  obstacles(out: { x: number; z: number; r: number }[]) {
    out.length = 0
    for (const p of this.list) if (p.alive) out.push({ x: p.x, z: p.z, r: 0.35 })
    return out
  }

  // A walker on screen at a good distance, for the snatching event.
  pickVictim(px: number, pz: number) {
    let best: Person | null = null, bd = Infinity
    for (const p of this.list.slice(0, WALKERS)) {
      if (!p.alive || !p.seen || p.mode !== 'walk') continue
      const d = Math.hypot(p.x - px, p.z - pz)
      if (d > 14 && d < 40 && Math.abs(d - 25) < bd) {
        bd = Math.abs(d - 25)
        best = p
      }
    }
    return best
  }

  release(p: Person) {
    if (p.mode === 'held') {
      p.mode = 'walk'
      p.play('Walk', 0.3, p.speed / 1.3)
    }
  }
}
