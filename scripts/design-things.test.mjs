// Our own drawings (server/design/things): which one a request gets, its colors, its place on the page, and which of the designs made
// for one request are offered. Each rule stands beside something that it must leave alone.
import assert from 'node:assert/strict'
import test from 'node:test'
import 'slateboxjs/design'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { contrast, hslOf, shade, standsOut } from '../web/app/server/design/color.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { onPage } from '../web/app/server/design/measure.mjs'
import { drawingParts, readDrawing } from '../web/app/server/design/drawing.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { standing } from '../web/app/server/design/look.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { otherColors, ourDrawing, shapesFor, spareIdea } from '../web/app/server/design/shapes.mjs'
import { makeDesign } from '../web/app/server/design/steps.mjs'
import { nextToOffer } from '../web/app/server/design/things/fit.mjs'
import { THINGS, thingList } from '../web/app/server/design/things/index.mjs'
import { lettersFor, painted } from '../web/app/server/design/things/paint.mjs'
import { PATTERNS } from '../web/app/server/design/things/patterns.mjs'
import { canDraw, thingOf, thingsFor, thingsIn, unwanted } from '../web/app/server/design/things/pick.mjs'
import { notChristmas, stage, waysFor } from '../web/app/server/design/things/stage.mjs'
import { REQUESTS, answers, standIn } from './design-steps-model.mjs'

const PALETTES = [
  ['#f5b81e', '#1b1b2f', '#d9432a', '#1f6f63', '#f6efe0'], ['#143a3f', '#f8ecd2', '#ef8f3a', '#5fb0a0', '#f2c94c'], ['#f3e4c4', '#2b2140', '#c9472e', '#2f6d7a', '#e9a32b'],
  ['#e2583e', '#111111', '#2a2350', '#f7bd4a', '#8ad0c6'], ['#bfe0dc', '#17324d', '#e4572e', '#2e86ab', '#f3b61f'], ['#1d4d33', '#fbf1d9', '#e8b03c', '#8cc084', '#d7502f'],
].map(([page, words, main, second, loud]) => ({ page, words, main, second, loud }))
const PAGES = [['flyer', 816, 1056], ['square', 1080, 1080], ['wide', 1920, 1080], ['ticket', 660, 240], ['story', 1080, 1920]].map(([id, width, height]) => ({ id, page: { x: 0, y: 0, width, height, said: '', id: 'p' } }))
const WORDS = [{ n: 1, text: 'Chess night', by: 'them', level: 'headline' }, { n: 2, text: 'Tuesdays, 7 to 10', by: 'them', level: 'second' }, { n: 3, text: 'Hollis Street Library', by: 'them', level: 'small' }]
const asked = (words, more = {}) => ({ words, colors: [], avoid: [], quoted: [], dates: [], ...PAGES[0], ...more })
const hexOf = (colors, name) => { if (name[0] === '#') return name; const [slot, tone] = name.split('-'); return tone ? shade(colors[slot], tone) : colors[slot] }

test('there are more than sixty things, each found by what it is called, and each a drawing the reader takes', () => {
  assert.ok(Object.keys(THINGS).length >= 60)
  assert.equal(new Set(thingList()).size, thingList().length, 'no two are called the same')
  for (const { key, names, w, h } of Object.values(THINGS)) {
    assert.equal(thingsIn(names[0])[0]?.key, key, names[0])
    for (const colors of PALETTES) {
      const { groups } = readDrawing(`<svg viewBox="0 0 ${w} ${h}"><title>${names[0]}</title><g id="main">${painted(THINGS[key], lettersFor(colors, 'page', { hue: THINGS[key].hue }))}</g></svg>`, { width: w, height: h })
      assert.ok(groups.main.length, key)
    }
  }
})

test('a thing is known in Spanish, Portuguese, French and German, in the plural and inside a sentence', () => {
  const says = { 'una taza de café': 'cup', 'eine brennende Kerze': 'candle', 'un livre ouvert': 'book', 'um barco a vela': 'boat', 'guarda-chuva': 'rain', 'drei Kerzen': 'candles', 'des ballons': 'balloons', 'a stack of books, seen from the side': 'books', 'tacos': 'taco', 'two boxes': 'box' }
  for (const [said, key] of Object.entries(says)) assert.equal(thingOf({ thing: '', picture: said }), key, said)
  // and one we do not have is not taken for another
  for (const said of ['a stapler', 'une fourmi', 'ein Kamel']) assert.equal(thingOf({ thing: '', picture: said }), null, said)
})

