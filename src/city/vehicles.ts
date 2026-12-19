import * as THREE from 'three'
import { GeoBuilder, STYLE } from '../world/builder'
import { at, CAR_COLORS } from '../world/props'

// Traffic vehicles at real sizes (plan section 14), local x = forward, y up, ground at 0.
// Each model is split into its paint (white, tinted per vehicle by the instance colour) and the parts that
// keep their colour (glass, tyres, canvas, chrome); the wheels are drawn separately so they can turn.

export interface Wheel {
  x: number
  z: number
  r: number
  w: number
}

export interface VehicleModel {
  name: string
  paint: THREE.BufferGeometry | null
  fixed: THREE.BufferGeometry
  wheels: Wheel[]
  length: number
  width: number
  colors: THREE.Color[]
  top: number // m/s
}

const C = (hex: number) => new THREE.Color(hex)
const DARK = C(0x161616)
const CHROME = C(0xb8b8b4)
const solid = (seed = 0): [number, number, number, number] => [0, STYLE.solid, seed, 0]
const I = new THREE.Matrix4()

// The vehicles are built in Blender (scripts/blender/vehicles.py, public/models/vehicles.glb), each as two meshes
// with vertex colours: <name>_paint and <name>_fixed. main.ts loads them before the city starts.
export type VehicleParts = Record<string, { paint: THREE.BufferGeometry; fixed: THREE.BufferGeometry }>
let loaded: VehicleParts = {}
export function setVehicleParts(p: VehicleParts) {
  loaded = p
}

// A Blender mesh in the world material's layout: RGB vertex colour and solid-prop attributes.
export function vehicleGeometry(src: THREE.BufferGeometry) {
  const g = src.clone()
  const n = g.getAttribute('position').count
  const c = g.getAttribute('color')
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aWall', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  const info = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) info[i * 4 + 1] = STYLE.solid
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4))
  return g
}

const pair = (x: number, z: number, r: number, w: number): Wheel[] => [{ x, z, r, w }, { x, z: -z, r, w }]
function model(name: string, length: number, width: number, top: number, wheels: Wheel[], colors: THREE.Color[]): VehicleModel {
  const b = loaded[name]
  return { name, paint: b.paint.clone(), fixed: b.fixed.clone(), length, width, top, wheels, colors }
}

export function wheelGeometry() {
  const g = new GeoBuilder()
  g.geometry(new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2), I, DARK, solid())
  g.geometry(new THREE.CylinderGeometry(0.55, 0.55, 1.04, 10).rotateX(Math.PI / 2), I, CHROME, solid())
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    for (const z of [0.52, -0.52]) g.box(at(I, Math.cos(a) * 0.3, Math.sin(a) * 0.3 - 0.06, z), 0.12, 0.12, 0.04, DARK, solid())
  }
  return g.build()
}

export function vehicleModels() {
  return [
    model('car', 3.9, 1.6, 11, [...pair(1.18, 0.68, 0.29, 0.2), ...pair(-1.2, 0.68, 0.29, 0.2)], CAR_COLORS),
    model('rickshaw', 2.65, 1.32, 9, [{ x: 1.05, z: 0, r: 0.21, w: 0.12 }, ...pair(-0.86, 0.6, 0.21, 0.13)], [0x2e7d32, 0x1b5e20, 0x1565c0, 0x7cb342, 0x2e7d32, 0x0d47a1].map(C)),
    model('pickup', 3.45, 1.45, 10, [...pair(1.12, 0.62, 0.28, 0.18), ...pair(-1.0, 0.62, 0.28, 0.18)], [0xf2f0ea, 0xf2f0ea, 0xd5d7d8, 0x31558a].map(C)),
    model('bus', 9.6, 2.5, 8.5, [...pair(3.0, 1.05, 0.5, 0.3), ...pair(-2.55, 1.05, 0.5, 0.3)], [0xb3202a, 0x1f4fa8, 0xd8641c, 0x7a1c2c].map(C)),
  ]
}

// One vehicle as a plain group (story vehicles: Tariq's rickshaw, the Suzuki, the truck), paint baked in.
export function vehicleMesh(m: VehicleModel, color: THREE.Color, material: THREE.Material) {
  const g = new THREE.Group()
  if (m.paint) {
    const p = m.paint.clone()
    const c = p.getAttribute('color')
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * color.r, c.getY(i) * color.g, c.getZ(i) * color.b)
    g.add(new THREE.Mesh(p, material))
  }
  g.add(new THREE.Mesh(m.fixed, material))
  const wg = wheelGeometry()
  for (const w of m.wheels) {
    const wm = new THREE.Mesh(wg, material)
    wm.position.set(w.x, w.r, w.z)
    wm.scale.set(w.r, w.r, w.w)
    g.add(wm)
  }
  return g
}

// A Karachi goods truck: a cab-over with a painted crown, a tall wooden body in bands of truck art, a tarpaulin.
export function truckModel(): VehicleModel {
  return model('truck', 7.3, 2.45, 9, [...pair(2.7, 1.0, 0.5, 0.3), ...pair(-1.6, 1.0, 0.5, 0.3), ...pair(-2.7, 1.0, 0.5, 0.3)], [C(0xc62828)])
}
