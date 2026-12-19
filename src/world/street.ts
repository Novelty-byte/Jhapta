import * as THREE from 'three'
import { GeoBuilder, rng, STYLE, type Vec3 } from './builder'
import { at } from './props'
import { ROAD, WALK, type Surface } from './surface'
import type { Collision } from './collision'
import type { MapData } from './mapdata'

// Street life that stands still (plan section 14, density): rows of parked bikes along the kerbs, handcarts and
// stalls on the footpaths (each gets a vendor), laundry on the upper floors and electricity wires sagging across
// the streets. Cloth and wires carry a sway weight (material.ts) so they move in the wind. Own random stream.

export type StallKind = 'fruit' | 'corn' | 'chai' | 'phone'
export interface Stall {
  x: number
  z: number
  h: number // the vendor faces this way (towards the street)
  kind: StallKind
}

const C = (hex: number) => new THREE.Color(hex)
const solid = (seed = 0, sway = 0): [number, number, number, number] => [0, STYLE.solid, seed, sway]
const BIKE = [0xb71c1c, 0xb71c1c, 0xa01818, 0x1d1d1f, 0x1d1d1f, 0x263c73, 0x8e1b1b, 0x9a9c9e, 0x1f5fa8, 0x23402c].map(C)
const DARK = C(0x151515)
const GREY = C(0x5a5a58)
const CHROME = C(0xb0b0aa)
const WOOD = C(0x7a5a3a)
const WIRE = C(0x121212)
const CLOTH = [0xe9e4d8, 0x9fb7c9, 0xc23b32, 0x2f5fa0, 0xe2c23a, 0x3d6b3a, 0xd8a7b5, 0x5a3e2b, 0xffffff, 0x6a1b9a].map(C)
const FRUIT = { banana: C(0xe2c03a), orange: C(0xe8862a), guava: C(0x8db04a), onion: C(0x9a3a5a) }
const BOXES = [0xc62828, 0x1565c0, 0xf9a825, 0x2e7d32, 0xeeeeee, 0x212121].map(C)
const UMBRELLA = [C(0x1565c0), C(0xeeeeee)]
const WHEEL = new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2)
const LUMP = new THREE.IcosahedronGeometry(1, 0)
const CYL = new THREE.CylinderGeometry(1, 1, 1, 8)
const CONE = new THREE.ConeGeometry(1, 1, 8)
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler(0, 0, 0, 'YXZ') // heading first, then lean about the object's own axes
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const place = (x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, rx = 0, rz = 0) =>
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz))

