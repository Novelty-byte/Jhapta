import * as THREE from 'three'
import { GeoBuilder, STYLE } from './builder'
import { LAYER } from './textures'

// Small things built into the merged tiles: weeds, potted plants, trees (trunks; leaves in one mesh) and rubbish.
const SOLID = (seed: number): [number, number, number, number] => [LAYER.concrete, STYLE.solid, seed, 0]
const WEED = [0x5d6b2a, 0x6f7a33, 0x4f5f26, 0x7d7a3c, 0x8a7f4a].map((c) => new THREE.Color(c))
const LEAF = [0x3f5a24, 0x4a6328, 0x55692d, 0x3a5222].map((c) => new THREE.Color(c))
const BARK = new THREE.Color(0x5a4c3e)
const POT = new THREE.Color(0x9a5a3a)
const BAG = [0x1d1d1f, 0x232a3a, 0xd8d8d2, 0x2f5fa0, 0xc0587a, 0x3d6b3a].map((c) => new THREE.Color(c))
const PAPER = [0xe8e4da, 0xc9b48c, 0x8a6a48, 0x3f74b5, 0xc23b32, 0xe2c23a, 0xffffff, 0x9fb7c9].map((c) => new THREE.Color(c))
const GLASS = [0x2f5a36, 0x6a4a2a, 0xb9c4c0].map((c) => new THREE.Color(c))
const CARDBOARD = new THREE.Color(0xa07c55)
const HEAP = new THREE.Color(0x5a5048)

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _g = new THREE.Vector3()
const _h = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const BAG_GEO = new THREE.IcosahedronGeometry(1, 0)
const LUMP_GEO = new THREE.IcosahedronGeometry(1, 0) // faceted, for small bushes and heaps
const BOTTLE_GEO = new THREE.CylinderGeometry(1, 1, 1, 5)

function place(x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number) {
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz))
}

// A tuft of weed blades. `lean` tilts the blades (used for plants growing out of walls).
export function tuft(geo: GeoBuilder, x: number, y: number, z: number, size: number, rnd: () => number, lean: [number, number] = [0, 0]) {
  const n = 3 + Math.floor(rnd() * 3)
  const col = WEED[Math.floor(rnd() * WEED.length)]
  const info = SOLID(rnd())
  const w0: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2
    const r = rnd() * 0.06 * size
    const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r
    const h = size * (0.5 + rnd() * 0.5)
    const tx = bx + (Math.cos(a) * 0.35 + lean[0]) * h, tz = bz + (Math.sin(a) * 0.35 + lean[1]) * h
    const ty = y + h * (lean[0] || lean[1] ? 0.55 : 1)
    const pw = 0.035 * size + 0.01
    const px = -Math.sin(a) * pw, pz = Math.cos(a) * pw
    const A: [number, number, number] = [bx - px, y, bz - pz]
    const B: [number, number, number] = [bx + px, y, bz + pz]
    const T: [number, number, number] = [tx, ty, tz]
    const c = col.clone().multiplyScalar(0.8 + rnd() * 0.4)
    // both sides, each lit with its own normal tilted up (blades read as lit from above)
    _g.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).cross(_h.set(T[0] - A[0], T[1] - A[1], T[2] - A[2])).normalize()
    const n1 = _h.copy(_g).addScaledVector(_up, 0.7).normalize().toArray() as [number, number, number]
    const n2 = _h.copy(_g).negate().addScaledVector(_up, 0.7).normalize().toArray() as [number, number, number]
    geo.vert(A, n1, c, w0, info); geo.vert(B, n1, c, w0, info); geo.vert(T, n1, c, w0, info)
    geo.vert(A, n2, c, w0, info); geo.vert(T, n2, c, w0, info); geo.vert(B, n2, c, w0, info)
  }
}

// A leafy bush or potted plant clump.
export function bush(geo: GeoBuilder, x: number, y: number, z: number, r: number, rnd: () => number) {
  const col = LEAF[Math.floor(rnd() * LEAF.length)].clone().multiplyScalar(0.85 + rnd() * 0.3)
  geo.geometry(LUMP_GEO, place(x, y + r * 0.8, z, rnd(), rnd() * 6, rnd(), r, r * 0.8, r), col, SOLID(rnd()))
}

export function pot(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  _m.makeRotationY(rnd() * 3).setPosition(x, y, z)
  geo.box(_m, 0.26, 0.26, 0.26, POT, [LAYER.concrete, STYLE.prop, rnd(), 0.26], undefined, 1 << 5)
  if (rnd() < 0.6) bush(geo, x, y + 0.2, z, 0.22 + rnd() * 0.12, rnd)
  else tuft(geo, x, y + 0.26, z, 0.5, rnd)
}

