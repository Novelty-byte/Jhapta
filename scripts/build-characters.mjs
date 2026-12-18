// Compresses the characters built in Blender (scripts/blender/character.py writes ../assets-raw/build/characters/<name>.glb)
// into public/characters/<name>.glb: animation keys resampled, data quantized, and the face shape keys stored
// sparsely (each one moves only part of the face, so only the moved vertices are kept).
// Run after the Blender script: node scripts/build-characters.mjs [name ...] (low-poly: crowd1 ... crowd5, jaggu)
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, quantize, resample, sparse, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'
import { mkdir, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SRC = new URL('../../assets-raw/build/characters/', import.meta.url)
const OUT = new URL('../public/characters/', import.meta.url)
const NAMES = process.argv.length > 2 ? process.argv.slice(2) : ['shani']

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
await mkdir(OUT, { recursive: true })
for (const name of NAMES) {
  const src = new URL(`${name}.glb`, SRC)
  if (!(await access(src).then(() => true, () => false))) {
    console.error(`Missing ${fileURLToPath(src)}. Build it first: blender -b --factory-startup --python scripts/blender/character.py -- ${name}`)
    process.exit(1)
  }
  const doc = await io.read(fileURLToPath(src))
  // morph targets stay float: quantize() zeroes the sparse ones Blender writes
  await doc.transform(resample(), prune(), dedup(), quantize({ patternTargets: /^$/ }), sparse({ ratio: 1 / 3 }))
  // street people (one atlas, alpha for the hair): WebP keeps them small
  if (name.startsWith('crowd') || name === 'jaggu') await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88 }))
  const glb = await io.writeBinary(doc)
  await io.write(fileURLToPath(new URL(`${name}.glb`, OUT)), doc)
  console.log(`${name}.glb ${(glb.byteLength / 1024).toFixed(0)} KB`)
}
