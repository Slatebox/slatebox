// The first minute with a drawing: plans of three walks on live (scripts/fixtures/first-drawings.mjs) handed in as the agent's answer, all
// the way to Keep. What a person sees of them: every word on a line is read, no line runs behind a note, each idea hangs on its branch.
// server/exec/drawing-plan.mjs, drawing-lines.mjs, drawing-air.mjs. No agent is asked.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateLineLayout } from 'slateboxjs/lines'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { pointsOn } from '../web/app/server/common/slate-sight.mjs'
import { ogCardMeasure } from '../web/app/server/methods/presentationCard.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { clearLines } from '../web/app/server/exec/drawing-lines.mjs'
import { withPlaces } from '../web/app/server/exec/drawing-plan.mjs'
import { BEFORE_STEP, FAIR, mindMap, PARCEL, SHORT, STEP } from './fixtures/first-drawings.mjs'

const EMPTY = { options: {}, nodes: [] }, FLAT = new Set(['rectangle', 'roundedrectangle'])
const put = (operations, slate = EMPTY) => applyPlanToJSON(structuredClone(slate), { message: 'm', operations }, { requireMatches: false }).slate

/** The slate after a plan was shown and kept, as the person has it. */
async function kept(t, operations, message, { before = null, beside = [], history = [] } = {}) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 3000, wallMs: 12000 } })
  t.after(() => world.close())
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const demo = world.slates.find((slate) => slate.shareId === 'demo'), principal = sessionPrincipal('owner', 'conn-1')
  demo.nodes = before ? beside.reduce((slate, part) => put(part, slate), put(before)).nodes : []
  const code = `await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: ${demo.revision ?? 0}, plan: { message: "Drew it.", operations: ${JSON.stringify(operations)} } });`
  const model = async () => ({ toolCall: { name: 'exec', arguments: { intent: 'Draw', code } } })
  const preview = await conversation.preview({ principal, shareId: 'demo', board: structuredClone(world.slate('demo')), message, history, id: 'A'.repeat(17), useAI: true, model })
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId })
  return { slate: structuredClone(world.slate('demo')), operations: preview.writes[0].input.plan.operations }
}

const boxesOf = (slate) => new Map(slate.nodes.filter((node) => node.options).map(({ options: o }) => [o.id, { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }]))
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const joins = (slate) => slate.nodes.flatMap((node) => node.relationships?.associations ?? []).map((line) => `${line.parentId}>${line.childId}`).sort()
/** What a person would find wrong: words on a note, on another word or under another line, lines behind a note that is not theirs. */
function wrongIn(slate) {
  const boxes = boxesOf(slate), { lines } = slateLineLayout(slate), wrong = [], shapes = new Map(slate.nodes.map(({ options: o }) => [o.id, o.shape]))
  const words = lines.filter((line) => line.label).map((line) => {
    const width = ogCardMeasure({ text: line.label, size: line.labelSize, family: 'Roboto' })
    return { of: line, name: `"${line.label}" of ${line.from}>${line.to}`, x: line.labelAt[0] - width / 2, y: line.labelAt[1] - line.labelSize / 2, width, height: line.labelSize }
  })
  words.forEach((word, i) => {
    for (const box of boxes.values()) if (meets(word, box)) wrong.push(`${word.name} on ${box.id}`)
    for (const line of lines) if (line !== word.of && pointsOn(line.d, 4).some((p) => p.x > word.x && p.x < word.x + word.width && p.y > word.y && p.y < word.y + word.height)) wrong.push(`${word.name} under ${line.from}>${line.to}`)
    for (const other of words.slice(i + 1)) if (meets(word, other)) wrong.push(`${word.name} on ${other.name}`)
  })
  for (const line of lines) for (const box of boxes.values()) {
    // (it leaves the one and comes to the other: a gap is a loose end, and one with a head that ends under its note hides it; without one it touches its note)
    const points = pointsOn(line.d, 4), far = (p) => Math.hypot(Math.max(box.x - p.x, 0, p.x - box.x - box.width), Math.max(box.y - p.y, 0, p.y - box.y - box.height))
    if (box.id === line.from && far(points[0]) > 4) wrong.push(`${line.from}>${line.to} starts ${Math.round(far(points[0]))} from ${box.id}`)
    if (box.id === line.to && (far(points.at(-1)) > (line.arrowEnd ? 20 : 4) || (line.arrowEnd && FLAT.has(shapes.get(box.id)) && far(points.at(-1)) < 1))) wrong.push(`${line.from}>${line.to} ends ${Math.round(far(points.at(-1)))} from ${box.id}`)
    if (box.id !== line.from && box.id !== line.to && pointsOn(line.d, 4).some((p) => p.x > box.x + 2 && p.x < box.x + box.width - 2 && p.y > box.y + 2 && p.y < box.y + box.height - 2)) wrong.push(`${line.from}>${line.to} behind ${box.id}`)
  }
  return wrong
}

