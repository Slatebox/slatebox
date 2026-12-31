// No letter of a finished page touches the line above or below it, nothing is drawn over words, nothing falls on them, and what a reader
// looks for from afar is large enough: every template, every size, with words as short, as usual and as long as people write them, in the
// five languages the templates serve. And each check is seen to fail on a page made wrong on purpose.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadContent } from 'slateboxjs/design'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { checkOf, emptyField, opsOf, over, speckled, touching } from '../web/app/server/design/ready/lib/check.mjs'
import { kindById } from '../web/app/server/design/ready/kinds.mjs'
import { beside, between, inkOf } from '../web/app/server/design/ready/lib/letters.mjs'
import { rankOf, themeFor } from '../web/app/server/design/ready/choose.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { readAnswer } from '../web/app/server/design/ready/guard.mjs'
import { LANGS, LENGTHS, wordsFor } from './fixtures/design-ready/art/lengths.mjs'

const NOW = new Date('2026-12-26T12:00:00Z'), PAGE = { width: 816, height: 1056 }
const said = (facts, lang, length, lean, scene = null) => {
  const kind = kindById(facts.kinds[0]), { content } = readAnswer({ words: wordsFor(facts.family, FAMILIES[facts.family].parts, lang, length), thing: '' }, facts.family)
  const design = { words: kind.name, turns: [kind.name], dates: [], colors: [], avoid: [], quoted: [], page: PAGE }
  return { ...complete(content, { design, kind, family: facts.family, lang, now: NOW, lean, spots: facts.spots }), scene }
}
const AIMED = /touch|: under |lies on its ground|small|the canvas would set it|past the page|near the edge|own color|contrast/
/** The page these words end on, as it is made for a person: leaner while something is too small for them. bare: with its picture looked at too. */
async function laid(facts, template, { lang, length, size, scene, look = false }) {
  let best = null
  for (const lean of [0, 1, 2, 3, 4, 5]) {
    const content = said(facts, lang, length, lean, scene), made = fill(template, content, { size }), faults = []
    for (const sheet of made.pages) {
      const bare = look ? await pixelsOf(await (await pictureOf(opsOf(sheet.notes, made.page), made.page))({ width: 612, hide: sheet.notes.filter((n) => n.words).map(({ id }) => id) })) : null
      faults.push(...(sheet.over ? ['too much for it'] : []), ...checkOf(sheet, made.c, made.page, bare, { family: facts.family, form: content.form || content.begun, list: content.sampleList === true }).filter((fault) => AIMED.test(fault)))
    }
    if (!best || faults.length < best.length) best = faults
    if (!faults.length) break
  }
  return best
}
for (const facts of TEMPLATES) test(`${facts.id}: no letters touch and all of it can be read, short, usual and long, in five languages`, async () => {
  await loadContent()
  const template = (await facts.load()).default, wrong = []
  for (const size of facts.sizes) for (const lang of LANGS) for (const length of LENGTHS) for (const fault of await laid(facts, template, { lang, length, size })) wrong.push(`${size} ${lang} ${length}: ${fault}`)
  assert.deepEqual(wrong, [])
})
for (const facts of TEMPLATES) test(`${facts.id}: nothing falls on its words, in every scene`, async () => {
  await loadContent()
  const template = (await facts.load()).default, wrong = []
  const scenes = Object.keys(facts.scenes ?? {})
  for (const scene of scenes.length ? scenes : [null]) for (const fault of await laid(facts, template, { lang: 'en', length: 'usual', size: facts.sizes[0], scene, look: true })) wrong.push(`${scene ?? 'the page'}: ${fault}`)
  assert.deepEqual(wrong, [])
})
// (a title of two lines, a long address, six things listed: where a drawing first stands in the way of words)
for (const facts of TEMPLATES) test(`${facts.id}: nothing falls on the longest words, on every size`, async () => {
  await loadContent()
  const template = (await facts.load()).default, wrong = []
  for (const size of facts.sizes) for (const lang of ['en', 'de']) for (const fault of await laid(facts, template, { lang, length: 'long', size, scene: Object.keys(facts.scenes ?? {})[0] ?? null, look: true })) wrong.push(`${size} ${lang}: ${fault}`)
  assert.deepEqual(wrong, [])
})

