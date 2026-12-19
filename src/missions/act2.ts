import * as THREE from 'three'
import { GeoBuilder, STYLE } from '../world/builder'
import { LAYER } from '../world/textures'
import { ROAD, WALK } from '../world/surface'
import { Avatar, type CharacterAsset } from '../actors/character'
import { hit, shutter, snap as sealSnap, sting, watchTick } from '../audio/sfx'
import { along, offsetLine, polyLength } from '../city/roads'
import { truckModel, vehicleMesh, vehicleModels } from '../city/vehicles'
import type { Line } from '../ui/captions'
import type { Yard } from '../world/yard'
import { bag, findPlaces, pickUp } from './story'
import { Guard } from './stealth'
import { getSet } from './sets'
import { roadDir, snap, type Game, type Mission, type Story } from './runner'
import type { StoryScene } from './scene'
import type { Pose } from './save'

// Acts 2 and 3 of the story (plan section 3): mission 3 (Rival Maal), scene 3 (the twist), mission 4 (Ammi ka
// Paisa), scene 4, mission 5 (Double Game), scene 5, mission 6 (Keamari), scene 6 and the end screen.
// All characters are fictional. Lines are Roman Urdu with the English under them.
const NAME = { shani: '#8cc8f0', seth: '#e9c46a', ammi: '#f2a7c3', rukhsana: '#9fd3a8', jaggu: '#e76f51', tariq: '#c9a0dc' }
const say = (who: keyof typeof NAME, label: string, text: string, sub: string): Line => ({ kind: 'say', who: label, color: NAME[who], text, sub })
const context = (text: string, sub: string): Line => ({ kind: 'context', text, sub })
const face = (a: [number, number], b: [number, number]) => Math.atan2(b[0] - a[0], b[1] - a[1])
const pose = (p: [number, number], h: number, ride: boolean): Pose => ({ x: p[0], z: p[1], h, ride })
const SETH_CALM = { mouthSmileLeft: 0.3, mouthSmileRight: 0.3, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, browDownLeft: 0.2, browDownRight: 0.2 }
const SHOCK = { eyeWideLeft: 0.7, eyeWideRight: 0.7, browInnerUp: 0.8, jawOpen: 0.25, mouthFrownLeft: 0.3, mouthFrownRight: 0.3 }

// The container yard, built when Keamari first loads (main.ts).
let yard: Yard | null = null
export function useYard(y: Yard) {
  yard = y
}

// --- places in Saddar, found once on the real map ---
let places: Record<string, [number, number]> | null = null
let route: Float32Array | null = null
function nearestNode(g: Game, x: number, z: number) {
  let best = 0, bd = Infinity
  g.roads.nodes.forEach((n, i) => {
    const d = Math.hypot(n.x - x, n.z - z) + (n.out.length < 2 ? 30 : 0)
    if (d < bd) { bd = d; best = i }
  })
  return best
}
// Tariq's rickshaw route, Empress Market to Zainab Market, along the bigger roads, kept to the left lane.
function findRoute(g: Game, from: [number, number], to: [number, number]) {
  const { nodes, edges } = g.roads
  const adj: { e: number; to: number; fwd: boolean }[][] = nodes.map(() => [])
  edges.forEach((e, i) => {
    adj[e.a].push({ e: i, to: e.b, fwd: true })
    if (!e.oneway) adj[e.b].push({ e: i, to: e.a, fwd: false })
  })
  const a = nearestNode(g, ...from), b = nearestNode(g, ...to)
  const dist = new Float64Array(nodes.length).fill(Infinity)
  const prev: ({ e: number; from: number; fwd: boolean } | null)[] = nodes.map(() => null)
  const done = new Uint8Array(nodes.length)
  dist[a] = 0
  for (;;) {
    let u = -1
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i
    if (u < 0 || u === b) break
    done[u] = 1
    for (const { e, to, fwd } of adj[u]) {
      const E = edges[e]
      const d = dist[u] + E.len * (E.w < 6 ? 3 : 1)
      if (d < dist[to]) { dist[to] = d; prev[to] = { e, from: u, fwd } }
    }
  }
  const legs: Float32Array[] = []
  for (let v = b; prev[v]; v = prev[v]!.from) {
    const p = prev[v]!, E = edges[p.e]
    let pts = E.pts
    if (!p.fwd) {
      pts = new Float32Array(pts.length)
      for (let i = 0; i < pts.length; i += 2) { pts[i] = E.pts[pts.length - 2 - i]; pts[i + 1] = E.pts[pts.length - 1 - i] }
    }
    legs.unshift(offsetLine(pts, E.oneway ? 0 : E.w / 4))
  }
  const out: number[] = []
  for (const l of legs) for (let i = 0; i < l.length; i += 2) {
    const n = out.length
    if (n && Math.hypot(out[n - 2] - l[i], out[n - 1] - l[i + 1]) < 0.5) continue
    out.push(l[i], l[i + 1])
  }
  return new Float32Array(out)
}

