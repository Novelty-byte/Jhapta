import * as THREE from 'three'
import { GeoBuilder, STYLE, roundedExtrude } from '../world/builder'
import { at, bus, parts, carTrim, CAR_COLORS } from '../world/props'

// Traffic vehicles built in code at real sizes (plan section 14), local x = forward, y up, ground at 0.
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
const WHITE = C(0xffffff)
const DARK = C(0x161616)
const CANVAS = C(0x1e1e1c)
const GLASS = C(0x1d2326)
const CHROME = C(0xb8b8b4)
const AMBER = C(0xffe9c0)
const RED = C(0xb71c1c)
const PLATE = C(0xe8e6dc)
const SEAT = C(0x5e1c24)
const ART = [0xc62828, 0xf9a825, 0x2e7d32, 0x1565c0, 0xef6c00, 0x6a1b9a].map(C)
const SACK = [0xd9ccb0, 0xc8b48c, 0xe6e0d2].map(C)
const solid = (seed = 0): [number, number, number, number] => [0, STYLE.solid, seed, 0]
const I = new THREE.Matrix4()

// Karachi auto-rickshaw: a rounded front cowl with one headlamp, a low passenger tub arched over the rear
// wheels, a curved black canvas hood with a coloured fringe, open sides.
const ORANGE = C(0xff9a1f)
const LAMP = new THREE.CylinderGeometry(0.08, 0.08, 0.07, 14).rotateZ(Math.PI / 2)
const RIM = new THREE.TorusGeometry(0.08, 0.012, 5, 14).rotateY(Math.PI / 2)
// a profile drawn across the vehicle (z, y), extruded along its length and moved to x
const along = (g: THREE.BufferGeometry, x: number) => g.rotateY(Math.PI / 2).translate(x, 0, 0)
function rickshaw(): VehicleModel {
  const p = new GeoBuilder(), f = new GeoBuilder()
  p.box(at(I, -0.1, 0.32, 0), 2.45, 0.1, 1.22, WHITE, solid())
  // the tub's sides (side profile, x and y), with an arch over each rear wheel, and its back
  const side: [number, number][] = [[-1.3, 0.36]]
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI
    side.push([-0.86 + Math.cos(a) * 0.25, 0.36 + Math.sin(a) * 0.21])
  }
  side.push([-0.14, 0.36], [-0.14, 0.84], [-1.2, 0.92], [-1.3, 0.86])
  const wall = roundedExtrude(side, 0.05, 0.02, 2)
  for (const z of [0.59, -0.59]) p.geometry(wall, at(I, 0, 0, z), WHITE, solid())
  p.geometry(along(roundedExtrude([[-0.615, 0.36], [0.615, 0.36], [0.615, 0.86], [0.52, 0.92], [-0.52, 0.92], [-0.615, 0.86]], 0.05, 0.02, 2), -1.3), I, WHITE, solid())
  // the cowl over the front wheel
  p.geometry(roundedExtrude([[0.52, 0.38], [1.22, 0.38], [1.29, 0.6], [1.19, 1.02], [0.96, 1.08], [0.7, 0.95], [0.52, 0.7]], 0.95, 0.08), I, WHITE, solid())
  // the hood: a curved band of canvas, closed at the back
  const hood: [number, number][] = []
  for (let i = 0; i <= 10; i++) { const a = -0.72 + (i / 10) * 1.44; hood.push([Math.sin(a), 0.62 + Math.cos(a)]) }
  for (let i = 10; i >= 0; i--) { const a = -0.72 + (i / 10) * 1.44; hood.push([Math.sin(a) * 0.965, 0.62 + Math.cos(a) * 0.965]) }
  f.geometry(along(roundedExtrude(hood, 2.4, 0.012, 2), -0.1), I, CANVAS, solid())
  const back: [number, number][] = [[-0.62, 0.84], [0.62, 0.84]]
  for (let i = 0; i <= 10; i++) { const a = 0.698 - (i / 10) * 1.396; back.push([Math.sin(a) * 0.965, 0.62 + Math.cos(a) * 0.965]) }
  f.geometry(along(roundedExtrude(back, 0.04, 0.012, 2), -1.28), I, CANVAS, solid())
  for (const z of [0.655, -0.655]) {
    f.box(at(I, -0.1, 1.2, z), 2.4, 0.15, 0.025, CANVAS, solid())
    for (let i = 0; i < 11; i++) f.box(at(I, -1.22 + i * 0.21, 1.13, z * 1.005), 0.17, 0.07, 0.02, ART[(i + (z > 0 ? 0 : 3)) % ART.length], solid())
    for (const x of [0.98, -0.18, -1.28]) f.box(at(I, x, x > 0.5 ? 1.05 : 0.86, z * 0.943), 0.04, x > 0.5 ? 0.31 : 0.5, 0.04, CHROME, solid())
  }
  f.box(at(I, 1.02, 1.07, 0, 0, 0, -0.2), 0.03, 0.48, 0.9, GLASS, solid())
  // padded seats: the passengers' bench and backrest, the driver's saddle
  f.geometry(roundedExtrude([[-1.1, 0.62], [-0.6, 0.62], [-0.6, 0.73], [-1.1, 0.75]], 1.1, 0.04), I, SEAT, solid())
  f.geometry(roundedExtrude([[-1.25, 0.72], [-1.13, 0.72], [-1.1, 1.14], [-1.21, 1.16]], 1.1, 0.04), I, SEAT, solid())
  f.geometry(roundedExtrude([[0.22, 0.72], [0.58, 0.72], [0.56, 0.82], [0.24, 0.84]], 0.46, 0.04), I, DARK, solid())
  f.box(at(I, 0.82, 1.0, 0), 0.04, 0.04, 0.64, CHROME, solid())
  // one round headlamp in a chrome rim, indicators, a bumper bar; at the back, lamps, plate and mud flaps
  f.geometry(LAMP, at(I, 1.27, 0.74, 0), AMBER, solid())
  f.geometry(RIM, at(I, 1.3, 0.74, 0), CHROME, solid())
  for (const z of [0.3, -0.3]) f.box(at(I, 1.28, 0.56, z), 0.04, 0.06, 0.1, ORANGE, solid())
  f.box(at(I, 1.33, 0.41, 0), 0.04, 0.05, 0.8, CHROME, solid())
  for (const z of [0.5, -0.5]) f.box(at(I, -1.34, 0.7, z), 0.03, 0.08, 0.12, RED, solid())
  f.box(at(I, -1.34, 0.44, 0), 0.02, 0.13, 0.32, PLATE, solid())
  for (const z of [0.6, -0.6]) f.box(at(I, -1.12, 0.06, z), 0.02, 0.24, 0.16, DARK, solid())
  f.box(at(I, 0, 0.2, 0), 2.0, 0.1, 0.9, DARK, solid())
  return {
    name: 'rickshaw', paint: p.build(), fixed: f.build(), length: 2.65, width: 1.32, top: 9,
    wheels: [{ x: 1.05, z: 0, r: 0.21, w: 0.12 }, { x: -0.86, z: 0.6, r: 0.21, w: 0.13 }, { x: -0.86, z: -0.6, r: 0.21, w: 0.13 }],
    colors: [0x2e7d32, 0x1b5e20, 0x1565c0, 0x7cb342, 0x2e7d32, 0x0d47a1].map(C),
  }
}

