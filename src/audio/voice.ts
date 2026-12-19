import { audio } from './audio'

// Recorded story lines (assets-raw/voice, trimmed and normalised into public/voice/<ID>.mp3), found by their
// caption. Lines without a recording stay text-only. Phone calls go through a phone-line filter.
const IDS: Record<string, string> = {
  'Qarz ka hisaab, beta. Kaam karo, qarz khatam.': 'S1-1',
  'Beta, mera phone chheen liya kisi ne. Empress Market pe.': 'S1-2',
  'Fikar na karo, Ammi. Main dekh lunga.': 'S1-3',
  'Shabash, beta. Godown aa jao, agla kaam tayyar hai.': 'M1-1',
  'Ruko! Side pe lagao, bag kholo!': 'M2-1',
  'Naka lag gaya? Koi baat nahi. Maal wapas godown le aao.': 'M2-2',
  'Tum kaam ke aadmi ho.': 'S2-1',
  'Qarz kitna baaqi hai, Seth?': 'S2-2',
  'Abhi bohat, beta. Abhi bohat.': 'S2-3',
  'Yeh phones khol do, beta. Aaj raat tak.': 'S3-1',
  'Beta, bank se message aaya hai... saare paise nikal gaye.': 'S3-2',
  'Seth ne Ammi ko bhi nahi chhoda.': 'S4-1',
  'Bas. Yeh khel ab main khatam karunga.': 'S4-2',
  'Inspector Rukhsana? Mere paas Seth ke khilaaf saboot hai.': 'S4-3',
  'Shabash. Seth ko shaq nahi hona chahiye. Uska kaam karte raho.': 'M5-1',
  'Truck nikal gaya? Theek. Docks pe milte hain.': 'S5-1',
  'Oye! Tu?! Ruk ja!': 'M6-1',
  'Seth Ghaffar, chori ke phones aur logon ke paise: har cheez ka hisaab hoga.': 'S6-1',
  'Mera phone! Beta... yeh sab tumne kiya?': 'S6-2',
  'Qarz khatam, Ammi. Ab sirf apna kaam.': 'S6-3',
  // street vendors (free roam, speech bubbles)
  'Kele le lo, taaza kele!': 'V-FRUIT-1',
  'Amrood, kinnu, sasta laga diya!': 'V-FRUIT-2',
  'Garam garam bhutta!': 'V-CORN-1',
  'Bhutta, nimbu masala wala!': 'V-CORN-2',
  'Chai pee lo, thakan utaro!': 'V-CHAI-1',
  'Doodh patti, garam garam!': 'V-CHAI-2',
  'Cover, charger, sab milega!': 'V-PHONE-1',
  'Screen guard lagwa lo!': 'V-PHONE-2',
}
// the snatch victim's shout, a man's or a woman's take of the same line
const SHOUTS = ['SN-M', 'SN-F']

const buffers = new Map<string, AudioBuffer>()

// Fetches every recording in the background (small: about 900 KB) and decodes them once sound is allowed.
export function loadVoices() {
  for (const id of [...Object.values(IDS), ...SHOUTS]) {
    const f = fetch(`/voice/${id}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
    audio.ready((c) => void f.then((b) => b && c.decodeAudioData(b)).then((buf) => buf && buffers.set(id, buf)).catch(() => {}))
  }
}

export interface Voice {
  duration: number // seconds
  stop(): void
}

let curve: Float32Array<ArrayBuffer> | null = null
function crunch() {
  if (!curve) {
    curve = new Float32Array(256)
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1
      curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2)
    }
  }
  return curve
}

// Plays the recording for a caption, if there is one and it has loaded; gain is lower for someone further off.
export function speak(text: string, phone: boolean, gain = 1.15): Voice | null {
  return play(IDS[text], phone, gain)
}

// The snatch victim's shout: "Chor! Chor! Mera phone!"
export function shout(female: boolean, gain: number) {
  return play(SHOUTS[female ? 1 : 0], false, gain)
}

function play(id: string | undefined, phone: boolean, gain: number): Voice | null {
  const c = audio.ctx
  const buf = id ? buffers.get(id) : undefined
  if (!c || !buf || !audio.sfx) return null
  const src = c.createBufferSource()
  src.buffer = buf
  const out = c.createGain()
  out.gain.value = gain
  if (phone) {
    // a phone line: roughly 300-3400 Hz and a little distortion
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 300
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 3400
    const ws = c.createWaveShaper()
    ws.curve = crunch()
    src.connect(hp).connect(lp).connect(ws).connect(out)
  } else src.connect(out)
  out.connect(audio.sfx)
  src.start()
  return {
    duration: buf.duration,
    stop() {
      out.gain.setTargetAtTime(0, c.currentTime, 0.03)
      src.stop(c.currentTime + 0.15)
    },
  }
}
