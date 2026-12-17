# Jhapta

A 3D browser crime story set in the streets of Saddar, Karachi. Vite + TypeScript + Three.js, static site, no backend.
All characters and businesses are fictional.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

Debug: `?debug=1` shows fps and draw calls.

## Assets

Built files in `public/` are committed, so the game runs from a fresh clone. Rebuilding them needs the raw
downloads, which are kept outside this repository in `../assets-raw/`:

| Script | Reads | Writes |
|---|---|---|
| `node scripts/fetch-assets.mjs` | ambientCG, Google Fonts repository | `../assets-raw/textures`, `../assets-raw/fonts` |
| `node scripts/build-assets.mjs` | `../assets-raw` | `public/tex/world.jpg`, `public/fonts` |
| `node scripts/build-map.mjs saddar` | `../assets-raw/osm/saddar.json` (OpenStreetMap, saved 17 Dec 2026) | `public/maps/saddar.json` |

The map script drops every name from the OpenStreetMap data.

## Credits and licences

- Map data © OpenStreetMap contributors, ODbL.
- Textures: ambientCG, CC0 (Asphalt031, Concrete036, Plaster007, PaintedPlaster016, Concrete034, Bricks084, PavingStones128, Ground103, Metal041B, CorrugatedSteel005).
- Font: Noto Nastaliq Urdu, SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
