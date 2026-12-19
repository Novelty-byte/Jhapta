// Turns saved OpenStreetMap data (../assets-raw/osm) into a compact map file in public/maps.
// Metres, x = east, z = south, origin at the area's anchor. All names are dropped:
// real shop names in the data must never reach the game.
// Run: node scripts/build-map.mjs [saddar|keamari]
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import ClipperLib from 'clipper-lib'

const AREAS = {
  saddar: {
    origin: [24.8621, 67.0295], // Empress Market
    box: { s: 24.853, w: 67.022, n: 24.865, e: 67.033 },
    margin: 150,
    landmarks: {
      empress: [24.8621, 67.0295],
      bohri: [24.8605, 67.0287],
      regal: [24.8605, 67.0244],
      zainab: [24.8556, 67.0285],
    },
  },
  keamari: {
    origin: [24.8225, 66.984],
    box: { s: 24.815, w: 66.975, n: 24.83, e: 66.993 },
    margin: 100,
    landmarks: {},
  },
}

const name = process.argv[2] || 'saddar'
const A = AREAS[name]
// The raw download lives outside the repository (assets-raw/osm, saved 17 Dec 2026 from the Overpass API).
// The committed output in public/maps is what the game uses; rebuilding needs that raw file.
const rawUrl = new URL(`../../assets-raw/osm/${name}.json`, import.meta.url)
const osm = JSON.parse(
  await readFile(rawUrl, 'utf8').catch(() => {
    console.error(`Missing ${rawUrl.pathname}: the raw OpenStreetMap file is kept outside the repository. public/maps/${name}.json is the committed result.`)
    process.exit(1)
  }),
)

// ---- projection (local equirectangular, metres) ----
const lat0 = (A.origin[0] * Math.PI) / 180
const mLat = 111132.92 - 559.82 * Math.cos(2 * lat0) + 1.175 * Math.cos(4 * lat0)
const mLon = 111412.84 * Math.cos(lat0) - 93.5 * Math.cos(3 * lat0) + 0.118 * Math.cos(5 * lat0)
const proj = (lat, lon) => [(lon - A.origin[1]) * mLon, -(lat - A.origin[0]) * mLat]

const [bx0, bz1] = proj(A.box.s, A.box.w)
const [bx1, bz0] = proj(A.box.n, A.box.e)
const play = { x0: bx0, z0: bz0, x1: bx1, z1: bz1 }
const ext = { x0: bx0 - A.margin, z0: bz0 - A.margin, x1: bx1 + A.margin, z1: bz1 + A.margin }

// ---- clipper helpers (centimetre integers) ----
const C = ClipperLib
const SC = 100
const toPath = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * SC), Y: Math.round(z * SC) }))
const rect = (r) => toPath([[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]])
function clip(type, subj, clipPaths, tree = false) {
  const c = new C.Clipper()
  c.AddPaths(subj, C.PolyType.ptSubject, true)
  if (clipPaths) c.AddPaths(clipPaths, C.PolyType.ptClip, true)
  const out = tree ? new C.PolyTree() : new C.Paths()
  c.Execute(type, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero)
  return out
}
const union = (paths) => clip(C.ClipType.ctUnion, paths, null)
function offsetLine(pts, d) {
  const co = new C.ClipperOffset(2, 0.25 * SC)
  co.AddPath(toPath(pts), C.JoinType.jtRound, C.EndType.etOpenRound)
  const out = new C.Paths()
  co.Execute(out, d * SC)
  return out
}
const dm = (p) => p.flatMap((q) => [Math.round(q.X / 10), Math.round(q.Y / 10)]) // cm -> dm
const exToJson = (ex) => ex.map((e) => [dm(e.outer), ...e.holes.map(dm)])

