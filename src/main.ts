import * as THREE from 'three'
import './style.css'

// Phase 0: blank scene. Warm haze colour, a ground plane and the camera at street height.
const HAZE = 0xc9a27e

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
renderer.setSize(window.innerWidth, window.innerHeight, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping

const scene = new THREE.Scene()
scene.background = new THREE.Color(HAZE)
scene.fog = new THREE.Fog(HAZE, 20, 400)

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 1500)
camera.position.set(0, 1.7, 8)
camera.lookAt(0, 1.2, -20)

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000),
  new THREE.MeshStandardMaterial({ color: 0x5a524a, roughness: 1 }),
)
ground.rotation.x = -Math.PI / 2
scene.add(ground)

scene.add(new THREE.HemisphereLight(0xffe2c0, 0x3a2e26, 1.2))
const sun = new THREE.DirectionalLight(0xffd2a0, 2.2)
sun.position.set(-60, 80, 30)
scene.add(sun)

const timer = new THREE.Timer()
timer.connect(document)

renderer.setAnimationLoop((time) => {
  timer.update(time)
  renderer.render(scene, camera)
})

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight, false)
})
