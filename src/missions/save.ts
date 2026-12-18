// Progress kept between visits in the browser's storage (plan section 4): missions finished and the
// last checkpoint. Storage can be full, blocked or private, so every read and write is guarded.
export interface Pose {
  x: number
  z: number
  h: number
  ride: boolean
}

export interface SaveData {
  done: string[]
  at: { m: string; step: number; pose: Pose } | null
}

const KEY = 'jhapta.save.1'

export function loadSave(): SaveData {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const at = s?.at
    const ok = at && typeof at.m === 'string' && Number.isInteger(at.step) && at.pose && Number.isFinite(at.pose.x) && Number.isFinite(at.pose.z)
    return { done: Array.isArray(s?.done) ? s.done.filter((d: unknown) => typeof d === 'string') : [], at: ok ? at : null }
  } catch {
    return { done: [], at: null }
  }
}

export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage full or blocked: progress just isn't kept
  }
}
