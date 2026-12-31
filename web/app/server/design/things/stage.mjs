// One of our drawings, set on a page: large and whole, a few in a row, a pattern of tiles, a border. The drawing has an area of its
// own (a band of the page, a panel in another color, a disc), and the words get the rest (`zone`: the page's margins in hundredths),
// so no word ever stands on it. Drawn the way the model writes a drawing, colors by name, in the groups back, main and small. Pure.
import { distance, hslOf, shade } from '../color.mjs'
import { lettersFor, painted } from './paint.mjs'
import { THINGS } from './index.mjs'

const MOST_PARTS = 850, MOST_LETTERS = 90_000 // inside drawing.mjs's own limits
const f = (n) => Math.round(n * 10) / 10
const rect = (x, y, w, h, fill) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"/>`
const disc = (x, y, r, fill) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"/>`
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
/** A thing inside a box, whole, standing on its floor, hung from its top or in its middle. → { svg, x, y, w, h } */
function put(key, box, letters, { stand = 'middle', across = 0.5, turn = 0, turned = false } = {}) {
  const thing = THINGS[key], k = Math.min(box.w / thing.w, box.h / thing.h), w = thing.w * k, h = thing.h * k
  const x = box.x + (box.w - w) * across, y = stand === 'floor' ? box.y + box.h - h : stand === 'top' ? box.y : box.y + (box.h - h) / 2
  return { svg: `<g transform="translate(${f(x)} ${f(y)})${turn ? ` rotate(${turn} ${f(w / 2)} ${f(h / 2)})` : ''} scale(${Math.round(k * 1000) / 1000})">${painted(thing, letters, { turned })}</g>`, x, y, w, h }
}
const tile = (key) => ({ ...THINGS[key], ratio: THINGS[key].w / THINGS[key].h })

/** A color of the design for a panel or a disc: apart from the page, and one our drawing stands out on (pale: a white thing, which must stay white). */
export function panelOf(colors, { quiet = false, pale = false, hue = null } = {}) {
  const hex = (name) => { if (name[0] === '#') return name; const [slot, tone] = name.split('-'); return tone ? shade(colors[slot], tone) : colors[slot] }
  const names = quiet ? ['page-light', 'page-dark', 'second', 'main'] : ['second', 'main', 'loud', 'second-light', 'main-light', 'page-light', 'page-dark']
  const score = (name) => { const { A, C, W, own } = lettersFor(colors, name, { hue }); return (pale && C !== W ? -300 : 0) - (/-/.test(A) ? 90 : 0) + (own ? 90 : 0) + Math.min(distance(hex(name), colors.page), 160) + Math.min(distance(hex(A), hex(name)), 200) - names.indexOf(name) * 14 }
  return names.filter((name) => distance(hex(name), colors.page) >= 40).sort((a, b) => score(b) - score(a))[0] ?? 'second'
}
/** What a thing stands on along the foot of a page: a plain floor, or water. */
function floor(W, H, high, fill, water) {
  if (!water) return rect(0, H - high, W, high + 1, fill)
  const n = Math.max(4, Math.round(W / (high * 1.5))), step = W / n, y = H - high
  return `<path d="M0 ${f(y)}${Array.from({ length: n }, () => `q${f(step / 4)} ${f(-high * 0.22)} ${f(step / 2)} 0t${f(step / 2)} 0`).join('')}V${H + 1}H0Z" fill="${fill}"/>`
}

/** How much of a page the drawing may have beside these words. */
export function shareFor(words) {
  const rest = words.filter(({ level }) => level !== 'headline'), letters = words.reduce((sum, { text }) => sum + text.length, 0)
  const n = rest.length + Math.max(0, letters - 90) / 40
  return n <= 2 ? 0.52 : n <= 4 ? 0.46 : n <= 6 ? 0.4 : n <= 8 ? 0.32 : n <= 11 ? 0.25 : 0.18
}

