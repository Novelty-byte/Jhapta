# Jhapta

A 3D browser crime story set in the streets of Saddar, Karachi. Vite + TypeScript + Three.js, static site, no backend.
All characters and businesses are fictional.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

Controls: WASD or arrows, Shift run, E get on or off the bike, Space brake, drag to look. On a phone: joystick and buttons.

Debug: `?debug=1` shows fps and draw calls. `?view=top` and `?view=street` fly a free camera over the map.

## Assets

Built files in `public/` are committed, so the game runs from a fresh clone. Rebuilding them needs the raw
downloads, which are kept outside this repository in `../assets-raw/`:

| Script | Reads | Writes |
|---|---|---|
| `node scripts/fetch-assets.mjs` | ambientCG, Poly Haven, Google Fonts repository, BigSoundBank | `../assets-raw/textures`, `../assets-raw/polyhaven`, `../assets-raw/fonts`, `../assets-raw/sounds` |
| `node scripts/build-assets.mjs` | `../assets-raw` | `public/tex/world.jpg`, `public/fonts` |
| `node scripts/build-map.mjs saddar` | `../assets-raw/osm/saddar.json` (OpenStreetMap, saved 17 Dec 2026) | `public/maps/saddar.json` |
| `node scripts/build-characters.mjs` | `../assets-raw/quaternius-men` (downloaded by hand from quaternius.com: "Ultimate Modular Men", CC0) | `public/characters/*.glb` |
| `node scripts/build-sounds.mjs` (needs ffmpeg) | `../assets-raw/sounds` | `public/sounds/*.wav` |
| `blender -b --factory-startup --python scripts/blender/empress.py` (Blender 4.5, a few minutes) | `../assets-raw/polyhaven` | `public/models/empress.glb`, `public/models/empress_light.png` |

The map script drops every name from the OpenStreetMap data.

## Credits and licences

- Map data © OpenStreetMap contributors, ODbL.
- Textures: ambientCG, CC0 (Asphalt031, Concrete036, Plaster007, PaintedPlaster016, Concrete034, Bricks084, PavingStones128, Ground103, Metal041B, CorrugatedSteel005).
- Empress Market textures: Poly Haven, CC0 (sandstone_blocks_08, worn_corrugated_iron, rusty_metal_sheet). The model itself is built for this game in Blender from `scripts/blender/empress.py`.
- Font: Noto Nastaliq Urdu, SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
- Characters: Quaternius Ultimate Modular Men, CC0.
- Sounds: BigSoundBank, CC0 (#281 "Motorcycle", #603 "75 cm3 Motorcycle Acceleration").
