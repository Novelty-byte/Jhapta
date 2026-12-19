import * as THREE from 'three'
import { Avatar, type CharacterAsset } from '../actors/character'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'

// Guards for the stealth missions (plan section 3: missions 4, 5 and 6). Each walks a path, stops at the ends to
// look around, and sees along a cone drawn on the ground (cut short by walls). Inside the cone and in plain
// view, the alert fills, faster up close and when you run; when it's full, you're spotted.
// The cone reads as torchlight: bright by the guard and fading out, with a solid line round its edge so where his
// sight ends is plain. It warms from torch white to orange to red as the alert fills, and its edge pulses while he
// can see you. At night he carries a torch whose beam points where he looks; a badge over his head fills up.
const RAYS = 18
const WALK_SPEED = 1.25
const EDGE = 0.09 // the width of the line round the cone, in metres
const CALM = new THREE.Color(1, 0.86, 0.5)
const WARM = new THREE.Color(1, 0.45, 0.08)
const HOT = new THREE.Color(1, 0.1, 0.04)
const _c = new THREE.Color()
const _v = new THREE.Vector3()
const _t = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _m = new THREE.Matrix4()

// torch white -> orange -> red as the alert goes 0 -> 1
function alertColor(alert: number, out: THREE.Color) {
  return alert < 0.5 ? out.copy(CALM).lerp(WARM, alert * 2) : out.copy(WARM).lerp(HOT, (alert - 0.5) * 2)
}

