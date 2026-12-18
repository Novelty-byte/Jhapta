import * as THREE from 'three'
import { GeoBuilder } from '../world/builder'
import { at, barricade, cone, drum } from '../world/props'
import { ROAD, WALK } from '../world/surface'
import { Avatar } from '../actors/character'
import { sting } from '../audio/sfx'
import type { Line } from '../ui/captions'
import { roadDir, snap, type Game, type Mission } from './runner'
import type { StoryScene } from './scene'
import type { Pose } from './save'

// Act 1 of the story (plan section 3): scene 1, mission 1 (Pehla Kaam), mission 2 (Naka), scene 2.
// All characters are fictional. Lines are Roman Urdu with the English under them.
const NAME = { shani: '#8cc8f0', seth: '#e9c46a', ammi: '#f2a7c3', police: '#c8b27a' }
const say = (who: keyof typeof NAME, label: string, text: string, sub: string): Line => ({ kind: 'say', who: label, color: NAME[who], text, sub })
const context = (text: string, sub: string): Line => ({ kind: 'context', text, sub })

const SETH_CALM = { mouthSmileLeft: 0.3, mouthSmileRight: 0.3, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, browDownLeft: 0.2, browDownRight: 0.2 }
const SLEEPING = { eyeBlinkLeft: 0.92, eyeBlinkRight: 0.92, browInnerUp: 0.3, mouthFrownLeft: 0.2, mouthFrownRight: 0.2 }

export const SCENE1: StoryScene = {
  id: 'scene1',
  actors: [
    { who: 'abbu', set: 'hospital', at: [0, 0.77, 0.88], heading: 0, lie: true, clip: 'Idle_Neutral', face: SLEEPING },
    { who: 'shani', set: 'hospital', at: [0.85, 0, -0.15], heading: -Math.PI / 2, face: 'worried', look: [0, 0.35] },
    { who: 'seth', set: 'stall', at: [0, 0.54, 0.95], heading: Math.PI, sit: 'lap', face: SETH_CALM, look: [0, -0.25] },
  ],
  beats: [
    { set: 'hospital', cam: [2.5, 1.8, 2.4], camTo: [1.9, 1.6, 1.7], look: [0, 0.8, -0.4], fov: 45,
      line: context('HOSPITAL. RAAT KE 11 BAJE.', 'Hospital, 11 at night.') },
    { set: 'hospital', cam: [-0.95, 1.4, 0.05], camTo: [-0.8, 1.35, -0.2], look: [0.35, 1.0, -0.5], fov: 38,
      line: context('Abbu ka ilaaj Seth Ghaffar ke paison se chal raha hai. Udhaar pe.', "Abbu's treatment runs on Seth Ghaffar's money. On loan.") },
    { set: 'stall', cam: [1.9, 1.8, 4.3], camTo: [1.2, 1.7, 3.3], look: [0, 1.5, 0], fov: 45,
      act: { shani: { set: 'stall', at: [0.25, 0, -0.55], heading: 0, face: 'neutral', look: [0, 0.1] } },
      line: context('SADDAR. RAAT 11:40.', 'Saddar, 11:40 PM.') },
    { set: 'stall', cam: [0.55, 1.45, -0.4], camTo: [0.42, 1.42, -0.2], look: [0, 1.22, 0.95], fov: 36, talk: 'seth',
      line: say('seth', 'Seth Ghaffar', 'Qarz ka hisaab, beta. Kaam karo, qarz khatam.', 'About the debt, son. Work for me, and the debt is gone.') },
    { set: 'stall', cam: [-0.35, 1.5, 0.95], camTo: [-0.25, 1.52, 0.7], look: [0.25, 1.55, -0.55], fov: 36,
      act: { shani: { phone: true, face: 'worried', look: [0.15, 0.05] } },
      line: say('ammi', 'Ammi (phone)', 'Beta, mera phone chheen liya kisi ne. Empress Market pe.', 'Son, someone snatched my phone. At Empress Market.') },
    { set: 'stall', cam: [0.1, 1.62, 0.55], look: [0.25, 1.6, -0.55], fov: 30, talk: 'shani',
      act: { shani: { face: 'determined', look: [0, 0] } },
      line: say('shani', 'Shani', 'Fikar na karo, Ammi. Main dekh lunga.', "Don't worry, Ammi. I'll take care of it.") },
  ],
}