const WAYS = {
  // one, large and whole, along the foot of the page
  low({ W, H }, key, colors, share, { friend }) {
    const thing = tile(key), water = thing.sits === 'water', back = lettersFor(colors, 'page', { hue: THINGS[key].hue }), ground = floorOf(colors), base = H * 0.075, tall = H * share
    if (['hang', 'air'].includes(thing.sits)) return null
    const wide = Math.min(W * 0.86, tall * thing.ratio), high = wide / thing.ratio
    const narrow = wide < W * 0.44, sink = base * (water ? 0.9 : 0.55), box = { x: narrow && friend ? W * 0.5 : (W - wide) / 2, y: H - sink - high, w: wide, h: high }
    const main = put(key, box, back, { stand: 'floor' })
    const other = narrow && friend ? put(friend, { x: W * 0.08, y: H - sink - high * 0.72, w: W * 0.38, h: high * 0.72 }, back, { stand: 'floor', across: 1, turned: true }) : null
    return { back: water ? '' : floor(W, H, base, ground, false), main: main.svg, small: other?.svg ?? '', front: water ? floor(W, H, base * 1.5, ground, true) : '', zone: { bottom: ((sink + high) / H) * 100 + 4 } }
  },
  // one in a panel of its own over the words
  high({ W, H }, key, colors, share, { friend, quiet }) {
    const thing = tile(key), panel = panelOf(colors, { quiet, pale: THINGS[key].pale, hue: THINGS[key].hue }), letters = lettersFor(colors, panel, { hue: THINGS[key].hue }), tall = H * Math.min(0.56, share * 1.04)
    const hang = thing.sits === 'hang', air = thing.sits === 'air', inside = { x: W * 0.09, y: hang ? 0 : tall * (air ? 0.12 : 0.13), w: W * 0.82, h: tall * (hang ? 0.86 : air ? 0.76 : 0.87) }
    const main = put(key, inside, letters, { stand: hang ? 'top' : air ? 'middle' : 'floor' })
    const room = (W - main.w) / 2, wing = friend ?? key, small = room > W * 0.24 ? [0, 1].map((side) => put(wing, { x: side ? W - room + room * 0.08 : room * 0.12, y: inside.y + (hang ? 0 : inside.h * (air ? 0.2 : 0.4)), w: room * 0.8, h: inside.h * 0.6 }, letters, { stand: hang ? 'top' : air ? 'middle' : 'floor', turned: true })) : []
    return { back: rect(0, 0, W, tall, panel), main: main.svg, small: small.map(({ svg }) => svg).join(''), zone: { top: (tall / H) * 100 + 5 } }
  },
  // one on a plain disc, the words under it from the middle
  disc({ W, H }, key, colors, share, { quiet }) {
    const panel = panelOf(colors, { quiet, pale: THINGS[key].pale, hue: THINGS[key].hue }), letters = lettersFor(colors, panel, { hue: THINGS[key].hue }), thing = tile(key), r = Math.min(W * 0.36, H * share * 0.46)
    const y = r + H * 0.065, side = (r * 1.36) / Math.hypot(1, thing.ratio), box = { w: Math.min(side * thing.ratio * 1.12, r * 1.6), h: Math.min(side * 1.12, r * 1.6) }
    const main = put(key, { x: W / 2 - box.w / 2, y: y - box.h / 2, ...box }, letters)
    return { back: disc(W / 2, y, r, panel), main: main.svg, small: '', align: 'center', zone: { top: ((y + r) / H) * 100 + 4 } }
  },
  // the same at the foot of the page, the words above
  foot({ W, H }, key, colors, share, { quiet }) {
    const { back, main } = WAYS.disc({ W, H }, key, colors, share, { quiet }), r = Math.min(W * 0.36, H * share * 0.46)
    const down = (marks) => `<g transform="translate(0 ${f(H - 2 * r - H * 0.13)})">${marks}</g>`
    return { back: down(back), main: down(main), small: '', zone: { bottom: ((2 * r) / H) * 100 + 10 } }
  },
  // a row of them along the foot, one in the other color
  row({ W, H }, key, colors, share, { friend }) {
    const thing = tile(key), letters = lettersFor(colors, 'page', { hue: THINGS[key].hue }), hang = thing.sits === 'hang', water = thing.sits === 'water'
    if (thing.ratio > 2) return null
    const tall = H * Math.min(0.3, share * 0.62), n = clamp(Math.round((W * 0.94) / (tall * thing.ratio * 1.18)), 3, 7), step = (W * 0.92) / n, base = H * 0.06, odd = Math.floor(n * 0.62)
    const size = Math.min(tall, (step * 0.84) / thing.ratio), sits = hang ? 'top' : 'floor', y = hang ? 0 : H - base * (water ? 0.7 : 0.5) - size
    const all = Array.from({ length: n }, (_, i) => put(i === odd && friend ? friend : key, { x: W * 0.04 + step * i + step * 0.08, y, w: step * 0.84, h: size }, letters, { stand: sits, turned: i === odd }).svg)
    return { back: hang || water ? '' : floor(W, H, base, floorOf(colors), false), main: all.filter((_, i) => i !== odd).join(''), small: all[odd], front: water ? floor(W, H, base * 1.5, floorOf(colors), true) : '', zone: hang ? { top: (size / H) * 100 + 6 } : { bottom: ((H - y) / H) * 100 + 4 } }
  },
  // tiles of them over the words, two colors by turns
  tiles({ W, H }, key, colors, share, { friend, quiet }) {
    const panel = panelOf(colors, { quiet, pale: THINGS[key].pale, hue: THINGS[key].hue }), other = 'page', across = W < H * 0.8 ? 4 : 5, side = W / across, down = clamp(Math.round((H * share) / side), 1, 3)
    const on = lettersFor(colors, panel, { hue: THINGS[key].hue }), off = lettersFor(colors, other, { hue: THINGS[friend ?? key].hue })
    let back = '', main = '', small = ''
    for (let i = 0; i < across * down; i += 1) {
      const col = i % across, row = Math.floor(i / across), dark = (col + row) % 2 === 0, own = dark ? key : friend ?? key
      back += dark ? rect(col * side, row * side, side + 0.5, side + 0.5, panel) : ''
      const { svg } = put(own, { x: (col + 0.15) * side, y: (row + 0.15) * side, w: side * 0.7, h: side * 0.7 }, dark ? on : off, { turned: !dark && !friend })
      if (dark) main += svg; else small += svg
    }
    return { back, main, small, zone: { top: ((down * side) / H) * 100 + 5 } }
  },
  // a line of small ones along the top and another along the foot, the words in the middle
  border({ W, H }, key, colors, share, { friend }) {
    const letters = lettersFor(colors, 'page', { hue: THINGS[key].hue }), n = W < H ? 5 : 7, step = (W * 0.9) / n, size = Math.min(step * 0.66, H * 0.12), top = H * 0.045
    if (H < W * 0.62 || share < 0.3) return null
    const line = (y, from) => Array.from({ length: n }, (_, i) => put((i + from) % 2 && friend ? friend : key, { x: W * 0.05 + step * i + (step - size) / 2, y, w: size, h: size }, letters, { turned: (i + from) % 2 === 1 }).svg).join('')
    return { back: '', main: line(top, 0), small: line(H - top - size, 1), align: 'center', zone: { top: ((top + size) / H) * 100 + 4, bottom: ((top + size) / H) * 100 + 4 } }
  },
  // beside the words, in a panel of its own, on a wide page
  side({ W, H }, key, colors, share, { quiet, friend }) {
    const thing = tile(key), panel = panelOf(colors, { quiet, pale: THINGS[key].pale, hue: THINGS[key].hue }), letters = lettersFor(colors, panel, { hue: THINGS[key].hue }), wide = clamp(W * Math.min(0.44, share), Math.min(H * 0.62, W * 0.44), W * 0.44)
    const hang = thing.sits === 'hang', stands = !['hang', 'air'].includes(thing.sits), box = { x: W - wide * 0.9, y: hang ? 0 : H * (stands ? 0.16 : 0.12), w: wide * 0.8, h: H * (hang ? 0.84 : stands ? 0.76 : 0.76) }
    const main = put(key, box, letters, { stand: hang ? 'top' : stands ? 'floor' : 'middle' })
    // a wide thing in a tall panel leaves room for a second one over it
    const over = stands && !friend ? '' : ''
    return { back: rect(W - wide, 0, wide + 1, H, panel) + (stands ? rect(W - wide, H * 0.88, wide + 1, H * 0.12 + 1, ['page', 'page-dark'].find((name) => name !== panel)) : ''), main: main.svg, small: over, zone: { right: (wide / W) * 100 + 3 } }
  },
  sideTiles({ W, H }, key, colors, share, { friend, quiet }) {
    const panel = panelOf(colors, { quiet, pale: THINGS[key].pale, hue: THINGS[key].hue }), down = W / H > 2.2 ? 2 : 3, side = H / down, across = clamp(Math.round((W * Math.min(0.42, share)) / side), 1, 3), left = W - across * side
    const on = lettersFor(colors, panel, { hue: THINGS[key].hue }), off = lettersFor(colors, 'page', { hue: THINGS[key].hue })
    let back = '', main = '', small = ''
    for (let i = 0; i < across * down; i += 1) {
      const col = i % across, row = Math.floor(i / across), dark = (col + row) % 2 === 0
      back += dark ? rect(left + col * side, row * side, side + 0.5, side + 0.5, panel) : ''
      const { svg } = put(dark ? key : friend ?? key, { x: left + (col + 0.15) * side, y: (row + 0.15) * side, w: side * 0.7, h: side * 0.7 }, dark ? on : off, { turned: !dark && !friend })
      if (dark) main += svg; else small += svg
    }
    return { back, main, small, zone: { right: ((across * side) / W) * 100 + 3 } }
  },
  // one so large that it leaves the page at a corner, by less than a quarter
  corner({ W, H }, key, colors, share) {
    if (!CORNERS.has(key)) return null
    const thing = tile(key), letters = lettersFor(colors, 'page', { hue: THINGS[key].hue }), wide = W > H * 1.15
    const w = wide ? Math.min(W * 0.46, H * 1.02 * thing.ratio) : Math.min(W * 0.98, H * share * 1.24 * thing.ratio), h = w / thing.ratio
    const x = W - w * 0.88, y = H - h * 0.87, main = put(key, { x, y, w, h }, letters)
    return { back: '', main: main.svg, small: '', zone: wide ? { right: ((W - x) / W) * 100 + 3 } : { bottom: ((H - y) / H) * 100 + 3 } }
  },
}
// what is still plain to see with its lower right corner off the page
const CORNERS = new Set(['cup', 'pawn', 'knight', 'cactus', 'plant', 'sun', 'moon', 'orange', 'pizza', 'clock', 'ball', 'basketball', 'flower', 'tulip', 'leaves', 'tree', 'globe', 'palette', 'house', 'backpack', 'croissant', 'cake', 'pumpkin', 'apple', 'pear', 'teapot', 'wave', 'record', 'reel', 'button', 'quilt', 'shell', 'flowers', 'camera', 'bulb', 'cupcake', 'basket'])
/** The floor along the foot of a page: a quiet one, not the page's own color. */
const floorOf = (colors) => ['page-dark', 'second', 'page-light', 'main'].find((name) => { const [slot, tone] = name.split('-'); return distance(tone ? shade(colors[slot], tone) : colors[slot], colors.page) >= 45 }) ?? 'second'

