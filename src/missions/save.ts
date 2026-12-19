// Progress kept between visits in the browser's storage (plan section 4): missions finished, the last
// checkpoint, money, Izzat and the settings. Storage can be full, blocked or private, so every read and write is guarded.
export interface Pose {
  x: number
  z: number
  h: number
  ride: boolean
}

// Settings (plan sections 3, 5, 12, 13), kept with the progress. quality 'auto': High on desktop, Low on
// phones, and High drops to Low on its own when the frame rate stays low.
export interface Settings {
  music: number // 0..1
  sfx: number // 0..1
  quality: 'auto' | 'high' | 'low'
  english: boolean // English subtitles under the Roman Urdu
}

export interface SaveData {
  done: string[]
  at: { m: string; step: number; pose: Pose } | null
  money: number
  izzat: number
  settings: Settings
}

const KEY = 'jhapta.save.1'

function readSettings(o: Record<string, unknown> | null | undefined): Settings {
  const vol = (v: unknown) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v as number)) : 1)
  const q = o?.quality
  return { music: vol(o?.music), sfx: vol(o?.sfx), quality: q === 'high' || q === 'low' ? q : 'auto', english: o?.english !== false }
}

export function loadSave(): SaveData {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const at = s?.at
    const ok = at && typeof at.m === 'string' && Number.isInteger(at.step) && at.pose && Number.isFinite(at.pose.x) && Number.isFinite(at.pose.z)
    const n = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Math.round(v as number)) : 0)
    return { done: Array.isArray(s?.done) ? s.done.filter((d: unknown) => typeof d === 'string') : [], at: ok ? at : null, money: n(s?.money), izzat: n(s?.izzat), settings: readSettings(s?.settings) }
  } catch {
    return { done: [], at: null, money: 0, izzat: 0, settings: readSettings(null) }
  }
}

export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage full or blocked: progress just isn't kept
  }
}