export const SCENE2: StoryScene = {
  id: 'scene2',
  actors: [
    { who: 'seth', set: 'godown', at: [0, 0.51, -0.72], heading: 0, sit: 'table', face: 'neutral', look: [0, 0.3] },
    { who: 'shani', set: 'godown', at: [0.2, 0, 1.0], heading: Math.PI, face: 'neutral' },
  ],
  beats: [
    { set: 'godown', cam: [2.3, 2.0, 3.0], camTo: [1.7, 1.8, 2.4], look: [0, 0.9, -0.3], fov: 45,
      line: context('SETH KA GODOWN. BOHRI BAZAAR.', "Seth's warehouse, Bohri Bazaar.") },
    { set: 'godown', cam: [0.25, 1.22, 0.5], camTo: [0.18, 1.2, 0.32], look: [0, 1.15, -0.72], fov: 36, talk: 'seth',
      act: { seth: { face: SETH_CALM, look: [0.1, -0.45] } },
      line: say('seth', 'Seth Ghaffar', 'Tum kaam ke aadmi ho.', 'You get things done.') },
    { set: 'godown', cam: [-0.35, 1.45, -0.55], look: [0.2, 1.55, 1.0], fov: 36, talk: 'shani',
      act: { shani: { face: 'worried' } },
      line: say('shani', 'Shani', 'Qarz kitna baaqi hai, Seth?', 'How much of the debt is left, Seth?') },
    { set: 'godown', cam: [0.3, 1.22, 0.6], camTo: [0.15, 1.2, 0.35], look: [0, 1.15, -0.72], fov: 34, talk: 'seth',
      act: { seth: { face: 'smile', look: [0.1, -0.45] } },
      line: say('seth', 'Seth Ghaffar', 'Abhi bohat, beta. Abhi bohat.', 'Plenty, son. Plenty.') },
  ],
}

// --- places, found once on the real map (snapped to open road or footpath) ---
let places: Record<string, [number, number]> | null = null
export function findPlaces(g: Game) {
  if (places) return places
  const [tx, tz] = g.tower
  const spawn: [number, number] = [tx - 55.6, tz + 62.8] // the footpath by Empress Market, where the game starts
  const bag = snap(g, -28, 42, WALK)
  const lane = snap(g, -112, 214, ROAD, 1.5) // Seth's back lane in Bohri Bazaar
  const [ldx, ldz] = roadDir(g, lane[0], lane[1])
  const door = snap(g, lane[0] + ldx * 14, lane[1] + ldz * 14, ROAD, 1.5) // his warehouse door, along the lane
  const mid = snap(g, (bag[0] + lane[0]) / 2, (bag[1] + lane[1]) / 2, ROAD, 2)
  const [pdx, pdz] = roadDir(g, mid[0], mid[1])
  const naka = snap(g, -478, 180, ROAD, 2) // just short of Regal Chowk
  let [ndx, ndz] = roadDir(g, naka[0], naka[1])
  if (ndx * (lane[0] - naka[0]) + ndz * (lane[1] - naka[1]) < 0) { ndx = -ndx; ndz = -ndz } // towards where you come from
  places = {
    spawn, bag, lane, door,
    patrolA: snap(g, mid[0] - pdx * 24, mid[1] - pdz * 24, ROAD, 2),
    patrolB: snap(g, mid[0] + pdx * 24, mid[1] + pdz * 24, ROAD, 2),
    naka, nakaDir: [ndx, ndz],
    nakaCops: [naka[0] + ndx * 3, naka[1] + ndz * 3],
    nakaApproach: snap(g, naka[0] + ndx * 45, naka[1] + ndz * 45, ROAD, 2),
    zainab: snap(g, -101, 712, ROAD, 2),
  }
  return places
}
const face = (a: [number, number], b: [number, number]) => Math.atan2(b[0] - a[0], b[1] - a[1])
const pose = (p: [number, number], h: number, ride: boolean): Pose => ({ x: p[0], z: p[1], h, ride })

