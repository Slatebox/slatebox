// The tools of a trade on a shelf: what a price list shows of the place it hangs in. Our own things and bottles. Also: a snapshot
// of one thing where a person has not put their photo yet.
import { circle, cut, drawTwig, group, oval, path, polar, r1, rect, scenic, seeded, twig } from './pens.mjs'
import { art, contrast, mix } from '../lib/theme.mjs'
import { wide } from '../lib/flow.mjs'
import { tile } from './bold.mjs'
import { noteFont } from '../../../common/note-fonts.mjs'
import { legible } from '../../things/paint.mjs'

export const tones = (c) => ({ t1: mix(c.main, c.paper, 0.18), t2: mix(c.main, c.paper, 0.46), t3: mix(c.main, c.paper, 0.76), t4: mix(c.main, c.paper, 0.89), a1: mix(c.accent, c.paper, 0.12), a2: mix(c.accent, c.paper, 0.5), s1: mix(c.sun, c.paper, 0.1), s2: mix(c.sun, c.paper, 0.6), wood1: mix(c.wood, c.paper, 0.22), wood2: mix(c.wood, '#000000', 0.12) })
const INK = { A: 'main', B: 'a1', C: 's2', L: 's1', D: 'deep', K: 'deep', W: 'paper', F: 's1', P: 'paper' }, DARK = { A: 't1', B: 'accent', C: 't3', L: 'a2', D: 'deep', K: 'deep', W: 't3', F: 'a1', P: 't4' }
/** One of our things in this page's colors. turn: its body in the second color. */
// (what is pale in a thing of its own must still be seen on a pale wall)
const PALE = { globe: 's1', scissors: 't2', envelope: 's1' }
// fur: the color an animal has by their words, in place of the page's own
// ground: the name of the color behind it
export function inked(p, name, turn = false, fur = null, ground = 'paper') {
  // (what is brown in life is brown here: a bear, a loaf; a hand has the color of a hand)
  const one = THINGS[name], [hue, second] = [one.hue].flat(), own = { ...(PALE[name] && { C: PALE[name] }), ...(hue === 28 && { A: 'wood1' }), ...(hue === 46 && ground !== 's1' && { A: 's1', L: 'a1' }), ...(second === 28 && { B: 'skin' }), ...(name === 'dog' && { B: 'wood2' }), ...(second === 125 && { B: 'leaf' }) }, a = { ...INK, ...(turn && { A: 'a1', B: 'main' }), ...own }, b = { ...DARK, ...(turn && { A: 'accent', B: 't1' }), ...((hue === 28 || (hue === 46 && ground !== 's1')) && { A: 'wood2' }), ...(second === 28 && { B: 'wood1' }) }, hexOf = (n) => p.fill(n).match(/#[0-9a-f]{6}/)[0], clear = legible(one, a, hexOf, hexOf(ground), ['s2', 'paper', 's1', 't2', 'a2', 'a1', 'main', 'accent', 'deep'])
  return one.marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, l, t) => { if (fur && (l === 'A' || l === 'B')) return `${key}="${t === '-' || l === 'B' ? mix(fur, '#1a1c22', 0.22) : fur}"`; if (fur && (l === 'K' || l === 'D')) return `${key}="${mix(fur, '#1a1c22', 0.74)}"`; const n = clear(l, t === '-' ? b[l] : t === '+' ? { main: 't2', a1: 'a2', s1: 's2' }[a[l]] ?? a[l] : a[l]); return `${key}="${hexOf(n)}" data-sb-token-${key}="${n}"` })
}
// what stands on the shelf beside our things, 0, 0 in the middle of its foot
const own = {
  pump: (p, a = 't2', b = 'main') => rect(-19, -72, 38, 72, p.fill(a), 7) + rect(4, -72, 15, 72, p.fill('deep', 0.13), 7) + rect(-19, -50, 38, 27, p.fill('paper')) + path('M-11 -42H11M-11 -35H5', p.line(b, 2.4)) + rect(-8, -82, 16, 11, p.fill(b), 2) + rect(-2.4, -94, 4.8, 13, p.fill(b)) + path('M-20 -98H10a4 4 0 0 1 4 4v3H-12l-8 2Z', p.fill(b)),
  jar: (p, a = 'a2', b = 'accent') => rect(-24, -42, 48, 42, p.fill(a), 6) + rect(10, -42, 14, 42, p.fill('deep', 0.12), 6) + rect(-26, -54, 52, 14, p.fill(b), 3) + rect(-24, -28, 48, 13, p.fill('paper')),
  towels: (p) => [['t3', 0], ['s2', 17], ['a2', 34]].map(([c, y]) => rect(-40, -18 - y, 80, 17, p.fill(c), 8) + path(`M-32 ${-9.5 - y}H26`, p.line('deep', 1.4, 0.3)) + circle(34, -9.5 - y, 3.4, p.fill('deep', 0.18))).join(''),
  vase: (p) => { const next = seeded(9); return [[[0, -44], [-4, -86], [-22, -124], [-24, -150]], [[0, -44], [4, -92], [12, -140], [8, -172]], [[0, -44], [10, -78], [32, -104], [46, -128]]].map((pts) => drawTwig(p, twig(pts, { n: 6, long: [24, 14], wide: 0.3, stem: [2.6, 1], start: 0.3, next }), { stem: 't1', up: 't2', down: 't1' })).join('') + path('M-13 -56H13C10 -46 26 -36 26 -20C26 -6 16 0 0 0C-16 0 -26 -6 -26 -20C-26 -36 -10 -46 -13 -56Z', p.fill('a1')) + path('M4 -56H13C10 -46 26 -36 26 -20C26 -6 16 0 0 0C18 -12 14 -38 4 -56Z', p.fill('deep', 0.14)) },
  candle: (p) => rect(-15, -46, 30, 46, p.fill('s2'), 4) + rect(3, -46, 12, 46, p.fill('deep', 0.1), 4) + path('M0 -46V-54', p.line('deep', 2)) + path('M0 -76C4 -67 9 -63 7 -57C5 -51 -5 -51 -7 -57C-9 -63 -3 -66 0 -76Z', p.fill('s1')),
  bottles: (p) => [[-22, 88, 't1'], [6, 66, 'a1'], [30, 78, 's1']].map(([x, h, c]) => rect(x - 12, -h + 18, 24, h - 18, p.fill(c), 4) + rect(x + 2, -h + 18, 10, h - 18, p.fill('deep', 0.13), 4) + rect(x - 5, -h + 6, 10, 14, p.fill(c)) + rect(x - 7, -h, 14, 9, p.fill('deep'), 2) + rect(x - 12, -h * 0.55, 24, 15, p.fill('paper'))).join(''),
  books: (p) => [[-26, 62, 14, 'main'], [-11, 70, 16, 'a1'], [6, 56, 12, 's1'], [19, 66, 14, 't2']].map(([x, h, w, c]) => rect(x - w / 2, -h, w, h, p.fill(c), 1.5) + rect(x - w / 2, -h * 0.82, w, 5, p.fill('paper', 0.8))).join(''),
}
/** What each trade keeps on its shelf: our things by name and height, and the bottles between them; x from the left in shares. hang: from hooks above. */
export const TRADES = {
  plain: { says: 'A row of plain round and square shapes', stand: [], hang: [] },
  nails: { says: 'Nail polish, a hand with painted nails, towels and a green twig in a vase on a shelf', stand: ['@paintednails', '@nailpolish', 'vase', 'towels', 'jar', 'pump'], hang: [] },
  makeup: { says: 'A shelf with makeup, bottles, a brush and a green twig in a vase', stand: ['@makeup', 'vase', 'bottles', 'jar', 'towels'], hang: ['brush'] },
  yard: { says: 'A mower, a watering can and a plant on a shelf', stand: ['@mower', '@wateringcan', '@plant'], hang: [] },
  cars: { says: 'A small car, a bucket with suds, a tire and bottles on a shelf', stand: ['@car', '@bucket', '@tire', 'bottles', '@toolbox'], hang: [] },
  paint: { says: 'A can of paint, a ladder, a roller and a brush on a shelf', stand: ['@paintcan', '@ladder', '@roller', '@brush'], hang: [] },
  bakes: { says: 'Bread, a pie, cookies and a jar of jam on a shelf', stand: ['@bread', '@jam', '@cupcake', '@pie'], hang: [] },
  gym: { says: 'A dumbbell, towels, a ball and a clock on a shelf', stand: ['@dumbbell', 'towels', '@volleyball', '@clock', 'pump'], hang: [] },
  toys: { says: 'A teddy bear, books, a puzzle and a ball on a shelf', stand: ['@teddybear', 'books', '@ball', '@puzzle', '@plant'], hang: [] },
  photos: { says: 'A camera, books, a plant and a clock on a shelf', stand: ['@camera', 'books', '@plant', '@clock'], hang: [] },
  hair: { says: 'A shelf with a comb, bottles, towels, scissors and a green twig in a vase', stand: ['vase', 'pump', 'bottles', 'towels', 'jar'], hang: ['scissors', 'comb', 'mirror'] },
  calm: { says: 'A shelf with a candle, towels, oils and a green twig in a vase', stand: ['candle', 'towels', 'vase', 'bottles', 'jar', 'pump'], hang: [] },
  tools: { says: 'A shelf with a bucket, a box and tools on hooks', stand: ['@bucket', 'pump', '@box', 'jar', '@plant'], hang: ['wrench', 'hammer', 'brush'] },
  clean: { says: 'A shelf with a bucket, soap, towels and brushes', stand: ['@bucket', 'pump', 'towels', 'bottles', '@plant', 'jar'], hang: [] },
  lessons: { says: 'A shelf with books, a globe, pencils and a plant', stand: ['books', '@globe', '@pencils', 'vase', '@clock'], hang: [] },
  music: { says: 'A shelf with a guitar, records and a plant', stand: ['@drum', 'books', '@record', 'vase', '@trumpet'], hang: ['guitar'] },
  pets: { says: 'A cat and a dog on a shelf with bottles and towels', stand: ['@dog', 'pump', 'towels', '@cat', 'bottles'], hang: [] },
  sewing: { says: 'A shelf with yarn, buttons and a plant', stand: ['@yarn', 'jar', '@quilt', 'vase', '@box'], hang: ['scissors', 'shirt'] },
  repair: { says: 'A bicycle and tools on a shelf', stand: ['@bike', 'jar', 'bottles', '@bucket'], hang: ['wrench', 'tools'] },
}
// (a trade none of ours belongs to: shapes that say nothing false of it)
const ROW = [['quarter', 'main', 's1', 'a1', 0], ['leaf', 't3', 'main', 's1', 1], ['half', 's2', 'a1', 'main', 0], ['rings', 'main', 't3', 's1', 2], ['dot', 't4', 'a1', 'paper', 0], ['quarter', 's1', 'main', 'a1', 2], ['leaf', 'a1', 'paper', 's1', 0], ['half', 't3', 'main', 's1', 0]]
function row(p, W, H) {
  // (square, in one row or as many as there is height for)
  const rows = Math.max(1, Math.round(H / (W / 7))), high = H / rows, n = Math.max(3, Math.round(W / high)), side = W / n
  return Array.from({ length: rows }, (_, k) => k).map((k) => Array.from({ length: n }, (_, i) => { const [kind, a, b, d, turn] = ROW[(i + k * 3) % ROW.length]; return tile(p, kind, i * side, k * high, side, high, [a, b, d], turn, [i + 1 < n ? 1 : 0, k + 1 < rows ? 1 : 0]) }).join('')).join('')
}
export function shelf(p, W, H, { trade = 'plain' } = {}) {
  if (trade === 'plain') return row(p, W, H)
  const t = TRADES[trade], all = t.stand, wide = (n) => (n[0] === '@' ? 0.62 * Math.min(1.7, THINGS[n.slice(1)].w / THINGS[n.slice(1)].h) + 0.25 : { vase: 0.62, pump: 0.42, bottles: 0.72, towels: 0.78, jar: 0.5, candle: 0.4, books: 0.62 }[n])
  // (on a tall wall a little smaller, so that three things stand there and not two far apart)
  const three = 40 + 116 * all.slice(0, 3).reduce((sum, n) => sum + wide(n), 0), s = (H / 196) * (t.hang.length ? 1 : Math.max(0.7, Math.min(1, W / three / (H / 196)))), y = H - 15 * s
  const hung = t.hang.filter((n) => THINGS[n]), tall = 96 * s, spans = hung.map((n) => (THINGS[n].w / THINGS[n].h) * Math.min(tall, (62 * s * THINGS[n].h) / THINGS[n].w)), rail = hung.length ? spans.reduce((a, b) => a + b, 0) + (hung.length - 1) * 26 * s + 36 * s : 0
  const room = W - 40 * s - (rail ? rail + 24 * s : 0), unit = 116 * s, list = []
  // each once, as many as the shelf holds; the tools hang from a rail at its right end
  let used = 0
  for (let i = 0; i < all.length; i++) { const n = all[i], w = wide(n) * unit; if (used + w > room) continue; list.push([n, w, i]); used += w }
  const gap = list.length > 1 ? (room - used) / (list.length - 1) : 0
  let x = 20 * s, marks = ''
  for (const [n, w, i] of list) { const cx = x + w / 2; marks += n[0] === '@' ? (() => { const o = THINGS[n.slice(1)], k = Math.min((104 * s) / o.h, w / o.w); return `<g transform="translate(${r1(cx - (o.w * k) / 2)} ${r1(y - o.h * k)}) scale(${k.toFixed(4)})">${inked(p, n.slice(1), i % 2 === 1)}</g>` })() : group(own[n](p), `translate(${r1(cx)} ${r1(y)}) scale(${r1(s * 100) / 100})`); x += w + gap }
  if (rail) {
    let hx = W - 18 * s - rail + 18 * s; const ry = Math.max(16 * s, y - 158 * s)
    marks += rect(W - 18 * s - rail, ry, rail, 5 * s, p.fill('wood2'), 2.5 * s) + hung.map((n, i) => { const o = THINGS[n], k = spans[i] / o.w, at = hx, down = n === 'scissors'; hx += spans[i] + 26 * s; return path(`M${r1(at + spans[i] / 2)} ${r1(ry + 3 * s)}v${r1(18 * s)}`, p.line('deep', 2.2 * s)) + `<g transform="translate(${r1(at)} ${r1(ry + 18 * s)}) scale(${k.toFixed(4)})${down ? ` rotate(90) translate(0 ${r1(-(o.w + o.h) / 2)})` : ''}">${inked(p, n, i % 2 === 0)}</g>` }).join('')
  }
  return marks + rect(0, y, W, 9 * s, p.fill('wood1'), 1.5 * s) + rect(0, y + 6 * s, W, 3 * s, p.fill('wood2')) + path(`M${r1(W * 0.1)} ${r1(y + 9 * s)}v${r1(6 * s)}M${r1(W * 0.9)} ${r1(y + 9 * s)}v${r1(6 * s)}`, p.line('wood2', 5 * s))
}
export const shelfOf = (trade, o) => scenic(shelf, TRADES[trade].says, { ...o, trade, more: tones })

