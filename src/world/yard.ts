import * as THREE from 'three'
import { GeoBuilder, STYLE, rng } from './builder'
import { LAYER } from './textures'
import { ROAD } from './surface'
import type { World } from './world'

// The Keamari container yard (plan section 3, mission 6), hand-built at night on open ground beside a road in the
// Keamari map: blocks of stacked containers with lanes between them, a sheet-metal fence with the gate on the
// road side and a gap at the back, floodlights, two gantry cranes, a guard booth. Yard-local frame: x across,
// z from the gate (z = -HZ) to the back (z = HZ). All markings are plain colour: no shipping line names or logos.
const CENTRE: [number, number] = [-380, 289] // the open ground found in the map (scripts: an empty 180 x 140 m lot)
const HX = 60
const HZ = 50
const COLORS = [0x8e3b2a, 0x2f5d8a, 0x2f6b4a, 0x8a8f94, 0xc0682a, 0xd8d4c8, 0x6b3a5a, 0x9a7b2c].map((c) => new THREE.Color(c))

export interface Yard {
  places: Record<string, [number, number]>
  rings: [number, number][][] // container blocks and the booth (world x, z), for the minimap
  fence: [number, number, number, number][] // fence lines
  heading: number // the way into the yard from the back gap (towards the gate)
  guards: [number, number][][] // patrol paths
  local(x: number, z: number): [number, number]
}

