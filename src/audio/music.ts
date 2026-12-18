import { audio, noiseBuffer } from './audio'

// Music composed in code (plan section 13): dhol- and tabla-like drums, plucked bass, a harmonium-like drone and
// plucked melodies in South Asian scales. Notes are scheduled a little ahead on the audio clock.
// Themes crossfade over 2 s; a chase layer (extra drums and bass) follows the police heat; captions duck it.
export type Theme = 'roam' | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'scene' | 'end'

type Out = AudioNode
const env = (c: AudioContext, t: number, vol: number, attack: number, decay: number) => {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  return g
}
function osc(c: AudioContext, type: OscillatorType, f: number, t: number, len: number) {
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  o.start(t)
  o.stop(t + len + 0.05)
  return o
}
function noise(c: AudioContext, t: number, len: number) {
  const s = c.createBufferSource()
  s.buffer = noiseBuffer(c)
  s.start(t, Math.random() * 0.8, len + 0.05)
  return s
}
function filter(c: AudioContext, type: BiquadFilterType, f: number, q = 1) {
  const b = c.createBiquadFilter()
  b.type = type
  b.frequency.value = f
  b.Q.value = q
  return b
}

// --- instruments ---
function dhol(c: AudioContext, t: number, out: Out, vol: number, pitch = 1) {
  const o = osc(c, 'sine', 120 * pitch, t, 0.45)
  o.frequency.exponentialRampToValueAtTime(50 * pitch, t + 0.16)
  o.connect(env(c, t, vol, 0.004, 0.38)).connect(out)
}
function slap(c: AudioContext, t: number, out: Out, vol: number, f = 1700) {
  noise(c, t, 0.08).connect(filter(c, 'bandpass', f, 1.3)).connect(env(c, t, vol, 0.002, 0.07)).connect(out)
  osc(c, 'triangle', f * 0.22, t, 0.06).connect(env(c, t, vol * 0.5, 0.002, 0.05)).connect(out)
}
function na(c: AudioContext, t: number, out: Out, vol: number, f = 540) {
  osc(c, 'sine', f, t, 0.25).connect(env(c, t, vol, 0.002, 0.22)).connect(out)
  osc(c, 'sine', f * 2.02, t, 0.1).connect(env(c, t, vol * 0.35, 0.002, 0.08)).connect(out)
}
function ge(c: AudioContext, t: number, out: Out, vol: number) {
  const o = osc(c, 'sine', 78, t, 0.5)
  o.frequency.linearRampToValueAtTime(116, t + 0.25) // the bayan's pitch glide
  o.connect(env(c, t, vol, 0.004, 0.45)).connect(out)
}
function hat(c: AudioContext, t: number, out: Out, vol: number, len = 0.04) {
  noise(c, t, len).connect(filter(c, 'highpass', 7000)).connect(env(c, t, vol, 0.001, len)).connect(out)
}
function clap(c: AudioContext, t: number, out: Out, vol: number) {
  for (const d of [0, 0.012, 0.026]) noise(c, t + d, 0.1).connect(filter(c, 'bandpass', 1300, 0.8)).connect(env(c, t + d, vol, 0.001, d === 0.026 ? 0.12 : 0.02)).connect(out)
}
function bass(c: AudioContext, t: number, out: Out, f: number, len: number, vol: number) {
  const lp = filter(c, 'lowpass', 1100, 4)
  lp.frequency.setValueAtTime(1100, t)
  lp.frequency.exponentialRampToValueAtTime(170, t + len)
  osc(c, 'sawtooth', f, t, len).connect(lp).connect(env(c, t, vol, 0.006, len)).connect(out)
}
function pluck(c: AudioContext, t: number, out: Out, f: number, len: number, vol: number, bend = false) {
  const lp = filter(c, 'lowpass', 3200, 2)
  lp.frequency.setValueAtTime(3200, t)
  lp.frequency.exponentialRampToValueAtTime(600, t + len)
  for (const [type, mul, v] of [['sawtooth', 1, 1], ['triangle', 2.003, 0.4]] as const) {
    const o = osc(c, type, f * mul * (bend ? 0.944 : 1), t, len)
    if (bend) o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.09) // meend: slide up into the note
    const og = c.createGain()
    og.gain.value = v
    o.connect(og).connect(lp)
  }
  lp.connect(env(c, t, vol, 0.004, len)).connect(out)
}
function drone(c: AudioContext, t: number, out: Out, f: number, len: number, vol: number) {
  const lp = filter(c, 'lowpass', 850)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.35)
  g.gain.setValueAtTime(vol, t + len - 0.3)
  g.gain.linearRampToValueAtTime(0.0001, t + len + 0.2)
  for (const [m, d] of [[1, -5], [1, 5], [1.5, 0], [0.5, 3]]) {
    const o = osc(c, 'square', f * m, t, len + 0.25)
    o.detune.value = d
    o.connect(lp)
  }
  lp.connect(g).connect(out)
}
function riser(c: AudioContext, t: number, out: Out, f0: number, f1: number, len: number, vol: number) {
  const o = osc(c, 'sawtooth', f0, t, len)
  o.frequency.exponentialRampToValueAtTime(f1, t + len)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + len * 0.9)
  g.gain.linearRampToValueAtTime(0.0001, t + len)
  o.connect(filter(c, 'lowpass', 1600, 3)).connect(g).connect(out)
}

