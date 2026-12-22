// Ask Slatebox notes land as the model meant them (server/actions/model-plan-fit.mjs, applied to the
// in-app conversation's plans in slates.applyOperations): line breaks escaped twice read as line breaks,
// and notes are as tall as their words and never overlap. The failing case is G1 run 3's remote-work
// poster (fixtures/ask-notes/run3-remote-work-plan.json, the plan Muse wrote on test, 2026-12-03): every
// note showed "\n" and its first paragraph's 64 point size for all its words, which ran over the notes below.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fitModelPlan, heightForWords, unescapeModelText } from '../web/app/server/actions/model-plan-fit.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON, normalizePlan } = await import(appRequire.resolve('slateboxjs/operations'))
const RUN3 = JSON.parse(readFileSync(new URL('./fixtures/ask-notes/run3-remote-work-plan.json', import.meta.url), 'utf8'))
const BACKSLASH_N = /\\n/

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOf = (node) => ({ id: node.options.id, x: node.options.xPos, y: node.options.yPos, width: node.options.width, height: node.options.height })
const drawn = (operations, nodes = []) => {
  const slate = { nodes: structuredClone(nodes), options: {} }
  return applyPlanToJSON(slate, { message: 'Preview', operations }, { requireMatches: false }).slate.nodes
}

test('escaped line breaks and tabs read as line breaks and tabs', () => {
  assert.equal(unescapeModelText('62%\\nwork remotely'), '62%\nwork remotely')
  assert.equal(unescapeModelText('a\\\\nb'), 'a\nb', 'escaped twice')
  assert.equal(unescapeModelText('a\\r\\nb'), 'a\nb', 'a Windows line break is one line break')
  assert.equal(unescapeModelText('Name\\tRole'), 'Name\tRole')
  assert.equal(unescapeModelText('one\\ntwo\\nthree'), 'one\ntwo\nthree')
  const run = '\\'.repeat(50000)
  assert.equal(unescapeModelText(`${run}n${run}`), `\n${run}`)
  const quoted = `"${'\\n'.repeat(20000)}`
  assert.equal(unescapeModelText(quoted), `"${'\n'.repeat(20000)}`)
  const plain = 'No backslash here\nreal break'
  assert.equal(unescapeModelText(plain), plain)
  assert.equal(unescapeModelText(undefined), undefined)
})

test('words that read as code, a pattern or a path keep their backslashes', () => {
  for (const text of [
    'printf("done\\n")',
    'Use `echo -e "a\\nb"`',
    'Saved to C:\\new\\notes.txt',
    'Match /\\d+\\n/ in the log',
    'if (x) {\\n  print(x);\\n}',
  ]) assert.equal(unescapeModelText(text), text, text)
})

test('the height words need: each paragraph wraps at its own size, with the engine padding', () => {
  // one line of 64 point and one of 20: 64*1.3 + 20*1.3 + 14
  assert.equal(heightForWords('62%\nFully remote', { width: 530, fontSize: 20, textLines: [{ fontSize: 64 }] }), Math.ceil(64 * 1.3 + 20 * 1.3 + 14))
  // the same words with an escaped break are one paragraph at 64 point, wrapped over several lines
  const escaped = heightForWords('62%\\nwork remotely at least three days a week', { width: 340, fontSize: 20, textLines: [{ fontSize: 64 }] })
  const read = heightForWords('62%\nwork remotely at least three days a week', { width: 340, fontSize: 20, textLines: [{ fontSize: 64 }] })
  assert.ok(escaped > 2 * read, `${escaped} vs ${read}`)
  assert.equal(heightForWords('', { width: 200 }), 0)
})

test('G1 run 3: no note shows "\\n", every note is as tall as its words, and no two notes overlap', () => {
  const { plan, changes } = fitModelPlan(normalizePlan({ message: 'Poster', operations: RUN3 }).plan, [])
  assert.ok(changes.some((line) => /escaped line breaks/.test(line)))
  const nodes = drawn(plan.operations)
  assert.equal(nodes.length, RUN3.length)
  for (const node of nodes) {
    assert.doesNotMatch(node.options.text, BACKSLASH_N, node.options.id)
    const need = heightForWords(node.options.text, { width: node.options.width, shape: node.options.shapeHint, fontSize: node.options.fontSize, textLines: node.options.textLines })
    assert.ok(node.options.height >= need, `${node.options.id}: ${node.options.height} < ${need}`)
  }
  const boxes = nodes.map(boxOf)
  for (let i = 0; i < boxes.length; i += 1)
    for (let j = i + 1; j < boxes.length; j += 1) assert.ok(!overlaps(boxes[i], boxes[j]), `${boxes[i].id} overlaps ${boxes[j].id}`)
  // read as written, the 64 point first paragraph made "$11.0k total..." taller than its note: the bug as drawn
  const before = drawn(RUN3).find((node) => node.options.id === 'inf-home-spend').options
  assert.ok(heightForWords(before.text, { width: before.width, fontSize: before.fontSize, textLines: before.textLines }) > before.height)
})

