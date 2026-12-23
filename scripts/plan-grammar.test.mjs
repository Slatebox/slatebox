// The canvas edit grammar every caller gets (server/actions/plan-grammar.mjs, read in slates.applyOperations): an
// agent's first reasonable guess works, or its first refusal says, in one short line, what was wrong, what that kind
// takes and one example that passes. PROD 2026-12-02 to 12-16: edit_slate failed 15 of 40 times and applyOperations
// 247 of 344 inside exec, 196 of them previews refused while agents guessed the vocabulary. The replay corpus is
// fixtures/agent-plans/prod-refused-1216.json: each PROD refusal rebuilt as a shape (from error codes and messages
// only), sent as a token would send it. Before this change all 23 were refused, none with an example.
// The /mcp/apps tools stay byte-identical (they are in directory review): only the server's reading and its refusal
// text changed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { forgivePlan, kindOf, teachPlanError, OPERATION_EXAMPLES, TEACH_MAX } from '../web/app/server/actions/plan-grammar.mjs'
import { buildClientManifest, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { directoryTools } from '../web/app/server/mcp/directory.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validatePlan, applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))
const corpus = JSON.parse(readFileSync(new URL('./fixtures/agent-plans/prod-refused-1216.json', import.meta.url), 'utf8'))
const token = { kind: 'agent', userId: 'owner', tokenId: 'tok1', tokenName: 'A token', scopes: ['slates:read', 'slates:write'] }
const planOf = (c) => (c.plan.operations === '51 x update_nodes'
  ? { ...c.plan, operations: Array.from({ length: 51 }, () => ({ kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { text: 'x' } })) }
  : c.plan)

async function send(plan, { userMessage = '' } = {}) {
  const w = makeExecWorld()
  try {
    const input = { shareId: 'demo', mode: 'preview', expectedRevision: w.slate('demo').revision ?? 0, userMessage, plan }
    try {
      return { ok: true, result: await w.registry.run(token, 'slates.applyOperations', input) }
    } catch (error) {
      return { ok: false, error }
    }
  } finally {
    w.close?.()
  }
}

test('the PROD corpus as sent: every case was refused by the check as written (the failure)', () => {
  for (const c of corpus.cases) {
    const result = validatePlan(planOf(c), { userMessage: '', existingNodeIds: ['welcome', 'second'] })
    assert.equal(result.valid, false, `${c.name} should be refused as written`)
  }
})

test('the PROD corpus now: each case saves, or is refused with what to do in one short line', async () => {
  const tally = { accepted: 0, taught: 0, acceptedRuns: 0, taughtRuns: 0 }
  for (const c of corpus.cases) {
    const sent = await send(planOf(c))
    if (c.expect === 'accepted') {
      assert.ok(sent.ok && sent.result.status < 300, `${c.name}: ${sent.error?.message ?? ''}`)
      tally.accepted += 1
      tally.acceptedRuns += c.runs
      continue
    }
    assert.ok(!sent.ok, `${c.name} should still be refused`)
    const { error } = sent
    assert.equal(error.code, 'invalid_operation_plan', c.name)
    assert.ok(error.message.includes(c.teaches), `${c.name}: "${error.message}" should say ${c.teaches}`)
    assert.ok(error.message.length <= TEACH_MAX, `${c.name}: ${error.message.length} characters`)
    assert.doesNotMatch(error.message, /\n/, `${c.name}: one line`)
    assert.ok(Array.isArray(error.details?.errors) && error.details.errors.length, `${c.name}: every problem is still in details.errors`)
    // a refusal that names a kind's fields gives the example that passes, whole
    const example = /Example: (\{.*\})$/.exec(error.message)
    if (example) {
      const parsed = JSON.parse(example[1])
      const plan = parsed.operations ? parsed : { message: 'Example', operations: [parsed] }
      assert.deepEqual(validatePlan(plan, {}).errors, [], `${c.name}: its example passes`)
      assert.ok(error.details.allowed, `${c.name}: details.allowed lists what the kind takes`)
    }
    tally.taught += 1
    tally.taughtRuns += c.runs
  }
  assert.deepEqual([tally.accepted, tally.taught], [12, 11])
  assert.deepEqual([tally.acceptedRuns, tally.taughtRuns], [41, 36])
})

test('every example a refusal gives is a plan the engine applies', () => {
  const slate = { options: {}, nodes: [], connections: [] }
  const plan = { message: 'Examples', operations: [OPERATION_EXAMPLES.add_nodes, { ...OPERATION_EXAMPLES.add_nodes, ids: ['plan'], x: 400 }] }
  const made = applyPlanToJSON(slate, plan, { requireMatches: true }).slate
  for (const [kind, op] of Object.entries(OPERATION_EXAMPLES)) {
    if (kind === 'add_nodes') continue
    const errors = validatePlan({ message: kind, operations: [op] }, { userMessage: '', existingNodeIds: ['idea', 'plan'] }).errors
    assert.deepEqual(errors, [], kind)
  }
  const joined = applyPlanToJSON(made, { message: 'Join', operations: [OPERATION_EXAMPLES.connect_nodes, OPERATION_EXAMPLES.update_nodes] }, { requireMatches: true })
  assert.ok(joined.report.connected.length === 1 && joined.report.updated.includes('idea'))
})

test('the forms agents reach for are read as the contract words, and what they set lands on the notes', () => {
  const slate = { options: {}, nodes: [], connections: [] }
  const made = applyPlanToJSON(slate, { message: 'Two', operations: [{ kind: 'add_nodes', count: 2, ids: ['a', 'b'], shape: 'rectangle' }] }, { requireMatches: true }).slate
  const read = forgivePlan({
    ops: [
      { kind: 'updateNodes', ids: ['a'], backgroundColor: 'navy', fontColor: 'fde68a', label: 'Alpha' },
      { kind: 'connect_node', from: 'a', to: ['b'], style: { color: '#334155', text: 'next' } },
      { type: 'update_note', id: 'b', changes: { style: { fill: '#dcfce7' }, textAlign: 'center' } },
    ],
  })
  assert.deepEqual(read.problems, [])
  assert.deepEqual(read.plan.operations, [
    { kind: 'update_nodes', target: { ids: ['a'] }, changes: { backgroundColor: 'navy', foregroundColor: '#fde68a', text: 'Alpha' } },
    { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] }, style: { lineColor: '#334155', label: 'next' } },
    { kind: 'update_nodes', target: { ids: ['b'] }, changes: { backgroundColor: '#dcfce7', textXAlign: 'middle' } },
  ])
  assert.equal(typeof read.plan.message, 'string')
  const applied = applyPlanToJSON(made, read.plan, { requireMatches: true }).slate
  const a = applied.nodes.find((node) => node.options.id === 'a').options
  assert.deepEqual([a.backgroundColor, a.foregroundColor, a.text], ['navy', '#fde68a', 'Alpha'])
})