test('a request gives its things: what it names, then what its occasion looks like; an address, a phone number and a "no" name nothing', () => {
  const first = (words) => thingsFor(asked(words))[0]
  assert.equal(first('poster for a chess night at the library'), 'pawn')
  assert.equal(first('birthday card for my brother Emeka, 40, he sails'), 'balloons')
  assert.ok(thingsFor(asked('birthday card for my brother Emeka, 40, he sails')).includes('boat'))
  assert.equal(first('Necesito una invitación para el bautizo de mi hija'), 'shell')
  assert.deepEqual(thingsFor(asked('Quarterly review at 12 Orchard Lane, phone 555-0101')), ['barchart'])
  assert.deepEqual(thingsFor(asked('We meet at 12 Orchard Lane, phone 555-0101')), [])
  const birthday = 'invitation to my moms 70th birthday, no gifts please'
  assert.ok(!thingsFor(asked(birthday)).includes('gift') && unwanted(asked(birthday), 'gift'))
  assert.ok(thingsFor(asked('birthday party, bring gifts')).includes('gift') && !unwanted(asked('birthday party, bring gifts'), 'gift'))
})

test('no drawing of ours is a cross on a badge, a protected sign: first aid is a case with a heart, a clinic a stethoscope', () => {
  assert.equal(THINGS.cross, undefined)
  // four arms of one length, drawn as one outline of right angles
  // (the tall cross on a Bible has a foot longer than its arms and is no badge)
  const OUTLINE = /M([\d.]+)[ ,]([\d.]+)((?:H[\d.]+V[\d.]+){5,6}(?:H[\d.]+)?)Z/gi
  const plus = (marks) => [...marks.matchAll(OUTLINE)].some(([, x, y, rest]) => {
    const all = (letter, first) => [...new Set([Number(first), ...[...rest.matchAll(new RegExp(`${letter}([\\d.]+)`, 'gi'))].map(([, at]) => Number(at))])].sort((a, b) => a - b), xs = all('H', x), ys = all('V', y)
    if (xs.length !== 4 || ys.length !== 4) return true
    const arms = [xs[1] - xs[0], xs[3] - xs[2], ys[1] - ys[0], ys[3] - ys[2]]
    return Math.max(...arms) <= Math.min(...arms) * 1.25
  })
  assert.ok(plus('M78 40H122V78H160V122H122V160H78V122H40V78H78Z'))
  assert.ok(!plus('M90 40H110V70H140V90H110V160H90V90H60V70H90Z'))
  for (const [key, { marks }] of Object.entries(THINGS)) assert.ok(!plus(marks), key)
  const first = (words) => thingsFor(asked(words))[0]
  assert.equal(first('flyer for our first aid course'), 'aidcase')
  assert.equal(first('CPR training on Saturday'), 'aidcase')
  assert.equal(first('flyer for our walk-in clinic'), 'stethoscope')
  // (an employee of the month is about the honor, wherever they work: the clinic's own thing stays offered beside it)
  assert.ok(thingsFor(asked('employee of the month, Harbor Street Clinic')).includes('stethoscope'))
})

test('a page that remembers somebody has none of a party\'s things; a party has', () => {
  const memorial = asked('invitation for a memorial for our friend Walt, there will be cake and balloons'), party = asked('a party with cake and balloons')
  for (const key of ['cake', 'balloons', 'confetti']) assert.ok(!thingsFor(memorial).includes(key), key)
  assert.ok(thingsFor(party).includes('cake') && thingsFor(party).includes('balloons'))
  assert.ok(!shapesFor(memorial).includes('party') && shapesFor(party)[0] === 'party')
})

test('an awning only over a shop, a market, a café or a stall', () => {
  for (const words of ['something for the wall of our pottery studio that says "Center first, then open"', 'open house sunday 1-4', 'we are hiring at Pomelo', 'menu for our anniversary dinner']) assert.ok(!shapesFor(asked(words)).includes('awning'), words)
  for (const words of ['Our bakery opens on Saturday', 'sale sign for the shop window', 'cartel para el mercado', 'Schild für unsere Bäckerei']) assert.equal(shapesFor(asked(words))[0], 'awning', words)
})

