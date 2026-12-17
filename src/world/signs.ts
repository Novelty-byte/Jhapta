import * as THREE from 'three'
import { rng } from './builder'

// All businesses are fictional. Urdu in Nastaliq, some with an English line, as Saddar boards are.
const SIGNS: [string, string?][] = [
  ['غفار موبائل سینٹر', 'GHAFFAR MOBILE CENTRE'],
  ['موبائل ریپئرنگ', 'MOBILE REPAIRING'],
  ['جنرل اسٹور'],
  ['میڈیکل اسٹور', 'MEDICAL STORE'],
  ['الیکٹرونکس', 'ELECTRONICS'],
  ['نیو کلاتھ ہاؤس', 'NEW CLOTH HOUSE'],
  ['ماسٹر ٹیلرز', 'MASTER TAILORS'],
  ['چائے خانہ'],
  ['بریانی سینٹر', 'BIRYANI CENTRE'],
  ['فوٹو اسٹیٹ', 'PHOTOSTAT'],
  ['جوتا گھر', 'SHOE HOUSE'],
  ['عینک گھر', 'OPTICIANS'],
  ['ہارڈ ویئر اسٹور'],
  ['بیکری', 'BAKERS'],
  ['ایزی لوڈ یہاں دستیاب ہے'],
  ['پان شاپ'],
  ['کمپیوٹر', 'COMPUTERS'],
  ['گھڑی ساز', 'WATCH REPAIR'],
  ['کراکری ہاؤس', 'CROCKERY'],
  ['زیورات', 'JEWELLERS'],
  ['کتاب گھر', 'BOOK DEPOT'],
  ['ڈرائی کلینرز', 'DRY CLEANERS'],
  ['موٹر سائیکل پارٹس', 'MOTORCYCLE PARTS'],
  ['پرنٹنگ پریس'],
  ['اسٹار موبائل', 'STAR MOBILE'],
  ['کپڑا مارکیٹ'],
  ['شاہی ہوٹل', 'SHAHI HOTEL'],
  ['موبائل اسیسریز', 'MOBILE ACCESSORIES'],
]

const COLORS: [string, string][] = [
  ['#b3261e', '#fff6e8'], ['#1d5a2a', '#fff6e8'], ['#123f86', '#ffd24d'], ['#f2c21b', '#9b1b14'],
  ['#efeae0', '#173f86'], ['#1b1b1b', '#ffd24d'], ['#d9620f', '#fff6e8'], ['#6a1b1b', '#fff6e8'], ['#0e5e55', '#fff6e8'],
]

// Sheet layout: signs fill rows of four; the row under them holds the AC unit and two plain patches.
// Adding signs adds rows, so nothing is drawn over the utility row.
const W = 2048
const CW = 512
const CH = 128
const UY = Math.ceil(SIGNS.length / 4) * CH
const H = UY + 128
export const SIGN_COUNT = SIGNS.length
export const URDU_FONT = '"Noto Nastaliq Urdu"'

export type UvRect = [number, number, number, number] // u0, v0, u1, v1

const rectUv = (x: number, y: number, w: number, h: number): UvRect => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]

export const signUv = (i: number) => rectUv((i % 4) * CW, Math.floor(i / 4) * CH, CW, CH)
export const AC_UV = rectUv(0, UY, 128, 128)
export const PLAIN_UV = rectUv(140, UY + 4, 100, 100)
export const DARK_UV = rectUv(270, UY + 4, 100, 100)

function fit(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, size: number, maxW: number) {
  let px = size
  ctx.font = font(px)
  while (ctx.measureText(text).width > maxW && px > 12) ctx.font = font(--px)
  return px
}

