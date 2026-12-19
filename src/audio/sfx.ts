import { audio, noiseBuffer } from './audio'

// Small sounds made in code: the caption typing click, story stings, and the police siren.

// A soft key click with a slightly random pitch, so a typed line doesn't sound mechanical (plan section 13).
export function typeClick() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 2400 + Math.random() * 1400
  bp.Q.value = 3
  const g = c.createGain()
  g.gain.setValueAtTime(0.22, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.035)
  src.connect(bp).connect(g).connect(audio.sfx!)
  src.start(t, Math.random() * 0.9, 0.04)
}

function tone(c: AudioContext, t: number, f: number, len: number, vol: number, type: OscillatorType = 'triangle') {
  const o = c.createOscillator()
  o.type = type
  o.frequency.value = f
  const g = c.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.001, t + len)
  o.connect(g).connect(audio.sfx!)
  o.start(t)
  o.stop(t + len + 0.05)
}

// pickup: two rising notes; pass: a short phrase up; fail: falling; alert: two sharp hits (the naka).
export function sting(kind: 'pickup' | 'pass' | 'fail' | 'alert' | 'message') {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime + 0.02
  const N = (s: number) => 293.66 * Math.pow(2, s / 12) // semitones from D
  if (kind === 'pickup') [0, 7].forEach((s, i) => tone(c, t + i * 0.09, N(s + 12), 0.35, 0.18))
  else if (kind === 'pass') [0, 3, 7, 12].forEach((s, i) => tone(c, t + i * 0.12, N(s), 0.7, 0.2))
  else if (kind === 'fail') [7, 6, 1, 0].forEach((s, i) => tone(c, t + i * 0.16, N(s - 5), 0.6, 0.2, 'sawtooth'))
  else if (kind === 'alert') [0, 0.18].forEach((d) => tone(c, t + d, N(1), 0.25, 0.22, 'square'))
  else [0, 5].forEach((s, i) => tone(c, t + i * 0.08, N(s + 19), 0.18, 0.12, 'sine'))
}

// A guard noticing you: a soft high tick, higher and louder as his alert rises (played faster and faster).
export function watchTick(level: number) {
  const c = audio.ctx
  if (!c) return
  tone(c, c.currentTime + 0.01, 660 + 520 * level, 0.09, 0.05 + 0.1 * level, 'sine')
}

// A wailing siren for a police bike; volume set each frame from its distance.
export class Siren {
  private osc: OscillatorNode | null = null
  private lfo: OscillatorNode | null = null
  private gain: GainNode | null = null

  constructor() {
    const c = audio.ctx
    if (!c) return
    this.osc = c.createOscillator()
    this.osc.type = 'triangle'
    this.osc.frequency.value = 900
    this.lfo = c.createOscillator()
    this.lfo.frequency.value = 0.35 + Math.random() * 0.1
    const depth = c.createGain()
    depth.gain.value = 260
    this.lfo.connect(depth).connect(this.osc.frequency)
    const lp = c.createBiquadFilter()
    lp.frequency.value = 2200
    this.gain = c.createGain()
    this.gain.gain.value = 0
    this.osc.connect(lp).connect(this.gain).connect(audio.sfx!)
    this.osc.start()
    this.lfo.start()
  }

  volume(v: number) {
    const c = audio.ctx
    if (c && this.gain) this.gain.gain.setTargetAtTime(v, c.currentTime, 0.1)
  }

  stop() {
    const c = audio.ctx
    if (!c || !this.osc) return
    this.gain!.gain.setTargetAtTime(0, c.currentTime, 0.1)
    this.osc.stop(c.currentTime + 0.5)
    this.lfo!.stop(c.currentTime + 0.5)
    this.osc = null
  }
}

// The snatch: a quick rush of air sweeping up.
export function whoosh() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 1.4
  bp.frequency.setValueAtTime(350, t)
  bp.frequency.exponentialRampToValueAtTime(2600, t + 0.32)
  const g = c.createGain()
  g.gain.setValueAtTime(0.001, t)
  g.gain.exponentialRampToValueAtTime(0.55, t + 0.12)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
  src.connect(bp).connect(g).connect(audio.sfx!)
  src.start(t, Math.random() * 0.4, 0.5)
}

// Two bikes knocking together: a low thump and a short rattle.
export function thud() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime
  tone(c, t, 85, 0.22, 0.5, 'sine')
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 1400
  const g = c.createGain()
  g.gain.setValueAtTime(0.35, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
  src.connect(lp).connect(g).connect(audio.sfx!)
  src.start(t, Math.random() * 0.8, 0.15)
}

// A phone camera's shutter: two quick clicks (photographing evidence, mission 4).
export function shutter() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime
  for (const d of [0, 0.07]) {
    const src = c.createBufferSource()
    src.buffer = noiseBuffer(c)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = d ? 2600 : 4200
    bp.Q.value = 2
    const g = c.createGain()
    g.gain.setValueAtTime(0.4, t + d)
    g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.05)
    src.connect(bp).connect(g).connect(audio.sfx!)
    src.start(t + d, Math.random() * 0.8, 0.06)
  }
}

// The twist (scene 3): one sudden low hit with a metallic ring, then silence.
export function hit() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime + 0.02
  tone(c, t, 55, 2.2, 0.6, 'sine')
  tone(c, t, 110.5, 1.6, 0.18, 'sawtooth')
  tone(c, t, 466, 2.6, 0.06, 'triangle')
  tone(c, t, 698, 2.2, 0.04, 'triangle')
}

// Cutting the container seal: a metal snap.
export function snap() {
  const c = audio.ctx
  if (!c) return
  const t = c.currentTime
  tone(c, t, 1900, 0.18, 0.2, 'square')
  tone(c, t + 0.01, 2850, 0.25, 0.12, 'triangle')
  thud()
}
