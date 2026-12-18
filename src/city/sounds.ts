import * as THREE from 'three'
import { audio } from '../audio/audio'
import type { Source } from './traffic'

// Recorded street sounds placed in the world (plan section 12, BigSoundBank CC0): a traffic bed under
// everything, engines on the nearest vehicles, pass-bys and horns. Each placed sound has a panner, so it
// gets louder and moves from ear to ear as you go by.

const FILES = ['street', 'car-pass', 'bike-pass', 'horn-car', 'horn-car2', 'horn-beep', 'horn-bus', 'engine-idle']
const ENGINES = 3

interface Voice {
  src: AudioBufferSourceNode
  gain: GainNode
  pan: PannerNode
  id: number
}

function setPos(p: PannerNode, x: number, y: number, z: number) {
  if (p.positionX) {
    p.positionX.value = x
    p.positionY.value = y
    p.positionZ.value = z
  } else p.setPosition(x, y, z)
}

export class StreetSounds {
  private raw: Record<string, ArrayBuffer> = {}
  private buf: Record<string, AudioBuffer> = {}
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private bed: GainNode | null = null
  private engines: Voice[] = []
  private passed = new Map<number, number>()
  private time = 0

  async load() {
    await Promise.all(
      FILES.map(async (n) => {
        const res = await fetch(`/sounds/${n}.wav`)
        if (res.ok) this.raw[n] = await res.arrayBuffer()
      }),
    )
    audio.ready((c) => void this.unlock(c))
  }

  private async unlock(c: AudioContext) {
    for (const [n, data] of Object.entries(this.raw)) this.buf[n] = await c.decodeAudioData(data)
    this.raw = {}
    this.ctx = c
    this.out = c.createGain()
    this.out.gain.value = 0.8
    this.out.connect(audio.sfx!)
    if (this.buf.street) {
      const src = c.createBufferSource()
      src.buffer = this.buf.street
      src.loop = true
      this.bed = c.createGain()
      this.bed.gain.value = 0
      src.connect(this.bed).connect(this.out)
      src.start()
    }
    if (this.buf['engine-idle']) {
      for (let i = 0; i < ENGINES; i++) {
        const src = c.createBufferSource()
        src.buffer = this.buf['engine-idle']
        src.loop = true
        const gain = c.createGain()
        gain.gain.value = 0
        const pan = this.panner()
        src.connect(gain).connect(pan).connect(this.out)
        src.start(c.currentTime, Math.random() * src.buffer.duration)
        this.engines.push({ src, gain, pan, id: -1 })
      }
    }
  }

  private panner() {
    const p = this.ctx!.createPanner()
    p.panningModel = 'equalpower'
    p.distanceModel = 'inverse'
    p.refDistance = 4
    p.maxDistance = 200
    p.rolloffFactor = 1.1
    return p
  }

  private oneShot(name: string, x: number, z: number, vol: number, rate = 1) {
    const c = this.ctx, b = this.buf[name]
    if (!c || !b) return
    const src = c.createBufferSource()
    src.buffer = b
    src.playbackRate.value = rate
    const g = c.createGain()
    g.gain.value = vol
    const p = this.panner()
    setPos(p, x, 1, z)
    src.connect(g).connect(p).connect(this.out!)
    src.start()
  }

  horn(x: number, z: number, bus: boolean) {
    const pick = bus ? 'horn-bus' : ['horn-car', 'horn-car2', 'horn-beep'][Math.floor(Math.random() * 3)]
    this.oneShot(pick, x, z, 0.55, 0.94 + Math.random() * 0.12)
  }

  // listener: the camera; player: where the pass-bys are judged from; on: false during scenes and the menu.
  update(dt: number, camera: THREE.Camera, px: number, pz: number, sources: Source[], on: boolean) {
    const c = this.ctx
    if (!c) return
    this.time += dt
    const l = c.listener
    const e = camera.matrixWorld.elements
    const fx = -e[8], fy = -e[9], fz = -e[10]
    const cp = camera.position
    if (l.positionX) {
      l.positionX.value = cp.x
      l.positionY.value = cp.y
      l.positionZ.value = cp.z
      l.forwardX.value = fx
      l.forwardY.value = fy
      l.forwardZ.value = fz
      l.upX.value = 0
      l.upY.value = 1
      l.upZ.value = 0
    } else {
      l.setPosition(cp.x, cp.y, cp.z)
      l.setOrientation(fx, fy, fz, 0, 1, 0)
    }
    // the bed swells with the traffic around
    let near = 0
    for (const s of sources) if (Math.hypot(s.x - px, s.z - pz) < 45) near++
    this.bed?.gain.setTargetAtTime(on ? 0.12 + 0.16 * Math.min(1, near / 8) : 0, c.currentTime, 0.6)
    // engines on the nearest three
    const close = sources.filter((s) => Math.hypot(s.x - px, s.z - pz) < 40).sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz)).slice(0, ENGINES)
    const free = this.engines.filter((v) => !close.some((s) => s.id === v.id))
    for (const s of close) {
      let v = this.engines.find((e) => e.id === s.id)
      if (!v) {
        v = free.shift()
        if (!v) continue
        v.id = s.id
      }
      setPos(v.pan, s.x, 0.8, s.z)
      const base = s.kind === 2 ? 0.55 : s.kind === 1 ? 1.15 : 0.8
      v.src.playbackRate.setTargetAtTime(base + Math.min(1, s.speed / 12) * 0.5, c.currentTime, 0.2)
      v.gain.gain.setTargetAtTime(on ? (s.kind === 2 ? 0.5 : 0.32) : 0, c.currentTime, 0.15)
    }
    for (const v of free) {
      v.id = -1
      v.gain.gain.setTargetAtTime(0, c.currentTime, 0.2)
    }
    // pass-bys: something quick going close by
    if (!on) return
    for (const s of sources) {
      if (s.speed < 6 || Math.hypot(s.x - px, s.z - pz) > 7) continue
      if (this.time - (this.passed.get(s.id) ?? -99) < 8) continue
      this.passed.set(s.id, this.time)
      this.oneShot(s.kind === 1 ? 'bike-pass' : 'car-pass', s.x, s.z, s.kind === 2 ? 0.9 : 0.7, 0.9 + Math.random() * 0.2)
    }
  }
}
