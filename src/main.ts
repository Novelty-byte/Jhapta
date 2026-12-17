import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import './style.css'
import { AFTERNOON, applyAtmosphere, createSky, patchFog } from './world/atmosphere'
import { createSkyline } from './world/skyline'
import { createSaddar, type World } from './world/world'

// Phase 1: Saddar to look at. MapControls stand in for the player until phase 2.
// ?view=top (from above, light haze) or ?view=street (eye level at Empress Market); ?debug=1 shows fps.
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

const status = document.querySelector<HTMLElement>('#status')!
let world: World
try {
  world = await createSaddar(renderer, atmo, { textureSize: phone ? 256 : 512, lightPpm: 0.8 })
} catch (err) {
  console.error('Saddar failed to load', err)
  status.innerHTML = 'Saddar load nahi hua. <small>(Saddar failed to load.)</small><button type="button">Dobara try karein <small>(Try again)</small></button>'
  status.classList.add('error')
  status.querySelector('button')!.addEventListener('click', () => location.reload())
  throw err
}
scene.add(world.group)
status.remove()

const controls = new MapControls(camera, renderer.domElement)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI / 2 - 0.02
controls.minDistance = 2
controls.maxDistance = 900
const [tx, tz] = world.tower ?? [0, 0]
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
} else if (view === 'street') {
  controls.target.set(tx - 54, 1.75, tz + 61)
  camera.position.set(tx - 55.6, 1.7, tz + 62.8)
} else {
  controls.target.set(tx, 8, tz)
  camera.position.set(tx - 120, 70, tz + 140)
}
controls.update()

let debug: HTMLElement | null = null
if (params.has('debug')) {
  debug = document.createElement('div')
  debug.id = 'debug'
  document.body.append(debug)
  Object.assign(window, { jhapta: { camera, controls, world } }) // for test scripts
}
let frames = 0
let last = performance.now()

renderer.setAnimationLoop(() => {
  controls.update()
  sky.position.copy(camera.position)
  skyline.position.set(camera.position.x, 0, camera.position.z)
  renderer.render(scene, camera)
  frames++
  const now = performance.now()
  if (debug && now - last > 500) {
    debug.textContent = `${Math.round((frames * 1000) / (now - last))} fps · ${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles / 1000)}k tris`
    frames = 0
    last = now
  }
})

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight, false)
})
