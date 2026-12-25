// What was selected on the canvas comes back with the right to edit (web/app/imports/ui/common/kept-selection.mjs;
// on the page itself: access-change.spec.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keptSelection } from '../web/app/imports/ui/common/kept-selection.mjs'

function canvas(...ids) {
  const nodes = new Map(ids.map((id) => [id, { options: { id } }]))
  let chosen = []
  return {
    nodes, getNode: (id) => nodes.get(id), getSelectedNodes: () => chosen, clearSelection() { chosen = [] },
    selectNodes(list, add) { chosen = add ? [...chosen, ...list] : list },
    /** Drawn anew: other nodes under the same ids, and none selected. */
    draw() { for (const id of nodes.keys()) nodes.set(id, { options: { id } }); chosen = [] },
    now: () => chosen.map((node) => node.options.id),
  }
}

test('the notes selected as the right to edit ended are selected again, on the slate as it is drawn then', () => {
  const [engine, selection] = [canvas('a', 'b', 'c'), keptSelection()]
  engine.selectNodes([engine.getNode('a'), engine.getNode('b')])
  selection.take(engine)
  engine.clearSelection()
  selection.take(engine) // told twice (view only at once, then with what is left to them)
  selection.take(engine) // and before the drawing
  engine.nodes.delete('b')
  engine.draw()
  selection.back(engine)
  assert.deepEqual(engine.now(), ['a'], 'and not the one that is gone')
  assert.equal(engine.getSelectedNodes()[0], engine.getNode('a'), 'the note drawn now')
  engine.clearSelection()
  selection.back(engine)
  assert.deepEqual(engine.now(), [], 'once')
})

test('what they chose meanwhile counts, and nothing is no matter', () => {
  const [engine, selection] = [canvas('a', 'b'), keptSelection()]
  engine.selectNodes([engine.getNode('a')])
  selection.take(engine)
  engine.selectNodes([engine.getNode('b')])
  selection.take(engine)
  engine.draw()
  selection.back(engine)
  assert.deepEqual(engine.now(), ['b'])
  selection.take(null)
  selection.back(null)
  keptSelection().back(engine)
  assert.deepEqual(engine.now(), ['b'])
})
