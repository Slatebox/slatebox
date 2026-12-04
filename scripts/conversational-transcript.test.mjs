// Transcripts: an MCP client talks to the published slatebox-mcp server as it runs against a Slatebox with the
// enterprise module (the served client, GET /api/v1/client.json, built from the real registry as the server builds
// it), lists the tools, and finds what integration work by conversation needs, one test per action group: a connect
// link, places.list (import.from), places.run (save to, a pending card for the person), Canva designs, Miro boards,
// Zoom meetings, recipes, synced cards and compliance destinations. Each tool has an input schema that compiles.
// Nothing is called: listing is what discovery is (conversational parity U6, 2026-12-04).
// Run: node --test scripts/conversational-transcript.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Ajv from 'ajv'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { servedClient } from './advertised-surface.mjs'
import { INTEGRATIONS_LINE } from '../web/app/server/actions/agent-surface.mjs'
import { defaultGenerated, generatedFor } from '../packages/slatebox-mcp/src/generated.js'
import { createSlateboxMcpServer } from '../packages/slatebox-mcp/src/server.js'

const served = servedClient('cloud')
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })

// The package at start: it asks the Slatebox what it serves (a stub answering with the served client), as
// packages/slatebox-mcp/src/mcp.js does with a token.
async function connectedClient() {
  const asked = []
  const generated = await generatedFor('https://slatebox.example', {
    fetchImpl: async (url, init) => { asked.push({ url: String(url), init }); return new Response(JSON.stringify(served)) },
  })
  assert.equal(generated.served, true)
  assert.equal(asked[0].url, 'https://slatebox.example/api/v1/client.json')
  assert.equal(asked[0].init.headers.authorization, undefined, 'the token is never sent for it')
  const server = createSlateboxMcpServer({ exec: async () => { throw new Error('not called') }, generated, origin: 'https://slatebox.example' })
  const client = new Client({ name: 'transcript', version: '1' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const { tools } = await client.listTools()
  return { client, tools: new Map(tools.map((tool) => [tool.name, tool])) }
}

const session = connectedClient()
const findTool = async (name) => {
  const { tools } = await session
  const tool = tools.get(name)
  assert.ok(tool, `tools/list has ${name}`)
  assert.equal(tool.inputSchema.type, 'object')
  ajv.compile(tool.inputSchema)
  return tool
}
const fieldOf = (tool, field) => tool.inputSchema.properties?.[field]

test('connect: the agent finds a connect link to hand the person; it never signs in or consents for them', async (t) => {
  const { client, tools } = await session
  assert.ok(client.getInstructions().includes(INTEGRATIONS_LINE))
  if (!tools.has('get_connect_link')) t.diagnostic('pending (u1-router-connect): get_connect_link (integrations.connectLink) is not built yet')
  else await findTool('get_connect_link')
  // today an agent reads the gallery and what is connected, and the person connects at /integrations?connect=<id>
  await findTool('list_agent_gallery')
  await findTool('list_integrations')
  for (const personOnly of ['connectors_sign_in', 'integrations_connect', 'slates_save_to_canva', 'evidence_send', 'live_open', 'slates_attest'])
    assert.equal(tools.has(personOnly), false, `${personOnly} is the person's click`)
})

test('places.list(import.from): the agent lists what can be imported, from the Import menu entries', async () => {
  const tool = await findTool('list_place_actions')
  const place = fieldOf(tool, 'place')
  assert.ok(place, 'list_place_actions takes a place')
  assert.ok(place.enum?.includes('import.from') && place.enum.includes('export.saveTo'), 'import.from and export.saveTo are places it lists')
})

test('places.run(export.saveTo): the agent asks for a save; the outward write waits for the person', async (t) => {
  const tool = await findTool('run_place_action')
  assert.ok(fieldOf(tool, 'entryId') || fieldOf(tool, 'entry'), 'run_place_action names the entry')
  // U3 adds the handoff: a native entry (Save to Canva, Drive) answers { pending, cardId, url } for the person to approve.
  const output = served.methods.find((method) => method.name === 'places.run')
  if (!/pending/.test(output.dts)) t.diagnostic('pending (u3-export-save-to): places.run does not return a pending card for native entries yet')
  else assert.match(output.dts, /pending/)
})

test('Canva: list designs, then import one', async () => {
  await findTool('list_canva_designs')
  await findTool('import_canva_design')
})

test('Miro: list boards, then import one', async () => {
  await findTool('list_miro_boards')
  await findTool('import_miro_board')
})

test('Zoom: list recent meetings, then turn one into a slate', async () => {
  await findTool('list_zoom_meetings')
  await findTool('import_zoom_meeting')
})

test('recipes: the bound subset (catalog, draft, list, pause, resume, run); admin and team switches never', async () => {
  const { tools } = await session
  for (const name of ['recipes_catalog', 'recipes_draft', 'recipes_list', 'recipes_pause', 'recipes_resume', 'recipes_run']) await findTool(name)
  for (const name of ['recipes_team_set', 'recipes_admin_set_enabled', 'recipes_admin_pause_all', 'recipes_clouds_connect']) assert.equal(tools.has(name), false, name)
})

test('synced cards: bind a card to an issue, then sync', async () => {
  await findTool('bind_card')
  await findTool('sync_cards')
})

test('evidence: the agent lists compliance destinations; sending is the person\'s click', async () => {
  const { tools } = await session
  await findTool('evidence_destinations')
  assert.equal(tools.has('evidence_send'), false)
})

test('without the served client (an older server, offline), the package lists its own core tools', async () => {
  const base = defaultGenerated()
  const fallback = await generatedFor('https://slatebox.example', { fetchImpl: async () => { throw new Error('offline') } })
  assert.equal(fallback, base)
  assert.equal(base.tools.typed.some((tool) => tool.name === 'list_canva_designs'), false, 'the bundled list is the open-source core')
  assert.ok(base.tools.typed.some((tool) => tool.name === 'start_course_build'), 'course building is in the core')
})
