// Before and After: what a change that waits for Keep does to what is there, in one or two plain lines and on the canvas.
import assert from 'node:assert/strict'
import test from 'node:test'
import { changedNotes, whatChanged } from '../web/app/imports/api/common/what-changed.mjs'
import { previewArtwork, previewShownLine } from '../web/app/imports/api/common/conversation-preview.mjs'
import { keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { besideWhat, hasBefore } from '../web/app/imports/ui/common/beforeAfter.mjs'
import { canvasOfWrites, whatOfWrites } from '../web/app/server/exec/conversation.mjs'
import { cone, pop } from './fixtures/pops.mjs'

const note = (id, more = {}, links = []) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60, backgroundColor: '#ffffff', ...more }, relationships: { associations: links } })
const next = (nodes, changes) => nodes.map((node) => ({ ...node, options: { ...node.options, ...changes[node.options.id] } }))

test('one or two lines say what changes, in the slate’s own words', () => {
  const nodes = [note('a', { text: 'Back on the menu', partName: 'Title' }), note('b', { text: 'Doors at 7' }), note('c'), note('d', { text: '', artwork: pop(40) })]
  assert.deepEqual(whatChanged(nodes, nodes), [])
  assert.deepEqual(whatChanged(nodes, [...nodes, note('new')]), [], 'what is added is listed by the card')
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'Back in July' } })), ['The heading says “Back in July” instead of “Back on the menu”.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { b: { text: 'Doors at 8' } })), ['It says “Doors at 8” instead of “Doors at 7”.'])
  assert.deepEqual(whatChanged([note('a', { text: 'It is\nback.' })], [note('a', { text: 'Soon.' })]), ['It says “Soon” instead of “It is back”.'], 'one period, not two')
  const pink = { backgroundColor: '#ffccdd' }
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: pink, b: pink, c: pink })), ['3 notes get other colors.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { d: { artwork: cone } })), ['The pistachio ice cream bar becomes a double scoop cone.'])
  assert.deepEqual(whatChanged(nodes, nodes.slice(2)), ['2 notes are taken out.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'July' }, b: pink })), ['The heading says “July” instead of “Back on the menu”.', '“Doors at 7” gets other colors.'])
  assert.deepEqual(whatChanged(nodes, next(nodes, { a: { text: 'July' }, b: pink, c: { fontSize: 40 }, d: { xPos: 40 } })), ['The heading says “July” instead of “Back on the menu”.', '3 other notes change too.'], 'never more than two')
  assert.equal(changedNotes(nodes, nodes.slice(1))[0].now, null)
})

const writes = (operations, report = {}) => [{ n: 1, method: 'slates.applyOperations', input: { shareId: 's' }, body: { operations, report } }]
const update = (ids, changes) => ({ kind: 'update_nodes', target: { ids }, changes })

test('every kind of change is drawn over what it changes, as it will be; what goes is out of sight', () => {
  const board = { nodes: [note('a'), note('b', { xPos: 200 }), note('c', { xPos: 400 })] }
  const shown = canvasOfWrites(board, writes([update(['a'], { text: 'Warmer' }), update(['b'], { backgroundColor: '#ffccdd' }), { kind: 'delete_nodes', target: { ids: ['c'] } }]), 's')
  assert.deepEqual(shown.changed.map(({ options, asIs }) => [options.id, asIs]), [['a', true], ['b', true]])
  assert.deepEqual(shown.gone, ['c'])
  assert.equal(hasBefore({ canvas: shown }), true)
  const art = previewArtwork(shown, board.nodes.map(({ options: o }) => ({ id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
  assert.deepEqual([art.change, art.gone, art.notes.map(({ over }) => over)], [true, ['c'], ['a', 'b']])
  const [, b] = art.notes
  assert.deepEqual([b.options.backgroundColor, b.options.borderStyle], ['#ffccdd', undefined], 'its own look is what there is to judge')
  assert.ok(art.bounds.width >= 500, 'what goes is in view too')
  assert.deepEqual(whatOfWrites(board, writes([update(['a'], { text: 'Warmer' })]), 's'), ['It says “Warmer” instead of “a”.'])
  assert.equal(hasBefore({ canvas: canvasOfWrites(board, writes([{ kind: 'add_nodes', ids: ['n'], text: 'New' }], { created: ['n'] }), 's') }), false, 'only what is added has no before')
})

test('a note that moves with lines on it is told, not drawn: its lines would stay behind', () => {
  const board = { nodes: [note('a', {}, [{ id: 'l', childId: 'b' }]), note('b', { xPos: 200 }), note('c', { xPos: 400 })] }
  const shown = canvasOfWrites(board, writes([update(['b', 'c'], { y: 300 })]), 's')
  assert.deepEqual(shown?.changed?.map(({ options }) => options.id) ?? [], ['c'])
  assert.deepEqual(whatOfWrites(board, writes([update(['b', 'c'], { y: 300 })]), 's'), ['2 notes move.'])
})

test('the card says it once', () => {
  const draft = { labels: ['Moves or restyles 3 notes'], changes: [{ id: 'a', before: 'one', after: 'two' }], what: ['x'], canvas: { nodes: [], changed: [{}] } }
  assert.deepEqual(besideWhat(draft), { labels: [], changes: [] })
  assert.equal(besideWhat({ ...draft, changes: [{ id: 'a', before: 'long '.repeat(30), after: 'two' }] }).changes.length, 1)
  assert.deepEqual(besideWhat({ labels: draft.labels, changes: draft.changes }).labels, draft.labels)
  assert.equal(previewShownLine(draft), 'Shown on the canvas as it would be. Nothing changes until you keep it.')
  assert.equal(keptReply({ ...draft, what: ['3 notes get other colors.'] }), 'Done. 3 notes get other colors.', 'and so does the talk, once it is kept')
})
