// One list for "What should we make?" (make/list.mjs) and one for page sizes (design/sizes.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DOOR, GROUPS, MAKE, firstMakes, groupLink, madeNext, makeLink, makeOf, makesHere, makesIn } from '../web/app/imports/api/common/make/list.mjs'
import { keepMade, madeHere } from '../web/app/imports/api/common/make/made.mjs'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { SIZES, SIZE_GROUPS, boxOf, pageChange, saidSize, sideRange, sizeNamed, sizeOf, typedSize } from '../web/app/imports/api/common/design/sizes.mjs'
import { handsOver } from '../web/app/imports/ui/jotai/make.mjs'
import { JOBS, hasStarted } from '../web/app/imports/api/common/first-slate.mjs'
import { DESIGNS } from '../web/app/imports/api/common/design/request.mjs'
import { SHAPES } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { catalogEntry } from '../web/app/imports/api/common/library.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadContent, pageBox } from 'slateboxjs/design'

await loadContent()

const all = { designs: true, infographics: true }
const ids = (rows) => rows.map(({ id }) => id)

test('every row is whole, plain and short', () => {
  assert.equal(new Set(ids(MAKE)).size, MAKE.length)
  for (const row of MAKE) {
    assert.match(row.id, /^[a-z-]+$/)
    assert.ok(row.label.length <= 18 && row.line.length <= 22, `${row.id}: ${row.line}`)
    for (const words of [row.label, row.line, row.ask ?? '', row.hint ?? '']) assert.doesNotMatch(words, /\bAI\b|—|canva\b|miro\b|colour|organis/i, row.id)
    for (const id of row.also) assert.ok(makeOf(id), `${row.id} also ${id}`)
    if (row.group) assert.ok(GROUPS.some(({ id }) => id === row.group), row.id)
    if (row.opens === 'design' && row.id !== 'size') assert.ok(sizeOf(row.page), row.id)
    if (!['picture', 'empty'].includes(row.opens)) assert.ok(row.ask && row.hint, row.id)
    if (row.opens === 'job') assert.ok(JOBS.some(({ id }) => id === row.id), `${row.id} is a board the server builds`)
    if (row.entry) assert.ok(catalogEntry(row.entry), row.entry)
  }
  for (const job of JOBS) assert.ok(makeOf(job.id), `${job.id} keeps its place in the list`)
  // every design Slatebox can draw is found here
  for (const { id } of DESIGNS) assert.ok(makeOf(id) || id === 'ad' || id === 'announcement', id)
})
test('the first eight: a board, an infographic, a presentation, a course and a design together, and without designs the boards move up', () => {
  assert.deepEqual(ids(firstMakes({ on: all })), ['ship', 'infographic', 'presentation', 'course', 'invitation', 'week', 'flyer', 'lookback'])
  assert.deepEqual(ids(firstMakes({ on: { infographics: true } })), ['ship', 'infographic', 'presentation', 'course', 'week', 'lookback', 'flow', 'deals'])
  assert.deepEqual(ids(firstMakes({ on: all, count: 6 })), ['ship', 'infographic', 'presentation', 'course', 'invitation', 'week'])
})
test('someone back: an empty slate first, then the two kinds they made last, and nothing twice', () => {
  const made = [{ id: 'menu', at: 3 }, { id: 'ship', at: 2 }, { id: 'flow', at: 1 }]
  assert.deepEqual(ids(firstMakes({ on: all, made, member: true })), ['empty', 'menu', 'ship', 'infographic', 'presentation', 'course', 'invitation', 'week'])
  assert.deepEqual(ids(firstMakes({ on: {}, made, count: 3 })), ['ship', 'flow', 'presentation'], 'a design made while designs were on is not offered where they are off')
  assert.deepEqual(madeNext(made, 'flow', 9).map(({ id }) => id), ['flow', 'menu', 'ship'])
  assert.equal(madeNext(made, 'nothing', 9), made)
  let kept = null
  const storage = { getItem: () => kept, setItem: (_, value) => { kept = value } }
  keepMade(storage, 'menu', 1); keepMade(storage, 'flyer', 2)
  assert.deepEqual(madeHere(storage).map(({ id }) => id), ['flyer', 'menu'])
  assert.equal(hasStarted(null, kept), false, 'on its own it does not end the first run')
})
test('the filters hold everything but what only typing finds: designs in three whole rows', () => {
  assert.equal(makesIn('designs', all).length, 12)
  assert.equal(makesIn('boards', all).length, 12)
  assert.deepEqual(ids(makesIn('presentations', all)), ['presentation'])
  assert.deepEqual(ids(makesIn('infographics', all)), ['infographic'])
  // a visitor does not know what a "talk" is
  for (const { label } of GROUPS) assert.doesNotMatch(label, /talk/i)
  assert.deepEqual(ids(makesIn('designs', {})), [])
  assert.equal(makesIn('all', all).length, makesHere(all).filter((row) => !row.typed).length)
  assert.ok(!ids(makesIn('all', all)).includes('bookmark'))
})
test('a link opens a filter or a choice', () => {
  assert.equal(groupLink('?ref=courses'), 'courses')
  assert.equal(groupLink('?ref=presentations'), 'presentations')
  assert.equal(groupLink('?group=designs&ref=hn'), 'designs')
  assert.equal(groupLink('?group=nothing'), 'all')
  assert.equal(makeLink('?make=invitation', all).id, 'invitation')
  assert.equal(makeLink('?make=invitation', {}), null)
  assert.equal(DOOR.question, 'What should we make?')
})
test('one list of sizes: the engine takes each, and each is the size the starters are drawn at', () => {
  for (const one of SIZES) {
    assert.ok(SIZE_GROUPS.some(({ id }) => id === one.group), one.id)
    assert.deepEqual(boxOf(one), pageBox(one), one.id)
    const made = applyPlanToJSON({ options: {}, nodes: [], associations: [] }, { message: 'a page', operations: [{ kind: 'add_nodes', count: 1, ids: ['p'], shape: 'rectangle', x: 0, y: 0, text: '', style: { page: pageChange(one) } }] }).slate.nodes[0].options
    assert.deepEqual([made.page.w, made.page.h, made.page.unit, made.width, made.height], [one.w, one.h, one.unit, boxOf(one).width, boxOf(one).height], one.id)
  }
  const shapes = { post: 'post', story: 'story', wide: 'wide', invitation: 'invitation-5x7', letter: 'letter', a4: 'a4', poster: 'poster-18x24', front: 'card-5x7', us_front: 'business-card-us', eu_front: 'business-card-eu' }
  for (const [shape, id] of Object.entries(shapes)) {
    const { width, height } = boxOf(sizeOf(id))
    assert.ok(Math.abs(width - SHAPES[shape].width) < 0.1 && Math.abs(height - SHAPES[shape].height) < 0.1, shape)
  }
  assert.equal(sizeNamed({ unit: 'in', w: 5, h: 7 }).id, 'invitation-5x7')
  assert.equal(sizeNamed({ unit: 'in', w: 5, h: 7.5 }), null)
  assert.equal(saidSize(sizeOf('a5')), '148 x 210 mm')
})
test('a size typed by hand is taken exactly, or what is wrong is said', () => {
  assert.deepEqual(typedSize({ w: '8,25', h: '10.75', unit: 'in' }).size, { w: 8.25, h: 10.75, unit: 'in', bleed: 0.125, margin: 0.25 })
  assert.deepEqual(typedSize({ w: 1200, h: 630, unit: 'px' }).size, { w: 1200, h: 630, unit: 'px' })
  assert.match(typedSize({ w: '', h: 5, unit: 'in' }).problem, /from 0.5 to 52 inches/)
  assert.match(typedSize({ w: 9000, h: 5, unit: 'px' }).problem, /5000 pixels/)
  for (const unit of ['px', 'in', 'mm']) {
    const { least, most } = sideRange(unit)
    for (const n of [least, most]) {
      const { size } = typedSize({ w: n, h: n, unit })
      assert.doesNotThrow(() => applyPlanToJSON({ options: {}, nodes: [], associations: [] }, { message: 'a page', operations: [{ kind: 'add_nodes', count: 1, ids: ['p'], shape: 'rectangle', x: 0, y: 0, text: '', style: { page: pageChange(size) } }] }), `${n} ${unit}`)
    }
  }
})

