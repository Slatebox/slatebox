// All the boards a team can start from (make/boards.mjs): every ready-made one of the library stands under Boards once, in a
// group of its own kind and with a small drawing on disk, the count is what stands there, and the words in the box narrow them.
// The page around them: start-ready-page.test.mjs. Run: node --import ./scripts/one-engine.mjs --test scripts/start-boards.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalog } from 'slateboxjs/catalog'
import { BOARDS, BOARD_GROUPS, LINES, TWINS, boardGroups, boardStrip, boardsFor, countBoards } from '../web/app/imports/api/common/make/boards.mjs'
import { MAKE, firstMakes, makesIn } from '../web/app/imports/api/common/make/list.mjs'
import { READS, readyCards } from '../web/app/imports/api/common/make/ready.mjs'
import { LIBRARY_CATEGORIES } from '../web/app/imports/api/common/library-model.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { SECURITY_TEMPLATES } from '../web/app/imports/api/common/security/templates.mjs'
import { boardSlates } from './slate-stills.mjs'

const listed = (kind) => ({ slug, title, summary, category, synonyms = [] }) => ({ id: `builtin-${slug}`, slug, title, summary, category, tags: synonyms.slice(0, 12), kind, origin: 'builtin', indexed: true })
const slates = [...LIBRARY_SLATES, ...SECURITY_TEMPLATES.map((entry) => ({ ...entry, category: 'map' }))].filter(({ slug }) => boardSlates().some(([one]) => one === slug))
const answers = [{ items: catalog.map(({ id, name, line, group, synonyms }) => listed('component')({ slug: id, title: name, summary: line, category: group, synonyms })) }, { items: slates.map(listed('slate')) }]
const groups = boardGroups(readyCards('boards', answers)), all = groups.flatMap(({ cards }) => cards)
const names = (text, on = []) => boardsFor(text, groups, on).groups.flatMap(({ cards }) => cards.map(({ title }) => title))

test('every ready-made board stands there once, whichever way it is made, and the number is theirs', () => {
  assert.deepEqual(all.map(({ slug }) => slug).sort(), [...catalog.map(({ id }) => id), ...slates.map(({ slug }) => slug)].sort())
  assert.equal(countBoards(groups), catalog.length + slates.length)
  assert.deepEqual([BOARDS.all(countBoards(groups)), BOARDS.all(0)], [`All ${catalog.length + slates.length} boards`, 'All boards'])
  assert.deepEqual(groups.map(({ id }) => id), BOARD_GROUPS.map(({ id }) => id))
  assert.ok(groups.every(({ cards }) => cards.length >= 4 && cards.length <= 14), 'no wall and no lonely one')
  assert.equal(READS.boards.length, answers.length)
  // the ones made at once are the list's own boards, and their twin is in the library
  assert.deepEqual(Object.keys(TWINS).sort(), makesIn('boards').map(({ id }) => id).filter((id) => !['flow', 'picture', 'empty'].includes(id)).sort())
  for (const [id, [slug, group]] of Object.entries(TWINS)) { assert.ok(catalog.some((entry) => entry.id === slug), id); assert.ok(BOARD_GROUPS.some((one) => one.id === group), id) }
  assert.equal(MAKE.find(({ id }) => id === 'decision').entry, TWINS.decision[0])
})

test('every ready-made board says what it is for in a line of its own that is never cut', () => {
  const copied = all.filter(({ row }) => !row)
  assert.deepEqual(copied.map(({ slug }) => slug).filter((slug) => !LINES[slug]), [], 'a new board needs its line in make/boards.mjs')
  assert.deepEqual(Object.keys(LINES).filter((slug) => !copied.some((card) => card.slug === slug)), [], 'a line for a board that is not there')
  for (const { slug, line } of all) assert.ok(line.length <= 40 && !/[.…]$/.test(line), `${slug}: ${line}`)
  assert.equal(new Set(all.map(({ line }) => line)).size, all.length)
})

test('no finished board opens with a note that tells how to use Slatebox (the library page of the board says it)', () => {
  const words = (value, key) => (typeof value === 'string' ? (['text', 'label', 'title', 'body', 'prompt'].includes(key) ? [value] : []) : value && typeof value === 'object' ? Object.entries(value).flatMap(([name, one]) => words(one, name)) : [])
  const tells = /\b(ask|tell) (the agent|slatebox)\b|\bhow to (run|use|read|edit)\b|\bhow this (board|slate)\b|\bslatebox\b|make it yours|replace the example|\bdrag\b|more ›/i
  const read = boardSlates().map(([slug, slate]) => [slug, words(slate().nodes)])
  assert.ok(read.every(([, texts]) => texts.length > 10), 'the slates were read')
  const found = read.map(([slug, texts]) => [slug, texts.filter((text) => tells.test(text)).map((text) => text.slice(0, 90))]).filter(([, texts]) => texts.length)
  assert.deepEqual(found, [])
})