// Leaf canopies go into their own tiles (world.ts), drawn with a leaf texture; trunks and branches go into the
// world tiles. `trees` keeps each tree's crown (x, z, radius, height) for the shadows under them.
export interface Foliage {
  cards: (x: number, z: number) => GeoBuilder
  trees: [number, number, number, number][]
}

const LIMB_GEO = new THREE.CylinderGeometry(0.6, 1, 1, 6, 1, true).translate(0, 0.5, 0)
const W0: [number, number, number] = [0, 0, 0]
const UV_A: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
const UV_B: [number, number][] = [[0, 0], [0, 1], [1, 1], [1, 0]]

// A tapered limb from a to b.
function limb(geo: GeoBuilder, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, rnd: () => number) {
  _g.set(bx - ax, by - ay, bz - az)
  const len = _g.length()
  _q.setFromUnitVectors(_up, _g.divideScalar(len))
  _m.compose(_p.set(ax, ay, az), _q, _s.set(r, len, r))
  geo.geometry(LIMB_GEO, _m, BARK, [LAYER.concrete, STYLE.prop, rnd(), 1])
}

// A ball of leaf cards (both faces, lit as part of the crown: normals point out from its centre, the
// underside darker).
function cluster(f: Foliage, x: number, y: number, z: number, rad: number, cx: number, cy: number, cz: number, R: number, tint: THREE.Color, rnd: () => number) {
  const cards = f.cards(cx, cz)
  for (let i = 0; i < 9; i++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, d = Math.cbrt(rnd()) * rad, k = Math.sqrt(1 - u * u)
    const px = x + k * Math.cos(t) * d, py = y + u * d * 0.7, pz = z + k * Math.sin(t) * d
    const half = 0.95 + rnd() * 0.5
    _q.setFromEuler(_e.set(rnd() * 6, rnd() * 6, rnd() * 6))
    const a = _g.set(1, 0, 0).applyQuaternion(_q).multiplyScalar(half)
    const b = _h.set(0, 1, 0).applyQuaternion(_q).multiplyScalar(half)
    const A: [number, number, number] = [px - a.x - b.x, py - a.y - b.y, pz - a.z - b.z]
    const B: [number, number, number] = [px + a.x - b.x, py + a.y - b.y, pz + a.z - b.z]
    const C: [number, number, number] = [px + a.x + b.x, py + a.y + b.y, pz + a.z + b.z]
    const D: [number, number, number] = [px - a.x + b.x, py - a.y + b.y, pz - a.z + b.z]
    const n = _p.set(px - cx, py - cy + R * 0.3, pz - cz).normalize().toArray() as [number, number, number]
    const lift = Math.min(1, Math.max(0, (py - (cy - R * 0.6)) / (R * 1.4)))
    const col = tint.clone().multiplyScalar((0.7 + 0.45 * lift) * (0.9 + rnd() * 0.2))
    const info: [number, number, number, number] = [0, STYLE.solid, 0, 0]
    cards.quad(A, B, C, D, n, col, W0, W0, W0, W0, info, UV_A)
    cards.quad(A, D, C, B, n, col, W0, W0, W0, W0, info, UV_B)
  }
}

// A neem-like street tree: a trunk forking into a few branches, a crown of leaf clusters at their ends.
export function tree(geo: GeoBuilder, f: Foliage, x: number, y: number, z: number, rnd: () => number) {
  const h = 2.0 + rnd() * 1.2 // height of the fork
  const r = 0.13 + rnd() * 0.07
  const fx = x + (rnd() - 0.5) * 0.5, fy = y + h, fz = z + (rnd() - 0.5) * 0.5
  limb(geo, x, y - 0.05, z, fx, fy, fz, r, rnd)
  const R = 2.0 + rnd() * 1.3 // crown radius
  const cy = fy + R * 0.75
  const tint = LEAF[Math.floor(rnd() * LEAF.length)].clone().multiplyScalar(1.3 + rnd() * 0.35)
  const nb = 3 + Math.floor(rnd() * 3)
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rnd() * 0.8
    const d = R * (0.45 + rnd() * 0.3)
    const ex = fx + Math.cos(a) * d, ey = cy + (rnd() - 0.3) * R * 0.5, ez = fz + Math.sin(a) * d
    limb(geo, fx, fy - 0.15, fz, ex, ey, ez, r * 0.55, rnd)
    cluster(f, ex, ey, ez, R * 0.55, fx, cy, fz, R, tint, rnd)
  }
  cluster(f, fx, cy + R * 0.35, fz, R * 0.6, fx, cy, fz, R, tint, rnd)
  f.trees.push([fx, fz, R, cy])
  return h
}