// --- props: the bag, the naka at Regal Chowk ---
let bagMesh: THREE.Object3D | null = null
export function bag(g: Game, where: 'ground' | 'bike', p?: [number, number]) {
  if (!bagMesh) {
    const m = new THREE.MeshStandardMaterial({ color: 0x1d2a3e, roughness: 0.8 })
    const b = new THREE.Group()
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.3, 4, 12).rotateZ(Math.PI / 2), m)
    body.position.y = 0.13
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0x111111 }))
    strap.position.y = 0.25
    b.add(body, strap)
    b.userData.prop = true
    bagMesh = b
  }
  if (where === 'bike') {
    g.bike.lean.add(bagMesh)
    bagMesh.position.set(0, 0.8, -0.62)
    bagMesh.rotation.set(0, 0, 0)
  } else {
    g.props.add(bagMesh)
    bagMesh.position.set(p![0], g.surface.height(p![0], p![1]), p![1])
    bagMesh.rotation.set(0, 0.6, 0)
  }
}
export function pickUp(g: Game) {
  sting('pickup')
  bag(g, 'bike')
  g.player.avatar.play('Interact', 0.1, 1.6)
}

function naka(g: Game, P: Record<string, [number, number]>) {
  const [nx, nz] = P.naka, [dx, dz] = P.nakaDir
  const Zv = new THREE.Vector3(dx, 0, dz), Yv = new THREE.Vector3(0, 1, 0), Xv = new THREE.Vector3().crossVectors(Yv, Zv)
  const m = new THREE.Matrix4().makeBasis(Xv, Yv, Zv).setPosition(nx, 0, nz)
  const geo = new GeoBuilder()
  for (let i = 0; i < 5; i++) barricade(geo, at(m, -4.6 + i * 2.3, 0, (i % 2) * 0.5))
  drum(geo, at(m, -6.2, 0, -0.6))
  drum(geo, at(m, 6.2, 0, -0.4))
  for (let i = 0; i < 5; i++) cone(geo, at(m, -4 + i * 2, 0, 4.5))
  const mesh = new THREE.Mesh(geo.build(), g.material)
  g.props.add(mesh)
  // a constable in front of the barrier, waving traffic down
  const c = new Avatar(g.assets.police!)
  const cx = nx + dx * 2 + Xv.x * 3.2, cz = nz + dz * 2 + Xv.z * 3.2
  c.root.position.set(cx, g.surface.height(cx, cz), cz)
  c.root.rotation.y = Math.atan2(dx, dz)
  c.expression('angry')
  g.props.add(c.root)
  return c
}