function findPlaces2(g: Game) {
  if (places) return places
  const P1 = findPlaces(g)
  const [tx, tz] = g.tower
  route = findRoute(g, [tx - 50, tz + 75], [-101, 712])
  const r0: [number, number] = [route[0], route[1]]
  const o = { x: 0, z: 0, dx: 0, dz: 0 }
  along(route, 0, o)
  const end: [number, number] = [route[route.length - 2], route[route.length - 1]]
  along(route, polyLength(route) - 0.5, o)
  const endDir: [number, number] = [o.dx, o.dz]
  along(route, 0, o)
  // M4: Seth's unlock room, a walled compound on open ground west of Bohri Bazaar
  const room: [number, number] = [-254, 137.8]
  // M5: under the clock tower, Jaggu walking the footpath; the Suzuki at the warehouse; the truck at the west edge
  const meet = snap(g, tx - 14, tz + 22, WALK, 0.8)
  const [mdx, mdz] = roadDir(g, meet[0], meet[1])
  const truck = snap(g, -758 + 0.916 * 40, 332.8 - 0.401 * 40, ROAD, 2.5)
  const van = snap(g, P1.door[0] + 8, P1.door[1] + 4, ROAD, 1.6)
  const mid1 = snap(g, van[0] + (truck[0] - van[0]) * 0.35, van[1] + (truck[1] - van[1]) * 0.35, ROAD, 2)
  const mid2 = snap(g, van[0] + (truck[0] - van[0]) * 0.7, van[1] + (truck[1] - van[1]) * 0.7, ROAD, 2)
  const [d1x, d1z] = roadDir(g, ...mid1), [d2x, d2z] = roadDir(g, ...mid2)
  places = {
    spawn: P1.spawn, door: P1.door,
    rick: r0, m3start: snap(g, r0[0] - o.dx * 28, r0[1] - o.dz * 28, ROAD, 1.5),
    drop: end, dropBack: snap(g, end[0] - endDir[0] * 14, end[1] - endDir[1] * 14, ROAD, 1.5),
    bagSpot: snap(g, end[0] + endDir[1] * 2.2, end[1] - endDir[0] * 2.2, 0, 0.6),
    room,
    meet, m5start: snap(g, meet[0] + mdx * 40, meet[1] + mdz * 40, 0, 1),
    jag1: snap(g, meet[0] + mdx * 16, meet[1] + mdz * 16, 0, 0.6), jag2: snap(g, meet[0] - mdx * 16, meet[1] - mdz * 16, 0, 0.6),
    van, truck,
    pa1: snap(g, mid1[0] - d1x * 26, mid1[1] - d1z * 26, ROAD, 2), pa2: snap(g, mid1[0] + d1x * 26, mid1[1] + d1z * 26, ROAD, 2),
    pb1: snap(g, mid2[0] - d2x * 26, mid2[1] - d2z * 26, ROAD, 2), pb2: snap(g, mid2[0] + d2x * 26, mid2[1] + d2z * 26, ROAD, 2),
  }
  return places
}

// --- small props ---
const box = (geo: GeoBuilder, m: THREE.Matrix4, w: number, h: number, d: number, hex: number, info: [number, number, number, number]) =>
  geo.box(m, w, h, d, new THREE.Color(hex), info)
const M = (x: number, y: number, z: number, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)
const PLASTER: [number, number, number, number] = [LAYER.plaster, STYLE.prop, 0.3, 1]
const SOLID: [number, number, number, number] = [0, STYLE.solid, 0, 0]
function car(g: Game, model: 'rickshaw' | 'pickup' | 'truck', hex: number) {
  const m = model === 'truck' ? truckModel() : vehicleModels().find((v) => v.name === model)!
  const v = vehicleMesh(m, new THREE.Color(hex), g.material)
  const holder = new THREE.Group() // forward along +z, like the rest of the game
  v.rotation.y = -Math.PI / 2
  holder.add(v)
  return holder
}
function guards(g: Game, s: Story, list: Guard[], steps: number[], msg: [string, string], onlyIf?: () => boolean) {
  let tick = 0
  s.tick((dt) => {
    const p = g.player
    const seen = { x: p.x, z: p.z, running: p.speed > 3, riding: p.state !== 'walk' }
    let most = 0
    for (const gd of list) {
      const spotted = gd.update(dt, seen, g.collision, g.surface)
      if (spotted && steps.includes(s.step)) {
        if (onlyIf && !onlyIf()) gd.alert = 0.5
        else {
          gd.alert = 0
          s.fail(msg)
        }
      }
      most = Math.max(most, gd.alert)
    }
    // the warning on screen, and a tick that quickens as the nearest guard comes close to spotting you
    if (!steps.includes(s.step)) most = 0
    g.hud.watch(most)
    tick -= dt
    if (most > 0.12 && tick <= 0) {
      watchTick(Math.min(1, most))
      tick = 0.55 - 0.42 * Math.min(1, most)
    }
  })
}