// --- themes: one call per sixteenth note ---
interface ThemeDef {
  bpm: number
  root: number // bass root in Hz
  step(c: AudioContext, i: number, t: number, sd: number, out: Out): void
}
const at = (s: number, root: number, scale: number[], deg: number) => {
  const o = Math.floor(deg / scale.length)
  return root * Math.pow(2, (scale[((deg % scale.length) + scale.length) % scale.length] + 12 * o + s) / 12)
}
const has = (pattern: string, i: number) => pattern[i % pattern.length] === 'x'

const KAFI = [0, 2, 3, 5, 7, 9, 10]
const BHAIRAV = [0, 1, 4, 5, 7, 8, 11]
const BHAIRAVI = [0, 1, 3, 5, 7, 8, 10]

const THEMES: Record<Theme, ThemeDef> = {
  // Free roam, 80: soft drum loop and drone, quiet under the street.
  roam: {
    bpm: 80, root: 73.42, // D
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s === 0 && bar % 2 === 0) drone(c, t, out, 146.83, sd * 32, 0.035)
      if (has('x.....x...x.....', s)) dhol(c, t, out, 0.32, 0.9)
      if (has('....x.......x...', s)) na(c, t, out, 0.1, 520)
      if (has('x.......x.......', s)) ge(c, t, out, 0.16)
      if (s % 2 === 0) hat(c, t, out, s % 4 === 0 ? 0.035 : 0.02, 0.03)
      if (s === 0 || s === 10) bass(c, t, out, this.root * (s === 10 && bar % 4 === 3 ? 1.335 : 1), sd * 5, 0.12)
      // a lazy phrase every other bar
      const phrase = [[0, 4], [3, 2], [4, 6], [2, 10], [1, 12]]
      if (bar % 4 === 1) for (const [d, at_] of phrase) if (s === at_) pluck(c, t, out, at(12, 293.66 / 2, KAFI, d + 4), sd * 6, 0.05, d === 4)
    },
  },
  // Mission 1, 90: nervous first job. Light tabla clicks, plucked bass, a short worried melody.
  m1: {
    bpm: 90, root: 110, // A
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s === 0 && bar % 4 === 0) drone(c, t, out, 220, sd * 64, 0.022)
      if (has('x..x..x.x..x.x..', s)) na(c, t, out, s % 4 === 0 ? 0.13 : 0.07, 600)
      if (has('x......x..x.....', s)) ge(c, t, out, 0.2)
      if (has('..x...x...x...x.', s)) hat(c, t, out, 0.025)
      const bl = [0, 0, 1, -1] // A A Bb G#
      if (has('x.....x...x...x.', s)) bass(c, t, out, this.root * Math.pow(2, bl[[0, 6, 10, 14].indexOf(s)] / 12), sd * 3, 0.16)
      // worried melody in Bhairav: falls by half steps onto the root, every other two bars
      const mel = [[5, 0], [4, 3], [4, 8], [1, 10], [0, 12]]
      if (bar % 4 === 2) for (const [d, at_] of mel) if (s === at_) pluck(c, t, out, at(0, 440, BHAIRAV, d), sd * 4, 0.06, d === 1)
      if (bar % 4 === 3 && s === 0) pluck(c, t, out, at(0, 440, BHAIRAV, 1), sd * 10, 0.05, true)
    },
  },
  // Mission 2, 130: the chase. Driving dhol, fast hi-hats, a rising siren-like synth.
  m2: {
    bpm: 130, root: 82.41, // E
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (has('x.....x...x.....', s)) dhol(c, t, out, 0.4)
      if (has('...x....x...x.x.', s)) slap(c, t, out, 0.16)
      hat(c, t, out, s % 2 === 0 ? 0.05 : 0.025, 0.025)
      if (s === 4 || s === 12) clap(c, t, out, 0.12)
      const line = [0, 0, 0, 1, 0, 0, 3, 1] // E E E F E E G F, on the eighths
      if (s % 2 === 0) bass(c, t, out, this.root * Math.pow(2, line[s / 2] / 12), sd * 1.8, 0.15)
      if (bar % 4 === 2 && s === 0) riser(c, t, out, 164.8, 659.3, sd * 32, 0.035)
      const riff = [[7, 0], [5, 2], [3, 3], [1, 4], [0, 6]]
      if (bar % 4 === 0) for (const [d, at_] of riff) if (s === at_) pluck(c, t, out, at(0, 329.63, BHAIRAVI, d), sd * 2, 0.05, d === 1)
    },
  },
  // Mission 3, 85: tailing. A low drone, sparse ticking drums, a bass that creeps.
  m3: {
    bpm: 85, root: 69.3, // C#
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s === 0 && bar % 4 === 0) drone(c, t, out, 138.6, sd * 64, 0.03)
      if (has('x.x...x.x.x...x.', s)) hat(c, t, out, 0.03, 0.02)
      if (has('....x.........x.', s)) na(c, t, out, 0.07, 700)
      if (s === 0 || (s === 11 && bar % 2 === 1)) ge(c, t, out, 0.14)
      const creep = [0, 0, 1, 0]
      if (s === 0 || s === 8) bass(c, t, out, this.root * Math.pow(2, creep[bar % 4] / 12), sd * 6, 0.14)
      if (bar % 8 === 5 && s === 0) pluck(c, t, out, at(12, 138.6, BHAIRAVI, 4), sd * 8, 0.04, true)
      if (bar % 8 === 5 && s === 8) pluck(c, t, out, at(12, 138.6, BHAIRAVI, 3), sd * 8, 0.04)
    },
  },
  // Mission 4, 70: sad, then stealth. A harmonium-like pad and a slow melody; no drums while sneaking.
  m4: {
    bpm: 70, root: 61.74, // B
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      const chords = [0, 3, 5, 3]
      if (s === 0) drone(c, t, out, 123.5 * Math.pow(2, chords[bar % 4] / 12), sd * 16, 0.03)
      if (s === 0) bass(c, t, out, this.root * Math.pow(2, chords[bar % 4] / 12), sd * 12, 0.1)
      if (s % 4 === 2) hat(c, t, out, 0.012, 0.02)
      const mel = [[4, 0], [3, 4], [2, 6], [1, 8], [0, 12]]
      if (bar % 2 === 1) for (const [d, at_] of mel) if (s === at_) pluck(c, t, out, at(12, 246.9, BHAIRAVI, d), sd * 6, 0.045, d === 1)
    },
  },
  // Mission 5, 100: the double game. Pulsing bass on every eighth, off-beat claps.
  m5: {
    bpm: 100, root: 87.31, // F
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s % 2 === 0) bass(c, t, out, this.root * (s === 14 && bar % 2 ? 1.189 : 1), sd * 1.6, 0.13)
      if (has('x.......x.......', s)) dhol(c, t, out, 0.3)
      if (has('....x.......x..x', s)) clap(c, t, out, 0.09)
      if (s % 2 === 1) hat(c, t, out, 0.03, 0.025)
      if (s === 0 && bar % 4 === 0) drone(c, t, out, 174.6, sd * 64, 0.02)
      const riff = [[0, 0], [1, 3], [0, 6], [6, 8], [5, 11]]
      if (bar % 4 === 3) for (const [d, at_] of riff) if (s === at_) pluck(c, t, out, at(0, 349.2, BHAIRAV, d), sd * 2.5, 0.045)
    },
  },
  // Mission 6, 110: the finale at the docks. Full drums, deep bass, a ship's horn now and then.
  m6: {
    bpm: 110, root: 55, // A
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (has('x..x..x...x.x...', s)) dhol(c, t, out, 0.4, 0.85)
      if (has('....x.......x...', s)) slap(c, t, out, 0.15)
      if (s % 2 === 0) hat(c, t, out, s % 4 === 0 ? 0.04 : 0.025, 0.03)
      const line = [0, 0, 3, 0, 5, 3, 0, 1]
      if (s % 2 === 0) bass(c, t, out, this.root * Math.pow(2, line[s / 2] / 12), sd * 1.9, 0.17)
      if (s === 0 && bar % 8 === 0) drone(c, t, out, 55, sd * 24, 0.05) // harbour horn
      const mel = [[7, 0], [6, 2], [4, 4], [3, 6], [1, 8], [0, 10]]
      if (bar % 4 === 2) for (const [d, at_] of mel) if (s === at_) pluck(c, t, out, at(0, 440, BHAIRAV, d), sd * 2, 0.05, d === 1)
    },
  },
  // Story scenes (3 to 6), 60: a quiet pad and a few notes under the captions.
  scene: {
    bpm: 60, root: 73.42,
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s === 0) drone(c, t, out, 146.8 * (bar % 2 ? 1.189 : 1), sd * 16, 0.03)
      if (s === 0 && bar % 2 === 0) bass(c, t, out, this.root, sd * 14, 0.07)
      if (bar % 2 === 1 && (s === 4 || s === 10)) pluck(c, t, out, at(12, 293.7, BHAIRAVI, s === 4 ? 4 : 2), sd * 8, 0.035, s === 4)
    },
  },
  // End screen and credits, 84: warm and hopeful, in Kafi.
  end: {
    bpm: 84, root: 98, // G
    step(c, i, t, sd, out) {
      const s = i % 16, bar = Math.floor(i / 16)
      if (s === 0 && bar % 2 === 0) drone(c, t, out, 196, sd * 32, 0.03)
      if (has('x.....x...x.....', s)) dhol(c, t, out, 0.26, 0.95)
      if (has('....x.......x...', s)) na(c, t, out, 0.09, 560)
      if (s % 2 === 0) hat(c, t, out, 0.02, 0.03)
      if (s === 0 || s === 8) bass(c, t, out, this.root * (bar % 4 === 3 && s === 8 ? 1.335 : 1), sd * 6, 0.11)
      const mel = [[0, 0], [2, 2], [4, 4], [5, 8], [4, 10], [2, 12]]
      if (bar % 2 === 1) for (const [d, at_] of mel) if (s === at_) pluck(c, t, out, at(12, 196, KAFI, d), sd * 4, 0.05, d === 5)
    },
  },
}

