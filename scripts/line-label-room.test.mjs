// The words on a line can be read: a label is its name, not a sentence, and the parts of a new drawing stand far enough apart for it
// (server/actions/label-room.mjs, in the plans of the app's own conversation). Start page walk, 2026-12-30: "Diagram of a web shop:
// browser, web server, database, payment service" stood 30 apart, with 49 to 117 letters on each line, most of them behind the parts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { drawnToScale, labeledLines, lineLabel, roomForLabels, shortLabelsPlan } from '../web/app/server/actions/label-room.mjs'
import { deOverlapPlan } from '../web/app/server/actions/drawing-keep-clear.mjs'
import { prompts } from '../web/app/server/ai-control/prompts/index.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))
const slate = () => ({ _id: 's', shareId: 'plain', userId: 'guest', lastSaved: 1000, revision: 0, options: { name: 'Plain' }, nodes: [] })
const apply = (plan) => applyPlanToJSON(slate(), { message: 'Preview', operations: plan.operations }, { requireMatches: false })
const part = (id, text, x, width, more = {}) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'roundedrectangle', text, x, y: 220, width, height: 170, ...more })
const line = (from, to, label) => ({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style: { label } })
const SHOP = { message: 'Web shop', operations: [
  part('head', 'The web shop', 40, 1240, { y: 20, height: 100 }), part('browser', 'Browser', 40, 290), part('server', 'Web server', 370, 300), part('data', 'Database', 700, 290), part('pay', 'Payment service', 1030, 250),
  line('browser', 'server', '1 · browsing — shopper browses catalog in browser'), line('server', 'data', '2 · catalog lookup — web server queries database for products'), line('data', 'pay', 'Order (as it was paid, with its number and day)'),
] }
const boxes = (nodes) => new Map(nodes.map(({ options: o }) => [o.id, { x: o.xPos, y: o.yPos, width: o.width, height: o.height }]))
const gap = (at, a, b) => at.get(b).x - at.get(a).x - at.get(a).width

test('a label on a line is its name; the sentence after it is left out, and a short or an unbroken one stays', () => {
  assert.equal(lineLabel('4 · payment — web server sends payment request to payment service'), '4 · payment')
  assert.equal(lineLabel('Order (as it was paid, with its number and day)'), 'Order')
  for (const stays of ['1. sends order', 'yes — within a day', 'everything the customer has ordered so far', '5 — the server answers with the whole list', '', undefined]) assert.equal(lineLabel(stays), stays)
  const plan = shortLabelsPlan(SHOP)
  assert.deepEqual(plan.operations.filter(({ kind }) => kind === 'connect_nodes').map(({ style }) => style.label), ['1 · browsing', '2 · catalog lookup', 'Order'])
  assert.equal(shortLabelsPlan(plan), plan, 'nothing to shorten: the plan as it is')
  assert.equal(SHOP.operations.at(-1).style.label, 'Order (as it was paid, with its number and day)', 'the plan given is not changed')
})

test('parts joined by a labeled line stand as far apart as its words need; the row, its order and its heading go with it', () => {
  const { plan } = deOverlapPlan(shortLabelsPlan(SHOP), slate(), { apply }), made = apply(plan).slate.nodes, at = boxes(made)
  for (const { from, to, width } of labeledLines(made)) assert.ok(gap(at, from, to) >= width, `${from} to ${to}: ${gap(at, from, to)} for ${width}`)
  assert.ok([...at.values()].every(({ y }) => y === 220 || y === 20), 'the row stays a row')
  assert.equal(at.get('head').x + at.get('head').width, at.get('pay').x + at.get('pay').width, 'the heading spans the row as before')
  assert.deepEqual(deOverlapPlan(plan, slate(), { apply }).plan, plan, 'room enough: left alone')
})

test('parts under each other get a line\'s height, lines without words move nothing, and a measured drawing is never stretched', () => {
  const two = [{ id: 'a', box: { x: 0, y: 0, width: 200, height: 80 } }, { id: 'b', box: { x: 0, y: 90, width: 200, height: 80 } }]
  assert.equal(roomForLabels(two, [{ from: 'a', to: 'b', width: 60 }]).get('b').y, 128)
  assert.equal(roomForLabels(two, []).size, 0)
  // a third part between them: more room between those two would not help
  assert.equal(roomForLabels([...two, { id: 'c', box: { x: 0, y: 180, width: 200, height: 80 } }], [{ from: 'a', to: 'c', width: 60 }]).size, 0)
  assert.equal(deOverlapPlan(shortLabelsPlan(SHOP), slate(), { apply, labels: false }).plan.operations.some(({ kind }) => kind === 'update_nodes'), false)
  for (const asked of ['Draw the wardrobe to scale', 'a room 3.2 m wide', 'Grundriss der Küche', 'the second one in the same scale']) assert.ok(drawnToScale(asked), asked)
  for (const asked of ['how orders ship', 'scale our support team', 'a web shop for 40 people']) assert.equal(drawnToScale(asked), false, asked)
})

test('the app\'s conversation draws it so, and Keep saves what the preview showed', async () => {
  const w = makeExecWorld(), model = { kind: 'agent', userId: 'guest', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
  const input = { shareId: 'plain', expectedRevision: 0, plan: structuredClone(SHOP), userMessage: 'Diagram of a web shop' }
  w.slates.push(slate())
  try {
  const preview = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'preview' }), kept = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'save' })
  assert.ok(kept.status < 300, JSON.stringify(kept.body).slice(0, 300))
  assert.deepEqual(kept.body.operations, preview.body.operations)
  const made = w.slates.find(({ shareId }) => shareId === 'plain').nodes, at = boxes(made), lines = labeledLines(made)
  assert.equal(lines.length, 3)
  for (const { from, to, width } of lines) assert.ok(width < 200 && gap(at, from, to) >= width)
  } finally { await w.close() }
})

test('the agent is told: short labels, no line behind a part, and a second drawing in the first one\'s measures', () => {
  const { body } = prompts.byId['exec.chat.system']
  assert.match(body, /A line's label is one to four words/)
  assert.match(body, /in the same scale[^.]*, read its measures from the slate first/)
})
