import { typeClick } from '../audio/sfx'
import type { Music } from '../audio/music'
import { speak, type Voice } from '../audio/voice'

// Typed captions (plan section 13): Roman Urdu typed out at about 35 letters a second with a click per letter,
// the English subtitle under it, then held long enough to read (1 s plus a little per word).
// context: top, sets the scene. say: bottom, speaker's name in colour. title: mission start, top centre.
// A line with a recording (audio/voice.ts) plays it as it starts and stays up until the voice ends.
export interface Line {
  kind: 'context' | 'say' | 'title'
  text: string
  sub?: string
  who?: string
  color?: string
}

const CPS = 35

export function readTime(l: Line) {
  const words = (l.sub ?? l.text).split(/\s+/).length
  return l.text.length / CPS + 1 + words * 0.22
}

export class Captions {
  private el: HTMLElement
  private music: Music
  private timer = 0
  private done: (() => void) | null = null
  private finishTyping: (() => void) | null = null
  private voice: Voice | null = null
  private voiceTimer = 0
  onType: ((typing: boolean) => void) | null = null

  constructor(music: Music) {
    this.music = music
    this.el = document.createElement('div')
    this.el.id = 'captions'
    document.body.append(this.el)
  }

  get typing() {
    return this.finishTyping !== null
  }

  // Types the line, holds it, and resolves when it's time for the next one (or when advanced).
  show(l: Line): Promise<void> {
    this.clear()
    const box = document.createElement('div')
    box.className = `cap ${l.kind}`
    if (l.who) {
      const who = document.createElement('b')
      who.textContent = l.who
      who.style.color = l.color ?? '#e9c46a'
      box.append(who)
    }
    const text = document.createElement('p')
    const sub = document.createElement('small')
    sub.textContent = l.sub ?? ''
    sub.hidden = true
    box.append(text, sub)
    this.el.append(box)

    return new Promise<void>((resolve) => {
      this.done = resolve
      let n = 0
      const voice = (this.voice = speak(l.text, !!l.who?.includes('(phone)')))
      const end = performance.now() + (voice ? voice.duration * 1000 : 0)
      const hold = () => {
        this.finishTyping = null
        const left = end - performance.now()
        if (left > 0) this.voiceTimer = window.setTimeout(() => this.quiet(), left)
        else this.quiet()
        text.textContent = l.text
        sub.hidden = !l.sub
        clearInterval(this.timer)
        this.timer = window.setTimeout(() => this.next(), Math.max((readTime(l) - l.text.length / CPS) * 1000, left + 400))
      }
      this.finishTyping = hold
      this.music.duck(true)
      this.onType?.(true)
      this.timer = window.setInterval(() => {
        n++
        text.textContent = l.text.slice(0, n)
        if (!voice && l.text[n - 1] && l.text[n - 1] !== ' ') typeClick()
        if (n >= l.text.length) hold()
      }, 1000 / CPS)
    })
  }

  // Tap, click or Space: finishes the line being typed; when it's already typed, goes to the next one.
  advance() {
    if (this.finishTyping) this.finishTyping()
    else this.next()
  }

  // The line has finished typing and its voice (if any) has ended: the music comes back up.
  private quiet() {
    clearTimeout(this.voiceTimer)
    this.voice = null
    this.music.duck(false)
    this.onType?.(false)
  }

  // Cuts a voice short (the line was skipped or replaced).
  private hush() {
    if (!this.voice) return
    this.voice.stop()
    this.quiet()
  }

  private next() {
    clearTimeout(this.timer)
    this.hush()
    const d = this.done
    this.done = null
    d?.()
  }

  clear() {
    clearInterval(this.timer)
    clearTimeout(this.timer)
    this.hush()
    if (this.finishTyping) {
      this.finishTyping = null
      this.music.duck(false)
      this.onType?.(false)
    }
    this.el.replaceChildren()
    const d = this.done
    this.done = null
    d?.()
  }

  // In story scenes the captions sit in the letterbox bars.
  cinema(on: boolean) {
    this.el.classList.toggle('cinema', on)
  }
}
