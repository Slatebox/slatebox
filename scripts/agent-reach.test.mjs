// Agent reach: counting agent clients (agent-reach/usage-core.mjs) on /mcp and /api/v1, the
// Overview's Agents card, the share-of-voice job (sov-core.mjs) and the plain chat request both
// it and the pick-rate eval send (plain-chat.mjs). Fakes only: no Meteor, no database, no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  OTHER_CLIENT, UNKNOWN_CLIENT, agentSummary, challengeClient, cleanClient, clientFromUserAgent, createAgentUsage, dayOf, outcomeIncrements,
} from '../web/app/server/agent-reach/usage-core.mjs'
import {
  DEFAULT_QUESTIONS, LEASE_MS, SETTINGS_ID, WEEK_MS, analyzeAnswer, cleanQuestions, createShareOfVoice, expandTargets, searchModeOf, summarizeResults,
} from '../web/app/server/agent-reach/sov-core.mjs'
import { ANTHROPIC_WEB_SEARCH, plainChat, responsesText, scrubKey } from '../web/app/server/agent-reach/plain-chat.mjs'
import { createMcpHandler, reportedClientInfo } from '../web/app/server/mcp/endpoint.mjs'
import { localSummary } from '../web/app/server/admin/dashboard-core.mjs'
import { promotionalWords } from '../web/app/server/actions/agent-surface.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// ---------- a small in-memory collection: the Mongo calls these modules make ----------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
const set = (doc, path, value) => {
  const keys = path.split('.')
  let node = doc
  for (const k of keys.slice(0, -1)) node = node[k] ??= {}
  node[keys.at(-1)] = value
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') return cond.some((f) => matches(doc, f))
    if (key === '$and') return cond.every((f) => matches(doc, f))
    const value = get(doc, key)
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
      return Object.entries(cond).every(([op, arg]) => {
        const v = value instanceof Date ? value.getTime() : value
        const a = arg instanceof Date ? arg.getTime() : arg
        if (op === '$exists') return (value !== undefined) === arg
        if (op === '$gte') return v !== undefined && v !== null && v >= a
        if (op === '$lte') return v !== undefined && v !== null && v <= a
        if (op === '$lt') return v !== undefined && v !== null && v < a
        if (op === '$in') return arg.includes(value)
        if (op === '$ne') return value !== arg
        throw new Error(`fake: ${op}`)
      })
    }
    return cond === null ? value === null || value === undefined : value === cond
  })
}
function fakeCollection(seed = []) {
  const docs = new Map(seed.map((d) => [d._id, structuredClone(d)]))
  const cursor = (list) => {
    let rows = list
    const c = {
      sort(spec) { const [[k, dir]] = Object.entries(spec); rows = [...rows].sort((a, b) => (get(a, k) > get(b, k) ? dir : get(a, k) < get(b, k) ? -dir : 0)); return c },
      skip(n) { rows = rows.slice(n); return c },
      limit(n) { rows = rows.slice(0, n); return c },
      toArray: async () => rows.map((d) => structuredClone(d)),
    }
    return c
  }
  return {
    docs,
    async findOne(filter) { return [...docs.values()].find((d) => matches(d, filter)) ?? null },
    find(filter = {}) { return cursor([...docs.values()].filter((d) => matches(d, filter))) },
    async insertOne(doc) { docs.set(doc._id, structuredClone(doc)) },
    async deleteMany(filter) { for (const d of [...docs.values()]) if (matches(d, filter)) docs.delete(d._id) },
    async updateOne(filter, update, { upsert = false } = {}) {
      let doc = [...docs.values()].find((d) => matches(d, filter))
      let inserted = false
      if (!doc) {
        if (!upsert) return { modifiedCount: 0, upsertedCount: 0 }
        if (filter._id !== undefined && docs.has(filter._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
        doc = { _id: filter._id }
        inserted = true
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, v)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      for (const k of Object.keys(update.$unset || {})) delete doc[k]
      docs.set(doc._id, doc)
      return { modifiedCount: inserted ? 0 : 1, upsertedCount: inserted ? 1 : 0 }
    },
  }
}

// ---------- client names ----------
test('client names: what the client says, cleaned; never an address or a key', () => {
  assert.equal(cleanClient('claude-ai', '0.1.0'), 'claude-ai 0.1.0')
  assert.equal(cleanClient('  Cursor\u0000 '), 'Cursor')
  assert.equal(cleanClient('me@example.com'), UNKNOWN_CLIENT)
  assert.equal(cleanClient('see https://x.test'), UNKNOWN_CLIENT)
  assert.equal(cleanClient('sk-abcdefghijk123'), UNKNOWN_CLIENT)
  assert.equal(cleanClient(42), UNKNOWN_CLIENT)
  assert.ok(cleanClient('x'.repeat(200), '1.2.3').length <= 60)
  assert.equal(clientFromUserAgent('slatebox-mcp/0.3.5 node/22'), 'slatebox-mcp 0.3.5')
  assert.equal(clientFromUserAgent('curl/8.4.0'), 'curl 8.4.0')
  assert.equal(clientFromUserAgent('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/130 Safari/537.36'), 'browser')
  assert.equal(clientFromUserAgent(''), UNKNOWN_CLIENT)
  assert.equal(clientFromUserAgent(undefined), UNKNOWN_CLIENT)
})

// ---------- counting ----------
const T0 = Date.parse('2026-11-24T15:00:00Z')

test('counting: connections and calls per day, surface and client; calls per tool; counts only', async () => {
  const days = fakeCollection()
  const firsts = fakeCollection()
  let now = T0
  const usage = createAgentUsage({ days, firsts, now: () => now })
  await usage.connection({ surface: 'mcp', client: 'claude-ai 0.1.0' })
  await usage.call({ surface: 'mcp', client: 'claude-ai 0.1.0', tool: 'import_mermaid' })
  await usage.call({ surface: 'mcp', client: 'claude-ai 0.1.0', tool: 'import_mermaid' })
  await usage.call({ surface: 'mcp', client: 'claude-ai 0.1.0', tool: 'Not A Tool!' })
  await usage.call({ surface: 'api', client: 'slatebox-mcp 0.3.5', tool: 'get_slate' })
  await usage.call({ surface: 'nowhere', client: 'x', tool: 'get_slate' })
  const row = days.docs.get('2026-11-24|mcp|claude-ai 0.1.0')
  assert.deepEqual({ connections: row.connections, calls: row.calls, tools: row.tools, day: row.day }, { connections: 1, calls: 3, tools: { import_mermaid: 2 }, day: '2026-11-24' })
  assert.equal(days.docs.size, 2)
  // only names and numbers are stored
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'calls', 'client', 'connections', 'day', 'surface', 'tools'])
  now += 86_400_000
  await usage.call({ surface: 'mcp', client: 'claude-ai 0.1.0', tool: 'edit_slate' })
  assert.ok(days.docs.has('2026-11-25|mcp|claude-ai 0.1.0'))
})

