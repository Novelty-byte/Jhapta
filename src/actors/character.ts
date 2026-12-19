import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { nightCharacter } from '../world/material'

// People built in Blender with MPFB (scripts/blender/character.py): MakeHuman bodies on the game_engine
// skeleton (pelvis, spine_01..03, upperarm_l, thigh_r, index_01_l ...), with the Quaternius clips retargeted
// onto them and the 52 ARKit face shape keys (browInnerUp, eyeBlinkLeft, jawOpen, mouthSmileLeft ...).
export interface CharacterAsset {
  scene: THREE.Object3D
  clips: THREE.AnimationClip[]
}

export async function loadCharacter(url: string): Promise<CharacterAsset> {
  const gltf = await new GLTFLoader().loadAsync(url)
  gltf.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material
    if (m) for (const x of Array.isArray(m) ? m : [m]) nightCharacter(x)
  })
  return { scene: gltf.scene, clips: gltf.animations }
}

// Faces for the story scenes: ARKit face unit weights. Anything not named eases back to 0.
export const EXPRESSIONS = {
  neutral: {},
  smile: { mouthSmileLeft: 0.7, mouthSmileRight: 0.7, cheekSquintLeft: 0.35, cheekSquintRight: 0.35, eyeSquintLeft: 0.15, eyeSquintRight: 0.15 },
  angry: { browDownLeft: 0.85, browDownRight: 0.85, noseSneerLeft: 0.35, noseSneerRight: 0.35, eyeSquintLeft: 0.35, eyeSquintRight: 0.35, mouthPressLeft: 0.5, mouthPressRight: 0.5, jawForward: 0.15 },
  worried: { browInnerUp: 0.85, mouthFrownLeft: 0.35, mouthFrownRight: 0.35, mouthStretchLeft: 0.2, mouthStretchRight: 0.2 },
  sad: { browInnerUp: 0.65, mouthFrownLeft: 0.6, mouthFrownRight: 0.6, eyeSquintLeft: 0.2, eyeSquintRight: 0.2, mouthLowerDownLeft: 0.15, mouthLowerDownRight: 0.15 },
  shocked: { browInnerUp: 0.75, browOuterUpLeft: 0.7, browOuterUpRight: 0.7, eyeWideLeft: 0.8, eyeWideRight: 0.8, jawOpen: 0.35, mouthFunnel: 0.15 },
  determined: { browDownLeft: 0.45, browDownRight: 0.45, mouthPressLeft: 0.55, mouthPressRight: 0.55, jawForward: 0.2, eyeSquintLeft: 0.2, eyeSquintRight: 0.2 },
} satisfies Record<string, Record<string, number>>
export type Expression = keyof typeof EXPRESSIONS

const _pq = new THREE.Quaternion()
const _aq = new THREE.Quaternion()
const _rq = new THREE.Quaternion()
const _ax = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _ab = new THREE.Vector3()
const _ac = new THREE.Vector3()
const _at = new THREE.Vector3()
const _ax0 = new THREE.Vector3()
const _ax1 = new THREE.Vector3()
const _t = new THREE.Vector3()
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const side = (s: 'L' | 'R') => (s === 'L' ? 'l' : 'r')

export class Avatar {
  root = new THREE.Group() // feet at the origin, facing +Z
  private model: THREE.Object3D
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private current: THREE.AnimationAction | null = null
  private bones = new Map<string, THREE.Bone>()
  hipsHeight = 0.95
  // bones changed by a code pose this frame, with their values from the clip: the mixer only writes
  // a bone when its animated value changes, so poses are undone before each update
  private posed = new Map<THREE.Bone, THREE.Quaternion>()
  // face: meshes with the ARKit shape keys, the weights wanted, blinking and talking
  private faces: THREE.Mesh[] = []
  private want: Record<string, number> = {}
  private blinkIn = 1.5
  private blinkT = -1
  private talking = false
  private time = 0

