import type { MapData, Poly } from '../world/mapdata'

// Round minimap, turning with the camera so "up" is the way you are looking.
// The streets are drawn once into an offscreen canvas; each frame copies a rotated window of it.
const PPM = 0.8 // pixels per metre in the offscreen map

export class Minimap {
  private el: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private map: HTMLCanvasElement
  private x0: number
  private z0: number
  private size: number

  constructor(data: MapData, tower: [number, number] | null) {
    const P = data.play
    const pad = 60
    this.x0 = P.x0 - pad
    this.z0 = P.z0 - pad
    const w = Math.ceil((P.x1 - P.x0 + pad * 2) * PPM)
    const h = Math.ceil((P.z1 - P.z0 + pad * 2) * PPM)
    this.map = document.createElement('canvas')
    this.map.width = w
    this.map.height = h
    const g = this.map.getContext('2d')!
    g.fillStyle = '#3a342c'
    g.fillRect(0, 0, w, h)
    const fill = (polys: Poly[], colour: string) => {
      g.fillStyle = colour
      for (const poly of polys) {
        g.beginPath()
        for (const flat of poly) {
          for (let i = 0; i < flat.length; i += 2) {
            const x = (flat[i] / 10 - this.x0) * PPM, y = (flat[i + 1] / 10 - this.z0) * PPM
            if (i === 0) g.moveTo(x, y)
            else g.lineTo(x, y)
          }
          g.closePath()
        }
        g.fill('evenodd')
      }
    }
    for (const t of data.tiles) {
      fill(t.green, '#4d5636')
      fill(t.road, '#8d877c')
      fill(t.walk, '#6e675c')
    }
    g.fillStyle = '#211d19'
    for (const b of data.buildings) {
      g.beginPath()
      for (let i = 0; i < b.r.length; i += 2) {
        const x = (b.r[i] / 10 - this.x0) * PPM, y = (b.r[i + 1] / 10 - this.z0) * PPM
        if (i === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.closePath()
      g.fill()
    }
    if (tower) {
      // the Empress Market clock tower, for finding your way
      const x = (tower[0] - this.x0) * PPM, y = (tower[1] - this.z0) * PPM
      g.fillStyle = '#e9c46a'
      g.beginPath()
      g.arc(x, y, 6, 0, Math.PI * 2)
      g.fill()
    }

    this.el = document.createElement('canvas')
    this.el.id = 'minimap'
    this.size = 0
    document.body.append(this.el)
    this.ctx = this.el.getContext('2d')!
  }

  // Adds things built in the game (the Keamari yard's container blocks and fence) to the drawn map.
  addOutlines(rings: [number, number][][], lines: [number, number, number, number][]) {
    const g = this.map.getContext('2d')!
    const X = (x: number) => (x - this.x0) * PPM, Y = (z: number) => (z - this.z0) * PPM
    g.fillStyle = '#5e5448'
    for (const r of rings) {
      g.beginPath()
      r.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))))
      g.closePath()
      g.fill()
    }
    g.strokeStyle = '#a39a8c'
    g.lineWidth = 1.5
    g.beginPath()
    for (const [ax, az, bx, bz] of lines) {
      g.moveTo(X(ax), Y(az))
      g.lineTo(X(bx), Y(bz))
    }
    g.stroke()
  }

  show(on: boolean) {
    this.el.hidden = !on
  }

  // x, z: player; yaw: camera yaw; heading: player heading; metresAcross: zoom; bike: bike position or null;
  // goal: the mission marker or null (both stay on the rim when out of range).
  draw(x: number, z: number, yaw: number, heading: number, metresAcross: number, bike: [number, number] | null, goal: [number, number] | null = null) {
    const css = this.el.clientWidth
    const px = Math.round(css * Math.min(devicePixelRatio, 2))
    if (px !== this.size) {
      this.size = this.el.width = this.el.height = px
    }
    const S = this.size
    const c = this.ctx
    const scale = S / (metresAcross * PPM)
    // rotate so the camera's forward (sin yaw, cos yaw) in x/z points up the screen
    const rot = -Math.PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw))
    c.save()
    c.clearRect(0, 0, S, S)
    c.translate(S / 2, S / 2)
    c.rotate(rot)
    c.scale(scale, scale)
    c.translate(-(x - this.x0) * PPM, -(z - this.z0) * PPM)
    c.drawImage(this.map, 0, 0)
    c.restore()

    const toScreen = (wx: number, wz: number) => {
      const dx = (wx - x) * PPM * scale, dy = (wz - z) * PPM * scale
      const cr = Math.cos(rot), sr = Math.sin(rot)
      return [S / 2 + dx * cr - dy * sr, S / 2 + dx * sr + dy * cr]
    }
    const dot = (p: [number, number], fill: string, stroke: string, r: number) => {
      let [bx, by] = toScreen(p[0], p[1])
      const dx = bx - S / 2, dy = by - S / 2
      const d = Math.hypot(dx, dy), lim = S / 2 - S * 0.07
      if (d > lim) { bx = S / 2 + (dx / d) * lim; by = S / 2 + (dy / d) * lim }
      c.fillStyle = fill
      c.strokeStyle = stroke
      c.lineWidth = S * 0.012
      c.beginPath()
      c.arc(bx, by, S * r, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
    if (bike) dot(bike, '#4fb3d9', '#0d2a36', 0.035)
    if (goal) dot(goal, '#f2b64a', '#3a2408', 0.045)
    // player arrow
    c.save()
    c.translate(S / 2, S / 2)
    c.rotate(yaw - heading)
    const a = S * 0.05
    c.fillStyle = '#f3e6cf'
    c.strokeStyle = '#1b1712'
    c.lineWidth = S * 0.012
    c.beginPath()
    c.moveTo(0, -a)
    c.lineTo(a * 0.7, a * 0.75)
    c.lineTo(0, a * 0.4)
    c.lineTo(-a * 0.7, a * 0.75)
    c.closePath()
    c.fill()
    c.stroke()
    c.restore()
  }
}
