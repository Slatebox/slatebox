// Only a person deletes a slate for good or empties the trash (owner, 2026-12-21): nothing brings a slate back after that.
// trash.purge and trash.purgeAll answer every token 403 person_required (personOnly, checked in the registry's admit), on
// every surface, whatever its permissions, with or without a confirmation. The person deletes with the Trash page's
// buttons, and the sweep deletes what is 30 days old.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import express from 'express'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { DIRECTORY_TOOLS } from '../web/app/server/mcp/directory.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
}
const ORIGIN = 'https://app.slatebox.test'
const DAY = 86400000
const CONFIRMED = 'cf_' + 'a'.repeat(24)

async function setup(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  let now = Date.UTC(2026, 11, 21)
  const slates = memoryCollection([{ _id: 's1', shareId: 'plan1', userId: 'owner', options: { name: 'Plan' }, nodes: [{ options: { id: 'n1', text: 'keep me' } }] }])
  const rows = memoryCollection()
  const trash = createTrash({ slates, trash: rows, withTransaction: runOnce, now: () => now })
  world.deps.trash = trash
  await trash.put(await slates.findOne({ _id: 's1' }), { by: 'owner' })
  const call = await world.serve(t)
  const app = express()
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest), authenticate: world.authenticate, appOrigin: ORIGIN, version: '1.0',
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const connect = async (token, path) => {
    const client = new Client({ name: 'test', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  const person = principalFromUser({ _id: 'owner' }, API_TOKEN_SCOPES)
  return { world, slates, rows, trash, call, connect, person, later: (ms) => { now += ms } }
}

const CALLS = [
  { tool: 'delete_slate_for_good', args: { shareId: 'plan1' }, code: 'return await slatebox.trash.purge({ shareId: "plan1" })', path: '/api/v1/trash/plan1', action: 'trash.purge', input: { shareId: 'plan1' } },
  { tool: 'empty_trash', args: {}, code: 'return await slatebox.trash.purgeAll({})', path: '/api/v1/trash', action: 'trash.purgeAll', input: {} },
]

/** What a refusal says: the code, and what to do instead. */
function saysWhat(message, where) {
  assert.match(message, /^Only a person can (delete a slate for good|empty the trash), in Slatebox\./, where)
  assert.match(message, /An agent can move a slate to the trash \(delete_slate\).* the person can delete (it|slates) for good on the Trash page\.$/, where)
}

test('no token deletes for good or empties the trash, on any surface, with every permission or few, confirmed or not', async (t) => {
  const w = await setup(t)
  const full = (await w.world.mint([...API_TOKEN_SCOPES])).token
  const narrow = (await w.world.mint(['slates:read', 'slates:write'])).token
  const untouched = async (where) => {
    assert.ok(await w.rows.findOne({ shareId: 'plan1' }), `${where}: still in the trash`)
    assert.equal((await w.rows.findOne({ shareId: 'plan1' })).purgingAt, undefined, where)
  }
  for (const [kind, token] of [['every permission', full], ['no slates:delete', narrow]]) {
    for (const path of ['/mcp', '/mcp?tools=all', '/mcp?tools=off', '/mcp?tools=core']) {
      const client = await w.connect(token, path)
      for (const { tool, args, code } of CALLS) {
        for (const [name, given] of [[tool, args], [tool, { ...args, confirm: CONFIRMED }], ['exec', { intent: 'Delete for good', code }]]) {
          const where = `${kind}, ${path}, ${name === 'exec' ? code : name}`
          const answer = await client.callTool({ name, arguments: given })
          assert.equal(answer.isError, true, where)
          if (given.confirm) continue // a made-up confirmation is refused for itself, or as below: never saved
          assert.equal(answer.structuredContent.status, 'failed', `${where}: refused, never held for confirmation`)
          assert.deepEqual([answer.structuredContent.error.status, answer.structuredContent.error.code], [403, 'person_required'], where)
          saysWhat(answer.structuredContent.error.message, where)
        }
        await untouched(`${kind}, ${path}, ${tool}`)
      }
    }
    // the HTTP API, plain, with a confirmation and a key, and as a script run on the person's machine (the CLI, slatebox-mcp)
    const local = (code) => ({
      'slatebox-exec-id': randomUUID(), 'slatebox-exec-key': randomBytes(16).toString('hex'), 'slatebox-exec-call': '1',
      'slatebox-exec-code-sha256': createHash('sha256').update(code).digest('hex'), 'slatebox-exec-mode': 'save', 'slatebox-exec-intent': 'Clean%20up',
    })
    for (const { path, code } of CALLS) {
      for (const [how, options] of [['plain', {}], ['with a confirmation', { headers: { 'slatebox-confirm': CONFIRMED } }], ['with a key', { key: 'k' + randomBytes(8).toString('hex') }], ['a local script', { headers: local(code) }]]) {
        const where = `${kind}, DELETE ${path}, ${how}`
        const answer = await w.call(path, { method: 'DELETE', token, ...options })
        assert.deepEqual([answer.status, answer.body.error.code], [403, 'person_required'], `${where}: ${JSON.stringify(answer.body)}`)
        saysWhat(answer.body.error.message, where)
        await untouched(where)
      }
    }
  }
  // the restore the person would make still brings it back whole
  await w.world.registry.run(w.person, 'trash.restore', { shareId: 'plan1' })
  assert.equal((await w.slates.findOne({ shareId: 'plan1' })).nodes[0].options.text, 'keep me')
})

test('/mcp/apps: neither tool is served there, by name or in the list', async (t) => {
  const w = await setup(t)
  const names = DIRECTORY_TOOLS.map((tool) => tool.name)
  assert.ok(names.includes('delete_slate'), 'the names are read')
  for (const { tool } of CALLS) assert.ok(!names.includes(tool), tool)
  const client = await w.connect((await w.world.mint([...API_TOKEN_SCOPES])).token, '/mcp/apps')
  for (const { tool, args } of CALLS) assert.equal((await client.callTool({ name: tool, arguments: args })).isError, true, tool)
  assert.ok(await w.rows.findOne({ shareId: 'plan1' }))
})

test('the person deletes for good and empties the trash, and the 30-day sweep runs', async (t) => {
  const w = await setup(t)
  const again = async (n) => {
    await w.slates.insertOne({ _id: `s${n}`, shareId: `plan${n}`, userId: 'owner', options: { name: `Plan ${n}` } })
    await w.trash.put(await w.slates.findOne({ _id: `s${n}` }), { by: 'owner' })
  }
  assert.equal((await w.world.registry.run(w.person, 'trash.purge', { shareId: 'plan1' })).body.purged, true)
  assert.equal(await w.rows.findOne({ shareId: 'plan1' }), null)
  await again(2)
  await again(3)
  assert.equal((await w.world.registry.run(w.person, 'trash.purgeAll', {})).body.purged, 2)
  // a guest empties their own trash too
  const guest = principalFromUser({ _id: 'visitor', isAnonymous: true }, API_TOKEN_SCOPES)
  assert.equal((await w.world.registry.run(guest, 'trash.purgeAll', {})).body.purged, 0)
  await again(4)
  assert.equal(await w.trash.sweep(), 0, 'not yet 30 days')
  w.later(30 * DAY)
  assert.equal(await w.trash.sweep(), 1)
  assert.equal(await w.rows.findOne({ shareId: 'plan4' }), null)
})

test('what is served does not change: both stay in the client, the tools and the API with the same principals', (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  for (const { action, tool } of CALLS) {
    const defined = world.registry.get(action)
    assert.deepEqual(defined.principals, ['person', 'guest', 'agent'], action)
    assert.ok(defined.personOnly, action)
    assert.equal(world.exec.manifest.methods.find((method) => method.id === action).tool.name, tool)
    assert.doesNotMatch(JSON.stringify(world.exec.manifest), /personOnly/)
  }
})