export function buildYard(world: World): Yard {
  const { collision: col, surface } = world
  const rnd = rng(0.9311)
  // the gate goes on the side with road beside it
  const sides: [number, number][] = [[0, -1], [0, 1], [1, 0], [-1, 0]]
  let best = sides[0], most = -1
  for (const [fx, fz] of sides) {
    let n = 0
    const half = fx ? HZ : HX
    for (let s = -half; s <= half; s += 4)
      for (let o = 2; o < 26; o += 3) {
        const x = CENTRE[0] + fx * ((fx ? HX : 0) + o) + (fz ? s : 0), z = CENTRE[1] + fz * ((fz ? HZ : 0) + o) + (fx ? s : 0)
        if (surface.kind(x, z) === ROAD) { n++; break }
      }
    if (n > most) { most = n; best = [fx, fz] }
  }
  // local +z points away from the road; local +x is perpendicular
  const Z = new THREE.Vector2(-best[0], -best[1]), X = new THREE.Vector2(Z.y, -Z.x)
  const local = (x: number, z: number): [number, number] => [CENTRE[0] + X.x * x + Z.x * z, CENTRE[1] + X.y * x + Z.y * z]
  const yaw = Math.atan2(X.x, X.y) - Math.PI / 2 // rotation taking local +x to X
  const M = (x: number, y: number, z: number, ry = 0) => {
    const [wx, wz] = local(x, z)
    return new THREE.Matrix4().makeRotationY(yaw + ry).setPosition(wx, y, wz)
  }
  const rings: [number, number][][] = []
  const fences: [number, number, number, number][] = []
  const block = (x0: number, z0: number, x1: number, z1: number) => {
    const ring = [local(x0, z0), local(x1, z0), local(x1, z1), local(x0, z1)]
    rings.push(ring)
    // counter-clockwise in world x/z
    let area = 0
    for (let i = 0; i < 4; i++) area += ring[i][0] * ring[(i + 1) % 4][1] - ring[(i + 1) % 4][0] * ring[i][1]
    col.addRing(area > 0 ? ring : ring.reverse())
  }

  const geo = new GeoBuilder()
  const prop = (seed: number): [number, number, number, number] => [LAYER.corrugated, STYLE.prop, seed, 1]
  const metal = (seed: number): [number, number, number, number] => [LAYER.rust, STYLE.prop, seed, 1]
  // each face on its own, so the shader knows its width and which end has the doors (style container)
  const rndC = rng(0.2417) // container seeds: their own stream, so the yard's layout stays put
  const container = (x: number, y: number, z: number, long: boolean, c: THREE.Color, ry = 0) => {
    const L = long ? 12.2 : 6.1, m = M(x, y, z, ry), col = c.clone().multiplyScalar(0.85 + rnd() * 0.3), sd = rndC()
    const face = (w: number): [number, number, number, number] => [LAYER.corrugated, STYLE.container, sd, w]
    geo.box(m, L, 2.6, 2.44, col, face(L), undefined, 0b111100) // the long sides
    geo.box(m, L, 2.6, 2.44, col, face(-2.44), undefined, 0b111011) // the door end (+x)
    geo.box(m, L, 2.6, 2.44, col, face(2.44), undefined, 0b110111) // the closed end
    geo.box(m, L, 2.6, 2.44, col, face(0), undefined, 0b101111) // the roof
  }

  // paved: a concrete apron over the whole yard, and out to the road at the gate
  geo.box(M(0, 0, 0), HX * 2, 0.03, HZ * 2, new THREE.Color(0xc9c4b8), [LAYER.concrete, STYLE.prop, 0.5, 0])
  geo.box(M(0, 0, -HZ - 8), 12, 0.03, 16, new THREE.Color(0xc9c4b8), [LAYER.concrete, STYLE.prop, 0.7, 0])
  // container blocks either side of the main lane (x -5..5), cross lanes at four depths
  const lanesZ: [number, number][] = [[-HZ, -HZ + 12], [-14, -8], [10, 16], [HZ - 9, HZ]]
  const bands: [number, number][] = []
  for (let i = 0; i + 1 < lanesZ.length; i++) bands.push([lanesZ[i][1], lanesZ[i + 1][0]])
  for (const [z0, z1] of bands)
    for (const [x0, x1] of [[-HX + 4, -6], [6, HX - 4]] as const) {
      // rows of 40 ft containers along x, stacked one to three high, with a gap now and then (hiding places)
      const rows = Math.floor((z1 - z0) / 2.6)
      const cols = Math.floor((x1 - x0) / 12.6)
      for (let c = 0; c < cols; c++) {
        const cx0 = x0 + c * 12.6, cx1 = cx0 + 12.2
        const gap = rnd() < 0.35 ? Math.floor(rnd() * rows) : -1
        const alley = x0 > 0 && c === 1 && z0 > 0 // the target's alley, open to the back lane
        let zs = z0, ze = z0
        for (let r = 0; r < rows; r++) {
          const z = z0 + 1.3 + r * 2.6
          if (r === gap || (alley && z > 23)) {
            if (ze > zs) block(cx0, zs, cx1, ze)
            zs = ze = z + 1.3
            continue
          }
          const tiers = 1 + Math.floor(rnd() * 3)
          const col0 = COLORS[Math.floor(rnd() * COLORS.length)]
          for (let t = 0; t < tiers; t++) container(cx0 + 6.1, t * 2.6, z, true, t ? COLORS[Math.floor(rnd() * COLORS.length)] : col0)
          ze = z + 1.25
        }
        if (ze > zs) block(cx0, zs, cx1, ze)
      }
    }

  // the target: a lone blue 20 ft container down an alley off the back lane, doors to the lane, a yellow seal
  const tx = 24.7, tz = 30, door = tz + 3.05
  container(tx, 0, tz, false, new THREE.Color(0x2f5d9a), Math.PI / 2)
  geo.box(M(tx, 0.1, door + 0.02), 2.3, 2.4, 0.06, new THREE.Color(0x284f86), metal(0.3)) // door end
  for (const dx of [-0.4, 0.4]) geo.box(M(tx + dx, 0.2, door + 0.08), 0.04, 2.2, 0.05, new THREE.Color(0x7a7e82), metal(0.5))
  geo.box(M(tx + 0.4, 1.15, door + 0.11), 0.05, 0.08, 0.05, new THREE.Color(0xf2c230), [0, STYLE.solid, 0, 0])
  block(tx - 1.22, tz - 3.05, tx + 1.22, door)
  const target: [number, number] = [tx, door + 1.3]

  // the fence: corrugated sheets on posts, the gate (10 m) in front, a gap (3 m) at the back
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const ry = -Math.atan2(z1 - z0, x1 - x0)
    geo.box(M((x0 + x1) / 2, 0, (z0 + z1) / 2, ry), len, 2.3, 0.06, new THREE.Color(0x8a8478), prop(rnd()))
    for (let s = 0; s <= len; s += 3) geo.box(M(x0 + ((x1 - x0) * s) / len, 0, z0 + ((z1 - z0) * s) / len), 0.12, 2.5, 0.12, new THREE.Color(0x5c5a55), metal(rnd()))
    const [ax, az] = local(x0, z0), [bx, bz] = local(x1, z1)
    col.addSegment(ax, az, bx, bz)
    fences.push([ax, az, bx, bz])
  }
  const back = -30 // the gap in the back fence
  fence(-HX, -HZ, -5, -HZ)
  fence(5, -HZ, HX, -HZ)
  fence(HX, -HZ, HX, HZ)
  fence(HX, HZ, back + 1.5, HZ)
  fence(back - 1.5, HZ, -HX, HZ)
  fence(-HX, HZ, -HX, -HZ)
  // gate pillars, a boom and a guard booth
  for (const x of [-5.4, 5.4]) geo.box(M(x, 0, -HZ), 0.8, 3, 0.8, new THREE.Color(0xd8d2c4), [LAYER.plaster, STYLE.prop, rnd(), 1])
  geo.box(M(0, 1.05, -HZ - 0.3), 9.6, 0.12, 0.12, new THREE.Color(0xc62828), [0, STYLE.solid, 0, 0])
  geo.box(M(-8.5, 0, -HZ + 2.5), 2.2, 2.6, 2.2, new THREE.Color(0xcfc8b8), [LAYER.plaster, STYLE.prop, rnd(), 1])
  block(-9.6, -HZ + 1.4, -7.4, -HZ + 3.6)

  // floodlight masts in the cross lanes, their pools painted on the ground at night; a work light at the back gap
  const heads: [number, number][] = []
  for (const z of [-44, -11, 13, 45.5]) for (const x of [-30, 30]) heads.push([x, z])
  heads.push([-14, -44], [14, -44])
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0, fog: false })
  const glow = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.15, 0.7), glowMat, heads.length)
  heads.forEach(([x, z], i) => {
    geo.box(M(x, 0, z), 0.4, 18, 0.4, new THREE.Color(0x8d8a84), metal(rnd()))
    geo.box(M(x, 18, z), 2.4, 0.5, 0.8, new THREE.Color(0x3a3a3a), metal(rnd()))
    const [wx, wz] = local(x, z)
    glow.setMatrixAt(i, M(x, 17.95, z))
    col.addCircle(wx, wz, 0.3)
    world.paintLight(wx, wz, 32, '255,226,170', 0.78)
  })
  const [gx, gz] = local(back, HZ + 4)
  world.paintLight(gx, gz, 10, '255,206,140', 0.5)
  glow.frustumCulled = false
  world.group.add(glow)
  // the beam under each floodlight, seen in the night haze
  const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(9, 17.5, 20, 1, true), beamMaterial(), heads.length)
  heads.forEach(([x, z], i) => cones.setMatrixAt(i, M(x, 17.75 - 17.5 / 2, z)))
  cones.frustumCulled = false
  cones.renderOrder = 2
  world.group.add(cones)
  // two gantry cranes over the back of the yard
  const rndK = rng(0.733) // crane details: their own stream
  const strut = (a: [number, number, number], b: [number, number, number], t: number, c: THREE.Color) => {
    const [ax, az] = local(a[0], a[2]), [bx, bz] = local(b[0], b[2])
    const d = new THREE.Vector3(bx - ax, b[1] - a[1], bz - az)
    const len = d.length()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
    geo.box(new THREE.Matrix4().compose(new THREE.Vector3(ax, a[1], az), q, new THREE.Vector3(1, 1, 1)), t, len, t, c, metal(rndK()))
  }
  const warn: [number, number, number][] = []
  for (const x of [-35, 25]) {
    const c = new THREE.Color(0xd8a422)
    for (const dx of [-7, 7]) for (const dz of [-6, 6]) geo.box(M(x + dx, 0, HZ + 6 + dz), 1.1, 26, 1.1, c, metal(rnd()))
    geo.box(M(x, 26, HZ + 0), 16, 1.6, 1.6, c, metal(rnd()))
    geo.box(M(x, 26, HZ + 12), 16, 1.6, 1.6, c, metal(rnd()))
    geo.box(M(x, 27.6, HZ + 6), 3, 2.4, 14, c, metal(rnd()))
    // bracing up the sides (clear of the ground, where the way in runs between the legs), girders along the top
    for (const dx of [-7, 7]) {
      strut([x + dx, 9, HZ], [x + dx, 25, HZ + 12], 0.35, c)
      strut([x + dx, 9, HZ + 12], [x + dx, 25, HZ], 0.35, c)
      geo.box(M(x + dx, 8.6, HZ + 6), 0.6, 0.6, 12, c, metal(rndK()))
      geo.box(M(x + dx, 25.2, HZ + 6), 0.9, 0.9, 12, c, metal(rndK()))
    }
    // the operator's cab under the trolley, the spreader on its cables, a ladder up one leg
    geo.box(M(x + 2.2, 23.2, HZ + 6), 2.2, 2.4, 2.4, new THREE.Color(0xe2ddd0), metal(rndK()))
    geo.box(M(x, 15.5, HZ + 6), 1.8, 0.45, 12, new THREE.Color(0x3a3834), metal(rndK()))
    for (const sx of [-0.6, 0.6]) for (const sz of [-4, 4]) strut([x + sx, 15.9, HZ + 6 + sz], [x + sx * 0.5, 27.6, HZ + 6 + sz * 0.3], 0.04, new THREE.Color(0x1c1c1c))
    for (let h = 1; h < 25; h += 0.4) geo.box(M(x - 7.75, h, HZ), 0.05, 0.05, 0.5, new THREE.Color(0x6a6660), metal(rndK()))
    for (const dx of [-8, 8]) for (const dz of [0, 12]) warn.push([x + dx, 27.7, HZ + dz])
  }
  // red warning lights on the crane tops
  const red = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), new THREE.MeshBasicMaterial({ color: 0xff3020, fog: false }), warn.length)
  warn.forEach(([x, y, z], i) => red.setMatrixAt(i, M(x, y, z)))
  red.frustumCulled = false
  world.group.add(red)

  const mesh = new THREE.Mesh(geo.build(), world.material)
  mesh.matrixAutoUpdate = false
  world.group.add(mesh)

  const p = (x: number, z: number) => local(x, z)
  rings.push([local(-9.6, -HZ + 1.4), local(-7.4, -HZ + 1.4), local(-7.4, -HZ + 3.6), local(-9.6, -HZ + 3.6)])
  return {
    local,
    rings,
    fence: fences,
    heading: Math.atan2(-Z.x, -Z.y),
    places: {
      start: p(back, HZ + 7), // outside the back gap, on foot
      bike: p(back + 3, HZ + 5),
      inside: p(back, HZ - 4),
      target: p(target[0] - 1.2, target[1]),
      jaggu: p(-3, HZ - 30),
      gate: p(0, -HZ - 4),
      police: p(0, -HZ - 14),
      out: p(0, -HZ - 9),
    },
    guards: [
      [p(-HX + 8, HZ - 4.5), p(-8, HZ - 4.5)], // back lane, west
      [p(0, HZ - 6), p(0, 2)], // main lane
      [p(8, HZ - 4.5), p(HX - 6, HZ - 4.5)], // back lane, east, past the target's alley
      [p(-HX + 8, 13), p(-8, 13)],
    ],
  }
}

// The beam of light under a floodlight: an open cone, brightest at the lamp and towards its middle as seen from
// here, fading out down to the ground and with distance. Additive, so it reads in the night haze.
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xffe3b0) } },
    vertexShader: /* glsl */ `
      varying float vUp;
      varying vec3 vN;
      varying vec3 vV;
      varying float vDist;
      void main() {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vUp = uv.y;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vV = cameraPosition - wp.xyz;
        vDist = length(vV);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vUp;
      varying vec3 vN;
      varying vec3 vV;
      varying float vDist;
      void main() {
        float face = abs(dot(normalize(vN), vV / max(vDist, 0.001)));
        float a = 0.085 * vUp * vUp * face * exp(-vDist * 0.012);
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
}
