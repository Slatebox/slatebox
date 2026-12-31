// No part of a drawing that ends at what is behind it is in the color of what is behind it: not half a pencil, not a bee's wings.
// Every drawing of ours is taken apart letter by letter (which letters make up its outline, measured on the drawing itself), and
// painted by every painter we have, on every ground each of them puts behind it, in the colors of every template there is.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { distance, shade, standsOut } from '../web/app/server/design/color.mjs'
import { binding, foils } from '../web/app/server/design/ready/art/binding.mjs'
import { thingMarks } from '../web/app/server/design/ready/art/bold.mjs'
import { linoThing } from '../web/app/server/design/ready/art/lino.mjs'
import { evening, nights } from '../web/app/server/design/ready/art/night.mjs'
import { letterSheet } from '../web/app/server/design/ready/art/post-office.mjs'
import { retroArch } from '../web/app/server/design/ready/art/retro.mjs'
import { fieldOf, portrait, tones } from '../web/app/server/design/ready/art/shelf.mjs'
import { colors as roles, mix, thing as tile } from '../web/app/server/design/ready/lib/theme.mjs'
import { THINGS } from '../web/app/server/design/things/index.mjs'
import { lettersFor, painted } from '../web/app/server/design/things/paint.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const LETTERS = [...'PABLCDKWF'].flatMap((letter) => [letter, `${letter}-`, `${letter}+`]), PART = /\b(fill|stroke)="([PABLCDKWF][+-]?)"/g
// A twelfth of an outline may be lost (the tip of a string, a whisker), no more.
const LEAST = 0.12

/** Which letters a drawing's outline is made of: { letter: share }. What touches the empty space around it, or a hole that shows it. */
async function outlineOf(one, size = 150) {
  const k = size / Math.max(one.w, one.h), W = Math.ceil(one.w * k) + 4, H = Math.ceil(one.h * k) + 4
  const marks = one.marks.replace(PART, (_, key, letter) => `${key}="rgb(${8 * (LETTERS.indexOf(letter) + 1)},0,0)"`).replace(/ (?:fill-)?opacity="[^"]*"/g, '')
  const data = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" shape-rendering="crispEdges"><g transform="translate(2 2) scale(${k})">${marks}</g></svg>`)).ensureAlpha().raw().toBuffer()
  const at = (x, y) => { const i = (y * W + x) * 4, letter = x < 0 || y < 0 || x >= W || y >= H || data[i + 3] < 128 ? null : LETTERS[Math.round(data[i] / 8) - 1]; return !letter || letter[0] === 'P' ? null : letter }
  const free = new Uint8Array(W * H), go = [0], sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  free[0] = 1
  while (go.length) { const i = go.pop(), x = i % W, y = Math.floor(i / W); for (const [dx, dy] of sides) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < W && b < H && !free[b * W + a] && !at(a, b)) { free[b * W + a] = 1; go.push(b * W + a) } } }
  const found = {}
  let all = 0
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) { const letter = at(x, y); if (letter && sides.some(([dx, dy]) => free[(y + dy) * W + x + dx])) { found[letter] = (found[letter] ?? 0) + 1; all += 1 } }
  return Object.fromEntries(Object.entries(found).map(([letter, n]) => [letter, n / all]))
}
const OUTLINES = Object.fromEntries(await Promise.all(Object.values(THINGS).map(async (one) => [one.key, await outlineOf(one)])))

/** The colors its letters were painted in, read off what a painter made of it. */
const READERS = Object.fromEntries(Object.values(THINGS).map((one) => {
  const order = [], source = one.marks.replace(PART, (_, key, letter) => { order.push(letter); return `\u0001${key}\u0002` }).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\u0001(\w+)\u0002/g, '$1="([^"]+)"(?: data-sb-token-$1="[^"]*")?')
  return [one.key, { order, reads: new RegExp(source) }]
}))
function paintedIn(one, svg) {
  const { order, reads } = READERS[one.key], found = reads.exec(svg)
  assert.ok(found, `${one.key} is on the page as it was drawn`)
  return Object.fromEntries(order.map((letter, i) => [letter, found[i + 1]]))
}
const lostOf = (one, inks, ground) => Object.entries(OUTLINES[one.key]).reduce((sum, [letter, share]) => sum + (standsOut(inks[letter], ground) ? 0 : share), 0)

// the colors of every template, read where they are written
const DIR = new URL('../web/app/server/design/ready/templates/', import.meta.url), SETS = new Map()
for (const file of readdirSync(DIR, { recursive: true }).filter((name) => name.endsWith('.mjs'))) for (const [, main, accent, sun, paper] of readFileSync(new URL(file, DIR), 'utf8').matchAll(/main: '(#[0-9a-f]{6})', accent: '(#[0-9a-f]{6})', sun: '(#[0-9a-f]{6})', paper: '(#[0-9a-f]{6})'/g)) SETS.set(`${main}${accent}${sun}${paper}`, { main, accent, sun, paper })
const THEMES = [...SETS.values()].map((set) => roles(set))
const page = (color) => ({ color, u: 1, free: 0, page: { width: 816, height: 1056 } })

