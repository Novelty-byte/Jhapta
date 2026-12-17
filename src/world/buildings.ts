import * as THREE from 'three'
import { GeoBuilder, STYLE, fract, rng } from './builder'
import { LAYER } from './textures'
import { AC_UV, DARK_UV, PLAIN_UV, SIGN_COUNT, signUv, type UvRect } from './signs'
import type { MapData } from './mapdata'
import type { Footprint } from './lightmap'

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

export function buildBuildings(map: MapData, worldTile: (x: number, z: number) => GeoBuilder, decalTile: (x: number, z: number) => GeoBuilder, empressCentre: [number, number]) {
  const footprints: Footprint[] = []
  for (const b of map.buildings) {
    const ring: [number, number][] = []
    for (let i = 0; i < b.r.length; i += 2) ring.push([b.r[i] / 10, b.r[i + 1] / 10])
    const n = ring.length
    const cx = ring.reduce((s, p) => s + p[0], 0) / n
    const cz = ring.reduce((s, p) => s + p[1], 0) / n
    const geo = worldTile(cx, cz)
    const dec = decalTile(cx, cz)
    const seed = b.s
    const rnd = rng(seed)
    const top = GROUND_FLOOR + (b.f - 1) * FLOOR + PARAPET
    const nearMarket = Math.hypot(cx - empressCentre[0], cz - empressCentre[1]) < 380
    const colonial = nearMarket && b.f <= 4 && rnd() < 0.2
    const layer = colonial ? LAYER.stone : WALL_LAYERS[Math.floor(rnd() * WALL_LAYERS.length)]
    const tint = colonial ? STONE : PAINT[Math.floor(rnd() * PAINT.length)]
    const shops = new Set(b.e)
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
            if (rnd() < 0.14) wallBox(dec, a, dir, nrm, margin + (w + 0.5) * wp, GROUND_FLOOR + f * FLOOR + 0.18, 0.82, 0.56, 0.3, 0.02, AC_UV, PLAIN_UV)
      }
    }

    // roof
    const outer = ring.map(([x, z]) => new THREE.Vector2(x, z))
    geo.polygon(outer, [], top - 0.02, ROOF, [LAYER.concrete, STYLE.roof, seed, 0])
    // stair room on some roofs
    if (b.f >= 3 && rnd() < 0.55 && insideRing(cx, cz, ring)) {
      _m.makeRotationY(rnd() * Math.PI).setPosition(cx, top - 0.02, cz)
      geo.box(_m, 2.6, 2.6, 2.4, tint, [layer, STYLE.wall, seed, 2.6])
    }
  }
  return footprints
}

export function insideRing(x: number, z: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