// ---- each check fails where it should
const one = async (id, lang = 'en') => { await loadContent(); const facts = TEMPLATES.find((each) => each.id === id), template = (await facts.load()).default; return fill(template, said(facts, lang, 'usual', 0), { size: facts.sizes[0] }) }
const words = (sheet) => sheet.notes.filter((n) => n.words)
test('lines set too close are found, inside a text and between two', async () => {
  const { pages: [sheet] } = await one('invite/sprig'), names = words(sheet).find((n) => n.rows.length > 1)
  assert.deepEqual(touching(words(sheet)), [])
  const near = { ...names, rows: names.rows.map((row, i) => ({ ...row, y: names.rows[0].y + i * row.size * 0.62 })) }
  assert.ok(touching([near]).some(([a, b]) => a === near.id && b === near.id))
  const [a, b] = words(sheet), up = a.rows.at(-1), moved = { ...b, rows: [{ ...up, y: up.y + up.size * 0.5 }] }
  assert.ok(touching([a, moved]).length > 0)
})
// (what is known of a line before its columns are worked out only ever spares work: it never says another thing than the columns)
test('how far a line reaches is what its columns say, and two lines called beside each other never meet', () => {
  let apart = 0, near = 0
  for (const family of ['Playfair Display', 'Inter']) for (const text of ['Winter hill fair', 'jgpqy ÅÉ', 'x', 'To. 12,50', '']) {
    const ink = inkOf({ family, weight: 400 }, text), filled = [...ink.up].filter((v) => !Number.isNaN(v)), low = [...ink.down].filter((v) => !Number.isNaN(v))
    if (!text) { assert.equal(ink.up.length, 0); continue }
    assert.ok(Math.abs(Math.min(0, ...filled) - ink.high) < 1e-6 && Math.abs(Math.max(0, ...low) - ink.low) < 1e-6, `${family} ${text}`)
    const step = ink.right > ink.left ? (ink.right - ink.left) / ink.up.length : 0
    assert.ok(step > 0 && ink.first * step <= ink.left + 2 * step, `${family} ${text}`)
    const a = { x: 40, y: 100, size: 30, ink }
    for (let x = -400; x <= 700; x += 3) for (const size of [9, 30, 64]) {
      const b = { x, y: 104, size, ink: inkOf({ family, weight: 400 }, 'Doors at 7 pm') }
      if (beside(a, b)) { apart += 1; assert.equal(between(a, b), Infinity, `${family} ${text} ${x} ${size}`); assert.equal(between(b, a), Infinity) } else near += 1
    }
  }
  assert.ok(apart > 500 && near > 500, `${apart} ${near}`)
})
test('a drawing over words is found, and one under them is not', async () => {
  const { pages: [sheet] } = await one('event/one-big-thing'), title = words(sheet).find(({ id }) => id === 'title'), at = sheet.notes.indexOf(title), top = { id: 'patch', art: true, x: title.ink.x, y: title.ink.y, w: 60, h: 60 }
  assert.equal(over(sheet.notes, title, at), undefined)
  assert.equal(over([...sheet.notes, top], title, at)?.id, 'patch')
  assert.equal(over([top, ...sheet.notes], title, at + 1), undefined)
})
/** A plain picture with some dots on it: { data, width, height } as pixelsOf gives it. */
const picture = (width, height, ground, dots = []) => { const data = Buffer.alloc(width * height * 3); for (let i = 0; i < width * height; i += 1) ground.forEach((v, k) => { data[i * 3 + k] = v }); for (const [x, y, r, color] of dots) for (let b = Math.floor(y - r); b <= y + r; b += 1) for (let a = Math.floor(x - r); a <= x + r; a += 1) if (a >= 0 && b >= 0 && a < width && b < height && (a - x) ** 2 + (b - y) ** 2 <= r * r) color.forEach((v, k) => { data[(b * width + a) * 3 + k] = v }); return { data, width, height } }
test('snow on words and an empty field are found', () => {
  const page = { width: 300, height: 400 }, note = { letters: [0, 1, 2, 3].map((i) => ({ x: 40 + i * 30, y: 50, w: 24, h: 30 })), rows: [{ y: 80, size: 40, ink: { high: -0.75, low: 0 } }], ink: { x: 40, y: 50, w: 114, h: 30 } }
  assert.equal(speckled(picture(300, 400, [30, 60, 90]), note, page), 0)
  assert.ok(speckled(picture(300, 400, [30, 60, 90], [[52, 64, 4, [250, 250, 250]], [112, 60, 4, [250, 250, 250]]]), note, page) > 0.3)
  const empty = emptyField(picture(300, 400, [30, 60, 90]), [note], page)
  assert.ok(empty.w > 0.95 && empty.h > 0.7 && empty.y > 0.15, JSON.stringify(empty))
})
test('a place too small to read from afar is found', async () => {
  const { pages: [sheet], c, page } = await one('event/pattern-night'), place = words(sheet).find(({ id }) => id === 'place')
  assert.deepEqual(checkOf(sheet, c, page, null, { family: 'event' }).filter((fault) => /small/.test(fault)), [])
  assert.ok(checkOf({ notes: sheet.notes.map((n) => (n === place ? { ...n, size: 13 } : n)) }, c, page, null, { family: 'event' }).some((fault) => fault.startsWith('place: 13')))
})