// ---- read OSM ----
const nodes = new Map()
for (const e of osm.elements) if (e.type === 'node') nodes.set(e.id, proj(e.lat, e.lon))
const ways = new Map()
for (const e of osm.elements) if (e.type === 'way') ways.set(e.id, e)
const wayPts = (w) => w.nodes.map((id) => nodes.get(id)).filter(Boolean)
const inExt = ([x, z], m = 0) => x > ext.x0 - m && x < ext.x1 + m && z > ext.z0 - m && z < ext.z1 + m

// Carriageway width (m) and footpath width per side, by road type.
const ROAD = {
  trunk: [10, 3], primary: [9, 3], primary_link: [6, 2.5], secondary: [8, 2.5], secondary_link: [6, 2],
  tertiary: [7, 2.5], tertiary_link: [6, 2], residential: [6, 2], unclassified: [6, 2],
  living_street: [5, 0], service: [4, 0], track: [3.5, 0], pedestrian: [6, 0], footway: [2.5, 0],
}
const TYPES = Object.keys(ROAD)
const WALK_ONLY = new Set(['pedestrian', 'footway'])

const roads = []
for (const w of ways.values()) {
  const t = w.tags || {}
  if (!ROAD[t.highway]) continue
  const pts = wayPts(w)
  if (pts.length < 2 || !pts.some((p) => inExt(p, 60))) continue
  let [width, fp] = ROAD[t.highway]
  const lanes = parseInt(t.lanes, 10)
  if (lanes > 0 && !WALK_ONLY.has(t.highway)) width = Math.max(width * 0.6, lanes * 3.2 + 0.6)
  const tagged = parseFloat(t.width)
  if (tagged > 1.5 && tagged < 40) width = tagged
  roads.push({ pts, width, fp, type: t.highway, oneway: t.oneway === 'yes' ? 1 : 0 })
}

// ---- paved areas ----
const carriage = []
const walkRaw = []
for (const r of roads) {
  if (WALK_ONLY.has(r.type)) walkRaw.push(...offsetLine(r.pts, r.width / 2))
  else {
    carriage.push(...offsetLine(r.pts, r.width / 2))
    if (r.fp > 0) walkRaw.push(...offsetLine(r.pts, r.width / 2 + r.fp))
  }
}
const extRect = [rect(ext)]
const roadArea = clip(C.ClipType.ctIntersection, union(carriage), extRect)
const walkArea = clip(C.ClipType.ctIntersection, clip(C.ClipType.ctDifference, union(walkRaw), roadArea), extRect)
const paved = union([...roadArea, ...walkArea])

// ---- green areas ----
const GREEN = (t) => t.landuse === 'grass' || t.leisure === 'park' || t.leisure === 'pitch' || t.natural === 'scrub'
const greenRaw = []
for (const w of ways.values()) {
  const t = w.tags || {}
  if (!GREEN(t) || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue
  greenRaw.push(toPath(wayPts(w)))
}
const greenArea = clip(C.ClipType.ctIntersection, clip(C.ClipType.ctDifference, union(greenRaw), paved), extRect)

// ---- Empress Market lot (hand-built in the game) ----
let empress = null
for (const w of ways.values()) {
  const t = w.tags || {}
  if (t.landuse === 'commercial' && /empress/i.test(t.name || '')) empress = wayPts(w)
}
const pointInPoly = (x, z, poly) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

// ---- road segment grid, for street-facing walls ----
const G = 25
const grid = new Map()
for (const r of roads) {
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i]
    const half = r.width / 2 + r.fp
    const gx0 = Math.floor(Math.min(a[0], b[0]) / G), gx1 = Math.floor(Math.max(a[0], b[0]) / G)
    const gz0 = Math.floor(Math.min(a[1], b[1]) / G), gz1 = Math.floor(Math.max(a[1], b[1]) / G)
    for (let gx = gx0; gx <= gx1; gx++)
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = gx + ',' + gz
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push([a, b, half])
      }
  }
}
function nearRoad(x, z) {
  const gx = Math.floor(x / G), gz = Math.floor(z / G)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const [a, b, half] of grid.get(gx + i + ',' + (gz + j)) || []) {
        const dx = b[0] - a[0], dz = b[1] - a[1]
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
        if (Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < half + 2.5) return true
      }
  return false
}

