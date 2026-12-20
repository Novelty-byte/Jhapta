# Jhapta

A 3D browser crime story set in the streets of Saddar, Karachi. Vite + TypeScript + Three.js, static site, no backend.
All characters and businesses are fictional.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

Controls: WASD or arrows, Shift run, E get on or off the bike, Space hand brake, F action, drag to look, Esc menu. On a phone: joystick and buttons. The menu's Controls page lists them all.
The game opens on a title screen; "Tap to start" (which also turns the sound on) leads to chapter select. The ☰ button (or Esc) opens the menu: chapters, Controls, and Settings (music and sound-effects volume, Low/High quality, English subtitles on or off). In story scenes, tap, click or Space finishes a line, then goes to the next; Skip ends the scene.

Quality: High on computers, Low on phones, until the player picks one in Settings; the game never changes it on its own, and a switch applies at once. Low means pixel ratio 1, no wind sway, no rooms traced behind upper-floor windows, and no MSAA on computers (switching MSAA hands over to a new canvas and WebGL context, about a second). Phones always get half-size textures and MSAA.

Loading: the title screen shows at once while Saddar, Shani and the street people load. Once it is up, the mission characters load in the background, one at a time in story order, then the Keamari map file. Keamari itself is built when mission 6 starts (about five seconds, in steps, so the page never freezes for more than a second or two).

Debug: `?debug=1` shows fps and draw calls and exposes `window.jhapta`: `mission('m2', 5)` jumps to a mission step, `heat(2)` sets the police heat, `teleport(x, z)` moves Shani, `snatch.trigger()` starts a street snatching soon, `night(true)` switches to night, `level('keamari')` loads the Keamari docks, `setQuality('low')` and `quality()` set and show the quality. `?view=top` and `?view=street` fly a free camera over the map.

Progress (missions finished, last checkpoint, money and Izzat) and the settings are kept in the browser's localStorage under `jhapta.save.1`.

`public/og.jpg` (the link preview, 1200×630) is a screenshot of the title screen. The favicon is a "J" drawn as a path in `public/favicon.svg`; `favicon.ico` (32 px) and `apple-touch-icon.png` (180 px) are renders of it.

## Assets

Built files in `public/` are committed, so the game runs from a fresh clone. Rebuilding them needs the raw
downloads, which are kept outside this repository in `../assets-raw/`:

