import * as THREE from 'three'
import { Avatar, type CharacterAsset, type Expression } from '../actors/character'
import { readTime, type Captions, type Line } from '../ui/captions'
import { getSet, phoneMesh, type SetName } from './sets'

// Story scenes (plan sections 4 and 13): a list of beats, each a camera move on one of the sets, one typed
// caption, and changes to the people in it. Letterbox bars, tap / click / Space to hurry a line, Skip to end it.
export type V3 = [number, number, number]
export type Cast = 'shani' | 'seth' | 'abbu'

export interface Actor {
  who: Cast
  set: SetName
  at: V3
  heading: number
  clip?: string
  sit?: 'lap' | 'table'
  lie?: boolean // on his back, head towards -z
  face?: Expression | Record<string, number>
  look?: [number, number] // head yaw, pitch
  phone?: boolean // phone held to the right ear
}

export interface Beat {
  set: SetName
  cam: V3
  look: V3
  camTo?: V3
  lookTo?: V3
  fov?: number
  line: Line
  talk?: Cast
  act?: Partial<Record<Cast, Partial<Actor>>>
}

export interface StoryScene {
  id: string
  actors: Actor[]
  beats: Beat[]
}

const ease = (k: number) => k * k * (3 - 2 * k)
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _h = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _c = new THREE.Vector3()
// The phone at the right ear, in the head's frame (the root's axes when the head is straight; origin at the head
// bone, right = -x, forward = +z), placed on Shani's measured head: the screen on the ear, the top leaning back,
// the bottom turned in towards the mouth.
const TILT = 0.75
const YAW = 0.25
const PHONE_AT = new THREE.Vector3(-0.088, 0, 0.035)
const PHONE_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), YAW).multiply(
  new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT)),
  )),
)
// The hand, in the phone's frame (x across, y out of the screen, z up it): the middle knuckle on its back low
// down, the fingers up it, the thumb across it towards the back of the head (a right hand cupped on the ear).
const KNUCKLE = new THREE.Vector3(0, -0.024, -0.045)
const ALONG = new THREE.Vector3(0, 0, 1)
const THUMB = new THREE.Vector3(-1, 0, 0)

interface Live {
  def: Actor
  a: Avatar
  phone: THREE.Object3D
  k: THREE.Quaternion // head bone frame -> root axes, taken in the rest pose
}

export class ScenePlayer {
  active: THREE.Scene | null = null
  private camera: THREE.PerspectiveCamera
  private captions: Captions
  private live = new Map<Cast, Live>()
  private beat: Beat | null = null
  private t = 0
  private dur = 1
  private skipped = false
  private el: HTMLElement

  constructor(camera: THREE.PerspectiveCamera, captions: Captions) {
    this.camera = camera
    this.captions = captions
    this.el = document.createElement('div')
    this.el.id = 'letterbox'
    this.el.hidden = true
    this.el.innerHTML = '<div class="bar top"></div><div class="bar bottom"></div><button type="button" class="skip">Skip ›</button>'
    document.body.append(this.el)
    this.el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).classList.contains('skip')) return
      this.captions.advance()
    })
    this.el.querySelector('.skip')!.addEventListener('click', () => this.skip())
    addEventListener('keydown', (e) => {
      if (!this.active) return
      if (e.code === 'Space' || e.code === 'Enter') this.captions.advance()
      if (e.code === 'Escape') this.skip()
    })
  }

  get playing() {
    return this.active !== null
  }

  async play(scene: StoryScene, assets: Partial<Record<Cast, CharacterAsset>>) {
    this.skipped = false
    for (const def of scene.actors) {
      const asset = assets[def.who]
      if (!asset) continue
      const a = new Avatar(asset, def.who === 'abbu' ? 1.68 : def.who === 'seth' ? 1.72 : 1.74)
      const phone = phoneMesh(0x6aa8ff)
      phone.visible = false
      const k = new THREE.Quaternion()
      const head = a.bone('head')
      if (head) head.getWorldQuaternion(k).invert().multiply(a.root.getWorldQuaternion(_q))
      const l: Live = { def: { ...def }, a, phone, k }
      this.live.set(def.who, l)
      this.apply(l, {})
    }
    this.el.hidden = false
    requestAnimationFrame(() => this.el.classList.add('on'))
    this.captions.cinema(true)
    for (const b of scene.beats) {
      if (this.skipped) break
      this.active = getSet(b.set)
      for (const [who, ch] of Object.entries(b.act ?? {})) {
        const l = this.live.get(who as Cast)
        if (l) this.apply(l, ch)
      }
      this.beat = b
      this.t = 0
      this.dur = readTime(b.line)
      const talker = b.talk ? this.live.get(b.talk)?.a : undefined
      this.captions.onType = (on) => talker?.talk(on)
      this.update(0)
      await this.captions.show(b.line)
      talker?.talk(false)
    }
    this.captions.onType = null
    this.captions.clear()
    this.captions.cinema(false)
    this.el.classList.remove('on')
    this.el.hidden = true
    for (const l of this.live.values()) {
      l.a.root.removeFromParent()
      l.phone.removeFromParent()
    }
    this.live.clear()
    this.active = null
    this.beat = null
    this.camera.fov = 58
    this.camera.updateProjectionMatrix()
  }

  skip() {
    this.skipped = true
    this.captions.clear()
  }

  private apply(l: Live, ch: Partial<Actor>) {
    Object.assign(l.def, ch)
    const d = l.def
    const a = l.a
    getSet(d.set).add(a.root, l.phone)
    a.root.position.set(...d.at)
    if (d.sit) a.root.position.y += 0.08 - a.hipsHeight
    a.root.rotation.set(d.lie ? -Math.PI / 2 : 0, d.heading, 0, 'YXZ')
    a.play(d.clip ?? 'Idle', Object.keys(ch).length ? 0.3 : 0)
    a.expression(d.face ?? 'neutral')
    l.phone.visible = !!d.phone
  }

  update(dt: number) {
    const b = this.beat
    if (!b) return
    this.t += dt
    const k = ease(Math.min(1, this.t / Math.max(1, this.dur)))
    _a.set(...b.cam)
    if (b.camTo) _a.lerp(_b.set(...b.camTo), k)
    this.camera.position.copy(_a)
    _a.set(...b.look)
    if (b.lookTo) _a.lerp(_b.set(...b.lookTo), k)
    this.camera.lookAt(_a)
    const fov = b.fov ?? 40
    if (this.camera.fov !== fov) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    for (const l of this.live.values()) {
      const a = l.a
      a.update(dt)
      if (l.def.sit) a.sit(l.def.sit)
      if (l.def.look) a.look(...l.def.look)
      if (l.def.phone) {
        // phone flat on the right ear, screen to the head; the hand round its back, fingers up it, thumb forward
        const head = a.bone('head')
        if (head) {
          head.getWorldPosition(_h)
          head.getWorldQuaternion(_q).multiply(l.k)
          l.phone.position.copy(PHONE_AT).applyQuaternion(_q).add(_h)
          const pq = l.phone.quaternion.copy(_q).multiply(PHONE_Q)
          _a.copy(KNUCKLE).applyQuaternion(pq).add(l.phone.position)
          a.gripBar('R', _a, _b.copy(ALONG).applyQuaternion(pq), _c.copy(THUMB).applyQuaternion(pq), 0.1)
        }
      }
    }
  }
}