// ---- buildings ----
function hash(n) {
  let h = n % 2147483647
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
// Storage tanks: tagged as such, or (Keamari's tank farm, mostly traced as plain buildings) a round outline.
function isRound(pts) {
  if (pts.length < 12) return false
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const rs = pts.map(([x, z]) => Math.hypot(x - cx, z - cz))
  const mean = rs.reduce((s, r) => s + r, 0) / rs.length
  return mean > 3 && rs.every((r) => Math.abs(r - mean) < mean * 0.12)
}
const footprints = []
for (const w of ways.values()) {
  const t = w.tags || {}
  if (!t.building || t.building === 'no' || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue
  const pts = wayPts(w).slice(0, -1)
  const tank = t.man_made === 'storage_tank' || (name === 'keamari' && isRound(pts))
  footprints.push({ id: w.id, pts, levels: parseInt(t['building:levels'], 10), tank })
}
for (const e of osm.elements) {
  if (e.type !== 'relation' || !(e.tags || {}).building) continue
  for (const m of e.members) {
    const w = ways.get(m.ref)
    if (m.type !== 'way' || m.role !== 'outer' || !w || w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue
    footprints.push({ id: w.id, pts: wayPts(w).slice(0, -1), levels: parseInt(e.tags['building:levels'], 10) })
  }
}

// Filler blocks in a band outside the playable box: the saved data stops at the box edge,
// so these keep the city going into the haze behind the blockers. Marked x: 1 (no signs).
const FILL = 100
const taken = union([...paved, ...greenArea, ...footprints.map((f) => toPath(f.pts))])
let fillId = 1
for (let x = play.x0 - FILL; x < play.x1 + FILL; x += 26) {
  for (let z = play.z0 - FILL; z < play.z1 + FILL; z += 26) {
    const r = hash(fillId * 31 + 5)
    const w = 15 + hash(fillId * 17) * 8, d = 14 + hash(fillId * 13) * 9
    const lot = { x0: x + (26 - w) / 2, z0: z + (26 - d) / 2, x1: x + (26 + w) / 2, z1: z + (26 + d) / 2 }
    fillId++
    if (lot.x1 > play.x0 - 2 && lot.x0 < play.x1 + 2 && lot.z1 > play.z0 - 2 && lot.z0 < play.z1 + 2) continue
    if (r < 0.12) continue // an open plot now and then
    const pieces = clip(C.ClipType.ctDifference, [rect(lot)], taken)
    if (pieces.length !== 1 || Math.abs(C.Clipper.Area(pieces[0])) / (SC * SC) < 0.7 * w * d) continue
    footprints.push({ id: 900000000 + fillId, pts: pieces[0].map((p) => [p.X / SC, p.Y / SC]), levels: 3 + Math.floor(r * 5), filler: true })
  }
}

// Keamari's town blocks have almost no buildings in the data. The smaller empty blocks within sight of the yard
// get rows of low houses along their edges (generated, deterministic), leaving the big open port lots, the tank
// farm, the container yard's lot (built in the game) and the spawn corner open.
if (name === 'keamari') {
  const offsetPoly = (paths, d) => {
    const co = new C.ClipperOffset(2, 0.25 * SC)
    co.AddPaths(paths, C.JoinType.jtMiter, C.EndType.etClosedPolygon)
    const out = new C.Paths()
    co.Execute(out, d * SC)
    return out
  }
  const keepOpen = [
    rect({ x0: -380 - 95, z0: 289 - 85, x1: -380 + 95, z1: 289 + 85 }), // the yard (game) and room round it
    rect({ x0: play.x0, z0: play.z0, x1: play.x0 + 70, z1: play.z0 + 70 }), // where Shani lands before a mission places him
  ]
  const tanks = footprints.filter((f) => f.tank).map((f) => toPath(f.pts))
  const built = footprints.filter((f) => !f.tank).map((f) => toPath(f.pts))
  const blocked = union([...paved, ...greenArea, ...offsetPoly(built, 2), ...offsetPoly(tanks, 9), ...keepOpen])
  const tree = clip(C.ClipType.ctDifference, [rect(play)], blocked, true)
  let gid = 1, made = 0
  for (const ex of C.JS.PolyTreeToExPolygons(tree)) {
    const outer = ex.outer.map((p) => [p.X / SC, p.Y / SC])
    const area = Math.abs(C.Clipper.Area(ex.outer)) / (SC * SC)
    if (area < 150 || area > 16000) continue
    // only within sight of the yard (mission 6 is at night: the haze hides the rest)
    const bx = outer.reduce((t, p) => t + p[0], 0) / outer.length, bz = outer.reduce((t, p) => t + p[1], 0) / outer.length
    if (Math.hypot(bx + 380, bz - 289) > 520) continue
    // the block's own axes: the outline edge whose direction gives the smallest bounding box
    let best = null
    for (let i = 0; i < outer.length; i++) {
      const [ax, az] = outer[i], [bx, bz] = outer[(i + 1) % outer.length]
      const th = Math.atan2(bz - az, bx - ax), c = Math.cos(th), s = Math.sin(th)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const [x, z] of outer) { const u = x * c + z * s, v = -x * s + z * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v) }
      const a = (x1 - x0) * (y1 - y0)
      if (!best || a < best.a) best = { a, th, x0, x1, y0, y1 }
    }
    const short = Math.min(best.x1 - best.x0, best.y1 - best.y0)
    if (short < 8) continue
    const depth = Math.min(12, short / 2)
    const blockPaths = [ex.outer, ...ex.holes]
    const band = clip(C.ClipType.ctDifference, blockPaths, offsetPoly(blockPaths, -depth))
    // cut the band into plots on a grid along the block's axes
    const c = Math.cos(best.th), s = Math.sin(best.th)
    const toWorld = (u, v) => [u * c - v * s, u * s + v * c]
    let u = best.x0
    while (u < best.x1) {
      const w = 6.5 + hash(gid * 7919 + 13) * 4
      for (let v = best.y0; v < best.y1; v += depth) {
        const cell = toPath([toWorld(u, v), toWorld(u + w, v), toWorld(u + w, v + depth), toWorld(u, v + depth)])
        for (const piece of clip(C.ClipType.ctIntersection, band, [cell])) {
          const a = Math.abs(C.Clipper.Area(piece)) / (SC * SC)
          if (a < 30) continue
          const r = hash(gid * 131 + 7)
          footprints.push({ id: 800000000 + gid, pts: piece.map((p) => [p.X / SC, p.Y / SC]), levels: 2 + Math.floor(r * 3), generated: true })
          gid++
          made++
        }
      }
      u += w
      gid++
    }
  }
  console.log(`keamari: ${made} generated houses, ${tanks.length} tanks`)
}

const buildings = []
for (const f of footprints) {
  if (f.pts.length < 3) continue
  const cx = f.pts.reduce((s, p) => s + p[0], 0) / f.pts.length
  const cz = f.pts.reduce((s, p) => s + p[1], 0) / f.pts.length
  if (!inExt([cx, cz])) continue
  if (empress && pointInPoly(cx, cz, empress)) continue
  const pieces = clip(C.ClipType.ctDifference, [toPath(f.pts)], paved)
  let k = 0
  for (const piece of C.Clipper.CleanPolygons(pieces, 0.1 * SC)) {
    const area = C.Clipper.Area(piece) / (SC * SC)
    if (Math.abs(area) < 15) continue
    let ring = piece.map((p) => [p.X / SC, p.Y / SC])
    if (area < 0) ring.reverse() // counter-clockwise in x/z: outward normal of edge (dx,dz) is (dz,-dx)
    const seed = hash(f.id * 7 + k++)
    let floors = f.levels > 0 ? Math.min(f.levels, 14) : 0
    if (!floors) floors = Math.abs(area) < 80 ? 2 + Math.floor(seed * 3) : 3 + Math.floor(seed * 4)
    const shop = []
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz)
      if (len < 2.5) continue
      if (nearRoad((a[0] + b[0]) / 2 + (dz / len) * 1.5, (a[1] + b[1]) / 2 - (dx / len) * 1.5)) shop.push(i)
    }
    const b = { r: ring.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]), f: floors, s: +seed.toFixed(3), e: f.filler || f.tank || (f.generated && seed < 0.45) ? [] : shop }
    if (f.filler) b.x = 1
    if (f.tank) b.k = 1
    buildings.push(b)
  }
}

