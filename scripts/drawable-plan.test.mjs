// A drawing the server saved is one every open canvas can draw: nothing named twice in it, and lines written as pairs
// are the lines that were meant (web/app/server/common/drawable-plan.mjs, web/app/server/actions/model-plan-mend.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { applyReadable } from '../web/app/server/common/apply-readable.mjs'
import { applyNewPlan } from '../web/app/server/common/apply-plan.mjs'
import { drawable, listedOnce } from '../web/app/server/common/drawable-plan.mjs'
import { splitRun } from '../web/app/server/common/run-plan.mjs'
import { mendModelPlan } from '../web/app/server/actions/model-plan-mend.mjs'

const blank = () => ({ options: {}, nodes: [] })
const note = (id, x, y = 0) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], text: id, x, y, width: 100, height: 50 })
const link = (from, to, ids) => ({ kind: 'connect_nodes', from: { ids: from }, to: { ids: to }, ...(ids && { ids }) })
const linesOf = (slate) => slate.nodes.flatMap((n) => n.relationships.associations.map((a) => [a.id, a.parentId, a.childId]))
// What a page with the slate open does with a saved run (executeSlateOperations: the engine's applier, replay).
const pageDraws = (plan, slate = blank()) => applyPlanToJSON(slate, plan, { replay: true }).slate
const connects = (plan) => plan.operations.filter((op) => op.kind === 'connect_nodes')

// The drawing caught on 2026-12-31, without its words: a middle, six branches, four notes on each, and four lines
// across written as pairs, one branch named twice among their ends.
const BRANCHES = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']
const caught = () => ({
  message: 'Drew it',
  operations: [
    note('m', 0),
    ...BRANCHES.map((id, i) => note(id, (i + 1) * 300)),
    ...BRANCHES.flatMap((id, i) => [1, 2, 3, 4].map((n) => note(`${id}-${n}`, (i + 1) * 300, n * 120))),
    link(['m'], BRANCHES, BRANCHES.map((id) => `m-${id}`)),
    ...BRANCHES.map((id) => link([id], [1, 2, 3, 4].map((n) => `${id}-${n}`), [1, 2, 3, 4].map((n) => `${id}-c${n}`))),
    link(['b1', 'b2', 'b3', 'b4'], ['b4', 'b6', 'b5', 'b5'], ['r1', 'r2', 'r3', 'r4']),
  ],
})

for (const [name, apply] of [['a save', applyReadable(applyPlanToJSON)], ['a draft', applyNewPlan]]) {
  test(`${name}: a note named twice among a line's ends leaves a plan the page draws, as it was saved`, () => {
    const { slate, materializedPlan, report } = apply(blank(), caught(), { requireMatches: true })
    const drawn = pageDraws(materializedPlan)
    assert.equal(drawn.nodes.length, 31)
    assert.deepEqual(linesOf(drawn), linesOf(slate))
    assert.equal(new Set(report.connected).size, report.connected.length)
    // and what was drafted can be sent again as a plan (it was refused there too)
    assert.equal(apply(blank(), { message: 'Again', operations: materializedPlan.operations }, {}).slate.nodes.length, 31)
  })
}

test('the last look before a run is stored: a plan made anywhere names each line once', () => {
  const made = applyPlanToJSON(blank(), caught(), {}).materializedPlan
  assert.throws(() => pageDraws(made), /different connector ids/, 'what the engine gives back')
  const { plan, fullPlan } = splitRun(made, blank())
  assert.equal(fullPlan, undefined)
  assert.equal(pageDraws(plan).nodes.length, 31)
})

test('every end named twice: from, to, both, with ids or none, and a loose end', () => {
  const four = [note('a', 0), note('b', 200), note('c', 400), note('d', 600)]
  for (const op of [
    link(['a', 'a'], ['b', 'c']), link(['a'], ['b', 'b']), link(['a', 'b', 'a'], ['c', 'c', 'd']), link(['a', 'b'], ['b', 'a', 'b']),
    link(['a'], ['b', 'b', 'c'], ['l1', 'l2', 'l3']), link(['a', 'a'], ['b'], ['l1']),
    { kind: 'connect_nodes', from: { ids: ['a', 'a'] }, to: { point: { x: 900, y: 300 } } },
    { kind: 'connect_nodes', from: { text: 'a' }, to: { ids: ['b', 'b'] }, ids: ['l1', 'l2'] },
  ]) {
    const { slate, materializedPlan } = applyReadable(applyPlanToJSON)(blank(), { message: 'Drew it', operations: [...four, op] }, {})
    assert.deepEqual(linesOf(pageDraws(materializedPlan)), linesOf(slate), JSON.stringify(op))
    for (const { ids } of connects(materializedPlan)) assert.equal(new Set(ids).size, ids.length)
  }
  // each line keeps the id it was given
  const { slate } = applyReadable(applyPlanToJSON)(blank(), { message: 'Drew it', operations: [...four, link(['a'], ['b', 'b', 'c'], ['l1', 'l2', 'l3'])] }, {})
  assert.deepEqual(linesOf(slate), [['l1', 'a', 'b'], ['l3', 'a', 'c']])
})

