// The coverage gate (owner, 2026-12-21): a capability is not released until an outside agent can do it too, on every
// surface, from one definition. scripts/agent-coverage.table.mjs is the table: what the kinds of reason mean, how to add a
// capability, and today's gaps by name and date. The table starts true for what is on main; nothing here is a wish.
//
// Every action of the registry, on the Cloud and the self-hosted editions, must have:
//   exec, describe, the typed client, REST, OpenAPI, the npm package and the CLI, and a row in the reference docs
//     (they come together from one bound action: all of them, or an entry in NOT_BY_AGENTS)
//   an agent that calls it is not refused outright (refusesAgents)
//   describe finds it by its own title, and its typed tool is listed or written in scripts/held-tools.mjs (3D's three
//     methods have none yet: NOT_YET_TYPED, web/app/server/actions/client-render.mjs)
//   Ask Slatebox: an intent, a menu row or a card (or an entry in NOT_IN_CHAT)
// Its area has a guide page that names one of its methods (or the area is in NO_GUIDE), and every Meteor method outside
// the registry has an entry too. Entries that stopped being true fail, so the lists only shrink; the gaps are printed.
// reads every file with: Meteor.methods(
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/agent-coverage.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { coreMethodNames, coreRegistry, enterpriseActions, fullRegistry, renderCoreToolsDoc, servedClient } from './advertised-surface.mjs'
import { ALWAYS_FOR_AGENTS, CAPABILITIES, KINDS, MOST_GAPS, NO_GUIDE, NOT_BY_AGENTS, NOT_IN_CHAT, OUTSIDE_THE_REGISTRY } from './agent-coverage.table.mjs'
import { BUILT_ROUTES, ROWS } from './conversational-parity.table.mjs'
import { HELD_TOOLS, isTyped } from './held-tools.mjs'
import { meteorMethods } from './meteor-methods.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { defineAction } = await import('../web/app/server/actions/registry.mjs')
const { boundActions, isNeverBound } = await import('../web/app/server/actions/exec-binding.mjs')
const { buildClientManifest, buildServedClient, describeClient, listedTools, renderDeclarations, renderExecTool, renderPrelude } = await import('../web/app/server/actions/client-render.mjs')
const { buildOpenApi } = await import('../web/app/server/actions/openapi.mjs')
const { INTENT_ROWS } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
const { createEnterpriseHost, loadEnterprise } = await import('../web/app/server/enterprise-loader.mjs')
const { generatedFor } = await import('../packages/slatebox-mcp/src/generated.js')
const { describeClient: describeLocal } = await import('../packages/slatebox-mcp/src/describe.js')

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')
const words = (text) => text.split(/\s+/).filter(Boolean)

// Bound, so exec, describe and REST know it, and refused to every agent all the same: personOnly in the registry (the
// refusal says whose step it is), or a handler that says so in the words agents read.
const refusesAgents = (action) => Boolean(action.personOnly) || /from an API token, exec or MCP it is refused/.test(action.description)
const agentsCan = (registry) => new Set(boundActions(registry).filter((action) => !refusesAgents(action)).map((action) => action.id))

