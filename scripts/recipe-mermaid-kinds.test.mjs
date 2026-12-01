// A recipe's Mermaid (webhook render, a design doc's blocks: enterprise/recipes/_shared/graph.mjs)
// in every kind Draw Mermaid reads, drawn as Draw Mermaid draws it: a class's members and an
// entity's fields on their own lines, a state's start and end as marks with no words, and
// Living architecture's colors and sizes kept. Checked through reconcile onto a slate.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { graphFromMermaid } from '../enterprise/recipes/_shared/graph.mjs'
import { reconcileSlate, noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { MARK_STYLE } from '../web/app/imports/api/common/mermaid/kinds.mjs'
import { KIND_CASES } from './mermaid-kind-cases.mjs'

const drawn = (graph) => {
  const { plans } = reconcileSlate({ desired: { role: 'map', key: '', name: 'Kinds', graph }, current: { nodes: [] }, owned: new Map(), prefix: 'rk', instanceId: 'i1', slateId: 's1' })
  return plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, { nodes: [] })
}
const noteOf = (slate, key) => slate.nodes.find((n) => n.options.id === noteId('rk', `node:${key}`))

test('a class diagram in a recipe: each class one note, its members on their own lines', () => {
  const graph = graphFromMermaid(KIND_CASES.class)
  const animal = graph.nodes.find((n) => n.key === 'Animal')
  assert.deepEqual(animal.text.split('\n'), ['<<abstract>>', 'Animal', '+String name', '+int age', '+makeSound() void'])
  assert.equal(animal.colors.textXAlign, 'left')
  const slate = drawn(graph)
  assert.equal(noteOf(slate, 'Animal').options.text.split('\n').length, 5)
  assert.ok(graph.edges.some((e) => e.label === 'extends'))
})

test('a state diagram in a recipe: start, end and fork are marks with no words, never their ids', () => {
  const graph = graphFromMermaid(KIND_CASES.state)
  const marks = graph.nodes.filter((n) => n.key.startsWith('[*]') || n.key === 'split' || n.key === 'check')
  assert.ok(marks.length >= 4)
  for (const mark of marks) {
    assert.equal(mark.text, '', mark.key)
    assert.ok(mark.size?.width && mark.size?.height, mark.key)
  }
  assert.equal(graph.nodes.find((n) => n.key === '[*]start').colors.backgroundColor, MARK_STYLE.start.backgroundColor)
  const slate = drawn(graph)
  const start = noteOf(slate, '[*]start')
  assert.equal(start.options.text, '')
  assert.equal(start.options.width, 36)
  assert.equal(noteOf(slate, 'Parked').options.text, 'Parked for the night\nengine off')
})

test('an ER diagram in a recipe: each entity one note, its fields on their own lines', () => {
  const graph = graphFromMermaid(KIND_CASES.er)
  assert.deepEqual(graph.nodes.find((n) => n.key === 'CUSTOMER').text.split('\n'), ['CUSTOMER', 'string name PK "full name"', 'string email UK'])
  assert.ok(graph.edges.some((e) => e.label === 'places [exactly one → zero or more]'))
})

test('C4 and architecture in a recipe: parts keep Living architecture\'s colors and sizes', () => {
  const c4 = graphFromMermaid(KIND_CASES.c4)
  const db = c4.nodes.find((n) => n.key === 'db')
  assert.equal(db.colors.backgroundColor, ROLE_LOOKS.database.colors.backgroundColor)
  assert.deepEqual(db.minSize, ROLE_LOOKS.database.size)
  assert.equal(c4.nodes.find((n) => n.key === 'mail').colors.borderStyle, 'dashed')
  assert.ok(c4.frames.some((f) => f.text.startsWith('Internet banking')))
  const slate = drawn(c4)
  assert.equal(noteOf(slate, 'db').options.backgroundColor, ROLE_LOOKS.database.colors.backgroundColor)
  assert.ok(noteOf(slate, 'db').options.width >= ROLE_LOOKS.database.size.width)

  const arch = graphFromMermaid(KIND_CASES.architecture)
  assert.equal(arch.nodes.find((n) => n.key === 'db').colors.backgroundColor, ROLE_LOOKS.database.colors.backgroundColor)
  const hub = arch.nodes.find((n) => n.key === 'hub')
  assert.equal(hub.text, '', 'a junction is a dot, not its id')
  assert.deepEqual(hub.size, { width: 20, height: 20 })
  drawn(arch)
})

test('a kanban or quadrant chart in a recipe is drawn as frames of notes', () => {
  const kanban = graphFromMermaid(KIND_CASES.kanban)
  assert.equal(kanban.frames.length, 4)
  assert.ok(kanban.nodes.some((n) => n.text.startsWith('Write the docs\nkim')))
  const quadrant = graphFromMermaid(KIND_CASES.quadrant)
  assert.equal(quadrant.nodes.length, 6)
  drawn(kanban)
  drawn(quadrant)
})