test('the other operations that list notes or lines: each once, the order kept, and the page draws them', () => {
  const start = applyPlanToJSON(blank(), { message: 'Start', operations: [note('a', 0), note('b', 200), note('c', 400), link(['a'], ['b'], ['l1']), link(['b'], ['c'], ['l2'])] }, {}).slate
  const ops = {
    update_nodes: { kind: 'update_nodes', target: { ids: ['b', 'a', 'b'] }, changes: { text: 'New' } },
    delete_nodes: { kind: 'delete_nodes', target: { ids: ['c', 'c'] } },
    arrange_nodes: { kind: 'arrange_nodes', target: { ids: ['b', 'b', 'a'] }, layout: 'row' },
    duplicate_nodes: { kind: 'duplicate_nodes', target: { ids: ['a', 'a'] } },
    update_connections: { kind: 'update_connections', connectionIds: ['l2', 'l1', 'l2'], changes: { lineColor: '#112233' } },
    disconnect_nodes: { kind: 'disconnect_nodes', connectionIds: ['l1', 'l1'] },
  }
  for (const [kind, op] of Object.entries(ops)) {
    const { slate, materializedPlan } = applyReadable(applyPlanToJSON)(structuredClone(start), { message: 'Changed', operations: [op] }, {})
    const [made] = materializedPlan.operations
    for (const list of [made.target?.ids, made.connectionIds].filter(Boolean)) assert.equal(new Set(list).size, list.length, kind)
    assert.deepEqual(pageDraws(materializedPlan, structuredClone(start)).nodes, slate.nodes, kind)
  }
  assert.deepEqual(listedOnce({ operations: [ops.update_nodes] }).operations[0].target.ids, ['b', 'a'])
  assert.deepEqual(listedOnce({ operations: [ops.update_connections] }).operations[0].connectionIds, ['l2', 'l1'])
})

test('a line stored without an id of its own, beside one that has one, can still be changed and taken off', () => {
  const start = applyPlanToJSON(blank(), { message: 'Start', operations: [note('a', 0), note('b', 200), note('c', 400), link(['a'], ['b'], ['l1']), link(['b'], ['c'], ['l2'])] }, {}).slate
  // as old slates hold it: the engine calls it by its two notes
  const [old] = start.nodes.find((n) => n.options.id === 'b').relationships.associations
  for (const without of [['id'], ['id', 'parentId']]) {
    const stored = structuredClone(start)
    stored.nodes.find((n) => n.options.id === 'b').relationships.associations = [Object.fromEntries(Object.entries(old).filter(([key]) => !without.includes(key)))]
    for (const op of [
      { kind: 'update_connections', connectionIds: ['b->c'], changes: { lineColor: '#112233' } },
      { kind: 'update_connections', connectionIds: ['b->c', 'l1'], changes: { lineColor: '#112233' } },
      { kind: 'disconnect_nodes', connectionIds: ['b->c'] },
    ]) {
      const { slate, materializedPlan } = applyReadable(applyPlanToJSON)(structuredClone(stored), { message: 'Changed', operations: [op] }, { requireMatches: true })
      assert.deepEqual(pageDraws(materializedPlan, structuredClone(stored)).nodes, slate.nodes)
      assert.equal(linesOf(slate).length, op.kind === 'disconnect_nodes' ? 1 : 2)
    }
  }
})

test('a line named by an id that fell away with a second naming is the line that stayed', () => {
  const four = [note('a', 0), note('b', 200), note('c', 400)]
  const later = { kind: 'update_connections', connectionIds: ['l2', 'l3'], changes: { lineColor: '#112233' } }
  const { slate, materializedPlan } = applyReadable(applyPlanToJSON)(blank(), { message: 'Drew it', operations: [...four, link(['a'], ['b', 'b', 'c'], ['l1', 'l2', 'l3']), later] }, {})
  const colors = slate.nodes.flatMap((n) => n.relationships.associations.map((line) => [line.id, line.lineColor]))
  assert.deepEqual(colors, [['l1', '#112233'], ['l3', '#112233']])
  assert.deepEqual(pageDraws(materializedPlan).nodes, slate.nodes)
  // and one of an agent's pairs that named the same two notes again
  const { plan } = mendModelPlan({ message: 'Drew it', operations: [...four, link(['a', 'a', 'b'], ['b', 'b', 'c'], ['l1', 'l2', 'l3']), later] })
  const drawn = applyReadable(applyPlanToJSON)(blank(), plan, {}).slate
  assert.deepEqual(linesOf(drawn), [['l1', 'a', 'b'], ['l3', 'b', 'c']])
})