/** Our drawing of the thing in place of a photo: large, on a sun, as a good poster would show it. */
// (a bee is yellow, and stands on a light sun so that it is seen)
const GOLDEN = new Set(['bee', 'duck'])
/** What a thing lies on there: the sun, and a light field for what is golden itself. */
export const fieldOf = (name, color) => (!GOLDEN.has(name) ? 's1' : contrast(color.paper, '#000000') > 8 ? 'paper' : 'ink')
export const portrait = (id, name, fur = null) => (x, y, w, h, c) => {
  const cc = { ...c, color: { ...c.color, ...tones(c.color) } }, p = brushesOf(cc.color), one = THINGS[name], k = Math.min((w * 0.72) / one.w, (h * 0.84) / one.h), foot = h * 0.93, r = Math.min(w * 0.42, h * 0.47)
  const rays = Array.from({ length: 36 }, (_, i) => { const [ax, ay] = polar(w / 2, h * 0.52, i * 10, r * 1.08), [bx, by] = polar(w / 2, h * 0.52, i * 10, Math.hypot(w, h)); return cut(ax, ay, bx, by, 3.2 * c.u) }).join('')
  return art(id, 'Picture', [x, y, w, h], [0, 0, w, h], rect(0, 0, w, h, p.fill('t3')) + path(rays, p.fill('paper', 0.5)) + circle(w / 2, h * 0.52, r, p.fill(fieldOf(name, cc.color))) + rect(0, foot - h * 0.035, w, h, p.fill('t2')) + oval(w / 2, foot, one.w * k * 0.5, h * 0.025, p.fill('deep', 0.3)) + `<g transform="translate(${r1((w - one.w * k) / 2)} ${r1(foot - one.h * k)}) scale(${k.toFixed(4)})">${inked(p, name, false, GOLDEN.has(name) ? cc.color.s1 : name === 'cat' || name === 'stripedcat' || name === 'dog' ? fur : null, fieldOf(name, cc.color))}</g>`, one.says, cc)
}
/** The place of their photo until they put one in: our drawing of the thing, or plain color for a page that is quiet. */
export const waiting = (d, color, name = d.thing) => (x, y, w, h, c) => (name && !d.quiet ? { ...portrait('picture', name, d.fur)(x, y, w, h, c), part: 'Photo', slot: 'picture' } : { id: 'picture', part: 'Photo', slot: 'picture', x, y, w, h, style: { backgroundColor: c.color[color] } })
import { brushes as brushesOf } from './pens.mjs'
import { THINGS } from '../../things/index.mjs'
const PHOTO = { en: 'Your photo here', es: 'Aquí va tu foto', pt: 'Sua foto aqui', fr: 'Votre photo ici', de: 'Hier kommt dein Foto hin' }
/**
 * A place that asks for their photo, where the photo is the point (a lost pet, a car for sale): a dashed frame, a camera, "Your photo here", and
 * our drawing of the thing over it. empty: there is no drawing, so it is a page only for somebody who has a photo. All one drawing, so the words go with it when the photo comes.
 */
