import * as THREE from 'three'
import { GeoBuilder } from './builder'
import { loadMap, type MapData } from './mapdata'
import { loadWorldTextures } from './textures'
import { buildGround, buildApron } from './ground'
import { buildBuildings } from './buildings'
import { siteEmpress, empressModel } from './empress'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { buildBlockers } from './blockers'
import { bakeGroundLight } from './lightmap'
import { createWorldMaterial, createDecalMaterial, createModelMaterial } from './material'
import { createSignAtlas } from './signs'
import type { Atmosphere } from './atmosphere'
import { Collision } from './collision'
import { Surface } from './surface'
import { buildClutter } from './clutter'
import { buildStreet, type Stall } from './street'

export interface WorldOptions {
  textureSize: number // 512 on High, 256 on Low
  lightPpm: number // light map pixels per metre
}

export interface World {
  group: THREE.Group
  map: MapData
  tower: [number, number] | null
  fontReady: Promise<void>
  collision: Collision
  surface: Surface
  update(eye: THREE.Vector3): void
  material: THREE.Material // the shared world material (vehicles built in code use it too)
  stalls: Stall[] // handcarts and stalls on the footpaths, where vendors stand
}

// Draw distances (metres from the eye to the tile): the haze is solid by about 600 m.
const FAR = 640
const MID = 340 // balconies, sunshades, signs, AC units
const NEAR = 170 // weeds, rubbish, pots

// Builds Saddar: one merged mesh per 100 m tile for ground, buildings and props (one draw call each),
// one per tile for signs, plus the Empress Market clock faces and the bare ground beyond the map.
export async function createSaddar(renderer: THREE.WebGLRenderer, atmo: Atmosphere, opts: WorldOptions): Promise<World> {
  const [map, textures, market, marketLight] = await Promise.all([loadMap('saddar'), loadWorldTextures(renderer, opts.textureSize),
    new GLTFLoader().loadAsync('/models/empress.glb'), new THREE.TextureLoader().loadAsync('/models/empress_light.png')])
  marketLight.flipY = false // glTF texture coordinates
  const T = map.tile
  const tiles = (store: Map<string, GeoBuilder>) => (x: number, z: number) => {
    const k = `${Math.floor(x / T)},${Math.floor(z / T)}`
    let b = store.get(k)
    if (!b) store.set(k, (b = new GeoBuilder()))
    return b
  }
  const worldB = new Map<string, GeoBuilder>()
  const decalB = new Map<string, GeoBuilder>()
  const facadeB = new Map<string, GeoBuilder>()
  const nearB = new Map<string, GeoBuilder>()
  const worldTile = tiles(worldB)
  const nearTile = tiles(nearB)

  buildGround(map, worldTile)
  const empress = siteEmpress(map)
  const surface = new Surface(map)
  const footprints = buildBuildings(map, worldTile, tiles(decalB), tiles(facadeB), nearTile, empress?.centre ?? [0, 0], surface)
  if (empress) footprints.push(...empress.footprints)

  // collision: every building outline, a line across each blocked exit, and the edge of the playable box
  const collision = new Collision()
  for (const f of footprints) collision.addRing(f.ring)
  for (const b of buildBlockers(map, worldTile)) {
    const cx = b.x + b.dx * 2.5, cz = b.z + b.dz * 2.5
    const hx = b.dz * (b.w / 2 + 1.5), hz = -b.dx * (b.w / 2 + 1.5)
    collision.addSegment(cx - hx, cz - hz, cx + hx, cz + hz)
  }
  const P = map.play
  collision.addSegment(P.x0, P.z0, P.x1, P.z0)
  collision.addSegment(P.x1, P.z0, P.x1, P.z1)
  collision.addSegment(P.x1, P.z1, P.x0, P.z1)
  collision.addSegment(P.x0, P.z1, P.x0, P.z0)
  buildClutter(map, worldTile, nearTile, surface, collision)
  const stalls = buildStreet(map, nearTile, tiles(facadeB), surface, collision)

  const light = bakeGroundLight(footprints, map.ext, atmo.sunDir, opts.lightPpm)
  const worldMat = createWorldMaterial({ textures, light, rect: map.ext, skyReflection: atmo.zenith.clone().lerp(atmo.horizon, 0.4) })
  const atlas = createSignAtlas()
  const decalMat = createDecalMaterial(atlas.texture, light, map.ext)

  const group = new THREE.Group()
  const culled: { mesh: THREE.Mesh; x: number; z: number; far: number }[] = []
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, key?: string, far = 0) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.matrixAutoUpdate = false
    group.add(mesh)
    if (key) {
      const [ix, iz] = key.split(',').map(Number)
      culled.push({ mesh, x: (ix + 0.5) * T, z: (iz + 0.5) * T, far: far + T * 0.71 })
    }
  }
  for (const [k, b] of worldB) add(b.build(), worldMat, k, FAR)
  for (const [k, b] of facadeB) add(b.build(), worldMat, k, MID)
  for (const [k, b] of nearB) add(b.build(), worldMat, k, NEAR)
  for (const [k, b] of decalB) add(b.build(true), decalMat, k, MID)
  add(buildApron(map).build(), worldMat)
  if (empress) {
    const sky = atmo.zenith.clone().lerp(atmo.horizon, 0.4), aniso = renderer.capabilities.getMaxAnisotropy()
    group.add(empressModel(market, empress, (src) => createModelMaterial(src, marketLight, light, map.ext, sky, aniso)))
  }

  return { group, map, tower: empress?.tower ?? null, fontReady: atlas.ready, collision, surface, material: worldMat, stalls,
    update(eye) {
      for (const c of culled) c.mesh.visible = Math.hypot(c.x - eye.x, c.z - eye.z) < c.far
    },
  }
}