// A parked 70 cc bike on its side stand (local x = forward), about 450 triangles: spoked-looking wheels, an
// open frame round the engine, a teardrop tank, a padded seat, a round headlamp.
const PILL = new THREE.SphereGeometry(1, 8, 5)
const LAMP8 = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2)
const LENS = C(0xe8e2cc)
const SPOKES = C(0x5f5f5b) // a wheel's spokes seen at once, darker than its chrome
function parkedBike(g: GeoBuilder, base: THREE.Matrix4, paint: THREE.Color) {
  base = base.clone()
  const scaled = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) =>
    at(base, x, y, z, rx, ry, rz).multiply(new THREE.Matrix4().makeScale(sx, sy, sz))
  for (const x of [0.6, -0.6]) {
    g.geometry(WHEEL, scaled(x, 0.29, 0, 0.29, 0.29, 0.07), DARK, solid())
    g.geometry(WHEEL, scaled(x, 0.29, 0, 0.21, 0.21, 0.075), SPOKES, solid())
  }
  g.box(at(base, 0.05, 0.2, 0), 0.3, 0.22, 0.2, GREY, solid()) // engine
  g.box(at(base, 0.17, 0.58, 0, 0, 0, 0.656), 0.82, 0.05, 0.05, paint, solid()) // backbone, steering head to the swingarm
  g.geometry(PILL, scaled(0.24, 0.67, 0, 0.22, 0.09, 0.12, 0, 0, -0.1), paint, solid()) // tank
  g.box(at(base, -0.16, 0.47, 0), 0.22, 0.2, 0.19, paint, solid()) // side covers
  g.geometry(PILL, scaled(-0.22, 0.73, 0, 0.33, 0.05, 0.12), DARK, solid()) // seat
  for (const z of [0.1, -0.1]) {
    g.box(at(base, -0.3, 0.29, z, 0, 0, 0.12), 0.6, 0.03, 0.03, DARK, solid()) // swingarm
    g.box(at(base, -0.45, 0.47, z, 0, 0, 1.04), 0.39, 0.035, 0.035, CHROME, solid()) // shock
  }
  g.box(at(base, 0.56, 0.3, 0, 0, 0, 0.35), 0.06, 0.62, 0.12, CHROME, solid()) // fork
  g.box(at(base, 0.5, 0.92, 0), 0.05, 0.03, 0.66, CHROME, solid()) // handlebar
  g.geometry(LAMP8, scaled(0.64, 0.8, 0, 0.08, 0.08, 0.07, 0, Math.PI / 2), CHROME, solid()) // headlamp
  g.geometry(LAMP8, scaled(0.68, 0.8, 0, 0.068, 0.068, 0.01, 0, Math.PI / 2), LENS, solid())
  g.box(at(base, -0.62, 0.56, 0), 0.4, 0.03, 0.18, DARK, solid()) // carrier
  g.box(at(base, -0.62, 0.5, 0, 0, 0, -0.25), 0.42, 0.02, 0.12, paint, solid()) // rear mudguard
  g.box(at(base, 0.62, 0.62, 0), 0.32, 0.03, 0.12, paint, solid()) // front mudguard
  g.box(at(base, -0.25, 0.22, -0.13), 0.62, 0.06, 0.06, CHROME, solid()) // exhaust
}

function lumps(g: GeoBuilder, x: number, y: number, z: number, ry: number, w: number, d: number, col: THREE.Color, size: number, n: number, rnd: () => number, stretch = 1) {
  const c = Math.cos(ry), s = Math.sin(ry)
  for (let i = 0; i < n; i++) {
    const a = (rnd() - 0.5) * w, b = (rnd() - 0.5) * d
    g.geometry(LUMP, place(x + a * c + b * s, y + rnd() * size, z - a * s + b * c, rnd() * 6, size * stretch, size, size, rnd(), rnd()), col.clone().multiplyScalar(0.8 + rnd() * 0.35), solid(rnd()))
  }
}

