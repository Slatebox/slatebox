// Every typed MCP tool reaches its own action (posture-1214 coverage P2-2: the tool → action mapping was checked
// only by the pinned generated contract, which a regen accepts). Through the in-process POST /mcp on the exec
// test world (scripts/exec-test-world.mjs), each typed tool is called by name with {} by a token holding every
// scope: the one call it makes must be the action whose definition declares that tool's name (the registry, not
// the typed table), and the answer is that action's own (a refusal of the input, a confirmation, "not on this
// server"), never "unknown tool" and never a 500. The admin toolset's methods are not typed tools: through exec a
// plain member is refused (forbidden) and an administrator is not.
// Then the 12 action ids no test named (coverage P2-2): each runs through /api/v1 (mountHttp) with a fake
// principal and reaches its own service method with the caller and the address's ids; the four that are a
// person's own (Meteor only) have no /api/v1 route and run for a person through the registry.
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import express from 'express'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { ADMIN_TOOLSET, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { isTyped } from './held-tools.mjs'

const { recipeActions } = await import('../enterprise/server/recipes/actions.mjs')
const { linearActions } = await import('../enterprise/server/linear/actions.mjs')
const { vantaActions } = await import('../enterprise/server/vanta/actions.mjs')

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
}
const contract = JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/contract.json', import.meta.url), 'utf8'))
const ALL_SCOPES = contract.scopes
const NO_LIMITS = { perToken: 1e6, perAccount: 1e6, perAddress: 1e6, perAccountOpenWorld: 1e6, windowSeconds: 60 }
// What a call with {} may answer: its own refusal or its own result. A 500, an unknown tool or method, never.
const NEVER = new Set(['internal_error', 'unknown_tool', 'unknown_action', 'unknown_method', 'not_a_method'])

// The services the exec world does not build (server/actions/mount.js wires the real ones). Each records that
// its action reached it, for whom.
function stubServices(world) {
  const reached = []
  const note = (name, answer) => async (...args) => { reached.push([name, args[0]?.userId ?? args[0]]); return answer(...args) }
  Object.assign(world.deps, {
    loadUser: note('loadUser', async (id) => world.users.docs.find((user) => user._id === id) || null),
    aiControlAdmin: async (id) => id === 'admin',
    ai: { view: note('ai.view', () => ({})), check: note('ai.check', () => ({ ok: true })) },
    projects: { list: note('projects.list', () => []) },
    listSlates: note('listSlates', () => []),
    appOrigin: () => 'https://app.slatebox.test',
    trash: { list: note('trash.list', () => ({ slates: [] })) },
    sharedLinks: { mine: note('links.mine', () => []) },
    teamInvitations: { list: note('teamInvitations.list', () => ({ invitations: [] })) },
    teamTransfer: {
      listImports: note('teamTransfer.listImports', () => []),
      startImport: note('teamTransfer.startImport', () => ({ uploadUrl: 'https://uploads.example.test/x', method: 'PUT', expiresAt: new Date(Date.now() + 60_000).toISOString() })),
      getMove: note('teamTransfer.getMove', () => { throw Object.assign(new Error('There is no such move.'), { status: 404, code: 'not_found' }) }),
    },
  })
  return reached
}