test('a flowchart with answers to both sides: every word on a line is read', async (t) => {
  for (const plan of [SHORT, BEFORE_STEP]) {
    const { slate } = await kept(t, plan, 'A short flowchart for a late parcel')
    assert.deepEqual(wrongIn(slate), [])
    assert.deepEqual(joins(slate), joins(put(plan)), 'the same lines')
  }
})

test('fifteen steps with a way back: no word under a step, no line behind one, in a plan no longer than one may be', async (t) => {
  assert.ok(wrongIn(put(PARCEL)).length >= 4, 'as the agent drew it')
  const { slate, operations } = await kept(t, PARCEL, 'A flowchart for a late parcel')
  assert.deepEqual(wrongIn(slate), [])
  assert.deepEqual(joins(slate), joins(put(PARCEL)))
  assert.ok(operations.length <= 50, `${operations.length} operations`)
})

test('a step added by chat: its lines are led round the new box, and what stood there and was not named stays', async (t) => {
  const { slate } = await kept(t, STEP, 'A refund over $200 needs a yes from the shift lead first. Add that.', { before: BEFORE_STEP })
  // ("Lost" was on that slate before, with 30 between its two notes)
  assert.deepEqual(wrongIn(slate).filter((one) => !one.startsWith('"Lost"')), [])
  // (a long word on a line beside the new box is in the free space over it, not at its edge)
  const { lines } = slateLineLayout(slate), no = lines.find((line) => line.label?.startsWith('No')), approve = boxesOf(slate).get('approve')
  assert.ok(no.labelAt[1] + no.labelSize / 2 <= approve.y - 16 || no.labelAt[1] - no.labelSize / 2 >= approve.y + approve.height + 16, `${no.labelAt[1]} beside ${approve.y}`)
  const was = boxesOf(put(BEFORE_STEP)), now = boxesOf(slate)
  for (const [id, box] of was) if (id !== 'refunded') assert.deepEqual(now.get(id), box, id)
  assert.ok(now.get('refunded').y >= now.get('approve').y + now.get('approve').height + 40, 'the end the plan moved has room for its line')
})

test('a mind map: each idea hangs on its branch, and no line runs behind an idea', async (t) => {
  const house = mindMap()
  for (const [plan, asked] of [[house, 'A mind map for our spring open house. Two or three ideas under each branch.'], [mindMap(FAIR), 'Make a mind map of the science fair']]) {
    const { slate } = await kept(t, plan, asked)
    const ideas = [0, 1, 2, 3].flatMap((b) => [`center>b${b}`, ...[0, 1, 2].map((i) => `b${b}>b${b}i${i}`)])
    assert.deepEqual(joins(slate), ideas.sort())
    assert.deepEqual(wrongIn(slate), [])
    // (their lines run down on the outer side, and all on the left where the branches stand in one row under the center)
    const left = (id) => boxes.get(id).x < boxes.get(`${id}i0`).x, boxes = boxesOf(slate)
    assert.deepEqual(['b0', 'b1', 'b2', 'b3'].map(left), plan === house ? [true, false, true, false] : [true, true, true, true])
    for (const b of [0, 1, 2, 3]) {
      const [first, second, third] = [0, 1, 2].map((i) => boxes.get(`b${b}i${i}`))
      assert.equal(second.y - first.y - first.height, third.y - second.y - second.height, `the ideas of b${b} stand at even distances`)
    }
  }
  // (joined as asked for by the agent itself: as good)
  const { slate } = await kept(t, mindMap({ chained: false }), 'A mind map for our spring open house')
  assert.deepEqual(wrongIn(slate), [])
})

