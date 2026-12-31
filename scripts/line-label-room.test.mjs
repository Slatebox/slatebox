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

// "send back with a question" and "sends it again" were written on the same place (walk of 2026-12-31)
test('two labeled lines between the same two parts, there and back, never have their words on each other', () => {
  const back = (a, b, more = {}) => ({ message: 'Leave', operations: [part('lead', 'Team lead', 40, 210), part('person', 'Employee', more.x ?? 300, 210, more), line('lead', 'person', a), line('person', 'lead', b)] })
  const words = (nodes, down) => {
    const at = boxes(nodes), lines = nodes.flatMap(({ relationships }) => relationships?.associations ?? []), one = new Map(lines.map((l) => [l.id, l]))
    return [...one.values()].map((l) => {
      const a = at.get(l.parentId), b = at.get(l.childId), from = down ? a.y + a.height / 2 : a.x + a.width / 2, side = Math.sign((down ? b.y - a.y : b.x - a.x)), size = down ? 'height' : 'width'
      const start = from + side * a[size] / 2, end = (down ? b.y : b.x) + b[size] / 2 - side * b[size] / 2
      return { mid: start + (end - start) * (l.labelPosition ?? 0.5), size: down ? 18 : l.label.length * 13 * 0.56 }
    })
  }
  for (const [down, plan] of [[false, back('Send back', 'Sends it again')], [true, back('Send back with a question', 'Sends it again for review', { x: 40, y: 420 })]]) {
    const { plan: fit } = deOverlapPlan(shortLabelsPlan(plan), slate(), { apply }), [p, q] = words(apply(fit).slate.nodes, down)
    assert.ok(Math.abs(p.mid - q.mid) >= (p.size + q.size) / 2, `${down ? 'under' : 'beside'} each other: ${JSON.stringify([p, q])}`)
  }
  const twice = shortLabelsPlan({ message: '', operations: [line('a', 'b', 'asks'), line('a', 'b', 'pays'), line('b', 'c', 'sends')] }).operations.map(({ style }) => style.labelPosition)
  assert.deepEqual(twice, [0.3, 0.7, undefined], 'the same way twice: one near each end; a line alone keeps the middle')
  const own = [line('a', 'b', 'asks'), { ...line('b', 'a', 'answers'), style: { label: 'answers', labelPosition: 0.8 } }]
  assert.deepEqual(shortLabelsPlan({ message: '', operations: own }).operations, own, 'a place the plan gives stays')
})

