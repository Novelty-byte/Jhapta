import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import './style.css'
import { AFTERNOON, applyAtmosphere, createSky, patchFog } from './world/atmosphere'
import { createSkyline } from './world/skyline'
import { createSaddar, type World } from './world/world'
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
import { Story, type Game, type Need } from './missions/runner'
import { MISSIONS } from './missions/story'

// Shani walks and rides around Saddar; missions, story scenes, police chases and music (phase 3).
// ?view=top (from above) or ?view=street (eye level at Empress Market) fly a free camera instead; ?debug=1 shows fps.
const params = new URLSearchParams(location.search)
const view = params.get('view')
const phone = matchMedia('(pointer: coarse)').matches

patchFog()
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1 : 1.5))
renderer.setSize(window.innerWidth, window.innerHeight, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping

const scene = new THREE.Scene()
const atmo = AFTERNOON
applyAtmosphere(scene, renderer, atmo)
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, 1000)
const sky = createSky(atmo, 950)
const skyline = createSkyline(atmo.horizon)
scene.add(sky, skyline)

const engine = new EngineSound()
let world: World
let shani: CharacterAsset
try {
  ;[world, shani] = await Promise.all([
    createSaddar(renderer, atmo, { textureSize: phone ? 256 : 512, lightPpm: 0.8 }),
    loadCharacter('/characters/shani.glb'),
    engine.load(),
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
if (view === 'top' || view === 'street') {
  // free camera for checking the map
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
  const { collision, surface } = world
  const input = new Input(canvas)
  const bike = new Bike(world.material)
  const avatar = new Avatar(shani)
  const player = new Player(avatar, bike, scene)
  const cats = new Cats(world.map, collision, surface)
  scene.add(cats.group)
  const cam = new FollowCam(camera, collision)
  const minimap = new Minimap(world.map, world.tower)

  // missions: music, captions, HUD, the marker, police, story scenes; people load when a mission needs them
  const music = new Music()
  const captions = new Captions(music)
  const hud = new Hud()
  const marker = new Marker()
  const police = new Police(world.material)
  const props = new THREE.Group()
  scene.add(marker.group, police.group, props)
  const scenes = new ScenePlayer(camera, captions)
  const assets: Game['assets'] = { shani }
  const urls: Record<Need, string> = { police: '/characters/police.glb', seth: '/characters/seth.glb', abbu: '/characters/abbu.glb' }
  async function need(names: Need[]) {
    const missing = names.filter((n) => !assets[n])
    if (!missing.length) return
    showStatus('Load ho raha hai… <small>(Loading…)</small>')
    try {
      const got = await Promise.all(missing.map((n) => loadCharacter(urls[n])))
      missing.forEach((n, i) => (assets[n] = got[i]))
      police.asset = assets.police ?? null
      hideStatus()
    } catch (err) {
      loadFailed(err)
      throw err
    }
  }
  const game: Game = { player, bike, cam, collision, surface, material: world.material, police, marker, captions, music, hud, scenes, props, assets, need, tower: [tx, tz] }
  const story = new Story(game, MISSIONS)
  police.onCaught = () => story.fail(['Pakde gaye!', 'Busted! Back to the checkpoint.'])
  police.onTouch = () => story.fail(['Police se takra gaye!', 'You ran into the police!'])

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
    ${input.touch ? '' : '<p class="keys">WASD chalo · Shift bhaago · E bike · Space brake · drag: dekho<small>WASD walk · Shift run · E bike · Space brake · drag to look</small></p>'}`
  document.body.append(hud2)
  const prompt = hud2.querySelector<HTMLElement>('.prompt')!
  const speedo = hud2.querySelector<HTMLElement>('.speed')!
  const keys = hud2.querySelector<HTMLElement>('.keys')
  setTimeout(() => keys?.classList.add('fade'), 12000)

  // chapter select: open from the start (plan section 1), and from the menu button
  let paused = true
  async function menu(first: boolean) {
    paused = true
    const s = story.save
    const items: MenuItem[] = []
    if (story.mission) items.push({ id: 'restart', label: ['Checkpoint se dobara', 'Restart from the checkpoint'] }, { id: 'quit', label: ['Mission chhodo', 'Quit the mission'] })
    else if (s.at) items.push({ id: 'continue', label: ['Jaari rakho', 'Continue'] })
    MISSIONS.forEach((m, i) => items.push({ id: m.id, label: [`${i + 1}. ${m.name[0]}`, `Mission ${i + 1}: ${m.name[1]}`], done: s.done.includes(m.id) }))
    if (first) items.push({ id: 'roam', label: ['Saddar mein ghoomo', 'Free roam'] })
    const id = await openMenu(first ? ['Kahani chuno', 'Choose a chapter'] : ['Menu', 'Pause'], items, !first)
    paused = false
    if (id === 'continue' && s.at) story.start(s.at.m, s.at.step, s.at.pose)
    else if (id === 'restart') story.restart()
    else if (id === 'quit' || id === 'roam') story.quit()
    else if (id !== 'close') story.start(id)
  }
  hud.menu.addEventListener('click', () => menu(false))
  menu(true)

  const timer = new THREE.Timer()
  timer.connect(document)
  const target = new THREE.Vector3()
  if (debug) {
    Object.assign(window, {
      jhapta: {
        camera, world, player, bike, cam, input, cats, story, police, music, scenes,
        teleport(x: number, z: number) {
          if (player.riding) bike.place(x, z, bike.heading, surface.height(x, z))
          else player.place(x, z, player.heading, surface)
        },
        heat: (n: number) => police.setHeat(n),
        mission: (id: string, step = 0) => story.start(id, step),
      },
    })
  }

  renderer.setAnimationLoop(() => {
    timer.update()
    const dt = Math.min(timer.getDelta(), 1 / 20)
    const t = timer.getElapsed()
    input.update()
    if (scenes.playing) {
      engine.stop()
      scenes.update(dt)
      renderer.render(scenes.active!, camera)
      input.endFrame()
      showStats()
      return
    }
    if (!paused) {
      player.update(dt, input, cam.yaw, collision, surface)
      const vx = player.riding ? bike.vx : player.vx, vz = player.riding ? bike.vz : player.vz
      police.update(dt, t, { x: player.x, z: player.z, speed: player.speed, vx, vz }, collision, surface)
      if (player.riding) police.push(bike.x, bike.z)
      story.update(dt)
    }
    cats.update(dt, player.x, player.z, player.speed)
    marker.update(t)
    target.set(player.x, player.y, player.z)
    cam.update(dt, target, player.heading, player.riding ? bike.speed : player.speed, player.riding, input.look, performance.now() - input.lastLook)

    if (player.state === 'ride') engine.start()
    else if (player.state === 'walk') engine.stop()
    engine.update(bike.rpm, bike.throttle)

    // HUD
    const near = player.nearBike()
    prompt.hidden = !near && player.state !== 'ride'
    if (near) prompt.innerHTML = `${input.touch ? 'Bike' : 'E'} · Bike par baitho <small>Get on the bike</small>`
    else if (player.state === 'ride') prompt.innerHTML = Math.abs(bike.speed) < 4 ? `${input.touch ? 'Bike' : 'E'} · Utro <small>Get off</small>` : ''
    prompt.hidden ||= prompt.innerHTML === ''
    speedo.hidden = player.state !== 'ride'
    if (!speedo.hidden) speedo.textContent = `${Math.round(Math.abs(bike.speed) * 3.6)} km/h`
    input.label('run', player.riding ? 'Brake' : 'Run')
    minimap.draw(player.x, player.z, cam.yaw, player.heading, player.riding ? 220 + Math.abs(bike.speed) * 6 : 160, player.riding ? null : [bike.x, bike.z], marker.visible ? [marker.x, marker.z] : null)

    world.update(camera.position)
    sky.position.copy(camera.position)
    skyline.position.set(camera.position.x, 0, camera.position.z)
    renderer.render(scene, camera)
    input.endFrame()
    showStats()
  })
}
