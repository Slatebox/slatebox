// Where the notes of a wide drawing, and the steps of a flow, go (drawn-tree.mjs), carried out by the engine's own plan on a stored slate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON, summarizeSlate } from 'slateboxjs/operations'
import { drawnNotes } from '../web/app/imports/api/common/drawn-layout.mjs'
import { treeOperations, treePlaces } from '../web/app/imports/api/common/drawn-tree.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const box = (id, width = 180, height = 60) => ({ id, x: 100, y: 200, width, height })
const slateOf = (notes, pairs) => ({ options: { id: 's', name: 's' }, nodes: notes.map((one) => ({ options: { ...one, text: one.id, xPos: one.x, yPos: one.y },
  relationships: { associations: pairs.filter(([from]) => from === one.id).map(([from, to]) => ({ id: `${from}>${to}`, parentId: from, childId: to })) } })) })
const read = (slate) => Object.fromEntries(slate.nodes.map(({ options: o }) => [o.id, { x: o.xPos, y: o.yPos, width: o.width, height: o.height }]))
const lay = (notes, pairs, main = 'main') => {
  const slate = slateOf(notes, pairs), lines = summarizeSlate(slate).connections, placed = treePlaces(notes, lines, main)
  if (!placed) return null
  const { slate: after } = applyPlanToJSON(slate, { message: 'Laid out.', operations: treeOperations(placed, lines).slice(0, 50) })
  const at = read(after), all = Object.values(at)
  return { at, ends: Object.fromEntries(after.nodes.flatMap((node) => node.relationships.associations).map((line) => [line.id, [line.sourceAnchor, line.targetAnchor]])),
    wide: Math.max(...all.map((one) => one.x + one.width)) - Math.min(...all.map((one) => one.x)), high: Math.max(...all.map((one) => one.y + one.height)) - Math.min(...all.map((one) => one.y)),
    over: Object.entries(at).flatMap(([a, one], i, list) => list.slice(i + 1).filter(([, two]) => one.x < two.x + two.width && two.x < one.x + one.width && one.y < two.y + two.height && two.y < one.y + one.height).map(([b]) => `${a} on ${b}`)) }
}
const LEFT = { x: 0, y: 0.5 }, RIGHT = { x: 1, y: 0.5 }, TOP = { x: 0.5, y: 0 }, BOTTOM = { x: 0.5, y: 1 }
const fan = (branches, leaves) => {
  const pairs = Array.from({ length: branches }, (_, b) => [['main', `category_${b}`], ...Array.from({ length: leaves }, (__, l) => [`category_${b}`, `note_${b}_${l}`])]).flat()
  return [[box('main', 200, 90), ...pairs.map(([, id], i) => box(id, 150 + (i % 4) * 30, 50 + (i % 3) * 20))], pairs]
}

test('a wide drawing has its branches left and right of the title, on about a screen, nothing on anything', () => {
  for (const [branches, leaves] of [[8, 4], [6, 5], [3, 6], [9, 3]]) {
    const { at, ends, wide, high, over } = lay(...fan(branches, leaves))
    assert.deepEqual(over, [], `${branches} by ${leaves}`)
    assert.ok(wide < 1700 && high < 1800, `${branches} by ${leaves}: ${wide} by ${high}`)
    const middle = at.main.x + at.main.width / 2, left = Array.from({ length: branches }, (_, b) => b).filter((b) => at[`category_${b}`].x < middle)
    // (in order: down the left side, then down the right)
    assert.ok(left.length >= 1 && left.length < branches)
    assert.deepEqual(left, left.map((_, i) => i))
    for (let b = 0; b < branches; b += 1) for (const line of [`main>category_${b}`, `category_${b}>note_${b}_0`]) assert.deepEqual(ends[line], left.includes(b) ? [LEFT, RIGHT] : [RIGHT, LEFT], line)
  }
})

test('a tree that fits the screen stays one', () => {
  assert.equal(lay(...fan(3, 2)), null)
  assert.equal(lay([box('main'), box('note_a')], [['main', 'note_a']]), null)
})

const flow = (steps, details = 0, kind = 'category') => {
  const pairs = Array.from({ length: steps }, (_, i) => [[i ? `${kind}_${i - 1}` : 'main', `${kind}_${i}`], ...Array.from({ length: details }, (__, d) => [`${kind}_${i}`, `note_${i}_${d}`])]).flat()
  return [[box('main', 200, 90), ...pairs.map(([, id]) => box(id, id.startsWith('note_') && kind === 'category' ? 200 : 140))], pairs]
}
test('steps stand in rows that turn, each beside or below the one before, their notes under them', () => {
  for (const [steps, details] of [[3, 0], [5, 1], [6, 4], [9, 2], [12, 2]]) {
    const { at, ends, wide, high, over } = lay(...flow(steps, details))
    assert.deepEqual(over, [], `${steps} steps`)
    assert.ok(wide <= 2100 && high <= 1500, `${steps} steps: ${wide} by ${high}`)
    assert.ok(at.category_0.y > at.main.y + at.main.height && at.category_1.x > at.category_0.x)
    for (let i = 1; i < steps; i += 1) {
      const [from, to] = [at[`category_${i - 1}`], at[`category_${i}`]], line = ends[`category_${i - 1}>category_${i}`]
      if (Math.abs(from.y - to.y) < 1) assert.deepEqual(line, to.x > from.x ? [RIGHT, LEFT] : [LEFT, RIGHT])
      else { assert.ok(to.y > from.y + from.height && Math.abs(to.x + to.width / 2 - from.x - from.width / 2) < 1); assert.deepEqual(line, [BOTTOM, TOP]) }
    }
    for (let d = 0; d < details; d += 1) {
      assert.ok(at[`note_0_${d}`].y > at.category_0.y + at.category_0.height && at[`note_0_${d}`].x > at.category_0.x + at.category_0.width / 2)
      assert.deepEqual(ends[`category_0>note_0_${d}`], [BOTTOM, LEFT])
    }
  }
})

