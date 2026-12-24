// A design made on a slate that holds a board stands beside the board from the first look at it, not only once it is kept
// (2026-12-24: the three to choose from were drawn over the board's columns, since a board's notes are not among slate.nodes).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLaneWorkshop } from 'slateboxjs/workshops/model'
import { boardAreas } from '../web/app/server/actions/beside-boards.mjs'
import { placeOn } from '../web/app/server/design/runs.mjs'
import { createDesigns } from '../web/app/server/exec/design-draft.mjs'
import { boardNotes } from '../web/app/imports/ui/common/boardNotes.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { world } from './fixtures/design-world.mjs'

const FLYER = 'make a flyer for our team offsite, April 9, Pine Lodge'
const workshop = createLaneWorkshop({ title: 'Our week', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Doing' }, { id: 'c', label: 'Done' }], cards: [] })
const note = { options: { id: 'how', text: 'How this board works', xPos: 40, yPos: 40, width: 260, height: 200 }, relationships: { associations: [] } }
const slate = { nodes: [note], options: { workshopOrigin: { x: 380, y: 40 } }, creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop } } }
const right = (boxes) => Math.max(...boxes.map((box) => box.x + box.width))

test('on the server, a page goes right of the board, also of one added later', () => {
  const [area] = boardAreas(slate)
  assert.ok(area.width > 500, 'the board can be read')
  for (const at of [placeOn(slate), createDesigns({ message: FLYER, board: slate }).place]) assert.ok(at.x >= right([area]) + 80, `${at.x} is right of ${right([area])}`)
  const two = { ...slate, boards: { b2: { revision: 0, model: { version: 1, kind: 'workshop', workshop }, origin: { x: 3000, y: 40 } } }, boardSeq: 2 }
  assert.ok(placeOn(two).x >= right(boardAreas(two)) + 80)
})

test('a slate with no board has its page where it had it', () => {
  assert.deepEqual(placeOn({ nodes: [note] }), { x: 380, y: 40, id: 'design-page' })
  assert.deepEqual(placeOn({ nodes: [] }), { x: 0, y: 0, id: 'design-page' })
})

test('the page reads the places of what a board draws, and only of that', () => {
  const lane = { id: 'lane', options: { id: 'lane', x: 380, y: 40, width: 900, height: 600 } }, own = { id: 'own', options: { id: 'own', x: 0, y: 0, width: 10, height: 10 } }
  const waits = { id: 'preview-a', options: { id: 'preview-a', x: 2000, y: 40, width: 900, height: 1200 } } // one of those to choose from: no board's
  const engine = { nodes: { allNodes: [lane, own, waits] }, isDerivedNode: (node) => node !== own }
  assert.deepEqual(boardNotes(engine).map(({ options }) => options), [{ id: 'board-lane', xPos: 380, yPos: 40, width: 900, height: 600 }])
  assert.deepEqual(boardNotes(null), [])
  assert.deepEqual(boardNotes({}), [])
})

test('with no agent here, the ready-made ones are shown and land beside the board', async () => {
  const lanes = [{ options: { id: 'board-lane', xPos: 380, yPos: 40, width: 1500, height: 600 } }]
  const w = world({ nodes: [note], host: { pageInView: () => null, boards: () => lanes } })
  await w.talk.refused({ error: 'drafting-off' }, FLYER, { turn: 't' })
  const { items } = w.state().choice
  assert.equal(items.length, 3)
  for (const { page } of items) assert.ok(page.x >= 1960, `shown at ${page.x}`)
  await w.talk.pick(items[0].key)
  const page = optionsOf(w.nodes()).find((o) => o.page)
  assert.ok((page.x ?? page.xPos) >= 1960, `on the slate at ${page.x ?? page.xPos}`)
})
