import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import './style.css'
import { AFTERNOON, NIGHT, applyAtmosphere, createSky, patchFog, setAtmosphere } from './world/atmosphere'
import { createSkyline } from './world/skyline'
import { createSaddar, createWorld, type World } from './world/world'
import { buildYard } from './world/yard'
import { loadCharacter, Avatar, type CharacterAsset } from './actors/character'
import { Bike } from './actors/bike'
import { Player } from './actors/player'
import { Cats } from './actors/cats'
import { FollowCam } from './camera'
import { Input } from './ui/input'
import { Minimap } from './ui/minimap'
import { EngineSound } from './audio/engine'
import { Music } from './audio/music'
import { Captions } from './ui/captions'
import { Hud, openMenu, type MenuItem } from './ui/hud'
import { hideStatus, loadFailed, showStatus } from './ui/status'
import { Marker } from './missions/marker'
import { Police } from './missions/police'
import { ScenePlayer } from './missions/scene'
import { Story, type Game, type Level, type Need } from './missions/runner'
import { MISSIONS } from './missions/story'
import { MISSIONS2, useYard } from './missions/act2'
import { portraitTexture } from './missions/sets'
import { PhoneUI } from './ui/phone'
import { showEnding } from './ui/ending'
import { openSettings } from './ui/settings'
import { openControls } from './ui/controls'
import { loadSave, writeSave, type Settings } from './missions/save'
import { setVolume } from './audio/audio'
import { buildRoads } from './city/roads'
import { Traffic, type Source } from './city/traffic'
import { loadVehicles } from './city/vehicles'
import { loadVoices, shout, speak } from './audio/voice'
import { People } from './city/people'
import { Snatch } from './city/snatch'
import { StreetSounds } from './city/sounds'
import { Bubble } from './ui/bubble'
import { sting, thud, whoosh } from './audio/sfx'
import { worldRooms, worldSway, worldTime } from './world/material'

// Shani walks and rides around Saddar; missions, story scenes, police chases and music (phase 3).
// ?view=top (from above) or ?view=street (eye level at Empress Market) fly a free camera instead; ?debug=1 shows fps.
const params = new URLSearchParams(location.search)
const view = params.get('view')
const phone = matchMedia('(pointer: coarse)').matches

// Quality (plan sections 5 and 12): High on desktop, Low on phones, until the player picks one in the settings;
// the game never changes it on its own. High: pixel ratio up to 1.5, wind sway, rooms behind the windows. Low:
// pixel ratio 1, no sway, no rooms traced behind the windows, and on a computer no MSAA (it cost this laptop's
// Intel graphics 4 to 6 fps; phone GPUs resolve it almost for free). A switch applies at once.
const effective = (s: Settings): 'high' | 'low' => (s.quality === 'auto' ? (phone ? 'low' : 'high') : s.quality)
let quality = effective(loadSave().settings)
const msaa = () => phone || quality === 'high'
const LOW_ROOMS = 0.5 // Low keeps the shop insides (0.5), drops the rooms behind upper windows
function applyQuality() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.5 : 1))
  renderer.setSize(innerWidth, innerHeight, false)
  worldSway.value = quality === 'high' ? 1 : 0
  worldRooms.value = quality === 'high' ? 1 : LOW_ROOMS
}

patchFog()
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
let renderer = new THREE.WebGLRenderer({ canvas, antialias: msaa(), powerPreference: 'high-performance' })
applyQuality()
renderer.toneMapping = THREE.ACESFilmicToneMapping

const scene = new THREE.Scene()
const atmo = AFTERNOON
const lights = applyAtmosphere(scene, renderer, atmo)
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, 1000)
const sky = createSky(atmo, 950)
const skyline = createSkyline(atmo.horizon)
scene.add(sky, skyline)
// Day (missions 1 to 3, free roam) or night (missions 4 to 6): the haze, the sky, the two lights, the lamps.
let night = false
function setNight(on: boolean) {
  night = on
  setAtmosphere(scene, renderer, lights, sky, on ? NIGHT : AFTERNOON)
  // at night the far silhouettes sit just above the dark sky (a flat 0.13 left them as beige boxes against it)
  const sk = (skyline.material as THREE.MeshBasicMaterial).color
  if (on) sk.setRGB(0.024, 0.027, 0.05)
  else sk.setScalar(1)
  world.setNight(on)
}