/** The ways a thing can be set on this page, the best first. */
export function waysFor(page, key, words, { many = false } = {}) {
  const thing = THINGS[key], ratio = page.width / page.height, share = shareFor(words)
  if (ratio > 1.15) return many ? ['sideTiles', 'side', 'corner'] : ['side', 'corner', 'sideTiles']
  // (the foot of a phone's story is under its buttons: no words go there, so it is the drawing's)
  if (ratio < 0.65) return thing.sits === 'hang' ? ['high', 'tiles'] : thing.sits === 'air' ? ['foot', 'corner', 'disc', 'tiles'] : ['low', 'foot', 'corner', 'row']
  const one = thing.sits === 'hang' ? ['high', 'row', 'tiles'] : thing.sits === 'air' ? ['disc', 'high', 'foot', 'corner', 'tiles', 'border'] : ['low', 'high', 'corner', 'row', 'disc', 'tiles']
  if (share <= 0.25) return ['row', 'tiles', 'high', 'low'].filter((way) => way !== 'row' || thing.sits !== 'air')
  return many ? ['tiles', 'row', 'border', ...one.filter((way) => !['tiles', 'row', 'border'].includes(way))] : one
}

/**
 * A thing on a page: { svg, zone, align, says } or null when it can't be set this way. friend: another thing beside it. less: a smaller
 * share of the page, where the words need more.
 */
