import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'

// Quaternius modular characters (CC0). All share one 62-bone skeleton, so clips from one file play on all.
export interface CharacterAsset {
  scene: THREE.Object3D
  clips: THREE.AnimationClip[]
}

export async function loadCharacter(url: string): Promise<CharacterAsset> {
  const gltf = await new GLTFLoader().loadAsync(url)
  return { scene: gltf.scene, clips: gltf.animations }
}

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
const Z = new THREE.Vector3(0, 0, 1)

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

  // colours: material name -> new colour (flat-colour materials, recoloured by name)
  constructor(asset: CharacterAsset, colours: Record<string, number>, height = 1.72) {
    this.model = cloneSkinned(asset.scene)
    this.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        const src = m.material as THREE.MeshStandardMaterial
        const c = colours[src.name] !== undefined ? new THREE.Color(colours[src.name]) : src.color.clone()
        m.material = new THREE.MeshLambertMaterial({ color: c, name: src.name })
        m.frustumCulled = false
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
    const hips = this.bones.get('Hips')
    if (hips) this.hipsHeight = hips.getWorldPosition(new THREE.Vector3()).y

    this.mixer = new THREE.AnimationMixer(this.model)
    for (const clip of asset.clips) this.actions.set(clip.name, this.mixer.clipAction(clip))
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

  setTimeScale(t: number) {
    if (this.current) this.current.timeScale = t
  }

  update(dt: number) {
    for (const [b, q] of this.posed) b.quaternion.copy(q)
    this.posed.clear()
    this.mixer.update(dt)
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
    const ua = this.bones.get(`UpperArm${s}`), la = this.bones.get(`LowerArm${s}`), wr = this.bones.get(`Wrist${s}`)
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
  // (Index1, Middle1, Pinky1 and Thumb1 are the palm bones; they all start at the wrist.)
  gripBar(s: 'L' | 'R', knuckle: THREE.Vector3, dir: THREE.Vector3, inward: THREE.Vector3, curl: number) {
    const wr = this.bones.get(`Wrist${s}`), k = this.bones.get(`Middle2${s}`), ik = this.bones.get(`Index2${s}`), pk = this.bones.get(`Pinky2${s}`)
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
    // close the fingers (not the palm bones)
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (let i = 2; i <= 4; i++) this.turn(`${f}${i}${s}`, X, curl)
    this.turn(`Thumb2${s}`, X, curl * 0.6)
    this.turn(`Thumb3${s}`, X, curl * 0.6)
  }

  // Sitting on the bike, hands on the bars: set on top of the Idle clip after the mixer runs.
  // (GLTFLoader drops the dots from bone names: UpperLeg.L is UpperLegL.)
  riderPose(steer: number) {
    for (const s of ['L', 'R']) {
      const side = s === 'L' ? 1 : -1
      this.turn(`UpperLeg${s}`, X, -1.4)
      this.turn(`UpperLeg${s}`, Z, side * 0.18)
      this.turn(`LowerLeg${s}`, X, 1.5)
      this.turn(`Foot${s}`, X, -0.15)
    }
    this.turn('Torso', X, 0.28)
    for (const s of ['L', 'R']) {
      const side = s === 'L' ? 1 : -1
      this.turn(`UpperArm${s}`, X, -0.95 - steer * side * 0.12)
      this.turn(`UpperArm${s}`, Z, side * 0.22)
      this.turn(`LowerArm${s}`, X, -0.35)
    }
    this.turn('Head', X, -0.2)
  }
}
