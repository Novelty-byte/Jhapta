import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { MapData } from './mapdata'
import type { Footprint } from './lightmap'

// Sizes of the model built by scripts/blender/empress.py (metres; model x along the hall, z across it,
// the clock tower on the -z side).
const HL = 35.6, HW = 31.4 // half length and half width of the halls
const PAV = 13, PAV_OUT = 0.4 // corner pavilions, standing proud of the halls
const TW = 9, TZ = HW + 2.6 - TW / 2 // clock tower width and centre
const GW = 9, GOUT = 1.3 // gabled entrances on the other three sides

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
  t.flipY = false // glTF texture coordinates
  return t
}

export interface EmpressSite {
  footprints: Footprint[]
  tower: [number, number]
  centre: [number, number]
  clockTexture: THREE.Texture
  place(model: THREE.Object3D): void
}

// Empress Market on its OpenStreetMap lot: the model is fitted to the lot, with the clock tower on the
// long side nearest the market's map point (mission 1 pickup).
export function siteEmpress(map: MapData): EmpressSite | null {
  if (!map.empress) return null
  const lot: THREE.Vector2[] = []
  for (let i = 0; i < map.empress.length; i += 2) lot.push(new THREE.Vector2(map.empress[i] / 10, map.empress[i + 1] / 10))
  if (lot.length > 4 && lot[0].distanceTo(lot[lot.length - 1]) < 0.1) lot.pop()
  const centre = lot.reduce((s, p) => s.add(p), new THREE.Vector2()).divideScalar(lot.length)
  let best = 0
  for (let i = 1; i < lot.length; i++) if (lot[i].distanceTo(lot[(i + 1) % lot.length]) > lot[best].distanceTo(lot[(best + 1) % lot.length])) best = i
  let ex = lot[(best + 1) % lot.length].clone().sub(lot[best]).normalize()
  let ey = new THREE.Vector2(-ex.y, ex.x)
  // turn the frame half round if the map point is on the +z side, so the tower (-z) faces it
  const lm = map.landmarks.empress ? new THREE.Vector2(...map.landmarks.empress) : centre
  if (lm.clone().sub(centre).dot(ey) > 0) { ex = ex.negate(); ey = ey.negate() }
  let L = 0, W = 0
  for (const p of lot) {
    const d = p.clone().sub(centre)
    L = Math.max(L, Math.abs(d.dot(ex)))
    W = Math.max(W, Math.abs(d.dot(ey)))
  }
  const sx = (L - 3) / HL, sz = (W - 3) / HW // the halls stand 3 m in from the lot edge
  const angle = Math.atan2(-ex.y, ex.x) // rotation about y that maps model +x to ex
  const toWorld = (lx: number, lz: number): [number, number] => [centre.x + ex.x * lx * sx + ey.x * lz * sz, centre.y + ex.y * lx * sx + ey.y * lz * sz]
  const rect = (x0: number, z0: number, x1: number, z1: number, height: number): Footprint =>
    ({ ring: [toWorld(x0, z0), toWorld(x1, z0), toWorld(x1, z1), toWorld(x0, z1)], height })

  const px = HL - PAV / 2 + PAV_OUT, pz = HW - PAV / 2 + PAV_OUT, ph = PAV / 2
  const footprints: Footprint[] = [
    rect(-HL, -HW, HL, HW, 9.5),
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => rect(a * px - ph, b * pz - ph, a * px + ph, b * pz + ph, 15)),
    rect(-TW / 2, -TZ - TW / 2, TW / 2, -TZ + TW / 2, 40),
    rect(-GW / 2, HW - 0.5, GW / 2, HW + GOUT, 12),
    rect(HL - 0.5, -GW / 2, HL + GOUT, GW / 2, 12),
    rect(-HL - GOUT, -GW / 2, -HL + 0.5, GW / 2, 12),
  ]
  return {
    footprints,
    tower: toWorld(0, -TZ),
    centre: [centre.x, centre.y],
    clockTexture: clockCanvas(),
    place(model) {
      model.position.set(centre.x, 0, centre.y)
      model.rotation.set(0, angle, 0)
      model.scale.set(sx, 1, sz)
    },
  }
}

// The market model from its glTF, with the game's materials; the clock faces get the painted dial.
export function empressModel(gltf: GLTF, site: EmpressSite, material: (src: THREE.MeshStandardMaterial) => THREE.Material) {
  const model = gltf.scene
  model.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const out = mats.map((m) => {
      const src = m as THREE.MeshStandardMaterial
      if (src.name === 'EM_Clock') src.map = site.clockTexture
      return material(src)
    })
    mesh.material = Array.isArray(mesh.material) ? out : out[0]
  })
  site.place(model)
  model.updateMatrixWorld(true)
  model.matrixAutoUpdate = false
  return model
}