// Handcart (thela) or stall, long side along the street (local x along the kerb), at ground height y.
function stall(g: GeoBuilder, x: number, y: number, z: number, ry: number, kind: StallKind, rnd: () => number) {
  const base = place(x, y, z, ry, 1, 1, 1).clone()
  if (kind === 'fruit' || kind === 'corn') {
    g.box(at(base, 0, 0.82, 0), 1.8, 0.07, 0.9, WOOD, solid(rnd()))
    for (const zz of [0.44, -0.44]) g.box(at(base, 0, 0.89, zz), 1.8, 0.08, 0.04, WOOD, solid())
    for (const zz of [0.52, -0.52]) g.geometry(WHEEL, at(base, 0.2, 0.36, zz).multiply(new THREE.Matrix4().makeScale(0.36, 0.36, 0.05)), DARK, solid())
    g.box(at(base, -1.15, 0.8, 0), 0.6, 0.05, 0.6, WOOD, solid())
    g.box(at(base, 0.82, 0, 0), 0.06, 0.82, 0.06, WOOD, solid())
    if (kind === 'fruit') {
      lumps(g, x, y + 0.92, z, ry, 1.5, 0.7, rnd() < 0.5 ? FRUIT.banana : FRUIT.orange, 0.09, 26, rnd, 1.8)
      lumps(g, x, y + 0.92, z, ry, 1.5, 0.7, rnd() < 0.5 ? FRUIT.guava : FRUIT.onion, 0.07, 14, rnd)
    } else {
      g.box(at(base, 0.35, 0.9, 0), 0.7, 0.08, 0.6, DARK, solid())
      lumps(g, x + Math.cos(ry) * 0.35, y + 0.98, z - Math.sin(ry) * 0.35, ry, 0.55, 0.45, C(0xd84315), 0.03, 10, rnd)
      lumps(g, x - Math.cos(ry) * 0.4, y + 0.92, z + Math.sin(ry) * 0.4, ry, 0.7, 0.6, C(0xe0b030), 0.06, 16, rnd, 2.4)
    }
  } else {
    // table with a cloth, a striped umbrella
    g.box(at(base, 0, 0.72, 0), 1.3, 0.05, 0.75, kind === 'chai' ? WOOD : C(0x1f4f8a), solid(rnd()))
    for (const [a, b] of [[0.6, 0.33], [-0.6, 0.33], [0.6, -0.33], [-0.6, -0.33]]) g.box(at(base, a, 0, b), 0.05, 0.72, 0.05, WOOD, solid())
    g.box(at(base, 0, 0, -0.2), 0.04, 2.0, 0.04, CHROME, solid())
    g.geometry(CONE, place(x, y + 2.15, z, ry, 1.1, 0.4, 1.1), UMBRELLA[0], solid())
    g.geometry(CONE, place(x, y + 2.38, z, ry, 0.22, 0.1, 0.22), UMBRELLA[1], solid())
    if (kind === 'chai') {
      g.geometry(CYL, place(x - Math.cos(ry) * 0.3, y + 0.77 + 0.14, z + Math.sin(ry) * 0.3, 0, 0.14, 0.28, 0.14), C(0x9a9a92), solid())
      g.geometry(CYL, place(x - Math.cos(ry) * 0.3, y + 0.77, z + Math.sin(ry) * 0.3, 0, 0.18, 0.06, 0.18), DARK, solid())
      for (let i = 0; i < 6; i++) g.geometry(CYL, place(x + Math.cos(ry) * (0.1 + i * 0.08), y + 0.8, z - Math.sin(ry) * (0.1 + i * 0.08) + 0.12, 0, 0.03, 0.07, 0.03), C(0xf0ece0), solid())
      g.box(at(base, 0, 0.42, 1.0), 1.4, 0.06, 0.32, WOOD, solid())
    } else {
      for (let i = 0; i < 14; i++) g.box(at(base, -0.55 + (i % 7) * 0.18, 0.77, i < 7 ? 0.15 : -0.12), 0.12, 0.05 + rnd() * 0.06, 0.18, BOXES[Math.floor(rnd() * BOXES.length)], solid(rnd()))
    }
  }
}

type Info = [number, number, number, number]
const W0: Vec3 = [0, 0, 0]
// A triangle seen from both sides, each vertex with its own info (sway weight), wound to face each normal.
function tri2(g: GeoBuilder, p: Vec3, q: Vec3, r: Vec3, n: Vec3, col: THREE.Color, ip: Info, iq: Info, ir: Info) {
  for (const k of [1, -1]) {
    const nn: Vec3 = [n[0] * k, n[1] * k, n[2] * k]
    const cx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1])
    const cy = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])
    const cz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    const ok = cx * nn[0] + cy * nn[1] + cz * nn[2] >= 0
    g.vert(p, nn, col, W0, ip)
    g.vert(ok ? q : r, nn, col, W0, ok ? iq : ir)
    g.vert(ok ? r : q, nn, col, W0, ok ? ir : iq)
  }
}