test('a list of notes is one operation per note; add_note in the singular adds one', () => {
  const read = forgivePlan({ message: 'Add', operations: [
    { kind: 'add_nodes', shape: 'ellipse', style: { backgroundColor: '#fff' }, nodes: [{ id: 'p', text: 'P', x: 0, y: 0, color: 'red' }, { id: 'q', text: 'Q', x: 200, y: 0 }] },
    { kind: 'add_note', text: 'R', position: { x: 400, y: 0 } },
  ] })
  assert.deepEqual(read.problems, [])
  assert.deepEqual(read.plan.operations, [
    { kind: 'add_nodes', shape: 'ellipse', style: { backgroundColor: '#fff', foregroundColor: 'red' }, text: 'P', x: 0, y: 0, ids: ['p'], count: 1 },
    { kind: 'add_nodes', shape: 'ellipse', style: { backgroundColor: '#fff' }, text: 'Q', x: 200, y: 0, ids: ['q'], count: 1 },
    { kind: 'add_nodes', text: 'R', x: 400, y: 0, count: 1, shape: 'rectangle' },
  ])
  assert.deepEqual(validatePlan(read.plan, {}).errors, [])
})

test('anything with two meanings is refused with the one fix, never guessed', () => {
  const twice = forgivePlan({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { color: 'red', foregroundColor: 'blue' } }] })
  assert.deepEqual(twice.problems, ['Operation 1 sets foregroundColor twice (color and foregroundColor). Give foregroundColor once.'])
  const named = forgivePlan({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: ['a'] }, ids: ['b'] }] })
  assert.match(named.problems[0], /^Operation 1 names its notes twice/)
  const items = forgivePlan({ message: 'x', operations: [{ kind: 'add_nodes', nodes: ['a', 'b'] }] })
  assert.match(items.problems[0], /^Operation 1 nodes must be a list of note objects/)
  const stray = forgivePlan({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, nodes: [{ id: 'a', text: 'A' }] }] })
  assert.match(stray.problems[0], /beside nodes/)
  // the same value twice is one meaning
  assert.deepEqual(forgivePlan({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { color: 'red', foregroundColor: 'red' } }] }).problems, [])
  // no count and no ids: how many is not said (the engine's normalizePlan leaves it too)
  assert.equal(forgivePlan({ message: 'x', operations: [{ kind: 'add_nodes', shape: 'rectangle', text: 'A' }] }).plan.operations[0].count, undefined)
  // duplicate_nodes' and tidy_ink's ids name the notes they make, so an id beside them is not their target
  assert.equal(forgivePlan({ message: 'x', operations: [{ kind: 'duplicate_nodes', id: 'a' }] }).plan.operations[0].target, undefined)
  // a word for a kind that names none, or two, is left for the check
  for (const word of ['move_nodes', 'add_line', 'make', '']) assert.equal(kindOf(word), null, word)
})

test('a refused two-meaning form reaches the caller as a 400 with the fix and an example', async () => {
  const sent = await send({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { fontColor: '#000', foregroundColor: '#fff' } }] })
  assert.equal(sent.error?.code, 'invalid_operation_plan')
  assert.match(sent.error.message, /^Operation 1 sets foregroundColor twice \(fontColor and foregroundColor\)\. Give foregroundColor once\. update_nodes takes target, changes\. Example: \{/)
})

