import type { Settings } from '../missions/save'

// Settings (plan sections 3, 5, 12 and 13), opened from the menu: music and sound-effects volume, Low/High
// quality and the English subtitles. Every change applies at once (onChange) and is saved with the progress.
// shown: the quality in use now (with 'auto', until the player picks one, it follows the device).
export function openSettings(s: Settings, shown: () => 'high' | 'low', onChange: () => void): Promise<void> {
  return new Promise((resolve) => {
    const el = document.createElement('div')
    el.id = 'menu'
    el.innerHTML = `
      <div class="panel settings" role="dialog" aria-label="Settings">
        <h1>JHAPTA</h1>
        <h2>Settings<small>Sound, quality and subtitles</small></h2>
        <label class="set">Music<small>Music</small><input type="range" min="0" max="100" step="5" data-k="music"></label>
        <label class="set">Awaazein<small>Sound effects</small><input type="range" min="0" max="100" step="5" data-k="sfx"></label>
        <div class="set">Graphics<small>Quality</small><span class="seg"><button type="button" data-q="low">Low</button><button type="button" data-q="high">High</button></span></div>
        <div class="set">English subtitles<small>Angrezi tarjuma</small><span class="seg"><button type="button" data-e="1">On</button><button type="button" data-e="0">Off</button></span></div>
        <button type="button" class="close">Wapas <small>Back</small></button>
      </div>`
    const sync = () => {
      for (const b of el.querySelectorAll<HTMLButtonElement>('[data-q]')) b.classList.toggle('on', b.dataset.q === shown())
      for (const b of el.querySelectorAll<HTMLButtonElement>('[data-e]')) b.classList.toggle('on', (b.dataset.e === '1') === s.english)
    }
    for (const r of el.querySelectorAll<HTMLInputElement>('input[type=range]')) {
      const k = r.dataset.k as 'music' | 'sfx'
      r.value = String(Math.round(s[k] * 100))
      r.addEventListener('input', () => {
        s[k] = Number(r.value) / 100
        onChange()
      })
    }
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-q]'))
      b.addEventListener('click', () => {
        s.quality = b.dataset.q as 'high' | 'low'
        onChange()
        sync()
      })
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-e]'))
      b.addEventListener('click', () => {
        s.english = b.dataset.e === '1'
        onChange()
        sync()
      })
    sync()
    const close = () => {
      el.remove()
      removeEventListener('keydown', key)
      resolve()
    }
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape') close()
    }
    el.querySelector('.close')!.addEventListener('click', close)
    addEventListener('keydown', key)
    document.body.append(el)
    el.querySelector<HTMLInputElement>('input')?.focus()
  })
}