// --- mission 3: the rickshaw ---
function rickshawRun(g: Game, s: Story, step: number) {
  const r = car(g, 'rickshaw', 0x2c7a4b)
  g.props.add(r)
  const driver = new Avatar(g.crowd[3])
  r.add(driver.root)
  driver.root.position.set(0, 0, 0.36)
  driver.play('Idle', 0)
  const len = polyLength(route!)
  let at = step >= 4 ? len : 0, v = 0, close = 0, far = 0, warned = '', moving = false
  const o = { x: 0, z: 0, dx: 0, dz: 1 }, ahead = { x: 0, z: 0, dx: 0, dz: 1 }
  const _w = new THREE.Vector3()
  const warn = (k: string, a: string, b: string) => {
    if (warned === k) return
    warned = k
    if (k) g.hud.show(a, b, 'bad', 1400)
  }
  s.tick((dt) => {
    const d = Math.hypot(g.player.x - o.x, g.player.z - o.z)
    if (s.step === 3 && !moving) moving = g.player.state === 'ride' && Math.abs(g.bike.speed) > 2 && d < 45
    if (s.step === 3 && at < len && moving) {
      along(route!, Math.min(len, at + 9), ahead)
      const turn = 1 - (ahead.dx * o.dx + ahead.dz * o.dz)
      const want = (turn > 0.3 ? 4 : 7.5) * (at > len - 25 ? Math.max(0.2, (len - at) / 25) : 1)
      v += (want - v) * Math.min(1, dt * 1.5)
      at = Math.min(len, at + v * dt)
      if (len - at < 0.3) s.flag = true
      // the band: not too close, not too far
      close = d < 9 ? close + dt : Math.max(0, close - dt)
      far = d > 70 ? far + dt : 0
      if (close > 2.5) s.fail(['Tariq ke aadmi ne dekh liya!', "Tariq's man saw you! Too close."])
      else if (far > 5 || d > 110) s.fail(['Rickshaw nazar se gum ho gaya!', 'You lost the rickshaw!'])
      else if (d < 9) warn('near', 'Bohat qareeb!', 'Too close!')
      else if (d > 60) warn('far', 'Bohat door!', 'Too far!')
      else warn('', '', '')
    }
    along(route!, at, o)
    r.position.set(o.x, g.surface.height(o.x, o.z), o.z)
    r.rotation.y = Math.atan2(o.dx, o.dz)
    if (s.step === 3) g.marker.show(o.x, o.z, r.position.y, 1.6)
    driver.update(dt)
    driver.sit('lap')
    driver.root.position.y = 0.84 + 0.08 - driver.hipsHeight
    r.updateMatrixWorld(true)
    for (const [side, x] of [['L', 0.26], ['R', -0.26]] as const) driver.reach(side, r.localToWorld(_w.set(x, 1.0, 0.8)))
  })
}

// --- mission 4: Seth's unlock room ---
const HX = 14, HZ = 11
type V2 = [number, number]
interface Layout {
  L: (x: number, z: number) => V2
  yaw: number
  spots: Record<string, V2>
  guardA: V2[]
  guardB: V2[]
}
let roomLayout: Layout | null = null
// The compound's frame: local +z points from the gate (on the side nearest a road) to the back.
function layout(g: Game): Layout {
  if (roomLayout) return roomLayout
  const [cx, cz] = findPlaces2(g).room
  let gate: [number, number] = [0, -1], bestD = Infinity
  for (const [fx, fz] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const)
    for (let d = 0; d < 40; d += 1.5) {
      if (g.surface.kind(cx + fx * (HZ + d), cz + fz * (HZ + d)) === ROAD) {
        if (d < bestD) { bestD = d; gate = [fx, fz] }
        break
      }
    }
  const Z = new THREE.Vector2(-gate[0], -gate[1]), X = new THREE.Vector2(Z.y, -Z.x)
  const L = (x: number, z: number): [number, number] => [cx + X.x * x + Z.x * z, cz + X.y * x + Z.y * z]
  const yaw = Math.atan2(Z.x, Z.y)
  return (roomLayout = {
    L, yaw,
    spots: { sims: L(10.2, 7.4), ledger: L(-3.6, 8.3), accounts: L(3, HZ - 1), out: L(0, -HZ - 6), m4start: L(0, -HZ - 18) },
    guardA: [L(-11, -2.5), L(11, -2.5)], guardB: [L(-4.5, 5.2), L(4.5, 5.2)],
  })
}
function compound(g: Game) {
  const { L, yaw } = layout(g)
  const W = (x: number, y: number, z: number, ry = 0) => {
    const [wx, wz] = L(x, z)
    return M(wx, y, wz, yaw + ry)
  }
  const geo = new GeoBuilder()
  g.collision.beginTemp()
  const wall = (x0: number, z0: number, x1: number, z1: number, h = 2.8) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    box(geo, W((x0 + x1) / 2, 0, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2), len, h, 0.25, 0xcfc4ad, PLASTER)
    const [ax, az] = L(x0, z0), [bx, bz] = L(x1, z1)
    g.collision.addSegment(ax, az, bx, bz)
  }
  box(geo, W(0, 0, 0), HX * 2, 0.03, HZ * 2, 0xc2bcae, [LAYER.concrete, STYLE.prop, 0.4, 0]) // the paved yard
  wall(-HX, -HZ, -1.6, -HZ)
  wall(1.6, -HZ, HX, -HZ)
  wall(HX, -HZ, HX, HZ)
  wall(HX, HZ, -HX, HZ)
  wall(-HX, HZ, -HX, -HZ)
  // the room at the back, open to the sky, its doorway towards the gate
  wall(-6, 3, -1, 3, 3)
  wall(1, 3, 6, 3, 3)
  wall(-6, 3, -6, HZ, 3)
  wall(6, 3, 6, HZ, 3)
  // inside: a desk with the ledger, a board with the account list; in the yard, crates with the SIM cards
  box(geo, W(-3.6, 0, 9.2), 1.6, 0.76, 0.8, 0x5a3d26, [LAYER.peeling, STYLE.prop, 0.2, 1])
  box(geo, W(-3.6, 0.76, 9.1), 0.32, 0.04, 0.24, 0x6b2a1e, SOLID) // ledger
  box(geo, W(-3.55, 0.8, 9.1), 0.28, 0.005, 0.2, 0xefe8d8, SOLID)
  box(geo, W(3, 1.1, HZ - 0.2), 1.6, 1.1, 0.04, 0x8a6a46, SOLID) // board
  for (let i = 0; i < 4; i++) box(geo, W(2.5 + (i % 2) * 0.8, 1.3 + Math.floor(i / 2) * 0.45, HZ - 0.24), 0.6, 0.38, 0.01, 0xf4f0e4, SOLID)
  for (const [x, z, h] of [[10.5, 8, 0], [11.3, 8.6, 0], [10.9, 8.3, 0.6]] as const) box(geo, W(x, h, z, 0.3), 0.8, 0.6, 0.6, 0x9b7a50, [LAYER.peeling, STYLE.prop, 0.6, 1])
  for (let i = 0; i < 6; i++) box(geo, W(10.8 + (i % 3) * 0.09, 1.2 + Math.floor(i / 3) * 0.012, 8.3), 0.07, 0.01, 0.05, i % 2 ? 0xf2c230 : 0x2a6fd6, SOLID) // SIM cards
  for (const [x, z] of [[10.9, 8.3], [-3.6, 9.2]] as const) {
    const [wx, wz] = L(x, z)
    g.collision.addCircle(wx, wz, 0.7)
  }
  // a bare bulb over the door, lights in the yard
  const bulbs = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6b0, fog: false }))
  const [bx, bz] = L(0, 2.8)
  bulbs.position.set(bx, 2.7, bz)
  g.props.add(new THREE.Mesh(geo.build(), g.material), bulbs)
  for (const [x, z, r] of [[0, 1.5, 9], [-3.6, 8, 5], [3, 9, 5], [10.5, 7, 6]] as const) {
    const [wx, wz] = L(x, z)
    g.light(wx, wz, r)
  }
}

