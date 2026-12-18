// Downloads raw assets into ../assets-raw (kept out of the repository).
// Textures: ambientCG and Poly Haven (CC0). Font: Noto Nastaliq Urdu (SIL OFL 1.1). Sounds: BigSoundBank (CC0).
// Characters: MPFB (Blender extension, GPL, a tool only: nothing of it ships) and the MakeHuman asset packs (CC0);
// the animation clips come from Quaternius "Ultimate Modular Men" (CC0), a manual download: see scripts/blender/character.py.
// Run: node scripts/fetch-assets.mjs
import { mkdir, writeFile, access } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { TEXTURES } from './assets-list.mjs'

const RAW = new URL('../../assets-raw/', import.meta.url)
const UA = { 'User-Agent': 'asset-fetch/1.0' }


const exists = (u) => access(u).then(() => true, () => false)

async function get(url) {
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return new Uint8Array(await res.arrayBuffer())
}

await mkdir(new URL('textures/', RAW), { recursive: true })
for (const id of TEXTURES) {
  const out = new URL(`textures/${id}_Color.jpg`, RAW)
  if (await exists(out)) continue
  const zip = unzipSync(await get(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`))
  const name = Object.keys(zip).find((n) => /_Color\.jpg$/i.test(n))
  if (!name) throw new Error(`no colour map in ${id}`)
  await writeFile(out, zip[name])
  console.log('texture', id)
}

await mkdir(new URL('fonts/', RAW), { recursive: true })
const FONT = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notonastaliqurdu/'
for (const [file, src] of [
  ['NotoNastaliqUrdu.ttf', 'NotoNastaliqUrdu%5Bwght%5D.ttf'],
  ['NotoNastaliqUrdu-OFL.txt', 'OFL.txt'],
]) {
  const out = new URL(`fonts/${file}`, RAW)
  if (await exists(out)) continue
  await writeFile(out, await get(FONT + src))
  console.log('font', file)
}

// Sounds: BigSoundBank (CC0). #281 "Motorcycle", #603 "75 cm3 Motorcycle Acceleration"; the street (Phase 4):
// #3030 "Parisian crossing 1" (traffic, no clear speech), #2987 "Car passing 50 km/h 3", #906 "2 motorcycle passing",
// horns #257 "Recent car horn 1", #260 "Car horn 4", #2520 "Horn 1", #3594 "Bus horn".
await mkdir(new URL('sounds/', RAW), { recursive: true })
for (const id of ['0281', '0603', '3030', '2987', '0906', '0257', '0260', '2520', '3594']) {
  const out = new URL(`sounds/${id}.mp3`, RAW)
  if (await exists(out)) continue
  await writeFile(out, await get(`https://bigsoundbank.com/UPLOAD/mp3/${id}.mp3`))
  console.log('sound', id)
}

// Empress Market textures (scripts/blender/empress.py): Poly Haven (CC0), diffuse and OpenGL normal maps.
await mkdir(new URL('polyhaven/', RAW), { recursive: true })
for (const [id, res] of [['sandstone_blocks_08', '2k'], ['worn_corrugated_iron', '1k'], ['rusty_metal_sheet', '1k']]) {
  for (const map of ['diff', 'nor_gl']) {
    const out = new URL(`polyhaven/${id}_${map}_${res}.jpg`, RAW)
    if (await exists(out)) continue
    await writeFile(out, await get(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/${res}/${id}/${id}_${map}_${res}.jpg`))
    console.log('texture', id, map)
  }
}

// Characters (scripts/blender/character.py): the MPFB extension and MakeHuman's CC0 system assets and ARKit face units.
// Install once: blender --command extension install-file -r user_default -e ../assets-raw/mpfb/add-on-mpfb-v2.0.18.zip
// then unzip both packs into Blender's MPFB user data folder (…/extensions/.user/user_default/mpfb/data).
await mkdir(new URL('mpfb/', RAW), { recursive: true })
for (const [file, url] of [
  ['add-on-mpfb-v2.0.18.zip', 'https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip'],
  ['makehuman_system_assets_cc0.zip', 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'],
  ['faceunits01.zip', 'https://files.makehumancommunity.org/functional/faceunits01.zip'],
]) {
  const out = new URL(`mpfb/${file}`, RAW)
  if (await exists(out)) continue
  await writeFile(out, await get(url))
  console.log('mpfb', file)
}
