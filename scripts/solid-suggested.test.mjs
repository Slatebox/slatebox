// An agent's suggestion as 3D shows it (imports/api/common/solids/suggested.mjs): what a person sees before Keep is what
// Keep stores, for everything a suggestion can do. The suggestions here are made, listed and kept by the app's own actions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { solidEngine } from 'slateboxjs/solid'
import { learn } from '../web/app/imports/api/common/solids/page.mjs'
import { suggestionOf, touchedBy } from '../web/app/imports/api/common/solids/suggested.mjs'
import { keptSlate } from '../web/app/imports/api/common/suggestion-keep.mjs'
import { solidNote, solidWorld } from './solid-world.mjs'

const line = (id, childId) => ({ id, childId, lineColor: '#333333', lineWidth: 2 })
/** A plate with a bore over it, a second note, and a line between two of them. */
const plate = () => {
  const nodes = [solidNote('plate', { width: 400, height: 300, text: 'Plate' }), solidNote('bore', { xPos: 50, yPos: 50, vectorPath: 'ellipse', width: 40, height: 40 }), solidNote('spare', { xPos: 600, text: 'Spare' })]
  nodes[0].relationships.associations.push(line('l1', 'spare'))
  return nodes
}
const change = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id] }, changes })
const add = (id, x, y, width, height, solid) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: id, x, y, width, height, style: { ...(solid && { solid }), backgroundColor: '#88aa33' } })
const bytes = (slate) => JSON.stringify([slate.nodes, slate.options.space3d ?? null])

/** The world with an agent's plan waiting on a plate. → { w, slate: the stored slate, actions: as a page has them, keep() } */
async function suggested(t, operations, nodes = plate()) {
  const w = await solidWorld(t), agent = await w.principalFor()
  w.put('s', nodes, { options: { space3d: { v: 1, mmPerUnit: 0.1, thickness: 20 } } })
  await w.registry.run(agent, 'slates.applyOperations', { shareId: 's', expectedRevision: 0, plan: { message: 'As asked', operations } })
  const list = async () => JSON.parse(JSON.stringify((await w.registry.run(w.owner, 'suggestions.list', { shareId: 's' })).body.actions))
  return { w, list, slate: () => structuredClone(w.slate('s')), actions: await list(), keep: (actionId) => w.registry.run(w.owner, 'suggestions.decide', { shareId: 's', decision: 'keep', actionId }) }
}

const CASES = {
  thickness: [[change('plate', { solid: { thickness: 120 } })], 'a change to one note'],
  'a hole': [[change('bore', { solid: { kind: 'cut' } })], 'a change to one note'],
  'a depth': [[change('bore', { solid: { kind: 'cut', depth: 7.5 } })], 'a change to one note'],
  'a height it stands at': [[change('bore', { solid: { base: 45 } })], 'a change to one note'],
  'back to automatic': [[change('set', { solid: { thickness: null, base: null } })], 'a change to one note', () => [...plate(), solidNote('set', { xPos: 900, solidThickness: 90, solidBase: 12 })]],
  moves: [[change('spare', { x: 700, y: -40 }), change('bore', { x: 90 })], 'changes to 2 notes'],
  'a size and a shape': [[change('plate', { width: 500, height: 120, shape: 'ellipse' })], 'a change to one note'],
  adding: [[add('lug', 380, 100, 90, 60, { thickness: 35 }), add('slot', 100, 100, 60, 20, { kind: 'cut' })], '2 new notes'],
  removing: [[{ kind: 'delete_nodes', target: { ids: ['spare'] } }], 'removing one note'],
  'all of it, and the real size': [[change('plate', { solid: { thickness: 60 } }), change('bore', { solid: { kind: 'cut' }, x: 70 }), add('lug', 380, 100, 90, 60), { kind: 'delete_nodes', target: { ids: ['spare'] } }, { kind: 'update_slate', changes: { space3d: { mmPerUnit: 0.5, unit: 'in' } } }], 'a new note, changes to 2 notes and removing one note'],
}
for (const [what, [operations, words, nodes = plate]] of Object.entries(CASES)) {
  test(`what 3D shows before Keep is byte for byte what Keep stores: ${what}`, async (t) => {
    const { slate, actions, keep } = await suggested(t, operations, nodes())
    const before = slate(), was = bytes(before), seen = suggestionOf(before, actions)
    assert.equal(seen.label.replace(/^.* suggests /, ''), words)
    assert.equal(bytes(before), was, 'the slate on the canvas is not touched')
    assert.notEqual(bytes(seen.slate), was, 'something is shown')
    const answer = await keep(seen.id)
    assert.equal(answer.body.kept.length, actions[0].items.length)
    assert.equal(bytes(seen.slate), bytes(slate()))
    // and so is its solid
    const [shown, stored] = await Promise.all([seen.slate, slate()].map((one) => solidEngine().build({ slate: one })))
    assert.deepEqual(shown, stored)
  })
}

test('a note as the canvas holds it, which has its place twice, is shown where it is kept', async (t) => {
  const { slate, actions, keep } = await suggested(t, CASES.moves[0])
  const live = slate()
  for (const { options } of live.nodes) Object.assign(options, { x: options.xPos, y: options.yPos })
  const engine = solidEngine(), places = async (one) => (await engine.build({ slate: one })).parts.map(({ id, origin }) => [id, ...origin])
  const seen = await places(suggestionOf(live, actions).slate)
  await keep(actions[0].actionId)
  assert.deepEqual(seen, await places(slate()))
})

test('one answer at a time, the oldest that can still land; a change outside Slatebox and one that is decided are not among them', async (t) => {
  const { w, slate, actions } = await suggested(t, CASES.thickness[0])
  const [mine] = actions, stale = { ...mine, actionId: 'stale', items: [{ ...mine.items[0], nodeId: 'gone' }] }
  const card = { ...mine, actionId: 'card', items: [{ ...mine.items[0], card: { title: 'Send it' } }] }, done = { ...mine, actionId: 'done', items: [{ ...mine.items[0], state: 'kept' }] }
  const seen = suggestionOf(slate(), [done, card, stale, mine, { ...mine, actionId: 'next' }])
  assert.deepEqual([seen.id, seen.more], [mine.actionId, 1])
  assert.equal(suggestionOf(slate(), [done, card, stale]), null)
  assert.equal(suggestionOf(slate(), []), null)
  assert.ok(w)
})

test('the marks are on what differs: the notes changed, and the parts a hole is cut in or taken out of', async () => {
  const engine = solidEngine(), before = { options: {}, nodes: plate() }
  const action = (item) => ({ actionId: 'k', agentId: 'x', label: 'Codex', items: [{ id: 'i', state: 'pending', kind: 'update', ...item }] })
  const known = learn(null, await engine.build({ slate: before }))
  const cut = keptSlate(before, [action({ nodeId: 'bore', changes: { solid: { kind: 'cut' } } })], action({ nodeId: 'bore', changes: { solid: { kind: 'cut' } } }))
  const shown = learn(null, await engine.build({ slate: cut.slate }))
  assert.deepEqual(touchedBy(cut, shown, known).sort(), ['bore', 'plate'])
  const gone = action({ kind: 'remove', nodeId: 'bore' }), filled = keptSlate(cut.slate, [gone], gone)
  assert.deepEqual(touchedBy(filled, learn(null, await engine.build({ slate: filled.slate })), shown), ['plate'])
})