test('a mind map is known by what they asked for earlier in the talk', async (t) => {
  const { slate } = await kept(t, mindMap(), 'Yes, with those four', { history: [{ message: 'I need a mind map for our open house', reply: 'With which branches?' }] })
  assert.ok(joins(slate).includes('b0>b0i2'))
})

test('steps stay steps: the same drawing asked for as a flowchart, or with ideas written one after the other', async (t) => {
  for (const asked of ['A flowchart of how we get ready for the open house', 'A mind map of the open house. Rooms: welcome table > classroom displays > guided tours']) {
    const { slate } = await kept(t, mindMap(), asked)
    assert.deepEqual(joins(slate), joins(put(mindMap())), asked)
  }
})

const box = (id, x, y, width = 180, height = 60, more = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], text: id, x, y, width, height, ...more })
const join = (from, to, style) => ({ kind: 'connect_nodes', from: { ids: [from].flat() }, to: { ids: [to].flat() }, ...(style && { style }) })
const place = (id, x, y) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { x, y } })
const lineOf = (slate, from, to) => slate.nodes.flatMap((node) => node.relationships?.associations ?? []).find((line) => line.parentId === from && line.childId === to)

test("a person's own note that the plan moves lands just there, as large as it was, and their own lines keep their form", async (t) => {
  // a bar put under two new steps that need room between them, and a title nearly under the step before it
  const mine = [box('title', 900, 900), box('bar', 0, 900, 500, 40), box('end', 1300, 900), join('bar', 'end', { lineType: 'straight' }), join('end', 'title', { label: 'No, not today', lineType: 'straight' })]
  const plan = [box('one', 0, 0), box('two', 200, 0), join('one', 'two', { label: 'after the second reminder' }), place('bar', -20, 70), box('ask', 800, 0), join('ask', 'title', { label: 'Yes' }), place('title', 820, 80), join('title', 'end')]
  const { slate } = await kept(t, plan, 'Add the two reminders and put the bar under them', { before: mine }), was = boxesOf(put(plan, put(mine))), now = boxesOf(slate)
  for (const id of ['title', 'bar', 'end']) assert.deepEqual(now.get(id), was.get(id), id)
  assert.ok(now.get('two').x > was.get('two').x, 'the two new ones still get their room')
  for (const [from, to] of [['bar', 'end'], ['end', 'title']]) assert.deepEqual(lineOf(slate, from, to), lineOf(put(plan, put(mine)), from, to), `${from} to ${to}`)
})

test("a new note put in a person's frame stays in it, and the frame stays as it is", async (t) => {
  const mine = [box('frame', 0, 0, 460, 260, { text: '' }), box('far', 900, 900)]
  const plan = [box('a', 20, 40), box('b', 220, 40), box('c', 220, 130), join('a', 'b', { label: 'after the second reminder' }), join('b', 'c', { label: 'then' })]
  const now = boxesOf((await kept(t, plan, 'Add these three steps in the frame', { before: mine })).slate), frame = now.get('frame')
  assert.deepEqual([frame.x, frame.y, frame.width, frame.height], [0, 0, 460, 260])
  for (const id of ['a', 'b', 'c']) { const o = now.get(id); assert.ok(o.x >= 0 && o.y >= 0 && o.x + o.width <= 460 && o.y + o.height <= 260, id) }
})

test('lines asked for as straight stay straight, all of them', async (t) => {
  const straight = (plan) => plan.map((op) => (op.kind === 'connect_nodes' ? { ...op, style: { ...op.style, lineType: 'straight' } } : op))
  for (const [plan, asked, before] of [[PARCEL, 'A flowchart for a late parcel, with straight lines'], [STEP, 'Add the shift lead, with straight lines', BEFORE_STEP], [mindMap(), 'A mind map of the open house with straight lines']]) {
    const { slate } = await kept(t, straight(plan), asked, { before }), old = new Set(before ? joins(put(before)) : [])
    const lines = slate.nodes.flatMap((node) => node.relationships?.associations ?? []).filter((line) => !old.has(`${line.parentId}>${line.childId}`))
    assert.ok(lines.length > 1)
    assert.deepEqual([...new Set(lines.map((line) => line.lineType))], ['straight'], asked)
  }
})

