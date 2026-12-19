import * as THREE from 'three'
import { GeoBuilder, STYLE, fract, rng } from './builder'
import { LAYER } from './textures'
import { DARK_UV, SIGN_COUNT, signUv, type UvRect } from './signs'
import type { MapData } from './mapdata'
import type { Footprint } from './lightmap'
import { pot, tuft, tank, crates, sacks } from './details'
import { kit } from './kit'
import type { Surface } from './surface'

export const GROUND_FLOOR = 4
export const FLOOR = 3.2
export const PARAPET = 1.0

// Faded Karachi paint: cream, off-white, pale yellow, faded pink, pale green, grey-blue, ochre, grey, peach, mint.
const PAINT = [0xe8dcc0, 0xebe6da, 0xe6d49a, 0xe2bcab, 0xc8d3b2, 0xbdc9ce, 0xd8ad70, 0xd2cdc3, 0xeac6a0, 0xbcd6c6].map((c) => new THREE.Color(c))
const ROOF = new THREE.Color(0xb8b2a8)
const STONE = new THREE.Color(0xf2e6cc)
const WHITE = new THREE.Color(1, 1, 1)
const WALL_LAYERS = [LAYER.concrete, LAYER.plaster, LAYER.peeling, LAYER.lightPlaster]

const _m = new THREE.Matrix4()
const _x = new THREE.Vector3()
const _y = new THREE.Vector3(0, 1, 0)
const _z = new THREE.Vector3()

function uvFaces(front: UvRect, other: UvRect) {
  const q = (r: UvRect): [number, number][] => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]
  return (f: number) => (f === 0 ? q(front) : q(other))
}

// A thin board on a wall: centred at distance u along edge a->b, bottom at y, standing out by `out`.
function wallBox(dec: GeoBuilder, a: [number, number], dir: [number, number], nrm: [number, number], u: number, y: number, w: number, h: number, d: number, out: number, front: UvRect, other: UvRect) {
  _x.set(-dir[0], 0, -dir[1])
  _z.set(nrm[0], 0, nrm[1])
  _m.makeBasis(_x, _y, _z).setPosition(a[0] + dir[0] * u + nrm[0] * (out + d / 2), y, a[1] + dir[1] * u + nrm[1] * (out + d / 2))
  dec.box(_m, w, h, d, WHITE, [0, 0, 0, 0], uvFaces(front, other))
}