// --- scenes ---
function scene3(g: Game): StoryScene {
  return {
    id: 'scene3',
    theme: 'scene',
    setup() {
      const batch = getSet('stall').getObjectByName('batch')!
      batch.visible = true
      const lock = batch.getObjectByName('lock')!.children[1] as THREE.Mesh
      ;(lock.material as THREE.MeshBasicMaterial).map = g.portrait()
      ;(lock.material as THREE.MeshBasicMaterial).needsUpdate = true
    },
    cleanup() {
      getSet('stall').getObjectByName('batch')!.visible = false
    },
    actors: [
      { who: 'seth', set: 'stall', at: [-0.2, 0, 0.85], heading: Math.PI, face: SETH_CALM, look: [0, -0.2] },
      { who: 'shani', set: 'stall', at: [0.15, 0, -0.55], heading: 0, face: 'neutral', look: [0, 0.3] },
    ],
    beats: [
      { set: 'stall', cam: [1.9, 1.8, 4.3], camTo: [1.3, 1.7, 3.4], look: [0, 1.3, 0], fov: 45,
        line: context('TEEN DIN BAAD. SHANI KA STALL.', "Three days later. Shani's stall.") },
      { set: 'stall', cam: [0.45, 1.5, -0.35], camTo: [0.35, 1.48, -0.2], look: [-0.2, 1.45, 0.85], fov: 36, talk: 'seth',
        line: say('seth', 'Seth Ghaffar', 'Yeh phones khol do, beta. Aaj raat tak.', 'Unlock these phones, son. By tonight.') },
      { set: 'stall', cam: [-0.12, 1.62, -0.28], camTo: [-0.12, 1.42, -0.05], look: [-0.12, 1.18, 0.1], fov: 34,
        on: () => { hit(); g.music.play(null) },
        act: { shani: { face: SHOCK, look: [0.1, 0.55] } },
        line: context('Ek lock screen pe... uski aur Ammi ki tasveer.', 'On one lock screen... a photo of him and Ammi.') },
      { set: 'stall', cam: [-0.35, 1.5, 0.95], camTo: [-0.25, 1.52, 0.7], look: [0.15, 1.55, -0.55], fov: 36,
        act: { shani: { phone: true, face: 'worried', look: [0.15, 0.05] } },
        line: say('ammi', 'Ammi (phone)', 'Beta, bank se message aaya hai... saare paise nikal gaye.', 'Son, the bank sent a message... all the money is gone.') },
      { set: 'stall', cam: [0.15, 1.62, 0.42], camTo: [0.15, 1.62, 0.3], look: [0.15, 1.6, -0.55], fov: 26,
        act: { shani: { phone: false, face: SHOCK, look: [0, 0] } },
        line: context('...', '') },
    ],
  }
}

