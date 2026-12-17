import * as THREE from 'three'
import { GeoBuilder, STYLE } from './builder'
import { LAYER } from './textures'

// Small things built into the merged tiles: weeds, potted plants, trees and rubbish.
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
const CLUMP_GEO = new THREE.IcosahedronGeometry(1, 1) // smooth, for tree canopies
const LUMP_GEO = new THREE.IcosahedronGeometry(1, 0) // faceted, for small bushes and heaps
const TRUNK_GEO = new THREE.CylinderGeometry(0.7, 1, 1, 6).translate(0, 0.5, 0)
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

// A neem-like street tree: trunk and a few canopy clumps.
export function tree(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  const h = 2.6 + rnd() * 1.4
  const r = 0.14 + rnd() * 0.08
  geo.geometry(TRUNK_GEO, place(x, y, z, (rnd() - 0.5) * 0.12, rnd() * 6, (rnd() - 0.5) * 0.12, r, h + 0.6, r), BARK, [LAYER.concrete, STYLE.prop, rnd(), 1])
  const n = 2 + Math.floor(rnd() * 2)
  const R = 1.6 + rnd() * 1.0
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd()
    const d = i === 0 ? 0 : R * 0.55
    const cr = R * (0.6 + rnd() * 0.35)
    const col = LEAF[Math.floor(rnd() * LEAF.length)].clone().multiplyScalar(0.8 + rnd() * 0.35)
    geo.geometry(CLUMP_GEO, place(x + Math.cos(a) * d, y + h + (i === 0 ? 0.9 : rnd() * 0.6), z + Math.sin(a) * d, rnd(), rnd() * 6, rnd(), cr, cr * 0.7, cr), col, SOLID(rnd()))
  }
  return h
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