export function buildBuildings(map: MapData, worldTile: (x: number, z: number) => GeoBuilder, decalTile: (x: number, z: number) => GeoBuilder, facadeTile: (x: number, z: number) => GeoBuilder, nearTile: (x: number, z: number) => GeoBuilder, empressCentre: [number, number], surface: Surface) {
  const footprints: Footprint[] = []
  for (const b of map.buildings) {
    const ring: [number, number][] = []
    for (let i = 0; i < b.r.length; i += 2) ring.push([b.r[i] / 10, b.r[i + 1] / 10])
    const n = ring.length
    const cx = ring.reduce((s, p) => s + p[0], 0) / n
    const cz = ring.reduce((s, p) => s + p[1], 0) / n
    const geo = worldTile(cx, cz)
    if (b.k === 1) {
      footprints.push({ ring, height: storageTank(geo, ring, cx, cz, b.s) })
      continue
    }
    const dec = decalTile(cx, cz)
    const fac = facadeTile(cx, cz)
    const near = nearTile(cx, cz)
    const seed = b.s
    const rnd = rng(seed)
    const top = GROUND_FLOOR + (b.f - 1) * FLOOR + PARAPET
    const nearMarket = Math.hypot(cx - empressCentre[0], cz - empressCentre[1]) < 380
    const colonial = nearMarket && b.f <= 4 && rnd() < 0.2
    const layer = colonial ? LAYER.stone : WALL_LAYERS[Math.floor(rnd() * WALL_LAYERS.length)]
    const tint = colonial ? STONE : PAINT[Math.floor(rnd() * PAINT.length)]
    const shops = new Set(b.e)
    const rnd2 = rng(fract(seed * 7.77 + 0.123)) // trim, tanks and stock: their own stream, so the rest stays put
    const rnd3 = rng(fract(seed * 3.31 + 0.771)) // satellite dishes
    const rnd4 = rng(fract(seed * 5.97 + 0.389)) // chhatris
    footprints.push({ ring, height: top })

    for (let i = 0; i < n; i++) {
      const a = ring[i]
      const c = ring[(i + 1) % n]
      const dx = c[0] - a[0], dz = c[1] - a[1]
      const len = Math.hypot(dx, dz)
      if (len < 0.05) continue
      const dir: [number, number] = [dx / len, dz / len]
      const nrm: [number, number] = [dir[1], -dir[0]]
      const style = colonial ? STYLE.stone : len < 2.4 ? STYLE.wall : shops.has(i) ? STYLE.shops : STYLE.windows
      const info: [number, number, number, number] = [layer, style, seed, len]
      geo.quad([a[0], -0.3, a[1]], [c[0], -0.3, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], [nrm[0], 0, nrm[1]], tint,
        [0, -0.3, top], [len, -0.3, top], [len, top, top], [0, top, top], info)

      if (style === STYLE.shops) {
        // one board per shutter bay, matching the shader's bay layout
        const bw0 = 3.0 + fract(seed * 13.7) * 1.6
        const nb = Math.max(1, Math.floor(len / bw0))
        const bw = len / nb
        for (let k = 0; k < nb; k++) {
          if (rnd() > 0.72) continue
          const deep = rnd() < 0.25
          wallBox(dec, a, dir, nrm, (k + 0.5) * bw, 2.98, bw - 0.35, 0.86, deep ? 0.22 : 0.06, 0.04, signUv(Math.floor(rnd() * SIGN_COUNT)), DARK_UV)
        }
        if (len >= 6 && b.f >= 2 && rnd() < 0.3) {
          const w = Math.min(len - 1, 9)
          wallBox(dec, a, dir, nrm, len / 2, 4.45, w, w / 4.6, 0.05, 0.05, signUv(Math.floor(rnd() * SIGN_COUNT)), DARK_UV)
        }
      }
      if (!b.x && (style === STYLE.windows || style === STYLE.shops) && len > 2.4) {
        // AC units under some windows (same grid as the shader)
        const wp = 2.7 + fract(seed * 7.3) * 1.3
        const nw = Math.floor(len / wp)
        const margin = (len - nw * wp) / 2
        for (let f = 0; f < b.f - 1; f++)
          for (let w = 0; w < nw; w++)
            if (rnd() < 0.14) near.painted(kit.ac, onWall(a, dir, nrm, margin + (w + 0.5) * wp, GROUND_FLOOR + f * FLOOR + 0.18, 0.02), WHITE, [0, STYLE.solid, seed, 0])
      }
      if (style === STYLE.shops && len >= 3) facade(fac, near, a, dir, nrm, len, b.f, top, seed, layer, tint, rnd)
      if (!colonial && (style === STYLE.windows || style === STYLE.shops) && len >= 2.4) trim(fac, a, dir, nrm, len, b.f, top, seed, layer, tint, i % 2 ? 0.002 : 0)
      if (style === STYLE.shops && len >= 3) stock(near, a, dir, nrm, len, seed, surface, rnd2)
    }

    // weeds along the roof edge of some buildings
    if (!b.x && rnd() < 0.18) {
      const k = Math.floor(rnd() * n)
      const p = ring[k], q = ring[(k + 1) % n]
      const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez)
      if (el > 1) {
        const nx = ez / el, nz = -ex / el
        for (let t = 0.5; t < el - 0.5; t += 2 + rnd() * 5) tuft(near, p[0] + ex * (t / el) - nx * 0.25, p[1] + ez * (t / el) - nz * 0.25, top, 0.35 + rnd() * 0.3, rnd)
      }
    }

    // roof: the slab at the cornice inside a parapet (filler blocks far off keep a flat top)
    const roofY = b.x ? top - 0.02 : top - PARAPET
    const outer = ring.map(([x, z]) => new THREE.Vector2(x, z))
    geo.polygon(outer, [], roofY, ROOF, [LAYER.concrete, STYLE.roof, seed, 0])
    if (!b.x) parapet(geo, ring, roofY, top, tint, layer, seed)
    // stair room on some roofs
    const stair = b.f >= 3 && rnd() < 0.55 && insideRing(cx, cz, ring)
    if (stair) {
      _m.makeRotationY(rnd() * Math.PI).setPosition(cx, roofY, cz)
      geo.box(_m, 2.6, 2.6, 2.4, tint, [layer, STYLE.wall, seed, 2.6])
      if (!b.x && rnd2() < 0.4) tank(near, cx, roofY + 2.4, cz, rnd2)
    }
    // a domed chhatri on a corner of the old stone buildings' roofs
    let chh: [number, number] | null = null
    if (colonial && !b.x && rnd4() < 0.6) {
      const k = Math.floor(rnd4() * n)
      const p = ring[k], q = ring[(k + 1) % n], o = ring[(k + n - 1) % n]
      const l1 = Math.hypot(q[0] - p[0], q[1] - p[1]), l2 = Math.hypot(o[0] - p[0], o[1] - p[1])
      if (l1 > 8 && l2 > 8) {
        const e1x = (q[0] - p[0]) / l1, e1z = (q[1] - p[1]) / l1
        const px = p[0] + (e1x + (o[0] - p[0]) / l2) * 1.7, pz = p[1] + (e1z + (o[1] - p[1]) / l2) * 1.7
        const ry = Math.atan2(-e1z, e1x), c = Math.cos(ry), s = Math.sin(ry)
        if ([[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]].every(([u, v]) => insideRing(px + u * c + v * s, pz - u * s + v * c, ring))) {
          _m.makeRotationY(ry).setPosition(px, roofY, pz)
          geo.painted(kit.chhatri, _m, tint, [0, STYLE.solid, seed, 0])
          chh = [px, pz]
        }
      }
    }
    // black plastic water tanks on most roofs
    if (!b.x && b.f >= 2) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
      const count = rnd2() < 0.72 ? (rnd2() < 0.45 ? 2 : 1) : 0
      for (let t = 0, tries = 0; t < count && tries < 10; tries++) {
        const px = x0 + 1.3 + rnd2() * Math.max(0, x1 - x0 - 2.6), pz = z0 + 1.3 + rnd2() * Math.max(0, z1 - z0 - 2.6)
        if (stair && Math.hypot(px - cx, pz - cz) < 2.6) continue
        if (chh && Math.hypot(px - chh[0], pz - chh[1]) < 2.8) continue
        if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sz]) => insideRing(px + sx, pz + sz, ring))) continue
        tank(near, px, roofY, pz, rnd2)
        t++
      }
    }
    // a satellite dish or two by the parapet on some roofs
    if (!b.x && b.f >= 2 && rnd3() < 0.4) {
      const count = rnd3() < 0.25 ? 2 : 1
      for (let t = 0, tries = 0; t < count && tries < 6; tries++) {
        const k = Math.floor(rnd3() * n), f = 0.2 + rnd3() * 0.6
        const p = ring[k], q = ring[(k + 1) % n]
        const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez)
        if (el < 2) continue
        const px = p[0] + ex * f - (ez / el) * 0.7, pz = p[1] + ez * f + (ex / el) * 0.7 // 0.7 m in from the wall
        if (!insideRing(px, pz, ring) || (stair && Math.hypot(px - cx, pz - cz) < 2.4)) continue
        if (chh && Math.hypot(px - chh[0], pz - chh[1]) < 2.2) continue
        dish(fac, px, roofY, pz, rnd3)
        t++
      }
    }
  }
  return footprints
}

