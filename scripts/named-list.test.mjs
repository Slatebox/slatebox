// A person's own list comes out whole and each thing once (web/app/server/exec/named-list.mjs); in doubt the drawing stays as it is.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyNewPlan } from '../web/app/server/common/apply-plan.mjs'
import { listOperations, namedLists } from '../web/app/server/exec/named-list.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { canvasOfWrites, createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const NY6 = 'Three cards in a kanban: buy paint, sand the door, call the electrician'
const note = (id, text, x, y, width = 220, height = 60, links = []) => ({ options: { id, text, xPos: x, yPos: y, width, height }, relationships: { associations: links.map((childId) => ({ childId })) } })
const lanes = (...names) => names.flatMap((name, i) => [note(`lane${i}`, '', 276 + i * 270, 32, 240, 420), note(`head${i}`, name, 286 + i * 270, 42, 220, 44)])
const said = (list) => list.map((one) => one.map(({ text }) => text))
/** The new notes with words as they stand once the operations are done: [words, x, y]. */
function after(message, nodes, before = []) {
  const operations = listOperations(message, { before, nodes: [...before, ...nodes] })
  if (!operations.length) return null
  const { slate } = applyNewPlan({ nodes: structuredClone([...before, ...nodes]) }, { message: 'x', operations }, { requireMatches: false })
  return slate.nodes.map(({ options: o }) => [o.text, o.xPos, o.yPos, o.width, o.height])
}
const cardsOf = (notes) => notes.filter(([text]) => text && !/^(?:To do|In progress|Done)$/.test(text)).map(([text, x, y]) => [text, x, y])

test('the lists people write: after a colon, on lines, with bullets, in other languages', () => {
  assert.deepEqual(said(namedLists(NY6)), [['buy paint', 'sand the door', 'call the electrician']])
  assert.deepEqual(said(namedLists('Put these up:\n- Fix login\n- Call Bo\n- Ship it')), [['Fix login', 'Call Bo', 'Ship it']])
  assert.deepEqual(said(namedLists('A board of our tasks:\nfix login\ncall Bo\nship it')), [['fix login', 'call Bo', 'ship it']])
  assert.deepEqual(said(namedLists('Ein Kanban mit: Zaun streichen, Oma anrufen, Pakete abholen und Steuer machen')), [['Zaun streichen', 'Oma anrufen', 'Pakete abholen', 'Steuer machen']])
  assert.deepEqual(said(namedLists('To order: 3,5 mm screws, salt and pepper, tea, and milk.')), [['3,5 mm screws', 'salt and pepper', 'tea', 'milk']])
  assert.deepEqual(said(namedLists('Our team: Ana (design, lead), Bo, Chi')), [['Ana (design, lead)', 'Bo', 'Chi']])
})

test('what is no list, or no list to put up as it is, is none', () => {
  for (const message of ['Draw our sales process, which is slow', 'Meet at 3:15, room 4', 'Pick the two best of these: tea, milk, rye', 'Three cards: tea, milk, no wait, coffee, rye', 'Nur die wichtigsten: Tee, Milch, Brot',
    
    'Two groups: tea, milk, rye', 'Cards: tea, milk, rye, without dates', 'Compare Slack, Teams and Zoom',
    'Acme, 12,000 dollars, owner Lena, open\nBirch, 4,000 dollars, owner Omar, won', '', null]) assert.deepEqual(namedLists(message), [], String(message))
})

test('one thing three times and another lost: each stands once, in the first lane, in their order', () => {
  const drawn = [...lanes('To do', 'In progress', 'Done'), note('a', 'sand the door', 286, 102), note('b', 'sand the door', 286, 182), note('c', 'sand the door', 286, 262), note('d', 'call the electrician', 286, 342)]
  assert.deepEqual(cardsOf(after(NY6, drawn)).sort((a, b) => a[2] - b[2]), [['buy paint', 286, 102], ['sand the door', 286, 182], ['call the electrician', 286, 262]])
  const spread = [...lanes('To do', 'In progress', 'Done'), note('a', 'sand the door', 286, 102), note('b', 'sand the door', 556, 102), note('c', 'sand the door', 826, 102), note('d', 'call the electrician', 286, 182)]
  assert.deepEqual(cardsOf(after(NY6, spread)).sort((a, b) => a[2] - b[2]), [['buy paint', 286, 102], ['sand the door', 286, 182], ['call the electrician', 286, 262]])
})

