// The compact map file written by scripts/build-map.mjs. Coordinates in polygons,
// buildings and roads are decimetres; everything else is metres. x = east, z = south.
export type Rect = { x0: number; z0: number; x1: number; z1: number }
export type Poly = number[][] // [outer, ...holes], each a flat [x, z, x, z, ...] list

export interface MapTile {
  x: number
  z: number
  road: Poly[]
  walk: Poly[]
  green: Poly[]
  base: Poly[]
}

export interface MapBuilding {
  r: number[] // counter-clockwise ring
  f: number // floors
  s: number // seed 0..1
  e: number[] // indices of street-facing edges
  x?: number // 1 = filler block outside the playable box
  k?: number // 1 = storage tank
}

export interface MapRoad {
  p: number[]
  w: number // carriageway width
  fp: number // footpath width per side
  t: number // index into types
  o: number // one-way
}

export interface MapExit {
  x: number
  z: number
  dx: number // unit direction into the playable box
  dz: number
  w: number
  fp: number
  t: number
}

export interface MapData {
  name: string
  origin: [number, number]
  play: Rect
  ext: Rect
  types: string[]
  tile: number
  tiles: MapTile[]
  buildings: MapBuilding[]
  roads: MapRoad[]
  exits: MapExit[]
  empress: number[] | null
  landmarks: Record<string, [number, number]>
}

export async function loadMap(name: string): Promise<MapData> {
  const res = await fetch(`/maps/${name}.json`)
  if (!res.ok) throw new Error(`map ${name}: ${res.status}`)
  return res.json()
}
