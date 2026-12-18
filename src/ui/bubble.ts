import * as THREE from 'three'
import type { Pair } from './hud'

// A speech bubble over someone's head (a vendor calling out, a shout for help), Roman Urdu with English under.
export class Bubble {
  private el = document.createElement('div')
  private at: THREE.Object3D | null = null
  private until = 0
  private v = new THREE.Vector3()

  constructor() {
    this.el.id = 'bubble'
    this.el.hidden = true
    document.body.append(this.el)
  }

  // who: the speaker's root (feet); the bubble sits above the head.
  say(line: Pair, who: THREE.Object3D, ms = 2800) {
    this.el.innerHTML = `${line[0]}<small>${line[1]}</small>`
    this.at = who
    this.until = performance.now() + ms
  }

  update(camera: THREE.Camera) {
    if (!this.at || performance.now() > this.until || !this.at.parent) {
      this.el.hidden = true
      this.at = null
      return
    }
    this.at.getWorldPosition(this.v)
    this.v.y += 2.05
    this.v.project(camera)
    const on = this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1
    this.el.hidden = !on
    if (on) this.el.style.transform = `translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight - 8}px) translate(-50%, -100%)`
  }
}