test('words a person gives for a line stay whole, on a new line and on one that is there; so does a condition with what follows from it', async () => {
  const model = { kind: 'agent', userId: 'guest', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
  const labels = async (label, userMessage, then = null) => {
    const w = makeExecWorld(); w.slates.push(slate())
    try {
      const operations = [part('a', 'A', 0, 200), part('b', 'B', 600, 200), { ...line('a', 'b', then ? 'ships' : label), ids: ['ab'] }], made = await w.registry.run(model, 'slates.applyOperations', { shareId: 'plain', expectedRevision: 0, plan: { message: 'm', operations }, userMessage: then ? 'x' : userMessage, mode: 'save' })
      assert.ok(made.status < 300, JSON.stringify(made.body).slice(0, 300))
      if (then) { const now = w.slates.find(({ shareId }) => shareId === 'plain'), changed = await w.registry.run(model, 'slates.applyOperations', { shareId: 'plain', expectedRevision: now.revision, plan: { message: 'm', operations: [{ kind: 'update_connections', connectionIds: [now.nodes.flatMap((n) => n.relationships?.associations ?? [])[0].id], changes: { label } }] }, userMessage, mode: 'save' }); assert.ok(changed.status < 300, JSON.stringify(changed.body).slice(0, 300)) }
      return w.slates.find(({ shareId }) => shareId === 'plain').nodes.flatMap((n) => n.relationships?.associations ?? [])[0].label
    } finally { await w.close() }
  }
  const theirs = 'Approved: ships within two days to the customer'
  assert.equal(await labels(theirs, `Add a line from A to B that says "${theirs}"`), theirs)
  assert.equal(await labels(theirs, `the line should say ${theirs.toLowerCase()}`, true), theirs)
  assert.equal(await labels(theirs, 'Draw how orders ship'), 'Approved', 'the agent\'s own words are kept to their name')
  for (const stays of ['if amount > 500: ask the finance lead first', 'wenn der Betrag stimmt: an die Buchhaltung geben', 'total ≥ 1000: needs a second signature']) assert.equal(lineLabel(stays), stays)
  assert.equal(lineLabel('Shop -> Bank: the shop asks the bank for the money'), 'Shop -> Bank')
})

test('only what reaches over both parts grows with the gap between them', () => {
  const box = (id, x, y, width = 200) => ({ id, box: { x, y, width, height: 80 } })
  const at = roomForLabels([box('head', 0, 0, 430), box('a', 0, 100), box('b', 230, 100), box('under', 115, 300), box('right', 345, 300)], [{ from: 'a', to: 'b', width: 130 }])
  assert.equal(at.get('head').width, 430 + 128)
  assert.equal(at.has('under'), false, 'a part of the row below that only stands under the gap keeps its size and place')
  assert.deepEqual([at.get('right').x, at.get('right').width], [345 + 128, 200])
})

test('a drawing put in a frame that is there already stays in it, also where its lines have words', () => {
  const frame = { options: { id: 'frame', x: 0, y: 0, xPos: 0, yPos: 0, width: 520, height: 300, shape: 'rectangle', text: '' }, relationships: { associations: [] } }
  const board = { ...slate(), nodes: [frame] }, onBoard = (plan) => applyPlanToJSON(board, plan, { requireMatches: false })
  const draws = (x) => ({ message: 'Two steps', operations: [part('one', 'Asked', 40, 200, { y: 60 }), part('two', 'Answered', x, 200, { y: 60 }), line('one', 'two', 'after the second reminder')] })
  const placed = (plan) => boxes(onBoard(deOverlapPlan(plan, board, { apply: onBoard }).plan).slate.nodes)
  const close = placed(draws(300)), right = ({ x, width }) => x + width
  for (const id of ['one', 'two']) assert.ok(right(close.get(id)) <= 520, `${id} ends at ${right(close.get(id))}`)
  // the same drawing beside the frame opens, so what keeps it together is the frame
  const beside = (plan) => ({ ...plan, operations: plan.operations.map((op) => (op.kind === 'add_nodes' ? { ...op, y: 500 } : op)) })
  assert.ok(placed(beside(draws(300))).get('two').x > 300)
})

test('in a frame that was there before, a gap grows as far as the frame has room, and nothing is moved out of it', () => {
  const box = (id, x, y, frame) => ({ id, box: { x, y, width: 120, height: 60 }, frame }), lines = [{ from: 'a', to: 'b', width: 170 }]
  const room = (width) => { const frame = { x: 0, y: 0, width, height: 260 }; return roomForLabels([box('a', 20, 40, frame), box('b', 220, 40, frame), box('c', 220, 130, frame), box('out', 940, 40)], lines) }
  assert.deepEqual(['b', 'c', 'out'].map((id) => room(900).get(id)?.x), [338, 338, undefined], 'room enough: all of it, and what stands outside stays')
  assert.deepEqual(['b', 'c', 'out'].map((id) => room(400).get(id)?.x), [270, 270, undefined], 'as far as it goes')
  assert.equal(room(345).size, 0, 'no room: they stay where they were drawn')
  const frame = { x: 0, y: 0, width: 400, height: 260 }, down = roomForLabels([box('a', 20, 40, frame), box('b', 20, 110, frame), box('c', 20, 185, frame)], [{ from: 'a', to: 'b', width: 60 }])
  assert.equal(down.get('c').y + 60, 250, 'down, too')
  const beside = roomForLabels([box('a', 20, 40, frame), box('b', 270, 40, frame), box('x', 20, 500), box('y', 170, 500)], [{ from: 'x', to: 'y', width: 170 }])
  assert.deepEqual([...beside.keys()], ['y'], 'a gap outside the frame grows whole and moves nothing in it')
  assert.equal(beside.get('y').x, 338)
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