// Chase layer: extra dhol and bass on the eighths, a clap on two and four. Same for every theme, on its tempo.
function chaseStep(c: AudioContext, i: number, t: number, sd: number, out: Out, root: number) {
  const s = i % 16
  if (s % 2 === 0) dhol(c, t, out, s % 4 === 0 ? 0.35 : 0.22, 1.1)
  if (s % 2 === 0) bass(c, t, out, root * (s % 8 === 6 ? 1.5 : 1), sd * 1.6, 0.12)
  if (s === 4 || s === 12) clap(c, t, out, 0.14)
  if (s % 2 === 1) hat(c, t, out, 0.03, 0.02)
}

interface Track {
  def: ThemeDef
  gain: GainNode
  chase: GainNode
  next: number
  i: number
  end: number // audio time to stop scheduling (Infinity while playing)
}

export class Music {
  private tracks: Track[] = []
  private bus: GainNode | null = null
  private theme: Theme | null = null
  private chaseLevel = 0
  private timer = 0

  constructor() {
    audio.ready((c) => {
      this.bus = c.createGain()
      this.bus.connect(audio.music!)
      this.timer = window.setInterval(() => this.schedule(), 50)
      if (this.theme) this.start(this.theme)
    })
  }

  // Crossfades to a theme (about 2 s); the same theme keeps playing.
  play(theme: Theme | null) {
    if (theme === this.theme) return
    this.theme = theme
    if (this.bus) this.start(theme)
  }

