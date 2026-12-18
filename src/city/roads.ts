import type { MapData } from '../world/mapdata'
import type { Collision } from '../world/collision'
import { WALK, type Surface } from '../world/surface'

// The street network for traffic and pedestrians, from the map's road centrelines (metres; x = east, z = south).
// Traffic: directed edges between junctions (one-way roads only one way), inside the playable box so nothing
// drives through the blocked exits. Pedestrians: footpath lines beside each road, kept where they lie on
// footpath and clear of buildings.

const DRIVE = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street'])
const CRUISE: Record<string, number> = { trunk: 11, primary: 11, primary_link: 9, secondary: 10, secondary_link: 8, tertiary: 9, tertiary_link: 8, residential: 7, unclassified: 7, living_street: 4.5 }

export interface Edge {
  a: number // node indices
  b: number
  pts: Float32Array // centreline a -> b, flat x, z
  len: number
  w: number // carriageway width
  oneway: boolean
  cruise: number // m/s
}

export interface Junction {
  x: number
  z: number
  out: Edge[]
}

export interface WalkLine {
  pts: Float32Array
  len: number
  next: number[][] // per end (0: start, 1: end): lines that start or end near it, encoded as index * 2 + which end
}

export interface Roads {
  nodes: Junction[]
  edges: Edge[]
  walks: WalkLine[]
}

const key = (x: number, z: number) => `${x},${z}`

export function buildRoads(map: MapData, col: Collision, surface: Surface): Roads {
  const P = map.play, M = 8
  const inside = (x: number, z: number) => x > P.x0 + M && x < P.x1 - M && z > P.z0 + M && z < P.z1 - M
  const roads = map.roads.filter((r) => DRIVE.has(map.types[r.t]))
  // points shared by roads are junctions; road ends are nodes too
  const uses = new Map<string, number>()
  for (const r of roads)
    for (let i = 0; i < r.p.length; i += 2) {
      const k = key(r.p[i], r.p[i + 1])
      uses.set(k, (uses.get(k) ?? 0) + (i === 0 || i === r.p.length - 2 ? 2 : 1))
    }
  const nodes: Junction[] = []
  const index = new Map<string, number>()
  const node = (x: number, z: number) => {
    const k = key(x, z)
    let i = index.get(k)
    if (i === undefined) {
      i = nodes.length
      index.set(k, i)
      nodes.push({ x: x / 10, z: z / 10, out: [] })
    }
    return i
  }
  const edges: Edge[] = []
  for (const r of roads) {
    const cruise = CRUISE[map.types[r.t]] ?? 7
    let start = 0
    for (let i = 2; i < r.p.length; i += 2) {
      if ((uses.get(key(r.p[i], r.p[i + 1])) ?? 0) < 2 && i < r.p.length - 2) continue
      const flat: number[] = []
      let ok = true
      for (let j = start; j <= i; j += 2) {
        const x = r.p[j] / 10, z = r.p[j + 1] / 10
        ok &&= inside(x, z)
        flat.push(x, z)
      }
      const a = node(r.p[start], r.p[start + 1]), b = node(r.p[i], r.p[i + 1])
      start = i
      if (!ok || a === b) continue
      const fwd = Float32Array.from(flat)
      const len = polyLength(fwd)
      if (len < 2) continue
      const e: Edge = { a, b, pts: fwd, len, w: r.w, oneway: !!r.o, cruise }
      edges.push(e)
      nodes[a].out.push(e)
      if (!r.o) {
        const rev = new Float32Array(fwd.length)
        for (let j = 0; j < fwd.length; j += 2) {
          rev[j] = fwd[fwd.length - 2 - j]
          rev[j + 1] = fwd[fwd.length - 1 - j]
        }
        const er: Edge = { a: b, b: a, pts: rev, len, w: r.w, oneway: false, cruise }
        edges.push(er)
        nodes[b].out.push(er)
      }
    }
  }

  // footpath lines: each side of every road with a footpath, split where they leave the footpath
  const walks: WalkLine[] = []
  for (const r of map.roads) {
    if (r.fp < 1.2) continue
    const pts = Float32Array.from(r.p, (v) => v / 10)
    for (const side of [1, -1]) {
      const off = offsetLine(pts, side * (r.w / 2 + r.fp * 0.55))
      let run: number[] = []
      const flush = () => {
        if (run.length >= 4) {
          const f = Float32Array.from(run)
          const len = polyLength(f)
          if (len > 12) walks.push({ pts: f, len, next: [[], []] })
        }
        run = []
      }
      // resample every 3 m so the checks catch buildings between the road's points
      for (const [x, z] of resample(off, 3)) {
        if (inside(x, z) && surface.kind(x, z) === WALK && !col.inside(x, z)) run.push(x, z)
        else flush()
      }
      flush()
    }
  }
  // which lines continue from each end (within 14 m: across a side street, or round a corner)
  for (let i = 0; i < walks.length; i++)
    for (let e = 0; e < 2; e++) {
      const p = walks[i].pts, ex = e ? p[p.length - 2] : p[0], ez = e ? p[p.length - 1] : p[1]
      for (let j = 0; j < walks.length; j++) {
        if (j === i) continue
        const q = walks[j].pts
        if (Math.hypot(q[0] - ex, q[1] - ez) < 14) walks[i].next[e].push(j * 2)
        if (Math.hypot(q[q.length - 2] - ex, q[q.length - 1] - ez) < 14) walks[i].next[e].push(j * 2 + 1)
      }
    }
  return { nodes, edges, walks }
}