// ---- what is shown first, and in which colors
const take = (id, { samples = [], field = null, wanted = false, picks = null, thing = 'cup' } = {}) => ({ id, built: { facts: { id, picks, wanted }, content: { thing }, sheets: [{ sheet: { notes: [{ words: true, text: 'Theirs' }, ...samples.map((text) => ({ words: true, sample: true, text }))] }, field }] } })
const order = (...takes) => rankOf(takes).map(({ id }) => id)
test('the page that came out best is shown first', () => {
  assert.deepEqual(order(take('a'), take('b'), take('c')), ['a', 'b', 'c']) // what the agent put first stays first
  assert.deepEqual(order(take('asks', { samples: ['Day', 'Start time', 'Place'] }), take('has all')), ['has all', 'asks'])
  assert.deepEqual(order(take('half empty', { field: { w: 1, h: 0.4 } }), take('full')), ['full', 'half empty'])
  assert.deepEqual(order(take('no thing of theirs', { picks: 'thing', thing: null }), take('theirs')), ['theirs', 'no thing of theirs'])
  assert.deepEqual(order(take('a'), take('b'), take('asked for by name', { wanted: true }))[0], 'asked for by name')
})
test('one template wears other colors for another request, the same for the same words, and never a dark page by chance', () => {
  const plain = { family: 'event', scenes: {}, themes: ['red', 'blue', 'green', 'night'] }, ask = (words) => themeFor(plain, { turns: [words] })
  const seen = new Set(Array.from({ length: 60 }, (_, i) => ask(`a flyer for street number ${i}`)))
  assert.deepEqual([...seen].sort(), ['blue', 'green', 'red'])
  assert.equal(ask('a flyer for the garden'), ask('a flyer for the garden'))
  assert.equal(themeFor({ ...plain, scenes: { fair: {} } }, { turns: ['a flyer'] }), null) // its scene calls for its colors
  assert.equal(themeFor({ ...plain, family: 'resume' }, { turns: ['a resume'] }), null)
})
test('a headline does not end on one short word under full lines', async () => {
  await loadContent()
  const facts = TEMPLATES.find(({ id }) => id === 'post/shop-card'), template = (await facts.load()).default, content = { ...said(facts, 'en', 'usual', 0), title: { text: 'Open Sunday for Leap Day' }, facts: [], line: null, act: null }
  for (const size of facts.sizes) for (const { sheet } of [fill(template, content, { size }).pages[0]].map((sheet) => ({ sheet }))) assert.notEqual(sheet.notes.find(({ id }) => id === 'title').rows.length, 4, size)
})