test('a plan that names nothing twice is handed on as it is, and no input is changed', () => {
  const plan = { message: 'Drew it', operations: [note('a', 0), note('b', 200), link(['a'], ['b'])] }
  assert.equal(listedOnce(plan), plan)
  const given = caught()
  applyReadable(applyPlanToJSON)(blank(), given, {})
  mendModelPlan(given)
  assert.deepEqual(given, caught())
})

test('a plan the page would refuse for anything else is refused before it is saved, and an undo is not', () => {
  const bad = { message: 'Drew it', operations: [{ kind: 'add_nodes', count: 1, ids: ['a'], shape: 'rectangle', text: 'a', x: 'left' }] }
  const apply = drawable((slate) => ({ slate, materializedPlan: bad, report: {} }))
  assert.throws(() => apply(blank(), { message: 'x', operations: [note('a', 0)] }, {}), (error) => error.code === 'invalid_operation_plan' && error.status === 400)
  assert.equal(apply(blank(), { message: 'x', operations: [note('a', 0)] }, { unset: true }).materializedPlan, bad)
})

test("an agent's lines written as pairs are those lines, not every end with every other", () => {
  const { plan, changes } = mendModelPlan(caught())
  assert.match(changes.join(' '), /lines read as pairs \(4\)/)
  const { slate, materializedPlan } = applyReadable(applyPlanToJSON)(blank(), plan, {})
  const lines = linesOf(slate)
  assert.equal(lines.length, 34) // 6 + 24 + 4: it was 41
  assert.deepEqual(lines.filter(([id]) => /^r\d$/.test(id)).sort(), [['r1', 'b1', 'b4'], ['r2', 'b2', 'b6'], ['r3', 'b3', 'b5'], ['r4', 'b4', 'b5']])
  assert.deepEqual(linesOf(pageDraws(materializedPlan)), lines)
})

test('pairs: a chain, one hub named each time, the same two twice; and what means every one stays so', () => {
  const pairs = (...args) => mendModelPlan({ message: 'x', operations: [link(...args)] }).plan.operations
  const read = (ops) => ops.flatMap((op) => { let at = 0; return op.from.ids.flatMap((a) => op.to.ids.map((b) => `${op.ids[at++]}:${a}${b}`)) }).sort()
  assert.deepEqual(read(pairs(['a', 'b', 'c'], ['b', 'c', 'd'], ['1', '2', '3'])), ['1:ab', '2:bc', '3:cd'])
  assert.deepEqual(pairs(['a', 'a', 'a'], ['b', 'c', 'd'], ['1', '2', '3']), [link(['a'], ['b', 'c', 'd'], ['1', '2', '3'])])
  assert.deepEqual(pairs(['a', 'b', 'c'], ['d', 'd', 'd'], ['1', '2', '3']), [link(['a', 'b', 'c'], ['d'], ['1', '2', '3'])])
  assert.deepEqual(read(listedOnce({ operations: pairs(['a', 'a', 'a'], ['b', 'b', 'c'], ['1', '2', '3']) }).operations), ['1:ab', '3:ac'])
  for (const same of [
    link(['a', 'b'], ['c', 'd']), // no ids: every one with every other
    link(['a', 'b'], ['c', 'd'], ['1', '2', '3', '4']),
    link(['a'], ['b', 'c'], ['1', '2']),
    link(['a', 'b'], ['b', 'a'], ['1', '2']),
  ]) assert.deepEqual(mendModelPlan({ message: 'x', operations: [same] }).plan.operations, [same])
  // a plan with no room for more operations stays as it was written
  const full = [...Array.from({ length: 49 }, (_, i) => note(`n${i}`, i * 120)), link(['n1', 'n2'], ['n3', 'n4'], ['1', '2'])]
  assert.equal(mendModelPlan({ message: 'x', operations: full }).plan.operations.length, 50)
})

test('the app saves with that applier', () => {
  const mount = readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8')
  assert.match(mount, /applySlateOperationPlanToJSON: stickyApply\(applyReadable\(applyPlanToJSON\)\),/)
})
