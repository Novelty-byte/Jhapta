import * as THREE from 'three'
import { GeoBuilder, rng } from './builder'
import type { MapData } from './mapdata'
import { CONTAINER_COLORS, at, barricade, cone, container, drum, jcb, mound, pipes, shamiana } from './props'
import { parkVehicle } from '../city/vehicles'

export type BlockerKind = 'naka' | 'jam' | 'containers' | 'dugup' | 'shamiana'

const MAJOR = new Set(['trunk', 'primary', 'secondary'])
const MEDIUM = new Set(['tertiary', 'primary_link', 'secondary_link', 'tertiary_link'])
const WALK = new Set(['pedestrian', 'footway', 'track'])

// Every road out of the playable box is closed by something Karachi already has.
// Local frame per exit: x across the road, z pointing into the box.
export function buildBlockers(map: MapData, worldTile: (x: number, z: number) => GeoBuilder) {
  const placed: { x: number; z: number; w: number; dx: number; dz: number; kind: BlockerKind }[] = []
  const m = new THREE.Matrix4()
  const X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3()
  for (const e of map.exits) {
    if (placed.some((p) => Math.hypot(p.x - e.x, p.z - e.z) < 12)) continue
    const rnd = rng(((e.x * 73.1 + e.z * 19.7) % 1 + 1) % 1)
    const type = map.types[e.t]
    const width = e.w + 2 * e.fp + 0.6
    let kind: BlockerKind
    const r = rnd()
    if (WALK.has(type)) kind = 'containers'
    else if (MAJOR.has(type) || e.w >= 8) kind = r < 0.5 ? 'jam' : 'naka'
    else if (MEDIUM.has(type)) kind = r < 0.34 ? 'naka' : r < 0.67 ? 'containers' : 'dugup'
    else kind = r < 0.35 ? 'containers' : r < 0.7 ? 'shamiana' : 'dugup'

    Z.set(e.dx, 0, e.dz)
    X.crossVectors(Y, Z)
    const cx = e.x + e.dx * 2.5, cz = e.z + e.dz * 2.5
    m.makeBasis(X, Y, Z).setPosition(cx, 0, cz)
    const geo = worldTile(cx, cz)
    placed.push({ x: e.x, z: e.z, w: width, dx: e.dx, dz: e.dz, kind })

    if (kind === 'naka') {
      const n = Math.ceil(e.w / 2.3)
      for (let i = 0; i < n; i++) barricade(geo, at(m, -((n - 1) * 2.3) / 2 + i * 2.3, 0, (i % 2) * 0.6))
      drum(geo, at(m, -e.w / 2 - 0.4, 0, -1.2))
      drum(geo, at(m, e.w / 2 + 0.4, 0, -1.0))
      for (let i = 0; i < 4; i++) cone(geo, at(m, -e.w / 2 + 1 + i * (e.w - 2) / 3, 0, 2.2))
    } else if (kind === 'jam') {
      const lanes = Math.max(1, Math.floor(e.w / 2.9))
      for (let l = 0; l < lanes; l++) {
        const x = -e.w / 2 + (l + 0.5) * (e.w / lanes)
        let z = -1.5 - rnd() * 1.5
        for (let k = 0; k < 4; k++) {
          if (k === 1 && l === 0 && e.w >= 9 && rnd() < 0.6) {
            parkVehicle(geo, 'bus', at(m, x, 0, z - 4.75, 0, Math.PI / 2 + (rnd() - 0.5) * 0.08, 0), rnd())
            z -= 10.8
          } else {
            parkVehicle(geo, 'car', at(m, x + (rnd() - 0.5) * 0.5, 0, z - 1.9, 0, Math.PI / 2 + (rnd() - 0.5) * 0.15, 0), (rnd() + rnd()) % 1)
            z -= 4.6 + rnd() * 0.8
          }
        }
      }
    } else if (kind === 'containers') {
      const n = Math.ceil(width / 6.06)
      for (let i = 0; i < n; i++) {
        const x = -((n - 1) * 6.06) / 2 + i * 6.06
        container(geo, at(m, x, 0, 0), CONTAINER_COLORS[Math.floor(rnd() * CONTAINER_COLORS.length)], rnd())
        if (rnd() < 0.45) container(geo, at(m, x + (rnd() - 0.5) * 0.4, 2.59, (rnd() - 0.5) * 0.3), CONTAINER_COLORS[Math.floor(rnd() * CONTAINER_COLORS.length)], rnd())
      }
    } else if (kind === 'dugup') {
      mound(geo, at(m, -width * 0.18, 0, -1.5), width * 0.55, rnd())
      mound(geo, at(m, width * 0.22, 0, -2.6, 0, 0.3, 0), width * 0.45, rnd())
      pipes(geo, at(m, width * 0.3, 0, 1.2, 0, 0.2, 0))
      if (e.w >= 5) jcb(geo, at(m, -width * 0.15, 0, -4.5, 0, 0.5, 0))
      const posts = Math.ceil(width / 2)
      for (let i = 0; i <= posts; i++) barricade(geo, at(m, -width / 2 + i * (width / posts), 0, 0.4, 0, (rnd() - 0.5) * 0.2, 0))
    } else {
      shamiana(geo, at(m, 0, 0, -3.2), width, rnd())
    }
  }
  return placed
}
