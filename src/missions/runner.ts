import * as THREE from 'three'
import type { Player } from '../actors/player'
import type { Bike } from '../actors/bike'
import type { CharacterAsset } from '../actors/character'
import type { FollowCam } from '../camera'
import type { Collision } from '../world/collision'
import type { Surface } from '../world/surface'
import type { Music, Theme } from '../audio/music'
import { sting } from '../audio/sfx'
import type { Captions, Line } from '../ui/captions'
import type { Hud, Pair } from '../ui/hud'
import type { Marker } from './marker'
import type { Police } from './police'
import type { ScenePlayer, StoryScene } from './scene'
import { loadSave, writeSave, type Pose } from './save'

// Missions are lists of steps written as data (plan section 4): story scene, mission title, a line of dialogue,
// go to a place (on foot or on the bike), get on the bike, lose the police. Every step is a checkpoint: failing
// puts Shani back where the step began. Progress is saved at each checkpoint.
export type Need = 'police' | 'seth' | 'abbu'

export interface Game {
  player: Player
  bike: Bike
  cam: FollowCam
  collision: Collision
  surface: Surface
  material: THREE.Material
  police: Police
  marker: Marker
  captions: Captions
  music: Music
  hud: Hud
  scenes: ScenePlayer
  props: THREE.Group // mission props, cleared when the mission ends or restarts
  assets: Partial<Record<Need | 'shani', CharacterAsset>>
  need(names: Need[]): Promise<void>
  tower: [number, number]
}

export type Step =
  | { kind: 'scene'; scene: StoryScene; needs: Need[] }
  | { kind: 'title'; line: Line }
  | { kind: 'say'; line: Line; wait?: boolean }
  | { kind: 'goto'; at: string; r: number; on?: 'foot' | 'bike'; obj: Pair; done?: (g: Game, s: Story) => void }
  | { kind: 'mount'; obj: Pair }
  | { kind: 'escape'; from: string; hint: string; heat: number; obj: Pair }

export interface Mission {
  id: string
  name: Pair
  theme: Theme
  needs: Need[]
  start: string // the free-roam marker that starts it
  steps: Step[]
  spots(g: Game): Record<string, [number, number]>
  pose(g: Game, step: number, spot: (n: string) => [number, number]): Pose // where a step starts without a checkpoint
  setup(g: Game, step: number, s: Story): void // props and patrols from this step on
}

// Nearest open point to (x, z) at least `clear` metres from walls; want: 2 road, 1 footpath, 0 either.
export function snap(g: Game, x: number, z: number, want = 0, clear = 1) {
  for (let r = 0; r <= 80; r += 1.5)
    for (let i = 0, n = Math.max(1, Math.round(r * 2)); i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
      const k = g.surface.kind(px, pz)
      if (!(want ? k === want : k !== 0) || g.collision.inside(px, pz)) continue
      if (g.collision.resolve({ x: px, z: pz }, clear) === 0) return [px, pz] as [number, number]
    }
  return [x, z] as [number, number]
}

// The direction of the longest clear stretch of road through (x, z), as a unit vector.
export function roadDir(g: Game, x: number, z: number): [number, number] {
  let best = 0, bd: [number, number] = [1, 0]
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI
    const dx = Math.cos(a), dz = Math.sin(a)
    let run = 0
    for (const s of [1, -1])
      for (let d = 2; d < 60; d += 2) {
        if (g.surface.kind(x + dx * d * s, z + dz * d * s) !== 2) break
        run += 2
      }
    if (run > best) { best = run; bd = [dx, dz] }
  }
  return bd
}

export class Story {
  mission: Mission | null = null
  step = 0
  save = loadSave()
  private g: Game
  private missions: Mission[]
  private spotCache = new Map<string, Record<string, [number, number]>>()
  private pose: Pose | null = null
  private gen = 0
  private wait: (() => boolean) | null = null
  private resolveWait: (() => void) | null = null
  private failing = false
  private armed = false // the free-roam marker only starts a mission once you have walked into it
  private ticks: ((dt: number) => void)[] = []

  constructor(g: Game, missions: Mission[]) {
    this.g = g
    this.missions = missions
  }

  get list() {
    return this.missions
  }

  // the next mission not yet finished
  get next() {
    return this.missions.find((m) => !this.save.done.includes(m.id)) ?? null
  }

  spot(m: Mission, name: string) {
    let s = this.spotCache.get(m.id)
    if (!s) this.spotCache.set(m.id, (s = m.spots(this.g)))
    return s[name] ?? [0, 0]
  }

  // Something to run every frame while the mission is on (a constable waving, say); cleared with the props.
  tick(fn: (dt: number) => void) {
    this.ticks.push(fn)
  }

  async start(id: string, step = 0, pose?: Pose) {
    const m = this.missions.find((x) => x.id === id)
    if (!m) return
    const gen = ++this.gen
    this.reset()
    this.mission = m
    this.step = Math.max(0, Math.min(m.steps.length - 1, step))
    const needs = new Set(m.needs)
    for (const s of m.steps.slice(this.step)) if (s.kind === 'scene') s.needs.forEach((n) => needs.add(n))
    await this.g.need([...needs])
    if (gen !== this.gen) return
    this.g.music.play(m.theme)
    this.place(pose ?? m.pose(this.g, this.step, (n) => this.spot(m, n)))
    m.setup(this.g, this.step, this)
    this.run(gen)
  }