test('a lane too short for what is added grows, and the others with it', () => {
  const list = 'Kanban: ' + ['tea', 'milk', 'rye', 'oats', 'jam', 'salt'].join(', ')
  const out = after(list, [...lanes('To do', 'Done'), ...['tea', 'milk', 'rye', 'oats', 'jam'].map((text, i) => note(`n${i}`, text, 286, 102 + i * 70))])
  const [card] = out.filter(([text]) => text === 'salt'), sides = out.filter(([text]) => text === '')
  assert.deepEqual(card.slice(1, 3), [286, 452])
  assert.deepEqual(sides.map(([, , , , height]) => height), [490, 490])
})

test('without lanes it goes beside the others', () => {
  assert.deepEqual(after('Notes: tea, milk, rye', [note('a', 'Tea', 0, 0), note('b', 'Milk', 240, 0)]).at(-1).slice(0, 3), ['Rye', 480, 0])
})

test('a grid of notes and a list in a sentence are put right too', () => {
  const grid = ['tea', 'milk', 'milk', 'oats', 'jam', 'salt'].map((text, i) => note(`g${i}`, text, (i % 3) * 200, Math.floor(i / 3) * 130, 180, 110))
  assert.deepEqual(after('Sticky notes: tea, milk, rye, oats, jam, salt', grid).map(([text]) => text).sort(), ['jam', 'milk', 'oats', 'rye', 'salt', 'tea'])
  const two = [note('t', 'Our tasks', 0, 0, 220, 50), note('b', 'sand the door', 0, 70), note('c', 'call Bo', 0, 140), note('d', 'mow the lawn', 0, 210)]
  assert.deepEqual(after('A kanban with buy paint, sand the door, call Bo and mow the lawn', two).slice(1).map(([text, , y]) => [text, y]).sort((a, b) => a[1] - b[1]), [['buy paint', 70], ['sand the door', 140], ['call Bo', 210], ['mow the lawn', 280]])
  assert.equal(after('A kanban for our spring move, sand the door, call Bo and mow the lawn in three lanes', two.slice(0, 3)), null)
})

test('a card drawn without its words gets them', () => {
  const drawn = [...lanes('To do', 'In progress', 'Done'), note('a', '', 286, 102), note('b', 'sand the door', 286, 182), note('c', 'call the electrician', 286, 262)]
  assert.deepEqual(cardsOf(after(NY6, drawn)), [['buy paint', 286, 102], ['sand the door', 286, 182], ['call the electrician', 286, 262]])
})

test('in doubt nothing changes', () => {
  const two = [note('a', 'buy paint', 0, 0), note('b', 'sand the door', 0, 80)]
  assert.equal(after(NY6, [...two, note('c', 'call the electrician', 0, 160)]), null, 'all there')
  assert.equal(after(NY6, [...two, note('c', 'Electrician: phone her', 0, 160)]), null, 'said otherwise')
  assert.equal(after(NY6, [...two, note('c', 'Ring Sparky', 0, 160)]), null, 'perhaps said otherwise')
  assert.equal(after(NY6, [...two, note('c', 'Ask the electrician about Tuesday', 600, 300, 400, 200)]), null, 'said in another note')
  assert.equal(after(NY6, [note('a', 'Prepare the room', 0, 0), note('b', 'Finish', 0, 80)]), null, 'their words are not used at all')
  assert.equal(after('Org chart of our team: Ana, Bo, Tom. Tom left last week', [note('a', 'Ana', 0, 0), note('b', 'Bo', 0, 80)]), null, 'they say more of it: it may be left out for that')
  assert.equal(after(NY6, two, [note('old', 'Call the electrician', 900, 0)]), null, 'on the slate already')
  assert.equal(after('Kanban: buy paint, sand the door, all in the first lane', two), null, 'an instruction is no card')
  assert.equal(after('Kanban: buy paint, sand the door, call Bo, blue cards', [...two, note('c', 'call Bo', 0, 160)]), null, 'nor is this')
  assert.equal(after('Kanban: buy paint, gift cards, sand the door', two).length, 3, 'but before another entry it is one')
  assert.equal(after('Kanban: buy paint, sand the door, mow the lawn, wash the car, feed the cat, fix the tap', two), null, 'most of the list is not there')
})

