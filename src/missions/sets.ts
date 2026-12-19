import * as THREE from 'three'
import { URDU_FONT } from '../world/signs'
import { Avatar, type CharacterAsset } from '../actors/character'

// Small sets for the story scenes, built in code, each its own THREE.Scene with its own light:
// a hospital ward at night (scene 1), Shani's phone repair stall at night (scenes 1, 3 and 6), Seth's warehouse
// (scene 2), a police station room (scene 6). Floor at y = 0. All names on boards are fictional.
export type SetName = 'hospital' | 'stall' | 'godown' | 'station'

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(...repeat)
  t.anisotropy = 4
  return t
}
// Speckles and stains over a base colour.
function grime(g: CanvasRenderingContext2D, w: number, h: number, n: number, dark = 0.12, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,250,240'},${Math.random() * dark})`
    const s = Math.random() * size + 0.5
    g.fillRect(Math.random() * w, Math.random() * h, s, s)
  }
}
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o })
const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, ry = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(x, y + h / 2, z)
  mesh.rotation.y = ry
  parent.add(mesh)
  return mesh
}
const rod = (r: number, len: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, rz = 0, rx = 0) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), m)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, 0, rz)
  parent.add(mesh)
  return mesh
}
// A wall from (x0, z0) to (x1, z1), facing the inside of the room.
function wall(x0: number, z0: number, x1: number, z1: number, h: number, m: THREE.Material, parent: THREE.Object3D) {
  const len = Math.hypot(x1 - x0, z1 - z0)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, h), m)
  mesh.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2)
  mesh.rotation.y = Math.atan2(z1 - z0, -(x1 - x0)) + Math.PI
  parent.add(mesh)
  return mesh
}
function phoneMesh(screen: number) {
  const g = new THREE.Group()
  box(0.075, 0.008, 0.155, std({ color: 0x111214, roughness: 0.4 }), 0, 0, 0, g)
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.142), new THREE.MeshBasicMaterial({ color: screen }))
  s.rotation.x = -Math.PI / 2
  s.position.y = 0.0085
  g.add(s)
  return g
}
export { phoneMesh }