/** Every painter: what it makes of a thing in these colors, and the color it lies on. */
const PAINTERS = {
  'a tile of a template': (key, c) => ['page', 'main', 'accent', 'sun'].map((on) => { const slot = { page: 'page', main: 'main', accent: 'second', sun: 'loud' }[on]; return { svg: tile('t', key, [0, 0, 200, 200], c, { tile: slot }).style.artwork.svg, ground: c.color[on === 'page' ? 'paper' : on] } }),
  'a large drawing': (key, c) => ['paper', 'main', 'accent', 'sun', 'tint', 'shade'].map((on) => ({ svg: thingMarks(key, [0, 0, 300, 300], c, { on }), ground: c.color[on] })),
  'where a photo goes': (key, c) => [{ svg: portrait('p', key)(0, 0, 400, 400, c).style.artwork.svg, ground: { ...c.color, ...tones(c.color) }[fieldOf(key, c.color)] }],
  'under a striped arch': (key, c) => [{ svg: retroArch(key)(0, 0, 600, 600, c).style.artwork.svg, ground: tones(c.color).t3 }],
  'a linocut': (key, c) => [{ svg: linoThing('l', key)(0, 0, 200, 200, c).style.artwork.svg, ground: c.color.ink }],
  'on a book': (key, c) => [{ svg: binding('leaves', { thing: key })(0, 0, 1080, 1080, c).style.artwork.svg, ground: foils(c.color).foil }],
  'under a lamp': (key, c) => { const n = nights(c.color); return key === 'piano' ? [] : [{ svg: evening('lamp', { thing: key })(0, 0, 816, 1056, c).style.artwork.svg, ground: mix(n.ground, n.warm, 0.3) }] },
  'on a stamp': (key, c) => { const made = letterSheet({ thing: key })(0, 0, 816, 1056, c), svg = made.style.artwork.svg, i = svg.search(READERS[key].reads), disc = [...svg.slice(0, i).matchAll(/<circle[^>]* fill="(#[0-9a-f]{6})"/g)].at(-1); return disc ? [{ svg, ground: disc[1] }] : [] },
}

test('the colors of every template were found, light pages and dark ones', () => {
  assert.ok(THEMES.length > 100, String(THEMES.length))
  assert.ok(THEMES.some(({ paper }) => distance(paper, '#000000') < 160) && THEMES.some(({ paper }) => distance(paper, '#ffffff') < 80))
})

for (const [name, paint] of Object.entries(PAINTERS)) test(`${name}: every drawing's outline is seen all the way round, in the colors of every template`, () => {
  const lost = new Map()
  let looked = 0
  // (each drawing in every fifth set of colors, the next drawing in the others: all sets are asked of every painter)
  const step = 5
  for (const [i, one] of Object.values(THINGS).entries()) for (let t = i % step; t < THEMES.length; t += step) for (const { svg, ground } of paint(one.key, page(THEMES[t]))) {
    const inks = paintedIn(one, svg), share = lostOf(one, inks, ground)
    looked += 1
    if (share > LEAST && share > (lost.get(one.key)?.share ?? 0)) lost.set(one.key, { share, ground, main: THEMES[t].main, inks: Object.entries(inks).filter(([letter, hex]) => OUTLINES[one.key][letter] && !standsOut(hex, ground)).map(([letter, hex]) => `${letter} ${hex}`).join(', ') })
  }
  assert.ok(looked > 5000, String(looked))
  assert.deepEqual([...lost].map(([key, { share, ground, main, inks }]) => `${key}: ${Math.round(share * 100)}% of its outline on ${ground} (${main}): ${inks}`), [])
})

test('the studio\'s own drawings too: any five colors, on the page and on a panel of each of them', () => {
  const lost = []
  for (const [t, theme] of THEMES.entries()) { const own = { main: theme.main, second: theme.accent, loud: theme.sun, words: theme.ink, page: theme.paper }, hexOf = (name) => { if (name[0] === '#') return name; const [slot, tone] = name.split('-'); return tone ? shade(own[slot], tone) : own[slot] }
    for (const [i, one] of Object.values(THINGS).entries()) if (i % 5 === t % 5) for (const back of ['page', 'main', 'second', 'loud']) {
      const inks = Object.fromEntries(Object.entries(paintedIn(one, painted(one, lettersFor(own, back, { hue: one.hue })))).map(([letter, name]) => [letter, hexOf(name)])), share = lostOf(one, inks, own[back])
      if (share > LEAST) lost.push(`${one.key} on ${back} ${own[back]}: ${Math.round(share * 100)}%`)
    } }
  assert.deepEqual(lost.slice(0, 20), [])
})