// The torch's beam: an open cone from the lens, brightest by the torch and down its middle as seen from here.
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1, 0.9, 0.62) } },
    vertexShader: /* glsl */ `
      varying float vNear;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNear = uv.y;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vNear;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float face = abs(dot(normalize(vN), normalize(vV)));
        float a = 0.32 * (0.15 + 0.85 * vNear * vNear) * face;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
}
// apex at the origin, opening along +z to radius 1 at z = 1 (uv.y = 1 at the apex)
const BEAM = new THREE.ConeGeometry(1, 1, 18, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2)
const TORCH = new THREE.CylinderGeometry(0.022, 0.018, 0.2, 8).rotateX(Math.PI / 2)
const LENS = new THREE.CircleGeometry(0.024, 10).translate(0, 0, 0.101)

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
  private edge: THREE.Mesh
  private edgePos: THREE.BufferAttribute
  private edgeMat: THREE.MeshBasicMaterial
  private bar: THREE.Sprite
  private badge: CanvasRenderingContext2D
  private badgeTex: THREE.CanvasTexture
  private shown = -1
  private torch: THREE.Group | null = null
  private beam: THREE.Mesh | null = null
  private time = 0

  constructor(asset: CharacterAsset, path: [number, number][], parent: THREE.Object3D, range = 11, half = 0.6, torch = false) {
    this.path = path
    this.range = range
    this.half = half
    this.avatar = new Avatar(asset, 1.78)
    ;[this.x, this.z] = path[0]
    const nx = path[Math.min(1, path.length - 1)]
    this.heading = Math.atan2(nx[0] - this.x, nx[1] - this.z) || 0
    if (path.length < 2) this.leg = 0
    this.avatar.play(path.length > 1 ? 'Walk' : 'Idle', 0)
    // the light on the ground: a fan, bright at the guard and fading to a third at the far end (added on, like light)
    const geo = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 3), 3)
    geo.setAttribute('position', this.pos)
    const col = new Float32Array((RAYS + 2) * 4).fill(1)
    for (let i = 1; i < RAYS + 2; i++) col[i * 4 + 3] = 0.32
    col[3] = 0.95
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4))
    const idx: number[] = []
    for (let i = 0; i < RAYS; i++) idx.push(0, i + 2, i + 1)
    geo.setIndex(idx)
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    this.cone = new THREE.Mesh(geo, this.mat)
    this.cone.frustumCulled = false
    this.cone.renderOrder = 2
    // the line round it: one flat quad along each side of the outline (guard, the far edge, back to the guard)
    const eg = new THREE.BufferGeometry()
    this.edgePos = new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 4 * 3), 3)
    eg.setAttribute('position', this.edgePos)
    const eidx: number[] = []
    for (let k = 0; k < RAYS + 2; k++) eidx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3)
    eg.setIndex(eidx)
    this.edgeMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide })
    this.edge = new THREE.Mesh(eg, this.edgeMat)
    this.edge.frustumCulled = false
    this.edge.renderOrder = 3
    // the badge over the guard's head: fills from the bottom as the alert rises
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    this.badge = c.getContext('2d')!
    this.badgeTex = new THREE.CanvasTexture(c)
    this.bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.badgeTex, depthTest: false, fog: false }))
    this.bar.scale.setScalar(0.62)
    this.bar.visible = false
    this.bar.renderOrder = 4
    parent.add(this.avatar.root, this.cone, this.edge, this.bar)
    if (torch) {
      this.torch = new THREE.Group()
      this.torch.add(new THREE.Mesh(TORCH, new THREE.MeshBasicMaterial({ color: 0x232325 })),
        new THREE.Mesh(LENS, new THREE.MeshBasicMaterial({ color: 0xfff4cf, fog: false })))
      this.beam = new THREE.Mesh(BEAM, beamMaterial())
      this.beam.frustumCulled = false
      this.beam.renderOrder = 2
      parent.add(this.torch, this.beam)
    }
  }

  private drawBadge(level: number) {
    const g = this.badge
    g.clearRect(0, 0, 64, 64)
    g.beginPath()
    g.arc(32, 32, 27, 0, Math.PI * 2)
    g.fillStyle = 'rgba(16, 12, 8, 0.78)'
    g.fill()
    g.save()
    g.clip()
    g.fillStyle = `#${alertColor(level, _c).getHexString()}`
    g.fillRect(0, 59 - 54 * level, 64, 64)
    g.restore()
    g.lineWidth = 4
    g.strokeStyle = level >= 0.75 ? '#ff3b22' : '#f3e6cf'
    g.stroke()
    g.fillStyle = '#fff8ea'
    g.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    g.lineWidth = 3
    g.font = '900 40px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.strokeText(level >= 0.5 ? '!' : '?', 32, 34)
    g.fillText(level >= 0.5 ? '!' : '?', 32, 34)
    this.badgeTex.needsUpdate = true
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
    // its outline: guard -> each point of the far edge -> guard, a strip EDGE wide along each side
    const ey = y + 0.012
    for (let k = 0; k < RAYS + 2; k++) {
      const a = k === 0 ? 0 : k, b = k === RAYS + 1 ? 0 : k + 1
      const ax = this.pos.getX(a), az = this.pos.getZ(a), bx = this.pos.getX(b), bz = this.pos.getZ(b)
      const l = Math.hypot(bx - ax, bz - az) || 1
      const nx = (-(bz - az) / l) * EDGE * 0.5, nz = ((bx - ax) / l) * EDGE * 0.5
      this.edgePos.setXYZ(k * 4, ax - nx, ey, az - nz)
      this.edgePos.setXYZ(k * 4 + 1, ax + nx, ey, az + nz)
      this.edgePos.setXYZ(k * 4 + 2, bx - nx, ey, bz - nz)
      this.edgePos.setXYZ(k * 4 + 3, bx + nx, ey, bz + nz)
    }
    this.edgePos.needsUpdate = true

    // seeing the player
    let dh = Math.atan2(dx, dz) - face
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    const reach = this.range * (p.running || p.riding ? 1.35 : 1)
    const inCone = d < reach && (Math.abs(dh) < this.half || d < 1.6) && col.ray(this.x, this.z, p.x, p.z) >= 1
    if (inCone) this.alert += dt * (0.9 + 2.6 * (1 - d / reach)) * (p.running || p.riding ? 1.6 : 1)
    else this.alert = Math.max(0, this.alert - dt * 0.35)
    this.time += dt
    alertColor(Math.min(1, this.alert), _c)
    this.mat.color.copy(_c)
    this.mat.opacity = 0.5 + 0.25 * this.alert
    this.edgeMat.color.copy(_c)
    this.edgeMat.opacity = inCone ? 0.7 + 0.3 * Math.sin(this.time * 14) : 0.85
    const level = Math.min(1, Math.round(this.alert * 20) / 20)
    if (level !== this.shown) {
      this.shown = level
      if (level > 0) this.drawBadge(level)
    }
    this.bar.visible = this.alert > 0.02
    this.bar.position.set(this.x, y + 2.3, this.z)
    this.bar.scale.setScalar(0.62 * (1 + (inCone ? 0.08 * Math.sin(this.time * 14) : 0)))
    // the torch in his hand, its beam to the middle of where he looks
    if (this.torch && this.beam) {
      const hand = a.bone('hand_r')
      if (hand) hand.getWorldPosition(_v)
      else _v.set(this.x, y + 1.0, this.z)
      _t.set(this.x + Math.sin(face) * this.range * 0.55, y, this.z + Math.cos(face) * this.range * 0.55)
      this.torch.position.copy(_v)
      this.torch.lookAt(_t)
      const len = _v.distanceTo(_t)
      this.beam.position.copy(_v)
      _m.lookAt(_t, _v, _up) // +z of the beam towards the target
      this.beam.quaternion.setFromRotationMatrix(_m)
      this.beam.scale.set(len * 0.26, len * 0.26, len)
    }
    return this.alert >= 1
  }

  remove() {
    this.avatar.root.removeFromParent()
    this.cone.removeFromParent()
    this.edge.removeFromParent()
    this.bar.removeFromParent()
    this.torch?.removeFromParent()
    this.beam?.removeFromParent()
  }
}