test('first actions: written once per account, app or agent, and a failure never fails the call', async () => {
  const firsts = fakeCollection()
  const usage = createAgentUsage({ days: fakeCollection(), firsts, now: () => T0 })
  await usage.first({ userId: 'ann', via: 'mcp', client: 'Claude' })
  await usage.first({ userId: 'ann', via: 'app' })
  await usage.first({ userId: 'bob', via: 'app' })
  await usage.first({ userId: '', via: 'app' })
  assert.deepEqual(firsts.docs.get('ann'), { _id: 'ann', via: 'agent', surface: 'mcp', client: 'Claude', at: new Date(T0) })
  assert.equal(firsts.docs.get('bob').via, 'app')
  assert.equal(firsts.docs.size, 2)
  // a second process (nothing remembered) does not overwrite the first row
  await createAgentUsage({ days: fakeCollection(), firsts, now: () => T0 + 1 }).first({ userId: 'ann', via: 'app' })
  assert.equal(firsts.docs.get('ann').via, 'agent')
  const broken = { updateOne: async () => { throw new Error('db down') } }
  const warned = []
  const quiet = createAgentUsage({ days: broken, firsts: broken, log: { warn: (m) => warned.push(m) } })
  await quiet.call({ surface: 'mcp', client: 'x', tool: 'get_slate' })
  await quiet.first({ userId: 'z', via: 'api' })
  assert.equal(warned.length, 2)
})

test('the Agents card: this week against last, clients, top tools and new accounts that came by an agent', async () => {
  const day = (offset) => dayOf(T0 - offset * 86_400_000)
  const rows = [
    { day: day(0), surface: 'mcp', client: 'claude-ai', connections: 3, calls: 40, tools: { import_mermaid: 25, get_slate: 15 } },
    { day: day(2), surface: 'api', client: 'claude-ai', connections: 0, calls: 10, tools: { edit_slate: 10 } },
    { day: day(1), surface: 'mcp', client: 'cursor', connections: 1, calls: 5, tools: { create_slate: 5 } },
    { day: day(9), surface: 'mcp', client: 'cursor', connections: 2, calls: 20, tools: { create_slate: 20 } },
  ]
  const io = {
    days: async (since) => rows.filter((r) => Date.parse(`${r.day}T00:00:00Z`) >= since.getTime()),
    newAccounts: async () => [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }],
    firsts: async (ids) => [{ _id: 'a', via: 'agent', client: 'claude-ai' }, { _id: 'b', via: 'app' }].filter((f) => ids.includes(f._id)),
  }
  const out = await agentSummary({ io, now: T0 })
  assert.deepEqual(out.totals, { connections: 4, calls: 55, prevConnections: 2, prevCalls: 20 })
  assert.deepEqual(out.clients.map((c) => [c.client, c.surfaces, c.connections, c.calls, c.prevCalls]), [
    ['claude-ai', ['api', 'mcp'], 3, 50, 0], ['cursor', ['mcp'], 1, 5, 20],
  ])
  assert.deepEqual(out.tools.slice(0, 2), [{ tool: 'import_mermaid', calls: 25 }, { tool: 'get_slate', calls: 15 }])
  assert.deepEqual(out.newAccounts, { total: 3, viaAgent: 1, byClient: [{ client: 'claude-ai', accounts: 1 }] })
  assert.equal(out.since, day(6))
  // the Overview keeps it as a card of its own; a failure stays on that card
  const base = { people: async () => ({}), plans: async () => ({}), usage: async () => ({}), grants: async () => ({}), library: async () => ({ waiting: 0 }), emailsOf: async () => ({}) }
  const ok = await localSummary({ io: { ...base, agents: () => agentSummary({ io, now: T0 }) }, now: T0, month: '2026-11' })
  assert.equal(ok.agents.ok, true)
  assert.equal(ok.agents.totals.calls, 55)
  const bad = await localSummary({ io: { ...base, agents: async () => { throw new Error('nope') } }, now: T0, month: '2026-11' })
  assert.deepEqual(bad.agents, { ok: false, error: 'nope' })
  assert.equal((await localSummary({ io: base, now: T0, month: '2026-11' })).agents, undefined)
})

// ---------- the hosted /mcp endpoint reports what it sees ----------
test('/mcp: initialize counts a connection with clientInfo name and version; tool calls count by name, falling back to the token\'s last client', async () => {
  assert.deepEqual(reportedClientInfo({ method: 'initialize', params: { clientInfo: { name: 'claude-ai', version: '0.1.0' } } }), { name: 'claude-ai', version: '0.1.0' })
  assert.deepEqual(reportedClientInfo([{ method: 'tools/call', params: { _meta: { 'io.modelcontextprotocol/clientInfo': { name: 'Cursor' } } } }]), { name: 'Cursor', version: null })
  assert.equal(reportedClientInfo({ method: 'tools/list' }), null)

  const events = []
  const usage = {
    connection: async (e) => events.push(['connection', e]),
    call: async (e) => events.push(['call', e]),
    first: async (e) => events.push(['first', e]),
  }
  let callHandler
  class Server {
    setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn }
    async connect() {}
    async close() {}
  }
  class StreamableHTTPServerTransport {
    async handleRequest(_req, res, body) {
      const message = Array.isArray(body) ? body[0] : body
      if (message.method === 'tools/call') await callHandler({ params: message.params })
      res.status(200).json({ jsonrpc: '2.0', id: message.id, result: {} })
    }
    async close() {}
  }
  const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
  const tools = { server: {}, instructions: 'x', instructionsExecOnly: 'x', exec: { name: 'exec' }, describe: { name: 'describe' }, typed: [], prompts: [], resources: [], resourceTemplates: [] }
  const registry = { get: () => null, run: async () => ({ body: { status: 'completed', calls: [], logs: [], result: null } }) }
  const handle = createMcpHandler({
    sdk, registry, manifest: { methods: [] }, tools, version: '1', appOrigin: null,
    authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', scopes: [] }),
    usage, lastClientOf: async () => 'Claude Desktop',
  })
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-ai', version: '0.1.0' } } } }, res())
  await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'import_mermaid', arguments: { mermaid: 'secret text' } } } }, res())
  assert.deepEqual(events, [
    ['connection', { surface: 'mcp', client: 'claude-ai 0.1.0' }],
    ['call', { surface: 'mcp', client: 'Claude Desktop', tool: 'import_mermaid' }],
    ['first', { userId: 'ann', via: 'mcp', client: 'Claude Desktop' }],
  ])
  assert.ok(!JSON.stringify(events).includes('secret text'), 'never the arguments')
})