// A cloth hanging from a line: top fixed, bottom swaying.
function cloth(g: GeoBuilder, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, col: THREE.Color, seed: number) {
  const a: Vec3 = [x - tx * w / 2, y, z - tz * w / 2], b: Vec3 = [x + tx * w / 2, y, z + tz * w / 2]
  const c: Vec3 = [b[0], y - h, b[2]], d: Vec3 = [a[0], y - h, a[2]]
  const n: Vec3 = [tz, 0, -tx]
  const top = solid(seed, 0), bot = solid(seed, 0.07)
  tri2(g, a, b, c, n, col, top, top, bot)
  tri2(g, a, c, d, n, col, top, bot, bot)
}

// A sagging wire from a to b: two crossed ribbons per segment, the middle swaying most.
function wire(g: GeoBuilder, a: Vec3, b: Vec3, sag: number, seed: number) {
  const N = 8
  const pt = (t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1
  const sx = (-dz / l) * 0.014, sz = (dx / l) * 0.014
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N
    const p = pt(t0), q = pt(t1)
    const i0 = solid(seed, 0.12 * Math.sin(Math.PI * t0)), i1 = solid(seed, 0.12 * Math.sin(Math.PI * t1))
    // a flat ribbon (seen from below) and an upright one (seen from the side)
    for (const [ox, oy, oz, n] of [[sx, 0, sz, [0, -1, 0] as Vec3], [0, 0.014, 0, [-dz / l, 0, dx / l] as Vec3]] as const) {
      const v = (pp: Vec3, s: number): Vec3 => [pp[0] + ox * s, pp[1] + oy * s, pp[2] + oz * s]
      tri2(g, v(p, -1), v(q, -1), v(q, 1), n, WIRE, i0, i1, i1)
      tri2(g, v(p, -1), v(q, 1), v(p, 1), n, WIRE, i0, i1, i0)
    }
  }
}

