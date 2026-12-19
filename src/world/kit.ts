import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Building pieces built in Blender (scripts/blender/kit.py, public/models/kit.glb), with vertex colours:
// ac (a split AC's outdoor unit, wall frame: x along, y up, z out), tank (a ribbed roof water tank, unit size,
// centred) and chhatri (a domed stone roof pavilion). Loaded before the city is built.
export const kit = {} as Record<'ac' | 'tank' | 'chhatri', THREE.BufferGeometry>

export async function loadKit() {
  const g = await new GLTFLoader().loadAsync('/models/kit.glb')
  g.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) kit[o.name as keyof typeof kit] = o.geometry
  })
}
