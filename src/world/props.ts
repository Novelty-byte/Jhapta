import * as THREE from 'three'
import { GeoBuilder, STYLE } from './builder'
import { LAYER } from './textures'

// Vehicles and street props built in code at real sizes. Each takes a base matrix (local x = length or
// width, y up) and appends into a builder.

const C = (hex: number) => new THREE.Color(hex)
export const CAR_COLORS = [0xe9e7e2, 0xe9e7e2, 0xc9cbcc, 0x7a1f22, 0x1d1f22, 0xd8ccb0, 0x2b4a78, 0x8a8f94].map(C)
const DARK = C(0x141414)
const GLASS = C(0x1d2326)
const WHITE = C(0xeeeeea)
const RED = C(0xb71c1c)
const YELLOW = C(0xe0a417)

const solid = (seed = 0): [number, number, number, number] => [0, STYLE.solid, seed, 0]
const _l = new THREE.Matrix4()
const _w = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)

// base × local(x, y, z, rotation)
export function at(base: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
  _q.setFromEuler(_e.set(rx, ry, rz))
  _l.compose(_p.set(x, y, z), _q, _s)
  return _w.multiplyMatrices(base, _l)
}

// Police barricade, 2.2 m wide, red and white bars (local x = across).
export function barricade(geo: GeoBuilder, base: THREE.Matrix4) {
  base = base.clone() // at() reuses one matrix
  for (const x of [-1.05, 1.05]) {
    geo.box(at(base, x, 0, 0), 0.07, 1.1, 0.07, DARK, solid())
    geo.box(at(base, x, 0, 0), 0.08, 0.06, 0.55, DARK, solid())
  }
  for (const y of [0.35, 0.65, 0.95])
    for (let s = 0; s < 4; s++) geo.box(at(base, -0.825 + s * 0.55, y, 0), 0.55, 0.13, 0.04, s % 2 ? WHITE : RED, solid())
}

export function drum(geo: GeoBuilder, base: THREE.Matrix4) {
  base = base.clone() // at() reuses one matrix
  const g = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14)
  geo.geometry(g, at(base, 0, 0.44, 0), C(0x1f4e8c), solid())
  const band = new THREE.CylinderGeometry(0.295, 0.295, 0.14, 14)
  geo.geometry(band, at(base, 0, 0.55, 0), WHITE, solid())
}

export function cone(geo: GeoBuilder, base: THREE.Matrix4) {
  base = base.clone() // at() reuses one matrix
  geo.geometry(new THREE.ConeGeometry(0.17, 0.55, 10), at(base, 0, 0.3, 0), C(0xe65100), solid())
  geo.box(at(base, 0, 0, 0), 0.36, 0.04, 0.36, DARK, solid())
}

export const CONTAINER_COLORS = [0x7b2222, 0x1f4f7a, 0x2f5d3a, 0xb5541c, 0x6b6b66, 0x8a6d2c].map(C)
// ISO container, 6.06 m long (local x).
export function container(geo: GeoBuilder, base: THREE.Matrix4, color: THREE.Color, seed: number) {
  base = base.clone() // at() reuses one matrix
  geo.box(at(base, 0, 0, 0), 6.06, 2.59, 2.44, color, [LAYER.corrugated, STYLE.prop, seed, 0])
}