// ─── What there is ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The surfaces each bound action must have, as { surface: Set of ids it has }, built the way a server builds them. */
async function agentSurfaces(registry) {
  const manifest = buildClientManifest(registry)
  const api = buildOpenApi(registry)
  const operations = new Set(Object.entries(api.paths).flatMap(([path, verbs]) => Object.keys(verbs).map((verb) => `${verb.toUpperCase()} ${path.replace(/^\/api\/v1/, '')}`)))
  const http = (action) => `${action.mounts.http.method} ${action.mounts.http.path}`
  const declared = renderDeclarations(manifest)
  // the npm package and the CLI ask the server what it serves, then build their client and describe from it
  const served = JSON.parse(JSON.stringify(buildServedClient(registry)))
  const local = await generatedFor('https://slatebox.example', { fetchImpl: async () => new Response(JSON.stringify(served)) })
  assert.equal(local.served, true, 'the package read the served client')
  const has = (test) => new Set(boundActions(registry).filter(test).map((action) => action.id))
  const guest = renderPrelude(manifest)
  const tools = renderExecTool(manifest)
  const listed = new Set(listedTools(tools, { typed: 'all' }).map((tool) => tool.name))
  const toolOf = new Map(manifest.methods.map((method) => [method.name, method]))
  const found = (q) => { const answer = describeClient(manifest, { q }); return [...answer.methods.map(({ name }) => name), ...(answer.more ?? []).map((more) => more.name ?? more)] }
  return {
    exec: has(({ id }) => guest.includes(`"${id}"`)),
    describe: has(({ id }) => describeClient(manifest, { methods: [id] }).methods.length === 1),
    'describe by its title': has(({ id, title }) => found(title).slice(0, 5).includes(id)),
    REST: has((action) => Boolean(action.mounts.http)),
    OpenAPI: has((action) => operations.has(http(action))),
    'the typed client': has(({ id }) => toolOf.get(id)?.dts && declared.includes(toolOf.get(id).dts.split('\n').find((line) => /function /.test(line)).trim())),
    'the npm package and the CLI': has(({ id }) => local.methods.has(id) && describeLocal(local.manifest, { methods: [id] }).methods.length === 1),
    'a typed tool, listed or held': has(({ id }) => { const tool = toolOf.get(id); return !isTyped(tool) || listed.has(tool.tool.name) || HELD_TOOLS.includes(tool.tool.name) }),
  }
}