  // Back to the last checkpoint.
  restart() {
    const m = this.mission
    if (!m) return
    const gen = ++this.gen
    this.reset()
    this.mission = m
    this.place(this.pose ?? m.pose(this.g, this.step, (n) => this.spot(m, n)))
    m.setup(this.g, this.step, this)
    this.run(gen)
  }

  // Leave the mission: free roam.
  quit() {
    ++this.gen
    this.reset()
    this.mission = null
    this.armed = false
    this.g.music.play('roam')
  }

  fail(msg: Pair) {
    if (!this.mission || this.failing) return
    this.failing = true
    sting('fail')
    this.g.hud.show(msg[0], msg[1], 'bad', 2200)
    const gen = ++this.gen
    this.wait = null
    setTimeout(() => {
      this.failing = false
      if (gen === this.gen) this.restart()
    }, 1800)
  }

  private reset() {
    const g = this.g
    this.wait = null
    this.resolveWait = null
    this.failing = false
    g.captions.clear()
    g.police.clear()
    g.police.zone = null
    g.marker.hide()
    g.hud.objective(null)
    g.props.clear()
    for (const c of [...g.bike.lean.children]) if (c.userData.prop) c.removeFromParent() // the bag on the carrier
    this.ticks = []
  }

  private place(p: Pose) {
    const g = this.g
    g.player.reset(p.x, p.z, p.h, p.ride, g.surface, g.collision)
    g.cam.yaw = p.h
  }

  private async run(gen: number) {
    const m = this.mission!
    while (this.step < m.steps.length) {
      this.checkpoint()
      await this.exec(m.steps[this.step], gen)
      if (gen !== this.gen) return
      this.step++
    }
    this.complete(m)
  }

  private checkpoint() {
    const p = this.g.player
    this.pose = { x: p.x, z: p.z, h: p.heading, ride: p.state === 'ride' }
    this.save.at = { m: this.mission!.id, step: this.step, pose: this.pose }
    writeSave(this.save)
  }

  private until(check: () => boolean) {
    return new Promise<void>((resolve) => {
      this.wait = check
      this.resolveWait = resolve
    })
  }

  private exec(s: Step, gen: number): Promise<void> {
    const g = this.g
    const m = this.mission!
    switch (s.kind) {
      case 'scene':
        g.hud.hideAll(true)
        g.hud.objective(null)
        return g.scenes.play(s.scene, g.assets).then(() => g.hud.hideAll(false))
      case 'title':
        g.captions.show(s.line)
        return Promise.resolve()
      case 'say': {
        sting('message')
        const p = g.captions.show(s.line)
        return s.wait === false ? Promise.resolve() : p
      }
      case 'goto': {
        const [x, z] = this.spot(m, s.at)
        g.marker.show(x, z, g.surface.height(x, z), s.r)
        g.hud.objective(s.obj)
        return this.until(() => {
          const p = g.player
          if (s.on === 'foot' && p.state !== 'walk') return false
          if (s.on === 'bike' && p.state !== 'ride') return false
          return Math.hypot(p.x - x, p.z - z) < s.r
        }).then(() => {
          g.marker.hide()
          if (gen === this.gen) s.done?.(g, this)
        })
      }
      case 'mount':
        g.hud.objective(s.obj)
        return this.until(() => {
          const b = g.bike
          if (g.player.state === 'walk') g.marker.show(b.x, b.z, b.y, 1.2)
          else g.marker.hide()
          return g.player.state === 'ride'
        }).then(() => g.marker.hide())
      case 'escape': {
        const [fx, fz] = this.spot(m, s.from)
        const [hx, hz] = this.spot(m, s.hint)
        const p = g.player
        g.police.setHeat(s.heat, { x: fx, z: fz, heading: Math.atan2(p.x - fx, p.z - fz) })
        g.police.zone = { x: hx, z: hz, r: 140 }
        g.marker.show(hx, hz, g.surface.height(hx, hz), 6)
        g.hud.objective(s.obj)
        sting('alert')
        return this.until(() => g.police.heat === 0).then(() => {
          g.marker.hide()
          g.police.zone = null
          g.hud.show('Bach gaye!', 'You lost them', 'good')
        })
      }
    }
  }

  private complete(m: Mission) {
    if (!this.save.done.includes(m.id)) this.save.done.push(m.id)
    this.save.at = null
    writeSave(this.save)
    sting('pass')
    this.g.hud.show('KAAM HO GAYA', `${m.name[1]}: mission passed`, 'good', 3500)
    this.quit()
  }

  update(dt: number) {
    const g = this.g
    if (this.wait?.()) {
      const r = this.resolveWait
      this.wait = null
      this.resolveWait = null
      r?.()
    }
    for (const t of this.ticks) t(dt)
    g.music.setChase(Math.min(1, g.police.heat / 2))
    g.hud.heat(g.police.heat, g.police.lost)
    // free roam: the marker for the next mission
    if (!this.mission && !g.scenes.playing) {
      const n = this.next
      if (!n) return void g.marker.hide()
      const [x, z] = this.spot(n, n.start)
      if (!g.marker.visible) g.marker.show(x, z, g.surface.height(x, z), 3)
      const d = Math.hypot(g.player.x - x, g.player.z - z)
      if (d > 5) this.armed = true
      if (this.armed && d < 3) {
        const p = g.player
        this.start(n.id, 0, { x: p.x, z: p.z, h: p.heading, ride: p.state === 'ride' })
      }
    }
  }
}
