// A held tool (scripts/held-tools.mjs): the method is on every surface and no served list moves. Tried with throwaway
// actions, a read and a write, on the open source and the Cloud registries, and end to end over /mcp.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/held-tools.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { enterpriseActions, fullRegistry } from './advertised-surface.mjs'
import { HELD_TOOLS } from './held-tools.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { defineAction } = await import('../web/app/server/actions/registry.mjs')
const { buildOpenApi } = await import('../web/app/server/actions/openapi.mjs')
const { buildClientManifest, describeClient, instructionsFor, listedTools, renderDeclarations, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { directoryTools } = await import('../web/app/server/mcp/directory.mjs')
const { mountMcp } = await import('../web/app/server/mcp/endpoint.mjs')
const { listedTyped } = await import('../packages/slatebox-mcp/src/server.js')

const action = (id, kind, extra = {}) => defineAction({
  id, title: `Try ${id}`, description: `Tries ${id}.`, toolset: 'exports', kind, scope: `slates:${kind}`, principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: kind === 'read' ? 'GET' : 'POST', path: `/${id.replace('.', '/')}` } },
  ...(kind === 'write' && { idempotency: 'optional', changesNoSlate: true, audit: null }),
  input: { type: 'object', properties: { size: { type: 'string', maxLength: 20 } }, additionalProperties: false },
  output: { type: 'object', properties: { made: { type: 'string' } } },
  tool: { name: id.replace('.', '_'), title: `Try ${id}`, description: 'Try it.' },
  words: 'zeppelin',
  handler: async (_principal, input) => ({ made: input.size ?? 'none' }),
  ...extra,
})
const held = () => [action('heldtry.look', 'read', { heldTool: true }), action('heldtry.make', 'write', { heldTool: true })]
const EDITIONS = { 'open source': () => [], Cloud: () => enterpriseActions('cloud') }
const surfaces = (extraActions) => {
  const registry = createAppRegistry({ extraActions })
  const manifest = buildClientManifest(registry)
  return { registry, manifest, tools: renderExecTool(manifest) }
}
const lists = ({ tools }) => JSON.stringify([
  ...['core', 'all', 'off'].map((typed) => [listedTools(tools, { typed }), instructionsFor(tools, typed)]),
  directoryTools(tools).map(({ served }) => served),
])

test('the tools that wait are the written ones, by name', () => {
  const waiting = renderExecTool(buildClientManifest(fullRegistry('cloud'))).typed.filter((tool) => tool.held).map((tool) => tool.name)
  assert.deepEqual(waiting.sort(), [...HELD_TOOLS].sort(), 'scripts/held-tools.mjs names every action with heldTool: true, and only those')
})

for (const [edition, extra] of Object.entries(EDITIONS))
  test(`a held method is on every surface and moves no list: ${edition}`, () => {
    const before = surfaces(extra())
    const after = surfaces([...extra(), ...held()])
    assert.equal(lists(after), lists(before), '/mcp, ?tools=all, ?tools=off and /mcp/apps are byte for byte the same')
    for (const id of ['heldtry.look', 'heldtry.make']) {
      assert.ok(after.manifest.methods.some((method) => method.name === id), 'exec and the served client')
      assert.equal(describeClient(after.manifest, { methods: [id] }).methods.length, 1)
      assert.match(renderDeclarations(after.manifest), /namespace slatebox\.heldtry|heldtry/)
      const tool = after.tools.typed.find((one) => one.method === id)
      assert.equal(tool.held, true, 'its typed tool is built')
      assert.equal(listedTools(after.tools, { typed: 'all', held: true }).some((one) => one.name === tool.name), true, 'and listed once the wait is over')
      assert.ok(listedTools(after.tools, { typed: 'all', held: true }).every((one) => !Object.hasOwn(one, 'held')), 'the flag itself is never sent')
    }
    assert.equal(describeClient(after.manifest, { q: 'zeppelin' }).methods.length, 2, 'found by its own words')
    assert.ok(buildOpenApi(after.registry).paths['/heldtry/look'] ?? buildOpenApi(after.registry).paths['/api/v1/heldtry/look'], 'OpenAPI')
    // the npm package lists what the hosted server lists
    assert.deepEqual(listedTyped({ tools: after.tools }, 'all').map((tool) => tool.name), listedTools(after.tools, { typed: 'all' }).slice(2).map((tool) => tool.name))
    // without the flag, the same method moves ?tools=all: this test can fail
    assert.notEqual(lists(surfaces([...extra(), action('heldtry.look', 'read')])), lists(before))
  })

test('over /mcp a held method runs in exec, is in describe and answers by name; /mcp/apps does not know it', async (t) => {
  const world = makeExecWorld({ extraActions: held() })
  t.after(() => world.close())
  const app = express()
  const common = {
    express, sdk: { Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema }, registry: world.registry, manifest: world.exec.manifest,
    tools: renderExecTool(world.exec.manifest), authenticate: world.authenticate, appOrigin: 'https://app.slatebox.test', version: '1.0',
  }
  mountMcp(app, { ...common, directory: {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { token } = await world.mint()
  const at = async (path) => {
    const client = new Client({ name: 'test', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}${path}`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  const all = await at('/mcp?tools=all')
  assert.equal((await all.listTools()).tools.some((tool) => tool.name.startsWith('heldtry')), false)
  const seen = (await all.callTool({ name: 'describe', arguments: { q: 'zeppelin' } })).structuredContent
  assert.deepEqual(seen.methods.map((method) => method.name), ['heldtry.look', 'heldtry.make'])
  const script = await all.callTool({ name: 'exec', arguments: { intent: 'Try', code: 'return await slatebox.heldtry.look({ size: "a3" })' } })
  assert.deepEqual(script.structuredContent.result, { made: 'a3' }, script.content[0].text)
  const byName = await all.callTool({ name: 'heldtry_look', arguments: { size: 'a4' } })
  assert.deepEqual(byName.structuredContent.result, { made: 'a4' })
  const apps = await at('/mcp/apps')
  const refused = await apps.callTool({ name: 'heldtry_look', arguments: {} })
  assert.equal(refused.isError, true)
  assert.match(refused.content[0].text, /^unknown_tool/)
})