  private start(theme: Theme | null) {
    const c = audio.ctx!
    const t = c.currentTime
    for (const tr of this.tracks) {
      if (tr.end !== Infinity) continue
      tr.gain.gain.setTargetAtTime(0, t, 0.6)
      tr.end = t + 2.5
    }
    if (!theme) return
    const gain = c.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.setTargetAtTime(1, t, 0.6)
    gain.connect(this.bus!)
    const chase = c.createGain()
    chase.gain.value = this.chaseLevel
    chase.connect(gain)
    this.tracks.push({ def: THEMES[theme], gain, chase, next: t + 0.1, i: 0, end: Infinity })
  }

  // 0..1: how much of the chase layer plays (from the police heat).
  setChase(level: number) {
    if (Math.abs(level - this.chaseLevel) < 0.01) return
    this.chaseLevel = level
    const c = audio.ctx
    if (c) for (const tr of this.tracks) tr.chase.gain.setTargetAtTime(level, c.currentTime, 0.7)
  }

  // Quieter while captions type.
  duck(on: boolean) {
    const c = audio.ctx
    if (c && this.bus) this.bus.gain.setTargetAtTime(on ? 0.5 : 1, c.currentTime, 0.25)
  }

  private schedule() {
    const c = audio.ctx!
    if (c.state !== 'running') return
    const ahead = c.currentTime + 0.2
    for (const tr of this.tracks) {
      const sd = 60 / tr.def.bpm / 4
      if (tr.next < c.currentTime - 0.5) tr.next = c.currentTime + 0.05 // the tab was asleep
      while (tr.next < ahead && tr.next < tr.end) {
        tr.def.step(c, tr.i, tr.next, sd, tr.gain)
        if (this.chaseLevel > 0.02) chaseStep(c, tr.i, tr.next, sd, tr.chase, tr.def.root)
        tr.next += sd
        tr.i++
      }
    }
    this.tracks = this.tracks.filter((tr) => {
      if (tr.end > c.currentTime) return true
      tr.gain.disconnect()
      return false
    })
  }

  dispose() {
    clearInterval(this.timer)
  }
}