// ---- tiles ----
const T = 100
const tiles = []
for (let x = Math.floor(ext.x0 / T) * T; x < ext.x1; x += T) {
  for (let z = Math.floor(ext.z0 / T) * T; z < ext.z1; z += T) {
    const r = [rect({ x0: x, z0: z, x1: x + T, z1: z + T })]
    const part = (area) => exToJson(C.JS.PolyTreeToExPolygons(clip(C.ClipType.ctIntersection, area, r, true)))
    const base = exToJson(C.JS.PolyTreeToExPolygons(clip(C.ClipType.ctDifference, r, [...paved, ...greenArea], true)))
    tiles.push({ x, z, road: part(roadArea), walk: part(walkArea), green: part(greenArea), base })
  }
}

// ---- exits: where roads leave the playable box ----
const exits = []
for (const r of roads) {
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i]
    const ina = a[0] > play.x0 && a[0] < play.x1 && a[1] > play.z0 && a[1] < play.z1
    const inb = b[0] > play.x0 && b[0] < play.x1 && b[1] > play.z0 && b[1] < play.z1
    if (ina === inb) continue
    const [p, q] = ina ? [a, b] : [b, a] // p inside, q outside
    let t = 1
    for (const [axis, lim] of [[0, play.x0], [0, play.x1], [1, play.z0], [1, play.z1]]) {
      const d = q[axis] - p[axis]
      if (!d) continue
      const s = (lim - p[axis]) / d
      if (s >= 0 && s < t) {
        const o = 1 - axis
        const v = p[o] + s * (q[o] - p[o])
        if (v >= (o ? play.z0 : play.x0) && v <= (o ? play.z1 : play.x1)) t = s
      }
    }
    const x = p[0] + t * (q[0] - p[0]), z = p[1] + t * (q[1] - p[1])
    const len = Math.hypot(p[0] - q[0], p[1] - q[1])
    exits.push({ x: +x.toFixed(1), z: +z.toFixed(1), dx: +((p[0] - q[0]) / len).toFixed(3), dz: +((p[1] - q[1]) / len).toFixed(3), w: r.width, fp: r.fp, t: TYPES.indexOf(r.type) })
  }
}

const round1 = (v) => Math.round(v * 10) / 10
const out = {
  name,
  origin: A.origin,
  play: Object.fromEntries(Object.entries(play).map(([k, v]) => [k, round1(v)])),
  ext: Object.fromEntries(Object.entries(ext).map(([k, v]) => [k, round1(v)])),
  types: TYPES,
  tile: T,
  tiles,
  buildings,
  roads: roads.map((r) => ({ p: r.pts.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]), w: r.width, fp: r.fp, t: TYPES.indexOf(r.type), o: r.oneway })),
  exits,
  empress: empress ? empress.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]) : null,
  landmarks: Object.fromEntries(Object.entries(A.landmarks).map(([k, [la, lo]]) => [k, proj(la, lo).map(round1)])),
}
await mkdir(new URL('../public/maps/', import.meta.url), { recursive: true })
const json = JSON.stringify(out)
await writeFile(new URL(`../public/maps/${name}.json`, import.meta.url), json)
console.log(`${name}: ${buildings.length} buildings, ${roads.length} roads, ${tiles.length} tiles, ${exits.length} exits, ${(json.length / 1024).toFixed(0)} KB`)
console.log('play', out.play, 'ext', out.ext)
