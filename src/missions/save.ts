// Progress kept between visits in the browser's storage (plan section 4): missions finished, the last
// checkpoint, money and Izzat. Storage can be full, blocked or private, so every read and write is guarded.
export interface Pose {
  x: number
  z: number
  h: number
  ride: boolean
}

export interface SaveData {
  done: string[]
  at: { m: string; step: number; pose: Pose } | null
  money: number
  izzat: number
}

const KEY = 'jhapta.save.1'

export function loadSave(): SaveData {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const at = s?.at
    const ok = at && typeof at.m === 'string' && Number.isInteger(at.step) && at.pose && Number.isFinite(at.pose.x) && Number.isFinite(at.pose.z)
    const n = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Math.round(v as number)) : 0)
    return { done: Array.isArray(s?.done) ? s.done.filter((d: unknown) => typeof d === 'string') : [], at: ok ? at : null, money: n(s?.money), izzat: n(s?.izzat) }
  } catch {
    return { done: [], at: null, money: 0, izzat: 0 }
  }
}

export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage full or blocked: progress just isn't kept
  }
}