function draw(ctx: CanvasRenderingContext2D) {
  const rand = rng(0.37)
  ctx.clearRect(0, 0, W, H)
  SIGNS.forEach(([ur, en], i) => {
    const x = (i % 4) * CW
    const y = Math.floor(i / 4) * CH
    const [bg, fg] = COLORS[(i * 5 + 3) % COLORS.length]
    ctx.save()
    ctx.translate(x, y)
    const g = ctx.createLinearGradient(0, 0, 0, CH)
    g.addColorStop(0, bg)
    g.addColorStop(1, shade(bg, -0.18))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, CW, CH)
    ctx.strokeStyle = shade(bg, -0.35)
    ctx.lineWidth = 6
    ctx.strokeRect(3, 3, CW - 6, CH - 6)
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    const urduFont = (px: number) => `700 ${px}px ${URDU_FONT}, serif`
    const enFont = (px: number) => `bold ${px}px Arial, Helvetica, sans-serif`
    if (!en) {
      ctx.direction = 'rtl'
      fit(ctx, ur, urduFont, 50, CW - 50)
      ctx.fillText(ur, CW / 2, 78)
    } else if (i % 2 === 0) {
      ctx.direction = 'ltr'
      fit(ctx, en, enFont, 46, CW - 40)
      ctx.fillText(en, CW / 2, 52)
      ctx.direction = 'rtl'
      fit(ctx, ur, urduFont, 30, CW - 80)
      ctx.fillText(ur, CW / 2, 104)
    } else {
      ctx.direction = 'rtl'
      fit(ctx, ur, urduFont, 42, CW - 60)
      ctx.fillText(ur, CW / 2, 66)
      ctx.direction = 'ltr'
      fit(ctx, en, enFont, 22, CW - 60)
      ctx.fillText(en, CW / 2, 110)
    }
    // weathering: sun fade, dust from the bottom, specks
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = `rgba(235,225,205,${0.08 + rand() * 0.14})`
    ctx.fillRect(0, 0, CW, CH)
    const d = ctx.createLinearGradient(0, CH * 0.4, 0, CH)
    d.addColorStop(0, 'rgba(70,55,40,0)')
    d.addColorStop(1, `rgba(70,55,40,${0.25 + rand() * 0.25})`)
    ctx.fillStyle = d
    ctx.fillRect(0, 0, CW, CH)
    for (let k = 0; k < 140; k++) {
      ctx.fillStyle = `rgba(60,48,36,${rand() * 0.25})`
      ctx.fillRect(rand() * CW, rand() * CH, 1 + rand() * 3, 1 + rand() * 3)
    }
    ctx.restore()
  })

  // split AC outdoor unit: casing, fan grille, side vents
  ctx.save()
  ctx.translate(0, UY)
  ctx.fillStyle = '#d8d3c6'
  ctx.fillRect(0, 0, 128, 128)
  ctx.fillStyle = '#2a2826'
  ctx.beginPath()
  ctx.arc(52, 64, 44, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#77736b'
  ctx.lineWidth = 2
  for (let r = 10; r < 44; r += 7) {
    ctx.beginPath()
    ctx.arc(52, 64, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  for (let k = 0; k < 9; k++) ctx.fillRect(104, 18 + k * 10, 18, 4)
  ctx.fillStyle = 'rgba(80,60,40,0.35)'
  ctx.fillRect(0, 100, 128, 28)
  ctx.restore()
  ctx.fillStyle = '#bdb6a8'
  ctx.fillRect(130, UY, 120, 128)
  ctx.fillStyle = '#1c1a18'
  ctx.fillRect(260, UY, 120, 128)
}

export function createSignAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  draw(ctx)
  // Redraw once the Urdu font has loaded so the signs use Nastaliq.
  const font = new FontFace('Noto Nastaliq Urdu', 'url(/fonts/NotoNastaliqUrdu.ttf)', { weight: '400 700' })
  const ready = font
    .load()
    .then((f) => {
      document.fonts.add(f)
      draw(ctx)
      texture.needsUpdate = true
    })
    .catch((e) => console.warn('Urdu font failed to load', e))
  return { texture, ready }
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.round(Math.min(255, Math.max(0, c + c * k)))
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`
}