function hospital() {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x10141a)
  const tile = tex(256, 256, (g) => {
    g.fillStyle = '#b9b4a8'
    g.fillRect(0, 0, 256, 256)
    grime(g, 256, 256, 3000, 0.15)
    g.strokeStyle = 'rgba(60,55,50,0.35)'
    g.lineWidth = 2
    g.strokeRect(0, 0, 256, 256)
  }, [8, 8])
  const paint = tex(64, 512, (g) => {
    g.fillStyle = '#d8d6c9'
    g.fillRect(0, 0, 64, 512)
    g.fillStyle = '#86ab98'
    g.fillRect(0, 300, 64, 212)
    g.fillStyle = '#5d7d6c'
    g.fillRect(0, 296, 64, 6)
    const gr = g.createLinearGradient(0, 420, 0, 512)
    gr.addColorStop(0, 'rgba(40,30,20,0)')
    gr.addColorStop(1, 'rgba(40,30,20,0.3)')
    g.fillStyle = gr
    g.fillRect(0, 420, 64, 92)
    grime(g, 64, 512, 600, 0.08)
  }, [6, 1])
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), std({ map: tile, roughness: 0.35 }))
  s.add(floor)
  const wm = std({ map: paint })
  wall(-3, -2.2, 3, -2.2, 3, wm, s)
  wall(-3, 3, -3, -2.2, 3, wm, s)
  wall(3, -2.2, 3, 3, 3, wm, s)
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(Math.PI / 2), std({ color: 0xcfccc0 }))
  ceil.position.y = 3
  s.add(ceil)

  // bed: frame, mattress, pillow, a sheet draped over the legs
  const steel = std({ color: 0xc9ccce, metalness: 0.6, roughness: 0.35 })
  const bed = new THREE.Group()
  s.add(bed)
  box(0.95, 0.06, 2.1, steel, 0, 0.42, 0.05, bed)
  for (const x of [-0.44, 0.44]) for (const z of [-0.98, 1.08]) rod(0.022, 0.45, steel, x, 0.22, z, bed)
  box(0.98, 0.7, 0.04, steel, 0, 0.42, -1.02, bed)
  box(0.98, 0.35, 0.04, steel, 0, 0.42, 1.12, bed)
  for (const x of [-0.49, 0.49]) rod(0.015, 1.1, steel, x, 0.78, 0.15, bed, 0, Math.PI / 2)
  box(0.9, 0.14, 2.0, std({ color: 0xd9dcd8, roughness: 0.9 }), 0, 0.48, 0.05, bed)
  const pillow = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), std({ color: 0xeceeea, roughness: 0.95 }))
  pillow.scale.set(0.3, 0.08, 0.2)
  pillow.position.set(0, 0.68, -0.8)
  bed.add(pillow)
  // the sheet covers him from the waist down: flat over the body, falling to the mattress, hanging over its
  // edges, tented over his feet
  const sheetG = new THREE.PlaneGeometry(1.2, 1.28, 30, 20).rotateX(-Math.PI / 2)
  const p = sheetG.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i) + 0.48 // bed coordinates
    const ax = Math.abs(x)
    const feet = 0.09 * Math.max(0, 1 - Math.abs(z - 0.9) / 0.16)
    let y: number
    if (ax < 0.27) y = 0.93 - ax * ax * 0.7 + feet
    else if (ax < 0.46) {
      const k = (ax - 0.27) / 0.19
      y = 0.88 + feet - (0.88 + feet - 0.655) * k * k * (3 - 2 * k)
    } else y = 0.655 - (ax - 0.46) * 1.4
    p.setY(i, y + Math.sin(z * 9 + x * 4) * 0.005)
  }
  sheetG.computeVertexNormals()
  const sheet = new THREE.Mesh(sheetG, std({ color: 0xa9c4c9, roughness: 0.95, side: THREE.DoubleSide }))
  sheet.position.z = 0.48
  bed.add(sheet)

  // drip stand and bag, heart monitor with a green trace, curtain on a rail, tube light
  rod(0.012, 1.9, steel, -0.75, 0.95, -0.85, s)
  rod(0.006, 0.3, steel, -0.75, 1.9, -0.85, s, Math.PI / 2)
  const drip = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), std({ color: 0xe8f0ee, transparent: true, opacity: 0.6, roughness: 0.2 }))
  drip.scale.set(0.07, 0.11, 0.03)
  drip.position.set(-0.75, 1.72, -0.85)
  s.add(drip)
  const trace = tex(256, 128, (g) => {
    g.fillStyle = '#04130c'
    g.fillRect(0, 0, 256, 128)
    g.strokeStyle = '#3cff8a'
    g.lineWidth = 3
    g.beginPath()
    for (let x = 0; x < 256; x++) {
      const k = x % 85
      const y = 70 - (k > 30 && k < 36 ? (k - 30) * 10 : k >= 36 && k < 41 ? (41 - k) * 12 - 20 : 0)
      if (x) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.stroke()
    g.fillStyle = '#3cff8a'
    g.font = 'bold 22px monospace'
    g.fillText('72', 200, 30)
  })
  rod(0.02, 1.1, steel, 0.95, 0.55, -1.05, s)
  box(0.36, 0.26, 0.2, std({ color: 0x2c2f31, roughness: 0.5 }), 0.95, 1.1, -1.05, s)
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: trace }))
  screen.position.set(0.95, 1.23, -0.949)
  s.add(screen)
  const curtainG = new THREE.PlaneGeometry(2.6, 2.3, 60, 1)
  const cp = curtainG.attributes.position
  for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 14) * 0.05)
  curtainG.computeVertexNormals()
  const curtain = new THREE.Mesh(curtainG, std({ color: 0x7f9fa8, side: THREE.DoubleSide, roughness: 1 }))
  curtain.position.set(-1.6, 1.35, 0.6)
  curtain.rotation.y = Math.PI / 2
  s.add(curtain)
  rod(0.015, 3, steel, -1.6, 2.52, 0.6, s, 0, Math.PI / 2)
  box(1.2, 0.05, 0.12, new THREE.MeshBasicMaterial({ color: 0xf2fbff }), 0.1, 2.93, -0.2, s)
  const tube = new THREE.PointLight(0xdcefff, 9, 0, 2)
  tube.position.set(0.1, 2.75, -0.2)
  s.add(tube, new THREE.HemisphereLight(0x9fb4c4, 0x3a3630, 0.7))
  return s
}