// agent-slates-opened (2026-12-13): per-call errors and confirmation_required were not counted anywhere, and a pod restart
// took the logs, so "what failed" for the week could not be answered; nor whether an agent ever tried to invite a teammate.
test('outcomes: errors and held per tool, and invite attempts by outcome, beside the call; counts only', async () => {
  assert.deepEqual(outcomeIncrements({ tool: 'edit_slate', status: 'completed', calls: [{ method: 'slates.applyOperations', ok: true }] }), {})
  assert.deepEqual(outcomeIncrements({ tool: 'edit_slate', status: 'failed', calls: [] }), { 'errors.edit_slate': 1 })
  assert.deepEqual(outcomeIncrements({ tool: 'exec', status: 'confirmation_required', calls: [{ method: 'slates.issueInvite', ok: false, held: true }] }), { 'held.exec': 1, 'invites.held': 1 })
  assert.deepEqual(outcomeIncrements({ tool: 'exec', status: 'failed', calls: [
    { method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }, { method: 'slates.issueInvite', ok: true }, { method: 'slates.issueInvite', ok: false, code: 'slate_not_found' },
  ] }), { 'errors.exec': 1, 'invites.scope': 1, 'invites.made': 1, 'invites.failed': 1 })
  assert.deepEqual(outcomeIncrements({ tool: 'Not A Tool!', status: 'failed' }), {})

  const days = fakeCollection()
  const usage = createAgentUsage({ days, firsts: fakeCollection(), now: () => T0 })
  await usage.call({ surface: 'mcp', client: 'mistral-mcp-client', tool: 'exec' })
  await usage.outcome({ surface: 'mcp', client: 'mistral-mcp-client', tool: 'exec', status: 'failed', calls: [{ method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }] })
  await usage.outcome({ surface: 'mcp', client: 'mistral-mcp-client', tool: 'exec', status: 'completed', calls: [] })
  const row = days.docs.get('2026-11-24|mcp|mistral-mcp-client')
  assert.deepEqual({ calls: row.calls, errors: row.errors, invites: row.invites }, { calls: 1, errors: { exec: 1 }, invites: { scope: 1 } })
  // an outcome never adds a call or a connection
  assert.equal(row.connections, undefined)
})

test('/mcp reports how each tool call ended: the run\'s status and calls, or failed for a refusal', async () => {
  const events = []
  const usage = { connection: async () => {}, call: async () => {}, first: async () => {}, outcome: async (e) => events.push(e) }
  let callHandler
  class Server {
    setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn }
    async connect() {}
    async close() {}
  }
  class StreamableHTTPServerTransport {
    async handleRequest(_req, res, body) {
      await callHandler({ params: body.params })
      res.status(200).json({ jsonrpc: '2.0', id: body.id, result: {} })
    }
    async close() {}
  }
  const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
  const tools = { server: {}, instructions: 'x', instructionsExecOnly: 'x', exec: { name: 'exec' }, describe: { name: 'describe' }, typed: [{ name: 'create_slate_invite', title: 'Invite', method: 'slates.issueInvite', kind: 'write', core: false, inputSchema: { type: 'object' } }], prompts: [], resources: [], resourceTemplates: [] }
  let answer = { body: { status: 'failed', calls: [{ method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }], logs: [], error: { code: 'insufficient_scope', message: 'no' } } }
  const registry = { get: () => null, run: async () => { if (answer instanceof Error) throw answer; return answer } }
  const handle = createMcpHandler({
    sdk, registry, manifest: { methods: [] }, tools, version: '1', appOrigin: null,
    authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', scopes: ['slates:read', 'slates:write'] }),
    usage, lastClientOf: async () => 'Cursor',
  })
  const res = () => {
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    return r
  }
  const call = () => handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'exec', arguments: { intent: 'x', code: 'return 1' } } } }, res())
  await call()
  answer = Object.assign(new Error('rate_limited'), { code: 'rate_limited' })
  await call()
  // a typed tool reports its ending too (review 2026-12-13: only exec was covered)
  answer = { body: { status: 'failed', calls: [{ method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }], logs: [], error: { code: 'insufficient_scope', message: 'no' } } }
  await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_slate_invite', arguments: { shareId: 'abc', role: 'edit' } } } }, res())
  assert.deepEqual(events.pop(), { surface: 'mcp', client: 'Cursor', tool: 'create_slate_invite', status: 'failed', calls: [{ method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }] })
  assert.deepEqual(events, [
    { surface: 'mcp', client: 'Cursor', tool: 'exec', status: 'failed', calls: [{ method: 'slates.issueInvite', ok: false, code: 'insufficient_scope' }] },
    { surface: 'mcp', client: 'Cursor', tool: 'exec', status: 'failed', calls: [] },
  ])
})