test('red on dark green is gold unless they said so, or it is Christmas', () => {
  const colors = PALETTES[5]
  assert.notEqual(notChristmas(colors, asked('baptism on Sunday')).loud, colors.loud)
  assert.equal(notChristmas(colors, asked('Christmas market')).loud, colors.loud)
  assert.equal(notChristmas(colors, asked('baptism on Sunday', { colors: [{ said: 'red', hex: colors.loud, exact: true }] })).loud, colors.loud)
  assert.deepEqual(notChristmas(PALETTES[1], asked('baptism on Sunday')), PALETTES[1], 'any other page keeps its colors')
})

test('a body stands out on what is behind it, white things stay white, and a thing keeps the color it has in life', () => {
  for (const colors of PALETTES) for (const back of ['page', 'second', 'main']) {
    const { A, K, C } = lettersFor(colors, back)
    assert.ok(standsOut(hexOf(colors, A), hexOf(colors, back)), `${colors.page} ${back}`)
    assert.ok(standsOut(hexOf(colors, K), hexOf(colors, back)), `${colors.page} ${back}`)
    assert.ok(contrast(hexOf(colors, C), '#000000') > 11, 'the light one is light, also where the design has no light color')
  }
  const dim = { page: '#e2583e', words: '#111111', main: '#2a2350', second: '#c9472e', loud: '#2f6d7a' }
  assert.ok(contrast(hexOf(dim, lettersFor(dim).C), '#000000') > 11, 'a dove is white on a page of deep colors too')
  const near = (name, hue) => Math.abs(hslOf(hexOf(PALETTES[4], name)).h - hue) < 40
  assert.ok(near(lettersFor(PALETTES[4], 'page', { hue: THINGS.wave.hue }).A, 205))
  assert.equal(lettersFor(PALETTES[4]).A, 'main', 'a thing of no color of its own takes the first')
  const turned = (key) => painted(THINGS[key], lettersFor(PALETTES[4], 'page', { hue: THINGS[key].hue }), { turned: true }) !== painted(THINGS[key], lettersFor(PALETTES[4], 'page', { hue: THINGS[key].hue }))
  assert.ok(!turned('orange') && turned('mug'), 'no blue oranges; a mug may be any color')
})

test('what a thing stands on or is held by is seen on a cream page; its stripes stay light', () => {
  const colors = { page: '#fdf3e1', words: '#2a1712', main: '#c23a1e', second: '#1f3f77', loud: '#f7b733' }, drawn = (key) => painted(THINGS[key], lettersFor(colors))
  const fillAt = (key, mark) => { const one = drawn(key).match(/<[^>]+>/g).find((tag) => tag.includes(mark)); return /fill="([^"]+)"/.exec(one)[1] }
  for (const [key, mark] of [['wheel', 'cy="132"'], ['rattle', 'x="56"']]) assert.ok(standsOut(hexOf(colors, fillAt(key, mark)), colors.page), `${key}: ${fillAt(key, mark)}`)
  assert.ok(contrast(hexOf(colors, fillAt('rattle', 'M4 56')), '#000000') > 11, 'the band round the rattle is on the rattle, and light')
})
test('both halves of a medal\'s ribbon are seen on a tile of the ribbon\'s color; on the page they are as they were', () => {
  const colors = { page: '#123f5c', words: '#ffffff', main: '#ffc933', second: '#9be7d8', loud: '#e9b44c' }, hue = THINGS.medal.hue
  assert.notEqual(lettersFor(colors, 'second', { hue }).L, 'second')
  assert.equal(lettersFor(colors, 'page', { hue }).L, 'loud')
  for (const palette of PALETTES) for (const back of ['page', 'second', 'main', 'loud']) assert.notEqual(lettersFor(palette, back).L, back)
})
test('the shadow on a cream thing is a little grayer, not orange; other shades are as they were', () => {
  assert.ok(hslOf(shade('#f7efe0', 'dark')).l > 0.7 && hslOf(shade('#f7efe0', 'dark')).c < 0.12)
  assert.equal(shade('#d9432a', 'dark'), '#992a18')
})

