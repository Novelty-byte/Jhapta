// Mission HUD: the objective (Roman Urdu with English under it), police heat as 0 to 3 siren icons,
// short banners (mission passed, caught), money and Izzat, and the chapter menu (open from the start, plan section 1).
const SIREN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18v-6a6 6 0 0 1 12 0v6z"/><rect x="3" y="18" width="18" height="3" rx="1"/><path d="M12 1v3M3.5 4.5l2 2M20.5 4.5l-2 2" stroke-width="2" stroke-linecap="round"/></svg>`

export type Pair = [string, string] // Roman Urdu, English

export class Hud {
  private obj: HTMLElement
  private heatEl: HTMLElement
  private banner: HTMLElement
  private bannerTimer = 0
  private lastHeat = -1
  private walletEl: HTMLElement
  private watchEl: HTMLElement
  private lastWatch = -1
  menu: HTMLButtonElement

  constructor() {
    const root = document.createElement('div')
    root.id = 'mission-hud'
    root.innerHTML = `
      <button type="button" class="menu-btn" aria-label="Menu: chapters">☰</button>
      <p class="objective" hidden></p>
      <p class="wallet" hidden></p>
      <div class="heat" hidden>${SIREN.repeat(3)}</div>
      <div class="banner" hidden></div>
      <div class="watch" hidden><div class="edge"></div><p><span class="calm">Kisi ko shak hua!<small>Someone is getting suspicious</small></span><span class="hot">Guard dekh raha hai!<small>A guard can see you</small></span><b><i></i></b></p></div>`
    document.body.append(root)
    this.obj = root.querySelector('.objective')!
    this.heatEl = root.querySelector('.heat')!
    this.banner = root.querySelector('.banner')!
    this.menu = root.querySelector('.menu-btn')!
    this.walletEl = root.querySelector('.wallet')!
    this.watchEl = root.querySelector('.watch')!
  }

  // How close the nearest guard is to spotting you, 0..1: a filling bar and a red edge round the screen.
  watch(level: number) {
    const q = Math.round(Math.min(1, level) * 40) / 40
    if (q === this.lastWatch) return
    this.lastWatch = q
    this.watchEl.hidden = q <= 0
    this.watchEl.style.setProperty('--w', String(q))
    this.watchEl.classList.toggle('high', q >= 0.5)
  }

  // Money and Izzat (shown once there is any).
  wallet(money: number, izzat: number) {
    this.walletEl.hidden = !money && !izzat
    this.walletEl.textContent = `Rs ${money.toLocaleString('en-PK')} · Izzat ${izzat}`
  }

  objective(o: Pair | null) {
    this.obj.hidden = !o
    if (o) this.obj.innerHTML = `${o[0]}<small>${o[1]}</small>`
  }

  // n: heat 0..3; losing: 0..1 of the way to losing a level (the icons blink faster as it fills)
  heat(n: number, losing: number) {
    if (n !== this.lastHeat) {
      this.heatEl.hidden = n === 0
      this.heatEl.querySelectorAll('svg').forEach((s, i) => s.classList.toggle('on', i < n))
      this.lastHeat = n
    }
    this.heatEl.classList.toggle('losing', losing > 0.05)
  }

  // A big line in the middle of the screen for a moment.
  show(main: string, sub: string, kind: 'good' | 'bad', ms = 2600) {
    this.banner.className = `banner ${kind}`
    this.banner.innerHTML = `${main}<small>${sub}</small>`
    this.banner.hidden = false
    clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => (this.banner.hidden = true), ms)
  }

  // Story scenes hide the HUD, minimap and touch controls.
  hideAll(hide: boolean) {
    document.body.classList.toggle('cinema', hide)
  }
}

export interface MenuItem {
  id: string
  label: Pair
  done?: boolean
}

// Shows a list of choices and resolves with the chosen id (or 'close').
export function openMenu(title: Pair, items: MenuItem[], closable: boolean): Promise<string> {
  return new Promise((resolve) => {
    const el = document.createElement('div')
    el.id = 'menu'
    el.innerHTML = `
      <div class="panel" role="dialog" aria-label="${title[1]}">
        <h1>JHAPTA</h1>
        <h2>${title[0]}<small>${title[1]}</small></h2>
        <ul></ul>
        ${closable ? '<button type="button" class="close">Wapas <small>Back</small></button>' : ''}
        <p class="osm">© OpenStreetMap contributors</p>
      </div>`
    const ul = el.querySelector('ul')!
    for (const it of items) {
      const li = document.createElement('li')
      const b = document.createElement('button')
      b.type = 'button'
      b.innerHTML = `${it.label[0]}${it.done ? ' <span class="tick">✓</span>' : ''}<small>${it.label[1]}</small>`
      b.addEventListener('click', () => done(it.id))
      li.append(b)
      ul.append(li)
    }
    const done = (id: string) => {
      el.remove()
      removeEventListener('keydown', key)
      resolve(id)
    }
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && closable) done('close')
    }
    el.querySelector('.close')?.addEventListener('click', () => done('close'))
    addEventListener('keydown', key)
    document.body.append(el)
    el.querySelector<HTMLButtonElement>('ul button')?.focus()
  })
}