/** The actions Ask Slatebox reaches: an intent or a menu row that is built, a card's own call, or the drawing agent. */
function chatReach() {
  const intents = new Set(INTENT_ROWS.map((row) => row.intent))
  const reached = new Set(INTENT_ROWS.map((row) => row.actionId).filter((id) => typeof id === 'string'))
  for (const row of ROWS) if (row.actionId && !row.pending && (row.askIntent?.startsWith('route:') ? BUILT_ROUTES[row.askIntent] : intents.has(row.askIntent))) reached.add(row.actionId)
  const dirs = ['web/app/imports/ui/components/chat-cards/', 'web/app/imports/api/common/chat-intents/']
  const files = [...dirs.flatMap((dir) => readdirSync(root + dir).filter((name) => /\.(?:mjs|jsx?)$/.test(name)).map((name) => dir + name)),
    'web/app/imports/ui/components/NativeCanvasConversation.jsx', 'web/app/imports/ui/components/workshop/WorkshopConversation.jsx']
  for (const file of files) for (const m of read(file).replace(/^\s*\/\/.*$/gm, '').matchAll(/['"]([a-z][A-Za-z0-9]*(?:\.[a-z][A-Za-z0-9]*)+)['"]/g)) reached.add(m[1])
  const drawing = /const CHAT_METHODS = \[([^\]]*)\]/.exec(read('web/app/server/methods/ai/exec-chat.mjs'))
  assert.ok(drawing, 'exec-chat.mjs says which methods the drawing agent has (CHAT_METHODS)')
  for (const m of drawing[1].matchAll(/'([^']+)'/g)) reached.add(m[1])
  return reached
}

const enterpriseMethods = () => {
  const host = createEnterpriseHost()
  const live = { enabled: true, on: true, zoom: { rtms: true, panel: true, import: true } }
  return import('../enterprise/server/index.js').then((load) => {
    assert.equal(loadEnterprise({ settings: { public: { edition: 'cloud' }, live }, access: () => ({ unlocked: true, via: 'cloud', reason: 'key' }), load: () => load, host }).loaded, true)
    return Object.keys(host.methods)
  })
}

// ─── The check, pure ──────────────────────────────────────────────────────────────────────────────────────────────────

const NEEDS = 'bind it (an HTTP route, principals with agent, not NEVER_BOUND, not personOnly)'

/**
 * What is wrong: a list of sentences. ids: the registry's actions; bound: those an agent can call and is not refused; surfaces: { name: Set };
 * chat: the ids Ask Slatebox reaches; outside: Meteor methods that are no action; table: the five lists.
 */
export function checkCoverage({ ids, bound, surfaces, chat, outside, table }) {
  const problems = []
  const rows = new Set(Object.entries(table.capabilities).flatMap(([area, { actions }]) => words(actions).map((name) => `${area}.${name}`)))
  for (const id of ids) if (!rows.has(id)) problems.push(`${id} has no line in CAPABILITIES (scripts/agent-coverage.table.mjs)`)
  for (const id of rows) if (!ids.has(id)) problems.push(`CAPABILITIES names ${id}, which is not an action`)

  const entries = (list, key) => {
    const at = new Map()
    for (const entry of list) {
      const label = `${entry.kind} (${String(entry.why).slice(0, 50)})`
      if (!table.kinds.includes(entry.kind) || !entry.why) problems.push(`${label}: needs a kind (${table.kinds.join(', ')}) and a why`)
      if (entry.kind === 'gap' && !(/^\d{4}-\d{2}-\d{2}$/.test(entry.since ?? '') && entry.closes)) problems.push(`${label}: a gap has the day it was written (since) and what closes it (closes)`)
      if (entry.kind === 'covered' && !bound.has(entry.by)) problems.push(`${label}: covered by ${entry.by}, which no agent can call`)
      if (entry.handOver && !bound.has(entry.handOver)) problems.push(`${label}: hands over with ${entry.handOver}, which no agent can call`)
      if (entry.kind === 'step' && !chat.has(entry.of)) problems.push(`${label}: a step of ${entry.of}, which chat does not start`)
      for (const id of words(entry[key])) {
        if (at.has(id)) problems.push(`${id} is excused twice`)
        at.set(id, entry)
      }
    }
    return at
  }

  // agents: every surface, or an entry
  const excused = entries(table.notByAgents, 'actions')
  for (const id of ids) {
    if (bound.has(id)) for (const [surface, has] of Object.entries(surfaces)) if (!has.has(id)) problems.push(`${id} misses ${surface}`)
    if (!bound.has(id) && table.always.test(id)) problems.push(`${id} is for agents from the first day: ${NEEDS}`)
    else if (!bound.has(id) && !excused.has(id)) problems.push(`no agent can call ${id}: bind it, or say why in NOT_BY_AGENTS`)
  }
  for (const id of excused.keys()) {
    if (!ids.has(id)) problems.push(`NOT_BY_AGENTS names ${id}, which is not an action`)
    else if (bound.has(id)) problems.push(`agents can call ${id} now: take it off NOT_BY_AGENTS`)
  }
  // chat
  const quiet = entries(table.notInChat, 'actions')
  for (const id of ids) if (!chat.has(id) && !quiet.has(id)) problems.push(`Ask Slatebox has no way to ${id}: add its intent or card, or say why in NOT_IN_CHAT`)
  for (const id of quiet.keys()) {
    if (!ids.has(id)) problems.push(`NOT_IN_CHAT names ${id}, which is not an action`)
    else if (chat.has(id)) problems.push(`Ask Slatebox reaches ${id} now: take it off NOT_IN_CHAT`)
  }
  // Meteor methods outside the registry
  const old = entries(table.outside, 'methods')
  for (const name of outside) if (!old.has(name)) problems.push(`${name} is a Meteor method and no action, so no agent has it: make it an action, or say why in OUTSIDE_THE_REGISTRY`)
  for (const name of old.keys()) if (!outside.has(name)) problems.push(`OUTSIDE_THE_REGISTRY names ${name}, which is gone or an action now`)
  return problems
}

const TABLE = { capabilities: CAPABILITIES, kinds: KINDS, notByAgents: NOT_BY_AGENTS, notInChat: NOT_IN_CHAT, outside: OUTSIDE_THE_REGISTRY, always: ALWAYS_FOR_AGENTS }

async function world(registry = fullRegistry('cloud')) {
  const ids = new Set(registry.list().map((action) => action.id))
  const { methods, unread } = meteorMethods(root)
  return {
    ids, unread, table: TABLE,
    bound: agentsCan(registry),
    surfaces: await agentSurfaces(registry),
    chat: chatReach(),
    outside: new Set([...methods.map(({ name }) => name), ...(await enterpriseMethods())].filter((name) => !ids.has(name))),
  }
}
const shared = world()

test('every capability is on every surface, or the table says why not', async (t) => {
  const w = await shared
  assert.ok(w.ids.size > 500 && w.bound.size > 400 && w.outside.size > 300 && w.chat.size > 100, `${w.ids.size} actions, ${w.bound.size} for agents, ${w.outside.size} outside the registry, ${w.chat.size} in chat`)
  // the registry's own mount, whose names are the registry's; and the enterprise module's, read from its host above
  assert.deepEqual(w.unread.map((at) => at.split(':')[0]).sort(), ['web/app/server/actions/mount.js', 'web/app/server/enterprise.js'], `scripts/meteor-methods.mjs cannot read the method names at ${w.unread.join(', ')}: write them in the file that calls Meteor.methods, or make them actions`)
  assert.deepEqual(checkCoverage(w), [])
  t.diagnostic(`${w.ids.size} actions: ${w.bound.size} on every agent surface, ${w.ids.size - w.bound.size} not; ${[...w.ids].filter((id) => w.chat.has(id)).length} in Ask Slatebox; ${w.outside.size} Meteor methods outside the registry`)
  for (const [where, list, key] of [['agents', NOT_BY_AGENTS, 'actions'], ['Ask Slatebox', NOT_IN_CHAT, 'actions'], ['agents (no action)', OUTSIDE_THE_REGISTRY, 'methods']])
    for (const entry of list.filter(({ kind }) => kind === 'gap')) t.diagnostic(`gap for ${where} since ${entry.since}: ${words(entry[key]).join(', ')}. ${entry.why} Closes with: ${entry.closes}`)
})

test('a self-hosted server has the same methods as Cloud', () => {
  const names = (edition) => servedClient(edition).methods.map((method) => method.name).sort()
  assert.deepEqual(names('self-host'), names('cloud'))
})

test('the reference pages list every method an agent can call', () => {
  assert.equal(read('docs/agent-tools.md'), renderCoreToolsDoc(), 'run node scripts/generate-agent-tools-doc.mjs')
  // and the example at its head works: describe finds a method by it on the open source app, of the words' own meaning
  const [, asked] = /`describe\(\{ q: "([^"]+)" \}\)` finds a/.exec(renderCoreToolsDoc()) ?? []
  assert.ok(describeClient(buildClientManifest(coreRegistry()), { q: asked }).methods.slice(0, 3).some((method) => /^(?:slates|exports)\./.test(method.name)), asked)
  const cloud = read('docs/agent-tools-cloud.md')
  const core = coreMethodNames()
  // an administrator's enterprise methods have no typed tool, which is what that page lists
  const missing = servedClient('cloud').methods.filter((method) => core.has(method.name) || method.toolset !== 'admin').map((method) => method.name).filter((name) => !(core.has(name) ? read('docs/agent-tools.md') : cloud).includes(`\`${name}\``))
  assert.deepEqual(missing, [])
})

/** The areas whose guide is missing, or names none of the area's methods or tools. */
export function guideProblems({ capabilities, bound, toolOf, noGuide, page }) {
  const without = new Set(words(noGuide.areas))
  const problems = []
  for (const [area, { guide, actions }] of Object.entries(capabilities)) {
    const mine = words(actions).map((name) => `${area}.${name}`).filter((id) => bound.has(id))
    if (guide && without.has(area)) problems.push(`${area} has a guide now: take it off NO_GUIDE`)
    if (!mine.length) continue
    if (!guide) { if (!without.has(area)) problems.push(`${area} has no guide page: write one, or list it in NO_GUIDE`); continue }
    const text = page(guide)
    if (text === null) problems.push(`${area}: docs/${guide} is not there`)
    else if (!mine.some((id) => text.includes(id) || text.includes(`\`${toolOf.get(id)}\``))) problems.push(`${area}: docs/${guide} names none of its methods or tools`)
  }
  for (const area of without) if (!capabilities[area]) problems.push(`NO_GUIDE names ${area}, which is no area`)
  return problems
}
const page = (path) => (existsSync(`${root}docs/${path}`) ? read(`docs/${path}`) : null)

test('every area an agent works in has a guide page that names its methods', async (t) => {
  const { bound } = await shared
  const typed = new Map(servedClient('cloud').typed.map((tool) => [tool.method, tool.name]))
  assert.deepEqual(guideProblems({ capabilities: CAPABILITIES, bound, toolOf: typed, noGuide: NO_GUIDE, page }), [])
  t.diagnostic(`gap for docs since ${NO_GUIDE.since}: no guide page for ${words(NO_GUIDE.areas).join(', ')}`)
})

test('the gaps only shrink (MOST_GAPS, at the end of the table)', () => {
  const count = (list, key) => list.filter(({ kind }) => kind === 'gap').flatMap((entry) => words(entry[key])).length
  const now = { NOT_BY_AGENTS: count(NOT_BY_AGENTS, 'actions'), NOT_IN_CHAT: count(NOT_IN_CHAT, 'actions'), OUTSIDE_THE_REGISTRY: count(OUTSIDE_THE_REGISTRY, 'methods'), NO_GUIDE: words(NO_GUIDE.areas).length }
  assert.deepEqual(now, MOST_GAPS)
})

// ─── The gate fails where it should ───────────────────────────────────────────────────────────────────────────────────

const tryAction = (id, extra = {}) => defineAction({
  id, title: 'Check a design', description: 'Checks a design.', toolset: 'exports', heldTool: true, kind: 'read', scope: 'slates:read', principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: `/${id.replace(/\./g, '/')}` } },
  input: { type: 'object', properties: {}, additionalProperties: false }, output: { type: 'object', properties: { ok: { type: 'boolean' } } },
  tool: { name: id.replace(/\./g, '_'), description: 'Check a design.' }, handler: async () => ({ ok: true }), ...extra,
})
const withActions = async (...actions) => {
  const registry = createAppRegistry({ extraActions: [...enterpriseActions('cloud'), ...actions] })
  return { ...(await shared), ids: new Set(registry.list().map((action) => action.id)), bound: agentsCan(registry), surfaces: await agentSurfaces(registry) }
}