test('an order they gave in words stays an order in a mind map', async (t) => {
  for (const asked of ['A mind map of the open house. Rooms: Step 1: welcome table. Step 2: classroom displays', 'A mind map of the open house. Rooms: step one the welcome table, step two the displays', 'A mind map of the open house. Rooms: 1: welcome table, 2: displays, 3: tours', 'A mind map of the open house. Rooms: a) welcome table b) displays c) tours', 'A mind map of the open house. Rooms: \u2460 welcome table \u2461 displays',
    'A mind map of the open house. Rooms: 1.welcome table 2.displays 3.tours', 'A mind map of the open house. Rooms, in order: welcome table, displays, tours', 'A mind map of the open house. Rooms: welcome table, followed by the displays', 'A mind map of the open house. Rooms: welcome table, then the displays',
    'A mind map of the open house, the ideas under each branch as a chain', 'Une carte mentale de la journée. Salles, étape par étape : accueil, classes', 'Eine Mindmap zum Tag der offenen Tür. Räume: Schritt 1: Empfang, Schritt 2: Klassen',
    'A mind map of the open house. Under Rooms: first the welcome table, then the classroom displays, then the guided tours', 'A mind map of the open house. Rooms: 1. welcome table 2. classroom displays 3. guided tours',
    'A mind map of the open house, the ideas under each branch joined one after the other', 'Eine Mindmap zum Tag der offenen Tür. Räume: zuerst der Empfang, dann die Klassen, danach die Führung', 'Un mapa mental de la jornada. Salas: primero la mesa, luego las aulas, después las visitas'])
    assert.deepEqual(joins((await kept(t, mindMap(), asked)).slate), joins(put(mindMap())), asked)
  // (words that only sound like one)
  for (const asked of ['A mind map of the open house: first impressions, food, rooms, helpers. Then share it with Ana', 'A mind map of our first open house, for next year', 'A mind map of the open house, at 1: hall, at 2: gym', 'A mind map of the open house: first aid, food, next steps', 'Un mapa mental para poner en orden la jornada', 'A mind map of the open house in order to plan it, 1:30 to 2:30 pm', 'A mind map for 1.5 hours of open house and 2.5 hours of cleaning up',
    'A mind map of the open house and the supply chain of the kitchen', 'A mind map for our first open house', 'A mind map of the open house with 4 branches and 3 ideas each, then share it'])
    assert.notDeepEqual(joins((await kept(t, mindMap(), asked)).slate), joins(put(mindMap())), asked)
})

test('an order counts from the mind map on, not one named earlier in the talk', async (t) => {
  const hung = async (told) => { const { slate } = await kept(t, mindMap(), told.at(-1), { history: told.slice(0, -1).map((message) => ({ message })) }); return JSON.stringify(joins(slate)) !== JSON.stringify(joins(put(mindMap()))) }
  assert.ok(await hung(['First tell me what you can do, then show me', 'A mind map of the open house with four branches']))
  assert.ok(await hung(['A flowchart: 1. form 2. fee 3. badge', 'Now a mind map of the open house']))
  // (what they said for this mind map goes on counting)
  assert.ok(!(await hung(['A mind map of the open house. Rooms: first the welcome table, then the displays', 'Make the mind map blue'])))
})

test('a large drawing comes out the same on a busy server and on a quiet one, and looking for better lines ends', async () => {
  // forty lines from one end of 900 notes to the other
  const grid = Array.from({ length: 900 }, (_, i) => box(`n${i}`, (i % 30) * 220, Math.floor(i / 30) * 120, 160, 60)), lines = Array.from({ length: 40 }, (_, i) => join(`n${i}`, `n${899 - i * 3}`, i % 2 ? { label: 'No, over $200' } : undefined))
  let slate
  for (let i = 0; i < grid.length; i += 45) slate = put(grid.slice(i, i + 45), slate)
  const { nodes } = put(lines, slate), drawn = async (which, step) => { let at = 0, turns = 0; const found = await clearLines(which, () => true, { clock: () => { at += step; return at }, pause: async () => { turns += 1 } }); return { found, turns } }
  const quiet = await drawn(nodes, 0), busy = await drawn(nodes, 9)
  assert.deepEqual(busy.found, quiet.found)
  assert.deepEqual((await drawn(nodes, 0)).found, quiet.found)
  assert.ok(busy.turns < 200, `${busy.turns} turns`) // (all that could be tried: over 300)
  // (one of fifteen steps is tried to the end, however slow the server is)
  const steps = put(PARCEL).nodes, all = await drawn(steps, 0)
  assert.ok(all.found.length > 0)
  assert.deepEqual((await drawn(steps, 12)).found, all.found)
  // (and a server that stands still leaves the lines as they are)
  assert.deepEqual((await drawn(steps, 6000)).found, [])
})