// A canopy of leaflets on a clear background, drawn once: twigs, then many narrow neem-like leaflets, denser
// in the middle so the card's edge is ragged.
function leafTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  let seed = 0.61
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  g.strokeStyle = '#4a3c2c'
  g.lineWidth = 2
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2
    g.beginPath()
    g.moveTo(S / 2, S / 2)
    g.quadraticCurveTo(S / 2 + Math.cos(a + 0.4) * S * 0.2, S / 2 + Math.sin(a + 0.4) * S * 0.2, S / 2 + Math.cos(a) * S * 0.42, S / 2 + Math.sin(a) * S * 0.42)
    g.stroke()
  }
  for (let i = 0; i < 1500; i++) {
    const rr = Math.pow(rnd(), 0.85) * S * 0.47, a = rnd() * Math.PI * 2
    const l = 6 + rnd() * 7, w = 1.8 + rnd() * 1.5
    g.fillStyle = `hsl(${76 + rnd() * 24}, ${38 + rnd() * 24}%, ${20 + rnd() * 30}%)`
    g.save()
    g.translate(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr)
    g.rotate(rnd() * Math.PI)
    g.beginPath()
    g.ellipse(0, 0, l, w, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function shadowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 6, 32, 32, 32)
  grd.addColorStop(0, 'rgba(0,0,0,0.42)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export const leafMaterial = () => new THREE.MeshLambertMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.5, alphaToCoverage: true })

// A soft shadow on the ground under each tree, thrown away from the sun.
export function treeShadows(f: Foliage, sunDir: THREE.Vector3) {
  const sh = new GeoBuilder()
  const hx = -sunDir.x, hz = -sunDir.z, hl = Math.hypot(hx, hz) || 1
  const dx = hx / hl, dz = hz / hl
  const up: [number, number, number] = [0, 1, 0]
  for (const [x, z, R, cy] of f.trees) {
    const cx = x + dx * cy * 0.55, cz = z + dz * cy * 0.55
    const L = R * 1.5, W = R * 1.05
    const y = 0.035
    const A: [number, number, number] = [cx - dx * L - dz * W, y, cz - dz * L + dx * W]
    const B: [number, number, number] = [cx + dx * L - dz * W, y, cz + dz * L + dx * W]
    const C: [number, number, number] = [cx + dx * L + dz * W, y, cz + dz * L - dx * W]
    const D: [number, number, number] = [cx - dx * L + dz * W, y, cz - dz * L - dx * W]
    const flip = (B[0] - A[0]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[0] - A[0]) > 0 // keep it facing up
    if (flip) sh.quad(A, D, C, B, up, new THREE.Color(1, 1, 1), W0, W0, W0, W0, [0, 0, 0, 0], UV_B)
    else sh.quad(A, B, C, D, up, new THREE.Color(1, 1, 1), W0, W0, W0, W0, [0, 0, 0, 0], UV_A)
  }
  const shadows = new THREE.Mesh(sh.build(true), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  shadows.renderOrder = 1
  shadows.frustumCulled = false
  return shadows
}

// Scattered litter: wrappers and paper lying flat, now and then a bottle or a plastic bag.
export function litter(geo: GeoBuilder, x: number, y: number, z: number, spread: number, count: number, rnd: () => number) {
  const up: [number, number, number] = [0, 1, 0]
  const w0: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < count; i++) {
    const px = x + (rnd() - 0.5) * spread * 2, pz = z + (rnd() - 0.5) * spread * 2
    const k = rnd()
    if (k < 0.8) {
      const s = 0.06 + rnd() * 0.16
      const a = rnd() * Math.PI
      const ca = Math.cos(a) * s, sa = Math.sin(a) * s
      const ly = y + 0.012 + rnd() * 0.004
      const col = PAPER[Math.floor(rnd() * PAPER.length)].clone().multiplyScalar(0.75 + rnd() * 0.25)
      geo.quad([px - ca + sa * 0.6, ly, pz - sa - ca * 0.6], [px + ca + sa * 0.6, ly, pz + sa - ca * 0.6], [px + ca - sa * 0.6, ly, pz + sa + ca * 0.6], [px - ca - sa * 0.6, ly, pz - sa + ca * 0.6], up, col, w0, w0, w0, w0, SOLID(rnd()))
    } else if (k < 0.9) {
      geo.geometry(BOTTLE_GEO, place(px, y + 0.035, pz, 0, rnd() * 6, Math.PI / 2, 0.035, 0.22, 0.035), GLASS[Math.floor(rnd() * GLASS.length)], SOLID(rnd()))
    } else {
      bag(geo, px, y, pz, 0.12 + rnd() * 0.08, rnd)
    }
  }
}

export function bag(geo: GeoBuilder, x: number, y: number, z: number, r: number, rnd: () => number) {
  geo.geometry(BAG_GEO, place(x, y + r * 0.55, z, rnd(), rnd() * 6, rnd(), r, r * 0.65, r * 1.1), BAG[Math.floor(rnd() * BAG.length)].clone().multiplyScalar(0.8 + rnd() * 0.3), SOLID(rnd()))
}

// A rubbish heap against a wall: a low mound with bags, boxes and litter on and around it.
export function heap(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  const R = 0.7 + rnd() * 0.6
  geo.geometry(LUMP_GEO, place(x, y - R * 0.12, z, 0, rnd() * 6, 0, R, R * 0.35, R * 0.8), HEAP, [LAYER.dirt, STYLE.prop, rnd(), 1])
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * R * 0.8
    bag(geo, x + Math.cos(a) * d, y + 0.12 * (1 - d / R), z + Math.sin(a) * d * 0.8, 0.16 + rnd() * 0.12, rnd)
  }
  if (rnd() < 0.6) {
    _m.makeRotationY(rnd() * 3).setPosition(x + R * 0.7, y, z + (rnd() - 0.5) * R)
    geo.box(_m, 0.4 + rnd() * 0.2, 0.3, 0.35, CARDBOARD, [LAYER.concrete, STYLE.prop, rnd(), 0.4], undefined, 1 << 5)
  }
  litter(geo, x, y, z, R * 1.5, 10, rnd)
}

const TANK_GEO = new THREE.CylinderGeometry(0.92, 1, 1, 8, 1, true) // unit radius and height, centred; no caps
const TANK_TOP = new THREE.CircleGeometry(0.92, 8).rotateX(-Math.PI / 2).translate(0, 0.5, 0)
const TANK = [0x1b1c1e, 0x1b1c1e, 0x1f2022, 0x2c5c8a, 0xd8d4c8].map((c) => new THREE.Color(c))
const STAND = new THREE.Color(0x8d8a84)
const CRATE = new THREE.Color(0xc49a66)
const PRODUCE = [0xd8452b, 0xe8a33a, 0x7a9a3a, 0xc8c040, 0x9a3a5a, 0xe0d0a0].map((c) => new THREE.Color(c))
const SACK = [0xd9ccb0, 0xc8b48c, 0xe6e0d2, 0x6d8a5a].map((c) => new THREE.Color(c))

// A plastic water tank on a roof, on a concrete block or a tall steel stand.
export function tank(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  const r = 0.5 + rnd() * 0.25, h = 1.0 + rnd() * 0.5
  const stand = rnd() < 0.5 ? 0.25 : 0.6 + rnd() * 0.8
  const ry = rnd() * Math.PI
  geo.box(place(x, y, z, 0, ry, 0, 1, 1, 1), r * 2 + 0.2, stand, r * 2 + 0.2, STAND, [LAYER.concrete, STYLE.prop, rnd(), 1], undefined, 1 << 5)
  const col = TANK[Math.floor(rnd() * TANK.length)]
  const m = place(x, y + stand + h / 2, z, 0, ry, 0, r, h, r)
  geo.geometry(TANK_GEO, m, col, SOLID(rnd()))
  geo.geometry(TANK_TOP, m, col.clone().multiplyScalar(0.85), SOLID(rnd()))
}

// Goods set out in front of a shop: a stack of fruit and vegetable crates, or a few sacks of grain.
export function crates(geo: GeoBuilder, x: number, y: number, z: number, ry: number, rnd: () => number) {
  const n = 1 + Math.floor(rnd() * 2)
  for (let i = 0; i < n; i++) {
    const m = place(x, y + i * 0.28, z, 0, ry + (rnd() - 0.5) * 0.15, 0, 1, 1, 1)
    geo.box(m, 0.55, 0.27, 0.38, CRATE.clone().multiplyScalar(0.8 + rnd() * 0.3), [LAYER.concrete, STYLE.prop, rnd(), 0.55], undefined, 1 << 5)
  }
  const col = PRODUCE[Math.floor(rnd() * PRODUCE.length)]
  for (let i = 0; i < 6; i++) {
    const px = x + (rnd() - 0.5) * 0.4, pz = z + (rnd() - 0.5) * 0.24
    geo.geometry(LUMP_GEO, place(px, y + n * 0.28 - 0.02, pz, rnd(), rnd() * 6, rnd(), 0.1, 0.08, 0.1), col.clone().multiplyScalar(0.8 + rnd() * 0.35), SOLID(rnd()))
  }
}

export function sacks(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  const n = 2 + Math.floor(rnd() * 3)
  for (let i = 0; i < n; i++) {
    const px = x + (rnd() - 0.5) * 0.6, pz = z + (rnd() - 0.5) * 0.3
    geo.geometry(LUMP_GEO, place(px, y + 0.22, pz, (rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3, 0.24, 0.28, 0.2), SACK[Math.floor(rnd() * SACK.length)].clone().multiplyScalar(0.85 + rnd() * 0.2), SOLID(rnd()))
  }
}
