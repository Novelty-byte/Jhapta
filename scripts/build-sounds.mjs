// Cuts the game's sounds from the raw BigSoundBank recordings (CC0) in ../assets-raw/sounds into public/sounds
// (download them with scripts/fetch-assets.mjs).
// Engine loops are made seamless with a short crossfade and written as small mono WAV files,
// which loop without the gap that MP3 encoders add. Needs ffmpeg on the PATH.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const RAW = fileURLToPath(new URL('../../assets-raw/sounds/', import.meta.url))
const OUT = fileURLToPath(new URL('../public/sounds/', import.meta.url))
const SR = 22050

function decode(file, t0, t1) {
  const buf = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', RAW + file, '-ss', String(t0), '-to', String(t1), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 26 })
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)
}

// loop of length (t1 - t0) from a clip decoded a little longer: the tail is faded into the head
function loop(file, t0, t1, xf = 0.06) {
  const s = decode(file, t0, t1 + xf)
  const L = Math.round((t1 - t0) * SR), X = Math.round(xf * SR)
  const out = new Float32Array(L)
  for (let i = 0; i < L; i++) out[i] = s[i]
  for (let i = 0; i < X; i++) {
    const a = Math.sin((Math.PI / 2) * (i / X))
    out[i] = s[i] * a + s[L + i] * Math.cos((Math.PI / 2) * (i / X))
  }
  return out
}

function oneShot(file, t0, t1, fadeOut = 0.15) {
  const s = Float32Array.from(decode(file, t0, t1))
  const F = Math.round(fadeOut * SR)
  for (let i = 0; i < F; i++) s[s.length - 1 - i] *= i / F
  return s
}

// a window around the loudest moment (a car or bike going by), faded at both ends
function around(file, before, after, fade = 0.25) {
  const s = decode(file, 0, 999)
  const W = Math.round(0.05 * SR)
  let best = 0, at = 0
  for (let i = 0; i + W < s.length; i += W) {
    let e = 0
    for (let j = i; j < i + W; j++) e += s[j] * s[j]
    if (e > best) { best = e; at = i }
  }
  const a = Math.max(0, at - Math.round(before * SR)), out = Float32Array.from(s.subarray(a, Math.min(s.length, at + Math.round(after * SR))))
  const F = Math.round(fade * SR)
  for (let i = 0; i < F; i++) { out[i] *= i / F; out[out.length - 1 - i] *= i / F }
  return out
}

function wav(samples) {
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  const g = peak > 0 ? 0.89 / peak : 1
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVE', 8)
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * g * 32767))), 44 + i * 2))
  return b
}

await mkdir(OUT, { recursive: true })
const files = {
  // BigSoundBank #281 "Motorcycle": steady idle just before the engine is switched off (about 93 Hz)
  'engine-idle.wav': loop('0281.mp3', 12.4, 13.1),
  // BigSoundBank #603 "75 cm3 Motorcycle Acceleration": a steady pull in gear (about 96 Hz)
  'engine-pull.wav': loop('0603.mp3', 5.4, 6.3),
  // #281: kick start and first revs
  'engine-start.wav': oneShot('0281.mp3', 0.25, 1.6),
  // the street (Phase 4): #3030 traffic at a crossing, looped; vehicles going by; horns
  'street.wav': loop('3030.mp3', 40, 52, 0.4),
  'car-pass.wav': around('2987.mp3', 2.2, 2.0),
  'bike-pass.wav': around('0906.mp3', 1.4, 1.4),
  'horn-car.wav': oneShot('0257.mp3', 0, 0.54, 0.05),
  'horn-car2.wav': oneShot('0260.mp3', 0, 0.54, 0.05),
  'horn-beep.wav': oneShot('2520.mp3', 0, 2.2, 0.1),
  'horn-bus.wav': oneShot('3594.mp3', 0, 1.7, 0.1),
}
for (const [name, s] of Object.entries(files)) {
  await writeFile(OUT + name, wav(s))
  console.log(name, ((44 + s.length * 2) / 1024).toFixed(0) + ' KB')
}