test('a note that outgrows its place pushes the notes below it down, keeping the gap, and nothing beside it', () => {
  const big = 'A long heading that needs several lines at this size '.repeat(3)
  const operations = [
    { kind: 'add_nodes', count: 1, ids: ['top'], shape: 'rectangle', x: 0, y: 0, width: 300, height: 100, text: big, style: { fontSize: 32 } },
    { kind: 'add_nodes', count: 1, ids: ['beside'], shape: 'rectangle', x: 340, y: 0, width: 300, height: 100, text: 'Short' },
    { kind: 'add_nodes', count: 1, ids: ['below'], shape: 'rectangle', x: 0, y: 130, width: 300, height: 100, text: 'Below' },
    { kind: 'add_nodes', count: 1, ids: ['under'], shape: 'rectangle', x: 0, y: 260, width: 640, height: 60, text: 'Under both' },
  ]
  const { plan } = fitModelPlan({ message: 'm', operations }, [])
  const [top, beside, below, under] = plan.operations
  assert.ok(top.height > 100)
  assert.deepEqual([beside.x, beside.y, beside.height], [340, 0, 100], 'the note beside stays')
  assert.equal(below.y, top.y + top.height + 30, 'the gap the model kept (30)')
  assert.equal(under.y, below.y + below.height + 30)
  const boxes = drawn(plan.operations).map(boxOf)
  for (let i = 0; i < boxes.length; i += 1)
    for (let j = i + 1; j < boxes.length; j += 1) assert.ok(!overlaps(boxes[i], boxes[j]), `${boxes[i].id} overlaps ${boxes[j].id}`)
})

test('notes laid over each other on purpose, and notes already on the slate, stay where they are', () => {
  const operations = [
    { kind: 'add_nodes', count: 1, ids: ['panel'], x: 0, y: 0, width: 600, height: 400, text: '' },
    { kind: 'add_nodes', count: 1, ids: ['words'], x: 20, y: 20, width: 560, height: 60, text: 'On the panel' },
  ]
  assert.deepEqual(fitModelPlan({ message: 'm', operations }, []).changes, [])
  // a new note that grows into a note already on the slate moves down past it; the slate's note never moves
  const existing = [{ options: { id: 'old', xPos: 0, yPos: 200, width: 300, height: 100 } }]
  const grow = [{ kind: 'add_nodes', count: 1, ids: ['new'], x: 0, y: 0, width: 300, height: 100, text: 'Many words here '.repeat(12), style: { fontSize: 30 } }]
  const fitted = fitModelPlan({ message: 'm', operations: grow }, existing).plan.operations[0]
  assert.ok(fitted.y >= 300, `moved below the slate's note: ${fitted.y}`)
  assert.equal(existing[0].options.yPos, 200)
})

test('a plan with nothing to fit is returned as it is', () => {
  const plan = { message: 'm', operations: [{ kind: 'add_nodes', count: 1, x: 0, y: 0, width: 200, height: 110, text: 'Fine' }] }
  const out = fitModelPlan(plan, [])
  assert.equal(out.plan, plan)
  assert.deepEqual(out.changes, [])
  // notes placed beside another note, or several at once, keep the engine's placing
  const relative = { message: 'm', operations: [{ kind: 'add_nodes', count: 3, text: 'Step {n}\\ndone', placement: { relativeTo: 'welcome' } }] }
  assert.equal(fitModelPlan(relative, []).plan.operations[0].text, 'Step {n}\ndone')
})

test('slates.applyOperations: the conversation model\'s plan is fitted; a token\'s plan is saved as written', async () => {
  const w = makeExecWorld()
  const shifted = RUN3.map((op) => ({ ...op, x: op.x + 3000 }))
  const model = { kind: 'agent', userId: 'owner', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
  const input = { shareId: 'demo', mode: 'preview', expectedRevision: w.slate('demo').revision ?? 0, plan: { message: 'Poster', operations: shifted } }
  const fitted = await w.registry.run(model, 'slates.applyOperations', input)
  assert.ok(fitted.status < 300, JSON.stringify(fitted.body).slice(0, 300))
  assert.doesNotMatch(JSON.stringify(fitted.body.operations ?? fitted.body), /62%\\\\n/)
  const token = { ...model, tokenId: 'tok1', tokenName: 'A token', modelPlans: undefined }
  const asWritten = await w.registry.run(token, 'slates.applyOperations', input)
  assert.match(JSON.stringify(asWritten.body.operations ?? asWritten.body), /62%\\\\n/)
})