// The fixtures use ids nobody will build. A builder who lands designs.check, or makes slates.saveToCanva one an agent can
// call, changes the table and nothing here. added: what a fixture does wrong, beside what the tree itself does, which is the first
// test's to say.
const said = shared.then((w) => new Set(checkCoverage(w)))
const added = async (w) => { const before = await said; return checkCoverage(w).filter((line) => !before.has(line)) }
const TRY = 'designs.zzfixture'
const withRow = (area, name) => ({ ...CAPABILITIES, [area]: { guide: 'conversation.md', ...CAPABILITIES[area], actions: `${CAPABILITIES[area]?.actions ?? ''} ${name}` } })

test('fixture: a new action with no row fails, and says each thing it still needs', async () => {
  const w = await withActions(tryAction(TRY))
  assert.deepEqual(await added(w), [
    `${TRY} has no line in CAPABILITIES (scripts/agent-coverage.table.mjs)`,
    `${TRY} misses a typed tool, listed or held`,
    `Ask Slatebox has no way to ${TRY}: add its intent or card, or say why in NOT_IN_CHAT`,
  ])
  // with its row and its words in chat, only the held tool's name is left to write
  const landed = { ...w, table: { ...TABLE, capabilities: withRow('designs', 'zzfixture') }, chat: new Set([...w.chat, TRY]) }
  assert.deepEqual(await added(landed), [`${TRY} misses a typed tool, listed or held`])
})