test('every thing, set every way on every page, is whole or nearly, and keeps out of the words\' room', () => {
  for (const { page, id } of PAGES) for (const key of Object.keys(THINGS)) for (const many of [false, true]) for (const way of waysFor(page, key, WORDS, { many })) {
    const made = stage(way, key, page, PALETTES[1], WORDS)
    if (!made) continue
    const name = `${key} ${way} ${id}`, { parts } = drawingParts(readDrawing(made.svg, page), PALETTES[1], page)
    const zone = { x1: 0.06 * page.width, y1: ((made.zone.top ?? 0) / 100) * page.height, x2: page.width * (1 - (made.zone.right ?? 6) / 100), y2: page.height * (1 - (made.zone.bottom ?? 0) / 100) }
    for (const { group, box } of parts) {
      if (group === 'main') assert.ok(onPage({ parts }, page) >= 0.7, `${name} is cut`)
      const over = Math.min(box.x + box.w, zone.x2) - Math.max(box.x, zone.x1), down = Math.min(box.y + box.h, zone.y2) - Math.max(box.y, zone.y1)
      assert.ok(!(over > 1 && down > 1), `${name}: ${group} is in the words' room`)
    }
  }
})

test('every pattern can be read on every page and leaves the words a room', () => {
  for (const { page, id } of PAGES) for (const name of Object.keys(PATTERNS)) {
    const { svg, zone } = ourDrawing(name, asked('Chess night', { id, page }), WORDS, PALETTES[1])
    assert.ok(readDrawing(svg, page).groups, `${name} ${id}`)
    assert.ok(100 - zone.top - zone.bottom >= 25 && 100 - zone.left - zone.right >= 25, `${name} ${id}`)
  }
})

test('another page color is one that words stand out on, not mustard or slate blue; their own color is never changed', () => {
  const colors = PALETTES[0]
  for (let used = [colors.page], i = 0; i < 4; i += 1) { const next = otherColors(colors, used); assert.ok(contrast(next.words, next.page) >= 6, next.page); used = [...used, next.page] }
  const theirs = asked('chess night, slate blue', { colors: [{ said: 'slate blue', hex: '#4a7fa5', exact: true }] }), from = { move: 'close', idea: 'x', picture: '', pair: 'block', colors: { ...PALETTES[1], page: '#4a7fa5', words: '#fffaf0' }, places: new Map() }
  assert.equal(spareIdea(from, theirs, WORDS, {}, { keep: true, thing: 'pawn' }).idea.colors.page, '#4a7fa5')
  assert.notEqual(spareIdea(from, asked('chess night'), WORDS, {}, { keep: true, thing: 'pawn' }).idea.colors.page, '#4a7fa5')
})

test('the model is not asked for bodies, crowds, heaps of food or landscapes with paths; a plain made thing it may draw', () => {
  for (const said of ['two people dancing', 'a runner on a muddy trail', 'a heap of tamales', 'a winding path through hills', '']) assert.ok(!canDraw(said), said)
  for (const said of ['a stapler, seen from the side', 'an old radio with two dials', 'three folded paper planes in a row']) assert.ok(canDraw(said), said)
})

// ---- whether a design can be used as it is ---------------------------------------------------------------------------

const JUDGED = { what: 'a cup', fits: true, cut: '', crossed: 'none', unreadable: '', readBack: '', hang: 'yes', why: 'plain and right' }
test('cut past telling, crossed or off the subject is a no whatever else was said; weak words or the request read back is never a yes', () => {
  assert.equal(standing(JUDGED).stands, 2)
  assert.equal(standing({ ...JUDGED, hang: 'nearly' }).stands, 1)
  assert.equal(standing({ ...JUDGED, cut: 'the 70' }).stands, 0)
  assert.equal(standing({ ...JUDGED, crossed: 'the title runs over the quilt' }).stands, 0)
  assert.equal(standing({ ...JUDGED, fits: false, why: 'a shop awning over a potter\'s saying' }).stands, 0)
  assert.equal(standing({ ...JUDGED, unreadable: 'lilac on teal' }).stands, 1)
  assert.equal(standing({ ...JUDGED, readBack: 'He sails' }).stands, 1)
  assert.equal(standing(null).stands, 1, 'nobody asked: neither a yes nor a no')
})