  constructor(asset: CharacterAsset, height = 1.74) {
    this.model = cloneSkinned(asset.scene)
    this.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        m.frustumCulled = false
        const mat = m.material as THREE.MeshStandardMaterial
        if (mat.transparent) {
          // hair cards, eyebrows, lashes and the eyes' cornea: alpha test instead of blending, so they sort
          // with the body (the glTF loader turns depth writing off for blended materials: turn it back on)
          mat.transparent = false
          mat.depthWrite = true
          mat.alphaTest = /hair|eyes/.test(mat.name) ? 0.5 : 0.3
          mat.side = THREE.DoubleSide
        }
        if (m.morphTargetDictionary && Object.keys(m.morphTargetDictionary).length) this.faces.push(m)
      }
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone)
    })
    this.root.add(this.model)
    this.root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(this.model, true)
    const s = height / Math.max(0.1, box.max.y - box.min.y)
    this.model.scale.setScalar(s)
    this.model.position.y = -box.min.y * s
    this.root.updateMatrixWorld(true)
    const hips = this.bones.get('pelvis')
    if (hips) this.hipsHeight = hips.getWorldPosition(new THREE.Vector3()).y

    this.mixer = new THREE.AnimationMixer(this.model)
    for (const clip of asset.clips) this.actions.set(clip.name, this.mixer.clipAction(clip))
    // A hidden avatar (a pooled street person out of view, Shani during a scene in the city) skips the
    // renderer's matrix update of its bones: about a thousand hidden bones were updated every frame.
    this.root.updateMatrixWorld = function (force?: boolean) {
      if (this.visible) THREE.Group.prototype.updateMatrixWorld.call(this, force)
    }
  }

  play(name: string, fade = 0.2, timeScale = 1) {
    const next = this.actions.get(name)
    if (!next) return
    next.timeScale = timeScale
    if (next === this.current) return
    next.reset().setEffectiveWeight(1).play()
    if (this.current) this.current.crossFadeTo(next, fade, false)
    this.current = next
  }

  bone(name: string) {
    return this.bones.get(name)
  }

  setTimeScale(t: number) {
    if (this.current) this.current.timeScale = t
  }

  // A named face (EXPRESSIONS) or any set of ARKit face unit weights; the face eases into it.
  expression(e: Expression | Record<string, number>) {
    this.want = typeof e === 'string' ? EXPRESSIONS[e] : e
  }

  // Moves the mouth as if speaking (for dialogue lines).
  talk(on: boolean) {
    this.talking = on
  }

  update(dt: number) {
    for (const [b, q] of this.posed) b.quaternion.copy(q)
    this.posed.clear()
    this.mixer.update(dt)
    this.updateFace(dt)
  }

  private updateFace(dt: number) {
    this.time += dt
    this.blinkIn -= dt
    if (this.blinkIn < 0) {
      this.blinkT = 0
      this.blinkIn = 2 + Math.random() * 4
    }
    let blink = 0
    if (this.blinkT >= 0) {
      this.blinkT += dt
      blink = Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI)
      if (this.blinkT > 0.16) this.blinkT = -1
    }
    const t = this.time
    const jaw = this.talking ? 0.08 + 0.22 * Math.abs(Math.sin(t * 11) * Math.sin(t * 3.7 + 1)) : 0
    const k = Math.min(1, dt * 12)
    for (const m of this.faces) {
      const inf = m.morphTargetInfluences!
      for (const [name, i] of Object.entries(m.morphTargetDictionary!)) {
        let w = (this.want as Record<string, number>)[name] ?? 0
        if (name === 'eyeBlinkLeft' || name === 'eyeBlinkRight') w = Math.max(w, blink)
        if (name === 'jawOpen') w = Math.max(w, jaw)
        if (name === 'mouthFunnel' && this.talking) w = Math.max(w, jaw * 0.5 * (1 + Math.sin(t * 5)))
        inf[i] += (w - inf[i]) * (name.startsWith('eyeBlink') ? 1 : k)
      }
    }
  }

  // Rotates a bone (and everything below it) about an axis given in the character's own frame.
  private turn(name: string, axis: THREE.Vector3, angle: number) {
    const b = this.bones.get(name)
    if (!b || !b.parent) return
    if (!this.posed.has(b)) this.posed.set(b, b.quaternion.clone())
    b.parent.getWorldQuaternion(_pq)
    this.root.getWorldQuaternion(_rq)
    _ax.copy(axis).applyQuaternion(_rq)
    _aq.setFromAxisAngle(_ax, angle)
    // local' = parentWorld^-1 * R * parentWorld * local
    b.quaternion.premultiply(_pq.clone().invert().multiply(_aq).multiply(_pq))
    b.updateMatrixWorld(true)
  }

  // Same as turn, with the axis in world space.
  private turnWorld(b: THREE.Bone, axis: THREE.Vector3, angle: number) {
    if (!b.parent || !Number.isFinite(angle) || Math.abs(angle) < 1e-5) return
    if (!this.posed.has(b)) this.posed.set(b, b.quaternion.clone())
    b.parent.getWorldQuaternion(_pq)
    _aq.setFromAxisAngle(axis, angle)
    b.quaternion.premultiply(_pq.clone().invert().multiply(_aq).multiply(_pq))
    b.updateMatrixWorld(true)
  }

  // Two-bone arm IK: puts the wrist on a world-space target, keeping the elbow bent the way it already is.
  reach(s: 'L' | 'R', target: THREE.Vector3) {
    const ua = this.bones.get(`upperarm_${side(s)}`), la = this.bones.get(`lowerarm_${side(s)}`), wr = this.bones.get(`hand_${side(s)}`)
    if (!ua || !la || !wr) return
    ua.getWorldPosition(_a)
    la.getWorldPosition(_b)
    wr.getWorldPosition(_c)
    const lab = _a.distanceTo(_b), lcb = _b.distanceTo(_c)
    const lat = Math.max(0.01, Math.min(lab + lcb - 0.005, _a.distanceTo(target)))
    _ab.subVectors(_b, _a).normalize()
    _ac.subVectors(_c, _a).normalize()
    _at.subVectors(target, _a).normalize()
    const ac_ab0 = Math.acos(clamp1(_ac.dot(_ab)))
    const ba_bc0 = Math.acos(clamp1(_a.clone().sub(_b).normalize().dot(_c.clone().sub(_b).normalize())))
    const ac_at0 = Math.acos(clamp1(_ac.dot(_at)))
    const ac_ab1 = Math.acos(clamp1((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)))
    const ba_bc1 = Math.acos(clamp1((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)))
    _ax0.crossVectors(_ac, _ab).normalize()
    _ax1.crossVectors(_ac, _at).normalize()
    this.turnWorld(ua, _ax0, ac_ab1 - ac_ab0)
    this.turnWorld(la, _ax0, ba_bc1 - ba_bc0)
    if (_ax1.lengthSq() > 0.5) this.turnWorld(ua, _ax1, ac_at0)
  }

  // Hand round a bar (world space): the middle knuckle on knuckle, the back of the hand along dir (wrist to
  // knuckles), the knuckles lined up along the bar with the index towards inward, the fingers closed by curl.
  gripBar(s: 'L' | 'R', knuckle: THREE.Vector3, dir: THREE.Vector3, inward: THREE.Vector3, curl: number) {
    const x = side(s)
    const wr = this.bones.get(`hand_${x}`), k = this.bones.get(`middle_01_${x}`), ik = this.bones.get(`index_01_${x}`), pk = this.bones.get(`pinky_01_${x}`)
    if (!wr || !k || !ik || !pk) return
    const palm = wr.getWorldPosition(_a).distanceTo(k.getWorldPosition(_b))
    this.reach(s, _t.copy(knuckle).addScaledVector(dir, -palm))
    // swing the hand onto dir
    wr.getWorldPosition(_a)
    _ab.subVectors(k.getWorldPosition(_b), _a).normalize()
    _ax0.crossVectors(_ab, dir)
    if (_ax0.lengthSq() > 1e-8) this.turnWorld(wr, _ax0.normalize(), Math.acos(clamp1(_ab.dot(dir))))
    // twist it about dir until the knuckles run along the bar
    _ac.subVectors(ik.getWorldPosition(_a), pk.getWorldPosition(_b))
    _ac.addScaledVector(dir, -_ac.dot(dir)).normalize()
    _at.copy(inward).addScaledVector(dir, -inward.dot(dir)).normalize()
    _ax1.crossVectors(_ac, _at)
    this.turnWorld(wr, dir, Math.atan2(_ax1.dot(dir), _ac.dot(_at)))
    // close the fingers
    for (const f of ['index', 'middle', 'ring', 'pinky']) for (let i = 1; i <= 3; i++) this.turn(`${f}_0${i}_${x}`, X, curl)
    this.turn(`thumb_02_${x}`, X, curl * 0.6)
    this.turn(`thumb_03_${x}`, X, curl * 0.6)
  }

  // Sitting on a stool or chair (story scenes), hands on the lap or forward on a table: set after update().
  // Put the root at seat height minus hipsHeight.
  sit(hands: 'lap' | 'table' = 'lap') {
    for (const s of ['l', 'r']) {
      const sd = s === 'l' ? 1 : -1
      this.turn(`thigh_${s}`, X, -1.5)
      this.turn(`thigh_${s}`, Z, sd * 0.12)
      this.turn(`calf_${s}`, X, 1.45)
      this.turn(`upperarm_${s}`, X, hands === 'lap' ? -0.45 : -0.75)
      this.turn(`upperarm_${s}`, Z, sd * 0.12)
      this.turn(`lowerarm_${s}`, X, hands === 'lap' ? -0.8 : -0.9)
    }
    this.turn('spine_02', X, hands === 'lap' ? 0.08 : 0.22)
  }

  // Turns the head (radians in the character's frame): yaw to its left is positive, pitch down is positive.
  look(yaw: number, pitch = 0) {
    this.turn('neck_01', Y, yaw * 0.4)
    this.turn('head', Y, yaw * 0.6)
    this.turn('head', X, pitch)
  }

  // Getting on the bike (k 0..1), standing beside it on side s (1: its left): the far leg swings up, out and over
  // the seat, then both legs settle into the stopped riding pose (riderPose with rest 1), the hands go to the bars.
  mountPose(k: number, s: number) {
    const ease = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (k - a) / (b - a))); return t * t * (3 - 2 * t) }
    const up = ease(0.05, 0.4) * (1 - ease(0.5, 0.85))
    const sit = ease(0.4, 1)
    const mix = (lift: number, end: number) => lift * up * (1 - sit) + end * sit
    for (const leg of ['l', 'r']) {
      const sd = leg === 'l' ? 1 : -1
      const swing = (leg === 'r') === (s > 0)
      const endX = leg === 'l' ? -0.45 : -1.4, endZ = leg === 'l' ? 0.4 : -0.18, endY = leg === 'l' ? 0 : -0.24
      const endCalf = leg === 'l' ? 0.35 : 1.5, endFoot = leg === 'l' ? -0.05 : -0.15
      this.turn(`thigh_${leg}`, X, swing ? mix(0.45, endX) : endX * sit)
      this.turn(`thigh_${leg}`, Z, swing ? mix(sd * 1.3, endZ) : endZ * sit)
      this.turn(`thigh_${leg}`, Y, endY * sit)
      this.turn(`calf_${leg}`, X, swing ? mix(1.2, endCalf) : endCalf * sit)
      this.turn(`foot_${leg}`, X, endFoot * sit)
    }
    this.turn('spine_02', X, 0.28 * sit - 0.15 * up * (1 - sit))
    this.turn('spine_01', Z, s * 0.2 * up * (1 - sit)) // leans over the bike as the leg goes up
    for (const arm of ['l', 'r']) {
      const sd = arm === 'l' ? 1 : -1
      const reach = ease(0.35, 0.95)
      this.turn(`upperarm_${arm}`, X, -0.95 * reach)
      this.turn(`upperarm_${arm}`, Z, sd * 0.22 * reach)
      this.turn(`lowerarm_${arm}`, X, -0.35 * reach)
    }
    this.turn('head', X, -0.2 * sit)
  }

  // Sitting on the bike, hands on the bars: set on top of the Idle clip after the mixer runs. rest (0..1):
  // stopped, the left leg comes off the footrest and the foot goes down to the road.
  riderPose(steer: number, rest = 0) {
    for (const s of ['l', 'r']) {
      const sd = s === 'l' ? 1 : -1
      const down = s === 'l' ? rest : 0
      this.turn(`thigh_${s}`, X, -1.4 + down * 0.95)
      this.turn(`thigh_${s}`, Z, sd * (0.18 + down * 0.22))
      this.turn(`thigh_${s}`, Y, sd * 0.24 * (1 - down)) // on the footrest: the knee swings out, clear of the tank
      this.turn(`calf_${s}`, X, 1.5 - down * 1.15)
      this.turn(`foot_${s}`, X, -0.15 + down * 0.1)
    }
    this.turn('spine_02', X, 0.28)
    for (const s of ['l', 'r']) {
      const sd = s === 'l' ? 1 : -1
      this.turn(`upperarm_${s}`, X, -0.95 - steer * sd * 0.12)
      this.turn(`upperarm_${s}`, Z, sd * 0.22)
      this.turn(`lowerarm_${s}`, X, -0.35)
    }
    this.turn('head', X, -0.2)
  }
}