function roofPiece(g: Game, x: number, z: number, h: number) {
  const geo = new GeoBuilder()
  box(geo, M(x, 0, z, h), 11, 16, 11, 0xbfb29a, [LAYER.plaster, STYLE.wall, 0.4, 1])
  for (const [dx, dz, w, d] of [[0, 5.4, 11, 0.2], [0, -5.4, 11, 0.2], [5.4, 0, 0.2, 11], [-5.4, 0, 0.2, 11]] as const) {
    const c = Math.cos(h), s = Math.sin(h)
    box(geo, M(x + dx * c + dz * s, 16, z - dx * s + dz * c, h), w, 1, d, 0xb3a68e, PLASTER)
  }
  box(geo, M(x - 3 * Math.cos(h), 16, z + 3 * Math.sin(h), h), 1.4, 1.3, 1.4, 0x2e3a48, SOLID) // water tank
  const m = new THREE.Mesh(geo.build(), g.material)
  g.props.add(m)
  return m
}

function scene4(g: Game): StoryScene {
  const [tx, tz] = g.tower
  const x = tx - 40, z = tz + 85 // a rooftop across the road from Empress Market
  const h = Math.atan2(tx - x, tz - z) // the anchor's +z points at the clock tower
  let piece: THREE.Object3D | null = null
  return {
    id: 'scene4',
    theme: 'scene',
    setup() {
      piece = roofPiece(g, x, z, h)
      g.scenes.city('roof', g.scene, x, 16, z, h)
    },
    cleanup: () => piece?.removeFromParent(),
    actors: [{ who: 'shani', set: 'roof', at: [0.4, 0, -1.5], heading: Math.PI + 0.25, face: 'worried', look: [0, -0.1] }],
    beats: [
      { set: 'roof', cam: [1.8, 0.6, -6], camTo: [1.5, 0.9, -5.2], look: [0, 6, 40], fov: 50,
        line: context('RAAT. SADDAR KI EK CHHAT.', 'Night. A rooftop in Saddar.') },
      { set: 'roof', cam: [-0.1, 1.55, -3.6], camTo: [0.0, 1.58, -3.2], look: [0.4, 1.55, -1.5], fov: 34, talk: 'shani',
        line: say('shani', 'Shani', 'Seth ne Ammi ko bhi nahi chhoda.', "Seth didn't even spare Ammi.") },
      { set: 'roof', cam: [0.2, 1.6, -2.6], look: [0.4, 1.58, -1.5], fov: 30, talk: 'shani',
        act: { shani: { face: 'determined', look: [0, 0] } },
        line: say('shani', 'Shani', 'Bas. Yeh khel ab main khatam karunga.', "Enough. I'm going to end this game.") },
      { set: 'roof', cam: [1.2, 1.5, -4.2], look: [0.3, 1.5, -1.4], fov: 38, talk: 'shani',
        act: { shani: { phone: true } },
        line: say('shani', 'Shani (phone)', 'Inspector Rukhsana? Mere paas Seth ke khilaaf saboot hai.', 'Inspector Rukhsana? I have evidence against Seth.') },
    ],
  }
}

let truckProp: THREE.Object3D | null = null
function scene5(g: Game): StoryScene {
  const P = findPlaces2(g)
  const [x, z] = P.truck
  const h = truckProp ? truckProp.rotation.y : 0
  let v = 0
  return {
    id: 'scene5',
    theme: 'scene',
    setup: () => g.scenes.city('edge', g.scene, x, g.surface.height(x, z), z, h),
    tick(dt) {
      if (!truckProp) return
      v = Math.min(9, v + dt * 1.6)
      truckProp.position.x += Math.sin(h) * v * dt
      truckProp.position.z += Math.cos(h) * v * dt
    },
    actors: [{ who: 'shani', set: 'edge', at: [-3.6, 0, -5], heading: 0.35, face: 'determined' }],
    beats: [
      { set: 'edge', cam: [-6.5, 1.7, -10], camTo: [-6, 1.8, -9], look: [0, 1.6, 8], fov: 45,
        line: context('Maal Keamari ki taraf rawana.', 'The shipment heads for Keamari.') },
      { set: 'edge', cam: [-3.1, 1.6, -3.7], look: [-3.6, 1.55, -5], fov: 34,
        act: { shani: { phone: true } },
        line: say('rukhsana', 'Rukhsana (phone)', 'Truck nikal gaya? Theek. Docks pe milte hain.', 'The truck has left? Good. See you at the docks.') },
    ],
  }
}