async function setup(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 }, rateLimits: NO_LIMITS })
  t.after(() => world.close())
  const reached = stubServices(world)
  const tools = renderExecTool(world.exec.manifest)
  const app = express()
  mountMcp(app, { express, sdk, registry: world.registry, manifest: world.exec.manifest, tools, authenticate: world.authenticate, appOrigin: 'https://app.slatebox.test', version: '1.0' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = new URL(`http://127.0.0.1:${server.address().port}/mcp`)
  const connect = async (userId = 'owner') => {
    const { token } = await world.mint(ALL_SCOPES, userId)
    const client = new Client({ name: 'typed-tools', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  return { world, tools, reached, connect }
}

const answerOf = (result) => {
  const out = result.structuredContent || {}
  return { calls: (out.calls || []).map((c) => [c.method, c.status]), code: out.error?.code ?? null, text: result.content?.[0]?.text ?? '' }
}

test('every typed tool reaches the action that declares it, and answers as that action: never unknown, never a 500', { timeout: 300_000 }, async (t) => {
  const { world, tools, reached, connect } = await setup(t)
  const client = await connect()
  const declares = new Map(world.registry.list().filter((a) => a.tool?.name).map((a) => [a.tool.name, a.id]))
  const typed = tools.typed
  // one typed tool per method but the administrators' (their own toolset), and the pinned contract agrees
  // Restated (3D on by default, 2026-12-25): and but 3D's, which are no typed tool yet (NOT_YET_TYPED)
  const everyone = world.exec.manifest.methods.filter(isTyped)
  assert.deepEqual(typed.map((tool) => tool.name).sort(), everyone.map((m) => m.tool.name).sort())
  assert.ok(typed.length >= 280, `${typed.length} typed tools`)
  const pinned = new Map(contract.actions.filter((a) => a.tool).map((a) => [a.tool.name, a.id]))
  const statuses = {}
  for (const tool of typed) {
    const own = declares.get(tool.name)
    assert.ok(own, `${tool.name}: no action declares this tool`)
    assert.equal(pinned.get(tool.name), own, `${tool.name}: the pinned contract names ${pinned.get(tool.name)}`)
    const { calls, code, text } = answerOf(await client.callTool({ name: tool.name, arguments: {} }))
    assert.doesNotMatch(text, /^unknown_tool: /, tool.name)
    assert.equal(calls.length, 1, `${tool.name}: ${text.slice(0, 200)}`)
    const [method, status] = calls[0]
    assert.equal(method, own, `${tool.name} reached ${method}, not ${own}`)
    assert.notEqual(status, 500, `${tool.name}: ${text.slice(0, 200)}`)
    assert.ok(!NEVER.has(code), `${tool.name}: ${code} ${text.slice(0, 200)}`)
    statuses[status] = (statuses[status] || 0) + 1
    // a refusal of the input is the action's own: invalid_request, with what to send
    if (status === 400) assert.equal(code, 'invalid_request', `${tool.name}: ${text.slice(0, 200)}`)
  }
  // most tools need an input: {} is refused by the action's own input check, before anything runs
  assert.ok(statuses[400] >= 150, JSON.stringify(statuses))
  // the services stubbed here were reached by their own actions, for the caller
  for (const name of ['ai.view', 'ai.check', 'projects.list', 'trash.list', 'teamInvitations.list', 'teamTransfer.listImports', 'teamTransfer.startImport'])
    assert.ok(reached.some(([which, who]) => which === name && who === 'owner'), `${name} was not reached for the caller`)
})

// (the notes box's own field, pageInput in the registry: refused here before the slate or the deck is looked for)
test('a field only the app\'s own page sends is unknown to a tool and to exec: set_speaker_notes with was', async (t) => {
  const { connect } = await setup(t)
  const client = await connect()
  const input = (more) => ({ shareId: 'nowhere', notes: [{ step: 0, text: 'Say hello.', ...more }] })
  const asked = async (more) => [
    answerOf(await client.callTool({ name: 'set_speaker_notes', arguments: input(more) })),
    answerOf(await client.callTool({ name: 'exec', arguments: { intent: 'notes', code: `return await slatebox.presentations.notes.set(${JSON.stringify(input(more))})` } })),
  ]
  for (const field of ['was', 'foo']) for (const { code, text } of await asked({ [field]: 'x' })) {
    assert.equal(code, 'invalid_request', text.slice(0, 200))
    assert.ok(text.includes(`notes[0].${field} is not a field this request accepts.`), text.slice(0, 300))
  }
  for (const { code, text } of await asked({})) assert.notEqual(code, 'invalid_request', text.slice(0, 200))
})

test('a name that is no typed tool is unknown; an admin method is not a typed tool', async (t) => {
  const { world, connect } = await setup(t)
  const client = await connect()
  const admin = world.exec.manifest.methods.filter((m) => m.toolset === ADMIN_TOOLSET)
  assert.ok(admin.length >= 10, `${admin.length} admin methods`)
  for (const name of ['no_such_tool', ...admin.slice(0, 3).map((m) => m.tool.name)]) {
    const { text } = answerOf(await client.callTool({ name, arguments: {} }))
    assert.match(text, /^unknown_tool: /, name)
  }
})

// The administrators' services, recorded: any method of any of them, called by an admin action.
const ADMIN_SERVICES = ['aiBindings', 'aiCatalog', 'aiControl', 'aiControlOps', 'aiControlStore', 'aiControlWriteLimit', 'aiKeys', 'aiPrompts', 'lti', 'oauthClients', 'oauthIntegrations', 'publicCourseCaps']
function recordAdminServices(world) {
  const used = []
  for (const name of ADMIN_SERVICES) {
    if (world.deps[name] && name !== 'aiControlWriteLimit') continue
    world.deps[name] = new Proxy(async () => { used.push(name); return { allowed: true } }, {
      get: (_, method) => (method === 'then' ? undefined : async (...args) => { used.push(`${name}.${String(method)}`); return undefined }),
    })
  }
  return used
}

test('the administrators\' methods, through exec: a plain member is refused before any of their services runs; an administrator gets past', { timeout: 120_000 }, async (t) => {
  const { world, connect } = await setup(t)
  const used = recordAdminServices(world)
  const member = await connect('owner')
  const root = await connect('admin')
  const admin = world.exec.manifest.methods.filter((m) => m.toolset === ADMIN_TOOLSET)
  const reachedByAdmin = new Set()
  for (const m of admin) {
    const code = `return await slatebox.${m.name}({})`
    // A write that widens access is held for the person to agree first; agreeing does not make a member an administrator.
    let raw = await member.callTool({ name: 'exec', arguments: { intent: m.name, code } })
    if (raw.structuredContent?.status === 'confirmation_required') {
      const { confirmation, idempotencyKey } = raw.structuredContent
      raw = await member.callTool({ name: 'exec', arguments: { intent: m.name, code, confirm: confirmation.id, idempotencyKey } })
    }
    const refused = answerOf(raw)
    assert.deepEqual(refused.calls.map(([method]) => method), [m.name], `${m.name}: ${refused.text.slice(0, 200)}`)
    // forbidden; or, for a write whose input is checked first, the input refused: either way before anything runs
    assert.ok(refused.code === 'forbidden' || refused.code === 'invalid_request', `${m.name} as a member: ${refused.text.slice(0, 200)}`)
    assert.deepEqual(used, [], `${m.name} ran an administrator's service for a member`)
    let ran = await root.callTool({ name: 'exec', arguments: { intent: m.name, code } })
    if (ran.structuredContent?.status === 'confirmation_required') {
      const { confirmation, idempotencyKey } = ran.structuredContent
      ran = await root.callTool({ name: 'exec', arguments: { intent: m.name, code, confirm: confirmation.id, idempotencyKey } })
    }
    const passed = answerOf(ran)
    assert.deepEqual(passed.calls.map(([method]) => method), [m.name], `${m.name}: ${passed.text.slice(0, 200)}`)
    assert.notEqual(passed.code, 'forbidden', `${m.name} refused the administrator: ${passed.text.slice(0, 200)}`)
    if (used.length) reachedByAdmin.add(m.name)
    used.length = 0
  }
  // an administrator's call reaches the services (those {} is a valid input for, at least)
  assert.ok(reachedByAdmin.size >= 5, [...reachedByAdmin].join(', '))
  // and a member is refused for every one with an input it accepts: the administrator check itself
  const forbidden = []
  for (const m of admin) {
    let raw = await member.callTool({ name: 'exec', arguments: { intent: m.name, code: `return await slatebox.${m.name}({})` } })
    if (raw.structuredContent?.status === 'confirmation_required') {
      const { confirmation, idempotencyKey } = raw.structuredContent
      raw = await member.callTool({ name: 'exec', arguments: { intent: m.name, code: `return await slatebox.${m.name}({})`, confirm: confirmation.id, idempotencyKey } })
    }
    if (answerOf(raw).code === 'forbidden') forbidden.push(m.name)
  }
  for (const name of reachedByAdmin) assert.ok(forbidden.includes(name), `${name}: the administrator's call ran it, a member's was not forbidden`)
})

// ---------------------------------------------------------------- the 12 action ids, through /api/v1
const refusal = () => Object.assign(new Error('Not here.'), { status: 404, code: 'not_found' })
// A service that records the method each action called and with what, then refuses: the refusal reaching the
// caller with its own code is the action's handler answering.
function recordingService() {
  // placeOf: which team a recipe named by its own id is in, asked before the action itself (scripts/slate-team-rules.test.mjs); none here
  const calls = [], places = []
  const service = new Proxy({}, { get: (_, name) => name === 'placeOf' ? async (_who, input) => { places.push(input); return null }
    : typeof name === 'string' ? async (...args) => { calls.push([name, ...args]); throw refusal() } : undefined })
  return { calls, places, service }
}

async function apiWorld(t, principal) {
  const recipes = recordingService()
  const linear = recordingService()
  const vanta = recordingService()
  const team = []
  // as the real service (server/team-export/transfer.mjs ownMove): a move that is not the caller's is not found
  const deps = { teamTransfer: { getMove: async (userId, importId) => { team.push([userId, importId]); throw refusal() } } }
  const registry = createAppRegistry({
    deps, extraActions: [...recipeActions(() => recipes.service), ...linearActions(() => linear.service), ...vantaActions(() => vanta.service)],
  })
  const app = express()
  mountHttp(app, registry, { express, authenticate: async () => principal })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}/api/v1`
  const send = async (method, path, body) => {
    const response = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' }, ...(body && { body: JSON.stringify(body) }),
    })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  return { registry, send, recipes, linear, vanta, team }
}

const AGENT = { kind: 'agent', userId: 'owner', tokenId: 'token-1', tokenName: 'Agent', scopes: ALL_SCOPES }

test('the 12 action ids no test named: each runs once, through /api/v1 where it has a route, and reaches its own service method', async (t) => {
  const { registry, send, recipes, linear, vanta, team } = await apiWorld(t, AGENT)
  const HOOK = 'hook_abcdefgh12'
  const RUN = 'run_abcdefgh12'
  const INSTANCE = 'inst_abcdefgh12'
  const SHARE = 'shareabc12'
  const NOTE = 'note-1'
  // [action id, the route the contract pins, the request, the service method, its arguments after the principal]
  const routed = [
    ['recipes.catalog', 'GET', '/recipes/catalog', null, 'catalog', []],
    ['recipes.hooks.list', 'GET', '/recipes/hooks', null, 'hooksList', null],
    ['recipes.deliveries', 'GET', `/recipes/hooks/${HOOK}/deliveries`, null, 'deliveriesOf', [HOOK]],
    ['recipes.hooks.rotate', 'POST', `/recipes/hooks/${HOOK}/rotate`, {}, 'hooksRotate', [HOOK]],
    ['recipes.undoRun', 'POST', `/recipe-runs/${RUN}/undo`, {}, 'undoRun', [RUN]],
    ['recipes.makeMine', 'POST', `/slates/${SHARE}/recipe-notes/${NOTE}/mine`, {}, 'makeMine', [SHARE, NOTE]],
    ['recipes.transfer', 'POST', `/recipes/${INSTANCE}/transfer`, {}, 'transfer', [INSTANCE]],
  ]
  for (const [id, method, path, body, serviceMethod, args] of routed) {
    const action = registry.get(id)
    assert.ok(action, id)
    assert.deepEqual([action.mounts.http.method, '/api/v1' + action.mounts.http.path.replace(/\{(\w+)\}/g, (_, k) => ({ hookId: HOOK, runId: RUN, instanceId: INSTANCE, shareId: SHARE, noteId: NOTE })[k])], [method, '/api/v1' + path], id)
    recipes.calls.length = 0
    recipes.places.length = 0
    const answer = await send(method, path, body)
    assert.equal(answer.status, 404, `${id}: ${JSON.stringify(answer.body)}`)
    assert.equal(answer.body?.error?.code ?? answer.body?.code, 'not_found', `${id}: ${JSON.stringify(answer.body)}`)
    assert.equal(recipes.calls.length, 1, `${id} called ${JSON.stringify(recipes.calls.map((c) => c[0]))}`)
    const [name, principal, ...rest] = recipes.calls[0]
    assert.equal(name, serviceMethod, id)
    assert.equal(principal.userId, 'owner', id)
    if (args) assert.deepEqual(rest.slice(0, args.length), args, id)
    // (a read changes nothing, so no team is asked)
    const own = method === 'GET' ? null : path.includes(HOOK) ? { hookId: HOOK } : path.includes(INSTANCE) ? { instanceId: INSTANCE } : null
    assert.deepEqual(recipes.places, own ? [own] : [], `${id}: which team it is in`)
  }
  // recipes.preview takes a recipe and what it runs on in its body: an empty body is the action's own refusal
  recipes.calls.length = 0
  const empty = await send('POST', '/recipes/previews', {})
  assert.equal(empty.status, 400, JSON.stringify(empty.body))
  assert.equal(recipes.calls.length, 0)
  const previewInput = Object.fromEntries((registry.get('recipes.preview').input.required || []).map((key) => [key, sampleFor(registry.get('recipes.preview').input.properties[key])]))
  const previewed = await send('POST', '/recipes/previews', previewInput)
  assert.ok([404, 400].includes(previewed.status), JSON.stringify(previewed.body))
  if (previewed.status === 404) assert.equal(recipes.calls.at(-1)?.[1]?.userId, 'owner')

  // teamMove.get: the app's own action, GET /api/v1/team/moves/{importId}; a move that is not there is not found
  const move = await send('GET', '/team/moves/import1234')
  assert.equal(move.status, 404, JSON.stringify(move.body))
  assert.deepEqual(team, [['owner', 'import1234']])

  // linear.connect, linear.disconnect and vanta.sent are a person's own (Meteor only): no /api/v1 route, and the
  // registry runs them for a person into their own service methods
  for (const id of ['linear.connect', 'linear.disconnect', 'vanta.sent']) {
    const action = registry.get(id)
    assert.ok(action, id)
    assert.equal(action.mounts.http ?? null, null, `${id} must not be an /api/v1 route`)
    assert.deepEqual(action.principals, ['person'], id)
  }
  const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ALL_SCOPES }
  for (const [id, service, method, input] of [
    ['linear.connect', linear, 'connect', {}],
    ['linear.disconnect', linear, 'disconnect', {}],
    ['vanta.sent', vanta, 'sent', { attestationId: 'att_abcdefgh1234' }],
  ]) {
    service.calls.length = 0
    await assert.rejects(registry.run(person, id, inputFor(registry.get(id), input)), (error) => (error.code === 'not_found' && error.status === 404) || assert.fail(`${id}: ${error.code} ${error.message}`))
    assert.deepEqual(service.calls.map(([name, principal]) => [name, principal.userId]), [[method, 'owner']], id)
    // an agent may not run them at all
    await assert.rejects(registry.run(AGENT, id, inputFor(registry.get(id), input)), (error) => error.status === 403 || error.status === 401 || assert.fail(`${id} as an agent: ${error.code}`))
  }
})

// An input the action's schema accepts: the given fields, then a sample for each required field still missing.
function inputFor(action, given) {
  const out = { ...given }
  for (const key of action.input?.required || []) if (out[key] === undefined) out[key] = sampleFor(action.input.properties[key])
  return out
}
function sampleFor(schema = {}) {
  if (schema.enum) return schema.enum[0]
  if (schema.type === 'string' || Array.isArray(schema.type) && schema.type.includes('string')) {
    if (schema.pattern?.includes('att_')) return 'att_abcdefgh1234'
    return schema.pattern ? 'abcdefgh1234'.slice(0, Math.max(schema.minLength || 8, 8)) : 'sample'
  }
  if (schema.type === 'object') return Object.fromEntries((schema.required || []).map((key) => [key, sampleFor(schema.properties?.[key])]))
  if (schema.type === 'array') return []
  if (schema.type === 'boolean') return false
  if (schema.type === 'integer' || schema.type === 'number') return schema.minimum ?? 1
  return 'sample'
}