function stall() {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x0b0d14)
  s.fog = new THREE.FogExp2(0x0b0d14, 1 / 14) // exponential: the game's haze shader (patchFog) reads fogDensity
  const concrete = tex(256, 256, (g) => {
    g.fillStyle = '#6d675d'
    g.fillRect(0, 0, 256, 256)
    grime(g, 256, 256, 5000, 0.2, 3)
    g.strokeStyle = 'rgba(20,18,15,0.4)'
    g.strokeRect(0, 0, 256, 256)
  }, [10, 10])
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), std({ map: concrete }))
  s.add(ground)
  const road = new THREE.Mesh(new THREE.PlaneGeometry(40, 10).rotateX(-Math.PI / 2), std({ color: 0x2a2928, roughness: 0.7 }))
  road.position.set(0, 0.005, 9)
  s.add(road)
  const shutter = tex(256, 256, (g) => {
    for (let y = 0; y < 256; y += 8) {
      g.fillStyle = y % 16 ? '#5b5248' : '#6e6458'
      g.fillRect(0, y, 256, 8)
    }
    grime(g, 256, 256, 4000, 0.25, 3)
    g.fillStyle = 'rgba(120,60,30,0.25)'
    for (let i = 0; i < 30; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 20, 2 + Math.random() * 30)
  })
  const sm = std({ map: shutter, metalness: 0.4, roughness: 0.7 })
  // closed shutters of the neighbouring shops, a wall above
  for (const x of [-3.4, 3.4]) box(2.6, 3.2, 0.1, sm, x, 0, -1.3, s)
  box(10, 2.2, 0.3, std({ color: 0x5d5347 }), 0, 3.2, -1.35, s)
  box(2.2, 3.2, 0.1, std({ color: 0x3c352e }), 0, 0, -1.4, s)

  // the stall: wooden counter with a glass case of phones, shelves of boxes behind, a board, a canopy
  const wood = std({ color: 0x6a4a30, roughness: 0.75 })
  box(1.8, 0.95, 0.6, wood, 0, 0, 0, s)
  box(1.7, 0.22, 0.5, std({ color: 0xbfd8dc, transparent: true, opacity: 0.25, roughness: 0.05 }), 0, 0.95, 0, s)
  const screens = [0x6aa8ff, 0xffffff, 0x9ff0c0, 0x223344, 0xffd38a, 0x88aaff]
  for (let i = 0; i < 6; i++) {
    const ph = phoneMesh(screens[i])
    ph.position.set(-0.65 + i * 0.26, 0.97, (i % 2) * 0.12 - 0.06)
    ph.rotation.y = (Math.random() - 0.5) * 0.4
    s.add(ph)
  }
  // tools on the counter top: a mat, a screwdriver set, a soldering iron
  box(0.4, 0.004, 0.3, std({ color: 0x1f5a4a }), 0.55, 1.17, 0.05, s)
  rod(0.008, 0.22, std({ color: 0xd04020 }), 0.5, 1.185, 0.05, s, Math.PI / 2, 0.3)
  for (let r = 0; r < 3; r++) {
    box(1.9, 0.03, 0.35, wood, 0, 1.0 + r * 0.42, -1.05, s)
    for (let i = 0; i < 7; i++) {
      const c = [0xd9d2c4, 0x3b3f45, 0xc8a26b, 0xe8e6e0][(i + r) % 4]
      box(0.16, 0.12 + ((i * 7 + r) % 3) * 0.04, 0.22, std({ color: c, roughness: 0.6 }), -0.8 + i * 0.26, 1.03 + r * 0.42, -1.05, s)
    }
  }
  const board = tex(1024, 256, (g) => {
    g.fillStyle = '#123a5e'
    g.fillRect(0, 0, 1024, 256)
    g.strokeStyle = '#e9c46a'
    g.lineWidth = 8
    g.strokeRect(10, 10, 1004, 236)
    g.fillStyle = '#f5ecd2'
    g.textAlign = 'center'
    g.font = `700 92px ${URDU_FONT}, serif`
    g.fillText('شانی موبائل سروس', 512, 140)
    g.font = '700 40px system-ui, sans-serif'
    g.fillStyle = '#e9c46a'
    g.fillText('SHANI MOBILE REPAIRING', 512, 222)
    grime(g, 1024, 256, 3000, 0.15, 3)
  })
  box(2.0, 0.5, 0.05, std({ map: board, roughness: 0.6 }), 0, 2.3, -0.2, s)
  const canopy = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), std({ color: 0x8a2f24, side: THREE.DoubleSide, roughness: 1 }))
  canopy.position.set(0, 2.95, 0.3)
  canopy.rotation.x = -Math.PI / 2 + 0.25
  s.add(canopy)
  // stool for the customer
  box(0.34, 0.04, 0.34, wood, 0, 0.5, 0.95, s)
  for (const x of [-0.13, 0.13]) for (const z of [0.82, 1.08]) rod(0.018, 0.5, wood, x, 0.25, z, s)

  // light: a tube light under the board (cool), a warm street lamp far off, glows down the road
  box(1.1, 0.04, 0.05, new THREE.MeshBasicMaterial({ color: 0xf0fbff }), 0, 2.08, 0.05, s)
  const tube = new THREE.PointLight(0xe2f2ff, 16, 0, 2)
  tube.position.set(0, 2.0, 0.4)
  const glass = new THREE.PointLight(0xcfe0ff, 2.5, 0, 2) // the lit display case, on the faces from below
  glass.position.set(0.1, 1.3, 0.35)
  const lamp = new THREE.PointLight(0xffa040, 40, 0, 2)
  lamp.position.set(-6, 5, 7)
  s.add(tube, glass, lamp, new THREE.HemisphereLight(0x29324a, 0x1a1510, 0.9))
  const glow = tex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,200,120,1)')
    r.addColorStop(1, 'rgba(255,160,60,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: i % 3 ? 0xffb060 : 0xffe0b0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    sp.position.set(-14 + i * 4.2 + Math.random(), 4 + Math.random() * 1.5, 10 + Math.random() * 6)
    sp.scale.setScalar(1.2 + Math.random())
    s.add(sp)
  }
  // scene 3: Seth's batch of phones on the counter, one of them lit (its lock screen set by scene 3)
  const batch = new THREE.Group()
  batch.name = 'batch'
  batch.visible = false
  const dark = [0x111214, 0x1a1c20, 0x0d0e10]
  for (let i = 0; i < 9; i++) {
    const ph = phoneMesh(dark[i % 3])
    ph.position.set(-0.62 + (i % 5) * 0.14 + (Math.random() - 0.5) * 0.02, 1.175 + Math.floor(i / 5) * 0.009, 0.0 + Math.floor(i / 5) * 0.17 + (Math.random() - 0.5) * 0.04)
    ph.rotation.y = (Math.random() - 0.5) * 0.5
    batch.add(ph)
  }
  const lock = phoneMesh(0xffffff)
  lock.name = 'lock'
  lock.position.set(-0.12, 1.18, 0.1)
  lock.rotation.y = Math.PI + 0.12
  batch.add(lock)
  s.add(batch)
  return s
}

