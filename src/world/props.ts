import * as THREE from 'three'
import { GeoBuilder, STYLE, roundedExtrude } from './builder'
import { LAYER } from './textures'

// Vehicles and street props built in code at real sizes. Each takes a base matrix (local x = length or
// width, y up) and appends into a builder.

const C = (hex: number) => new THREE.Color(hex)
export const CAR_COLORS = [0xe9e7e2, 0xe9e7e2, 0xc9cbcc, 0x7a1f22, 0x1d1f22, 0xd8ccb0, 0x2b4a78, 0x8a8f94].map(C)
const DARK = C(0x141414)
const GLASS = C(0x1d2326)
const CHROME = C(0xb8b8b4)
const WHITE = C(0xeeeeea)
const RED = C(0xb71c1c)
const AMBER = C(0xffe9c0)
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

let carParts: { body: THREE.BufferGeometry; glass: THREE.BufferGeometry; wheel: THREE.BufferGeometry; hub: THREE.BufferGeometry } | null = null
export function parts() {
  if (carParts) return carParts
  // side profiles extruded across the car, every edge rounded (so it reads as pressed steel, not a block)
  const body = roundedExtrude([[-1.85, 0.32], [1.85, 0.32], [1.88, 0.6], [1.8, 0.8], [0.8, 0.9], [0.3, 1.4], [-0.9, 1.42], [-1.45, 0.98], [-1.85, 0.92], [-1.9, 0.6]], 1.54, 0.08)
  const glass = roundedExtrude([[0.86, 0.89], [0.3, 1.43], [-0.92, 1.45], [-1.5, 0.96]], 1.57, 0.06)
  const wheel = new THREE.CylinderGeometry(0.29, 0.29, 0.2, 14).rotateX(Math.PI / 2)
  const hub = new THREE.CylinderGeometry(0.14, 0.14, 0.21, 8).rotateX(Math.PI / 2)
  carParts = { body, glass, wheel, hub }
  return carParts
}

// Small saloon, 3.7 m long, 1.54 m wide (local x = forward).
export function car(geo: GeoBuilder, base: THREE.Matrix4, color: THREE.Color, seed: number) {
  base = base.clone() // at() reuses one matrix
  const p = parts()
  geo.geometry(p.body, at(base, 0, 0, 0), color, solid(seed))
  geo.geometry(p.glass, at(base, 0, 0, 0), GLASS, solid())
  geo.box(at(base, -0.3, 1.43, 0), 1.12, 0.04, 1.5, color, solid(seed))
  carTrim(geo, base, color, seed)
  for (const x of [1.18, -1.2])
    for (const z of [0.68, -0.68]) {
      geo.geometry(p.wheel, at(base, x, 0.29, z), DARK, solid())
      geo.geometry(p.hub, at(base, x, 0.29, z), CHROME, solid())
    }
  for (const z of [0.52, -0.52]) {
    geo.box(at(base, 1.86, 0.62, z), 0.06, 0.13, 0.3, AMBER, solid())
    geo.box(at(base, -1.9, 0.68, z), 0.06, 0.12, 0.26, RED, solid())
  }
  geo.box(at(base, 1.9, 0.3, 0), 0.1, 0.18, 1.5, DARK, solid())
  geo.box(at(base, -1.92, 0.3, 0), 0.1, 0.18, 1.5, DARK, solid())
  geo.box(at(base, 1.95, 0.38, 0), 0.02, 0.12, 0.42, WHITE, solid())
  geo.box(at(base, -1.97, 0.4, 0), 0.02, 0.12, 0.42, WHITE, solid())
}

// The saloon's pillars between the doors (body colour) and its door mirrors.
export function carTrim(geo: GeoBuilder, base: THREE.Matrix4, color: THREE.Color | null, seed: number, fixed: GeoBuilder = geo) {
  base = base.clone()
  for (const z of [0.79, -0.79]) {
    if (color) geo.box(at(base, -0.28, 0.9, z), 0.09, 0.54, 0.02, color, solid(seed))
    fixed.box(at(base, 0.74, 0.93, z * 1.05), 0.07, 0.08, 0.1, DARK, solid())
  }
}

const ART = [0xc62828, 0xf9a825, 0x2e7d32, 0x1565c0, 0xef6c00, 0x6a1b9a].map(C)
let busBody: THREE.BufferGeometry | null = null
const BUS_WHEEL = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 14).rotateX(Math.PI / 2)
const BUS_HUB = new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10).rotateX(Math.PI / 2)
// City bus with truck-art panels, 9.5 m long: a rounded body, a row of windows with pillars, two open doors on
// the kerb side (local -z, traffic keeps left), lamps and a destination board.
export function bus(geo: GeoBuilder, base: THREE.Matrix4, seed: number) {
  base = base.clone() // at() reuses one matrix
  const body = ART[Math.floor(seed * ART.length)]
  busBody ??= roundedExtrude([[-4.75, 0.45], [4.75, 0.45], [4.78, 1.2], [4.72, 3.2], [4.55, 3.35], [-4.6, 3.35], [-4.75, 3.2]], 2.45, 0.12)
  geo.geometry(busBody, at(base, 0, 0, 0), WHITE, solid(seed))
  const doors = [[3.25, 4.15], [-1.35, -0.45]]
  for (const z of [1.235, -1.235])
    for (let i = 0; i < 10; i++) {
      const x0 = -4.3 + i * 0.82, x1 = x0 + 0.68
      if (z < 0 && doors.some(([a, b]) => x1 > a && x0 < b)) continue
      geo.box(at(base, (x0 + x1) / 2, 1.55, z), x1 - x0, 0.95, 0.02, GLASS, solid())
    }
  for (const [a, b] of doors) geo.box(at(base, (a + b) / 2, 0.5, -1.235), b - a, 2.2, 0.03, DARK, solid())
  geo.box(at(base, 4.76, 1.3, 0), 0.04, 1.6, 2.2, GLASS, solid())
  geo.box(at(base, 4.73, 2.95, 0), 0.04, 0.24, 1.6, DARK, solid()) // destination board
  for (let i = 0; i < 14; i++) geo.box(at(base, -4.5 + i * 0.68, 0.55, 0), 0.6, 0.9, 2.47, ART[(i + Math.floor(seed * 6)) % ART.length], solid())
  geo.box(at(base, 0, 3.33, 0), 9.0, 0.06, 2.1, body, solid())
  geo.box(at(base, 4.77, 0.5, 0), 0.04, 0.7, 2.3, body, solid())
  for (const z of [0.85, -0.85]) {
    geo.box(at(base, 4.8, 0.82, z), 0.03, 0.14, 0.3, AMBER, solid())
    geo.box(at(base, -4.77, 0.8, z), 0.03, 0.16, 0.22, RED, solid())
  }
  for (const x of [3.2, -3.0])
    for (const z of [1.1, -1.1]) {
      geo.geometry(BUS_WHEEL, at(base, x, 0.48, z), DARK, solid())
      geo.geometry(BUS_HUB, at(base, x, 0.48, z), CHROME, solid())
    }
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