export const photoPlace = (d, name = d.thing) => (x, y, w, h, c) => {
  const cc = { ...c, color: { ...c.color, ...tones(c.color) } }, p = brushesOf(cc.color), one = !d.quiet && THINGS[name], s = Math.min(w / 560, h / 380), says = PHOTO[d.lang] ?? PHOTO.en, f = { family: 'Libre Franklin', weight: 700, italic: false, spacing: 0 }
  const size = Math.min(40 * s, (w * 0.62) / wide(f, says)), base = h * (one ? 0.9 : 0.56), long = wide(f, says) * size, cam = size * 1.25, left = (w - long - cam * 1.35) / 2, e = 15 * s, room = base - size * 1.55 - e * 1.6
  const k = one ? Math.min((w * 0.62) / one.w, room / one.h) : 0, foot = base - size * 1.45, fur = GOLDEN.has(name) ? cc.color.s1 : /cat$|^dog/.test(name) ? d.fur : null
  const camera = `<g transform="translate(${r1(left)} ${r1(base - cam * 0.83)}) scale(${(cam / 100).toFixed(4)})">${path('M8 22H28L36 8H64L72 22H92Q100 22 100 30V78Q100 86 92 86H8Q0 86 0 78V30Q0 22 8 22Z', p.fill('main'))}${circle(50, 53, 23, p.fill('t4'))}${circle(50, 53, 14, p.fill('main'))}</g>`
  const letters = path(noteFont(f).draw(says, left + cam * 1.35, base, size, 0).d, p.fill('main'))
  return { ...art('picture', 'Photo', [x, y, w, h], [0, 0, w, h], rect(0, 0, w, h, p.fill('t4')) + (one ? circle(w / 2, foot - one.h * k * 0.5, Math.min(w * 0.3, one.h * k * 0.62), p.fill('t3')) + `<g transform="translate(${r1((w - one.w * k) / 2)} ${r1(foot - one.h * k)}) scale(${k.toFixed(4)})">${inked(p, name, false, fur)}</g>` : '') + `<rect x="${r1(e)}" y="${r1(e)}" width="${r1(w - 2 * e)}" height="${r1(h - 2 * e)}" rx="${r1(10 * s)}" ${p.line('t1', 3.4 * s)} stroke-dasharray="${r1(15 * s)} ${r1(10 * s)}"/>` + camera + letters, says, cc), slot: 'picture', ...(!one && { empty: true }) }
}