// The parapet round a roof: its inner face (inset by the wall's thickness) and the coping along its top.
// The outer face is the building's wall, which already runs up to the top.
function parapet(geo: GeoBuilder, ring: [number, number][], y0: number, top: number, tint: THREE.Color, layer: number, seed: number) {
  const T = 0.2
  const cap = LEDGE.clone().lerp(tint, 0.35)
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n]
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz)
    if (len < 0.05) continue
    const nx = dz / len, nz = -dx / len // outward, as the walls use it
    const ia = [a[0] - nx * T, a[1] - nz * T], ic = [c[0] - nx * T, c[1] - nz * T]
    geo.quad([ia[0], y0, ia[1]], [ic[0], y0, ic[1]], [ic[0], top, ic[1]], [ia[0], top, ia[1]], [-nx, 0, -nz], tint,
      [0, y0, top], [len, y0, top], [len, top, top], [0, top, top], [layer, STYLE.wall, seed, len])
    geo.quad([a[0], top, a[1]], [c[0], top, c[1]], [ic[0], top, ic[1]], [ia[0], top, ia[1]], [0, 1, 0], cap,
      [0, 0, top], [len, 0, top], [len, T, top], [0, T, top], [LAYER.concrete, STYLE.prop, seed, len])
  }
}

// A satellite dish on a short pole, every one turned to the same patch of sky (south-west and up).
const DISH = new THREE.SphereGeometry(1, 8, 4)
const DISH_COLS = [0xd8d6ce, 0xcfcdc6, 0xbfc0bd, 0x5c5f62].map((c) => new THREE.Color(c))
const POLE = new THREE.Color(0x3a3936)
const SKY = new THREE.Vector3(-0.55, 0.62, 0.56).normalize()
const _dx = new THREE.Vector3(), _dy = new THREE.Vector3(), _dp = new THREE.Vector3()
function dish(geo: GeoBuilder, x: number, y: number, z: number, rnd: () => number) {
  const h = 1.15 + rnd() * 0.45, r = 0.4 + rnd() * 0.2
  _m.makeTranslation(x, y, z)
  geo.box(_m, 0.05, h, 0.05, POLE, [LAYER.concrete, STYLE.prop, 0.3, 1])
  // the dish's local y looks along SKY; a flattened sphere just in front of the pole's top, the feed arm out
  // along its axis
  _dx.set(0, 1, 0).cross(SKY).normalize()
  _dy.crossVectors(_dx, SKY) // right-handed with (_dx, SKY): geometry() keeps the triangles' winding as it is
  _dp.set(x, y + h, z).addScaledVector(SKY, 0.06)
  _m.makeBasis(_dx.multiplyScalar(r), SKY.clone().multiplyScalar(r * 0.16), _dy.multiplyScalar(r)).setPosition(_dp)
  geo.geometry(DISH, _m, DISH_COLS[Math.floor(rnd() * DISH_COLS.length)], [LAYER.concrete, STYLE.solid, 0.4, 0])
  _dx.normalize()
  _dy.normalize()
  _m.makeBasis(_dx, SKY, _dy).setPosition(_dp.addScaledVector(SKY, 0.03))
  geo.box(_m, 0.025, r * 0.95, 0.025, POLE, [LAYER.concrete, STYLE.prop, 0.3, 1])
}

