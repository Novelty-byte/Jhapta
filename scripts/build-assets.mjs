// Shrinks raw assets from ../assets-raw into public/.
// Textures become one vertical sheet of 512 px layers (loaded as a texture array).
// Run after fetch-assets: node scripts/build-assets.mjs
import { mkdir, copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { TEXTURES } from './assets-list.mjs'

const RAW = new URL('../../assets-raw/', import.meta.url)
const PUB = new URL('../public/', import.meta.url)
const S = 512

await mkdir(new URL('tex/', PUB), { recursive: true })
const layers = await Promise.all(
  TEXTURES.map((id, i) =>
    sharp(fileURLToPath(new URL(`textures/${id}_Color.jpg`, RAW)))
      .resize(S, S)
      .toBuffer()
      .then((input) => ({ input, left: 0, top: i * S })),
  ),
)
await sharp({ create: { width: S, height: S * TEXTURES.length, channels: 3, background: '#808080' } })
  .composite(layers)
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(fileURLToPath(new URL('tex/world.jpg', PUB)))
console.log('tex/world.jpg', TEXTURES.length, 'layers')

await mkdir(new URL('fonts/', PUB), { recursive: true })
await copyFile(new URL('fonts/NotoNastaliqUrdu.ttf', RAW), new URL('fonts/NotoNastaliqUrdu.ttf', PUB))
await copyFile(new URL('fonts/NotoNastaliqUrdu-OFL.txt', RAW), new URL('fonts/OFL.txt', PUB))
console.log('fonts copied')
