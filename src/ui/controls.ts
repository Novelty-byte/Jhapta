// The controls, opened from the menu: the keys and mouse on a computer, the stick and buttons on a phone.
// Each row: the keys (or buttons), then what they do in Roman Urdu and in English.
type Row = [keys: string, urdu: string, english: string]

const k = (...keys: string[]) => `<span>${keys.map((x) => `<kbd>${x}</kbd>`).join('')}</span>` // a group stays on one line
const or = (...groups: string[]) => groups.join('<i>or</i>')

const KEYS: [string, string, Row[]][] = [
  ['Paidal', 'On foot', [
    [or(k('W', 'A', 'S', 'D'), k('↑', '←', '↓', '→')), 'Chalo', 'Walk'],
    [k('Shift'), 'Bhaago (daba ke rakho)', 'Run (hold)'],
    [k('E'), 'Bike par baitho', 'Get on the bike (stand next to it)'],
  ]],
  ['Bike par', 'On the bike', [
    [or(k('W'), k('↑')), 'Race do', 'Throttle'],
    [or(k('S'), k('↓')), 'Brake, ruk kar peeche', 'Brake; once stopped, reverse'],
    [or(k('A', 'D'), k('←', '→')), 'Mudo', 'Steer'],
    [k('Space'), 'Hand brake', 'Hand brake (the back wheel slides)'],
    [k('E'), 'Utro', 'Get off (when slow)'],
  ]],
  ['Hamesha', 'Any time', [
    [k('F'), 'Kaam karo', 'Action, when the game shows one'],
    [k('Mouse drag'), 'Idhar udhar dekho', 'Look around'],
    [k('Esc'), 'Menu', 'Menu, and back'],
  ]],
  ['Kahani mein', 'In story scenes', [
    [or(k('Space'), k('Enter'), k('Click')), 'Agli line', 'Finish the line, then the next'],
    [k('Esc'), 'Scene chhodo', 'Skip the scene'],
  ]],
]

const TOUCH: [string, string, Row[]][] = [
  ['Chalna', 'Moving', [
    [k('Stick'), 'Chalo; bike par race, brake aur mudo', 'Walk; on the bike, up is throttle, down brakes, sideways steers'],
    [k('Run'), 'Bhaago; bike par brake', 'Run; on the bike, brake'],
    [k('Bike'), 'Bike par baitho ya utro', 'Get on or off the bike'],
    [k('Act'), 'Kaam karo', 'Action (shows when there is one)'],
    [k('Drag'), 'Screen par ungli phero: dekho', 'Drag on the screen to look around'],
    [k('☰'), 'Menu', 'Menu'],
  ]],
  ['Kahani mein', 'In story scenes', [
    [k('Tap'), 'Agli line', 'Finish the line, then the next'],
    [k('Skip'), 'Scene chhodo', 'Skip the scene'],
  ]],
]

export function openControls(touch: boolean): Promise<void> {
  return new Promise((resolve) => {
    const el = document.createElement('div')
    el.id = 'menu'
    const sections = (touch ? TOUCH : KEYS)
      .map(([ur, en, rows]) => `<h3>${ur}<small>${en}</small></h3><dl>${rows.map(([keys, u, e]) => `<dt>${keys}</dt><dd>${u}<small>${e}</small></dd>`).join('')}</dl>`)
      .join('')
    el.innerHTML = `
      <div class="panel controls" role="dialog" aria-label="Controls">
        <h1>JHAPTA</h1>
        <h2>Controls<small>${touch ? 'Stick and buttons' : 'Keyboard and mouse'}</small></h2>
        ${sections}
        <button type="button" class="close">Wapas <small>Back</small></button>
      </div>`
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
    el.querySelector<HTMLButtonElement>('.close')!.focus({ preventScroll: true }) // the list starts at the top
  })
}
