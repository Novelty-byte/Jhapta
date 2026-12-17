import * as THREE from 'three'
import { GeoBuilder, STYLE } from './builder'
import { LAYER } from './textures'
import type { MapData } from './mapdata'
import type { Footprint } from './lightmap'

const STONE = new THREE.Color(0xf0dfbf)
const STONE_DARK = new THREE.Color(0xa8916c)
const SPIRE = new THREE.Color(0x8c7556)

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3(1, 1, 1)
const _p = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

function clockCanvas() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#a8916c'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#efe8d6'
  g.beginPath()
  g.arc(128, 128, 118, 0, Math.PI * 2)
  g.fill()
  g.lineWidth = 8
  g.strokeStyle = '#2a2420'
  g.stroke()
  g.fillStyle = '#2a2420'
  g.font = 'bold 26px Georgia, serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
  roman.forEach((r, i) => {
    const a = (i / 12) * Math.PI * 2
    g.fillText(r, 128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92)
  })
  const hand = (a: number, len: number, w: number) => {
    g.lineWidth = w
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(128, 128)
    g.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len)
    g.stroke()
  }
  hand(((4 + 10 / 60) / 12) * Math.PI * 2, 55, 9) // ten past four in the afternoon
  hand((10 / 60) * Math.PI * 2, 84, 6)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Empress Market, hand-built on its OpenStreetMap lot. The clock tower stands on the lot edge
