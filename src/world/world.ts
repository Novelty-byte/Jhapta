import * as THREE from 'three'
import { GeoBuilder } from './builder'
import { loadMap, type MapData } from './mapdata'
import { loadWorldTextures } from './textures'
import { buildGround, buildApron } from './ground'
import { buildBuildings } from './buildings'
import { buildEmpress } from './empress'
import { buildBlockers } from './blockers'
import { bakeGroundLight } from './lightmap'
import { createWorldMaterial, createDecalMaterial } from './material'
import { createSignAtlas } from './signs'
import type { Atmosphere } from './atmosphere'

export interface WorldOptions {
  textureSize: number // 512 on High, 256 on Low
  lightPpm: number // light map pixels per metre
}

export interface World {
  group: THREE.Group
  map: MapData
  tower: [number, number] | null
  fontReady: Promise<void>
}

// Builds Saddar: one merged mesh per 100 m tile for ground, buildings and props (one draw call each),
// one per tile for signs, plus the Empress Market clock faces and the bare ground beyond the map.
export async function createSaddar(renderer: THREE.WebGLRenderer, atmo: Atmosphere, opts: WorldOptions): Promise<World> {
  const [map, textures] = await Promise.all([loadMap('saddar'), loadWorldTextures(renderer, opts.textureSize)])
  const T = map.tile
  const tiles = (store: Map<string, GeoBuilder>) => (x: number, z: number) => {
    const k = `${Math.floor(x / T)},${Math.floor(z / T)}`
    let b = store.get(k)
    if (!b) store.set(k, (b = new GeoBuilder()))
    return b
  }
  const worldB = new Map<string, GeoBuilder>()
  const decalB = new Map<string, GeoBuilder>()
  const worldTile = tiles(worldB)

  buildGround(map, worldTile)
  const empress = buildEmpress(map, worldTile)
  const footprints = buildBuildings(map, worldTile, tiles(decalB), empress?.centre ?? [0, 0])
  if (empress) footprints.push(...empress.footprints)
  buildBlockers(map, worldTile)

  const light = bakeGroundLight(footprints, map.ext, atmo.sunDir, opts.lightPpm)
  const worldMat = createWorldMaterial({ textures, light, rect: map.ext, skyReflection: atmo.zenith.clone().lerp(atmo.horizon, 0.4) })
  const atlas = createSignAtlas()
  const decalMat = createDecalMaterial(atlas.texture, light, map.ext)

  const group = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.matrixAutoUpdate = false
    group.add(mesh)
  }
  for (const b of worldB.values()) add(b.build(), worldMat)
  for (const b of decalB.values()) add(b.build(true), decalMat)
  add(buildApron(map).build(), worldMat)
  if (empress) add(empress.faces.build(true), createDecalMaterial(empress.clockTexture, light, map.ext))

  return { group, map, tower: empress?.tower ?? null, fontReady: atlas.ready }
}