// The lock-screen photo on one of the stolen phones (scene 3): Shani and Ammi smiling, rendered into a texture
// with the time over it, like a phone's lock screen. Returns the drawing: call it with a renderer to draw the
// photo (again, after a quality switch gives the game a new renderer).
export function portraitTexture(shani: CharacterAsset, ammi: CharacterAsset) {
  const rt = new THREE.WebGLRenderTarget(256, 512, { samples: 4 })
  rt.texture.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Scene()
  s.background = tex(64, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, '#f2a66a')
    gr.addColorStop(0.55, '#f7d39a')
    gr.addColorStop(0.62, '#6f9fb4')
    gr.addColorStop(1, '#3d6e86')
    g.fillStyle = gr
    g.fillRect(0, 0, 64, 256)
  })
  const a = new Avatar(shani, 1.74), b = new Avatar(ammi, 1.6)
  a.root.position.set(-0.15, 0, 0)
  b.root.position.set(0.14, 0, 0.07)
  a.root.rotation.y = 0.25
  b.root.rotation.y = -0.25
  a.expression('smile')
  b.expression('smile')
  s.add(a.root, b.root, new THREE.HemisphereLight(0xfff1dc, 0x6b5a48, 2.2))
  const sun = new THREE.DirectionalLight(0xffd2a0, 2.2)
  sun.position.set(-1, 2, 3)
  s.add(sun)
  a.update(0.5)
  b.update(0.5)
  const cam = new THREE.PerspectiveCamera(32, 0.5, 0.1, 20)
  cam.position.set(0, 1.47, 1.7)
  cam.lookAt(0, 1.44, 0)
  // the time and date over the photo
  const clock = tex(256, 512, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.95)'
    g.textAlign = 'center'
    g.font = '300 76px system-ui, sans-serif'
    g.fillText('11:52', 128, 110)
    g.font = '500 20px system-ui, sans-serif'
    g.fillText('Jumeraat, 18 December', 128, 142)
    g.font = '600 18px system-ui, sans-serif'
    g.fillText('⌃  Unlock karne ke liye swipe karein', 128, 488)
  })
  const over = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), new THREE.MeshBasicMaterial({ map: clock, transparent: true, depthTest: false }))
  over.renderOrder = 9
  over.position.set(0, 1.42, 1.0)
  over.scale.setScalar(2 * 0.55 * Math.tan((32 * Math.PI) / 360) / 2)
  s.add(over)
  return (renderer: THREE.WebGLRenderer) => {
    renderer.setRenderTarget(rt)
    renderer.render(s, cam)
    renderer.setRenderTarget(null)
    return rt.texture
  }
}

