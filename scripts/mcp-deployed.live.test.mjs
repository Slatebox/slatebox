// The MCP promise on a deployed build (coverage T2, 2026-12-11): "connect any agent to <origin>/mcp" is proved by calling
// it, not only by the in-process tests. Run by the ship after a deploy, report only (its result is logged, it never
// gates or rolls back a ship):
//
//   SLATEBOX_API_TOKEN=<a staff token, from the ship's credentials loader> \
//   SLATEBOX_MCP_ORIGIN=https://app.slatebox.com node --test scripts/mcp-deployed.live.test.mjs
//
// Without SLATEBOX_API_TOKEN every test is skipped, except in the post-ship suite: there SUITE_PROMISE_ORIGIN names the
// deployed build (it is the origin when SLATEBOX_MCP_ORIGIN is unset), and a missing token is a failure, so the
// promise:mcp line reads FAIL, never a quiet skip. The token goes only into the Authorization header and is never printed
// or written. Nothing here saves anything: import_mermaid runs as a preview, exec only reads, and no call reaches a model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SLATEBOX_DESCRIPTION_SERVER } from '../web/app/imports/api/common/slatebox-description.mjs'

/** The run's origin and skip, from the environment; throws when the post-ship suite asks for a probe it cannot make. */
export function liveGate(env) {
  const token = env.SLATEBOX_API_TOKEN || ''
  const origin = (env.SLATEBOX_MCP_ORIGIN || env.SUITE_PROMISE_ORIGIN || 'https://app.slatebox.com').replace(/\/+$/, '')
  if (!token && env.SUITE_PROMISE_ORIGIN)
    throw new Error(`SUITE_PROMISE_ORIGIN=${env.SUITE_PROMISE_ORIGIN} but no SLATEBOX_API_TOKEN: the deployed /mcp promise was not checked`)
  return { token, origin, skip: token ? false : 'set SLATEBOX_API_TOKEN (a staff token) to probe a deployed /mcp' }
}

const { token, origin, skip } = liveGate(process.env)
const live = { skip }
// Each call answers within this, as a person waiting on an agent would expect.
export const CALL_BUDGET_MS = Number(process.env.SLATEBOX_MCP_BUDGET_MS) || 5000
const generated = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
const CORE = generated.typed.filter((tool) => tool.core).map((tool) => tool.name)

let id = 0
const timings = []

/** One JSON-RPC request to the deployed /mcp (stateless Streamable HTTP): the answer, read from JSON or an event stream. */
export async function rpc(method, params = {}, { query = '', fetchImpl = fetch } = {}) {
  const started = Date.now()
  const response = await fetchImpl(`${origin}/mcp${query}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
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
  // the deployed build lists what this checkout generates (a ship probes the build it just deployed)
  assert.equal(all.body.result.tools.length, generated.typed.length + 2, `?tools=all lists ${all.body.result.tools.length}`)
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

test('report: each call and how long it took', live, () => {
  // one line the ship's log keeps (no token, no content)
  console.log(JSON.stringify({ probe: 'mcp-deployed', origin, calls: timings }))
  assert.ok(timings.length >= 6)
})

test('the post-ship suite cannot skip the deployed /mcp check', () => {
  assert.throws(() => liveGate({ SUITE_PROMISE_ORIGIN: 'https://test.slatebox.com' }), /no SLATEBOX_API_TOKEN/)
  assert.equal(liveGate({ SUITE_PROMISE_ORIGIN: 'https://test.slatebox.com/', SLATEBOX_API_TOKEN: 't' }).origin, 'https://test.slatebox.com')
  assert.equal(liveGate({ SUITE_PROMISE_ORIGIN: 'https://test.slatebox.com', SLATEBOX_MCP_ORIGIN: 'https://x.test', SLATEBOX_API_TOKEN: 't' }).origin, 'https://x.test')
  assert.equal(liveGate({ SUITE_PROMISE_ORIGIN: 'https://test.slatebox.com', SLATEBOX_API_TOKEN: 't' }).skip, false)
  assert.match(liveGate({}).skip, /SLATEBOX_API_TOKEN/)
  assert.equal(liveGate({}).origin, 'https://app.slatebox.com')
})