test('every ready-made board has its drawing on disk', () => {
  for (const { slug } of all) assert.match(readFileSync(new URL(`../web/app/public/library/${slug}-still.svg`, import.meta.url), 'utf8'), /^<svg /, slug)
})

test('a board somebody made stands in its group too: approved ones among the rest, a team\'s own after them, and one of a new kind is not lost', () => {
  const own = (slug, more) => ({ id: slug, slug, title: slug, summary: '', kind: 'component', origin: 'user', indexed: true, ...more })
  const got = boardGroups(readyCards('boards', [{ items: [own('approved', { category: 'track' }), own('ours', { category: 'track', indexed: false, audience: 'team' }), own('waits', { category: 'track', indexed: false }), own('odd', { category: null }), own('budget', { category: 'plan' })] }, { items: [] }]))
  const of = (id) => got.find((group) => group.id === id)?.cards.map(({ slug, row }) => (row ? `make ${row.id}` : slug))
  assert.deepEqual(of('track'), ['make week', 'make deals', 'approved', 'ours'])
  assert.deepEqual(of('teach'), ['odd'])
  assert.ok(of('plan').includes('budget') && of('plan').includes('make money'), 'somebody\'s own of the same address is not taken for ours')
  for (const category of LIBRARY_CATEGORIES) assert.ok(BOARD_GROUPS.some(({ from }) => from.includes(category)), category)
})

test('a library that answers nothing leaves the ones this page makes', () => {
  for (const cards of [undefined, []]) assert.deepEqual(boardGroups(cards).flatMap((group) => group.cards.map(({ row }) => row.id)).sort(), Object.keys(TWINS).sort())
  const here = firstMakes({ on: { designs: true, infographics: true } }).map(({ id }) => id), strip = boardStrip(boardGroups([]), here)
  assert.ok(strip.length >= 3 && strip.every(({ row }) => !here.includes(row.id)))
})

test('the first page shows one finished board of every group', () => {
  const strip = boardStrip(groups, [])
  assert.deepEqual([strip.length, strip.filter(({ row }) => row).length], [BOARD_GROUPS.length, 0])
})

test('the words in the box narrow the boards to those that meet the most of them', () => {
  assert.ok(names('retro').includes('Retro') && names('retro').includes('Start, stop, continue retro') && names('retro').length < 6)
  for (const [text, first, most] of [['kanban', 'Weekly board', 4], ['okr', 'Goals & owners', 4], ['swot', 'SWOT analysis', 1], ['who does what', null, 60], ['org chart', 'Reorg & hiring sandbox', 3], ['an agenda for our weekly meeting', 'Weekly team sync', 3], ['roadmap', 'Our plan', 5], ['5 whys', 'Retro', 4], ['mindmap', 'Mind map', 2]]) {
    const got = names(text)
    if (first) assert.ok(got.includes(first), `${text}: ${got}`)
    assert.ok(got.length <= most, `${text}: ${got}`)
  }
  // nothing by that name: all of them, and the page says so; small words alone narrow nothing
  assert.deepEqual([boardsFor('zebra', groups).none, names('zebra').length], [true, all.length])
  for (const text of ['', 'make me a new board', '  ']) assert.deepEqual([boardsFor(text, groups).none, names(text).length], [false, all.length], text)
  assert.ok(names('swot', ['week']).includes('Weekly board'), 'the one Enter makes stays in sight')
  assert.deepEqual([BOARDS.said(3, 54, false), BOARDS.said(54, 54, false), BOARDS.said(54, 54, true), BOARDS.said(9, 0, false)], ['3 of 54 boards', '54 boards', 'None by that name. All 54 are here.', ''])
})

test('plain words, short names', () => {
  for (const { title, line } of all) { assert.ok(title.length <= 32, title); assert.ok(line, title) }
  for (const words of [BOARDS.heading, ...BOARD_GROUPS.map(({ label }) => label)]) assert.doesNotMatch(words, /\bAI\b|template|component|—/i)
})
