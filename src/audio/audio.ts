// One AudioContext for the whole game, made on the first tap or key (browsers block sound until then).
// Music and sound effects go through their own gain buses so settings can turn them up or down.
let ctx: AudioContext | null = null
let music: GainNode | null = null
let sfx: GainNode | null = null
const waiting: ((c: AudioContext) => void)[] = []
const level = { music: 1, sfx: 1 } // the settings' sliders, 0..1

function unlock() {
  removeEventListener('pointerdown', unlock)
  removeEventListener('keydown', unlock)
  try {
    ctx = new AudioContext()
  } catch {
    return // no Web Audio: the game stays silent
  }
  music = ctx.createGain()
  music.connect(ctx.destination)
  sfx = ctx.createGain()
  sfx.connect(ctx.destination)
  setVolume(level.music, level.sfx)
  for (const fn of waiting.splice(0)) fn(ctx)
}

// Music and sound-effects volume from the settings (applied once sound is allowed).
export function setVolume(m: number, s: number) {
  level.music = m
  level.sfx = s
  if (music) music.gain.value = 0.5 * m
  if (sfx) sfx.gain.value = 0.9 * s
}
addEventListener('pointerdown', unlock)
addEventListener('keydown', unlock)
// some phones only let sound start at the end of a touch: resume then if it's still suspended
for (const ev of ['pointerup', 'touchend']) addEventListener(ev, () => { if (ctx && ctx.state === 'suspended') void ctx.resume() })

export const audio = {
  get ctx() { return ctx },
  get music() { return music },
  get sfx() { return sfx },
  // Runs fn once sound is allowed (at once if it already is).
  ready(fn: (c: AudioContext) => void) {
    if (ctx) fn(ctx)
    else waiting.push(fn)
  },
}

let noise: AudioBuffer | null = null
// One second of white noise, shared by drums, clicks and hiss.
export function noiseBuffer(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return noise
}