test('on a large slate only what is near the drawing is looked at, and it is drawn as on a small one', async (t) => {
  const far = Array.from({ length: 900 }, (_, i) => box(`far${i}`, 4000 + (i % 30) * 220, 4000 + Math.floor(i / 30) * 120, 160, 60))
  const large = [], before = BEFORE_STEP
  for (let i = 0; i < far.length; i += 45) large.push(far.slice(i, i + 45))
  const { slate: small } = await kept(t, STEP, 'Add the shift lead', { before })
  const { slate } = await kept(t, STEP, 'Add the shift lead', { before, beside: large }), there = new Set(small.nodes.map((node) => node.options.id))
  assert.deepEqual(slate.nodes.filter((node) => there.has(node.options.id)).map(({ options, relationships }) => [options.id, options.xPos, options.yPos, options.width, relationships]), small.nodes.map(({ options, relationships }) => [options.id, options.xPos, options.yPos, options.width, relationships]))
  assert.equal(slate.nodes.length, small.nodes.length + 900)
})

test('places told in the operation that makes a note give the very slate that they give as operations of their own', () => {
  const moved = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id].flat() }, changes }), line = (from, to, changes) => ({ kind: 'update_connections', from: { ids: [from].flat() }, to: { ids: [to].flat() }, changes })
  const more = [moved(['start', 'check'], { x: 640 }), moved('end', { x: 500, y: 1900, width: 500 }), moved('days', { textOffset: { x: 4, y: 0 } }), line('days', ['status', 'carrier'], { lineType: 'orthogonal' }), line('over', 'lead', { labelPosition: 0.3 })]
  const loose = { kind: 'add_nodes', count: 1, shape: 'rectangle', ids: ['loose'], text: 'Anything else?' }
  for (const plan of [PARCEL, [...PARCEL, moved('end', { borderWidth: 4 })], [...PARCEL.slice(0, 15), loose, ...PARCEL.slice(15)], [...PARCEL, line('over', 'lead', { label: 'Yes, over' })], [...PARCEL, join('carrier', 'days')]]) {
    const apart = put([...plan, ...more]), told = withPlaces(plan, more)
    assert.deepEqual(put(told), apart)
    assert.ok(told.length < plan.length + more.length)
  }
})

test('the lines of a large slate are left as they are, and between two of a smaller one others have their turn', async () => {
  const step = (i) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [`n${i}`], text: `Step ${i}`, x: (i % 6) * 200, y: Math.floor(i / 6) * 110, width: 160, height: 60, style: {} })
  const drawn = (lines) => [...Array.from({ length: 30 }, (_, i) => step(i)), ...Array.from({ length: lines }, (_, i) => ({ kind: 'connect_nodes', from: { ids: [`n${i % 30}`] }, to: { ids: [`n${(i % 30 + 2 + 7 * Math.floor(i / 30)) % 30}`] } }))]
    .reduce((parts, op, i) => { if (i % 40 === 0) parts.push([]); parts.at(-1).push(op); return parts }, []).reduce((slate, part) => put(part, slate), EMPTY).nodes
  let turns = 0
  const pause = async () => { turns += 1 }
  assert.deepEqual(await clearLines(drawn(90), () => true, { pause }), [])
  assert.equal(turns, 0)
  assert.ok((await clearLines(drawn(40), () => true, { pause })).length)
  assert.ok(turns > 5)
  assert.deepEqual(await clearLines(drawn(40), () => false), [], 'nothing of what was there is changed')
})

const step = (id, x, y, width = 280, height = 100, shape = 'roundedrectangle') => ({ kind: 'add_nodes', count: 1, ids: [id], shape, text: id, x, y, width, height })
const line = (from, to, style = {}) => ({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style })

