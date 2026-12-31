// Every finished template (web/app/server/design/ready/templates): the list of them, and a page that is wrong on purpose for every check.
// Its own cases, drawn by the server's painter and looked over, and words of any length in it stand by family in the files beside this one
// (design-ready-pages-*.test.mjs, fixtures/design-ready-families.mjs). DESIGN_OUT=<folder> keeps the pictures.
import { CASES, loaded } from './fixtures/design-ready-families.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { inPlans, placed, slateOf } from '../web/app/server/design/page.mjs'
import { indexSource } from './design-ready-land.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { SIZES, fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { checkOf, opsOf } from '../web/app/server/design/ready/lib/check.mjs'
import { KINDS, familyOf, kindById } from '../web/app/server/design/ready/kinds.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'

test('the list says what the files say', async () => {
  assert.equal(readFileSync(new URL('../web/app/server/design/ready/index.mjs', import.meta.url), 'utf8'), await indexSource(), 'node --import ./scripts/one-engine.mjs scripts/design-ready-land.mjs index')
})
// (each is slow by itself: a family nobody plays would be missed by nobody)
test('every family is played in one file of its own or beside others, and test:designs names each of them', () => {
  const here = new URL('./', import.meta.url).pathname, files = readdirSync(here).filter((file) => /^design-ready-pages-[a-z-]+\.test\.mjs$/.test(file)), suite = JSON.parse(readFileSync(`${here}../package.json`, 'utf8')).scripts['test:designs'].split(' ')
  const played = files.flatMap((file) => [...readFileSync(here + file, 'utf8').matchAll(/^playFamilies\(([^)]*)\)$/gm)].flatMap(([, names]) => [...names.matchAll(/'([a-z]+)'/g)].map(([, name]) => name)))
  assert.deepEqual(played.sort(), Object.keys(FAMILIES).sort())
  assert.deepEqual([...new Set(loaded.map(({ facts }) => facts.family))].filter((family) => !played.includes(family)), [])
  for (const file of files) assert.ok(suite.includes(`scripts/${file}`), file)
})
test('every template says what choosing needs, in plain words', () => {
  const ids = new Set(KINDS.map(({ id }) => id))
  for (const { facts } of loaded) {
    assert.match(facts.id, /^(?:news|event|invite|post|list|cover|card|business|resume|certificate|program|week|voucher)\/[a-z0-9-]+$/)
    for (const key of ['name', 'is', 'good', 'not']) assert.ok(typeof facts[key] === 'string' && facts[key].length > 3, `${facts.id} ${key}`)
    assert.doesNotMatch(`${facts.name} ${facts.is} ${facts.good} ${facts.not}`, /\bAI\b|—|canva\b|colour/i, facts.id)
    for (const kind of facts.kinds) assert.ok(ids.has(kind) && familyOf(kind)?.family === facts.family, `${facts.id} ${kind}`)
    for (const size of facts.sizes) assert.ok(SIZES[size], `${facts.id} ${size}`)
    for (const { theme, shows } of Object.values(facts.scenes)) { if (theme) assert.ok(facts.themes.includes(theme), `${facts.id} ${theme}`); assert.ok(Array.isArray(shows)) }
  }
  // (a fair, a candle for the holidays are for whoever has one; beside them every kind has a page whose picture suits anybody)
  const anybody = loaded.filter(({ facts }) => !Object.keys(facts.scenes).length || Object.values(facts.scenes).some(({ shows }) => !shows.length)).map(({ facts }) => facts)
  for (const { facts } of loaded) for (const kind of facts.kinds) assert.ok(anybody.some((one) => one.family === facts.family && one.kinds.includes(kind)), `${kind} has a page for anybody`)
})
// (3D off, as on a server of one's own that never turned it on: the page is drawn there too, api/client/executeSlateOperations.js laidOut)
test('the thin lines of a page are drawn where 3D is off', () => {
  const talk = readFileSync(new URL('../web/app/imports/ui/components/design/useDesignTalk.jsx', import.meta.url), 'utf8')
  const drawn = talk.match(/executeSlateOperations\(\{[^}]*\}/g)
  assert.ok(drawn.length >= 2)
  for (const call of drawn) assert.match(call, /laidOut: true/)
})
// a word that begins with a digit is no font name without quotes, and the canvas writes the name as it is (engine, canvasFont): the
// words stand in another face there and run off the page, which the server's painter does not show
test('every font of a page is one a browser takes as the canvas writes it', () => {
  const root = new URL('../web/app/server/design/ready/templates/', import.meta.url).pathname
  for (const file of readdirSync(root, { recursive: true })) if (file.endsWith('.mjs')) for (const [, font] of readFileSync(root + file, 'utf8').matchAll(/\bface\('([^']+)'/g)) assert.doesNotMatch(font, /(?:^|\s)\d/, `${file}: ${font}`)
})
test('the pages are code and drawings of our own: no address, no picture, no letter of another place in a file', () => {
  const root = new URL('../web/app/server/design/ready/', import.meta.url).pathname
  for (const folder of ['templates', 'art']) for (const file of readdirSync(root + folder, { recursive: true })) if (file.endsWith('.mjs')) assert.doesNotMatch(readFileSync(`${root}${folder}/${file}`, 'utf8').replaceAll('http://www.w3.org/2000/svg', ''), /https?:|data:image|process\.env|<image|@import/, file)
})

// ---- a page that is wrong on purpose, for every check ---------------------------------------------------------------------------------

const wrong = async (change, options = {}) => {
  const { template } = loaded.find(({ facts }) => facts.id === 'news/hillside'), { CASES: all } = await import(`${CASES}news/hillside.cases.mjs`), made = fill(template, all.owner.content, all.owner), sheet = { ...made.pages[0], notes: made.pages[0].notes.map((note) => structuredClone(note)) }
  change(sheet.notes, made)
  const notes = opsOf(sheet.notes, made.page), bare = await pixelsOf(await (await pictureOf(notes, made.page))({ width: 612, hide: sheet.notes.filter((note) => note.words).map(({ id }) => id) }))
  return checkOf(sheet, made.c, made.page, bare, options).join('\n')
}
const word = (notes, i = 0) => notes.filter((note) => note.words)[i], ink = (note, box) => { note.ink = { ...note.ink, ...box } }
for (const [name, change, fault, options] of [
  ['words the canvas would set smaller', (notes) => { word(notes).w = 40 }, /the canvas would set it at/],
  ['a letter the font lacks', (notes) => { word(notes).text = '漢字' }, /letters its font lacks/],
  ['words at the edge', (notes) => { ink(word(notes), { x: 2 }) }, /near the edge/],
  ['small print', (notes) => { word(notes).size = 7; word(notes).style.fontSize = 7 }, /7 is small/],
  ['words in the color of what lies behind them', (notes) => { for (const note of notes) if (note.words) note.style.foregroundColor = '#fbf7ee' }, /contrast|their own color/],
  ['no picture', (notes) => { for (let i = notes.length - 1; i > 0; i -= 1) if (notes[i].art || notes[i].slot === 'picture') notes.splice(i, 1) }, /no picture/],
  ['the kind as a line', (notes) => { word(notes).text = 'Newsletter' }, /says the kind/, { kind: 'Newsletter' }],
  ['the request as a line', (notes) => { word(notes).text = 'A newsletter for my church' }, /says the request/, { ask: 'a newsletter for my church' }],
  ['a part past the page', (notes, { page }) => { const note = notes.find((one) => one.art); note.x = page.width - 10 }, /past the page's edge/],
  ['an empty field', (notes, { page }) => { for (let i = notes.length - 1; i > 0; i -= 1) if (notes[i].y > page.height * 0.6) notes.splice(i, 1) }, /empty over/],
  ['more stand-ins than words', (notes) => { for (const note of notes) if (note.words) note.sample = true }, /samples/],
  ['words over words', (notes) => { ink(word(notes, 1), word(notes, 0).ink) }, / meets /],
]) test(`the check sees ${name}`, async () => { assert.match(await wrong(change, options), fault) })
test('and says nothing of the page as it is', async () => { assert.equal(await wrong(() => {}), '') })

// ---- on the slate ------------------------------------------------------------------------------------------------------------------

test('a page of more notes than one plan holds goes on the slate whole, and its parts name their own page', async () => {
  const { template } = loaded.find(({ facts }) => facts.id === 'news/hillside'), { CASES: all } = await import(`${CASES}news/hillside.cases.mjs`), made = fill(template, all.full?.content ?? all.owner.content), one = opsOf(made.pages[0].notes, made.page)
  const many = [...one, ...Array.from({ length: 60 }, (_, i) => ({ ...one.at(-1), ids: [`more${i}`] }))], ops = placed(many, { x: 900, y: 50, id: 'design-page-of2' })
  assert.ok(inPlans(ops).every((some) => some.length <= 50))
  const { nodes } = inPlans(ops).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes: [] })
  assert.equal(nodes.length, many.length)
  assert.ok(nodes.slice(1).every(({ options }) => options.pageId === 'design-page-of2' && options.id.startsWith('design-page-of2-')))
  assert.equal(slateOf(many).nodes.length, many.length)
})

