import * as THREE from 'three'

// Layer numbers in the packed sheet (scripts/assets-list.mjs).
export const LAYER = {
  asphalt: 0,
  concrete: 1,
  plaster: 2,
  peeling: 3,
  lightPlaster: 4,
  stone: 5,
  paving: 6,
  dirt: 7,
  rust: 8,
  corrugated: 9,
  grass: 10,
} as const
const LAYERS = 11

// Loads public/tex/world.jpg (layers stacked vertically) into one texture array.
export async function loadWorldTextures(renderer: THREE.WebGLRenderer, size: number): Promise<THREE.DataArrayTexture> {
  const res = await fetch('/tex/world.jpg')
  if (!res.ok) throw new Error(`textures: ${res.status}`)
  const blob = await res.blob()
  const img = await createImageBitmap(blob)
  const src = img.width
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const data = new Uint8Array(size * size * 4 * LAYERS)
  for (let i = 0; i < LAYERS; i++) {
    // Flip each layer so v runs bottom to top, as the shaders expect.
    ctx.setTransform(1, 0, 0, -1, 0, size)
    ctx.drawImage(img, 0, i * src, src, src, 0, 0, size, size)
    data.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4)
  }
  img.close()
  const tex = new THREE.DataArrayTexture(data, size, size, LAYERS)
  tex.format = THREE.RGBAFormat
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  tex.needsUpdate = true
  return tex
}