test('a flow that begins with its first step, and has no title, is one too', () => {
  const pairs = [...[0, 1, 2].map((n) => ['main', `note_m_${n}`]), ['main', 'category_1'], ...[0, 1].map((n) => ['category_1', `note_1_${n}`]), ['category_1', 'category_2'], ...[0, 1].map((n) => ['category_2', `note_2_${n}`])]
  const { at, ends, over } = lay([box('main'), ...pairs.map(([, id]) => box(id))], pairs)
  assert.deepEqual([over, ends['main>category_1'], at.category_2.x > at.category_1.x], [[], [BOTTOM, TOP], true])
})

test('one note on the last step says something of it: it is no step; steps that are notes are steps', () => {
  const { at } = lay(...flow(4, 1))
  assert.ok(at.note_3_0.y > at.category_3.y + at.category_3.height)
  assert.deepEqual([1, 2].map((i) => { const { at: notes } = lay(...flow(3, 0, 'note')); return notes[`note_${i}`].y === notes.note_0.y }), [true, true])
})

test('icons stand above their note, out of the way of its lines', () => {
  for (const [notes, pairs] of [fan(8, 4), flow(12, 2)]) {
    const icons = ['category_1', 'category_2'].map((id) => box(`${id}_noun_x`, 90, 90)), { at, over } = lay([...notes, ...icons], [...pairs, ['category_1', 'category_1_noun_x']])
    assert.deepEqual(over, [])
    for (const id of ['category_1', 'category_2']) assert.ok(at[`${id}_noun_x`].y + 90 <= at[id].y && at[id].y - at[`${id}_noun_x`].y < 130 && Math.abs(at[`${id}_noun_x`].x - at[id].x) < 200, id)
  }
})

test('what hangs on nothing stands with the branches; notes that lead in a circle are left to the engine', () => {
  const [notes, pairs] = fan(8, 4), loose = lay(notes, pairs.filter(([from]) => from !== 'main'))
  assert.deepEqual(loose.over, [])
  assert.ok(loose.wide < 1700)
  assert.equal(lay(notes, [...pairs.slice(5), ['note_0_0', 'category_0'], ['category_0', 'note_0_0']]), null)
  assert.equal(treePlaces([], [], 'main'), null)
})

test('the page lays a drawing out that way, and its lines follow their notes again once it is small', () => {
  const context = { ...KINDS.find((kind) => kind._id === 'expert-collaborator').ai.decisionTree.inline, isConversation: { id: 'expert-collaborator' }, mainNodeId: 'main' }
  const [notes, pairs] = fan(6, 4), drawn = drawnNotes(), slate = slateOf(notes, pairs)
  for (const { id } of notes) drawn.add({ id }, context)
  const operations = drawn.operations(context, notes, 'tree', summarizeSlate(slate).connections)
  assert.deepEqual([...new Set(operations.map((one) => one.kind))], ['update_nodes', 'update_connections'])
  const { slate: wide } = applyPlanToJSON(slate, { message: 'Laid out.', operations }), at = read(wide), after = notes.map((note) => ({ ...note, ...at[note.id] }))
  drawn.settled(notes, after)
  const few = new Set(['main', 'category_0', 'category_1'])
  wide.nodes = wide.nodes.filter((node) => few.has(node.options.id))
  for (const node of wide.nodes) node.relationships.associations = node.relationships.associations.filter((line) => few.has(line.childId))
  const again = drawn.operations(context, after.filter((note) => few.has(note.id)), 'tree', summarizeSlate(wide).connections)
  assert.deepEqual(again.map((one) => one.kind), ['arrange_nodes', 'update_connections'])
  assert.deepEqual(again[1], { kind: 'update_connections', connectionIds: ['main>category_0', 'main>category_1'], changes: { ends: 'follow' } })
})

test('both kinds that draw a tree are told that steps hang on one another', () => {
  for (const id of ['scribe', 'expert-collaborator']) {
    const { functions, prompts } = KINDS.find((kind) => kind._id === id).ai.decisionTree.inline, { notes, categories } = functions[0].parameters.properties
    for (const list of [notes, categories]) assert.match(list.items.properties.parentCategoryIds.items.description, /A step that follows another step takes that step's id instead\.$/)
    if (id === 'expert-collaborator') assert.match(prompts[0], /its categories are the steps and make a chain: .*every other step has the step right before it/)
  }
  const init = readFileSync(new URL('../web/app/imports/api/common/initAIConversation.js', import.meta.url), 'utf8')
  assert.match(init, /if \(intention\._id !== 'adhoc' && !givesPlaces\(aiDecision\) && !Object\.keys\(templateCategories \?\? \{\}\)\.length\) aiPrompts\.push\(STEPS_LEAD\)/)
})
