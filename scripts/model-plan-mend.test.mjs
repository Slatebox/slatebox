// The welcome slate's first starter, "Draw the architecture of a URL shortener", lands its draft
// (server/actions/model-plan-mend.mjs, applied to the in-app conversation's plans in slates.applyOperations).
// On TEST (2026-12-07, Gemini 3.5 Flash) it failed 4 of 6 times: each draft was refused over one slip with one
// meaning (a new note with no shape and borderRadius in its changes; a "cylinder"; `id` for `ids`), the free
// request's share was spent before the repair call, and the person saw "Slatebox couldn't turn that into a change".
// The three refused plans are fixtures/ask-notes/url-shortener-*.json, as the model wrote them (its programs run
// against an empty slate).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { mendModelPlan } from '../web/app/server/actions/model-plan-mend.mjs'
import { shapeOf } from '../web/app/server/actions/shape-words.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validatePlan, normalizePlan } = await import(appRequire.resolve('slateboxjs/operations'))
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/ask-notes/url-shortener-${name}.json`, import.meta.url), 'utf8'))
const REFUSED = { 'a-no-shape-borderradius': fixture('a-no-shape-borderradius'), 'b-cylinder': fixture('b-cylinder'), 'c-id-not-ids': fixture('c-id-not-ids') }
const model = { kind: 'agent', userId: 'owner', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
const errorsOf = (operations) => {
  const result = validatePlan(normalizePlan({ message: 'Draw', operations }).plan, { userMessage: 'Draw the architecture of a URL shortener' })
  return result.ok ? [] : (result.errors ?? [String(result.error ?? 'refused')])
}

test('each refused URL shortener draft is refused as written (the failure on TEST)', () => {
  for (const [name, operations] of Object.entries(REFUSED)) assert.ok(errorsOf(operations).length > 0, `${name} should be refused as written`)
})

test('each refused URL shortener draft passes the check once mended', () => {
  for (const [name, operations] of Object.entries(REFUSED)) {
    const { plan, changes } = mendModelPlan({ message: 'Draw', operations })
    assert.ok(changes.length > 0, name)
    assert.deepEqual(errorsOf(plan.operations), [], `${name}: ${changes.join(' ')}`)
  }
})

test('the in-app conversation previews every refused draft, with its words and lines kept', async () => {
  for (const [name, operations] of Object.entries(REFUSED)) {
    const w = makeExecWorld()
    const shifted = operations.map((op) => (op.kind === 'add_nodes' && typeof op.x === 'number' ? { ...op, x: op.x + 4000 } : op))
    const input = { shareId: 'demo', mode: 'preview', expectedRevision: w.slate('demo').revision ?? 0, userMessage: 'Draw the architecture of a URL shortener', plan: { message: 'URL shortener', operations: shifted } }
    const result = await w.registry.run(model, 'slates.applyOperations', input)
    assert.ok(result.status < 300, `${name}: ${JSON.stringify(result.body).slice(0, 400)}`)
    const body = JSON.stringify(result.body)
    for (const op of operations) if (op.kind === 'connect_nodes' && op.style?.label) assert.ok(body.includes(op.style.label.slice(0, 12)), `${name} keeps line "${op.style.label}"`)
    // a token, the MCP or the API gets the edit grammar (plan-grammar.mjs: `id` beside one new note reads as its ids)
    // but none of the model's mends that take something out or swap a shape: those drafts are still refused
    const token = { ...model, tokenId: 'tok1', tokenName: 'A token', modelPlans: undefined }
    if (name === 'c-id-not-ids') assert.ok((await w.registry.run(token, 'slates.applyOperations', input)).status < 300, `${name}: a token's id beside one note reads as its ids`)
    else await assert.rejects(w.registry.run(token, 'slates.applyOperations', input), (error) => error.code === 'invalid_operation_plan', `${name}: a token's plan is not mended`)
  }
})

test('id beside one new note reads as its ids; beside many it is left to the check', () => {
  const one = mendModelPlan({ operations: [{ kind: 'add_nodes', id: 'client', count: 1, shape: 'rectangle', text: 'Client' }] })
  assert.deepEqual(one.plan.operations[0].ids, ['client'])
  assert.equal(one.plan.operations[0].id, undefined)
  const many = mendModelPlan({ operations: [{ kind: 'add_nodes', id: 'x', count: 3, shape: 'rectangle' }] })
  assert.equal(many.plan.operations[0].id, 'x')
  const both = mendModelPlan({ operations: [{ kind: 'add_nodes', id: 'x', ids: ['y'], count: 1, shape: 'rectangle' }] })
  assert.deepEqual(both.plan.operations[0].ids, ['y'])
})

test('shapes: the canvas name under another word, else a plain note; a changed shape it lacks is taken out', () => {
  assert.equal(shapeOf('Rounded-Rectangle'), 'roundedrectangle')
  assert.equal(shapeOf('oval'), 'ellipse')
  assert.equal(shapeOf('rhombus'), 'diamond')
  assert.equal(shapeOf('hexagon'), 'hexagon')
  assert.equal(shapeOf('cylinder'), null)
  const add = mendModelPlan({ operations: [{ kind: 'add_nodes', count: 1, shape: 'cylinder' }, { kind: 'add_nodes', count: 2 }, { kind: 'add_nodes', count: 1, preset: 'sticky' }] }).plan.operations
  assert.equal(add[0].shape, 'rectangle')
  assert.equal(add[1].shape, 'rectangle')
  assert.equal(add[2].shape, undefined, 'a preset gives the shape')
  const upd = mendModelPlan({ operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { shape: 'cloud', text: 'A' } }] }).plan.operations[0]
  assert.deepEqual(upd.changes, { text: 'A' })
  const photo = { kind: 'add_nodes', count: 1, photo: { url: 'x' } }
  assert.equal(mendModelPlan({ operations: [photo] }).plan.operations[0].shape, undefined, 'a photo takes no shape')
})

test('web-page looks are taken out, textAlign reads as textXAlign, a look beside the words moves into the style', () => {
  const { plan } = mendModelPlan({ operations: [
    { kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'A', borderRadius: 8, boxShadow: '0 1px', textAlign: 'center', backgroundColor: '#fff' } },
    { kind: 'add_nodes', count: 1, shape: 'rectangle', backgroundColor: '#123456', style: { padding: 4, fontSize: 14 } },
    { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] }, style: { label: 'x', borderRadius: 2 } },
  ] })
  assert.deepEqual(plan.operations[0].changes, { text: 'A', textXAlign: 'middle', backgroundColor: '#fff' })
  assert.deepEqual(plan.operations[1].style, { fontSize: 14, backgroundColor: '#123456' })
  assert.equal(plan.operations[1].backgroundColor, undefined)
  assert.deepEqual(plan.operations[2].style, { label: 'x' })
})

test('anything else is left for the check to refuse, and a clean plan is returned as it was', () => {
  const unknown = { kind: 'update_nodes', target: { ids: ['a'] }, changes: { owner: 'Pat' } }
  assert.deepEqual(mendModelPlan({ operations: [unknown] }).plan.operations[0], unknown)
  const clean = { message: 'ok', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', text: 'A' }] }
  const out = mendModelPlan(clean)
  assert.equal(out.plan, clean)
  assert.deepEqual(out.changes, [])
  const input = structuredClone(REFUSED['c-id-not-ids'])
  mendModelPlan({ operations: input })
  assert.deepEqual(input, REFUSED['c-id-not-ids'], 'the input is not changed')
})
