// Flat-ground collision: circles against wall segments and round obstacles, looked up through a grid.
// No physics engine (plan section 4).
const CELL = 8

export class Collision {
  private seg: number[] = [] // ax, az, bx, bz per segment
  private circ: number[] = [] // x, z, r per circle
  private segGrid = new Map<number, number[]>()
  private circGrid = new Map<number, number[]>()
  private rings: [number, number][][] = []
  private ringGrid = new Map<number, number[]>()
  private base: [number, number] | null = null // segment and circle counts when mission walls began

  private key(ix: number, iz: number) {
    return (ix + 4096) * 8192 + (iz + 4096)
  }
  private cells(x0: number, z0: number, x1: number, z1: number, fn: (k: number) => void) {
    for (let ix = Math.floor(Math.min(x0, x1) / CELL); ix <= Math.floor(Math.max(x0, x1) / CELL); ix++)
      for (let iz = Math.floor(Math.min(z0, z1) / CELL); iz <= Math.floor(Math.max(z0, z1) / CELL); iz++) fn(this.key(ix, iz))
  }
  private push(grid: Map<number, number[]>, k: number, i: number) {
    let a = grid.get(k)
    if (!a) grid.set(k, (a = []))
    a.push(i)
  }

  addSegment(ax: number, az: number, bx: number, bz: number) {
    const i = this.seg.length / 4
    this.seg.push(ax, az, bx, bz)
    this.cells(ax, az, bx, bz, (k) => this.push(this.segGrid, k, i))
  }

  // A solid outline: its walls block, and points inside it count as inside a building.
  addRing(ring: [number, number][]) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      this.addSegment(a[0], a[1], b[0], b[1])
    }
    const r = this.rings.length
    this.rings.push(ring)
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (const [x, z] of ring) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z)
    }
    this.cells(x0, z0, x1, z1, (k) => this.push(this.ringGrid, k, r))
  }

  addCircle(x: number, z: number, r: number) {
    const i = this.circ.length / 3
    this.circ.push(x, z, r)
    this.cells(x - r, z - r, x + r, z + r, (k) => this.push(this.circGrid, k, i))
  }

  // Mission walls and obstacles: everything added after beginTemp() is taken away by endTemp().
  beginTemp() {
    this.endTemp()
    this.base = [this.seg.length / 4, this.circ.length / 3]
  }
  endTemp() {
    if (!this.base) return
    const [s, c] = this.base
    this.base = null
    if (this.seg.length / 4 > s) {
      this.seg.length = s * 4
      for (const a of this.segGrid.values()) for (let i = a.length - 1; i >= 0; i--) if (a[i] >= s) a.splice(i, 1)
    }
    if (this.circ.length / 3 > c) {
      this.circ.length = c * 3
      for (const a of this.circGrid.values()) for (let i = a.length - 1; i >= 0; i--) if (a[i] >= c) a.splice(i, 1)
    }
  }

  inside(x: number, z: number) {
    for (const r of this.ringGrid.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const ring = this.rings[r]
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i], [xj, zj] = ring[j]
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
      }
      if (inside) return true
    }
    return false
  }

  // Pushes the circle at p out of every wall and obstacle it overlaps. Returns the push length.
  resolve(p: { x: number; z: number }, r: number) {
    let total = 0
    for (let pass = 0; pass < 2; pass++) {
      const seen = new Set<number>()
      this.cells(p.x - r, p.z - r, p.x + r, p.z + r, (k) => {
        for (const i of this.segGrid.get(k) ?? []) {
          if (seen.has(i)) continue
          seen.add(i)
          const ax = this.seg[i * 4], az = this.seg[i * 4 + 1], bx = this.seg[i * 4 + 2], bz = this.seg[i * 4 + 3]
          const dx = bx - ax, dz = bz - az
          const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)))
          const cx = ax + t * dx, cz = az + t * dz
          const ox = p.x - cx, oz = p.z - cz
          const d = Math.hypot(ox, oz)
          if (d < r && d > 1e-6) {
            p.x += (ox / d) * (r - d)
            p.z += (oz / d) * (r - d)
            total += r - d
          }
        }
        for (const i of this.circGrid.get(k) ?? []) {
          if (seen.has(-1 - i)) continue
          seen.add(-1 - i)
          const ox = p.x - this.circ[i * 3], oz = p.z - this.circ[i * 3 + 1]
          const d = Math.hypot(ox, oz)
          const rr = r + this.circ[i * 3 + 2]
          if (d < rr && d > 1e-6) {
            p.x += (ox / d) * (rr - d)
            p.z += (oz / d) * (rr - d)
            total += rr - d
          }
        }
      })
    }
    return total
  }

  // Fraction (0..1) of the way from (x0, z0) to (x1, z1) before the first wall. Used to keep the camera out of walls.
  ray(x0: number, z0: number, x1: number, z1: number) {
    let best = 1
    const rx = x1 - x0, rz = z1 - z0
    const seen = new Set<number>()
    this.cells(x0, z0, x1, z1, (k) => {
      for (const i of this.segGrid.get(k) ?? []) {
        if (seen.has(i)) continue
        seen.add(i)
        const ax = this.seg[i * 4], az = this.seg[i * 4 + 1]
        const sx = this.seg[i * 4 + 2] - ax, sz = this.seg[i * 4 + 3] - az
        const den = rx * sz - rz * sx
        if (Math.abs(den) < 1e-9) continue
        const t = ((ax - x0) * sz - (az - z0) * sx) / den
        const u = ((ax - x0) * rz - (az - z0) * rx) / den
        if (t >= 0 && t < best && u >= 0 && u <= 1) best = t
      }
      // round obstacles (tree trunks), a little fattened so the camera clears them
      for (const i of this.circGrid.get(k) ?? []) {
        if (seen.has(-1 - i)) continue
        seen.add(-1 - i)
        const ox = x0 - this.circ[i * 3], oz = z0 - this.circ[i * 3 + 1]
        const r = this.circ[i * 3 + 2] + 0.25
        const a = rx * rx + rz * rz
        const b = 2 * (ox * rx + oz * rz)
        const c = ox * ox + oz * oz - r * r
        const disc = b * b - 4 * a * c
        if (disc < 0 || a < 1e-9) continue
        const t = (-b - Math.sqrt(disc)) / (2 * a)
        if (t >= 0 && t < best) best = t
      }
    })
    return best
  }
}