| Script | Reads | Writes |
|---|---|---|
| `node scripts/fetch-assets.mjs` | ambientCG, Poly Haven, Google Fonts repository, BigSoundBank | `../assets-raw/textures`, `../assets-raw/polyhaven`, `../assets-raw/fonts`, `../assets-raw/sounds` |
| `node scripts/build-assets.mjs` | `../assets-raw` | `public/tex/world.jpg`, `public/fonts` |
| `node scripts/build-map.mjs saddar` (and `keamari`) | `../assets-raw/osm/saddar.json` (OpenStreetMap, saved 17 Dec 2026) | `public/maps/saddar.json`, `public/maps/keamari.json` |
| `blender -b --factory-startup --python scripts/blender/character.py -- shani` (or `seth`, `police`, `abbu`, `ammi`, `rukhsana`, `jaggu`, or `crowd` for the five low-poly street people; Blender 4.5 with MPFB and the MakeHuman packs, see `fetch-assets.mjs`) | MakeHuman assets, `../assets-raw/quaternius-men` for the animation clips (downloaded by hand from quaternius.com: "Ultimate Modular Men", CC0) | `../assets-raw/build/characters/*.glb` |
| `node scripts/build-characters.mjs` (or name some: `crowd1 crowd2 …`) | `../assets-raw/build/characters` | `public/characters/*.glb` (the crowd ones with a WebP texture atlas) |
| `node scripts/build-sounds.mjs` (needs ffmpeg) | `../assets-raw/sounds` | `public/sounds/*.wav` |
| `blender -b --factory-startup --python scripts/blender/empress.py` (Blender 4.5, a few minutes) | `../assets-raw/polyhaven` | `public/models/empress.glb`, `public/models/empress_light.png` |
| `blender -b --factory-startup --python scripts/blender/vehicles.py` (Blender 4.5, seconds) | nothing | `public/models/vehicles.glb` (bus, car, rickshaw, pickup, goods truck) |
| `blender -b --factory-startup --python scripts/blender/kit.py` (Blender 4.5, seconds) | nothing | `public/models/kit.glb` (AC units, roof water tanks, chhatris, vendors' handcarts) |
| `ffmpeg -i <ID>.mp3 -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" -ac 1 -b:a 64k public/voice/<ID>.mp3` | `../assets-raw/voice` (the recorded story lines, named by line ID) | `public/voice/*.mp3` (trimmed, same loudness, mono 64 kbps) |

The map script drops every name from the OpenStreetMap data.

## Credits and licences

- Map data © OpenStreetMap contributors, ODbL.
- Textures: ambientCG, CC0 (Asphalt031, Concrete036, Plaster007, PaintedPlaster016, Concrete034, Bricks084, PavingStones128, Ground103, Metal041B, CorrugatedSteel005, Grass004).
- Empress Market textures: Poly Haven, CC0 (sandstone_blocks_08, worn_corrugated_iron, rusty_metal_sheet). The model itself is built for this game in Blender from `scripts/blender/empress.py`.
- Font: Noto Nastaliq Urdu, SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
- Voices: Eenu and Umaima (the recorded story lines, `public/voice/`).
- Characters (Shani, Seth Ghaffar, a constable, Abbu, Ammi, Inspector Rukhsana): built with MPFB (MakeHuman for Blender) from the MakeHuman system assets, CC0: bodies; skins young_caucasian_male, middleage_caucasian_male, young_caucasian_male2, old_caucasian_male, middleage_caucasian_female and young_caucasian_female2, re-tinted; brown eyes; eyebrow009, eyebrow011, eyebrow002, eyebrow010, eyebrow003; eyelashes01, eyelashes02; hair short04, short02, short01, ponytail01; clothes male_casualsuit03, male_elegantsuit01, male_casualsuit01 (dyed khaki, no insignia), male_casualsuit06 (dyed blue-green), female_elegantsuit01 (dyed khaki, no insignia; for Ammi re-printed as lawn, under a kameez, shalwar and head dupatta made in the build script), female_casualsuit01 (cut at the waist and dyed, for Ammi's shalwar); shoes02, shoes01, shoes04, shoes05, shoes06; teeth and tongue. Face expressions: the faceunits01 ARKit face shapes by Mika Suominen, CC0.
- Street people (five low-poly crowd models, and Jaggu in male_casualsuit04 dyed black with short03 hair): built the same way from the MakeHuman system assets, CC0: skins young_caucasian_male, middleage_caucasian_male, young_caucasian_male2 and young_caucasian_female, re-tinted; low-poly eyes; hair short02, short01, short03, short04, braid01; clothes male_casualsuit06, male_casualsuit02, male_casualsuit04, male_casualsuit05 and female_casualsuit01 (some dyed); shoes03, shoes01, shoes02, shoes04, shoes05. The kameez and dupatta are made in the build script.
- The traffic (bus, car, rickshaw, pickup) and the goods truck are built for this game in Blender from `scripts/blender/vehicles.py`, and the AC units, roof water tanks, the vendors' handcarts and the chhatris on the old stone buildings from `scripts/blender/kit.py` (no outside assets; the truck art is made up). The cars and buses parked at roadblocks, parked bikes, handcarts, stalls, laundry, wires, trees and grass, street lamps and the Keamari container yard (ribbed containers, floodlights, gantry cranes) are built in code. Keamari's oil tanks come from the map data (tagged storage tanks and the tank farm's round outlines) and are drawn as tanks. The town blocks within sight of the yard that have no buildings in the OpenStreetMap data get generated rows of low houses (`scripts/build-map.mjs`).
- Music, the typing click, story stings and the siren are made in code with Web Audio (no recordings). The story sets (hospital, stall, warehouse, police station) and the lock-screen photo are built in code. The shutter, the twist's hit and the seal snap are made in code.
- Character animation: Quaternius Ultimate Modular Men clips, CC0, retargeted onto the MakeHuman skeleton.
- Sounds: BigSoundBank, CC0 (#281 "Motorcycle", #603 "75 cm3 Motorcycle Acceleration", #3030 "Parisian crossing 1", #2987 "Car passing 50 km/h 3", #906 "2 motorcycle passing", #257 "Recent car horn 1", #260 "Car horn 4", #2520 "Horn 1", #3594 "Bus horn"). The snatch whoosh and the bump thud are made in code.
