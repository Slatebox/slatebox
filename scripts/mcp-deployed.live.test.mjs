// The MCP promise on a deployed build (coverage T2, 2026-12-11): "connect any agent to <origin>/mcp" is proved by calling
// it, not only by the in-process tests. Run by the ship after a deploy, report only (its result is logged, it never
// gates or rolls back a ship):
//
//   SUITE_PROMISE_ORIGIN=https://test.slatebox.com npm run test:mcp-deployed:live        # TEST: needs no key
//   SLATEBOX_API_TOKEN=<a token> SLATEBOX_MCP_ORIGIN=https://app.slatebox.com node --test scripts/mcp-deployed.live.test.mjs
//
// On TEST or an app on this machine the run signs up a disposable person (disposable-account.mjs, @qa.slatebox.invalid),
// makes their token in memory, and deletes the person and their slates at the end, whatever failed. No check needs a
// staff account: each is what any registered person's agent may do. SLATEBOX_API_TOKEN, when given, makes the checks that
// only read; the checks that save always use the disposable person, never the given token's account.
//
// PROD never gets a disposable person. There the reading checks need SLATEBOX_API_TOKEN, and the saving ones are reported
// as skipped, each by name with why. In the post-ship suite (SUITE_PROMISE_ORIGIN set; it is the origin when
// SLATEBOX_MCP_ORIGIN is unset) an origin that can have neither a token nor a disposable person is a failure, so the
// promise:mcp line reads FAIL, never a quiet skip. A token goes only into the Authorization header and is never printed or
// written. No call reaches a model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { disposableAccount, disposableAllowed } from './disposable-account.mjs'
import { HELD_TOOLS } from './held-tools.mjs'
import { SLATEBOX_DESCRIPTION_SERVER } from '../web/app/imports/api/common/slatebox-description.mjs'

/** The run's origin, given token, whether it makes a disposable person, and what it skips; throws when the post-ship suite asks for a probe it cannot make. */
export function liveGate(env) {
  const token = env.SLATEBOX_API_TOKEN || ''
  const origin = (env.SLATEBOX_MCP_ORIGIN || env.SUITE_PROMISE_ORIGIN || 'https://app.slatebox.com').replace(/\/+$/, '')
  const disposable = disposableAllowed(origin)
  if (!token && !disposable && env.SUITE_PROMISE_ORIGIN)
    throw new Error(`SUITE_PROMISE_ORIGIN=${env.SUITE_PROMISE_ORIGIN} but no SLATEBOX_API_TOKEN, and no disposable person is made on ${origin}: the deployed /mcp promise was not checked`)
  return {
    token, origin, disposable,
    skip: token || disposable ? false : `not run: set SLATEBOX_API_TOKEN to probe ${origin}/mcp`,
    skipSaves: disposable ? false : `not run: it saves, so it needs a disposable person, made only on TEST or a local app, not on ${origin}`,
  }
}

const { token: given, origin, disposable, skip, skipSaves } = liveGate(process.env)
const live = { skip }
const saves = { skip: skipSaves }
const person = disposable ? disposableAccount(origin, 'mcp') : null
// the token of the reading checks, and the disposable person's own (the saving checks)
let token = given
let own = null
// A failed run deletes the person too (remove() does nothing once they are gone); a killed one leaves it to their guard.
after(() => person?.remove())

// Each call answers within this, as a person waiting on an agent would expect.
export const CALL_BUDGET_MS = Number(process.env.SLATEBOX_MCP_BUDGET_MS) || 5000
const generated = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
const CORE = generated.typed.filter((tool) => tool.core).map((tool) => tool.name)

let id = 0
const timings = []