const WORLD_OPTS = { textureSize: phone ? 256 : 512, lightPpm: 0.8 } // by device, so a quality switch needs no reload
const engine = new EngineSound()
let world: World
let shani: CharacterAsset
let crowd: CharacterAsset[] = [] // street people (low-poly)
try {
  ;[world, shani, crowd] = await Promise.all([
    createSaddar(renderer, atmo, WORLD_OPTS),
    loadCharacter('/characters/shani.glb'),
    Promise.all([1, 2, 3, 4, 5].map((i) => loadCharacter(`/characters/crowd${i}.glb`))),
    loadVehicles(),
    engine.load(),
    loadVoices(),
  ])
} catch (err) {
  loadFailed(err)
  throw err
}
scene.add(world.group)
hideStatus()

let debug: HTMLElement | null = null
if (params.has('debug')) {
  debug = document.createElement('div')
  debug.id = 'debug'
  document.body.append(debug)
}
let frames = 0
let last = performance.now()
function showStats() {
  frames++
  const now = performance.now()
  if (debug && now - last > 500) {
    debug.textContent = `${Math.round((frames * 1000) / (now - last))} fps · ${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles / 1000)}k tris`
    frames = 0
    last = now
  }
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight, false)
})

const [tx, tz] = world.tower ?? [0, 0]
const titleEl = document.querySelector<HTMLElement>('#title')!
if (view === 'top' || view === 'street') {
  // free camera for checking the map
  titleEl.remove()
  document.body.classList.remove('cinema')
  const controls = new MapControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.maxPolarAngle = Math.PI / 2 - 0.02
  controls.minDistance = 2
  controls.maxDistance = 900
  if (view === 'top') {
    const p = world.map.play
    const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2
    ;(scene.fog as THREE.FogExp2).density = 1 / 6000
    camera.far = 3000
    camera.updateProjectionMatrix()
    controls.maxDistance = 2500
    skyline.visible = false
    controls.target.set(cx, 0, cz)
    camera.position.set(cx, 1450, cz + 1)
  } else {
    controls.target.set(tx - 54, 1.75, tz + 61)
    camera.position.set(tx - 55.6, 1.7, tz + 62.8)
  }
  controls.update()
  if (debug) Object.assign(window, { jhapta: { camera, controls, world } })
  renderer.setAnimationLoop(() => {
    controls.update()
    if (view !== 'top') world.update(camera.position)
    sky.position.copy(camera.position)
    skyline.position.set(camera.position.x, 0, camera.position.z)
    renderer.render(scene, camera)
    showStats()
  })
} else {
  let { collision, surface } = world
  const saddar = world
  let keamari: World | null = null
  let levelName: Level = 'saddar'
  const input = new Input(canvas)
  const bike = new Bike(world.material)
  const avatar = new Avatar(shani)
  const player = new Player(avatar, bike, scene)
  const cats = new Cats(world.map, collision, surface)
  scene.add(cats.group)
  const cam = new FollowCam(camera, collision)
  const minimap = new Minimap(world.map, world.tower)
  let minimapK: Minimap | null = null

  // missions: music, captions, HUD, the marker, police, story scenes; people load when a mission needs them
  const music = new Music()
  const captions = new Captions(music)
  const hud = new Hud()
  const marker = new Marker()
  const police = new Police(world.material)
  const crew = new Police(world.material, false) // Tariq's bikers, Jaggu
  const props = new THREE.Group()
  scene.add(marker.group, police.group, crew.group, props)
  const phoneUI = new PhoneUI()
  const flashEl = document.createElement('div')
  flashEl.id = 'flash'
  const holdEl = document.createElement('div')
  holdEl.id = 'hold'
  holdEl.hidden = true
  holdEl.innerHTML = '<i></i>'
  const actEl = document.createElement('div')
  actEl.id = 'prompt'
  actEl.hidden = true
  document.body.append(flashEl, holdEl, actEl)
  const scenes = new ScenePlayer(camera, captions)
  const assets: Game['assets'] = { shani }
  const urls: Record<Need, string> = {
    police: '/characters/police.glb', seth: '/characters/seth.glb', abbu: '/characters/abbu.glb',
    ammi: '/characters/ammi.glb', rukhsana: '/characters/rukhsana.glb', jaggu: '/characters/jaggu.glb',
  }
  // A character loads once: a mission that needs it and the background loading share the same request.
  const loading: Partial<Record<Need, Promise<void>>> = {}
  function fetchChar(n: Need) {
    return (loading[n] ??= loadCharacter(urls[n]).then(
      (a) => {
        assets[n] = a
        if (n === 'police') police.asset = a
      },
      (err) => {
        delete loading[n] // a mission that needs it tries again, and shows the error screen if that fails too
        throw err
      },
    ))
  }
  async function need(names: Need[]) {
    const missing = names.filter((n) => !assets[n])
    if (!missing.length) return
    showStatus('Load ho raha hai… <small>(Loading…)</small>')
    try {
      await Promise.all(missing.map(fetchChar))
      hideStatus()
    } catch (err) {
      loadFailed(err)
      throw err
    }
  }
  // Background loading (plan section 14), after the first frames: the mission characters one at a time, in story
  // order, then the Keamari map file. Building Keamari blocks the page for seconds, so that still happens when
  // mission 6 starts, behind its loading line.
  async function prefetch() {
    for (const n of ['seth', 'abbu', 'police', 'ammi', 'jaggu', 'rukhsana'] as Need[]) await fetchChar(n).catch(() => {})
    void fetch('/maps/keamari.json').catch(() => {})
  }
  const roads = buildRoads(world.map, collision, surface)
  // the two areas: Saddar, and Keamari (built the first time mission 6 needs it, with the container yard)
  async function level(name: Level) {
    if (name === levelName) return
    if (name === 'keamari' && !keamari) {
      showStatus('Keamari load ho raha hai… <small>(Loading Keamari…)</small>')
      try {
        keamari = await createWorld('keamari', renderer, atmo, WORLD_OPTS)
        const yard = buildYard(keamari)
        useYard(yard)
        minimapK = new Minimap(keamari.map, null)
        minimapK.addOutlines(yard.rings, yard.fence)
        scene.add(keamari.group)
        await renderer.compileAsync(scene, camera)
        scene.remove(keamari.group)
        hideStatus()
      } catch (err) {
        loadFailed(err)
        throw err
      }
    }
    scene.remove(world.group)
    // the bike and the chasers are lit by the world they ride in
    const from = world.material, to = (name === 'keamari' ? keamari! : saddar).material
    for (const root of [bike.root, police.group, crew.group])
      root.traverse((o) => {
        if ((o as THREE.Mesh).material === from) (o as THREE.Mesh).material = to
      })
    police.material = crew.material = to
    world = name === 'keamari' ? keamari! : saddar
    scene.add(world.group)
    levelName = game.levelName = name
    collision = game.collision = world.collision
    surface = game.surface = world.surface
    game.material = world.material
    cam.col = collision
    const city = name === 'saddar'
    for (const g of [traffic.group, people.group, snatch.group, cats.group]) g.visible = city
    minimap.show(city)
    minimapK?.show(!city)
    world.setNight(night)
    // until a mission puts him somewhere: Empress Market, or outside the yard
    const at = city ? [sx, sz] : [world.map.play.x0 + 40, world.map.play.z0 + 40]
    player.reset(at[0], at[1], face, false, surface, collision)
  }
  let portrait: ((r: THREE.WebGLRenderer) => THREE.Texture) | null = null
  const game: Game = {
    player, bike, cam, collision, surface, material: world.material, police, marker, captions, music, hud, scenes, props, assets, need, tower: [tx, tz],
    crowd, crew, roads, input, phone: phoneUI, levelName, level, setNight, scene,
    prompt(a) {
      actEl.hidden = !a
      input.show('action', !!a)
      if (!a) return
      actEl.innerHTML = `<b>${input.touch ? a[2] : 'F'}</b>${a[0]}<small>${a[1]}</small>`
      input.label('action', a[2])
    },
    hold(k) {
      holdEl.hidden = k === null
      if (k !== null) holdEl.querySelector('i')!.style.width = `${Math.round(k * 100)}%`
    },
    flash() {
      flashEl.classList.add('on')
      requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove('on')))
    },
    ending: () => showEnding(),
    menu: () => void menu(true),
    portrait: () => (portrait ??= portraitTexture(shani, assets.ammi!))(renderer),
    light: (x, z, r) => world.paintLight(x, z, r, '255,214,150', 0.55),
  }
  const story = new Story(game, [...MISSIONS, ...MISSIONS2])
  police.onCaught = () => {
    if (story.mission) return story.fail(['Pakde gaye!', 'Busted! Back to the checkpoint.'])
    // free roam: let off with a warning
    police.clear()
    hud.show('Pakde gaye!', 'Caught! Let off with a warning this time.', 'bad')
  }
  police.onTouch = () => story.fail(['Police se takra gaye!', 'You ran into the police!'])
  crew.onCaught = () => story.fail(['Pakde gaye!', 'They caught you! Back to the checkpoint.'])

  // the living city (plan section 4): traffic, street people and vendors, snatchers, street sounds
  const traffic = new Traffic(world.material, roads)
  const people = new People(roads, world.stalls, collision, surface)
  const snatch = new Snatch(world.material, roads, people)
  people.addAssets(crowd)
  traffic.addRiders(crowd)
  snatch.setRider(crowd[2])
  scene.add(traffic.group, people.group, snatch.group)
  // compile the new shaders now (instanced vehicles, street people) rather than stalling when they first appear
  await renderer.compileAsync(scene, camera)
  const street = new StreetSounds()
  void street.load()
  const bubble = new Bubble()
  const walkers: { x: number; z: number; r: number }[] = []
  const sources: Source[] = []
  let slow = 0 // seconds of slow motion left (the snatch)
  let knock = 0 // between bumps into traffic or people
  let chasing = false
  traffic.onHorn = (x, z, bus) => street.horn(x, z, bus)
  // street voices get quieter with distance from Shani
  const near = (p: { x: number; z: number }, full: number) => 1.15 * Math.min(1, full / Math.max(1, Math.hypot(p.x - player.x, p.z - player.z)))
  people.onCall = (p, line) => {
    const v = speak(line[0], false, near(p, 3))
    bubble.say(line, p.avatar.root, v ? Math.max(2800, v.duration * 1000 + 300) : 2800) // up while the call lasts
  }
  people.onHit = () => {
    if (knock > 0) return
    knock = 1.5
    thud()
    cam.shake = 0.4
    bike.vx *= 0.5
    bike.vz *= 0.5
    // the police model loads the first time it's needed
    void need(['police']).then(() => police.setHeat(Math.min(3, police.heat + 1)))
  }
  snatch.onSnatch = (v) => {
    slow = 0.3
    cam.shake = 0.6
    whoosh()
    const s = shout(v.female, Math.max(0.4, near(v, 10)))
    bubble.say(['Chor! Chor! Mera phone!', 'Thief! My phone!'], v.avatar.root, s ? Math.max(3500, s.duration * 1000 + 300) : 3500)
    hud.objective(['Chor ka peecha karo! Bike se 3 takkar maaro', 'Chase the thief! Bump his bike 3 times'])
    chasing = true
  }
  snatch.onBump = (n) => {
    thud()
    cam.shake = 0.45
    if (n < 3) hud.objective([`Chor ka peecha karo! Takkar ${n}/3`, `Chase the thief! Bump ${n} of 3`])
  }
  snatch.onReturn = () => {
    const s = story.save
    s.izzat++
    s.money += 500
    writeSave(s)
    hud.wallet(s.money, s.izzat)
    sting('pass')
    hud.show('Phone wapas! Izzat +1 · Rs 500', 'Phone returned! Izzat +1, Rs 500', 'good')
  }
  snatch.onEscape = () => hud.show('Chor bhaag gaya', 'The thief got away', 'bad')
  hud.wallet(story.save.money, story.save.izzat)

  // start on the footpath by Empress Market, facing the clock tower, the bike parked beside
  const sx = tx - 55.6, sz = tz + 62.8
  const face = Math.atan2(tx - sx, tz - sz)
  player.reset(sx, sz, face, false, surface, collision)
  cam.yaw = face

  const hud2 = document.createElement('div')
  hud2.id = 'hud'
  hud2.innerHTML = `
    <p class="prompt" hidden></p>
    <p class="speed" hidden></p>
    ${input.touch ? '' : '<p class="keys">WASD chalo · Shift bhaago · E bike · Space brake · drag: dekho · Esc menu<small>WASD walk · Shift run · E bike · Space brake · drag to look · Esc menu</small></p>'}`
  document.body.append(hud2)
  const prompt = hud2.querySelector<HTMLElement>('.prompt')!
  const speedo = hud2.querySelector<HTMLElement>('.speed')!
  const keys = hud2.querySelector<HTMLElement>('.keys')
  setTimeout(() => keys?.classList.add('fade'), 12000)

  // settings (from the menu), saved with the progress
  const settings = story.save.settings
  function applySettings() {
    setVolume(settings.music, settings.sfx)
    document.body.classList.toggle('no-en', !settings.english)
    const q = effective(settings)
    if (q === quality) return
    quality = q
    applyQuality()
    syncMsaa()
  }
  applySettings()

  // MSAA is fixed when a WebGL context is made, so on a computer a quality switch hands over to a new canvas and
  // renderer, which upload the scene again (about a second, while the settings are open).
  let msaaOn = msaa()
  let swapping: Promise<void> | null = null
  function syncMsaa() {
    if (swapping || msaaOn === msaa()) return
    swapping = swapRenderer().finally(() => {
      swapping = null
      syncMsaa() // switched again meanwhile
    })
  }
  async function swapRenderer() {
    const old = renderer
    const el = old.domElement.cloneNode(false) as HTMLCanvasElement
    msaaOn = msaa()
    renderer = new THREE.WebGLRenderer({ canvas: el, antialias: msaaOn, powerPreference: 'high-performance' })
    renderer.toneMapping = old.toneMapping
    renderer.toneMappingExposure = old.toneMappingExposure
    old.setAnimationLoop(null)
    old.domElement.replaceWith(el)
    old.dispose()
    old.forceContextLoss()
    applyQuality()
    input.bind(el)
    await renderer.compileAsync(scene, camera)
    renderer.setAnimationLoop(loop)
  }

  // chapter select: open from the start (plan section 1), and from the menu button
  let paused = true
  async function menu(first: boolean): Promise<void> {
    paused = true
    const s = story.save
    const items: MenuItem[] = []
    if (story.mission) items.push({ id: 'restart', label: ['Checkpoint se dobara', 'Restart from the checkpoint'] }, { id: 'quit', label: ['Mission chhodo', 'Quit the mission'] })
    else if (s.at) items.push({ id: 'continue', label: ['Jaari rakho', 'Continue'] })
    story.list.forEach((m, i) => items.push({ id: m.id, label: [`${i + 1}. ${m.name[0]}`, `Mission ${i + 1}: ${m.name[1]}`], done: s.done.includes(m.id) }))
    if (first) items.push({ id: 'roam', label: ['Saddar mein ghoomo', 'Free roam'] })
    items.push({ id: 'controls', label: ['Controls', input.touch ? 'Stick and buttons' : 'Keyboard and mouse'] })
    items.push({ id: 'settings', label: ['Settings', 'Sound, quality, subtitles'] })
    const id = await openMenu(first ? ['Kahani chuno', 'Choose a chapter'] : ['Menu', 'Pause'], items, !first)
    if (id === 'controls') {
      await openControls(input.touch)
      return menu(first)
    }
    if (id === 'settings') {
      await openSettings(settings, () => quality, () => {
        applySettings()
        writeSave(story.save)
      })
      return menu(first)
    }
    paused = false
    if (id === 'continue' && s.at) story.start(s.at.m, s.at.step, s.at.pose)
    else if (id === 'restart') story.restart()
    else if (id === 'quit' || id === 'roam') story.quit()
    else if (id !== 'close') story.start(id)
  }
  hud.menu.addEventListener('click', () => menu(false))
  // Esc opens the menu too, as the ☰ button does (menus close on Esc themselves, and in a story scene it skips)
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || paused || document.body.classList.contains('cinema') || document.querySelector('#menu, #ending')) return
    e.stopPropagation() // or the menu, open by now, would take this same key press as its own Esc and close
    void menu(false)
  }, { capture: true })

  // the title (index.html) shows while Saddar loads; now "Tap to start", which also turns the sound on
  // (audio.ts starts it on the first tap or key), then chapter select
  const start = titleEl.querySelector<HTMLButtonElement>('.start')!
  start.hidden = false
  titleEl.classList.add('ready')
  const go = (e: Event) => {
    if (e instanceof KeyboardEvent) {
      if (e.code !== 'Enter' && e.code !== 'Space') return
      e.preventDefault() // or the same key press would also press the menu's first button (chapter 1)
    }
    removeEventListener('keydown', go)
    titleEl.remove()
    document.body.classList.remove('cinema')
    void menu(true)
  }
  titleEl.addEventListener('click', go, { once: true })
  addEventListener('keydown', go)
  setTimeout(() => void prefetch(), 1500)

  const timer = new THREE.Timer()
  timer.connect(document)
  const target = new THREE.Vector3()
  if (debug) {
    Object.assign(window, {
      jhapta: {
        get renderer() {
          return renderer
        },
        camera, world, player, bike, cam, input, cats, story, police, crew, music, scenes, traffic, people, snatch, roads, game,
        level: (n: Level) => level(n),
        keamari: () => keamari,
        teleport(x: number, z: number) {
          if (player.riding) bike.place(x, z, bike.heading, surface.height(x, z))
          else player.place(x, z, player.heading, surface)
        },
        heat: (n: number) => police.setHeat(n),
        night: (on: boolean) => setNight(on),
        mission: (id: string, step = 0) => story.start(id, step),
        quality: () => ({ quality, setting: settings.quality, pixelRatio: renderer.getPixelRatio(), msaa: renderer.getContextAttributes()?.antialias }),
        setQuality(q: Settings['quality']) {
          settings.quality = q
          applySettings()
        },
        rooms: (v: number) => (worldRooms.value = v),
        assets,
      },
    })
  }

  const loop = () => {
    timer.update()
    let dt = Math.min(timer.getDelta(), 1 / 20)
    const t = timer.getElapsed()
    worldTime.value = t
    knock -= dt
    if (slow > 0) {
      slow -= dt
      dt *= 0.3
    }
    input.update()
    const inCity = scenes.inCity // a story scene set in the open world: the city keeps drawing, Shani is an actor
    player.avatar.root.visible = bike.root.visible = !inCity
    if (scenes.playing) {
      engine.stop()
      if (inCity) {
        world.update(camera.position)
        sky.position.copy(camera.position)
        skyline.position.set(camera.position.x, 0, camera.position.z)
      }
      street.update(dt, camera, player.x, player.z, sources, false)
      scenes.update(dt)
      renderer.render(scenes.active!, camera)
      input.endFrame()
      showStats()
      return
    }
    if (!paused) {
      player.update(dt, input, cam.yaw, collision, surface)
      // a hard hit on a wall or a thing: the bike was knocked back, the camera jolts
      if (player.riding && bike.impact > 2.5) {
        cam.shake = Math.max(cam.shake, Math.min(0.7, bike.impact * 0.07))
        thud()
      }
      const city = levelName === 'saddar'
      // traffic and people in the way
      const bx = bike.x, bz = bike.z
      const hit = !city ? -1 : traffic.collide(player.riding ? bike : player, player.riding ? 0.75 : 0.35)
      if (hit >= 0 && player.riding && Math.abs(bike.speed) > 2 && knock <= 0) {
        knock = 0.6
        // bounce off the vehicle: away along the push it gave, and slower
        const px = bike.x - bx, pz = bike.z - bz, pl = Math.hypot(px, pz)
        const vn = pl > 1e-5 ? (bike.vx * px + bike.vz * pz) / pl : 0
        if (vn < 0) {
          bike.vx -= (px / pl) * vn * 1.35
          bike.vz -= (pz / pl) * vn * 1.35
          bike.knock(-vn)
        }
        bike.vx *= 0.6
        bike.vz *= 0.6
        bike.bump = 1
        cam.shake = 0.45
        thud()
      }
      if (!player.riding && city) people.push(player.x, player.z, 0.35)
      const pr = { x: player.x, z: player.z, speed: player.riding ? bike.speed : player.speed, heading: player.riding ? bike.heading : player.heading }
      if (city) {
        traffic.update(dt, { x: player.x, z: player.z, r: player.riding ? 0.8 : 0.4 }, people.obstacles(walkers), camera, collision, surface)
        people.update(dt, pr, camera, player.riding)
        snatch.update(dt, { ...pr, riding: player.riding }, !story.mission && !scenes.playing, collision, surface)
      }
      if (chasing && !snatch.busy) {
        chasing = false
        if (!story.mission) hud.objective(null)
      }
      const vx = player.riding ? bike.vx : player.vx, vz = player.riding ? bike.vz : player.vz
      police.update(dt, t, { x: player.x, z: player.z, speed: player.speed, vx, vz }, collision, surface)
      crew.update(dt, t, { x: player.x, z: player.z, speed: player.speed, vx, vz }, collision, surface)
      if (player.riding) {
        police.push(bike.x, bike.z)
        crew.push(bike.x, bike.z)
      }
      story.update(dt)
    }
    if (levelName === 'saddar') cats.update(dt, player.x, player.z, player.speed)
    marker.update(t)
    target.set(player.x, player.y, player.z)
    cam.update(dt, target, player.heading, player.riding ? bike.speed : player.speed, player.riding, input.look, performance.now() - input.lastLook)

    if (player.state === 'ride') engine.start()
    else if (player.state === 'walk') engine.stop()
    engine.update(bike.rpm, bike.throttle)
    street.update(dt, camera, player.x, player.z, levelName === 'saddar' ? traffic.sources(sources) : [], !paused)
    bubble.update(camera)

    // HUD
    const near = player.nearBike()
    prompt.hidden = !near && player.state !== 'ride'
    if (near) prompt.innerHTML = `${input.touch ? 'Bike' : 'E'} · Bike par baitho <small>Get on the bike</small>`
    else if (player.state === 'ride') prompt.innerHTML = Math.abs(bike.speed) < 4 ? `${input.touch ? 'Bike' : 'E'} · Utro <small>Get off</small>` : ''
    prompt.hidden ||= prompt.innerHTML === ''
    speedo.hidden = player.state !== 'ride'
    if (!speedo.hidden) speedo.textContent = `${Math.round(Math.abs(bike.speed) * 3.6)} km/h`
    input.label('run', player.riding ? 'Brake' : 'Run')
    ;(levelName === 'saddar' ? minimap : minimapK!).draw(player.x, player.z, cam.yaw, player.heading, player.riding ? 220 + Math.abs(bike.speed) * 6 : 160, player.riding ? null : [bike.x, bike.z], marker.visible ? [marker.x, marker.z] : snatch.phase === 'flee' ? [snatch.x, snatch.z] : null)

    world.update(camera.position)
    sky.position.copy(camera.position)
    skyline.position.set(camera.position.x, 0, camera.position.z)
    renderer.render(scene, camera)
    input.endFrame()
    showStats()
  }
  renderer.setAnimationLoop(loop)
}