test('plans already in the contract words, and workshop or component plans, pass through untouched', () => {
  const canonical = { message: 'x', operations: [OPERATION_EXAMPLES.update_nodes] }
  assert.equal(forgivePlan(canonical).plan, canonical)
  assert.deepEqual(forgivePlan(canonical).changes, [])
  const workshop = { operations: [{ kind: 'workshop_edits', expectedRevision: 3, edits: [] }] }
  assert.equal(forgivePlan(workshop).plan, workshop)
  const component = { message: 'Add', operations: [{ kind: 'add_component', id: 'retro' }] }
  assert.equal(forgivePlan(component).plan, component)
})

test('the revision and the person\'s words written inside the plan are read as the edit\'s', async () => {
  const w = makeExecWorld()
  try {
    const revision = w.slate('demo').revision ?? 0
    const ok = await w.registry.run(token, 'slates.applyOperations', { shareId: 'demo', mode: 'preview', plan: { expectedRevision: revision, message: 'x', operations: [OPERATION_EXAMPLES.update_nodes].map((op) => ({ ...op, target: { ids: ['welcome'] } })) } })
    assert.ok(ok.status < 300)
    await assert.rejects(
      w.registry.run(token, 'slates.applyOperations', { shareId: 'demo', mode: 'preview', expectedRevision: revision, plan: { expectedRevision: revision + 5, message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { text: 'A' } }] } }),
      (error) => error.code === 'invalid_request' && /Send expectedRevision once/.test(error.message),
    )
  } finally {
    w.close?.()
  }
})

test('a note named by its words gets its real id in the refusal', () => {
  const taught = teachPlanError(
    { details: { errors: ['Operation 1 references notes that are not in the slate.'] } },
    { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['welcome!'] }, changes: { text: 'A' } }] },
    { nodes: [{ options: { id: 'n1', text: 'Welcome!' } }] },
  )
  assert.match(taught.message, /No note has id "welcome!" \(the note whose text is "Welcome!" has id "n1"\)/)
  assert.deepEqual(taught.details.missing, [{ id: 'welcome!', match: 'n1' }])
})

// /mcp/apps is in directory review (ChatGPT) and live in the Claude directory: its tool names and input schemas are
// pinned. A change here needs a directory resubmission first; then update the hash.
const APPS_TOOLS_SHA256 = '6496760d342986875b623ea6f21d5257f93524c54ca61423c978af89bd692262'
test('the /mcp/apps tool names and input schemas are byte-identical to the reviewed listing', () => {
  const tools = renderExecTool(buildClientManifest(createAppRegistry()))
  const apps = directoryTools(tools).map(({ served }) => ({ name: served.name, inputSchema: served.inputSchema }))
  assert.equal(createHash('sha256').update(JSON.stringify(apps)).digest('hex'), APPS_TOOLS_SHA256)
})

// A kind the canvas does not have (add_text, move_nodes), no operations, a null operation or operations that are not a
// list: each was refused bare ("Operation 1 has an unsupported kind.") or, for a non-list, failed as a 500. Each now
// gets one line naming the canvas kinds and a whole plan that passes.
test('a plan with a kind the canvas lacks, or no list of operations, is taught the canvas kinds and a plan that passes', async () => {
  const plans = {
    'unknown kind': { message: 'x', operations: [{ kind: 'add_text', text: 'hi' }] },
    'a verb the canvas lacks': { message: 'x', operations: [{ kind: 'move_nodes', ids: ['welcome'], x: 5, y: 5 }] },
    'no operations': { message: 'x' },
    'a null operation': { message: 'x', operations: [null] },
    'operations as a word': { message: 'x', operations: 'add a note' },
  }
  for (const [name, plan] of Object.entries(plans)) {
    const sent = await send(plan)
    assert.equal(sent.error?.code, 'invalid_operation_plan', `${name}: ${sent.error?.code} ${sent.error?.message}`)
    assert.equal(sent.error.status ?? 400, 400, name)
    assert.ok(sent.error.message.length <= TEACH_MAX && !/\n/.test(sent.error.message), `${name}: one short line`)
    assert.match(sent.error.message, /the canvas kinds are add_nodes, update_nodes/, name)
    const example = JSON.parse(/Example: (\{.*\})$/.exec(sent.error.message)[1])
    assert.deepEqual(validatePlan(example, {}).errors, [], `${name}: its example passes`)
  }
})

test('artwork that repeats its parts too many times: the answer says what to use fewer of, in place of an example', () => {
  const plan = { message: 'Draw', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', text: '' }] }
  for (const why of ['Artwork draws parts too many times.', 'Artwork uses its patterns, masks or clips too many times.']) {
    const { message } = teachPlanError({ details: { errors: [`Operation 1: ${why}`] } }, plan, { nodes: [] })
    assert.ok(message.startsWith(`Operation 1: ${why}`), message)
    assert.ok(message.endsWith('This drawing repeats its parts too many times. Use fewer copies, patterns, masks or clips.'), message)
  }
})