test('fixture: an action only a person can call fails, and the new areas take no excuse', async () => {
  const unbound = { principals: ['person'], mounts: { ddp: true }, tool: undefined, heldTool: false }
  const w = await withActions(tryAction('slates.zzfixture', unbound), tryAction(TRY, unbound))
  const problems = await added(w)
  assert.ok(problems.includes('no agent can call slates.zzfixture: bind it, or say why in NOT_BY_AGENTS'), problems.join('\n'))
  const always = `${TRY} is for agents from the first day: ${NEEDS}`
  assert.ok(problems.includes(always))
  const excused = { ...TABLE, notByAgents: [...NOT_BY_AGENTS, { kind: 'screen', actions: `${TRY} slates.zzfixture`, why: 'It draws.' }] }
  const after = await added({ ...w, table: excused })
  assert.ok(after.includes(always), 'an entry does not excuse it')
  assert.equal(after.some((line) => line.startsWith('no agent can call slates.zzfixture')), false)
  // the areas' own ids, and that no rule of NEVER_BOUND touches them
  for (const id of ['solids.export', 'designs.start', 'pictures.search', 'make.file', 'slates.addPicture']) {
    assert.ok(ALWAYS_FOR_AGENTS.test(id), id)
    assert.equal(isNeverBound(id), false, id)
  }
})