test('what stands twice for a reason stays', () => {
  const week = ['Monday', 'Tuesday', 'Wednesday'].map((day, i) => note(`d${i}`, day, i * 240, 0))
  const runs = [note('a', 'run', 0, 80), note('b', 'run', 480, 80), note('c', 'read', 240, 80), note('d', 'rest', 480, 160)]
  assert.equal(after('A week board: run, read, rest', [...week, ...runs]), null, 'a week')
  assert.equal(after('Kanban for the week: run, read, rest', [...week, ...runs]), null, 'a week on a board')
  assert.equal(after('Kanban: buy paint, sand the door, call Bo. Buy paint is needed twice', [note('a', 'buy paint', 0, 0), note('b', 'buy paint', 0, 80), note('c', 'sand the door', 0, 160), note('d', 'call Bo', 0, 240)]), null, 'named twice')
  assert.equal(after('Flow: plan, build, test', [note('a', 'plan', 0, 0, 220, 60, ['b']), note('b', 'build', 0, 80, 220, 60, ['c']), note('c', 'test', 0, 160), note('d', 'build', 0, 240, 220, 60, ['c'])]), null, 'lines hold on to them')
  assert.equal(after('Table: tea, milk, rye', ['tea', 'milk', 'rye'].flatMap((text, i) => [note(`a${i}`, text, 0, i * 80), note(`b${i}`, text, 240, i * 80)])), null, 'every one of them stands twice')
  const rota = ['bins', 'floor', 'dishes', 'plants'].flatMap((job, i) => [note(`j${i}`, job, 0, 80 + i * 70), note(`w${i}`, ['Ana', 'Bo', 'Ana', 'Cy'][i], 240, 80 + i * 70)])
  assert.equal(after('Who does what in our flat: Ana, Bo, Cy', [note('h1', 'Job', 0, 0), note('h2', 'Who', 240, 0), ...rota]), null, 'a table')
})

async function drawnBy(t, message, notes) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  const { name, description, inputSchema } = renderExecTool(world.exec.manifest).exec
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool: { name, description, parameters: inputSchema } })
  const operations = notes.map(([text, x, y]) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', text, x, y, width: 220, height: 60, style: { backgroundColor: '#fde68a' } }))
  const code = `return await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: ${JSON.stringify({ message: 'Drew it', operations })} })`
  const calls = []
  const model = async (asked) => { calls.push(asked); return { toolCall: { name: 'exec', arguments: { ownFacts: 'not_needed', intent: 'Draw', code } }, rejected() {} } }
  const answer = await conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message, history: [], id: 'B'.repeat(17), useAI: true, model })
  return { answer, calls: calls.length }
}
const HALF = [['Fix the gate', 300, 0], ['Fix the gate', 300, 80], ['Mow the lawn', 300, 160]]
const GARDEN = 'Kanban: fix the gate, mow the lawn, plant the beans'

test('Ask Slatebox shows the drawing with their list whole, with no second question to the model', async (t) => {
  const { answer, calls } = await drawnBy(t, GARDEN, HALF)
  assert.deepEqual(answer.canvas.nodes.map(({ options }) => options.text).sort(), ['Fix the gate', 'Mow the lawn', 'Plant the beans'])
  assert.equal(new Set(answer.canvas.nodes.map(({ options }) => options.backgroundColor)).size, 1, 'it looks like the others')
  assert.equal(calls, 1)
  assert.deepEqual([...answer.labels].sort(), ['Fix the gate', 'Mow the lawn', 'Plant the beans'], 'and the words under it name the same')
  assert.deepEqual([answer.changes, answer.removed], [[], []])
  // what Keep saves is what was shown
  const saved = answer.writes[0].input.plan.operations.filter(({ kind }) => kind === 'add_nodes').length
  assert.equal(saved, 3)
  assert.ok(answer.writes[0].input.plan.operations.some(({ changes }) => changes?.text === 'Plant the beans'))
})

test('switched off, the drawing stays as the model made it', async (t) => {
  const had = process.env.SLATEBOX_OWN_FACTS
  process.env.SLATEBOX_OWN_FACTS = '0'
  t.after(() => { if (had === undefined) delete process.env.SLATEBOX_OWN_FACTS; else process.env.SLATEBOX_OWN_FACTS = had })
  const { answer } = await drawnBy(t, GARDEN, HALF)
  assert.deepEqual(answer.canvas.nodes.map(({ options }) => options.text), ['Fix the gate', 'Fix the gate', 'Mow the lawn'])
})