export function stage(way, key, page, colors, words, { friend = null, quiet = false, less = 1 } = {}) {
  const { width: W, height: H } = page, thing = THINGS[key]
  // (on a phone's story the lower third is under its buttons: what stands over the words is smaller there)
  const share = shareFor(words) * less, most = W / H < 0.65 && ['high', 'disc', 'tiles'].includes(way) ? 0.36 : 1
  const made = WAYS[way]({ W, H }, key, colors, Math.min(share, most), { friend, quiet })
  if (!made) return null
  // (a thing of many fine parts, over and over, is more than a page can hold: it is set another way)
  const all = [made.back, made.main, made.front, made.small].join('')
  if ((all.match(/<\w/g) ?? []).length > MOST_PARTS || all.length > MOST_LETTERS) return null
  const group = (id, marks) => (marks ? `<g id="${id}">${marks}</g>` : '')
  const says = ['row', 'tiles', 'sideTiles', 'border'].includes(way) ? `${thing.says}${friend ? ` and ${THINGS[friend].names[0]}` : ''} in a ${way === 'row' ? 'row' : 'pattern'}` : thing.says
  // (water passes in front of what floats on it: it belongs to the same part, so it never comes over a word)
  return { svg: `<svg viewBox="0 0 ${W} ${H}"><title>${says}</title>${group('back', made.back)}${group('main', made.main + (made.front ?? ''))}${group('small', made.small)}</svg>`, zone: made.zone, align: made.align ?? 'left', says }
}

const red = (hex) => { const { h, s, l } = hslOf(hex); return (h > 345 || h < 22) && s > 0.45 && l > 0.25 && l < 0.7 }, green = (hex) => { const { h, s, l } = hslOf(hex); return h > 85 && h < 175 && s > 0.2 && l < 0.75 }
/** Red on green is Christmas to everyone: a red becomes gold where the page is about something else. */
export function notChristmas(colors, design) {
  if (/christmas|xmas|navidad|natal|no[eë]l|weihnacht|holiday|santa|tomato|watermelon|strawberr|italian|mexic/i.test(design.words ?? '') || !green(colors.page)) return colors
  const own = new Set((design.colors ?? []).map(({ hex }) => hex))
  return Object.fromEntries(Object.entries(colors).map(([slot, hex]) => [slot, slot !== 'page' && red(hex) && !own.has(hex) ? '#e9b44c' : hex]))
}