test('fixture: an action that is bound and refuses every agent is not one agents have', async () => {
  const landed = (w, name) => added({ ...w, surfaces: {}, chat: new Set([...w.chat, `designs.${name}`, `slates.${name}`]), table: { ...TABLE, capabilities: { ...withRow('designs', name), slates: withRow('slates', name).slates } } })
  for (const [name, refuses] of [['zzperson', { personOnly: 'Only a person does this.' }], ['zzclick', { description: 'Your own click in the app only: from an API token, exec or MCP it is refused (needs_card).' }]]) {
    // everything else about it is right: its row, its words, its place in chat
    const w = await withActions(tryAction(`designs.${name}`, refuses), tryAction(`slates.${name}`, refuses))
    assert.deepEqual((await landed(w, name)).sort(), [`designs.${name} is for agents from the first day: ${NEEDS}`, `no agent can call slates.${name}: bind it, or say why in NOT_BY_AGENTS`])
  }
  assert.deepEqual(await landed(await withActions(tryAction('designs.zzopen'), tryAction('slates.zzopen')), 'zzopen'), [])
  // each such action on main has its reason: none is counted as an agent's
  const refusing = boundActions(fullRegistry('cloud')).filter(refusesAgents).map((action) => action.id)
  const { bound } = await shared
  assert.ok(refusing.length > 0 && refusing.every((id) => !bound.has(id)), refusing.join(', '))
})

