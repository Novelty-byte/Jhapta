// End screen (plan sections 3 and 10): "If your phone is snatched", then the credits. English with Roman Urdu;
// the English is plan section 10 word for word. The numbers were checked on 16 Dec 2026 and again on 19 Dec 2026.
const link = (url: string) => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`
const STEPS: [string, string][] = [
  ['<b>Report it to CPLC (Karachi):</b> call <b>1102</b> (24/7), or 021-35662222 / 021-35682222, and give your phone\'s IMEI number. CPLC saves it in its database of snatched phones.',
    'CPLC ko 1102 pe call karein aur IMEI number batayein.'],
  ['<b>Report it to the police:</b> call <b>15</b> and get an FIR or a copy of your application. PTA asks for it.',
    '15 pe call karein, FIR ya application ki copy lein.'],
  [`<b>Block the phone with PTA:</b> file a complaint on PTA's Complaint Management System, ${link('https://complaint.pta.gov.pk')}, under "Stolen Mobile Handset / IMEI Related Complaint". You need the IMEI (it's on the phone's box), the SIM numbers last used, brand, model and colour, your CNIC details, where and when it happened, and the FIR number. PTA helpline: <b>0800-55055</b>.`,
    'PTA ki website pe complaint karein, phone block ho jayega.'],
  ['<b>Protect your money:</b> call your mobile operator from any phone to block your SIM, then call your bank and mobile wallet and ask them to block your digital channels and cards. Under State Bank rules, call-centre agents can block them straight away with your consent, before full verification, even if you call from another number.',
    'Pehle SIM band karwayein, phir bank aur wallet ko call karein.'],
  [`<b>Never buy a snatched phone:</b> before buying a used phone, text its IMEI to <b>8484</b> or check it on ${link('https://dirbs.pta.gov.pk')} to see if it was reported stolen.`,
    'Purana phone lene se pehle IMEI 8484 pe bhej ke check karein.'],
  ['<b>Do it today:</b> dial <b>*#06#</b> to see your IMEI and save it somewhere other than your phone.',
    'Aaj hi *#06# milayein aur IMEI kahin aur likh lein.'],
]

const CREDITS = [
  ['Jhapta', 'A story of Saddar, Karachi. All characters, gangs and businesses are fictional.'],
  ['Map data', '© OpenStreetMap contributors, ODbL (Saddar and Keamari).'],
  ['Textures', 'ambientCG, CC0: Asphalt031, Concrete036, Plaster007, PaintedPlaster016, Concrete034, Bricks084, PavingStones128, Ground103, Metal041B, CorrugatedSteel005, Grass004. Poly Haven, CC0: sandstone_blocks_08, worn_corrugated_iron, rusty_metal_sheet (Empress Market, modelled for this game in Blender).'],
  ['Characters', 'Built with MPFB (MakeHuman for Blender) from the MakeHuman system assets, CC0 (bodies, skins, eyes, eyebrows, eyelashes, hair, clothes, shoes, teeth, tongue). Face expressions: faceunits01 ARKit face shapes by Mika Suominen, CC0. Animation: Quaternius Ultimate Modular Men clips, CC0. Kameez and dupatta made in the build script.'],
  ['Voices', 'Eenu and Umaima.'],
  ['Font', 'Noto Nastaliq Urdu, SIL Open Font License 1.1.'],
  ['Sounds', 'BigSoundBank, CC0: #281, #603, #3030, #2987, #906, #257, #260, #2520, #3594. Music, stings, sirens and the typing click are made in code.'],
  ['Modelled in Blender', 'The traffic (buses, cars, rickshaws, pickups), the goods truck, AC units, roof water tanks, chhatris, the street lights and the handcarts at the stalls, made for this game (no outside assets).'],
  ['Built in code', 'Bikes, the cars and buses parked at roadblocks, stalls, laundry, wires, street lamps, trees, grass, the container yard and the story sets.'],
  ['Made with', 'Three.js, Vite and TypeScript, for the Banao Express buildathon.'],
]

// Resolves with what the player picked: ride around Saddar, or the chapter list.
export function showEnding(): Promise<'roam' | 'menu'> {
  const el = document.createElement('div')
  el.id = 'ending'
  el.innerHTML = `<div class="panel">
    <h2>Agar aapka phone chheen liya jaye</h2>
    <h1>If your phone is snatched</h1>
    <ol>${STEPS.map(([en, ur]) => `<li><p>${en}</p><small>${ur}</small></li>`).join('')}</ol>
    <div class="row"><button type="button" class="next">Credits ›</button></div>
  </div>`
  document.body.append(el)
  requestAnimationFrame(() => el.classList.add('on'))
  return new Promise((resolve) => {
    el.querySelector('.next')!.addEventListener('click', () => {
      const p = el.querySelector('.panel')!
      p.innerHTML = `<h2>Shukriya</h2><h1>Credits</h1>
        <dl>${CREDITS.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
        <div class="row"><button type="button" data-go="roam">Saddar mein ghoomo <small>Free roam</small></button>
        <button type="button" data-go="menu">Kahani chuno <small>Chapter select</small></button></div>`
      p.scrollTop = 0
      for (const b of p.querySelectorAll<HTMLButtonElement>('[data-go]'))
        b.addEventListener('click', () => {
          el.remove()
          resolve(b.dataset.go as 'roam' | 'menu')
        })
    })
  })
}