// Backhoe loader, generic, 6 m long (local x = forward).
export function jcb(geo: GeoBuilder, base: THREE.Matrix4) {
  base = base.clone() // at() reuses one matrix
  const big = new THREE.CylinderGeometry(0.72, 0.72, 0.5, 16).rotateX(Math.PI / 2)
  const small = new THREE.CylinderGeometry(0.52, 0.52, 0.4, 14).rotateX(Math.PI / 2)
  geo.box(at(base, 0, 0.7, 0), 4.4, 1.1, 2.1, YELLOW, solid(0.3))
  geo.box(at(base, -0.6, 1.8, 0), 1.6, 1.7, 1.7, YELLOW, solid(0.3))
  geo.box(at(base, -0.6, 2.0, 0), 1.64, 1.2, 1.74, GLASS, solid())
  geo.box(at(base, -0.6, 3.5, 0), 1.8, 0.08, 1.9, YELLOW, solid(0.3))
  geo.box(at(base, 1.3, 1.8, 0), 1.4, 0.7, 1.4, YELLOW, solid(0.3))
  geo.box(at(base, 3.0, 0.2, 0), 0.9, 0.85, 2.4, YELLOW, solid(0.3))
  geo.box(at(base, -3.1, 1.6, 0, 0, 0, 0.9), 2.8, 0.35, 0.35, YELLOW, solid(0.3))
  geo.box(at(base, -4.5, 1.2, 0, 0, 0, -0.5), 2.0, 0.3, 0.3, YELLOW, solid(0.3))
  geo.box(at(base, -5.0, 0.05, 0), 0.7, 0.6, 0.7, DARK, solid())
  for (const z of [1.0, -1.0]) {
    geo.geometry(big, at(base, -1.3, 0.72, z), DARK, solid())
    geo.geometry(small, at(base, 1.6, 0.52, z), DARK, solid())
  }
}

// Heap of dug-up earth.
export function mound(geo: GeoBuilder, base: THREE.Matrix4, w: number, seed: number) {
  base = base.clone() // at() reuses one matrix
  const g = new THREE.CylinderGeometry(0.5, 1.5, 1.0, 7, 1).scale(w / 3, 1, 1)
  geo.geometry(g, at(base, 0, 0.45, 0), C(0xc9b49a), [LAYER.dirt, STYLE.prop, seed, 0], 4)
}

export function pipes(geo: GeoBuilder, base: THREE.Matrix4) {
  base = base.clone() // at() reuses one matrix
  const g = new THREE.CylinderGeometry(0.5, 0.5, 2.4, 16).rotateZ(Math.PI / 2)
  const col = C(0xc8c2b6)
  for (const [z, y] of [[-0.52, 0.5], [0.52, 0.5], [0, 1.36]]) geo.geometry(g, at(base, 0, y, z), col, [LAYER.concrete, STYLE.prop, 0.4, 0], 2)
}

const CLOTH = [0x9c1c28, 0xf0b323, 0x1f6b3a, 0xc2421c, 0xe9e2cf].map(C)
// Wedding shamiana across a street: poles, striped canopy, patterned side wall facing inward (+z).
export function shamiana(geo: GeoBuilder, base: THREE.Matrix4, width: number, seed: number) {
  base = base.clone() // at() reuses one matrix
  const depth = 6
  const H = 4.2
  const pole = new THREE.CylinderGeometry(0.05, 0.06, H, 6)
  for (let x = -width / 2; x <= width / 2 + 0.01; x += width / Math.ceil(width / 4))
    for (const z of [-depth / 2, depth / 2]) geo.geometry(pole, at(base, x, H / 2, z), C(0x5a3d24), solid())
  const n = Math.ceil(width / 0.6)
  for (let i = 0; i < n; i++) geo.box(at(base, -width / 2 + (i + 0.5) * (width / n), H, 0), width / n, 0.04, depth, CLOTH[(i + Math.floor(seed * 4)) % 3], solid(seed))
  const m = Math.ceil(width / 1.1)
  for (let i = 0; i < m; i++) {
    const x = -width / 2 + (i + 0.5) * (width / m)
    geo.box(at(base, x, 0, depth / 2), width / m, H - 0.35, 0.03, CLOTH[i % 2 ? 4 : 0], solid(seed))
    geo.box(at(base, x, 0.6, depth / 2 + 0.02), (width / m) * 0.5, 2.4, 0.01, CLOTH[i % 2 ? 1 : 2], solid(seed))
  }
  geo.box(at(base, 0, H - 0.35, depth / 2 + 0.04), width, 0.35, 0.03, CLOTH[3], solid(seed))
}
