// Converts the chosen Quaternius characters (CC0, ../assets-raw) into small .glb files in public/characters.
// Every character shares one skeleton, so only Shani's file keeps the animations; the others load them from it.
import { NodeIO } from '@gltf-transform/core'
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, weld, quantize, resample } from '@gltf-transform/functions'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const SRC = new URL('../../assets-raw/quaternius-men/Individual Characters/glTF/', import.meta.url)
const OUT = new URL('../public/characters/', import.meta.url)
const KEEP = ['Idle', 'Idle_Neutral', 'Walk', 'Run', 'Interact', 'Wave', 'Punch_Right', 'HitRecieve', 'Death', 'Roll']
const CHARACTERS = [{ name: 'shani', file: 'Casual_2.gltf', anims: true }]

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
