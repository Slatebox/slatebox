// The agent surface an outside agent discovers (MIT, test and docs support). Hosted /mcp, exec and
// GET /api/v1/client.json serve the whole registry: the open-source actions and, where the server runs
// them, the enterprise ones (places, Canva, Miro, integrations, recipes, Live, cards, evidence). The
// published slatebox-mcp package and the slatebox CLI read that served client at start
// (packages/slatebox-mcp/src/generated.js), so this module builds it exactly as the server does
// (web/app/server/actions/mount.js → createAppRegistry({ extraActions }) → buildServedClient), with every
// enterprise piece switched on, for the tests and the generated docs page.
//
// License decision (2026-12-04): enterprise/ is source-available (enterprise/LICENSE §4: every copy, in
// full or in part, keeps that license). Its declarations (names, descriptions, input schemas) are not
// copied into the MIT generated files (generated/client.json, exec-tool.json, openapi.json, the npm
// package's generated/); an agent learns them from the server that runs them. The docs page lists the
// tools by name and title only. scripts/advertised-surface.test.mjs holds both halves.
import './enterprise-resolve.mjs'
import { isTyped } from './held-tools.mjs'

const { createEnterpriseHost, loadEnterprise } = await import('../web/app/server/enterprise-loader.mjs')
const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { buildClientManifest, buildServedClient } = await import('../web/app/server/actions/client-render.mjs')
const enterprise = await import('../enterprise/server/index.js')

const live = { enabled: true, on: true, zoom: { rtms: true, panel: true, import: true } }
const EDITIONS = {
  cloud: { settings: { public: { edition: 'cloud' }, live }, access: () => ({ unlocked: true, via: 'cloud', reason: 'key' }) },
  'self-host': { settings: { public: { env: 'selfhost', edition: 'self-host' }, live }, access: () => ({ unlocked: true, via: 'self-host', reason: 'self_host' }) },
}

/** The enterprise actions a server of this edition registers, every piece switched on. */
export function enterpriseActions(edition = 'cloud') {
  const host = createEnterpriseHost()
  const result = loadEnterprise({ ...EDITIONS[edition], load: () => enterprise, host })
  if (!result.loaded) throw new Error(`The enterprise module did not load for ${edition}`)
  return host.actions
}

export const coreRegistry = () => createAppRegistry()
/** options: what else createAppRegistry takes ({ solids: true }: a server with 3D on). */
export const fullRegistry = (edition = 'cloud', options = {}) => createAppRegistry({ extraActions: enterpriseActions(edition), ...options })
/** What GET /api/v1/client.json answers on a server of this edition. */
export const servedClient = (edition = 'cloud', options = {}) => buildServedClient(fullRegistry(edition, options))
export const coreMethodNames = () => new Set(buildClientManifest(coreRegistry()).methods.map((method) => method.name))

// The edition an advertised method needs: 'core' is the open-source app; 'cloud|enterprise' runs on Slatebox
// Cloud and on any install with the enterprise module (free on self-host, enterprise/LICENSE §1).
export const editionOf = (name, core = coreMethodNames()) => (core.has(name) ? 'core' : 'cloud|enterprise')

// Person-only by design: consent, sign-in and outward writes are the person's click on a card. None is ever a
// client method or a typed tool, on any surface.
export const PERSON_ONLY = Object.freeze(['connectors.signIn', 'integrations.connect', 'slates.saveToCanva', 'slates.attest', 'evidence.send', 'live.open'])

// What an outside agent must discover for integration work by conversation (conversational parity U6). pending
// names the unit that adds a method not built yet: reported, never a failure, until that unit lands.
export const EXPECTED_ADVERTISED = Object.freeze([
  { group: 'connect', method: 'integrations.connectLink', tool: 'get_connect_link', pending: 'u1-router-connect' },
  { group: 'connect', method: 'connectors.gallery', tool: 'list_agent_gallery' },
  { group: 'connect', method: 'integrations.list', tool: 'list_integrations' },
  { group: 'places', method: 'places.list', tool: 'list_place_actions' },
  { group: 'places', method: 'places.run', tool: 'run_place_action' },
  { group: 'canva', method: 'canva.designs', tool: 'list_canva_designs' },
  { group: 'canva', method: 'canva.importDesign', tool: 'import_canva_design' },
  { group: 'miro', method: 'miro.boards', tool: 'list_miro_boards' },
  { group: 'miro', method: 'miro.importBoard', tool: 'import_miro_board' },
  { group: 'live', method: 'live.zoom.meetings', tool: 'list_zoom_meetings' },
  { group: 'live', method: 'live.zoom.import', tool: 'import_zoom_meeting' },
  { group: 'recipes', method: 'recipes.catalog', tool: 'recipes_catalog' },
  { group: 'recipes', method: 'recipes.draft', tool: 'recipes_draft' },
  { group: 'recipes', method: 'recipes.list', tool: 'recipes_list' },
  { group: 'recipes', method: 'recipes.pause', tool: 'recipes_pause' },
  { group: 'recipes', method: 'recipes.resume', tool: 'recipes_resume' },
  { group: 'recipes', method: 'recipes.run', tool: 'recipes_run' },
  { group: 'cards', method: 'cards.bind', tool: 'bind_card' },
  { group: 'cards', method: 'cards.sync', tool: 'sync_cards' },
  { group: 'evidence', method: 'evidence.destinations', tool: 'evidence_destinations' },
])