// An oil storage tank (Keamari's tank farm): a painted steel drum on the footprint, smooth-shaded, in welded
// courses (style tank), a low cone roof and a ladder up one side. Height from the diameter. Returns the height.
const TANK_PAINT = [0xe9e6de, 0xdcd9d0, 0xcdd2cd, 0xd8d0bc, 0xb8c3b6].map((c) => new THREE.Color(c))
const LADDER = new THREE.Color(0x5a5852)
function storageTank(geo: GeoBuilder, ring: [number, number][], cx: number, cz: number, seed: number) {
  const r = ring.reduce((m, [x, z]) => Math.max(m, Math.hypot(x - cx, z - cz)), 0)
  const h = Math.min(20, Math.max(6, r * 1.1 + 4))
  const col = TANK_PAINT[Math.floor(fract(seed * 9.1) * TANK_PAINT.length)]
  const n = ring.length
  const radial = (count: number) => {
    // smooth shading: each vertex's normal points out from the tank's axis
    const k = geo.nrm.length - count * 3
    for (let i = 0; i < count; i++) {
      const x = geo.pos[k + i * 3] - cx, z = geo.pos[k + i * 3 + 2] - cz, l = Math.hypot(x, z) || 1
      geo.nrm[k + i * 3] = x / l
      geo.nrm[k + i * 3 + 1] = 0
      geo.nrm[k + i * 3 + 2] = z / l
    }
  }
  const apex: [number, number, number] = [cx, h + r * 0.16, cz]
  const roof = col.clone().multiplyScalar(0.88)
  for (let i = 0; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n]
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz)
    if (len < 0.05) continue
    geo.quad([a[0], -0.3, a[1]], [c[0], -0.3, c[1]], [c[0], h, c[1]], [a[0], h, a[1]], [dz / len, 0, -dx / len], col,
      [0, -0.3, h], [len, -0.3, h], [len, h, h], [0, h, h], [LAYER.lightPlaster, STYLE.tank, seed, len])
    radial(6)
    // roof facet, facing out and up
    const ux = c[0] - a[0], uz = c[1] - a[1], vx = apex[0] - a[0], vy = apex[1] - h, vz = apex[2] - a[1]
    const nx = -uz * vy, ny = uz * vx - ux * vz, nz = ux * vy // (c - a) x (apex - a), turned to face up below
    const nl = Math.hypot(nx, ny, nz) || 1
    const up = ny < 0 ? -1 : 1
    const w0: [number, number, number] = [0, 0, 0]
    geo.tri([a[0], h, a[1]], [c[0], h, c[1]], apex, [(nx / nl) * up, (ny / nl) * up, (nz / nl) * up], roof, w0, w0, w0, [LAYER.concrete, STYLE.roof, seed, 0])
  }
  // a ladder up the side facing the seed's way
  const ang = seed * Math.PI * 2
  _x.set(Math.cos(ang + Math.PI / 2), 0, Math.sin(ang + Math.PI / 2))
  _z.set(Math.cos(ang), 0, Math.sin(ang))
  _m.makeBasis(_x, _y, _z).setPosition(cx + Math.cos(ang) * (r + 0.25), 0, cz + Math.sin(ang) * (r + 0.25))
  geo.box(_m, 0.55, h + 1.1, 0.06, LADDER, [LAYER.rust, STYLE.prop, seed, 1])
  return h
}