test('the room a phone gives the conversation is asked for by name, and stays today\'s height without one', () => {
  const panel = readFileSync(new URL('../web/app/imports/ui/components/ConversationPanel.jsx', import.meta.url), 'utf8')
  assert.match(panel, /UNDER_CANVAS_ROOM = \{ door: '576px', talk: '424px' \}/)
  assert.match(panel, /asked \|\| \(previewRoom \? UNDER_CANVAS_PREVIEW_SHARE : UNDER_CANVAS_SHARE\)/)
})
test('a pick is handed to Ask Slatebox in words it reads, and only for a moment', () => {
  assert.equal(makeMessage(makeOf('invitation'), 'Wren and Otis, September 18'), 'Make an invitation: Wren and Otis, September 18')
  assert.equal(makeMessage(makeOf('invitation'), 'a wedding invitation for Wren and Otis'), 'a wedding invitation for Wren and Otis')
  assert.equal(makeMessage(makeOf('presentation'), 'our Q3 plan'), 'Make a presentation about our Q3 plan')
  assert.equal(makeMessage(makeOf('size'), '24 x 36 inches, for the window'), 'Make a design: 24 x 36 inches, for the window')
  assert.equal(makeMessage(makeOf('flow'), 'Intake → Review'), 'Intake → Review')
  assert.equal(makeMessage(null, 'hello'), 'hello')
  assert.equal(handsOver({ make: 'post', at: 1000 }, 2000), true)
  assert.equal(handsOver({ make: 'post', at: 1000 }, 200000), false)
  assert.equal(handsOver(null), false)
})
