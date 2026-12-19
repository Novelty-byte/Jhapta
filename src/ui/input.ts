// Keyboard and touch controls, read once per frame.
// Desktop: WASD / arrows, Shift run, Space brake, E get on or off, F action, drag to look.
// Phone: joystick on the left, buttons on the right, drag the free screen to look.
export class Input {
  readonly touch = matchMedia('(pointer: coarse)').matches
  move = { x: 0, y: 0 } // x right, y forward, each -1..1
  run = false
  brake = false
  look = 0 // horizontal drag since the last frame, in pixels
  lastLook = -1e9 // time of the last drag, ms

  private keys = new Set<string>()
  private taps = new Set<string>()
  private stick = { x: 0, y: 0 }
  private held = new Set<string>()
  private buttons = new Map<string, HTMLElement>()

  constructor(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.keys.add(e.code)
      if (e.code === 'KeyE') this.taps.add('use')
      if (e.code === 'KeyF') this.taps.add('action')
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.keys.clear())
    this.bind(canvas)
    if (this.touch) this.buildTouch()
  }

  // Drag to look: mouse with a button down, or a finger that didn't start on a control. On the game's canvas,
  // moved to the new one when a quality change replaces the renderer.
  private canvas: HTMLCanvasElement | null = null
  private dragId: number | null = null
  private dragX = 0
  private onDown = (e: PointerEvent) => {
    if (this.dragId !== null) return
    this.dragId = e.pointerId
    this.dragX = e.clientX
    try { this.canvas?.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
  }
  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.dragId) return
    this.look += e.clientX - this.dragX
    this.dragX = e.clientX
    this.lastLook = performance.now()
  }
  private onEnd = (e: PointerEvent) => {
    if (e.pointerId === this.dragId) this.dragId = null
  }
  bind(canvas: HTMLCanvasElement) {
    const pairs = [['pointerdown', this.onDown], ['pointermove', this.onMove], ['pointerup', this.onEnd], ['pointercancel', this.onEnd]] as const
    for (const [ev, fn] of pairs) this.canvas?.removeEventListener(ev, fn)
    for (const [ev, fn] of pairs) canvas.addEventListener(ev, fn)
    this.canvas = canvas
    this.dragId = null
  }

  private buildTouch() {
    const root = document.createElement('div')
    root.id = 'touch'
    root.innerHTML = `
      <div class="stick"><div class="knob"></div></div>
      <button type="button" class="btn use" data-b="use" aria-label="Bike: get on or off">Bike</button>
      <button type="button" class="btn run" data-b="run" aria-label="Run, or brake on the bike">Run</button>
      <button type="button" class="btn action" data-b="action" hidden>Act</button>`
    document.body.append(root)

    const stick = root.querySelector<HTMLElement>('.stick')!
    const knob = root.querySelector<HTMLElement>('.knob')!
    let id: number | null = null
    let cx = 0, cy = 0
    const R = 48
    stick.addEventListener('pointerdown', (e) => {
      id = e.pointerId
      const r = stick.getBoundingClientRect()
      cx = r.left + r.width / 2
      cy = r.top + r.height / 2
      try { stick.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
      moveStick(e)
    })
    const moveStick = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      let dx = e.clientX - cx, dy = e.clientY - cy
      const d = Math.hypot(dx, dy)
      if (d > R) { dx *= R / d; dy *= R / d }
      knob.style.transform = `translate(${dx}px, ${dy}px)`
      this.stick.x = dx / R
      this.stick.y = -dy / R
    }
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = null
      knob.style.transform = ''
      this.stick.x = this.stick.y = 0
    }
    stick.addEventListener('pointermove', moveStick)
    stick.addEventListener('pointerup', endStick)
    stick.addEventListener('pointercancel', endStick)

    for (const b of root.querySelectorAll<HTMLElement>('.btn')) {
      const name = b.dataset.b!
      this.buttons.set(name, b)
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        try { b.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
        this.held.add(name)
        this.taps.add(name)
        b.classList.add('down')
      })
      const up = () => {
        this.held.delete(name)
        b.classList.remove('down')
      }
      b.addEventListener('pointerup', up)
      b.addEventListener('pointercancel', up)
    }
  }

  // Labels for the touch buttons (they change between walking and riding).
  label(name: string, text: string) {
    const b = this.buttons.get(name)
    if (b && b.textContent !== text) b.textContent = text
  }

  // Shows or hides a touch button (the mission action button shows only when there's something to do).
  show(name: string, on: boolean) {
    const b = this.buttons.get(name)
    if (b) b.hidden = !on
  }

  update() {
    const k = this.keys
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)
    const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
    this.move.x = Math.max(-1, Math.min(1, kx + this.stick.x))
    this.move.y = Math.max(-1, Math.min(1, ky + this.stick.y))
    this.run = k.has('ShiftLeft') || k.has('ShiftRight') || this.held.has('run')
    this.brake = k.has('Space') || this.held.has('run')
  }

  tapped(name: 'use' | 'action') {
    const t = this.taps.has(name)
    this.taps.delete(name)
    return t
  }

  // Call at the end of each frame.
  endFrame() {
    this.look = 0
    this.taps.clear()
  }
}