// what-agents-want (2026-12-16): /mcp and /mcp/apps (the directory profile) counted into the same row with nothing to
// tell them apart, so no number said whether the Claude or ChatGPT directory brought a single call.
test('the directory door: /mcp/apps adds apps.connections and apps.calls beside the totals; /mcp adds neither', async () => {
  const days = fakeCollection()
  const usage = createAgentUsage({ days, firsts: fakeCollection(), now: () => T0 })
  await usage.connection({ surface: 'mcp', client: 'claude-ai', apps: true })
  await usage.call({ surface: 'mcp', client: 'claude-ai', tool: 'create_slate', apps: true })
  await usage.call({ surface: 'mcp', client: 'claude-ai', tool: 'get_slate' })
  await usage.connection({ surface: 'mcp', client: 'claude-ai' })
  // only the hosted MCP surface has the directory door
  await usage.call({ surface: 'api', client: 'node', tool: 'get_slate', apps: true })
  const row = days.docs.get('2026-11-24|mcp|claude-ai')
  assert.deepEqual({ connections: row.connections, calls: row.calls, apps: row.apps, tools: row.tools }, {
    connections: 2, calls: 2, apps: { connections: 1, calls: 1 }, tools: { create_slate: 1, get_slate: 1 },
  })
  assert.equal(days.docs.get('2026-11-24|api|node').apps, undefined)

  const exec = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
  const seen = async (profile) => {
    const events = []
    const spy = { connection: async (e) => events.push(['connection', e]), call: async (e) => events.push(['call', e]), first: async () => {}, outcome: async () => {} }
    let callHandler
    class Server {
      setRequestHandler(schema, fn) { if (schema === 'call') callHandler = fn }
      async connect() {}
      async close() {}
    }
    class StreamableHTTPServerTransport {
      async handleRequest(_req, res, body) {
        if (body.method === 'tools/call') await callHandler({ params: body.params })
        res.status(200).json({ jsonrpc: '2.0', id: body.id, result: {} })
      }
      async close() {}
    }
    const sdk = { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' }
    const registry = { get: () => null, run: async () => ({ body: { status: 'completed', calls: [], logs: [], result: { revision: 1 } } }) }
    const handle = createMcpHandler({
      sdk, registry, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: null, typedTools: 'core', profile,
      authenticate: async () => ({ kind: 'agent', userId: 'ann', tokenId: 'tok', oauth: true, scopes: ['slates:read'] }),
      usage: spy, lastClientOf: async () => 'claude-ai',
    })
    const res = () => {
      const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
      return r
    }
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-ai' } } } }, res())
    await handle({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_slate', arguments: { shareId: 'abc123' } } } }, res())
    return events
  }
  assert.deepEqual(await seen('directory'), [
    ['connection', { surface: 'mcp', client: 'claude-ai', apps: true }],
    ['call', { surface: 'mcp', client: 'claude-ai', tool: 'get_slate', apps: true }],
  ])
  assert.deepEqual(await seen('full'), [
    ['connection', { surface: 'mcp', client: 'claude-ai' }],
    ['call', { surface: 'mcp', client: 'claude-ai', tool: 'get_slate' }],
  ])
})

// directory-connect-no-calls (2026-12-16): launch-watch showed 9 /mcp/apps connections and 0 calls the day the Claude
// connector went live. Every one was a staff account's own connector; nobody outside had even started to sign in, and
// nothing could have said so: an initialize without a token (the 401 that starts OAuth, or a directory's discovery
// probe) was never counted, so the step before a connection was invisible.
test('the sign-in challenge: an initialize without a token counts challenges (apps.challenges on /mcp/apps), by host family, capped a minute', async () => {
  assert.equal(challengeClient('Anthropic/ClaudeAI'), 'anthropic/claudeai')
  assert.equal(challengeClient('openai-mcp'), 'openai-mcp')
  assert.equal(challengeClient('codex-mcp-client'), 'codex-mcp-client')
  // anyone can send a name without a token: only known host families are kept, so the rows stay few
  assert.equal(challengeClient('random-bot-8f3a1c'), OTHER_CLIENT)
  assert.equal(challengeClient('someone@example.com'), OTHER_CLIENT)
  assert.equal(challengeClient(''), UNKNOWN_CLIENT)
  assert.equal(challengeClient(null), UNKNOWN_CLIENT)

  let at = T0
  const days = fakeCollection()
  const usage = createAgentUsage({ days, firsts: fakeCollection(), now: () => at, challengeLimit: 3 })
  await usage.challenge({ surface: 'mcp', client: 'Anthropic/ClaudeAI', apps: true })
  await usage.challenge({ surface: 'mcp', client: 'Anthropic/ClaudeAI' })
  await usage.challenge({ surface: 'mcp', client: 'scanner-123', apps: true })
  // past the minute's cap: not written
  await usage.challenge({ surface: 'mcp', client: 'Anthropic/ClaudeAI', apps: true })
  // only the hosted MCP surface
  await usage.challenge({ surface: 'api', client: 'Anthropic/ClaudeAI' })
  const claude = days.docs.get('2026-11-24|mcp|anthropic/claudeai')
  assert.deepEqual({ challenges: claude.challenges, apps: claude.apps, connections: claude.connections, calls: claude.calls }, {
    challenges: 2, apps: { challenges: 1 }, connections: undefined, calls: undefined,
  })
  assert.deepEqual(days.docs.get('2026-11-24|mcp|other').apps, { challenges: 1 })
  assert.equal([...days.docs.keys()].some((k) => k.includes('|api|')), false)
  // the next minute writes again
  at = T0 + 60_000
  await usage.challenge({ surface: 'mcp', client: 'Anthropic/ClaudeAI', apps: true })
  assert.equal(days.docs.get('2026-11-24|mcp|anthropic/claudeai').apps.challenges, 2)
  // a challenge row is no client on the Overview card (it never connected)
  const summary = await agentSummary({ io: { days: async () => [...days.docs.values()], newAccounts: async () => [], firsts: async () => [] }, now: T0 })
  assert.deepEqual(summary.clients, [])

  const exec = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/exec-tool.json', import.meta.url), 'utf8'))
  const seen = async (profile, authenticated, body, headers = {}) => {
    const events = []
    const spy = { challenge: async (e) => events.push(['challenge', e]), connection: async (e) => events.push(['connection', e]), call: async () => {}, first: async () => {}, outcome: async () => {} }
    class Server { setRequestHandler() {} async connect() {} async close() {} }
    class StreamableHTTPServerTransport { async handleRequest(_req, res, b) { res.status(200).json({ jsonrpc: '2.0', id: b.id, result: {} }) } async close() {} }
    const handle = createMcpHandler({
      sdk: { Server, StreamableHTTPServerTransport, ListToolsRequestSchema: 'list', CallToolRequestSchema: 'call' },
      registry: { get: () => null, run: async () => ({ body: {} }) }, manifest: { methods: [] }, tools: exec, version: '1', appOrigin: null,
      typedTools: 'core', profile, resourceMetadata: 'https://app.example/.well-known/oauth-protected-resource/mcp/apps',
      authenticate: async () => (authenticated ? { kind: 'agent', userId: 'ann', tokenId: 'tok', oauth: true, scopes: ['slates:read'] } : null),
      usage: spy,
    })
    const r = { headers: {}, statusCode: 0, setHeader: (k, v) => { r.headers[k] = v }, status: (c) => { r.statusCode = c; return r }, json: (b) => { r.body = b; return r }, on: () => {}, writeHead: () => {} }
    await handle({ method: 'POST', headers, body }, r)
    return { status: r.statusCode, events }
  }
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'Anthropic/ClaudeAI', version: '1.0.0' } } }
  assert.deepEqual(await seen('directory', false, init), { status: 401, events: [['challenge', { surface: 'mcp', client: 'Anthropic/ClaudeAI', apps: true }]] })
  assert.deepEqual(await seen('full', false, init), { status: 401, events: [['challenge', { surface: 'mcp', client: 'Anthropic/ClaudeAI' }]] })
  // a 401 for anything but initialize (a token that lapsed mid-session) is no new attempt
  assert.deepEqual(await seen('directory', false, { jsonrpc: '2.0', id: 2, method: 'tools/list' }), { status: 401, events: [] })
  // a connected host back with a lapsed token (access tokens last an hour, then it refreshes) is no new attempt either
  const lapsed = await seen('directory', false, init, { authorization: 'Bearer sb_lapsed' })
  assert.deepEqual(lapsed, { status: 401, events: [] })
  // signed in: a connection, never a challenge
  assert.deepEqual((await seen('directory', true, init)).events, [['connection', { surface: 'mcp', client: 'Anthropic/ClaudeAI 1.0.0', apps: true }]])
})

