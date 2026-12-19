import * as THREE from 'three'
import { GeoBuilder } from './builder'
import { loadMap, type MapData } from './mapdata'
import { loadWorldTextures } from './textures'
import { buildGround, buildApron } from './ground'
import { buildBuildings } from './buildings'
import { siteEmpress, empressModel } from './empress'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { loadKit } from './kit'
import { loadVehicles } from '../city/vehicles'
import { buildBlockers } from './blockers'
import { bakeGroundLight } from './lightmap'
import { createWorldMaterial, createDecalMaterial, createModelMaterial, worldNight, setCharacterLamps } from './material'
import { buildLamps } from './lamps'
import { createSignAtlas } from './signs'
import type { Atmosphere } from './atmosphere'
import { Collision } from './collision'
import { Surface } from './surface'
import { buildClutter } from './clutter'
import { buildStreet, type Stall } from './street'
import { leafMaterial, treeShadows, type Foliage } from './details'
import { Grass } from './grass'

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
  setNight(on: boolean): void // street lamps, lit shops and windows; no tree shadows
  paintLight(x: number, z: number, r: number, rgb: string, a: number): void // a floodlight's pool at night
  lightRect: { x0: number; z0: number; x1: number; z1: number }
  nightTexture: THREE.CanvasTexture
}

// Draw distances (metres from the eye to the tile): the haze is solid by about 600 m.
const FAR = 640
const MID = 340 // balconies, sunshades, signs, AC units
const NEAR = 170 // weeds, rubbish, pots

export const createSaddar = (renderer: THREE.WebGLRenderer, atmo: Atmosphere, opts: WorldOptions) => createWorld('saddar', renderer, atmo, opts)

// Builds an area (Saddar, or Keamari for the last mission): one merged mesh per 100 m tile for ground, buildings
// and props (one draw call each), one per tile for signs, the bare ground beyond the map, and in Saddar the
// Empress Market model and its clock faces.
export async function createWorld(name: 'saddar' | 'keamari', renderer: THREE.WebGLRenderer, atmo: Atmosphere, opts: WorldOptions): Promise<World> {
  const saddar = name === 'saddar'
  const [map, textures, market, marketLight] = await Promise.all([loadMap(name), loadWorldTextures(renderer, opts.textureSize),
    saddar ? new GLTFLoader().loadAsync('/models/empress.glb') : null, saddar ? new THREE.TextureLoader().loadAsync('/models/empress_light.png') : null,
    loadKit(), loadVehicles()])
  if (marketLight) marketLight.flipY = false // glTF texture coordinates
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

  // a breath between the big steps, so the page doesn't freeze for the whole build (Keamari takes seconds)
  const breathe = () => new Promise((r) => setTimeout(r, 0))
  buildGround(map, worldTile)
  await breathe()
  const empress = saddar ? siteEmpress(map) : null
  const surface = new Surface(map)
  const footprints = buildBuildings(map, worldTile, tiles(decalB), tiles(facadeB), nearTile, empress?.centre ?? [0, 0], surface)
  if (empress) footprints.push(...empress.footprints)
  await breathe()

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
  const leafB = new Map<string, GeoBuilder>()
  const foliage: Foliage = { cards: tiles(leafB), trees: [] }
  buildClutter(map, worldTile, nearTile, surface, collision, foliage)
  const stalls = buildStreet(map, nearTile, tiles(facadeB), surface, collision)
  const lamps = buildLamps(map, worldTile, surface, collision)
  await breathe()

  const light = bakeGroundLight(footprints, map.ext, atmo.sunDir, opts.lightPpm)
  await breathe()
  const dayRefl = atmo.zenith.clone().lerp(atmo.horizon, 0.4), nightRefl = new THREE.Color(0x0c0e16)
  const worldRefl = dayRefl.clone(), modelRefl = dayRefl.clone()
  const worldMat = createWorldMaterial({ textures, light, night: lamps.texture, rect: map.ext, skyReflection: worldRefl })
  const atlas = createSignAtlas()
  const decalMat = createDecalMaterial(atlas.texture, light, lamps.texture, map.ext)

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
  const leafMat = leafMaterial()
  for (const [k, b] of leafB) add(b.build(true), leafMat, k, FAR)
  const shadows = treeShadows(foliage, atmo.sunDir)
  group.add(shadows, lamps.heads)
  const grass = new Grass(worldMat, surface, collision)
  group.add(grass.mesh)
  if (empress && market && marketLight) {
    const aniso = renderer.capabilities.getMaxAnisotropy()
    group.add(empressModel(market, empress, (src) => createModelMaterial(src, marketLight, light, lamps.texture, map.ext, modelRefl, aniso)))
  }

  return { group, map, tower: empress?.tower ?? null, fontReady: atlas.ready, collision, surface, material: worldMat, stalls,
    update(eye) {
      for (const c of culled) c.mesh.visible = Math.hypot(c.x - eye.x, c.z - eye.z) < c.far
      grass.update(eye.x, eye.z)
    },
    paintLight: lamps.paint,
    lightRect: map.ext,
    nightTexture: lamps.texture,
    setNight(on) {
      worldNight.value = on ? 1 : 0
      setCharacterLamps(lamps.texture, map.ext)
      lamps.setNight(on)
      shadows.visible = !on
      worldRefl.copy(on ? nightRefl : dayRefl)
      modelRefl.copy(on ? nightRefl : dayRefl)
    },
  }
}