// Small pickup (a generic Japanese kei truck): cab, open bed with sacks.
function pickup(): VehicleModel {
  const p = new GeoBuilder(), f = new GeoBuilder()
  p.geometry(roundedExtrude([[0.62, 0.45], [1.62, 0.45], [1.66, 0.95], [1.5, 1.62], [1.35, 1.78], [0.62, 1.78]], 1.42, 0.06), I, WHITE, solid())
  p.box(at(I, -0.55, 0.66, 0), 2.3, 0.06, 1.42, WHITE, solid())
  for (const z of [0.69, -0.69]) p.box(at(I, -0.55, 0.72, z), 2.3, 0.36, 0.04, WHITE, solid())
  p.box(at(I, -1.68, 0.72, 0), 0.04, 0.36, 1.42, WHITE, solid())
  p.box(at(I, 0.6, 0.72, 0), 0.04, 0.6, 1.42, WHITE, solid())
  f.box(at(I, 1.585, 0.96, 0, 0, 0, 0.235), 0.03, 0.66, 1.3, GLASS, solid())
  for (const z of [0.715, -0.715]) f.box(at(I, 1.05, 1.22, z), 0.7, 0.42, 0.02, GLASS, solid())
  f.box(at(I, 0, 0.26, 0), 3.2, 0.18, 1.1, DARK, solid())
  f.box(at(I, 1.69, 0.42, 0), 0.07, 0.16, 1.44, DARK, solid())
  f.box(at(I, -1.72, 0.46, 0), 0.06, 0.14, 1.4, DARK, solid())
  for (const z of [0.5, -0.5]) {
    f.box(at(I, 1.67, 0.8, z), 0.02, 0.12, 0.24, AMBER, solid())
    f.box(at(I, -1.71, 0.8, z * 1.24), 0.02, 0.12, 0.12, RED, solid())
  }
  f.box(at(I, 1.72, 0.44, 0), 0.02, 0.12, 0.34, PLATE, solid())
  f.box(at(I, -1.73, 0.6, 0), 0.02, 0.12, 0.34, PLATE, solid())
  const sack = new THREE.SphereGeometry(1, 7, 5)
  for (const [x, z, i] of [[-0.3, 0.3, 0], [-0.9, -0.25, 1], [-1.3, 0.35, 2]] as const) f.geometry(sack, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.86, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, x, 0.1)), new THREE.Vector3(0.36, 0.2, 0.26)), SACK[i], solid())
  return {
    name: 'pickup', paint: p.build(), fixed: f.build(), length: 3.45, width: 1.45, top: 10,
    wheels: [{ x: 1.12, z: 0.62, r: 0.28, w: 0.18 }, { x: 1.12, z: -0.62, r: 0.28, w: 0.18 }, { x: -1.0, z: 0.62, r: 0.28, w: 0.18 }, { x: -1.0, z: -0.62, r: 0.28, w: 0.18 }],
    colors: [0xf2f0ea, 0xf2f0ea, 0xd5d7d8, 0x31558a].map(C),
  }
}

