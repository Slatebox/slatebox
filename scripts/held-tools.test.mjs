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
import { HELD_SENTENCES, HELD_TOOLS } from './held-tools.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { defineAction } = await import('../web/app/server/actions/registry.mjs')
const { buildOpenApi } = await import('../web/app/server/actions/openapi.mjs')
const { buildClientManifest, describeClient, instructionsFor, listedTools, renderDeclarations, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { HELD_WORDS } = await import('../web/app/server/actions/agent-surface.mjs')
const { withoutKeptVersions } = await import('../web/app/server/slate-versions/contract-words.mjs')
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
// in each way exec's description names a method (its toolset's line: slates and comments; its area always: exports), and
// in an area it does not name
const HELD = ['slates.heldtry', 'heldtry.look', 'heldtry.make', 'comments.heldtry', 'exports.heldtry']
const held = () => [
  action('slates.heldtry', 'read', { heldTool: true, toolset: 'slates' }), action('comments.heldtry', 'read', { heldTool: true, toolset: 'comments' }),
  action('exports.heldtry', 'read', { heldTool: true }), action('heldtry.look', 'read', { heldTool: true }), action('heldtry.make', 'write', { heldTool: true }),
]
const EDITIONS = { 'open source': () => [], Cloud: () => enterpriseActions('cloud') }
const surfaces = (extraActions, features = {}) => {
  const registry = createAppRegistry({ extraActions, ...features })
  const manifest = buildClientManifest(registry)
  return { registry, manifest, tools: renderExecTool(manifest) }
}
const lists = ({ tools }) => JSON.stringify([
  ...['core', 'all', 'off'].map((typed) => [listedTools(tools, { typed }), instructionsFor(tools, typed)]),
  directoryTools(tools).map(({ served }) => served),
])

test('the tools that wait are the written ones, by name', () => {
  const waiting = renderExecTool(buildClientManifest(fullRegistry('cloud', { solids: true, sound: true }))).typed.filter((tool) => tool.held).map((tool) => tool.name)
  assert.deepEqual(waiting.sort(), [...HELD_TOOLS].sort(), 'scripts/held-tools.mjs names every action with heldTool: true, and only those')
})

test('a listed tool that keeps an old sentence is written by name, and every other surface has the new one', () => {
  assert.deepEqual(Object.keys(HELD_WORDS).sort(), [...HELD_SENTENCES].sort())
  const { manifest, tools } = surfaces(enterpriseActions('cloud'), { infographics: true })
  for (const [id, [now, listed]] of Object.entries(HELD_WORDS)) {
    const method = manifest.methods.find(({ name }) => name === id)
    // (a server that keeps versions by itself says that besides: scripts/slate-auto-versions.test.mjs)
    assert.ok(withoutKeptVersions(id, method.summary).includes(now) && !(listed && method.summary.includes(listed)), `${id}: describe and REST say it right`)
    const { description } = tools.typed.find((tool) => tool.method === id)
    assert.ok(description.includes(listed) && !description.includes(now), `${id}: the list has not moved`)
  }
})

test('the plan a change to an infographic was previewed as waits like the other new inputs: the listed tool does not name it, every other surface does', () => {
  const { registry, manifest, tools } = surfaces(enterpriseActions('cloud'), { infographics: true })
  assert.deepEqual(registry.get('infographics.update').heldInputs, ['planId'])
  assert.match(manifest.methods.find(({ name }) => name === 'infographics.update').dts, /\bplanId\?:/, 'describe and the typed client have it')
  assert.equal(Object.hasOwn(tools.typed.find((tool) => tool.method === 'infographics.update').inputSchema.properties, 'planId'), false, 'the list has not moved')
})

for (const [edition, extra] of Object.entries(EDITIONS))
  test(`a held method is on every surface and moves no list: ${edition}`, () => {
    const before = surfaces(extra())
    const after = surfaces([...extra(), ...held()])
    assert.equal(lists(after), lists(before), '/mcp, ?tools=all, ?tools=off and /mcp/apps are byte for byte the same')
    assert.equal(after.tools.exec.description.includes('heldtry'), false, 'and exec\'s own words name none')
    for (const id of HELD) {
      assert.ok(after.manifest.methods.some((method) => method.name === id), 'exec and the served client')
      assert.equal(describeClient(after.manifest, { methods: [id] }).methods.length, 1)
      assert.ok(renderDeclarations(after.manifest).includes(after.manifest.methods.find((method) => method.name === id).dts), 'the typed client')
      const tool = after.tools.typed.find((one) => one.method === id)
      assert.equal(tool.held, true, 'its typed tool is built')
      assert.equal(listedTools(after.tools, { typed: 'all', held: true }).some((one) => one.name === tool.name), true, 'and listed once the wait is over')
      assert.ok(listedTools(after.tools, { typed: 'all', held: true }).every((one) => !Object.hasOwn(one, 'held')), 'the flag itself is never sent')
    }
    assert.equal(describeClient(after.manifest, { q: 'zeppelin' }).methods.length, HELD.length, 'found by its own words')
    assert.ok(buildOpenApi(after.registry).paths['/heldtry/look'] ?? buildOpenApi(after.registry).paths['/api/v1/heldtry/look'], 'OpenAPI')
    // the npm package lists what the hosted server lists
    assert.deepEqual(listedTyped({ tools: after.tools }, 'all').map((tool) => tool.name), listedTools(after.tools, { typed: 'all' }).slice(2).map((tool) => tool.name))
    // without the flag, each of them moves a list, and slates.* and the toolsets move exec's words: this test can fail
    for (const one of [action('heldtry.look', 'read'), action('slates.heldtry', 'read', { toolset: 'slates' }), action('comments.heldtry', 'read', { toolset: 'comments' }), action('exports.heldtry', 'read')]) {
      const shown = surfaces([...extra(), one])
      assert.notEqual(lists(shown), lists(before), one.id)
      if (one.id !== 'heldtry.look') assert.notEqual(shown.tools.exec.description, before.tools.exec.description, one.id)
    }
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
  assert.deepEqual(seen.methods.map((method) => method.name), [...HELD].sort())
  const script = await all.callTool({ name: 'exec', arguments: { intent: 'Try', code: 'return await slatebox.heldtry.look({ size: "a3" })' } })
  assert.deepEqual(script.structuredContent.result, { made: 'a3' }, script.content[0].text)
  const byName = await all.callTool({ name: 'heldtry_look', arguments: { size: 'a4' } })
  assert.deepEqual(byName.structuredContent.result, { made: 'a4' })
  const apps = await at('/mcp/apps')
  const refused = await apps.callTool({ name: 'heldtry_look', arguments: {} })
  assert.equal(refused.isError, true)
  assert.match(refused.content[0].text, /^unknown_tool/)
})

test('inputs that wait are on every surface but the typed tool’s own list: exec, describe, REST and the client have them', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { buildClientManifest, listedTools, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
  const { buildOpenApi } = await import('../web/app/server/actions/openapi.mjs')
  const registry = createAppRegistry()
  const { heldInputs } = registry.get('drawings.create')
  assert.deepEqual(heldInputs, ['kind', 'pageId', 'intoNoteId', 'words', 'take'])
  const manifest = buildClientManifest(registry)
  const tools = renderExecTool(manifest)
  // (draw_picture waits too: the tool that answers by its name has none of them, and no list has the tool)
  const typed = tools.typed.find((tool) => tool.name === 'draw_picture')
  assert.equal(listedTools(tools, { typed: 'all' }).some((tool) => tool.name === 'draw_picture'), false)
  const rest = JSON.stringify(buildOpenApi(registry).paths['/drawings'].post)
  for (const name of heldInputs) {
    assert.equal(typed.inputSchema.properties[name], undefined, name)
    assert.match(rest, new RegExp(`"${name}"`))
    assert.ok(registry.get('drawings.create').input.properties[name], name)
  }
})