test('fixture: a surface that drops a method, a new Meteor method and entries that are no longer true all fail', async () => {
  const w = await shared
  const agents = [...w.bound].find((id) => id.startsWith('slates.'))
  const surfaces = { ...w.surfaces, OpenAPI: new Set([...w.surfaces.OpenAPI].filter((id) => id !== agents)) }
  assert.deepEqual(await added({ ...w, surfaces }), [`${agents} misses OpenAPI`])
  assert.deepEqual(await added({ ...w, outside: new Set([...w.outside, 'zzfixture.print']) }), ['zzfixture.print is a Meteor method and no action, so no agent has it: make it an action, or say why in OUTSIDE_THE_REGISTRY'])
  const quiet = words(NOT_IN_CHAT[0].actions)[0]
  assert.ok((await added({ ...w, chat: new Set([...w.chat, quiet]) })).includes(`Ask Slatebox reaches ${quiet} now: take it off NOT_IN_CHAT`))
  const stale = { ...TABLE, notByAgents: [...NOT_BY_AGENTS, { kind: 'gap', actions: agents, why: 'No reason.' }] }
  assert.deepEqual(await added({ ...w, table: stale }), ['gap (No reason.): a gap has the day it was written (since) and what closes it (closes)', `agents can call ${agents} now: take it off NOT_BY_AGENTS`])
  const persons = [...w.ids].find((id) => !w.bound.has(id))
  const empty = { ...TABLE, outside: [...OUTSIDE_THE_REGISTRY, { kind: 'covered', by: persons, methods: 'x.y', why: 'x' }] }
  assert.deepEqual(await added({ ...w, table: empty }), [`covered (x): covered by ${persons}, which no agent can call`, 'OUTSIDE_THE_REGISTRY names x.y, which is gone or an action now'])
})

test('fixture: Meteor.methods written any way is read, or named as unreadable; never passed over', () => {
  const file = 'web/app/server/methods/zzfixture.js'
  const reads = (source) => { const { methods, unread } = meteorMethods(root, { [file]: source }); return { names: methods.map(({ name }) => name), unread } }
  for (const source of [
    "Meteor.methods({ 'zz.one'() {} })",
    "const bag = {}; bag['zz.one'] = async () => 1; Meteor.methods(bag)",
    "const bag = {}; Object.assign(bag, { 'zz.one'() {} }); Meteor.methods(bag)",
    "Meteor['methods']({ 'zz.one'() {} })",
    "import { Meteor as M } from 'meteor/meteor'; M.methods({ 'zz.one'() {} })",
    "const M = Meteor; M.methods({ 'zz.one'() {} })",
    "let M; M = Meteor; const N = M; N.methods({ 'zz.one'() {} })",
    "import { onSlates } from '../teams/working-on.mjs'; Meteor.methods(onSlates({ 'zz.one'() {} }))",
  ]) assert.deepEqual(reads(source), { names: ['zz.one'], unread: [] }, source)
  for (const source of [
    "import { bag } from './more.mjs'; Meteor.methods(bag)",
    'const bag = makeMethods(); Meteor.methods(bag)',
    'const bag = {}; Object.assign(bag, more()); Meteor.methods(bag)',
    "const bag = { 'zz.one'() {}, ...more }; Meteor.methods(bag)",
    "const bag = { 'zz.one'() {} }; fill(bag); Meteor.methods(bag)",
    "const bag = { 'zz.one'() {} }; const same = bag; same['zz.two'] = 1; Meteor.methods(bag)",
    "export const bag = { 'zz.one'() {} }; Meteor.methods(bag)",
    'const bag = {}; for (const name of names) bag[name] = 1; Meteor.methods(bag)',
    'const bag = {}; Meteor.methods(bag)',
    'Meteor.methods(makeMethods())',
    "Meteor.methods(onSlates({ 'zz.one'() {} }))",
    "import { onSlates } from './more.mjs'; Meteor.methods(onSlates({ 'zz.one'() {} }))",
    "import { onSlates } from '../teams/working-on.mjs'; Meteor.methods(onSlates(more()))",
    "const { methods } = Meteor; methods({ 'zz.one'() {} })",
    "const define = Meteor.methods; define({ 'zz.one'() {} })",
    "Meteor.methods.call(Meteor, { 'zz.one'() {} })",
    "export const wire = (M) => M.methods({ 'zz.one'() {} })",
    'wire(Meteor)',
    "const { Meteor: M } = globalThis; M.methods({ 'zz.one'() {} })",
  ]) assert.deepEqual(reads(source).unread, [`${file}:1`], source)
})
