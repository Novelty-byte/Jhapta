// Converts the chosen Quaternius characters (CC0, ../assets-raw) into small .glb files in public/characters.
// Every character shares one skeleton, so only Shani's file keeps the animations; the others load them from it.
import { NodeIO } from '@gltf-transform/core'
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, weld, quantize, resample } from '@gltf-transform/functions'
import { mkdir, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SRC = new URL('../../assets-raw/quaternius-men/Individual Characters/glTF/', import.meta.url)
const OUT = new URL('../public/characters/', import.meta.url)
const KEEP = ['Idle', 'Idle_Neutral', 'Walk', 'Run', 'Interact', 'Wave', 'Punch_Right', 'HitRecieve', 'Death', 'Roll']
const CHARACTERS = [{ name: 'shani', file: 'Casual_2.gltf', anims: true }]

// The pack is a manual download (quaternius.com hosts it on Google Drive, which can't be fetched by script).
// public/characters holds the converted result, so the game runs without it.
if (!(await access(SRC).then(() => true, () => false))) {
  console.error('Missing ../assets-raw/quaternius-men. Download "Ultimate Modular Men" (CC0) from https://quaternius.com and unzip it there.')
  process.exit(1)
}

const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS)
await mkdir(OUT, { recursive: true })
for (const c of CHARACTERS) {
  const doc = await io.read(fileURLToPath(new URL(c.file, SRC)))
  for (const a of doc.getRoot().listAnimations()) if (!c.anims || !KEEP.includes(a.getName())) a.dispose()
  await doc.transform(resample(), prune(), dedup(), weld(), quantize())
  const glb = await io.writeBinary(doc)
  await io.write(fileURLToPath(new URL(`${c.name}.glb`, OUT)), doc)
  console.log(`${c.name}.glb ${(glb.byteLength / 1024).toFixed(0)} KB`)
}