// A solid piece standing out from a wall (world material): centred at u along the edge, bottom at y,
// from `out` to `out + d` in front of the wall. The face against the wall is left out.
function wallPiece(geo: GeoBuilder, a: [number, number], dir: [number, number], nrm: [number, number], u: number, y: number, w: number, h: number, d: number, out: number, col: THREE.Color, info: [number, number, number, number], skip = 0) {
  _x.set(-dir[0], 0, -dir[1])
  _z.set(nrm[0], 0, nrm[1])
  _m.makeBasis(_x, _y, _z).setPosition(a[0] + dir[0] * u + nrm[0] * (out + d / 2), y, a[1] + dir[1] * u + nrm[1] * (out + d / 2))
  geo.box(_m, w, h, d, col, info, undefined, skip | (out === 0 ? BACK : 0))
}

const BACK = 1 << 1
const BOTTOM = 1 << 5
const SIDES = (1 << 2) | (1 << 3)
const LEDGE = new THREE.Color(0xc9c3b8)
const IRON = [0x2c2a28, 0x3a4a52, 0x4d3b2c, 0x2f4436].map((c) => new THREE.Color(c))
const PIPE = new THREE.Color(0x6d6a64)

// The frame of a wall for a kit piece: x along it, y up, z out of it (a rotation, so the piece keeps its winding).
const _wm = new THREE.Matrix4(), _wx = new THREE.Vector3(), _wy = new THREE.Vector3(0, 1, 0), _wz = new THREE.Vector3()
function onWall(a: [number, number], dir: [number, number], nrm: [number, number], u: number, y: number, out: number) {
  _wz.set(nrm[0], 0, nrm[1])
  _wx.set(nrm[1], 0, -nrm[0])
  return _wm.makeBasis(_wx, _wy, _wz).setPosition(a[0] + dir[0] * u + nrm[0] * out, y, a[1] + dir[1] * u + nrm[1] * out)
}
// 3D street front: a concrete canopy over the shops, floor bands, balconies (concrete parapet or iron railing)
// or sunshades over the windows, drain pipes, and plants. Uses the same window grid as the wall shader.
function facade(geo: GeoBuilder, near: GeoBuilder, a: [number, number], dir: [number, number], nrm: [number, number], len: number, floors: number, top: number, seed: number, layer: number, tint: THREE.Color, rnd: () => number) {
  const info: [number, number, number, number] = [layer, STYLE.prop, seed, len]
  const ledge = LEDGE.clone().lerp(tint, 0.35)
  wallPiece(geo, a, dir, nrm, len / 2, 3.92, len, 0.2, 0.5 + rnd() * 0.3, 0, ledge, info)
  for (let t = 0.6; t < len - 0.6; t += 1.5 + rnd() * 4) if (rnd() < 0.15) tuft(near, a[0] + dir[0] * t + nrm[0] * 0.25, 4.12, a[1] + dir[1] * t + nrm[1] * 0.25, 0.3 + rnd() * 0.25, rnd)
  if (floors < 2) return

  const kind = fract(seed * 5.31) // building-wide: balconies, sunshades or plain
  const wp = 2.7 + fract(seed * 7.3) * 1.3
  const nw = Math.floor(len / wp)
  const margin = (len - nw * wp) / 2
  const ww = Math.min(Math.max(wp * 0.48, 0.9), 1.6)
  const iron = IRON[Math.floor(fract(seed * 3.7) * IRON.length)]
  const ironInfo: [number, number, number, number] = [LAYER.rust, STYLE.prop, seed, 1]
  for (let f = 0; f < floors - 1; f++) {
    const y0 = GROUND_FLOOR + f * FLOOR
    for (let w = 0; w < nw; w++) {
      const uc = margin + (w + 0.5) * wp
      const h = fract(Math.sin(seed * 913 + w * 31.7 + f * 7.1) * 43758.5)
      if (kind < 0.35 && h < 0.4) {
        // balcony on the window bay
        const bw = Math.min(wp - 0.25, ww + 1.3)
        const bd = 0.8 + fract(seed * 11.3) * 0.35
        wallPiece(geo, a, dir, nrm, uc, y0 - 0.14, bw, 0.14, bd, 0, ledge, info)
        if (fract(seed * 17.9) < 0.55) {
          wallPiece(geo, a, dir, nrm, uc, y0, bw, 0.95, 0.09, bd - 0.09, tint, info, BOTTOM | BACK)
          wallPiece(geo, a, dir, nrm, uc - bw / 2 + 0.045, y0, 0.09, 0.95, bd - 0.09, 0, tint, info, BOTTOM)
          wallPiece(geo, a, dir, nrm, uc + bw / 2 - 0.045, y0, 0.09, 0.95, bd - 0.09, 0, tint, info, BOTTOM)
        } else {
          for (const ry of [0.12, 0.5, 0.92]) wallPiece(geo, a, dir, nrm, uc, y0 + ry, bw, 0.045, 0.045, bd - 0.045, iron, ironInfo, SIDES | BACK)
          for (const s of [-1, 1]) wallPiece(geo, a, dir, nrm, uc + s * (bw / 2 - 0.025), y0 + 0.92, 0.045, 0.045, bd - 0.045, 0, iron, ironInfo, BOTTOM)
          const bars = Math.round(bw / 0.22)
          for (let k = 0; k <= bars; k++) wallPiece(geo, a, dir, nrm, uc - bw / 2 + 0.03 + (k * (bw - 0.06)) / bars, y0 + 0.12, 0.03, 0.8, 0.03, bd - 0.04, iron, ironInfo, ~1)
        }
        if (rnd() < 0.35) {
          const pu = uc + (rnd() < 0.5 ? -1 : 1) * (bw / 2 - 0.3)
          pot(near, a[0] + dir[0] * pu + nrm[0] * (bd - 0.3), y0, a[1] + dir[1] * pu + nrm[1] * (bd - 0.3), rnd)
        }
      } else if (kind < 0.62) {
        // concrete sunshade over the window
        wallPiece(geo, a, dir, nrm, uc, y0 + 2.38, ww + 0.5, 0.07, 0.38, 0, ledge, info)
        if (rnd() < 0.05) tuft(near, a[0] + dir[0] * uc + nrm[0] * 0.2, y0 + 2.45, a[1] + dir[1] * uc + nrm[1] * 0.2, 0.3, rnd)
      }
    }
  }
  if (rnd() < 0.35) {
    // drain pipe from the roof, sometimes with a sapling growing out of the wall beside it
    const pu = rnd() < 0.5 ? 0.25 : len - 0.25
    wallPiece(geo, a, dir, nrm, pu, 0, 0.11, top - 0.1, 0.11, 0.03, PIPE, [LAYER.rust, STYLE.prop, seed, 1], BACK | BOTTOM)
    if (rnd() < 0.5) {
      const sy = GROUND_FLOOR + rnd() * (top - GROUND_FLOOR - 1.5)
      tuft(near, a[0] + dir[0] * (pu + (pu < 1 ? 0.25 : -0.25)) + nrm[0] * 0.05, sy, a[1] + dir[1] * (pu + (pu < 1 ? 0.25 : -0.25)) + nrm[1] * 0.05, 0.55 + rnd() * 0.4, rnd, [nrm[0] * 0.9, nrm[1] * 0.9])
    }
  }
}