// Small saloon (props.ts), wheels drawn apart.
function saloon(): VehicleModel {
  const p = new GeoBuilder(), f = new GeoBuilder()
  const k = parts()
  p.geometry(k.body, I, WHITE, solid())
  p.box(at(I, -0.3, 1.43, 0), 1.12, 0.04, 1.5, WHITE, solid())
  carTrim(p, I, WHITE, 0, f)
  f.geometry(k.glass, I, GLASS, solid())
  for (const z of [0.52, -0.52]) {
    f.box(at(I, 1.86, 0.62, z), 0.06, 0.13, 0.3, AMBER, solid())
    f.box(at(I, -1.9, 0.68, z), 0.06, 0.12, 0.26, RED, solid())
  }
  f.box(at(I, 1.9, 0.3, 0), 0.1, 0.18, 1.5, DARK, solid())
  f.box(at(I, -1.92, 0.3, 0), 0.1, 0.18, 1.5, DARK, solid())
  f.box(at(I, 1.95, 0.38, 0), 0.02, 0.12, 0.42, PLATE, solid())
  f.box(at(I, -1.97, 0.4, 0), 0.02, 0.12, 0.42, PLATE, solid())
  return {
    name: 'car', paint: p.build(), fixed: f.build(), length: 3.9, width: 1.6, top: 11,
    wheels: [{ x: 1.18, z: 0.68, r: 0.29, w: 0.2 }, { x: 1.18, z: -0.68, r: 0.29, w: 0.2 }, { x: -1.2, z: 0.68, r: 0.29, w: 0.2 }, { x: -1.2, z: -0.68, r: 0.29, w: 0.2 }],
    colors: CAR_COLORS,
  }
}

// City bus with truck-art panels (props.ts, its own wheels).
function cityBus(): VehicleModel {
  const f = new GeoBuilder()
  bus(f, I, 0.4)
  return { name: 'bus', paint: null, fixed: f.build(), length: 9.6, width: 2.5, top: 8.5, wheels: [], colors: [WHITE] }
}

// A wheel of unit radius and width (axis along z): dark tyre, chrome hub with nuts so it reads as turning.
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
  return [saloon(), rickshaw(), pickup(), cityBus()]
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

// A Karachi goods truck: a painted cab, a tall wooden body with bands of truck art, a tarpaulin on top.
export function truckModel(): VehicleModel {
  const p = new GeoBuilder(), f = new GeoBuilder()
  p.box(at(I, 2.6, 0.75, 0), 1.6, 1.7, 2.3, WHITE, solid()) // cab
  p.box(at(I, 3.3, 0.75, 0), 0.5, 0.75, 2.2, WHITE, solid()) // bonnet
  f.box(at(I, 3.42, 1.55, 0, 0, 0, 0.18), 0.04, 0.75, 2.0, GLASS, solid())
  for (const z of [1.16, -1.16]) f.box(at(I, 2.7, 1.65, z), 0.9, 0.6, 0.02, GLASS, solid())
  f.box(at(I, 0.2, 0.55, 0), 7.2, 0.25, 1.5, DARK, solid()) // chassis
  f.box(at(I, -1.2, 0.95, 0), 4.6, 2.1, 2.4, C(0x7a5232), solid()) // wooden body
  ART.forEach((c, i) => {
    for (const z of [1.21, -1.21]) f.box(at(I, -1.2, 1.1 + i * 0.32, z), 4.5, 0.16, 0.02, c, solid())
  })
  f.box(at(I, -3.52, 1.1, 0), 0.04, 1.8, 2.3, ART[1], solid()) // the back panel
  f.box(at(I, -1.2, 3.05, 0), 4.7, 0.35, 2.45, C(0x2f4f3a), solid()) // tarpaulin
  f.box(at(I, 3.58, 0.55, 0), 0.08, 0.3, 2.3, CHROME, solid())
  for (const z of [0.85, -0.85]) f.box(at(I, 3.56, 0.95, z), 0.03, 0.16, 0.3, AMBER, solid())
  return {
    name: 'truck', paint: p.build(), fixed: f.build(), length: 7.3, width: 2.45, top: 9,
    wheels: [{ x: 2.7, z: 1.0, r: 0.5, w: 0.3 }, { x: 2.7, z: -1.0, r: 0.5, w: 0.3 }, { x: -1.6, z: 1.0, r: 0.5, w: 0.3 }, { x: -1.6, z: -1.0, r: 0.5, w: 0.3 }, { x: -2.7, z: 1.0, r: 0.5, w: 0.3 }, { x: -2.7, z: -1.0, r: 0.5, w: 0.3 }],
    colors: [C(0xc62828)],
  }
}