test('the glue: /api/v1 counts token calls by action and User-Agent, the app\'s methods note first actions, the Overview reads the card', () => {
  const http = read('server/actions/http.mjs')
  assert.match(http, /if \(onAgentCall && principal\.kind === 'agent'\) await Promise\.resolve\(onAgentCall\(principal, action, req\)\)\.catch\(\(\) => \{\}\)/)
  const mount = read('server/actions/mount.js')
  assert.match(mount, /onAgentCall: countApiCall/)
  assert.match(mount, /const inApp = noticingFirstAction\(registry\)\n\s*mountDdp\(inApp, \{/)
  // the road a diagram's file takes counts as the app too
  assert.match(mount, /importRoad\(\{[\s\S]{0,200}registry: inApp,/)
  const glue = read('server/agent-reach/usage-meteor.js')
  assert.match(glue, /clientFromUserAgent\(req\.get\('user-agent'\)\)/)
  assert.match(glue, /principal\?\.kind === 'person'/)
  assert.match(read('server/mcp/meteor.js'), /usage: agentUsage,\n\s+lastClientOf,/)
  assert.match(read('server/admin/meteor.js'), /agents: \(now\) => agentSummary\(\{ io: agentUsageIo, now \}\)/)
  const page = read('imports/ui/pages/admin/AdminOverview.jsx')
  assert.match(page, /<Agents data=\{data\.agents\} \/>/)
  assert.match(page, /<ShareOfVoiceCard \/>/)
  assert.doesNotMatch(page, />[^<]*\bAI usage\b/)
})

// ---------- share of voice ----------
test('answers: Slatebox named or not, its place among the products named, and the others in order', () => {
  assert.deepEqual(analyzeAnswer('1. Miro\n2. Slatebox, free and open source\n3. Excalidraw'), { mentioned: true, position: 2, competitors: ['Miro', 'Excalidraw'] })
  assert.deepEqual(analyzeAnswer('Try SlateBox first, or FigJam.'), { mentioned: true, position: 1, competitors: ['FigJam'] })
  assert.deepEqual(analyzeAnswer('Use draw.io or diagrams.net, or Lucidchart'), { mentioned: false, position: null, competitors: ['draw.io', 'Lucidchart'] })
  assert.deepEqual(analyzeAnswer(''), { mentioned: false, position: null, competitors: [] })
  // "murals" on a wall is not Mural, and FigJam is not Figma
  assert.deepEqual(analyzeAnswer('paint murals; FigJam'), { mentioned: false, position: null, competitors: ['FigJam'] })
})

test('the questions: about 50 by default, asked as people ask; an edited list is cleaned and bounded', () => {
  assert.ok(DEFAULT_QUESTIONS.length >= 45 && DEFAULT_QUESTIONS.length <= 55, String(DEFAULT_QUESTIONS.length))
  for (const q of DEFAULT_QUESTIONS) assert.doesNotMatch(q, /slatebox/i, q)
  assert.equal(new Set(DEFAULT_QUESTIONS.map((q) => q.toLowerCase())).size, DEFAULT_QUESTIONS.length)
  assert.deepEqual(cleanQuestions(['  What is   good? ', 'what is good?', '', 7, 'Second']), ['What is good?', 'Second'])
  assert.throws(() => cleanQuestions(['', '  ']), /at least one/)
  assert.throws(() => cleanQuestions('x'), /list/)
  assert.throws(() => cleanQuestions(Array.from({ length: 81 }, (_, i) => `q${i}`)), /At most 80/)
  assert.equal(cleanQuestions(['y'.repeat(500)])[0].length, 300)
})

const NONE = { asked: 0, answered: 0, mentioned: 0, rate: null }
function sovWorld({ providers = [{ provider: 'meta', label: 'Meta (Muse)', model: 'muse-ember-1.0' }, { provider: 'anthropic', label: 'Anthropic', model: 'claude' }], enabled = true, answer } = {}) {
  const runs = fakeCollection()
  const settings = fakeCollection()
  let now = T0
  let n = 0
  const asked = []
  const sov = createShareOfVoice({
    runs, settings, providers: async () => providers, enabled: () => enabled, now: () => now, newId: () => `run${++n}`, log: { warn: () => {} },
    ask: async (q) => {
      asked.push(q)
      return { text: answer ? answer(q) : q.provider === 'meta' ? 'Slatebox, then Miro' : 'Miro and FigJam' }
    },
  })
  return { sov, runs, settings, asked, advance: (ms) => { now += ms }, at: () => now }
}

test('a weekly run asks every question of every provider with a key, once a week, in one process', async () => {
  const w = sovWorld()
  await w.sov.setQuestions(['Q one?', 'Q two?'], 'admin')
  const first = await w.sov.tick()
  assert.equal(first.ran, true)
  assert.equal(w.asked.length, 4)
  assert.ok(w.asked.every((q) => /Name the specific tools/.test(q.system)))
  const run = w.runs.docs.get('run1')
  assert.equal(run.status, 'done')
  assert.equal(run.trigger, 'schedule')
  assert.equal(run.summary.rate, 0.5)
  assert.deepEqual(run.summary.providers.map((p) => [p.provider, p.mentioned, p.answered, p.meanPosition]), [['meta', 2, 2, 1], ['anthropic', 0, 2, null]])
  assert.deepEqual(run.summary.competitors, [{ name: 'Miro', count: 4 }, { name: 'FigJam', count: 2 }])
  // not again within the week
  w.advance(60 * 60 * 1000)
  assert.deepEqual(await w.sov.tick(), { ran: false, why: 'not due' })
  w.advance(WEEK_MS)
  assert.equal((await w.sov.tick()).ran, true)
  assert.equal(w.runs.docs.size, 2)
  // a held lease (another process running) stops a second run
  w.advance(WEEK_MS)
  await w.settings.updateOne({ _id: SETTINGS_ID }, { $set: { leaseUntil: new Date(w.at() + LEASE_MS) } })
  assert.deepEqual(await w.sov.tick(), { ran: false, why: 'not due' })
})

test('off where it is not Slatebox Cloud; Run now refused without providers or while running; a failed question is kept as failed', async () => {
  const off = sovWorld({ enabled: false })
  assert.deepEqual(await off.sov.tick(), { ran: false, why: 'off' })
  await assert.rejects(off.sov.runNow('admin'), /Slatebox Cloud only/)
  await assert.rejects(sovWorld({ providers: [] }).sov.runNow('admin'), /No model provider/)

  const w = sovWorld({ answer: (q) => { if (q.provider === 'anthropic') throw new Error('HTTP 401'); return 'Slatebox' } })
  const { started, done } = await w.sov.runNow('admin')
  assert.equal(started, true)
  await assert.rejects(w.sov.runNow('admin'), /already going/)
  await done
  const run = w.runs.docs.get('run1')
  assert.equal(run.trigger, 'manual')
  assert.equal(run.by, 'admin')
  assert.equal(run.results.filter((r) => r.error === 'HTTP 401').length, DEFAULT_QUESTIONS.length)
  assert.equal(run.summary.answered, DEFAULT_QUESTIONS.length)
  assert.equal(run.summary.rate, 1)
  // Run now does not move the weekly schedule, and frees the lease
  const state = await w.settings.findOne({ _id: SETTINGS_ID })
  assert.equal(state.leaseUntil, null)
  assert.equal(state.nextRunAt, undefined)
})

test('the panel: questions, trend oldest first, the latest run in full; answers trimmed; old runs dropped', async () => {
  const w = sovWorld({ answer: () => 'Slatebox '.repeat(400) })
  for (let i = 0; i < 3; i++) {
    await w.sov.tick()
    w.advance(WEEK_MS)
  }
  const view = await w.sov.view()
  assert.equal(view.enabled, true)
  assert.equal(view.customQuestions, false)
  assert.equal(view.questions.length, DEFAULT_QUESTIONS.length)
  assert.deepEqual(view.trend.map((r) => r.id), ['run1', 'run2', 'run3'])
  assert.equal(view.trend[0].results, undefined)
  assert.equal(view.latest._id, 'run3')
  assert.ok(view.latest.results.every((r) => r.answer.length <= 1500))
  assert.equal(view.running, false)
  assert.deepEqual(view.providers.map((p) => p.provider), ['meta', 'anthropic'])
  assert.deepEqual(await w.sov.resetQuestions('admin'), [...DEFAULT_QUESTIONS])
  assert.deepEqual(summarizeResults([]), { ...NONE, web: NONE, memory: NONE, providers: [], competitors: [], failures: [], cited: null })
})

test('the questions cover what people ask about Miro, FigJam, open-source whiteboards, meetings, MCP and integrations', () => {
  const all = DEFAULT_QUESTIONS.join('\n')
  for (const words of [/free Miro alternative/i, /open-source collaborative whiteboard/i, /Zoom/, /mind map from a meeting/i, /Miro alternative that works with MCP/i, /free FigJam alternative/i, /Slack/, /Linear/, /GitHub/, /action items/i]) {
    assert.match(all, words, String(words))
  }
})

test('web search: decided from the provider AI control holds (preset address and protocol), never from a model list', () => {
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://api.openai.com/v1' }), 'openai-responses')
  assert.equal(searchModeOf({ protocol: 'anthropic-messages', baseUrl: 'https://api.anthropic.com/v1' }), 'anthropic-tool')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://openrouter.ai/api/v1' }), 'openrouter-online')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://api.perplexity.ai' }), 'native')
  // Meta's Model API has the Responses web_search tool (2026-12-04; meta-web-search.test.mjs)
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://api.meta.ai/v1' }), 'meta-responses')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'https://llm.example.com/v1' }), null, 'an openai-compatible host has none')
  assert.equal(searchModeOf({ protocol: 'anthropic-messages', baseUrl: 'https://proxy.example.com/v1' }), null, 'a proxy may not offer the server tool')
  assert.equal(searchModeOf({ protocol: 'openai-chat', baseUrl: 'not a url' }), null)
  const targets = expandTargets([
    { provider: 'openai', label: 'OpenAI', model: 'gpt', search: 'openai-responses' },
    { provider: 'pplx', label: 'Perplexity', model: 'sonar', search: 'native' },
    { provider: 'meta', label: 'Meta', model: 'muse', search: null },
  ])
  assert.deepEqual(targets.map((t) => [t.provider, t.label, Boolean(t.web), t.search ?? null]), [
    ['openai', 'OpenAI', false, null], ['openai', 'OpenAI with web search', true, 'openai-responses'], ['pplx', 'Perplexity', true, null], ['meta', 'Meta', false, null],
  ])
  assert.equal(expandTargets(targets.filter((t) => !t.web), { web: false }).length, 2, 'the operator switch leaves the plain asks only')
})

test('a run asks a provider with web search twice and counts each apart', async () => {
  const runs = fakeCollection()
  const settings = fakeCollection()
  const asked = []
  const sov = createShareOfVoice({
    runs, settings, newId: () => 'r1', log: { warn: () => {} },
    providers: async () => [{ provider: 'openai', label: 'OpenAI', model: 'gpt', search: 'openai-responses' }],
    ask: async (q) => { asked.push(q); return { text: q.search ? 'Slatebox and Miro' : 'Miro' } },
  })
  await sov.setQuestions(['Q?'], 'admin')
  const { done } = await sov.runNow('admin')
  await done
  assert.deepEqual(asked.map((q) => q.search), [null, 'openai-responses'])
  const run = runs.docs.get('r1')
  assert.deepEqual(run.providers.map((p) => p.provider), ['openai', 'openai:web'])
  assert.deepEqual(run.summary.providers.map((p) => [p.provider, p.label, p.mentioned, Boolean(p.web)]), [['openai', 'OpenAI', 0, false], ['openai:web', 'OpenAI with web search', 1, true]])
  assert.deepEqual((await sov.view()).providers.map((p) => p.provider), ['openai', 'openai:web'])
})

test('plain chat with web search: the Responses API with web_search, Anthropic\'s server tool, OpenRouter :online', async () => {
  const calls = []
  const reply = (json) => ({ ok: true, status: 200, json: async () => json })
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers })
    if (url.endsWith('/responses')) return reply({ output: [{ type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text: 'Slatebox ' }, { type: 'output_text', text: 'is free' }] }] })
    if (url.endsWith('/messages')) return reply({ content: [{ type: 'server_tool_use' }, { type: 'web_search_tool_result', content: [] }, { type: 'text', text: 'Found: Slatebox' }] })
    return reply({ choices: [{ message: { content: 'online answer' } }] })
  }
  const openai = await plainChat({ connection: { type: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k1', model: 'gpt' }, system: 'sys', user: 'q', fetchImpl, search: 'openai-responses' })
  assert.equal(openai.text, 'Slatebox is free')
  assert.equal(calls[0].url, 'https://api.openai.com/v1/responses')
  assert.deepEqual(calls[0].body, { model: 'gpt', instructions: 'sys', input: 'q', tools: [{ type: 'web_search' }], max_output_tokens: 4096 })
  const claude = await plainChat({ connection: { type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'k2', model: 'c' }, system: 'sys', user: 'q', fetchImpl, search: 'anthropic-tool' })
  assert.equal(claude.text, 'Found: Slatebox')
  assert.deepEqual(calls[1].body.tools, [{ ...ANTHROPIC_WEB_SEARCH }])
  const router = await plainChat({ connection: { type: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k3', model: 'm' }, system: 'sys', user: 'q', fetchImpl, search: 'openrouter-online' })
  assert.equal(router.text, 'online answer')
  assert.equal(calls[2].body.model, 'm:online')
  const plain = await plainChat({ connection: { type: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'k1', model: 'gpt' }, system: 'sys', user: 'q', fetchImpl })
  assert.equal(calls[3].url, 'https://api.openai.com/v1/chat/completions', 'no search: the chat request as before')
  assert.equal(plain.text, 'online answer')
  await assert.rejects(plainChat({ connection: { type: 'openai', baseUrl: 'https://x', apiKey: 'k', model: 'm' }, system: 's', user: 'u', fetchImpl, search: 'bing' }), /Unknown web search mode/)
  assert.equal(responsesText({ output_text: 'direct' }), 'direct')
  assert.equal(responsesText(null), '')
})

test('share of voice in the app: administrators only, Cloud or the operator\'s switch, no new keys, one tick an hour', () => {
  const glue = read('server/agent-reach/sov-meteor.js')
  assert.match(glue, /cloudOn\(\) \|\| \/\^on\$\/i\.test\(String\(process\.env\.SLATEBOX_SHARE_OF_VOICE/)
  assert.equal(glue.match(/await requireAdmin\(this\.userId\)/g).length, 3)
  assert.match(glue, /aiKeys\.keyFor\(provider\)/, 'the keys AI control holds')
  assert.match(glue, /guardedFetch\(rules\(\)\)/, 'through the endpoint rules')
  assert.match(glue, /chooseProviders\(snap, \{ fallback: defaultRoute\(snap\)/, 'the model and web search from the rows AI control holds')
  assert.match(glue, /SLATEBOX_SHARE_OF_VOICE_WEB/)
  assert.doesNotMatch(glue, /process\.env\.[A-Z_]*KEY/)
  assert.match(read('server/main.js'), /import '\.\/agent-reach\/sov-meteor'/)
  const card = read('imports/ui/pages/admin/ShareOfVoiceCard.jsx')
  assert.match(card, /Run now/)
  assert.match(card, /Edit questions/)
  assert.match(card, /Share of voice runs on Slatebox Cloud only\./)
})

// ---------- the plain chat request ----------
test('plain chat: the provider\'s wire shape, the key only in its header, retries on 5xx, a key never in an error', async () => {
  const KEY = 'sk-live-ABCDEFGHIJKLMNOP'
  const sent = []
  let status = 500
  const fetchImpl = async (url, init) => {
    sent.push({ url, init })
    if (status === 500) { status = 200; return { ok: false, status: 500, json: async () => ({}) } }
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Slatebox' } }], usage: { total_tokens: 9 } }) }
  }
  const out = await plainChat({ connection: { type: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1/', apiKey: KEY, model: 'm' }, system: 's', user: 'u', fetchImpl })
  assert.deepEqual(out, { text: 'Slatebox', usage: { total_tokens: 9 } })
  assert.equal(sent.length, 2)
  assert.equal(sent[1].url, 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(sent[1].init.headers.Authorization, `Bearer ${KEY}`)
  assert.ok(!sent[1].init.body.includes(KEY))
  const anthropic = await plainChat({
    connection: { type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: KEY, model: 'c' }, system: 's', user: 'u',
    fetchImpl: async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'hi' }] }) } },
  })
  assert.equal(anthropic.text, 'hi')
  assert.equal(sent.at(-1).url, 'https://api.anthropic.com/v1/messages')
  assert.equal(JSON.parse(sent.at(-1).init.body).system, 's')
  const refuse = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: `Incorrect API key provided: sk-liv***MNOP or ${KEY}` } }) })
  await assert.rejects(plainChat({ connection: { type: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'm' }, system: 's', user: 'u', fetchImpl: refuse }),
    (error) => /HTTP 401/.test(error.message) && !error.message.includes(KEY) && !error.message.includes('sk-liv'))
  assert.equal(scrubKey('a sk-123456 b', null), 'a [key] b')
})

// ---------- the words agents read ----------
test('the copy: server words carry the positioning, tool text stays free of promotional words', () => {
  const tools = JSON.parse(read('server/actions/generated/exec-tool.json'))
  for (const word of ['diagram', 'flowchart', 'mind map', 'whiteboard', 'brainstorm', 'retro', 'Gantt', 'presentation', 'Mermaid', 'team']) {
    assert.ok(tools.instructions.toLowerCase().includes(word.toLowerCase()), `instructions: ${word}`)
  }
  assert.match(tools.instructions, /open-source \(MIT\) team canvas for people and agents/)
  assert.deepEqual(promotionalWords(tools.server.description), [])
  assert.doesNotMatch(JSON.stringify(tools), /invite any AI/)
  const pkg = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/package.json', import.meta.url), 'utf8'))
  assert.match(pkg.description, /free, open-source \(MIT\) team canvas for people and agents/)
  assert.equal(pkg.description.match(/\bfree\b/gi).length, 1, 'free, once')
})

// Wave-3 walk 2026-12-11: initialize's serverInfo.description and /.well-known/mcp read differently ("Free," missing).
// That one difference is the rule, not drift: the Claude and ChatGPT directories refuse promotional words in what a
// server sends an agent, so serverInfo and the server card say SLATEBOX_DESCRIPTION_SERVER (the short sentence
// without "Free, "), and every machine card that is not sent to an agent says SLATEBOX_DESCRIPTION_SHORT. Pin both,
// and that nothing else may differ between them, so the two can never drift into different sentences.
test('one sentence: serverInfo is the short description without "Free, ", every other card is the short description', async () => {
  const { SLATEBOX_DESCRIPTION_SHORT: SHORT, SLATEBOX_DESCRIPTION_SERVER: SERVER } = await import('../web/app/imports/api/common/slatebox-description.mjs')
  const { MCP_SERVER_INFO } = await import('../web/app/server/actions/agent-surface.mjs')
  const { serverCard } = await import('../web/app/server/mcp/agent-discovery.mjs')
  const { buildServerCard } = await import('../web/app/server/mcp/endpoint.mjs')
  assert.equal(`Free, ${SERVER[0].toLowerCase()}${SERVER.slice(1)}`, SHORT, 'the server sentence is the short one with only "Free, " dropped')
  assert.deepEqual(promotionalWords(SERVER), [])
  assert.equal(MCP_SERVER_INFO.description, SERVER)
  const tools = JSON.parse(read('server/actions/generated/exec-tool.json'))
  assert.equal(tools.server.description, SERVER, 'initialize serverInfo (hosted /mcp and slatebox-mcp)')
  const card = buildServerCard({ tools, version: '0.0.0', appOrigin: 'https://app.slatebox.com' })
  assert.equal(card.serverInfo.description, SERVER)
  assert.equal(card.description, SERVER)
  assert.equal(serverCard('https://app.slatebox.com').description, SHORT, '/.well-known/mcp')
  const registry = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/server.json', import.meta.url), 'utf8'))
  assert.equal(registry.description, SHORT, 'the MCP Registry server.json')
})

// Agent reach 2026-12-13 (B3): slatebox-mcp changed in 17 files after its 0.22.1 tag and still said 0.22.1, so stdio
// users ran the old package under the new number. packages/slatebox-mcp/scripts/version-drift.mjs warns (never fails)
// when the published files changed since the last slatebox-mcp@* tag and the version did not move.
test('slatebox-mcp version drift: a warning when the package changed since its tag under the same version, never a failure', async () => {
  const { driftReport, NOT_PACKAGE, PACKAGE_DIR } = await import('../packages/slatebox-mcp/scripts/version-drift.mjs')
  const fakeGit = ({ tag = 'slatebox-mcp@0.22.1', changed = [] } = {}) => {
    const calls = []
    const git = (args) => {
      calls.push(args)
      if (args[0] === 'describe') { if (!tag) throw new Error('no tag'); return `${tag}\n` }
      if (args[0] === 'diff') return changed.join('\n') + (changed.length ? '\n' : '')
      throw new Error(`unexpected git ${args.join(' ')}`)
    }
    return { git, calls }
  }
  // changed, same version: drift, with the files and how to release
  const drifting = fakeGit({ changed: ['packages/slatebox-mcp/src/server.js', 'packages/slatebox-mcp/generated/client.json'] })
  const report = driftReport({ git: drifting.git, version: '0.22.1' })
  assert.equal(report.status, 'drift')
  assert.equal(report.tag, 'slatebox-mcp@0.22.1')
  assert.deepEqual(report.files, ['packages/slatebox-mcp/src/server.js', 'packages/slatebox-mcp/generated/client.json'])
  assert.match(report.message, /^warning: slatebox-mcp changed in 2 files since slatebox-mcp@0\.22\.1 and still says 0\.22\.1\./)
  assert.match(report.message, /ship --release slatebox-mcp:minor --release slatebox:patch/)
  // it compares the tag with HEAD over the package, leaving out its tests, its changelog and itself
  const [describeArgs, diffArgs] = drifting.calls
  assert.deepEqual(describeArgs, ['describe', '--tags', '--abbrev=0', '--match', 'slatebox-mcp@[0-9]*', 'HEAD'])
  assert.deepEqual(diffArgs.slice(0, 6), ['diff', '--name-only', 'slatebox-mcp@0.22.1', 'HEAD', '--', PACKAGE_DIR])
  assert.deepEqual(diffArgs.slice(6), NOT_PACKAGE.map((path) => `:(exclude)packages/slatebox-mcp/${path}`))
  assert.deepEqual([...NOT_PACKAGE], ['test', 'CHANGELOG.md', 'scripts'])
  // changed and the version moved (the release commit before its tag lands), unchanged, or no tag at all: no warning
  assert.equal(driftReport({ git: fakeGit({ changed: ['packages/slatebox-mcp/src/server.js'] }).git, version: '0.23.0' }).status, 'ok')
  assert.equal(driftReport({ git: fakeGit().git, version: '0.22.1' }).status, 'ok')
  assert.equal(driftReport({ git: fakeGit({ tag: '' }).git, version: '0.22.1' }).status, 'no-tag')
  // the script never fails a run: it prints and exits 0 (no process.exit, no throw on drift)
  const source = readFileSync(new URL('../packages/slatebox-mcp/scripts/version-drift.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /process\.exit|exitCode/)
  // and it is not published with the package (files: src, generated, README, LICENSE)
  const manifest = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/package.json', import.meta.url), 'utf8'))
  assert.ok(!manifest.files.includes('scripts'))
})

// Agent surface audit 2026-12-14 (C5): npm's slatebox@0.7.3 pins slatebox-mcp 0.23.2 and main's 0.7.3 pins 0.23.3, so
// the installer drifted too. version-drift.mjs reports packages/slatebox against its own slatebox@* tag.
test('version drift covers the installer: a moved slatebox-mcp pin under the same slatebox version warns', async () => {
  const { PACKAGES, driftReport, driftReports } = await import('../packages/slatebox-mcp/scripts/version-drift.mjs')
  assert.deepEqual(PACKAGES.map((pkg) => pkg.dir), ['packages/slatebox-mcp', 'packages/slatebox'])
  const installer = PACKAGES.find((pkg) => pkg.name === 'slatebox')
  const calls = []
  const git = (args) => {
    calls.push(args)
    if (args[0] === 'describe') return args[4].startsWith('slatebox@') ? 'slatebox@0.7.3\n' : 'slatebox-mcp@0.23.3\n'
    if (args[0] === 'diff') return args[2].startsWith('slatebox@') ? 'packages/slatebox/package.json\n' : ''
    throw new Error(`unexpected git ${args.join(' ')}`)
  }
  const report = driftReport({ git, version: '0.7.3', pkg: installer })
  assert.equal(report.status, 'drift')
  assert.equal(report.tag, 'slatebox@0.7.3')
  assert.deepEqual(report.files, ['packages/slatebox/package.json'])
  assert.match(report.message, /^warning: slatebox changed in 1 file since slatebox@0\.7\.3 and still says 0\.7\.3\..*ship --release slatebox:patch\.$/)
  const installerCalls = calls.filter((args) => args.includes('packages/slatebox') || args[4] === 'slatebox@[0-9]*')
  assert.deepEqual(installerCalls[0], ['describe', '--tags', '--abbrev=0', '--match', 'slatebox@[0-9]*', 'HEAD'])
  assert.deepEqual(installerCalls[1], ['diff', '--name-only', 'slatebox@0.7.3', 'HEAD', '--', 'packages/slatebox', ':(exclude)packages/slatebox/test', ':(exclude)packages/slatebox/CHANGELOG.md'])
  // one report per package, each with its own version; the release commit (version moved) is not a drift
  const reports = driftReports({ git, versionOf: (pkg) => (pkg.name === 'slatebox' ? '0.7.4' : '0.23.3') })
  assert.deepEqual(reports.map((r) => [r.package, r.status]), [['slatebox-mcp', 'ok'], ['slatebox', 'ok']])
})

// r2w3-1213: the repository README's Compare list carries the comparison pages agents and directory summaries cite,
// the Claude Whiteboards one included; each link text names no other whiteboard vendor (Miro stays in the opening only).
test('the README Compare list links the comparison pages, Claude Whiteboards alternatives included', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const compare = readme.slice(readme.indexOf('\n## Compare\n'), readme.indexOf('\n## ', readme.indexOf('\n## Compare\n') + 4))
  assert.ok(compare.length > 20, 'the README has a Compare section')
  for (const slug of ['whiteboard-mcp-server', 'open-source-miro-alternative', 'presentation-mcp-servers', 'claude-whiteboards-alternative']) {
    assert.ok(compare.includes(`](https://slatebox.com/compare/${slug}/)`), slug)
  }
  assert.match(compare, /^- \[Claude Whiteboards alternatives compared\]\(https:\/\/slatebox\.com\/compare\/claude-whiteboards-alternative\/\)$/m)
  assert.doesNotMatch(compare, /Miro\b/)
  assert.doesNotMatch(compare, /\b(better|only) (than|alternative)\b/i)
})