// Course building by conversation, already in the open-source core (the example external LLMs follow).
export const COURSE_BUILD_TOOLS = Object.freeze(['start_course_build', 'answer_course_interview', 'revise_course_section', 'keep_course_section', 'make_course_preview', 'publish_public_course'])

const GROUP_TITLES = {
  places: 'Slatebox menus (Present, Export > Save to, Import)',
  canva: 'Canva',
  miro: 'Miro',
  google: 'Google Drive, Docs and Slides',
  connectors: 'Outside agents on a slate',
  integrations: 'Integrations',
  live: 'Slatebox Live (calls and Zoom)',
  recipes: 'Recipes',
  cards: 'Synced cards (Linear)',
  evidence: 'Compliance tools',
  architecture: 'Living architecture',
}
const groupOf = (name) => name.split('.')[0]

/** The docs page that lists the enterprise tools by name and title (docs/agent-tools-cloud.md). */
export function renderEnterpriseToolsDoc(served = servedClient(), core = coreMethodNames()) {
  const typedByMethod = new Map(served.typed.map((tool) => [tool.method, tool]))
  const rows = served.methods
    .filter((method) => !core.has(method.name) && typedByMethod.has(method.name))
    .map((method) => ({ name: method.name, tool: typedByMethod.get(method.name).name, title: method.title + (/from an API token, exec or MCP it is refused/.test(method.summary) ? ' (a person\'s press)' : ''), kind: method.kind }))
  const groups = [...new Set(rows.map((row) => groupOf(row.name)))].sort()
  const lines = [
    '<!-- Generated by scripts/generate-agent-tools-doc.mjs from the action registry. Do not edit. -->',
    '# Agent tools on Slatebox Cloud and enterprise installs',
    '',
    'Hosted MCP (`https://app.slatebox.com/mcp`), exec and the REST API serve these tools beside the open-source',
    'ones wherever the enterprise module runs: Slatebox Cloud, and self-hosted installs (free there). The published',
    '`slatebox-mcp` package and the `slatebox` CLI fetch them from your Slatebox at start once',
    '`SLATEBOX_API_TOKEN` is set (`GET /api/v1/client.json`, a public read that never carries the token), so a local',
    'MCP client lists them too. `slatebox describe --served` lists them from the command line. Their full input',
    'schemas come from the server that runs them.',
    '',
    'Integration work is conversational: ask for a connect link and the person approves. Sign-in and consent are',
    'always the person\'s click. A change outside Slatebox is approved by the person on its card, or by an agent they',
    'gave that permission. See [Do everything by conversation](conversation.md).',
    '',
    `Edition: \`cloud|enterprise\`. ${rows.length} tools.`,
    '',
  ]
  for (const group of groups) {
    lines.push(`## ${GROUP_TITLES[group] ?? group}`, '', '| Tool | Method | What it does | Kind |', '|---|---|---|---|')
    for (const row of rows.filter((r) => groupOf(r.name) === group)) lines.push(`| \`${row.tool}\` | \`${row.name}\` | ${row.title.replace(/\|/g, '\\|')} | ${row.kind} |`)
    lines.push('')
  }
  return lines.join('\n')
}

/**
 * The docs page that lists every method of the open-source app by name (docs/agent-tools.md), with its area's purpose:
 * what exec, describe, REST, the typed client and the CLI have on every server. A tool that waits is a method like any
 * other; its tool name is not given until it is listed.
 */
export function renderCoreToolsDoc(registry = coreRegistry()) {
  const manifest = buildClientManifest(registry)
  const persons = new Set(registry.list().filter((action) => action.personOnly).map((action) => action.id))
  const lines = [
    '<!-- Generated by scripts/generate-agent-tools-doc.mjs from the action registry. Do not edit. -->',
    '# Every method an agent can call',
    '',
    'One list for every way in: a script in `exec` (`await slatebox.<method>({ ... })`), the MCP tool of the same row, the REST',
    'route, the typed client and the `slatebox` CLI (`slatebox exec`, `slatebox describe`). `describe({ q: "flowchart" })` finds a',
    'method from plain words, and `describe({ methods: ["<name>"] })` gives its inputs and answer in full. These come with the',
    'open-source app; [integrations, recipes and Live](agent-tools-cloud.md) run beside them on Slatebox Cloud and on installs with the',
    'enterprise module. Some need a feature the server turned on, an administrator, or a permission your token may not have.',
    'A row that says "a person\'s press" is refused to every agent, with whose step it is.',
    '',
    `${manifest.methods.length} methods.`,
    '',
  ]
  const cell = (text) => String(text).replace(/\|/g, '\\|')
  for (const area of Object.keys(manifest.areas)) {
    const methods = manifest.methods.filter((method) => groupOf(method.name) === area)
    lines.push(`## ${area}`, '', ...(manifest.areas[area] ? [`${manifest.areas[area]}.`, ''] : []), '| Method | What it does | MCP tool | REST |', '|---|---|---|---|')
    for (const method of methods)
      lines.push(`| \`${method.name}\` | ${cell(method.title)}${persons.has(method.name) ? " (a person\'s press)" : ''} | ${!isTyped(method) || method.heldTool ? '' : `\`${method.tool.name}\``} | \`${method.http.method} ${method.http.path}\` |`)
    lines.push('')
  }
  return lines.join('\n')
}
