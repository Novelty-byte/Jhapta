import type { MapData, Poly } from './mapdata'
import { KERB } from './ground'

// What lies under a point: footpath (raised by the kerb), road, or anything else; and whether it's a green
// patch (parks, lawns). Looked up through grids.
export const ROAD = 2
export const WALK = 1
const GREEN = 3
const CELL = 16

interface Entry {
  kind: number
  rings: Float64Array[] // metres, flat x, z
}

export class Surface {
  private grid = new Map<number, Entry[]>()
  private greens = new Map<number, Entry[]>()

  constructor(map: MapData) {
    for (const t of map.tiles) {
      for (const p of t.walk) this.add(p, WALK)
      for (const p of t.road) this.add(p, ROAD)
      for (const p of t.green) this.add(p, GREEN, this.greens)
    }
  }

  private key(ix: number, iz: number) {
    return (ix + 4096) * 8192 + (iz + 4096)
  }

  private add(poly: Poly, kind: number, grid = this.grid) {
    const rings = poly.map((flat) => Float64Array.from(flat, (v) => v / 10))
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    const o = rings[0]
    for (let i = 0; i < o.length; i += 2) {
      x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1])
    }
    const e = { kind, rings }
    for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++)
      for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
        const k = this.key(ix, iz)
        let a = grid.get(k)
        if (!a) grid.set(k, (a = []))
        a.push(e)
      }
  }

  kind(x: number, z: number) {
    return this.lookup(this.grid, x, z)
  }

  // On a green patch (and not on a road or footpath crossing it).
  isGreen(x: number, z: number) {
    return this.lookup(this.greens, x, z) === GREEN && this.kind(x, z) === 0
  }

  private lookup(grid: Map<number, Entry[]>, x: number, z: number) {
    for (const e of grid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      // even-odd over the outer ring and its holes
      let inside = false
      for (const r of e.rings)
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]
          if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
        }
      if (inside) return e.kind
    }
    return 0
  }

  height(x: number, z: number) {
    return this.kind(x, z) === WALK ? KERB : 0
  }
}
