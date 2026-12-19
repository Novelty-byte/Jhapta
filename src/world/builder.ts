import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

// Surface styles read by the world shader (material.ts).
export const STYLE = {
  ground: 0,
  roof: 1,
  wall: 2, // plain weathered wall
  windows: 3, // wall with windows on every floor
  shops: 4, // shop shutters on the ground floor, windows above
  stone: 5, // colonial stone with pointed arches
  prop: 6, // textured prop, uv in metres
  solid: 7, // painted surface, vertex colour only
  kerb: 8, // kerb face with painted stripes
  container: 9, // shipping container face; aInfo.w = face width (negative on the door end, 0 on top)
  tank: 10, // storage tank wall: painted steel in welded courses
} as const

export type Vec3 = [number, number, number]

const _v = new THREE.Vector3()
const _n = new THREE.Vector3()
const _nm = new THREE.Matrix3()
const _c = new THREE.Color()

// Collects vertices for one merged mesh. Every vertex carries:
// position, normal, color (tint), aWall (u, v in metres, top height), aInfo (layer, style, seed, wall length).
export class GeoBuilder {
  pos: number[] = []
  nrm: number[] = []
  col: number[] = []
  wall: number[] = []
  info: number[] = []
  uv: number[] = []

  get count() {
    return this.pos.length / 3
  }