// A cornice under the parapet and coping along its top (the wall shader draws the window sills).
// lift keeps the overlapping ends of neighbouring walls' cornices from fighting.
function trim(geo: GeoBuilder, a: [number, number], dir: [number, number], nrm: [number, number], len: number, floors: number, top: number, seed: number, layer: number, tint: THREE.Color, lift: number) {
  const info: [number, number, number, number] = [layer, STYLE.prop, seed, len]
  const ledge = LEDGE.clone().lerp(tint, 0.35)
  if (floors >= 2) wallPiece(geo, a, dir, nrm, len / 2, top - PARAPET - 0.22 + lift, len + 0.3, 0.22, 0.3, 0, ledge, info)
  wallPiece(geo, a, dir, nrm, len / 2, top - 0.02 + lift, len + 0.12, 0.08, 0.08, 0, ledge, info)
}

// The wall shader's hash (material.ts hash12) in single precision, so stock goes out only in front of
// the shops the shader draws open.
const f32 = Math.fround
const fr32 = (v: number) => f32(v - Math.floor(v))
function hash12(x: number, y: number) {
  const k = f32(0.1031), c = f32(33.33)
  let px = fr32(f32(f32(x) * k)), py = fr32(f32(f32(y) * k)), pz = px
  const d = f32(f32(f32(px * f32(py + c)) + f32(py * f32(pz + c))) + f32(pz * f32(px + c)))
  px = f32(px + d); py = f32(py + d); pz = f32(pz + d)
  return fr32(f32(f32(px + py) * pz))
}

// Crates of fruit and vegetables or sacks of grain on the footpath outside some open shops.
function stock(near: GeoBuilder, a: [number, number], dir: [number, number], nrm: [number, number], len: number, seed: number, surface: Surface, rnd: () => number) {
  const bw0 = 3.0 + fract(seed * 13.7) * 1.6
  const nb = Math.max(1, Math.floor(len / bw0))
  const bw = len / nb
  for (let k = 0; k < nb; k++) {
    if (hash12(f32(f32(seed) * 97), k) <= 0.38 || rnd() > 0.4) continue
    const items = 1 + Math.floor(rnd() * 3)
    for (let i = 0; i < items; i++) {
      const u = k * bw + 0.5 + rnd() * Math.max(0, bw - 1.0)
      const out = 0.35 + rnd() * 0.45
      const x = a[0] + dir[0] * u + nrm[0] * out, z = a[1] + dir[1] * u + nrm[1] * out
      const y = surface.height(x, z)
      if (rnd() < 0.6) crates(near, x, y, z, Math.atan2(-dir[1], dir[0]), rnd)
      else sacks(near, x, y, z, rnd)
    }
  }
}

export function insideRing(x: number, z: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