function scene6(s: Story): StoryScene {
  const izzat = s.save.izzat
  const last = izzat >= 3
    ? context('Saddar mein ab sab Shani ko jaante hain: woh ladka jo chheene hue phone wapas dilata hai.', "Everyone in Saddar knows Shani now: the guy who gets snatched phones back.")
    : izzat > 0
      ? context('Kuch log Shani ko pehchanne lage hain. Yeh ek shuruaat hai.', 'A few people are starting to know Shani. It is a start.')
      : context('Seth chala gaya. Magar Saddar mein phone ab bhi chheene jaate hain.', 'Seth is gone. But phones still get snatched in Saddar.')
  return {
    id: 'scene6',
    theme: 'end',
    actors: [
      { who: 'seth', set: 'station', at: [-1.8, 0, 0.9], heading: 0.4, cuffed: true, face: 'angry', look: [0, -0.2] },
      { who: 'rukhsana', set: 'station', at: [-1.0, 0, 1.3], heading: -0.6, face: 'neutral' },
      { who: 'ammi', set: 'station', at: [1.5, 0, 0.3], heading: -0.9, face: 'worried' },
      { who: 'shani', set: 'station', at: [0.6, 0, 1.1], heading: 2.19, face: 'neutral' },
    ],
    beats: [
      { set: 'station', cam: [3.2, 2.1, 3.6], camTo: [2.6, 1.9, 3.0], look: [0, 1.0, 0], fov: 45,
        line: context('AGLI SUBAH. THANA.', 'The next morning. The police station.') },
      { set: 'station', cam: [-1.2, 1.55, 2.4], camTo: [-1.25, 1.55, 2.2], look: [-1.6, 1.45, 0.9], fov: 36, talk: 'rukhsana',
        line: say('rukhsana', 'Inspector Rukhsana', 'Seth Ghaffar, chori ke phones aur logon ke paise: har cheez ka hisaab hoga.', "Seth Ghaffar: the stolen phones and people's money. You'll answer for all of it.") },
      { set: 'station', cam: [0.2, 1.5, 0.6], camTo: [-0.6, 1.4, 0.5], look: [0, 0.8, -0.5], fov: 40,
        line: context('Saikron phones. Har ek kisi ka.', "Hundreds of phones. Every one of them somebody's.") },
      { set: 'station', cam: [0.6, 1.5, 2.3], camTo: [0.7, 1.5, 2.0], look: [1.5, 1.45, 0.3], fov: 34, talk: 'ammi',
        act: { ammi: { phone: true, face: 'smile' } },
        line: say('ammi', 'Ammi', 'Mera phone! Beta... yeh sab tumne kiya?', 'My phone! Son... you did all this?') },
      { set: 'station', cam: [1.05, 1.62, 0.7], look: [0.6, 1.6, 1.1], fov: 36, talk: 'shani',
        act: { shani: { face: 'smile' }, ammi: { phone: false } },
        line: say('shani', 'Shani', 'Qarz khatam, Ammi. Ab sirf apna kaam.', 'The debt is over, Ammi. Only honest work now.') },
      { set: 'station', cam: [3.6, 2.4, 4.2], camTo: [4.2, 2.8, 5], look: [0, 1.0, 0], fov: 45, line: last },
    ],
  }
}

// --- Keamari: police lights at the gate ---
function gateLights(g: Game, s: Story, at: [number, number], from: number) {
  const tex = new THREE.CanvasTexture((() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d')!
    const r = x.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = r
    x.fillRect(0, 0, 64, 64)
    return c
  })())
  const lights: THREE.Sprite[] = []
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 2 ? 0x3d6bff : 0xff3030, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    sp.position.set(at[0] + (i - 2.5) * 2.2, 1.6 + (i % 3) * 0.2, at[1] + (i % 2) * 1.5)
    sp.scale.setScalar(2.4)
    sp.visible = false
    lights.push(sp)
    g.props.add(sp)
  }
  let t = 0
  s.tick((dt) => {
    t += dt
    const on = s.step >= from
    lights.forEach((sp, i) => {
      sp.visible = on && Math.sin(t * 9 + i * 1.7) > 0
    })
  })
}

const stand = (g: Game, asset: CharacterAsset, p: [number, number], h: number) => {
  const a = new Avatar(asset)
  a.root.position.set(p[0], g.surface.height(...p), p[1])
  a.root.rotation.y = h
  a.play('Idle', 0)
  g.props.add(a.root)
  return a
}