function godown() {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x0e0b09)
  const brick = tex(512, 512, (g) => {
    g.fillStyle = '#4b4038'
    g.fillRect(0, 0, 512, 512)
    for (let row = 0; row < 16; row++)
      for (let col = 0; col < 8; col++) {
        const x = col * 64 + (row % 2) * 32, y = row * 32
        const t = 90 + Math.random() * 40
        g.fillStyle = `rgb(${t + 40},${t - 10},${t - 40})`
        g.fillRect(x + 2, y + 2, 60, 28)
        g.fillRect(x - 512 + 2, y + 2, 60, 28)
      }
    grime(g, 512, 512, 6000, 0.25, 3)
  }, [3, 1.5])
  const concrete = tex(256, 256, (g) => {
    g.fillStyle = '#56524b'
    g.fillRect(0, 0, 256, 256)
    grime(g, 256, 256, 6000, 0.22, 4)
  }, [6, 6])
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), std({ map: concrete })))
  const bm = std({ map: brick })
  wall(-3.5, -2.5, 3.5, -2.5, 3.4, bm, s)
  wall(-3.5, 3, -3.5, -2.5, 3.4, bm, s)
  wall(3.5, -2.5, 3.5, 3, 3.4, bm, s)
  wall(3.5, 3, -3.5, 3, 3.4, bm, s)
  const roller = tex(256, 256, (g) => {
    for (let y = 0; y < 256; y += 8) {
      g.fillStyle = y % 16 ? '#4a4540' : '#5a544c'
      g.fillRect(0, y, 256, 8)
    }
    grime(g, 256, 256, 4000, 0.25, 3)
  })
  const door = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), std({ map: roller, metalness: 0.4, roughness: 0.6 }))
  door.position.set(0.6, 1.3, 2.98)
  door.rotation.y = Math.PI
  s.add(door)
  // racks of cartons, a table piled with phones, a chair, a bare bulb
  const metal = std({ color: 0x3e4a52, metalness: 0.5, roughness: 0.5 })
  const card = [0xa8865a, 0x9b7a50, 0xb89466]
  for (const [x, ry] of [[-3.0, Math.PI / 2], [3.0, -Math.PI / 2]] as const) {
    const rack = new THREE.Group()
    rack.position.set(x, 0, -0.2)
    rack.rotation.y = ry
    s.add(rack)
    for (let r = 0; r < 4; r++) {
      box(3.2, 0.04, 0.6, metal, 0, 0.1 + r * 0.7, 0, rack)
      for (let i = 0; i < 6; i++) if ((i * 3 + r) % 5) box(0.42, 0.35 + ((i + r) % 2) * 0.12, 0.45, std({ color: card[(i + r) % 3] }), -1.3 + i * 0.52, 0.14 + r * 0.7, 0, rack)
    }
    for (const px of [-1.58, 1.58]) for (const pz of [-0.28, 0.28]) rod(0.02, 2.8, metal, px, 1.4, pz, rack)
  }
  const wood = std({ color: 0x5a3d26, roughness: 0.7 })
  box(1.5, 0.05, 0.85, wood, 0, 0.75, 0, s)
  for (const x of [-0.68, 0.68]) for (const z of [-0.36, 0.36]) box(0.05, 0.75, 0.05, wood, x, 0, z, s)
  const screens = [0x223344, 0x6aa8ff, 0x111111, 0x9ff0c0, 0x222222, 0xffffff]
  for (let i = 0; i < 26; i++) {
    const ph = phoneMesh(screens[i % screens.length])
    ph.position.set(-0.55 + (i % 9) * 0.13 + (Math.random() - 0.5) * 0.03, 0.81 + Math.floor(i / 9) * 0.009, -0.2 + Math.floor(i / 9) * 0.05 + (Math.random() - 0.5) * 0.1)
    ph.rotation.y = (Math.random() - 0.5) * 0.6
    s.add(ph)
  }
  box(0.45, 0.04, 0.45, wood, 0, 0.47, -0.75, s)
  box(0.45, 0.5, 0.04, wood, 0, 0.5, -0.97, s)
  for (const x of [-0.19, 0.19]) for (const z of [-0.94, -0.56]) box(0.04, 0.47, 0.04, wood, x, 0, z, s)
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }))
  bulb.position.set(0, 2.05, 0)
  s.add(bulb)
  rod(0.004, 1.3, std({ color: 0x111111 }), 0, 2.75, 0, s)
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 20, 1, true), std({ color: 0x2c3a30, side: THREE.DoubleSide, metalness: 0.3 }))
  shade.position.set(0, 2.12, 0)
  s.add(shade)
  const light = new THREE.PointLight(0xffc27a, 6, 0, 2)
  light.position.set(0, 1.95, 0)
  const fill = new THREE.PointLight(0x9fb0c8, 1.2, 0, 2) // cool spill from the door crack, so faces read
  fill.position.set(0.5, 1.5, 1.6)
  s.add(light, fill, new THREE.HemisphereLight(0x3a3530, 0x120e0b, 0.5))
  return s
}