// nearest the market's map point (mission 1 pickup).
export function buildEmpress(map: MapData, worldTile: (x: number, z: number) => GeoBuilder) {
  if (!map.empress) return null
  const lot: THREE.Vector2[] = []
  for (let i = 0; i < map.empress.length; i += 2) lot.push(new THREE.Vector2(map.empress[i] / 10, map.empress[i + 1] / 10))
  if (lot.length > 4 && lot[0].distanceTo(lot[lot.length - 1]) < 0.1) lot.pop()
  const centre = lot.reduce((s, p) => s.add(p), new THREE.Vector2()).divideScalar(lot.length)
  let best = 0
  for (let i = 1; i < lot.length; i++) if (lot[i].distanceTo(lot[(i + 1) % lot.length]) > lot[best].distanceTo(lot[(best + 1) % lot.length])) best = i
  const ex = lot[(best + 1) % lot.length].clone().sub(lot[best]).normalize()
  const ey = new THREE.Vector2(-ex.y, ex.x)
  let L = 0, W = 0
  for (const p of lot) {
    const d = p.clone().sub(centre)
    L = Math.max(L, Math.abs(d.dot(ex)))
    W = Math.max(W, Math.abs(d.dot(ey)))
  }
  const hl = L - 3, hw = W - 3 // half sizes of the hall
  const angle = Math.atan2(-ex.y, ex.x) // rotation about y that maps local +x to ex
  const geo = worldTile(centre.x, centre.y)
  const toWorld = (lx: number, lz: number) => new THREE.Vector2(centre.x + ex.x * lx + ey.x * lz, centre.y + ex.y * lx + ey.y * lz)
  const place = (lx: number, y: number, lz: number, rot = 0) => {
    const w = toWorld(lx, lz)
    _q.setFromAxisAngle(_up, angle + rot)
    return _m.compose(_p.set(w.x, y, w.y), _q, _s)
  }

  // tower side: the hall face whose midpoint is nearest the landmark
  const lm = map.landmarks.empress ? new THREE.Vector2(...map.landmarks.empress) : centre
  const sides = [[0, -hw, 0], [0, hw, Math.PI], [hl, 0, -Math.PI / 2], [-hl, 0, Math.PI / 2]] as const
  const side = sides.reduce((a, b) => (toWorld(a[0], a[1]).distanceTo(lm) <= toWorld(b[0], b[1]).distanceTo(lm) ? a : b))
  const outward = new THREE.Vector2(side[0], side[1]).normalize()

  const HALL = 13
  geo.box(place(0, 0, 0), hl * 2, HALL, hw * 2, STONE, [LAYER.stone, STYLE.stone, 0.31, 99])
  // battlements along the parapet
  const merlons = (len: number, lx: number, lz: number, along: 'x' | 'z') => {
    for (let s = -len / 2 + 0.6; s < len / 2; s += 1.25) {
      const x = along === 'x' ? lx + s : lx
      const z = along === 'z' ? lz + s : lz
      geo.box(place(x, HALL, z), 0.6, 0.75, 0.6, STONE, [LAYER.stone, STYLE.prop, 0.2, 0])
    }
  }
  merlons(hl * 2, 0, -hw + 0.3, 'x')
  merlons(hl * 2, 0, hw - 0.3, 'x')
  merlons(hw * 2, -hl + 0.3, 0, 'z')
  merlons(hw * 2, hl - 0.3, 0, 'z')
  // corner turrets with pointed caps
  const cone4 = new THREE.ConeGeometry(2.4, 3.4, 4, 1)
  cone4.rotateY(Math.PI / 4)
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    geo.box(place(sx * (hl - 1.2), 0, sz * (hw - 1.2)), 3.4, 17, 3.4, STONE, [LAYER.stone, STYLE.stone, 0.47, 3.4])
    geo.geometry(cone4, place(sx * (hl - 1.2), 17 + 1.7, sz * (hw - 1.2)), SPIRE, [LAYER.stone, STYLE.solid, 0, 0])
  }

  // clock tower
  const S = 7.6
  const tx = side[0] === 0 ? 0 : side[0] + outward.x * (S / 2 - 1)
  const tz = side[1] === 0 ? 0 : side[1] + outward.y * (S / 2 - 1)
  const rot = side[2]
  geo.box(place(tx, 0, tz, rot), S, 27, S, STONE, [LAYER.stone, STYLE.stone, 0.73, S])
  for (const h of [13, 20, 26.6]) geo.box(place(tx, h, tz, rot), S + 0.5, 0.4, S + 0.5, STONE_DARK, [LAYER.stone, STYLE.prop, 0.5, 0])
  geo.box(place(tx, 27, tz, rot), S - 0.8, 7.2, S - 0.8, STONE, [LAYER.stone, STYLE.prop, 0.9, 0])
  geo.box(place(tx, 34.2, tz, rot), S + 0.2, 0.7, S + 0.2, STONE_DARK, [LAYER.stone, STYLE.prop, 0.6, 0])
  const spire = new THREE.ConeGeometry((S - 0.6) * 0.7071, 9.5, 4, 1)
  spire.rotateY(Math.PI / 4)
  geo.geometry(spire, place(tx, 34.9 + 4.75, tz, rot), SPIRE, [LAYER.stone, STYLE.solid, 0, 0])
  const pin = new THREE.ConeGeometry(0.55, 2.6, 4, 1)
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const o = S / 2 - 0.3
    const w = new THREE.Vector2(sx * o, sz * o).rotateAround(new THREE.Vector2(), -rot)
    geo.box(place(tx + w.x, 34.9, tz + w.y, rot), 0.7, 1.2, 0.7, STONE, [LAYER.stone, STYLE.prop, 0.4, 0])
    geo.geometry(pin, place(tx + w.x, 36.1 + 1.3, tz + w.y, rot), SPIRE, [LAYER.stone, STYLE.solid, 0, 0])
  }
  const finial = new THREE.CylinderGeometry(0.08, 0.12, 2.2, 6)
  geo.geometry(finial, place(tx, 44.4 + 1.1, tz, rot), STONE_DARK, [LAYER.stone, STYLE.solid, 0, 0])

  // clock faces on the four sides of the belfry
  const faces = new GeoBuilder()
  const whole: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const edge: [number, number][] = [[0, 0], [0.02, 0], [0.02, 0.02], [0, 0.02]]
  for (let k = 0; k < 4; k++) {
    const r = rot + (k * Math.PI) / 2
    const off = new THREE.Vector2(0, (S - 0.8) / 2 + 0.06).rotateAround(new THREE.Vector2(), -r)
    faces.box(place(tx + off.x, 28.9, tz + off.y, r), 3.4, 3.4, 0.12, new THREE.Color(1, 1, 1), [0, 0, 0, 0], (f) => (f === 0 ? whole : edge))
  }

  const tw = toWorld(tx, tz)
  const corners = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([x, z]) => toWorld(x, z))
  const tc = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
    const w = new THREE.Vector2((sx * S) / 2, (sz * S) / 2).rotateAround(new THREE.Vector2(), -rot)
    return toWorld(tx + w.x, tz + w.y)
  })
  const footprints: Footprint[] = [
    { ring: corners.map((p) => [p.x, p.y]), height: HALL + 0.75 },
    { ring: tc.map((p) => [p.x, p.y]), height: 40 },
  ]
  return { footprints, faces, clockTexture: clockCanvas(), tower: [tw.x, tw.y] as [number, number], centre: [centre.x, centre.y] as [number, number] }
}