export const MISSIONS2: Mission[] = [
  {
    id: 'm3',
    name: ['Rival Maal', "The Rival's Goods"],
    theme: 'm3',
    needs: [],
    start: 'spawn',
    steps: [
      { kind: 'title', line: { kind: 'title', text: 'MISSION 3: RIVAL MAAL', sub: "Tariq ke rickshaw ka peecha karo: na bohat qareeb, na bohat door. (Tail Tariq's rickshaw: not too close, not too far.)" } },
      { kind: 'text', who: 'Seth Ghaffar', color: NAME.seth, msg: ['Tariq ka aadmi Empress Market se rickshaw mein maal le ja raha hai. Peecha karo, maal hamara hai.', "Tariq's man is taking goods away from Empress Market in a rickshaw. Follow it; the goods are ours."] },
      { kind: 'mount', obj: ['Bike par baitho', 'Get on the bike'] },
      { kind: 'wait', obj: ['Rickshaw ka peecha karo. Faasla rakho!', 'Follow the rickshaw. Keep your distance!'], until: (_g, s) => s.flag },
      { kind: 'say', wait: false, line: context('Rickshaw Zainab Market mein ruka. Bag neeche rakha gaya.', 'The rickshaw stops in Zainab Market. The bag is set down.') },
      { kind: 'act', at: 'bagSpot', r: 2.2, label: ['Bag uthao', 'Grab the bag', 'Grab'], obj: ['Bag uthao', 'Grab the bag'], done: pickUp },
      { kind: 'mount', obj: ['Bike par baitho!', 'Get on the bike!'] },
      { kind: 'escape', by: 'crew', from: 'drop', hint: 'door', heat: 2, obj: ["Tariq ke bikers se bacho! Seth ke godown ki taraf bhaago", "Lose Tariq's bikers! Head for Seth's warehouse"] },
      { kind: 'goto', at: 'door', r: 4, on: 'bike', obj: ['Bag Seth ke godown pohnchao', "Take the bag to Seth's warehouse"] },
      { kind: 'scene', scene: (g) => scene3(g), needs: ['seth', 'ammi'] },
    ],
    spots: findPlaces2,
    pose(g, step) {
      const P = findPlaces2(g)
      if (step <= 3) return pose(P.m3start, face(P.m3start, P.rick), true)
      return pose(P.dropBack, face(P.dropBack, P.drop), true)
    },
    setup(g, step, s) {
      const P = findPlaces2(g)
      s.flag = false
      g.crew.riders = [g.crowd[0], g.crowd[4]]
      g.crew.paint = new THREE.Color(0x3a2a4a)
      rickshawRun(g, s, step)
      if (step === 4 || step === 5) bag(g, 'ground', P.bagSpot)
      else if (step >= 6) bag(g, 'bike')
    },
  },
  {
    id: 'm4',
    name: ['Ammi ka Paisa', "Ammi's Money"],
    theme: 'm4',
    needs: [],
    night: true,
    start: 'm4start',
    steps: [
      { kind: 'title', line: { kind: 'title', text: 'MISSION 4: AMMI KA PAISA', sub: "Seth ke unlock room mein chupke se ghuso aur 3 saboot ki photo lo. Guards ki nazar se bacho. (Sneak into Seth's unlock room and photograph 3 pieces of evidence. Stay out of the guards' sight.)" } },
      { kind: 'act', at: 'sims', r: 1.6, label: ['Photo lo', 'Take a photo', 'Photo'], obj: ['Saboot 1/3: SIM cards ka dher', 'Evidence 1 of 3: the stack of SIM cards'], done: (g) => { shutter(); g.flash() } },
      { kind: 'act', at: 'ledger', r: 1.5, label: ['Photo lo', 'Take a photo', 'Photo'], obj: ['Saboot 2/3: Seth ka khaata', "Evidence 2 of 3: Seth's ledger"], done: (g) => { shutter(); g.flash() } },
      { kind: 'act', at: 'accounts', r: 1.5, label: ['Photo lo', 'Take a photo', 'Photo'], obj: ['Saboot 3/3: bank accounts ki list', 'Evidence 3 of 3: the list of bank accounts'], done: (g) => { shutter(); g.flash() } },
      { kind: 'goto', at: 'out', r: 3, on: 'foot', obj: ['Chupke se bahar nikal jao', 'Slip back out'] },
      { kind: 'scene', scene: (g) => scene4(g), needs: [] },
    ],
    spots: (g) => layout(g).spots,
    pose(g) {
      const S = layout(g).spots
      return pose(S.m4start, face(S.m4start, findPlaces2(g).room), false)
    },
    setup(g, _step, s) {
      compound(g)
      const R = layout(g)
      const list = [new Guard(g.crowd[1], R.guardA, g.props, 10, 0.6, true), new Guard(g.crowd[2], R.guardB, g.props, 8, 0.6, true)]
      guards(g, s, list, [1, 2, 3, 4], ['Dekh liya!', 'Spotted! Back to the checkpoint.'])
    },
  },
  {
    id: 'm5',
    name: ['Double Game', 'Double Game'],
    theme: 'm5',
    needs: ['jaggu', 'rukhsana', 'police'],
    start: 'm5start',
    steps: [
      { kind: 'title', line: { kind: 'title', text: 'MISSION 5: DOUBLE GAME', sub: "Inspector Rukhsana ko photos do, Jaggu ki nazar se bach ke. (Give Inspector Rukhsana the photos without Jaggu seeing.)" } },
      { kind: 'act', at: 'meet', r: 1.8, hold: 2.5, label: ['Photos do', 'Hand over the photos', 'Give'], obj: ['Clock tower ke neeche Rukhsana ko photos do. Jaggu dekh na le!', "Give Rukhsana the photos under the clock tower. Don't let Jaggu see!"] },
      { kind: 'say', line: say('rukhsana', 'Inspector Rukhsana', 'Shabash. Seth ko shaq nahi hona chahiye. Uska kaam karte raho.', "Well done. Seth mustn't suspect a thing. Keep doing his work.") },
      { kind: 'text', who: 'Seth Ghaffar', color: NAME.seth, msg: ['Suzuki godown ke bahar khadi hai. Maal Saddar ke kinare truck tak le jao. Police se bach ke.', 'The Suzuki is outside the warehouse. Take the shipment to the truck at the edge of Saddar. Avoid the police.'] },
      { kind: 'goto', at: 'van', r: 3, on: 'foot', obj: ['Godown ke bahar Suzuki tak jao', 'Walk to the Suzuki outside the warehouse'], done: (g) => vanOn(g) },
      { kind: 'mount', obj: ['Suzuki mein baitho', 'Get in the Suzuki'] },
      { kind: 'goto', at: 'truck', r: 7, on: 'bike', obj: ['Maal truck tak pohnchao. Police patrol se door raho!', 'Take the shipment to the truck. Keep clear of police patrols!'] },
      { kind: 'scene', scene: (g) => scene5(g), needs: [] },
    ],
    spots: findPlaces2,
    pose(g, step) {
      const P = findPlaces2(g)
      if (step <= 3) return pose(P.m5start, face(P.m5start, P.meet), false)
      return pose(P.van, face(P.van, P.truck), step >= 5)
    },
    setup(g, step, s) {
      const P = findPlaces2(g)
      const ruk = stand(g, g.assets.rukhsana!, P.meet, face(P.meet, P.jag1) + 1.2)
      const jag = new Guard(g.assets.jaggu!, [P.jag1, P.jag2], g.props, 13, 0.65)
      guards(g, s, [jag], [1], ['Jaggu ne dekh liya!', 'Jaggu saw you with the inspector!'], () => Math.hypot(g.player.x - P.meet[0], g.player.z - P.meet[1]) < 9)
      s.tick((dt) => ruk.update(dt))
      g.police.addPatrol([P.pa1, P.pa2])
      g.police.addPatrol([P.pb1, P.pb2])
      truckProp = car(g, 'truck', 0xc8402a)
      const [ex, ez] = P.truck
      truckProp.position.set(ex, g.surface.height(ex, ez), ez)
      truckProp.rotation.y = Math.atan2(-0.916, 0.401) // facing out of Saddar
      g.props.add(truckProp)
      if (step <= 4) {
        vanProp = car(g, 'pickup', 0xe8e4da)
        vanProp.position.set(P.van[0], g.surface.height(...P.van), P.van[1])
        vanProp.rotation.y = face(P.van, P.truck)
        g.props.add(vanProp)
      } else vanOn(g, P)
    },
  },
  {
    id: 'm6',
    name: ['Keamari', 'Keamari'],
    theme: 'm6',
    needs: ['jaggu', 'seth', 'rukhsana', 'ammi'],
    level: 'keamari',
    night: true,
    start: 'start',
    steps: [
      { kind: 'title', line: { kind: 'title', text: 'MISSION 6: KEAMARI', sub: 'Container tak chupke se pohncho aur uski seal kaato. (Sneak to the container and cut its seal.)' } },
      { kind: 'text', who: 'Inspector Rukhsana', color: NAME.rukhsana, msg: ['Hum gate ke bahar hain. Container ki seal kaato, phir hum andar aate hain.', "We're outside the gate. Cut the container's seal, then we come in."] },
      { kind: 'act', at: 'target', r: 1.8, hold: 2, label: ['Seal kaato', 'Cut the seal', 'Cut'], obj: ['Neela container dhoondo aur seal kaato', 'Find the blue container and cut the seal'], done: () => sealSnap() },
      { kind: 'say', wait: false, line: say('jaggu', 'Jaggu', 'Oye! Tu?! Ruk ja!', 'Hey! You?! Stop right there!') },
      { kind: 'mount', obj: ['Bike tak bhaago!', 'Run to the bike!'] },
      { kind: 'goto', at: 'gate', r: 7, on: 'bike', obj: ['Containers ke beech se gate tak! Police wahan hai', 'Through the containers to the gate! The police are there'], done: (g) => { g.crew.clear(); sting('alert') } },
      { kind: 'scene', scene: (_g, s) => scene6(s), needs: ['seth', 'rukhsana', 'ammi'] },
      { kind: 'end' },
    ],
    spots(g) {
      if (g.levelName === 'saddar') return { start: findPlaces2(g).truck }
      return yard!.places
    },
    pose() {
      const Y = yard!
      return pose(Y.places.start, Y.heading, false)
    },
    setup(g, step, s) {
      const Y = yard!
      g.crew.riders = [g.assets.jaggu!]
      g.crew.paint = new THREE.Color(0xc62828)
      const list = Y.guards.map((p, i) => new Guard(g.crowd[i % g.crowd.length], p, g.props, 10, 0.6, true))
      guards(g, s, list, [1, 2], ['Guard ne dekh liya!', 'A guard spotted you! Back to the checkpoint.'])
      gateLights(g, s, Y.places.police, 6)
      const jp = Y.places.jaggu
      if (step <= 3) {
        const j = stand(g, g.assets.jaggu!, jp, face(jp, Y.places.target))
        s.tick((dt) => {
          j.update(dt)
          if (s.step >= 4 && j.root.parent) {
            j.root.removeFromParent()
            g.crew.setHeat(1, { x: jp[0], z: jp[1], heading: face(jp, [g.player.x, g.player.z]) })
            g.crew.zone = null
          }
        })
      } else if (step <= 5) g.crew.setHeat(1, { x: jp[0], z: jp[1], heading: face(jp, [g.player.x, g.player.z]) })
    },
  },
]

let vanProp: THREE.Object3D | null = null
function vanOn(g: Game, P = findPlaces2(g)) {
  vanProp?.removeFromParent()
  vanProp = null
  g.bike.setVan(vehicleMesh(vehicleModels().find((v) => v.name === 'pickup')!, new THREE.Color(0xe8e4da), g.material))
  if (g.player.state === 'walk') g.bike.place(P.van[0], P.van[1], face(P.van, P.truck), g.surface.height(...P.van))
}