export function polyLength(p: Float32Array) {
  let l = 0
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
  return l
}

// A polyline moved sideways: positive = to the left of travel (where traffic keeps, in Pakistan).
// Left of the direction (dx, dz) in this map (x east, z south, y up) is (dz, -dx).
export function offsetLine(p: Float32Array, d: number) {
  const n = p.length / 2, out = new Float32Array(p.length)
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1)
    let ax = p[i * 2] - p[i0 * 2], az = p[i * 2 + 1] - p[i0 * 2 + 1]
    let bx = p[i1 * 2] - p[i * 2], bz = p[i1 * 2 + 1] - p[i * 2 + 1]
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1
    ax /= la; az /= la; bx /= lb; bz /= lb
    if (i === 0) { ax = bx; az = bz }
    if (i === n - 1) { bx = ax; bz = az }
    let nx = az + bz, nz = -(ax + bx)
    const ln = Math.hypot(nx, nz) || 1
    nx /= ln; nz /= ln
    const k = Math.min(2, 1 / Math.max(0.5, nx * az - nz * ax)) // mitre, capped at sharp corners
    out[i * 2] = p[i * 2] + nx * d * k
    out[i * 2 + 1] = p[i * 2 + 1] + nz * d * k
  }
  return out
}

export function* resample(p: Float32Array, step: number): Generator<[number, number]> {
  yield [p[0], p[1]]
  let carry = 0
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az
    const l = Math.hypot(dx, dz)
    let t = step - carry
    while (t <= l) {
      yield [ax + (dx * t) / l, az + (dz * t) / l]
      t += step
    }
    carry = l - (t - step)
  }
}

// Point and direction at distance s along a polyline (clamped).
export function along(p: Float32Array, s: number, out: { x: number; z: number; dx: number; dz: number }) {
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1]
    const l = Math.hypot(dx, dz)
    if (s <= l || i === p.length - 2) {
      const t = l > 0 ? Math.min(1, Math.max(0, s / l)) : 0
      out.x = p[i - 2] + dx * t
      out.z = p[i - 1] + dz * t
      out.dx = l > 0 ? dx / l : 1
      out.dz = l > 0 ? dz / l : 0
      return out
    }
    s -= l
  }
  out.x = p[0]
  out.z = p[1]
  out.dx = 1
  out.dz = 0
  return out
}