export function buildStreet(map: MapData, nearTile: (x: number, z: number) => GeoBuilder, midTile: (x: number, z: number) => GeoBuilder, surface: Surface, col: Collision): Stall[] {
  const rnd = rng(0.2717)
  const P = map.play
  const inPlay = (x: number, z: number) => x > P.x0 + 10 && x < P.x1 - 10 && z > P.z0 + 10 && z < P.z1 - 10
  const stalls: Stall[] = []
  const kinds: StallKind[] = ['fruit', 'fruit', 'corn', 'chai', 'phone']
  const BIG = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified'])
  let lastStall = -1e9
  let run = 0 // metres of kerb walked so far, to space the stalls out

  for (const r of map.roads) {
    if (!BIG.has(map.types[r.t])) continue
    const pts = r.p.map((v) => v / 10)
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], az = pts[i - 1], bx = pts[i], bz = pts[i + 1]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 1) continue
      const dx = (bx - ax) / L, dz = (bz - az) / L
      for (let t = 6; t < L - 6; t += 8) {
        run += 8
        const cx = ax + dx * t, cz = az + dz * t
        if (!inPlay(cx, cz)) continue
        for (const side of [1, -1]) {
          const nx = dz * side, nz = -dx * side // left of the road's direction when side = 1
          const roll = rnd()
          // a row of parked bikes on the road edge (wide enough roads only)
          if (roll < 0.12 && r.w >= 7.5) {
            const n = 3 + Math.floor(rnd() * 5)
            const edge = r.w / 2 - 0.85
            for (let k = 0; k < n; k++) {
              const s = t - n * 0.45 + k * 0.9
              if (s < 3 || s > L - 3) continue
              const x = ax + dx * s + nx * edge, z = az + dz * s + nz * edge
              if (surface.kind(x, z) !== ROAD || col.inside(x, z)) continue
              const h = Math.atan2(nx, nz) + (side > 0 ? 0.9 : -0.9) + (rnd() - 0.5) * 0.25 // nose to the kerb, angled
              parkedBike(nearTile(x, z), place(x, 0, z, h - Math.PI / 2, 1, 1, 1, 0.12 * (rnd() < 0.5 ? 1 : -1)), BIKE[Math.floor(rnd() * BIKE.length)])
              col.addCircle(x, z, 0.45)
            }
          } else if (roll < 0.16 && r.fp >= 2.5 && run - lastStall > 40) {
            // a handcart or stall on the footpath, the vendor between it and the shops
            const off = r.w / 2 + Math.min(1.3, r.fp * 0.4)
            const x = cx + nx * off, z = cz + nz * off
            const vx = cx + nx * (off + 0.95), vz = cz + nz * (off + 0.95)
            if (surface.kind(x, z) !== WALK || col.inside(x, z) || col.inside(vx, vz) || surface.kind(vx, vz) !== WALK) continue
            const kind = kinds[Math.floor(rnd() * kinds.length)]
            stall(nearTile(x, z), x, surface.height(x, z), z, Math.atan2(dx, dz) - Math.PI / 2, kind, rnd)
            col.addCircle(x, z, 0.8)
            stalls.push({ x: vx, z: vz, h: Math.atan2(-nx, -nz), kind })
            lastStall = run
          }
        }
        // wires across the street, building to building
        if (rnd() < 0.22) {
          const nx = dz, nz = -dx
          const half = r.w / 2 + r.fp + 0.4
          const e1x = cx + nx * half, e1z = cz + nz * half, e2x = cx - nx * half, e2z = cz - nz * half
          if (col.inside(e1x + nx * 1.2, e1z + nz * 1.2) && col.inside(e2x - nx * 1.2, e2z - nz * 1.2) && !col.inside(e1x, e1z) && !col.inside(e2x, e2z)) {
            const n = 2 + Math.floor(rnd() * 4)
            for (let k = 0; k < n; k++) {
              const y1 = 5.2 + rnd() * 2.6, y2 = 5.2 + rnd() * 2.6, j = (rnd() - 0.5) * 2.5
              wire(midTile(cx, cz), [e1x + dx * j, y1, e1z + dz * j], [e2x + dx * (j + (rnd() - 0.5) * 3), y2, e2z + dz * (j + (rnd() - 0.5) * 3)], 0.25 + rnd() * 0.6, rnd())
            }
          }
        }
      }
    }
  }

  // laundry on the upper floors of street-facing walls
  for (const b of map.buildings) {
    if (b.x || b.f < 2) continue
    const n = b.r.length / 2
    for (const i of b.e) {
      if (rnd() > 0.07) continue
      const ax = b.r[i * 2] / 10, az = b.r[i * 2 + 1] / 10
      const j = (i + 1) % n
      const bx = b.r[j * 2] / 10, bz = b.r[j * 2 + 1] / 10
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 5) continue
      const tx = (bx - ax) / L, tz = (bz - az) / L
      const ox = tz * 0.55, oz = -tx * 0.55 // outward (rings are counter-clockwise)
      const floor = 1 + Math.floor(rnd() * Math.min(3, b.f - 1))
      const y = floor * 3.2 + 2.5
      const len = Math.min(L - 1, 2.5 + rnd() * 2.5)
      const s0 = 0.5 + rnd() * (L - len - 1)
      const x0 = ax + tx * s0 + ox, z0 = az + tz * s0 + oz
      if (!inPlay(x0, z0)) continue
      const g = midTile(x0, z0)
      wire(g, [x0, y, z0], [x0 + tx * len, y, z0 + tz * len], 0.06, rnd())
      for (let s = 0.25; s < len - 0.2; s += 0.45 + rnd() * 0.25) {
        const w = 0.35 + rnd() * 0.25, h = 0.45 + rnd() * 0.45
        cloth(g, x0 + tx * s, y - 0.05 * Math.sin((Math.PI * s) / len), z0 + tz * s, tx, tz, w, h, CLOTH[Math.floor(rnd() * CLOTH.length)], rnd())
        s += w * 0.5
      }
    }
  }
  return stalls
}