export const MISSIONS: Mission[] = [
  {
    id: 'm1',
    name: ['Pehla Kaam', 'First Job'],
    theme: 'm1',
    needs: ['police'],
    start: 'spawn',
    steps: [
      { kind: 'scene', scene: SCENE1, needs: ['seth', 'abbu'] },
      { kind: 'title', line: { kind: 'title', text: 'MISSION 1: PEHLA KAAM', sub: 'Bag uthao, Seth tak pohnchao. Police se door raho. (Pick up a bag, take it to Seth. Keep clear of the police.)' } },
      { kind: 'goto', at: 'bag', r: 1.8, on: 'foot', obj: ['Empress Market ke paas bag uthao', 'Pick up the bag by Empress Market'], done: pickUp },
      { kind: 'mount', obj: ['Bike par baitho', 'Get on the bike'] },
      { kind: 'goto', at: 'lane', r: 4, on: 'bike', obj: ['Bag Bohri Bazaar mein Seth ki gali pohnchao. Police ko mat chhoona!', "Take the bag to Seth's lane in Bohri Bazaar. Don't touch the police!"] },
      { kind: 'say', line: say('seth', 'Seth (phone)', 'Shabash, beta. Godown aa jao, agla kaam tayyar hai.', 'Well done, son. Come to the warehouse, the next job is ready.') },
    ],
    spots: findPlaces,
    pose(g, step, spot) {
      const P = findPlaces(g)
      if (step <= 2) return pose(P.spawn, face(P.spawn, g.tower), false)
      return pose(spot('bag'), face(P.bag, P.lane), step >= 4)
    },
    setup(g, step) {
      const P = findPlaces(g)
      if (step <= 2) bag(g, 'ground', P.bag)
      else bag(g, 'bike')
      g.police.addPatrol([P.patrolA, P.patrolB])
    },
  },
  {
    id: 'm2',
    name: ['Naka', 'The Checkpoint'],
    theme: 'm2',
    needs: ['police'],
    start: 'door',
    steps: [
      { kind: 'title', line: { kind: 'title', text: 'MISSION 2: NAKA', sub: 'Phones ka bag Regal Chowk ke paar le jao. (Take a bag of phones past Regal Chowk.)' } },
      { kind: 'goto', at: 'door', r: 3, obj: ['Godown se phones ka bag uthao', 'Pick up the bag of phones at the warehouse'], done: pickUp },
      { kind: 'mount', obj: ['Bike par baitho', 'Get on the bike'] },
      { kind: 'goto', at: 'naka', r: 16, on: 'bike', obj: ['Bag Regal Chowk ke paar pohnchao', 'Take the bag past Regal Chowk'] },
      { kind: 'say', wait: false, line: say('police', 'Constable', 'Ruko! Side pe lagao, bag kholo!', 'Stop! Pull over and open the bag!') },
      { kind: 'escape', from: 'nakaCops', hint: 'zainab', heat: 2, obj: ['Police se bacho! Zainab Market ki galiyon mein gum ho jao', 'Lose the police in the Zainab Market lanes'] },
      { kind: 'say', wait: false, line: say('seth', 'Seth (phone)', 'Naka lag gaya? Koi baat nahi. Maal wapas godown le aao.', 'A checkpoint? Never mind. Bring the goods back to the warehouse.') },
      { kind: 'goto', at: 'door', r: 4, on: 'bike', obj: ['Bag wapas Seth ke godown le jao', "Take the bag back to Seth's warehouse"] },
      { kind: 'scene', scene: SCENE2, needs: ['seth'] },
    ],
    spots: findPlaces,
    pose(g, step) {
      const P = findPlaces(g)
      if (step <= 2) {
        const [dx, dz] = roadDir(g, P.door[0], P.door[1])
        const p = snap(g, P.door[0] - dx * 6, P.door[1] - dz * 6, 0)
        return pose(p, face(p, P.door), false)
      }
      if (step <= 5) return pose(P.nakaApproach, face(P.nakaApproach, P.naka), true)
      return pose(P.zainab, face(P.zainab, P.door), true)
    },
    setup(g, step, s) {
      const P = findPlaces(g)
      if (step <= 1) bag(g, 'ground', P.door)
      else bag(g, 'bike')
      const c = naka(g, P)
      let waving = false
      s.tick((dt) => {
        const wave = s.step === 3 && Math.hypot(g.player.x - c.root.position.x, g.player.z - c.root.position.z) < 50
        if (wave !== waving) c.play(wave ? 'Wave' : 'Idle', 0.3)
        waving = wave
        if (Math.hypot(g.player.x - c.root.position.x, g.player.z - c.root.position.z) < 120) c.update(dt)
      })
    },
  },
]