  vert(p: Vec3, n: Vec3, c: THREE.Color, w: Vec3, info: [number, number, number, number], uv?: [number, number]) {
    this.pos.push(p[0], p[1], p[2])
    this.nrm.push(n[0], n[1], n[2])
    this.col.push(c.r, c.g, c.b)
    this.wall.push(w[0], w[1], w[2])
    this.info.push(info[0], info[1], info[2], info[3])
    this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0)
  }

  // Triangle with a known facing: the winding is flipped if needed so the front face points along n.
  tri(a: Vec3, b: Vec3, c: Vec3, n: Vec3, col: THREE.Color, wa: Vec3, wb: Vec3, wc: Vec3, info: [number, number, number, number], uva?: [number, number], uvb?: [number, number], uvc?: [number, number]) {
    const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
    const cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    const cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) {
      ;[b, c] = [c, b]
      ;[wb, wc] = [wc, wb]
      ;[uvb, uvc] = [uvc, uvb]
    }
    this.vert(a, n, col, wa, info, uva)
    this.vert(b, n, col, wb, info, uvb)
    this.vert(c, n, col, wc, info, uvc)
  }

  // Quad a-b-c-d (in order around the edge).
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, col: THREE.Color, wa: Vec3, wb: Vec3, wc: Vec3, wd: Vec3, info: [number, number, number, number], uvs?: [number, number][]) {
    this.tri(a, b, c, n, col, wa, wb, wc, info, uvs?.[0], uvs?.[1], uvs?.[2])
    this.tri(a, c, d, n, col, wa, wc, wd, info, uvs?.[0], uvs?.[2], uvs?.[3])
  }

  // Flat polygon (outer ring + holes) at height y, facing up. Rings are [x, z] lists.
  polygon(outer: THREE.Vector2[], holes: THREE.Vector2[][], y: number, col: THREE.Color, info: [number, number, number, number]) {
    const faces = THREE.ShapeUtils.triangulateShape(outer, holes)
    const all = outer.concat(...holes)
    const up: Vec3 = [0, 1, 0]
    const w0: Vec3 = [0, 0, 0]
    for (const [i, j, k] of faces) {
      const a = all[i], b = all[j], c = all[k]
      this.tri([a.x, y, a.y], [b.x, y, b.y], [c.x, y, c.y], up, col, w0, w0, w0, info)
    }
  }

  // Box centred at the origin of matrix m, size w (x) × h (y) × d (z), bottom at y = 0.
  // uv for textured props is in metres per face.
  box(m: THREE.Matrix4, w: number, h: number, d: number, col: THREE.Color, info: [number, number, number, number], faceUv?: (face: number) => [number, number][] | undefined, skip = 0) {
    const x = w / 2, z = d / 2
    const P: Vec3[] = [
      [-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], // front +z
      [x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], // back -z
      [x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], // right +x
      [-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], // left -x
      [-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], // top
      [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], // bottom
    ]
    const N: Vec3[] = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]
    const span: [number, number][] = [[w, h], [w, h], [d, h], [d, h], [w, d], [w, d]]
    _nm.getNormalMatrix(m)
    for (let f = 0; f < 6; f++) {
      if (skip & (1 << f)) continue // faces: 0 +z, 1 -z, 2 +x, 3 -x, 4 top, 5 bottom
      const q = P.slice(f * 4, f * 4 + 4).map((p) => _v.set(p[0], p[1], p[2]).applyMatrix4(m).toArray() as Vec3)
      const n = _n.set(...N[f]).applyMatrix3(_nm).normalize().toArray() as Vec3
      const [su, sv] = span[f]
      const ws: Vec3[] = [[0, 0, h], [su, 0, h], [su, sv, h], [0, sv, h]]
      this.quad(q[0], q[1], q[2], q[3], n, col, ws[0], ws[1], ws[2], ws[3], info, faceUv?.(f))
    }
  }

  // Appends a geometry with its own vertex colours (the Blender kit), tinted, transformed by m (no mirroring).
  painted(g: THREE.BufferGeometry, m: THREE.Matrix4, tint: THREE.Color, info: [number, number, number, number]) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const c = g.getAttribute('color')
    const idx = g.getIndex()
    _nm.getNormalMatrix(m)
    const count = idx ? idx.count : p.count
    for (let i = 0; i < count; i++) {
      const k = idx ? idx.getX(i) : i
      _v.fromBufferAttribute(p, k).applyMatrix4(m)
      _n.fromBufferAttribute(n, k).applyMatrix3(_nm).normalize()
      _c.setRGB(c.getX(k) * tint.r, c.getY(k) * tint.g, c.getZ(k) * tint.b)
      this.vert([_v.x, _v.y, _v.z], [_n.x, _n.y, _n.z], _c, [0, 0, 0], info)
    }
  }

  // Appends any three.js geometry (indexed or not), transformed by m.
  geometry(g: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color, info: [number, number, number, number], uvScale = 1) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const uv = g.getAttribute('uv')
    const idx = g.getIndex()
    _nm.getNormalMatrix(m)
    const count = idx ? idx.count : p.count
    for (let i = 0; i < count; i++) {
      const k = idx ? idx.getX(i) : i
      _v.fromBufferAttribute(p, k).applyMatrix4(m)
      _n.fromBufferAttribute(n, k).applyMatrix3(_nm).normalize()
      const u = uv ? uv.getX(k) * uvScale : 0
      const v = uv ? uv.getY(k) * uvScale : 0
      this.vert([_v.x, _v.y, _v.z], [_n.x, _n.y, _n.z], col, [u, v, 0], info)
    }
  }

  build(withUv = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aWall', new THREE.Float32BufferAttribute(this.wall, 3))
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 4))
    if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeBoundingSphere()
    return g
  }
}

// Small deterministic random generator (mulberry32).
// A profile (x, y) extruded along z, centred on z = 0, with its edges rounded by r: the outline stays where
// the points put it (the bevel eats into the caps) and the rounding is smooth-shaded, the profile's corners
// kept sharp.
export function roundedExtrude(points: [number, number][], depth: number, r: number, segments = 3) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const t = Math.min(r, depth / 2 - 0.001)
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * t, bevelEnabled: true, bevelThickness: t, bevelSize: r, bevelOffset: -r, bevelSegments: segments, curveSegments: 6 })
  g.translate(0, 0, -(depth - 2 * t) / 2)
  return toCreasedNormals(g, 0.65)
}

export function rng(seed: number) {
  let a = Math.floor(seed * 4294967296) >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const fract = (x: number) => x - Math.floor(x)
