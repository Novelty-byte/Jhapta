import { sting } from '../audio/sfx'
import type { Pair } from './hud'

// Phone messages (plan section 7): a phone slides in at the side with a chat bubble from Seth, Ammi or
// Rukhsana, Roman Urdu with the English under it. It stays long enough to read, or until tapped.
export class PhoneUI {
  private el: HTMLElement
  private timer = 0
  private done: (() => void) | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.id = 'phone'
    this.el.hidden = true
    this.el.addEventListener('pointerdown', () => this.hide())
    document.body.append(this.el)
  }

  // Shows the message; resolves when it goes away.
  message(from: string, color: string, msg: Pair): Promise<void> {
    this.hide()
    sting('message')
    const time = new Date()
    this.el.innerHTML = `<div class="top"><span>${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}</span><span>▮▮▮ 4G</span></div>
      <div class="from"><i style="background:${color}">${from[0]}</i><b></b></div>
      <div class="bubble"><p></p><small></small></div>`
    this.el.querySelector('b')!.textContent = from
    this.el.querySelector('.bubble p')!.textContent = msg[0]
    this.el.querySelector('.bubble small')!.textContent = msg[1]
    this.el.hidden = false
    requestAnimationFrame(() => this.el.classList.add('on'))
    const words = msg[1].split(/\s+/).length
    return new Promise((resolve) => {
      this.done = resolve
      this.timer = window.setTimeout(() => this.hide(), 2200 + words * 330)
    })
  }

  hide() {
    clearTimeout(this.timer)
    this.el.classList.remove('on')
    this.el.hidden = true
    const d = this.done
    this.done = null
    d?.()
  }
}