/** One JSON-RPC request to the deployed /mcp (stateless Streamable HTTP): the answer, read from JSON or an event stream. */
export async function rpc(method, params = {}, { path = '/mcp', query = '', as = token, fetchImpl = fetch } = {}) {
  assert.ok(as, 'no token: the disposable person was not signed up')
  const started = Date.now()
  const response = await fetchImpl(`${origin}${path}${query}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${as}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method, params }),
    signal: AbortSignal.timeout(CALL_BUDGET_MS * 4),
  })
  const text = await response.text()
  const ms = Date.now() - started
  timings.push({ method: method === 'tools/call' ? `tools/call ${params.name}` : method, ms, status: response.status })
  assert.equal(response.status, 200, `${method}: HTTP ${response.status}`)
  return { body: readAnswer(text), ms }
}

/** A JSON-RPC answer from a JSON body or the last data line of an event stream. */
export function readAnswer(text) {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) return JSON.parse(trimmed)
  const data = trimmed.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).filter(Boolean)
  assert.ok(data.length, 'an answer with no data')
  return JSON.parse(data.at(-1))
}

const within = (ms, what) => assert.ok(ms < CALL_BUDGET_MS, `${what} took ${ms} ms (budget ${CALL_BUDGET_MS} ms)`)
const structured = (result) => result.structuredContent ?? JSON.parse(result.content?.find((part) => part.type === 'text')?.text ?? 'null')

test('a disposable person signs up and makes a token (in memory only)', { skip: person ? false : 'not run: a disposable person is made only on TEST or a local app' }, async () => {
  own = await person.start(['slates:read', 'slates:write', 'slates:share', 'slates:delete'])
  assert.ok(own)
  token ||= own
})

test('initialize: the server names itself with the one description', live, async () => {
  const { body, ms } = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'slatebox-ship-probe', version: '1' } })
  within(ms, 'initialize')
  assert.equal(body.result.serverInfo.name, 'slatebox')
  assert.equal(body.result.serverInfo.description ?? SLATEBOX_DESCRIPTION_SERVER, SLATEBOX_DESCRIPTION_SERVER)
  assert.ok(body.result.capabilities.tools)
  assert.ok(String(body.result.instructions || '').length > 100)
})

test('tools/list: exec, describe and the core tools by default; every typed tool with ?tools=all', live, async () => {
  const core = await rpc('tools/list')
  within(core.ms, 'tools/list')
  const names = core.body.result.tools.map((tool) => tool.name)
  for (const name of ['exec', 'describe', ...CORE]) assert.ok(names.includes(name), `default list lacks ${name}`)
  const all = await rpc('tools/list', {}, { query: '?tools=all' })
  within(all.ms, 'tools/list ?tools=all')
  // Every tool this checkout generates is listed (a ship probes the build it just deployed), and the list is exactly what
  // the server publishes to clients (/api/v1/client.json), but for the tools that wait: published with `held`, in no list,
  // and each written by name in held-tools.mjs. The generated file holds the MIT tools only: a server with the
  // enterprise code lists its tools too, so a count of the generated ones is not the length of the list.
  const listed = all.body.result.tools.map((tool) => tool.name)
  const waits = (tool) => tool.held === true
  assert.deepEqual(generated.typed.filter((tool) => !waits(tool)).map((tool) => tool.name).filter((name) => !listed.includes(name)), [], 'generated tools ?tools=all lacks')
  assert.deepEqual(generated.typed.filter(waits).map((tool) => tool.name).filter((name) => !HELD_TOOLS.includes(name) || listed.includes(name)), [], 'a generated tool that waits is in no list, and is written in held-tools.mjs')
  const published = await (await fetch(`${origin}/api/v1/client.json`, { signal: AbortSignal.timeout(CALL_BUDGET_MS * 4) })).json()
  const named = (tools) => tools.map((tool) => tool.name)
  assert.deepEqual(named(published.typed.filter((tool) => tool.held)).filter((name) => !HELD_TOOLS.includes(name)), [], 'held back, but not written in held-tools.mjs')
  assert.deepEqual([...listed].sort(), ['exec', 'describe', ...named(published.typed.filter((tool) => !tool.held))].sort())
})

test('exec reads with the token\'s rights: one slate from slatebox.slates.list', live, async () => {
  const { body, ms } = await rpc('tools/call', { name: 'exec', arguments: { intent: 'Read one of my slates to check the connection.', code: 'return await slatebox.slates.list({ limit: 1 })', mode: 'preview' } })
  within(ms, 'exec')
  assert.notEqual(body.result.isError, true, JSON.stringify(body.result).slice(0, 300))
  const answer = structured(body.result)
  assert.ok(answer && typeof answer === 'object')
})

test('import_mermaid previews a drawing and saves nothing', live, async () => {
  const { body, ms } = await rpc('tools/call', { name: 'import_mermaid', arguments: { mermaid: 'flowchart LR\n  A[Probe] --> B[Saved nothing]', mode: 'preview' } })
  within(ms, 'import_mermaid preview')
  assert.notEqual(body.result.isError, true, JSON.stringify(body.result).slice(0, 300))
  const answer = structured(body.result)
  const drawn = answer.result ?? answer
  assert.equal(drawn.shareId ?? null, null, 'a preview makes no slate')
  assert.equal(drawn.notes, 2)
})

test('describe answers the index', live, async () => {
  const { body, ms } = await rpc('tools/call', { name: 'describe', arguments: {} })
  within(ms, 'describe')
  assert.notEqual(body.result.isError, true)
  assert.match(JSON.stringify(body.result), /slates/)
})

// The README's loudest claims about agents, each on the disposable person's own slates.
const call = async (name, args, options) => (await rpc('tools/call', { name, arguments: args }, { as: own, ...options })).body.result
const done = async (name, args, options) => {
  const result = await call(name, args, options)
  assert.notEqual(result.isError, true, `${name}: ${JSON.stringify(result.structuredContent?.error ?? result).slice(0, 300)}`)
  assert.equal(result.structuredContent.status, 'completed', `${name}: ${JSON.stringify(result.structuredContent).slice(0, 300)}`)
  return result.structuredContent
}
const drawPlan = async () => (await done('import_mermaid', { mermaid: 'flowchart LR\n  A[Plan] --> B[Build] --> C[Ship]' })).result.shareId
const read = async (shareId) => (await done('get_slate', { shareId })).result

test('no token: 401 that says where to sign in, for /mcp and /mcp/apps', live, async () => {
  for (const path of ['/mcp', '/mcp/apps']) {
    const response = await fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    assert.equal(response.status, 401, path)
    const metadata = response.headers.get('www-authenticate')?.match(/resource_metadata="([^"]+)"/)?.[1]
    assert.ok(metadata?.startsWith(origin), `${path}: ${response.headers.get('www-authenticate')}`)
    const resource = await (await fetch(metadata)).json()
    assert.equal(resource.resource, origin + path)
    assert.ok(resource.authorization_servers?.length, 'a server to sign in at')
  }
})

test('README "What agents can do": every tool in the table is served, and /mcp/apps lists all of them but exec', live, async () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const section = readme.split('\n## What agents can do\n')[1].split('\n## ')[0]
  const table = [...section.matchAll(/^\| `([a-z_]+)` \|/gm)].map((match) => match[1])
  assert.ok(table.length >= 8 && table.includes('exec'), table.join(' '))
  const names = async (options) => (await rpc('tools/list', {}, options)).body.result.tools.map((tool) => tool.name)
  const all = await names({ query: '?tools=all' })
  const directory = await names({ path: '/mcp/apps' })
  assert.deepEqual(table.filter((name) => !all.includes(name)), [])
  assert.deepEqual(table.filter((name) => !directory.includes(name)), ['exec'])
})

test('a drawing saves as a private slate, hands the person its link, and reads back, as Mermaid too', saves, async () => {
  const saved = await done('import_mermaid', { mermaid: 'flowchart LR\n  A[Plan] --> B[Build] --> C[Ship]' })
  const { shareId, url } = saved.result
  assert.equal(url, `${origin}/canvas/${shareId}`)
  assert.deepEqual(saved.forPerson.open, [url])
  const slate = await read(shareId)
  assert.deepEqual(slate.nodes.map((node) => node.text), ['Plan', 'Build', 'Ship'])
  assert.equal(slate.access.visibility, 'private')
  // export_mermaid is not in the default list: it answers by name all the same
  const { mermaid } = (await done('export_mermaid', { shareId })).result
  assert.match(mermaid, /A\["Plan"\][\s\S]*A --> B[\s\S]*B --> C/)
})

test('a preview saves nothing: My slates is as it was', saves, async () => {
  const mine = async () => JSON.stringify((await done('list_slates', { limit: 100 })).result.slates.map((slate) => slate.shareId).sort())
  const before = await mine()
  await done('import_mermaid', { mermaid: 'flowchart LR\n  A[Not] --> B[Saved]', mode: 'preview' })
  await done('exec', { intent: 'Preview a drawing.', code: 'return await slatebox.slates.importMermaid({ mermaid: "flowchart LR\\n  A --> B" })', mode: 'preview' })
  assert.equal(await mine(), before)
})

test('an agent\'s edit lands as a suggestion a person keeps or discards; one that names no revision is refused', saves, async () => {
  const shareId = await drawPlan()
  const plan = { message: 'Added a review step', operations: [{ kind: 'add_nodes', count: 1, text: 'Review', placement: { direction: 'right' } }] }
  const { revision } = await read(shareId)
  const { result } = await done('edit_slate', { shareId, expectedRevision: revision, plan })
  assert.equal(result.outcome, 'suggested')
  assert.equal(result.suggestion.items[0].state, 'pending')
  const slate = await read(shareId)
  assert.deepEqual([slate.revision, slate.nodeCount], [revision, 3], 'nothing is saved before a person keeps it')
  const refused = await call('edit_slate', { shareId, plan })
  assert.equal(refused.isError, true)
  assert.equal(refused.structuredContent.error.code, 'invalid_request')
  assert.equal(refused.structuredContent.error.details.field, 'expectedRevision')
})

test('removing notes, deleting a slate and turning on an invitation are held for confirmation, and nothing changes', saves, async () => {
  const shareId = await drawPlan()
  const { revision } = await read(shareId)
  for (const [name, args, rule] of [
    ['edit_slate', { shareId, expectedRevision: revision, plan: { message: 'Removed Ship', operations: [{ kind: 'delete_nodes', target: { ids: ['C'] } }] } }, 'removes'],
    ['delete_slate', { shareId }, 'removes'],
    ['create_slate_invite', { shareId, role: 'edit' }, 'widens_access'],
  ]) {
    const { structuredContent: held } = await call(name, args)
    assert.equal(held.status, 'confirmation_required', name)
    assert.deepEqual(held.confirmation.reasons.map((reason) => reason.rule), [rule], name)
  }
  const slate = await read(shareId)
  assert.deepEqual([slate.revision, slate.nodeCount, slate.access.visibility, slate.access.linkRole], [revision, 3, 'private', null])
})

// A person makes class sign-in cards and codes, and deletes a student (classes-person-only.test.mjs): refused for who asks,
// before the class is looked for, so no class is made here.
test('class sign-in cards, class codes and deleting a student are a person\'s: a token is refused everywhere', saves, async () => {
  const answers = []
  for (const [name, args, code, method, path] of [
    ['print_sign_in_cards', { classId: 'none' }, 'slatebox.classes.cards({ classId: "none" })', 'POST', '/api/v1/classes/none/cards'],
    ['new_class_code', { classId: 'none' }, 'slatebox.classes.rotateCode({ classId: "none" })', 'POST', '/api/v1/classes/none/code'],
    ['delete_roster_student', { connectionId: 'none', studentId: 'none' }, 'slatebox.rosters.deleteStudent({ connectionId: "none", studentId: "none" })', 'DELETE', '/api/v1/rosters/none/students/none'],
  ]) {
    for (const [tool, given] of [[name, args], ['exec', { intent: 'For the class.', code: `return await ${code}` }]]) {
      const { error } = (await call(tool, given)).structuredContent
      answers.push([`/mcp ${tool} ${name}`, error?.status, error?.code])
    }
    const response = await fetch(origin + path, { method, headers: { authorization: `Bearer ${own}`, 'content-type': 'application/json' }, ...(method === 'POST' && { body: '{}' }) })
    answers.push([`${method} ${path}`, response.status, (await response.json()).error?.code])
  }
  assert.deepEqual(answers.filter(([, status, code]) => status !== 403 || code !== 'person_required'), [])
})

// Only a person deletes for good (trash-person-only.test.mjs). Each call is sent once, without a confirmation.
test('only the person deletes a slate for good or empties the trash: a token with slates:delete is refused everywhere, and the slate can still be restored', saves, async () => {
  const shareId = await drawPlan()
  const held = await call('delete_slate', { shareId })
  assert.equal(held.structuredContent.status, 'confirmation_required')
  await done('delete_slate', { shareId, confirm: held.structuredContent.confirmation.id, idempotencyKey: held.structuredContent.idempotencyKey })
  const inTrash = async () => (await person.call('trash.list', {})).slates.map((slate) => slate.shareId)
  assert.ok((await inTrash()).includes(shareId), 'an agent may still move a slate to the trash')
  const wrong = (where, got) => `${where}: expected 403 person_required, got ${JSON.stringify(got).slice(0, 200)}`
  const refusals = []
  for (const [name, args] of [
    ['delete_slate_for_good', { shareId }],
    ['empty_trash', {}],
    ['exec', { intent: 'Delete one slate for good.', code: `return await slatebox.trash.purge({ shareId: ${JSON.stringify(shareId)} })` }],
    ['exec', { intent: 'Empty the trash.', code: 'return await slatebox.trash.purgeAll({})' }],
  ]) {
    for (const query of name === 'exec' ? [''] : ['', '?tools=all']) {
      const { structuredContent: answer } = await call(name, args, { query })
      refusals.push([`/mcp${query} ${args.code ?? name}`, answer.error?.status, answer.error?.code, answer.error?.message, { status: answer.status, error: answer.error?.code }])
    }
  }
  for (const path of [`/api/v1/trash/${shareId}`, '/api/v1/trash']) {
    const response = await fetch(origin + path, { method: 'DELETE', headers: { authorization: `Bearer ${own}` } })
    const { error } = await response.json()
    refusals.push([`DELETE ${path}`, response.status, error?.code, error?.message, { status: response.status, error: error?.code }])
  }
  // every surface is asked before any is judged, so a failure names all that are open
  const open = refusals.filter(([, status, code]) => status !== 403 || code !== 'person_required')
  assert.deepEqual(open.map(([where, , , , got]) => wrong(where, got)), [])
  for (const [where, , , message] of refusals) assert.match(message, /^Only a person can .*Trash page\.$/, where)
  for (const name of ['delete_slate_for_good', 'empty_trash'])
    assert.equal((await call(name, name === 'empty_trash' ? {} : { shareId }, { path: '/mcp/apps' })).isError, true, `/mcp/apps ${name}`)
  // the person gets it back, whole; then deletes it for good themselves, and empties the trash
  assert.ok((await inTrash()).includes(shareId))
  assert.equal((await person.call('trash.restore', { shareId })).restored, true)
  assert.equal((await read(shareId)).nodeCount, 3)
  const toTrash = async (id) => {
    const { structuredContent: ask } = await call('delete_slate', { shareId: id })
    await done('delete_slate', { shareId: id, confirm: ask.confirmation.id, idempotencyKey: ask.idempotencyKey })
  }
  await toTrash(shareId)
  assert.equal((await person.call('trash.purge', { shareId })).purged, true)
  await toTrash(await drawPlan())
  assert.equal((await person.call('trash.purgeAll', {})).purged, 1)
  assert.deepEqual(await inTrash(), [])
})

test('a comment goes on the note under the person\'s name', saves, async () => {
  const shareId = await drawPlan()
  const { result } = await done('add_comment', { shareId, noteId: 'A', text: 'From the probe' })
  assert.match(result.author, /^Probe/)
  const note = (await read(shareId)).nodes.find((node) => node.id === 'A')
  assert.equal(note.comments.count, 1)
})

test('a token that only reads cannot save', saves, async () => {
  const reader = await person.token(['slates:read'])
  const refused = await call('import_mermaid', { mermaid: 'flowchart LR\n  A --> B' }, { as: reader })
  assert.equal(refused.isError, true)
  assert.equal(refused.structuredContent.error.code, 'insufficient_scope')
})

test('report: each call and how long it took', live, () => {
  // one line the ship's log keeps (no token, no content)
  console.log(JSON.stringify({ probe: 'mcp-deployed', origin, calls: timings }))
  assert.ok(timings.length >= 6)
})

test('the disposable person is deleted, and their token no longer answers', { skip: person ? false : 'not run: no disposable person was made' }, async () => {
  const gone = await person.remove()
  assert.equal(gone?.deleted, true, 'no one was signed up')
  const response = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${own}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
  assert.equal(response.status, 401)
})

test('the post-ship suite cannot skip the deployed /mcp check', () => {
  const TEST = 'https://test.slatebox.com'
  const PROD = 'https://app.slatebox.com'
  // TEST needs no token: a disposable person makes every check run
  for (const env of [{ SUITE_PROMISE_ORIGIN: TEST }, { SUITE_PROMISE_ORIGIN: `${TEST}/`, SLATEBOX_API_TOKEN: 't' }]) {
    const gate = liveGate(env)
    assert.deepEqual([gate.origin, gate.disposable, gate.skip, gate.skipSaves], [TEST, true, false, false])
  }
  // anywhere else, no token is a failure in the suite
  for (const origin of [PROD, 'https://x.test'])
    assert.throws(() => liveGate({ SUITE_PROMISE_ORIGIN: origin }), /no SLATEBOX_API_TOKEN/)
  assert.throws(() => liveGate({ SUITE_PROMISE_ORIGIN: TEST, SLATEBOX_MCP_ORIGIN: PROD }), /no SLATEBOX_API_TOKEN/)
  assert.equal(liveGate({ SUITE_PROMISE_ORIGIN: TEST, SLATEBOX_MCP_ORIGIN: 'https://x.test', SLATEBOX_API_TOKEN: 't' }).origin, 'https://x.test')
  // PROD: reads with a token, never a disposable person; what saves is skipped with the reason
  const prod = liveGate({ SLATEBOX_API_TOKEN: 't' })
  assert.deepEqual([prod.origin, prod.disposable, prod.skip], [PROD, false, false])
  assert.match(prod.skipSaves, /^not run: it saves/)
  assert.match(liveGate({}).skip, /SLATEBOX_API_TOKEN/)
})
