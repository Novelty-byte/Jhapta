import * as THREE from 'three'
import { GeoBuilder, STYLE } from './builder'
import { LAYER } from './textures'
import type { MapData, Poly } from './mapdata'

export const KERB = 0.17 // footpath height above the road

const ASPHALT = new THREE.Color(0.92, 0.9, 0.87)
const PAVING = new THREE.Color(0.93, 0.88, 0.8)
const BARE = new THREE.Color(0.8, 0.78, 0.74)
const GREEN = new THREE.Color(0.92, 0.92, 0.86)
const KERB_COL = new THREE.Color(0.8, 0.78, 0.74)

function rings(poly: Poly) {
  return poly.map((flat, k) => {
    const pts: THREE.Vector2[] = []
    for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i] / 10, flat[i + 1] / 10))
    // outer ring counter-clockwise (positive area in x/z), holes clockwise
    const area = THREE.ShapeUtils.area(pts)
    if ((k === 0) !== area > 0) pts.reverse()
    return pts
  })
}

export function buildGround(map: MapData, worldTile: (x: number, z: number) => GeoBuilder) {
  const T = map.tile
  for (const t of map.tiles) {
    const geo = worldTile(t.x + T / 2, t.z + T / 2)
    const flat = (polys: Poly[], y: number, col: THREE.Color, layer: number) => {
      for (const p of polys) {
        const [outer, ...holes] = rings(p)
        geo.polygon(outer, holes, y, col, [layer, STYLE.ground, 0, 0])
      }
    }
    flat(t.road, 0, ASPHALT, LAYER.asphalt)
    flat(t.base, 0, BARE, LAYER.concrete)
    flat(t.green, 0, GREEN, LAYER.grass)
    flat(t.walk, KERB, PAVING, LAYER.paving)

    // kerb faces around footpaths, except along the tile's own cut lines
    const onCut = (a: THREE.Vector2, b: THREE.Vector2) =>
      (Math.abs(a.x - b.x) < 0.05 && (Math.abs(a.x - t.x) < 0.15 || Math.abs(a.x - t.x - T) < 0.15)) ||
      (Math.abs(a.y - b.y) < 0.05 && (Math.abs(a.y - t.z) < 0.15 || Math.abs(a.y - t.z - T) < 0.15))
    for (const p of t.walk) {
      for (const r of rings(p)) {
        let u = 0
        for (let i = 0; i < r.length; i++) {
          const a = r[i], b = r[(i + 1) % r.length]
          const len = a.distanceTo(b)
          if (len < 0.01 || onCut(a, b)) {
            u += len
            continue
          }
          const nx = (b.y - a.y) / len, nz = -(b.x - a.x) / len
          geo.quad([a.x, -0.02, a.y], [b.x, -0.02, b.y], [b.x, KERB, b.y], [a.x, KERB, a.y], [nx, 0, nz], KERB_COL,
            [u, 0, KERB], [u + len, 0, KERB], [u + len, KERB, KERB], [u, KERB, KERB], [LAYER.concrete, STYLE.kerb, 0, len])
          u += len
        }
      }
    }
  }
}

// Bare ground from the edge of the map data out to the haze.
export function buildApron(map: MapData) {
  const geo = new GeoBuilder()
  const e = map.ext
  const R = 2500
  const info: [number, number, number, number] = [LAYER.concrete, STYLE.ground, 0, 0]
  const up: [number, number, number] = [0, 1, 0]
  const w0: [number, number, number] = [0, 0, 0]
  const q = (x0: number, z0: number, x1: number, z1: number) =>
    geo.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], up, BARE, w0, w0, w0, w0, info)
  q(e.x0 - R, e.z0 - R, e.x1 + R, e.z0)
  q(e.x0 - R, e.z1, e.x1 + R, e.z1 + R)
  q(e.x0 - R, e.z0, e.x0, e.z1)
  q(e.x1, e.z0, e.x1 + R, e.z1)
  return geo
}