// A police station room (scene 6): a long table with the recovered phones laid out in rows, a notice board,
// a tube light. No real force's name or insignia.
function station() {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x0e1012)
  const paint = tex(64, 512, (g) => {
    g.fillStyle = '#c9cdb9'
    g.fillRect(0, 0, 64, 512)
    g.fillStyle = '#7f9a86'
    g.fillRect(0, 330, 64, 182)
    grime(g, 64, 512, 700, 0.1)
  }, [8, 1])
  const tile = tex(256, 256, (g) => {
    g.fillStyle = '#8d877a'
    g.fillRect(0, 0, 256, 256)
    grime(g, 256, 256, 3000, 0.16)
    g.strokeStyle = 'rgba(40,36,30,0.4)'
    g.strokeRect(0, 0, 256, 256)
  }, [10, 10])
  s.add(new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), std({ map: tile, roughness: 0.5 })))
  const pm = std({ map: paint })
  wall(-4, -2.4, 4, -2.4, 3.2, pm, s)
  wall(-4, 3, -4, -2.4, 3.2, pm, s)
  wall(4, -2.4, 4, 3, 3.2, pm, s)
  wall(4, 3, -4, 3, 3.2, pm, s)
  // the notice board and a wall clock
  const board = tex(512, 320, (g) => {
    g.fillStyle = '#6b4a2c'
    g.fillRect(0, 0, 512, 320)
    const papers = ['#f4f0e4', '#e9e3c9', '#f7f7f2', '#efe1c4']
    for (let i = 0; i < 9; i++) {
      g.fillStyle = papers[i % 4]
      const x = 20 + (i % 3) * 165 + Math.random() * 12, y = 18 + Math.floor(i / 3) * 100 + Math.random() * 8
      g.fillRect(x, y, 130, 82)
      g.fillStyle = 'rgba(40,40,40,0.55)'
      for (let l = 0; l < 6; l++) g.fillRect(x + 10, y + 12 + l * 11, 60 + Math.random() * 50, 3)
      g.fillStyle = '#c0392b'
      g.beginPath()
      g.arc(x + 65, y + 4, 4, 0, Math.PI * 2)
      g.fill()
    }
  })
  box(2.2, 1.35, 0.04, std({ map: board }), -1.4, 1.2, -2.36, s)
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), std({ color: 0xf2efe6 }))
  face.position.set(1.6, 2.4, -2.37)
  s.add(face)
  // the table of recovered phones, with an evidence tag at each end
  const wood = std({ color: 0x4e3826, roughness: 0.6 })
  box(2.6, 0.05, 0.9, wood, 0, 0.76, -0.4, s)
  for (const x of [-1.22, 1.22]) for (const z of [-0.78, -0.02]) box(0.06, 0.76, 0.06, wood, x, 0, z, s)
  const screens = [0x111214, 0x6aa8ff, 0x1a1c20, 0x9ff0c0, 0x0d0e10, 0xfff3d6]
  for (let i = 0; i < 40; i++) {
    const ph = phoneMesh(screens[(i * 7) % screens.length])
    ph.position.set(-1.12 + (i % 10) * 0.25, 0.816, -0.72 + Math.floor(i / 10) * 0.2)
    ph.rotation.y = (i % 2 ? 0.04 : -0.04)
    s.add(ph)
  }
  for (const x of [-1.18, 1.18]) box(0.12, 0.002, 0.06, std({ color: 0xf2d04a }), x, 0.812, -0.05, s)
  // tube light and fill
  box(1.2, 0.04, 0.06, new THREE.MeshBasicMaterial({ color: 0xf2fbff }), 0, 2.9, -0.4, s)
  const tube = new THREE.PointLight(0xe8f4ff, 10, 0, 2)
  tube.position.set(0, 2.7, 0)
  const fill = new THREE.PointLight(0xffd7a8, 3, 0, 2)
  fill.position.set(0.6, 1.6, 2.2)
  s.add(tube, fill, new THREE.HemisphereLight(0x8e96a0, 0x2a241c, 0.8))
  return s
}

const BUILD: Record<SetName, () => THREE.Scene> = { hospital, stall, godown, station }
const built = new Map<SetName, THREE.Scene>()
export function getSet(name: SetName) {
  let s = built.get(name)
  if (!s) built.set(name, (s = BUILD[name]()))
  return s
}