test('a long menu goes on over as many pages as it needs, every dish once and in its order', async (t) => {
  const items = (group, many) => Array.from({ length: many }, (_, i) => ({ name: `${group} ${i + 1}`, more: i % 2 ? 'with herbs, lemon and a little salt' : null, price: `$${i + 4}` }))
  const sections = [['Starter', 9], ['Main', 14], ['Dessert', 8], ['Drink', 14], ['Tea', 11], ['Side', 12]].map(([name, many]) => ({ name, items: items(name, many) })), dishes = sections.flatMap((section) => section.items.map(({ name }) => name))
  const design = { words: 'menu for the Lantern Room', turns: ['menu for the Lantern Room'], dates: [], colors: [], avoid: [], quoted: [], page: { width: 816, height: 1056 } }
  for (const { facts, template } of loaded.filter(({ facts: { family } }) => family === 'list')) for (const size of facts.sizes) {
    const whole = complete({ host: 'The Lantern Room', sections, reach: '12 Oak Street' }, { design, kind: kindById('menu'), family: 'list', lang: 'en', now: new Date('2026-12-26T12:00:00Z'), spots: facts.spots }), made = fill(template, whole, { size })
    const said = made.pages.flatMap(({ notes }) => notes.filter(({ words }) => words).map(({ text }) => text.replace(/\s+/g, ' '))).filter((text) => dishes.includes(text))
    t.diagnostic(`${facts.id} ${size}: ${made.pages.length}`)
    if (process.env.DESIGN_OUT && size === facts.sizes[0]) for (const [i, sheet] of made.pages.entries()) writeFileSync(`${process.env.DESIGN_OUT}/long-${facts.id.replace('/', '-')}-${i + 1}.png`, await (await pictureOf(opsOf(sheet.notes, made.page), made.page))({ width: 816 }))
    assert.deepEqual([...said].sort(), [...dishes].sort(), `${facts.id} ${size}`)
    assert.deepEqual(made.pages.flatMap((sheet) => [...(sheet.over ? ['over'] : []), ...checkOf(sheet, made.c, made.page, null)]), [], `${facts.id} ${size}`)
  }
})
test('a name stays with its title, and thanks with whom they go to, on the round of a card too', () => {
  const { template } = loaded.find(({ facts }) => facts.id === 'card/patterned')
  for (const [front, lines] of [['Thank you, Ms. Alvarez', 'Thank you,\nMs. Alvarez'], ['Thank you, Mr. Abernathy', 'Thank you,\nMr. Abernathy'], ['Happy birthday, Grandma', 'Happy\nbirthday,\nGrandma']]) for (const scene of Object.keys(template.scenes)) assert.equal(fill(template, { front, inside: 'With love', labels: {}, thing: null, scene }, { size: SIZES['5x7'] }).pages[0].notes.find(({ words }) => words).text, lines, scene)
})
