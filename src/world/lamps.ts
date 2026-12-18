import * as THREE from 'three'
import { GeoBuilder, STYLE, rng } from './builder'
import { LAYER } from './textures'
import { WALK, type Surface } from './surface'
import type { Collision } from './collision'
import type { MapData } from './mapdata'

// Street lamps (plan section 5, night): concrete poles with an arm over the road along every driven road, and
// the light they throw painted into a texture over the whole map (orange pools on the road, a warm spill in
// front of shop fronts). The world shader adds it at night; no real lights. The lamp heads glow at night.
const SPACING = 34
const PPM = 1 // pixels per metre of the light texture
const DRIVEN = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service'])
const POLE = new THREE.Color(0x8d8a84)
const POLE_GEO = new THREE.CylinderGeometry(0.06, 0.1, 1, 6).translate(0, 0.5, 0)

export interface Lamps {
  texture: THREE.CanvasTexture
  paint(x: number, z: number, r: number, rgb: string, a: number): void // another pool (floodlights)
  heads: THREE.Object3D // glowing heads and their halos (halos only at night)
  setNight(on: boolean): void
}

export function buildLamps(map: MapData, worldTile: (x: number, z: number) => GeoBuilder, surface: Surface, col: Collision): Lamps {
  const rnd = rng(0.4127)
  const E = map.ext
  const W = Math.ceil((E.x1 - E.x0) * PPM), H = Math.ceil((E.z1 - E.z0) * PPM)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  g.globalCompositeOperation = 'lighter'
  const px = (x: number) => (x - E.x0) * PPM, pz = (z: number) => (z - E.z0) * PPM
  const pool = (x: number, z: number, r: number, c: string, a: number) => {
    const grd = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r * PPM)
    grd.addColorStop(0, `rgba(${c},${a})`)
    grd.addColorStop(0.45, `rgba(${c},${a * 0.55})`)
    grd.addColorStop(1, `rgba(${c},0)`)
    g.fillStyle = grd
    g.fillRect(px(x - r), pz(z - r), r * 2 * PPM, r * 2 * PPM)
  }

  // shop fronts: a warm spill on the footpath in front of most street-facing walls
  const P = map.play
  for (const b of map.buildings) {
    if (b.x) continue
    const n = b.r.length / 2
    for (const e of b.e) {
      if (rnd() < 0.35) continue // shutters down
      const ax = b.r[e * 2] / 10, az = b.r[e * 2 + 1] / 10
      const bx = b.r[((e + 1) % n) * 2] / 10, bz = b.r[((e + 1) % n) * 2 + 1] / 10
      const len = Math.hypot(bx - ax, bz - az)
      if (len < 3) continue
      const ox = (bz - az) / len, oz = -(bx - ax) / len // outward
      for (let s = 1.5; s < len - 1; s += 3.5) {
        const x = ax + ((bx - ax) * s) / len + ox * 1.6, z = az + ((bz - az) * s) / len + oz * 1.6
        pool(x, z, 3.2, '255,196,120', 0.16 + rnd() * 0.1)
      }
    }
  }

  // lamps along the driven roads, on the footpath at the kerb, sides alternating
  const heads: number[] = []
  const tmp = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (const r of map.roads) {
    if (!DRIVEN.has(map.types[r.t])) continue
    const p = r.p
    let carry = SPACING * rnd()
    let side = rnd() < 0.5 ? 1 : -1
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i] / 10, az = p[i + 1] / 10, bx = p[i + 2] / 10, bz = p[i + 3] / 10
      const len = Math.hypot(bx - ax, bz - az)
      if (len < 0.01) continue
      const dx = (bx - ax) / len, dz = (bz - az) / len
      for (let s = carry; s < len; s += SPACING) {
        side = -side
        const off = r.w / 2 + 0.5
        const lx = dz * side, lz = -dx * side // to this side of the road
        const x = ax + dx * s + lx * off, z = az + dz * s + lz * off
        if (x < P.x0 || x > P.x1 || z < P.z0 || z > P.z1) continue
        if (surface.kind(x, z) !== WALK || col.inside(x, z) || col.resolve({ x, z }, 0.3) > 0) continue
        const h = 7.2
        const geo = worldTile(x, z)
        geo.geometry(POLE_GEO, tmp.makeScale(1, h, 1).setPosition(x, 0.17, z), POLE, [LAYER.concrete, STYLE.prop, rnd(), 1])
        // the arm reaches out over the road
        const ex = x - lx * 1.7, ez = z - lz * 1.7
        q.setFromUnitVectors(up, new THREE.Vector3(-lx, 0.25, -lz).normalize())
        tmp.compose(new THREE.Vector3(x, h + 0.05, z), q, new THREE.Vector3(0.6, 1.75, 0.6))
        geo.geometry(POLE_GEO, tmp, POLE, [LAYER.concrete, STYLE.prop, rnd(), 1])
        col.addCircle(x, z, 0.14)
        heads.push(ex, h + 0.35, ez)
        pool(ex, ez, 11, '255,150,62', 0.62)
      }
      carry = ((carry - len) % SPACING + SPACING) % SPACING
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.flipY = false // canvas row 0 is the map's north edge, as the shaders sample it

  // the heads: small boxes, grey by day, glowing orange at night, with a halo
  const n = heads.length / 3
  const headMat = new THREE.MeshBasicMaterial({ color: 0x77736c })
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), headMat, n)
  const pos = new Float32Array(heads)
  for (let i = 0; i < n; i++) head.setMatrixAt(i, tmp.makeTranslation(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]))
  head.frustumCulled = false
  const halo = document.createElement('canvas')
  halo.width = halo.height = 64
  const hg = halo.getContext('2d')!
  const grd = hg.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,214,150,1)')
  grd.addColorStop(0.2, 'rgba(255,170,80,0.55)')
  grd.addColorStop(1, 'rgba(255,140,50,0)')
  hg.fillStyle = grd
  hg.fillRect(0, 0, 64, 64)
  const pts = new THREE.BufferGeometry()
  pts.setAttribute('position', new THREE.BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? v - 0.12 : v)), 3))
  const halos = new THREE.Points(pts, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(halo), size: 3.2, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }))
  halos.frustumCulled = false
  halos.visible = false
  const group = new THREE.Group()
  group.add(head, halos)
  return {
    texture,
    paint(x, z, r, rgb, a) {
      pool(x, z, r, rgb, a)
      texture.needsUpdate = true
    },
    heads: group,
    setNight(on) {
      headMat.color.set(on ? 0xffd49a : 0x77736c)
      if (on) headMat.color.multiplyScalar(2.2)
      halos.visible = on
    },
  }
}
