import * as THREE from 'three'
import type { Rect } from './mapdata'

export interface Footprint {
  ring: [number, number][] // metres
  height: number
}

// Baked once at load: R = sun shadow on the ground (1 lit, 0 shadow), G = ambient occlusion near walls.
// Each building's shadow is its footprint swept along the sun direction (footprint, moved copy and the swept edges).
export function bakeGroundLight(footprints: Footprint[], rect: Rect, sunDir: THREE.Vector3, ppm: number): THREE.DataTexture {
  const w = Math.ceil((rect.x1 - rect.x0) * ppm)
  const h = Math.ceil((rect.z1 - rect.z0) * ppm)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const sx = (-sunDir.x / sunDir.y) * ppm
  const sz = (-sunDir.z / sunDir.y) * ppm
  const px = (x: number) => (x - rect.x0) * ppm
  const pz = (z: number) => (z - rect.z0) * ppm

  const draw = (shadow: boolean) => {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#000'
    for (const f of footprints) {
      const dx = shadow ? sx * f.height : 0
      const dz = shadow ? sz * f.height : 0
      const pts = f.ring.map(([x, z]) => [px(x), pz(z)])
      const poly = (ox: number, oz: number) => {
        ctx.beginPath()
        pts.forEach(([x, z], i) => (i ? ctx.lineTo(x + ox, z + oz) : ctx.moveTo(x + ox, z + oz)))
        ctx.fill()
      }
      poly(0, 0)
      if (!shadow) continue
      poly(dx, dz)
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i]
        const [bx, bz] = pts[(i + 1) % pts.length]
        ctx.beginPath()
        ctx.moveTo(ax, az)
        ctx.lineTo(bx, bz)
        ctx.lineTo(bx + dx, bz + dz)
        ctx.lineTo(ax + dx, az + dz)
        ctx.fill()
      }
    }
    const img = ctx.getImageData(0, 0, w, h).data
    const ch = new Float32Array(w * h)
    for (let i = 0; i < ch.length; i++) ch[i] = img[i * 4]
    return ch
  }

  const shadow = blur(draw(true), w, h, 1, 2)
  const ao = blur(draw(false), w, h, Math.max(1, Math.round(2.2 * ppm)), 3)
  const data = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = shadow[i]
    data[i * 4 + 1] = ao[i]
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

// Separable box blur, repeated: close to a gaussian.
function blur(src: Float32Array, w: number, h: number, r: number, passes: number) {
  let a = src
  let b = new Float32Array(src.length)
  const n = 2 * r + 1
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w
      let s = 0
      for (let x = -r; x <= r; x++) s += a[row + Math.min(w - 1, Math.max(0, x))]
      for (let x = 0; x < w; x++) {
        b[row + x] = s / n
        s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)]
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s / n
        s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]
      }
    }
  }
  return a
}