test('a no is not offered while there is a better one, two of one thing are not offered together, and a picture goes before type alone', () => {
  const one = (shape, page, stands, more) => ({ stands, version: { shape, idea: { colors: { page } }, faults: [], ...more } })
  const all = [one(null, '#111111', 2), one('cup:low', '#f0f0f0', 0), one('cup:disc', '#c03030', 1), one('bread:low', '#2050a0', 2)]
  assert.equal(nextToOffer(all).version.shape, 'bread:low')
  all[3].taken = true
  assert.equal(nextToOffer(all, { least: 2 }).version.shape, null)
  all[0].taken = true
  assert.equal(nextToOffer(all).version.shape, 'cup:disc')
  all[2].taken = true
  assert.equal(nextToOffer(all), null, 'the other cup is not a third design')
  assert.equal(nextToOffer(all, { strict: false }).version.shape, 'cup:low', 'unless there is nothing else at all')
})

// ---- the steps, with a stand-in for the model -------------------------------------------------------------------------

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }, ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const BOARD = { _id: 'b1', revision: 1, options: {}, nodes: [] }
async function run(things, overrides = {}, pictures = []) {
  const message = REQUESTS.bakery, ideas = answers.IDEAS.bakery.map((idea, i) => ({ ...idea, thing: things[i] ?? '', picture: pictures[i] ?? idea.picture }))
  const model = standIn('bakery', { idea: () => model.call('design_ideas', { question: '', words: answers.WORDS.bakery, ideas }, 2600), ...overrides })
  const takes = [], began = Date.now()
  const made = await makeDesign({ ask: model.ask, picture: pictureOf, pixels: pixelsOf, publish: (version) => { if (version.stage === 'take') takes.push({ ...version, at: Date.now() - began }) }, choose: async () => null }, { design: designContext(kindIn(message), message, BOARD, new Date('2026-12-21')), config: designConfig({ design: { steps: {} } }, null, () => {}), routes: ROUTES })
  return { model, takes, made }
}

test('an idea about a thing we have is made with ours, at once and with no drawing asked for; one we lack is drawn', async () => {
  const ours = await run(['', 'croissant', 'bread, loaf'])
  assert.equal(ours.model.count.draw ?? 0, 0)
  assert.deepEqual(ours.takes.slice(0, 2).map(({ take }) => take.name), ['Croissant', 'Bread'])
  assert.equal(ours.takes.length, 3)
  const lacking = await run([], {}, ['', 'a stapler, very large', 'a croissant, from the front'])
  assert.equal(lacking.model.sent.filter(({ kind, info }) => kind === 'draw' && info.task === 'rough').length, 1)
})

test('a no is made up for: more are made, six at the most, and the money for one design holds', async () => {
  const { model, takes, made } = await run(['', 'croissant', 'bread'], { judge: (_, n) => (n <= 2 ? model2('no') : undefined) })
  assert.equal(takes.length, 3)
  assert.ok(model.count.judge <= 6)
  assert.ok(made.spent.micros <= 40_000)
  assert.ok(made.log.some(({ name }) => name === 'no'))
  assert.ok(!takes.some(({ take }) => ['Croissant', 'Bread'].includes(take.name)), 'the two nobody would use are not among the three')
})
const model2 = (hang) => ({ toolCall: { name: 'design_judge', arguments: { what: 'x', fits: 'yes', cut: '', crossed: '', unreadable: '', readBack: '', hang, why: 'the bottom looks forgotten' } }, message: { content: '' }, usage: { inputTokens: 2000, outputTokens: 100, totalTokens: 2100 } })

test('where the look takes its time the first design is shown all the same', async () => {
  const { takes } = await run(['', 'croissant', 'bread'], { judge: () => new Promise((resolve) => { setTimeout(() => resolve(model2('yes')), 6000) }) })
  assert.ok(takes[0].at < 5900, `the first after ${takes[0].at} ms`)
  assert.equal(takes.length, 3)
})

test('a drawing that is mostly off the page is not offered', async () => {
  const cut = '<svg viewBox="0 0 1080 1350"><title>A stapler</title><g id="main"><rect x="700" y="500" width="1500" height="400" fill="main"/></g></svg>'
  const { takes, made } = await run([], { draw: () => ({ message: { content: cut }, usage: { inputTokens: 3000, outputTokens: 900, totalTokens: 3900 } }) }, ['', 'a stapler', 'a red stapler'])
  assert.ok(made.log.some(({ name, why }) => name === 'dropped' && /cut/.test(why)))
  assert.ok(!takes.some(({ take }) => take.name === 'Stapler'))
})