test('a line with a head at both ends keeps both in sight, however little room there is', async (t) => {
  // (the first head stands off its note as the last does: once that was read as a loose end, and the line was drawn up to the note with its head under it)
  const plan = [step('Order', 0, 0), step('Stock', 0, 140), step('Invoice', 0, 300), step('Notes', 480, 300, 240), line('Order', 'Stock', { showParentArrow: true, showChildArrow: true }), line('Stock', 'Invoice', { showParentArrow: true, showChildArrow: true }), line('Invoice', 'Notes', { showParentArrow: true, showChildArrow: true, lineType: 'straight' })]
  const { slate } = await kept(t, plan, 'How orders, stock and invoices are kept in step'), boxes = boxesOf(slate)
  const drawn = slateLineLayout(slate).lines
  assert.equal(drawn.length, 3)
  for (const one of drawn) for (const [id, head] of [[one.from, one.arrowStart], [one.to, one.arrowEnd]]) {
    const box = boxes.get(id), [x, y] = head.tip
    assert.ok(!(x > box.x + 1 && x < box.x + box.width - 1 && y > box.y + 1 && y < box.y + box.height - 1), `the head at ${id} of ${one.from}>${one.to} is under its note`)
    // (and the line leads to it from outside)
    const end = pointsOn(one.d, 4).at(id === one.from ? 0 : -1)
    assert.ok(Math.hypot(Math.max(box.x - end.x, 0, end.x - box.x - box.width), Math.max(box.y - end.y, 0, end.y - box.y - box.height)) >= 4, `no room for the head at ${id} of ${one.from}>${one.to}`)
  }
})

test('a line without a head comes all the way to its note, and is not led round for nothing', async (t) => {
  const bare = (from, to) => ({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style: { showParentArrow: false, showChildArrow: false } })
  const note = (id, x, y, height) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'roundedrectangle', text: id, x, y, width: 240, height })
  const heights = [120, 96, 72, 110], ids = ['Ask', 'Quote', 'Build', 'Handover']
  const row = [...ids.map((id, i) => note(id, i * 340, (120 - heights[i]) / 2, heights[i])), ...ids.slice(1).map((id, i) => bare(ids[i], id))]
  const { slate } = await kept(t, row, 'Draw the four steps of a repair in a row, with plain lines and no arrowheads')
  assert.deepEqual(wrongIn(slate), [])
  const { lines } = slateLineLayout(slate)
  assert.equal(lines.length, 3)
  for (const line of lines) {
    const points = pointsOn(line.d, 4), long = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)
    assert.ok(!line.arrowEnd, 'the plan asked for no head')
    assert.ok(long < 112, `${line.from}>${line.to} is ${Math.round(long)} long between notes 100 apart`)
  }
})

test('a line the agent made straight bends where it would run behind a box, and stays straight where a person asked for that', async (t) => {
  const plan = [step('Order', 0, 140, 280, 196), step('Pack', 420, 140, 280, 196), step('Ship', 840, 140, 280, 180), step('Buyer', 20, 392, 200, 110, 'ellipse'), step('Store', 478, 392, 200, 110, 'ellipse'), step('Driver', 897, 392, 200, 110, 'ellipse'),
    ...[['Order', 'Pack'], ['Pack', 'Ship'], ['Driver', 'Order'], ['Buyer', 'Order'], ['Store', 'Pack'], ['Buyer', 'Ship']].map(([a, b]) => line(a, b, { lineType: 'straight' }))]
  const behind = (slate) => wrongIn(slate).filter((one) => / behind /.test(one)), typesOf = (slate) => Object.fromEntries(slate.nodes.flatMap((node) => node.relationships?.associations ?? []).map((one) => [`${one.parentId}>${one.childId}`, one.lineType]))
  assert.ok(behind(put(plan)).length > 0, 'as the agent drew it')
  const { slate } = await kept(t, plan, 'How an order moves from the shop to the door')
  assert.deepEqual(behind(slate), [])
  // (only the one that needs it)
  for (const free of ['Order>Pack', 'Pack>Ship', 'Buyer>Order']) assert.equal(typesOf(slate)[free], 'straight', free)
  for (const asked of ['How an order moves, with straight lines', 'So läuft eine Bestellung, bitte gerade Linien', 'Cómo avanza un pedido, con líneas rectas']) assert.deepEqual([...new Set(Object.values(typesOf((await kept(t, plan, asked)).slate)))], ['straight'], asked)
})
