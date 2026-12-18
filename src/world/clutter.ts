import { GeoBuilder, rng } from './builder'
import { heap, litter, tree, tuft, type Foliage } from './details'
import { ROAD, WALK, type Surface } from './surface'
import type { Collision } from './collision'
import type { MapData } from './mapdata'

// Street-level mess and green: rubbish heaps and litter at shop fronts, litter and weeds in the gutters,
// weeds at wall bases, trees on wide footpaths and in the green patches. Trunks are added to the collision.
export function buildClutter(map: MapData, worldTile: (x: number, z: number) => GeoBuilder, nearTile: (x: number, z: number) => GeoBuilder, surface: Surface, col: Collision, leaves: Foliage) {
  const rnd = rng(0.6131)
  const P = map.play
  const inPlay = (x: number, z: number) => x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1

  // shop fronts and wall bases
  for (const b of map.buildings) {
    if (b.x) continue
    const n = b.r.length / 2
    for (const i of b.e) {
      const ax = b.r[i * 2] / 10, az = b.r[i * 2 + 1] / 10
      const j = (i + 1) % n
      const bx = b.r[j * 2] / 10, bz = b.r[j * 2 + 1] / 10
      const len = Math.hypot(bx - ax, bz - az)
      if (len < 2) continue
      const dx = (bx - ax) / len, dz = (bz - az) / len
      const nx = dz, nz = -dx
      for (let t = 0.4; t < len - 0.4; t += 2 + rnd() * 4) {
        const x = ax + dx * t + nx * 0.12, z = az + dz * t + nz * 0.12
        const y = surface.height(x, z)
        const geo = nearTile(x, z)
        const r = rnd()
        if (r < 0.18) tuft(geo, x, y, z, 0.3 + rnd() * 0.3, rnd)
        else if (r < 0.26) litter(geo, x + nx * 0.4, y, z + nz * 0.4, 0.5, 3, rnd)
      }
      if (rnd() < 0.05) {
        const t = 0.8 + rnd() * (len - 1.6)
        const x = ax + dx * t + nx * 0.9, z = az + dz * t + nz * 0.9
        heap(nearTile(x, z), x, surface.height(x, z), z, rnd)
      }
    }
  }

  // kerb lines: litter and weeds in the gutter, trees set back on wide footpaths
  for (const tile of map.tiles) {
    for (const poly of tile.walk)
      for (const [ri, flat] of poly.entries()) {
        const m = flat.length / 2
        let area = 0
        for (let i = 0; i < m; i++) {
          const k = (i + 1) % m
          area += (flat[i * 2] * flat[k * 2 + 1] - flat[k * 2] * flat[i * 2 + 1]) / 200
        }
        const s = (area > 0) === (ri === 0) ? 1 : -1 // normal pointing off the footpath (holes face inward)
        for (let i = 0; i < m; i++) {
          const k = (i + 1) % m
          const ax = flat[i * 2] / 10, az = flat[i * 2 + 1] / 10
          const ex = flat[k * 2] / 10 - ax, ez = flat[k * 2 + 1] / 10 - az
          const len = Math.hypot(ex, ez)
          if (len < 1) continue
          const dx = ex / len, dz = ez / len
          const nx = dz * s, nz = -dx * s
          for (let t = 0.5; t < len - 0.5; t += 4 + rnd() * 6) {
            const gx = ax + dx * t + nx * 0.22, gz = az + dz * t + nz * 0.22
            if (!inPlay(gx, gz) || surface.kind(gx, gz) !== ROAD) continue
            const geo = nearTile(gx, gz)
            const r = rnd()
            if (r < 0.3) litter(geo, gx, 0, gz, 0.25, 3, rnd)
            else if (r < 0.45) tuft(geo, gx - nx * 0.1, 0, gz - nz * 0.1, 0.25 + rnd() * 0.2, rnd)
          }
          for (let t = 4; t < len - 4; t += 16 + rnd() * 14) {
            if (rnd() > 0.35) continue
            const tx = ax + dx * t - nx * 0.9, tz = az + dz * t - nz * 0.9
            const inner = surface.kind(tx - nx * 1.0, tz - nz * 1.0) === WALK
            if (!inPlay(tx, tz) || surface.kind(tx, tz) !== WALK || !inner || surface.kind(tx + nx * 1.1, tz + nz * 1.1) !== ROAD) continue
            if (col.inside(tx, tz) || col.inside(tx - nx * 2.5, tz - nz * 2.5)) continue
            tree(worldTile(tx, tz), leaves, tx, 0.17, tz, rnd)
            col.addCircle(tx, tz, 0.3)
          }
        }
      }

    // green patches: a few trees and bushy weeds
    for (const poly of tile.green) {
      const o = poly[0]
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
      for (let i = 0; i < o.length; i += 2) {
        x0 = Math.min(x0, o[i] / 10); x1 = Math.max(x1, o[i] / 10); z0 = Math.min(z0, o[i + 1] / 10); z1 = Math.max(z1, o[i + 1] / 10)
      }
      const area = (x1 - x0) * (z1 - z0)
      const tries = Math.min(20, Math.floor(area / 120))
      for (let k = 0; k < tries; k++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0)
        if (!inPlay(x, z) || !inGreen(poly, x, z) || surface.kind(x, z) !== 0 || col.inside(x, z)) continue
        if (rnd() < 0.4) {
          tree(worldTile(x, z), leaves, x, 0, z, rnd)
          col.addCircle(x, z, 0.3)
        } else for (let w = 0; w < 2; w++) tuft(nearTile(x, z), x + (rnd() - 0.5) * 1.5, 0, z + (rnd() - 0.5) * 1.5, 0.4 + rnd() * 0.4, rnd)
      }
    }
  }
}

function inGreen(poly: number[][], x: number, z: number) {
  let inside = false
  for (const r of poly)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i] / 10, zi = r[i + 1] / 10, xj = r[j] / 10, zj = r[j + 1] / 10
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
    }
  return inside
}
