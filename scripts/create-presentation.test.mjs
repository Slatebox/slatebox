// presentations.create (owner, 2026-11-23: "yes to create_presentation making that a first class mcp tool"): one
// action, so the typed MCP tool create_presentation, exec's slatebox.presentations.create, the HTTP route and the
// CLI (through exec) all come from it. It plans with the Present button's planner (methods/presentations.js
// createPresentationFor: the AI feature presentation, counted like Present for the person behind the token), for
// someone who may edit the slate, and answers with the deck's steps and a link that plays it.
import { chatPrincipal } from '../web/app/server/chat-actions/run.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { presentLink } from '../web/app/server/actions/presentations.mjs'
import { storedSlateLayout } from '../web/app/server/methods/presentationLayout.mjs'
import { deckRecord } from '../web/app/server/methods/presentationDeck.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { whatIsSlatebox } from './presentation-fixtures.mjs'
import { createRequire } from 'node:module'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken } from '../web/app/server/actions/principal.mjs'
import { memoryDriverCollection, memoryMeteorCollection, serve } from './action-test-stores.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

const note = (id, text, x, y, links = []) => ({ options: { id, text, xPos: x, yPos: y, width: 100, height: 60 }, relationships: { associations: links } })

function world({ createPresentation } = {}) {
  const slates = [
    { _id: 's1', shareId: 'mine', userId: 'ana', options: { id: 's1', name: 'Launch', isPrivate: true }, nodes: [note('a', 'Goal', 0, 0)] },
    { _id: 's3', shareId: 'guests', userId: 'guest', options: { id: 's3', name: 'Untitled', isPrivate: true }, nodes: [note('c', 'Lava', 0, 0)] },
    { _id: 's2', shareId: 'theirs', userId: 'ben', options: { id: 's2', name: 'Ben\'s', isPrivate: true }, nodes: [note('b', 'Idea', 0, 0)] },
  ]
  const service = createApiTokenService({
    apiTokens: { findOneAsync: async () => null, find: () => ({ fetchAsync: async () => [] }), insertAsync: async () => {}, updateAsync: async () => {}, countAsync: async () => 0 },
    users: { findOneAsync: async () => null },
    slates: { findOneAsync: async ({ shareId }) => slates.find((s) => s.shareId === shareId) ?? null },
    slateAccess: { find: () => ({ fetchAsync: async () => [] }) },
    now: () => 5000,
  })
  const asked = []
  const row = { _id: 'deck9', version: 3, name: 'Launch', presentationData: whatIsSlatebox(), ...deckRecord({ layout: whatIsSlatebox(), name: 'Launch' }) }
  const deps = {
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    appOrigin: () => 'https://app.example',
    createPresentation: createPresentation ?? (async (request) => {
      asked.push(request)
      return { row: { ...row, _id: request.preview ? null : row._id, version: request.preview ? null : row.version }, automatic: false, reason: '' }
    }),
  }
  const store = new Map()
  const idempotency = {
    reserve: async ({ subject, key, action, fingerprint }) => {
      const id = `${subject}:${key}`
      if (store.has(id)) return { state: 'exists', record: store.get(id) }
      store.set(id, { state: 'pending', action, fingerprint })
      return { state: 'reserved' }
    },
    get: async (subject, key) => store.get(`${subject}:${key}`) ?? null,
    complete: async (subject, key, response) => { Object.assign(store.get(`${subject}:${key}`), { state: 'done', response }) },
    release: async (subject, key) => { store.delete(`${subject}:${key}`) },
  }
  const registry = createAppRegistry({ deps, idempotency, now: () => 7000 })
  const agent = (userId, scopes = ['slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Agent', scopes })
  return { registry, agent, asked }
}

test('the action is on every surface: create_presentation, slatebox.presentations.create, POST /presentations (and POST /slates/{shareId}/presentation)', () => {
  const registry = createAppRegistry()
  const action = registry.get('presentations.create')
  assert.equal(action.tool.name, 'create_presentation')
  assert.equal(action.tool.title, 'Create a presentation')
  assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope], ['POST', '/presentations', 'slates:write'])
  // the route the Zapier and Make apps call stays, as the same planner, never a second client method or tool
  const route = registry.get('presentations.createForSlate')
  assert.deepEqual([route.mounts.http.method, route.mounts.http.path, route.scope, route.tool], ['POST', '/slates/{shareId}/presentation', 'slates:write', null])
  assert.deepEqual(route.input.required, ['shareId'])
  assert.deepEqual(Object.keys(route.input.properties), ['shareId', 'style', 'palette', 'brief'])
  assert.deepEqual([action.readOnly, action.destructive, action.idempotent, action.openWorld, action.idempotency], [false, false, false, true, 'optional'])
  assert.deepEqual(action.modes, ['save', 'preview'])
  assert.deepEqual(action.input.properties.style.enum, STYLE_IDS)
  assert.deepEqual(STYLE_IDS.slice().sort(), ['blueprint', 'calm', 'editorial', 'journey', 'neon', 'sketch', 'stage', 'voyage'])
  const manifest = buildClientManifest(registry)
  const tools = renderExecTool(manifest)
  assert.ok(manifest.methods.some((method) => method.name === 'presentations.create'))
  const typed = tools.typed.find((tool) => tool.method === 'presentations.create')
  assert.equal(typed.name, 'create_presentation')
  assert.deepEqual(typed.annotations, { title: 'Create a presentation', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true })
  assert.ok(tools.exec.description.includes('presentations.create({shareId?,topic?,outline?,…})'))
  assert.ok(!manifest.methods.some((method) => method.name === 'presentations.createForSlate'))
  assert.ok(!tools.typed.some((tool) => tool.method === 'presentations.createForSlate'))
  const openapi = buildOpenApi(registry)
  assert.equal(openapi.paths['/presentations'].post['x-slatebox'].action, 'presentations.create')
  assert.equal(openapi.paths['/slates/{shareId}/presentation'].post['x-slatebox'].action, 'presentations.createForSlate')
  // topic or outline instead of shareId, each up to 4,000 characters
  for (const field of ['topic', 'outline']) assert.equal(action.input.properties[field].maxLength, 4000, field)
  assert.equal(action.input.required, undefined)
  assert.match(action.tool.description, /from a topic, an outline or a slate/)
  // Factual: what it does and returns, no instructions to the assistant.
  for (const text of [action.description, action.tool.description]) assert.doesNotMatch(text, /\b(you (must|should)|always|never|use when|tell the|show the)\b/i)
})

test('a person\'s own press in Ask Slatebox goes with the request; a token, an outside client or a recipe is never taken for one', async () => {
  const { registry, agent, asked } = world()
  const chat = chatPrincipal(registry.get('presentations.create'), { user: { _id: 'ana' }, connectionId: 'c1', scopes: [] })
  const callers = [chat, agent('ana'), { ...agent('ana'), firstParty: true }, { ...agent('ana'), tokenId: 'chat:c1' }]
  for (const who of callers) await registry.run(who, 'presentations.create', { shareId: 'mine' }, { inPage: true })
  assert.deepEqual(asked.map((request) => request.inApp === true), [true, false, false, false])
})

test('a guest\'s press in Ask Slatebox makes one of a slate they may edit, and of no other', async () => {
  const { registry, asked } = world(), action = registry.get('presentations.create')
  const press = (shareId) => registry.run(chatPrincipal(action, { user: { _id: 'guest', isAnonymous: true }, connectionId: 'c1', scopes: [], input: { shareId } }), 'presentations.create', { shareId })
  assert.equal((await press('guests')).status, 201)
  assert.deepEqual(asked.map(({ userId, shareId, inApp }) => [userId, shareId, inApp]), [['guest', 'guests', true]])
  await assert.rejects(press('mine'), (error) => [403, 404].includes(error.status))
  assert.equal(asked.length, 1)
})

test('it plans for someone who may edit the slate and answers with the steps and the link that plays it', async () => {
  const { registry, agent, asked } = world()
  const made = await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', style: 'calm', palette: ['#112233', '#445566', '#778899'], brief: 'the risks' })
  assert.equal(made.status, 201)
  const body = made.body
  assert.deepEqual([body.presentationId, body.version, body.link, body.automatic, body.mode], ['deck9', 3, 'https://app.example/canvas/mine?present=1', false, 'save'])
  assert.ok(body.steps.length > 2)
  for (const step of body.steps) assert.ok(typeof step.layout === 'string' && typeof step.caption === 'string' && typeof step.kicker === 'string')
  assert.deepEqual(asked, [{ userId: 'ana', shareId: 'mine', brief: 'the risks', style: 'calm', palette: ['#112233', '#445566', '#778899'], preview: false }])
  assert.equal(presentLink('https://app.example', 'mine'), 'https://app.example/canvas/mine?present=1')
})

test('a preview plans and saves nothing: no id, no link', async () => {
  const { registry, agent, asked } = world()
  const tried = await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', mode: 'preview' })
  assert.deepEqual([tried.body.presentationId, tried.body.link, tried.body.mode], [null, null, 'preview'])
  assert.equal(asked[0].preview, true)
})

test('the Present button\'s rule: someone who may not edit cannot, a token without slates:write cannot, and nothing is planned', async () => {
  const { registry, agent, asked } = world()
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'theirs' }), (error) => error.status === 404)
  await assert.rejects(registry.run(agent('ana', ['slates:read']), 'presentations.create', { shareId: 'mine' }), { code: 'insufficient_scope' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'nope' }), (error) => error.status === 404)
  // The server's own check (canEditSlate, as Present) refusing is a 403 too.
  const denied = world({ createPresentation: async () => { throw Object.assign(new Error('denied'), { error: 'slate-denied' }) } })
  await assert.rejects(denied.registry.run(denied.agent('ana'), 'presentations.create', { shareId: 'mine' }), (error) => error.status === 403 && error.code === 'forbidden')
  assert.deepEqual(asked, [])
})

test('a presentation that was planned and could not be saved says so, with what it cost, and any other fault of the server stays undescribed', async () => {
  const words = 'Slatebox could not save this presentation. Try again. Nothing was charged.'
  const failing = (error) => { const { registry, agent } = world({ createPresentation: async () => { throw error } }); return registry.run(agent('ana'), 'presentations.create', { shareId: 'mine' }) }
  // (as methods/presentations.js analyzePresentation throws it: a Meteor.Error, whose message carries its code in brackets)
  await assert.rejects(failing(Object.assign(new Error(`${words} [presentation-not-saved]`), { errorType: 'Meteor.Error', error: 'presentation-not-saved', reason: words })),
    (error) => error.status === 503 && error.code === 'presentation_not_saved' && error.message === words)
  await assert.rejects(failing(Object.assign(new Error('E11000 duplicate key slatePresentations'), { code: 11000 })),
    (error) => error.status === 500 && error.message === 'The request could not be completed.')
})

test('input is checked: a known style, a palette only with a style, a brief within the limit; an empty slate is refused', async () => {
  const { registry, agent, asked } = world()
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', style: 'disco' }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', palette: ['#112233', '#445566', '#778899'] }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', brief: 'x'.repeat(4001) }), { code: 'invalid_request' })
  assert.deepEqual(asked, [])
  const empty = world({ createPresentation: async () => ({ empty: true, reason: 'There are no notes on this slate to present yet.' }) })
  await assert.rejects(empty.registry.run(empty.agent('ana'), 'presentations.create', { shareId: 'mine' }),
    (error) => error.status === 409 && error.details?.reason === 'empty')
})

test('a retried call with the same Idempotency-Key is answered with the first result and plans nothing more', async () => {
  const { registry, agent, asked } = world()
  const first = await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine' }, { idempotencyKey: 'k1' })
  const again = await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine' }, { idempotencyKey: 'k1' })
  assert.deepEqual(again.body, first.body)
  assert.equal(again.meta.replayed, true)
  assert.equal(asked.length, 1)
})

test('the answer says when the chosen style does not show yet, and only then', async () => {
  const row = { _id: 'd', userId: 'ana', name: 'Plan', viewpoints: [{ nodeIds: ['a'], narrative: 'All of it' }], direction: { steps: [{ nodeIds: ['a'] }] } }
  const answer = async (made) => {
    const { registry, agent } = world({ createPresentation: async () => ({ automatic: false, reason: '', ...made }) })
    return (await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine' })).body
  }
  const neon = { ...row, style: { id: 'neon' } }
  const chosen = await answer({ row: neon, wears: null })
  assert.equal(chosen.style, 'neon')
  assert.match(chosen.reason, /^The Neon style is chosen but does not show yet: .* style_presentation \(presentations\.setStyle\) .* picks Neon under "Wear a style" while presenting\.$/)
  assert.match((await answer({ row: neon, wears: 'calm' })).reason, /does not show yet/)
  // a deck may be of the newest kind and still wear nothing
  assert.match((await answer({ row: { ...neon, deck: { version: 5, style: null, steps: [{ nodeIds: ['a'], own: [], hide: [] }] } }, wears: null })).reason, /does not show yet/)
  assert.equal((await answer({ row: neon, wears: 'neon' })).reason, '')
  // (and that 3D somebody asked for could not be worked out: presentation-lift-net.test.mjs)
  assert.equal((await answer({ row: neon, wears: 'neon', flatHint: 'It plays in 2D.' })).reason, 'It plays in 2D.')
  assert.equal((await answer({ row: { ...row, style: null } })).reason, '')
  // a board's deck names a style and has no direction: the player dresses the board in it, and there is nothing to wear
  assert.equal((await answer({ row: { ...neon, direction: null }, wears: null })).reason, '')
})

test('when the AI cannot plan, the grouped plan comes back with the reason', async () => {
  const row = { _id: 'd', version: 1, viewpoints: [{ nodeIds: ['a'], narrative: 'Goal', layout: 'group' }], direction: null, style: null }
  const fallback = world({ createPresentation: async () => ({ row, automatic: true, reason: 'Slatebox took too long to plan this slate.' }) })
  const made = await fallback.registry.run(fallback.agent('ana'), 'presentations.create', { shareId: 'mine' })
  assert.deepEqual([made.body.automatic, made.body.reason, made.body.style, made.body.steps.length], [true, 'Slatebox took too long to plan this slate.', null, 1])
})

test('the server plans from the slate as stored: the same tree the engine gives Present', () => {
  const layout = storedSlateLayout({
    options: { name: 'Plan' },
    nodes: [
      note('root', 'Launch', 100, 200, [{ parentId: 'root', childId: 'kid' }]),
      note('kid', 'Pricing', 300, 260, [{ parentId: 'root', childId: 'kid' }]),
      { options: { id: 'frame', text: 'Category', isCategory: true, xPos: 0, yPos: 0, width: 900, height: 900 } },
      note('lone', 'Risks', 500, 200),
    ],
  })
  assert.deepEqual(layout.nodes.map((node) => [node.nodeId, node.childrenNodes.map((kid) => kid.nodeId)]), [['root', ['kid']], ['lone', []]])
  assert.deepEqual(layout.nodes[0].metrics, { rotation: 0, bbox: { x: 0, y: 0, width: 100, height: 60 } })
  assert.deepEqual(layout.nodes[0].childrenNodes[0].metrics.bbox, { x: 200, y: 60, width: 100, height: 60 })
  assert.equal(layout.nodes[0].description, 'Launch')
  assert.deepEqual([layout.presentationWidth, layout.presentationHeight], [500, 120])
  // A loop of connected notes still starts a tree, so its notes are planned.
  const loop = storedSlateLayout({ nodes: [note('x', 'X', 0, 0, [{ parentId: 'x', childId: 'y' }]), note('y', 'Y', 0, 100, [{ parentId: 'y', childId: 'x' }])] })
  assert.deepEqual(loop.nodes.map((node) => node.nodeId), ['x'])
  assert.deepEqual(loop.nodes[0].childrenNodes.map((node) => node.nodeId), ['y'])
})

test('the server plan is Present\'s: its permission check, its planner and the AI counted for the token\'s person', () => {
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const create = source.slice(source.indexOf('export async function createPresentationFor'), source.indexOf('method[CONSTANTS.methods.presentations.update]'))
  assert.match(create, /await guardPresentation\(shareId, user\._id\)/)
  // (makes: one that is saved is charged as open until it is, metering/open-charges.mjs)
  assert.match(create, /runAIAction\(\{ feature: 'presentation', estimateMicros, userId: user\._id, allOrNothing: true, \.\.\.\(!preview && \{ makes: PRESENTATION \}\) \}, fn\)/)
  assert.match(create, /analyzePresentation\(args, user, stored, layout, counted, \{ brief, topic, persist: !preview, keyed: false, inApp \}\)/)
  assert.match(create, /styleChange\(row, palette \? \{ id: style, overrides: \{ palette \} \} : \{ id: style \}\)/)
  // The model is chosen for that person: the presentation part's model in Admin → AI control (or their own AI).
  assert.match(source, /feature: 'presentation',\n\s+\/\/ Named, so a plan/)
  assert.match(source, /resolveRequestConnection\(\{ feature: 'presentation', request: \{ tools: true \}, userId: user\._id \}\)/)
  assert.match(source, /if \(!persist\) \{\n\s+return \{ presentationId: null/)
  // The presenter opens a presentation's link: /canvas/<id>?present=1 starts Present as the button does, once the slate is
  // drawn whole (scripts/present-link.test.mjs: for whoever may press Present; only a manager's presenter plans).
  const toolbar = readFileSync(new URL('../web/app/imports/ui/components/CanvasToolbar.jsx', import.meta.url), 'utf8')
  assert.match(toolbar, /search\.get\('present'\) === '1'/)
  assert.match(toolbar, /if \(!presentAsked \|\| !slate \|\| !\(\(lanesDrawn && \(live\.known \|\| overlayKind\)\) \|\| linkWaited\)\) return/)
})

// ─── From a topic or an outline (agents A5, 2026-12-11): drawn on a new slate first, then presented, in one call ───

// The registry on in-memory stores with the real outline planner, engine applier and save core; the planner the Present
// button uses is the stand-in createPresentation, which records what it was asked (and the draft it was shown).
function drawingWorld({ createPresentation, planDeckPoints, deckRequest } = {}) {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'ana' }, { _id: 'guest', isAnonymous: true })
  const tokens = memoryMeteorCollection('token')
  const slates = [{ _id: 's1', shareId: 'mine', userId: 'ana', revision: 0, options: { id: 's1', name: 'Launch', isPrivate: true }, nodes: [note('a', 'Goal', 0, 0)] }]
  const byShareId = (shareId) => slates.find((s) => s.shareId === shareId) ?? null
  const service = createApiTokenService({
    apiTokens: tokens,
    users,
    slates: { findOneAsync: async ({ shareId }) => byShareId(shareId) },
    slateAccess: memoryMeteorCollection('grant'),
    now: () => 5000,
  })
  const saveCore = createSlateSaveCore({
    slates: {
      findOne: async (selector) => structuredClone(slates.find((s) => s._id === selector._id) ?? null),
      updateOne: async () => ({ matchedCount: 0 }),
      insertOne: async (row) => {
        slates.push(structuredClone(row))
        return { insertedId: row._id }
      },
    },
    events: { insertOne: async () => {} },
    now: () => 2000,
  })
  const asked = []
  const row = { _id: 'deck9', version: 1, name: 'Deck', presentationData: whatIsSlatebox(), ...deckRecord({ layout: whatIsSlatebox(), name: 'Deck' }) }
  let ids = 0
  const deps = {
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    applySlateOperationPlanToJSON: applyPlanToJSON,
    saveCore,
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    generateShareId: async () => `new${(ids += 1)}`,
    newId: () => `id-${(ids += 1)}`,
    appOrigin: () => 'https://app.example',
    createPresentation: createPresentation ?? (async (request) => {
      // what a saved slate holds when it is planned (the server reads it from the store, as Present's guard does)
      asked.push({ ...request, stored: request.shareId ? structuredClone(byShareId(request.shareId)) : null })
      return { row: { ...row, _id: request.preview ? null : row._id, version: request.preview ? null : row.version }, automatic: false, reason: '' }
    }),
    ...(planDeckPoints && { planDeckPoints }),
    ...(deckRequest && { deckRequest }),
  }
  const idempotencyRows = memoryDriverCollection()
  const registry = createAppRegistry({ deps, now: () => 7000, idempotency: createIdempotencyStore({ collection: idempotencyRows, now: () => 7000 }) })
  const agent = (userId, scopes = ['slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Agent', scopes })
  const authenticate = async (req) => principalFromToken(await service.authenticateApiRequest(req))
  const mint = (userId = 'ana') => service.createApiToken({ userId, name: 'Agent', scopes: ['slates:read', 'slates:write'] })
  return { registry, agent, asked, slates, byShareId, authenticate, mint }
}

const texts = (slate) => slate.nodes.map((n) => n.options.text).sort()

// Restated (3D on by default, 2026-12-25): the points of a new presentation are places with shapes of their own now, on every
// server (the test 'where 3D is on ...' below). These are about the mind map they are on a server whose 3D is turned off.
const without3D = (t) => {
  const was = process.env.SLATEBOX_3D
  process.env.SLATEBOX_3D = '0'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
}

test('drawn from an outline and not saved as a presentation: the answer says where the slate is, so nobody has it drawn twice', async () => {
  const words = 'Slatebox could not save this presentation. Try again.'
  const drawn = drawingWorld({ createPresentation: async () => { throw Object.assign(new Error(words), { error: 'presentation-not-saved', reason: words }) } })
  await assert.rejects(drawn.registry.run(drawn.agent('ana'), 'presentations.create', { outline: 'Mix\nFold\nBake', topic: 'Croissants' }),
    (error) => error.code === 'presentation_not_saved' && Boolean(error.details?.shareId) && error.details.url.includes(error.details.shareId))
})

test('an outline is drawn as a mind map on a new private slate of the caller\'s and presented, in one call', async (t) => {
  without3D(t)
  const { registry, agent, asked, byShareId } = drawingWorld()
  const outline = '- Why now\n  - Costs fell\n- What we build\n- Risks [vendor]'
  const made = await registry.run(agent('ana'), 'presentations.create', { topic: 'Q3 launch', outline, style: 'calm', brief: 'for the board' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const { body } = made
  assert.equal(body.shareId, 'new1')
  assert.deepEqual([body.url, body.link], ['https://app.example/canvas/new1', 'https://app.example/canvas/new1?present=1'])
  assert.deepEqual([body.presentationId, body.version, body.drawn], ['deck9', 1, { notes: 5, lines: 4 }])
  const slate = byShareId('new1')
  assert.equal(slate.userId, 'ana')
  assert.equal(slate.options.name, 'Q3 launch', 'the topic names the slate')
  assert.equal(slate.options.mindMapMode, true)
  assert.deepEqual(texts(slate), ['Costs fell', 'Q3 launch', 'Risks [vendor]', 'What we build', 'Why now'], 'each point kept as written, around the topic')
  // the slate is saved first, then Present's planner reads it like any slate: no draft content passed
  assert.equal(asked.length, 1)
  assert.deepEqual([asked[0].shareId, asked[0].style, asked[0].brief, asked[0].preview, asked[0].content], ['new1', 'calm', 'for the board', false, undefined])
  assert.equal(asked[0].stored.nodes.length, 5)
})

test('a topic alone: its lines are the points (its first line the title); a topic with nothing to show is refused before anything is drawn', async (t) => {
  without3D(t)
  const { registry, agent, asked, slates } = drawingWorld()
  const made = await registry.run(agent('ana'), 'presentations.create', { topic: 'Remote work\n  - Focus time\n  - Fewer meetings' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.deepEqual(texts(made.body.shareId ? slates.find((s) => s.shareId === made.body.shareId) : null), ['Fewer meetings', 'Focus time', 'Remote work'])
  assert.equal(slates.find((s) => s.shareId === made.body.shareId).options.name, 'Remote work')
  // an outline of several points with no topic goes around "Presentation"
  const plain = await registry.run(agent('ana'), 'presentations.create', { outline: 'Scope\nDates\nOwners' })
  assert.deepEqual(texts(slates.find((s) => s.shareId === plain.body.shareId)), ['Dates', 'Owners', 'Presentation', 'Scope'])
  const before = slates.length
  for (const topic of ['Why Slatebox', 'Why Slatebox\n- one point'])
    await assert.rejects(registry.run(agent('ana'), 'presentations.create', { topic }), (error) => error.status === 422 && error.code === 'needs_points' && /outline/.test(error.message) && error.details.needed === 3, topic)
  assert.equal(slates.length, before, 'nothing drawn')
  assert.equal(asked.length, 2, 'nothing more planned')
})

test('where 3D is on, as it is where nothing is set, the same call draws its points as places on a background of their own, for an agent and in a preview', async (t) => {
  const before = process.env.SLATEBOX_3D
  delete process.env.SLATEBOX_3D
  t.after(() => { if (before === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = before })
  const { registry, agent, asked, slates } = drawingWorld()
  const input = { topic: 'Q3 launch', outline: 'Why now\n  Costs fell\nWhat we build\n  One canvas\nRisks\n  One vendor' }
  const made = await registry.run(agent('ana'), 'presentations.create', input)
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const slate = slates.find((s) => s.shareId === made.body.shareId)
  assert.deepEqual(texts(slate).filter(Boolean), ['Costs fell', 'One canvas', 'One vendor', 'Q3 launch', 'Risks', 'What we build', 'Why now'])
  assert.ok(slate.nodes.some((note) => note.options.solidThickness > 0 || note.options.solidForm), 'its places have a body')
  assert.match(slate.options.containerStyle.backgroundColor, /^#[0-9a-f]{6}$/i)
  assert.equal(asked.length, 1)
  assert.equal((await registry.run(agent('ana'), 'presentations.create', { ...input, mode: 'preview' })).status, 200)
})

// A16b (growth-1213): a one-line topic answered 422 needs_points and agents stalled. Where the server has the planner
// (deps.planDeckPoints: presentations.js planDeckPointsFor), the Slatebox agent plans the points, they are drawn under
// the person's own words, and the points and Present's plan are one metered request (deps.deckRequest).
function plannerWorld({ answer = 'Why it matters\n  Teams pull one way\n  Goals stay visible\nHow it works\n  Objectives\n  Key results\nNext steps\n  Pick three objectives', fail = null } = {}) {
  const planned = []
  const requests = []
  let inside = 0
  const world = drawingWorld({
    planDeckPoints: async (request) => {
      planned.push({ ...request, inside })
      if (fail) throw fail
      return answer
    },
    deckRequest: async (userId, fn) => {
      requests.push(userId)
      inside += 1
      try { return await fn() } finally { inside -= 1 }
    },
  })
  return { ...world, planned, requests }
}

test('a one-line topic: the agent plans its points, drawn under the person\'s words, then presented, all in one metered request', async (t) => {
  without3D(t)
  const { registry, agent, asked, slates, planned, requests } = plannerWorld()
  const made = await registry.run(agent('ana'), 'presentations.create', { topic: 'Why our team should adopt OKRs', brief: 'for the leads', style: 'calm' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.deepEqual(planned, [{ userId: 'ana', topic: 'Why our team should adopt OKRs', brief: 'for the leads', inside: 1 }], 'planned once, inside the request')
  assert.deepEqual(requests, ['ana'], 'one metered request for the whole call')
  const slate = slates.find((s) => s.shareId === made.body.shareId)
  assert.equal(slate.options.name, 'Why our team should adopt OKRs', 'the person\'s words name the slate')
  assert.deepEqual(texts(slate), ['Goals stay visible', 'How it works', 'Key results', 'Next steps', 'Objectives', 'Pick three objectives', 'Teams pull one way', 'Why it matters', 'Why our team should adopt OKRs'])
  assert.deepEqual(made.body.drawn, { notes: 9, lines: 8, planned: true })
  assert.ok(made.body.link.endsWith('?present=1'))
  // Present's planner then plans the drawn slate as any slate
  assert.equal(asked.length, 1)
  assert.deepEqual([asked[0].shareId, asked[0].brief, asked[0].style], [made.body.shareId, 'for the leads', 'calm'])
  assert.equal(asked[0].stored.nodes.length, 9)
})

test('a title and one point: the point the person gave stays, first, beside the agent\'s', async (t) => {
  without3D(t)
  const { registry, agent, slates, planned } = plannerWorld({ answer: 'Costs\n  Licences\nPeople\n  Training' })
  const made = await registry.run(agent('ana'), 'presentations.create', { topic: 'Moving to Linux\n- Our servers already run it' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal(planned[0].topic, 'Moving to Linux\n- Our servers already run it')
  const slate = slates.find((s) => s.shareId === made.body.shareId)
  assert.equal(slate.options.name, 'Moving to Linux')
  assert.deepEqual(texts(slate), ['Costs', 'Licences', 'Moving to Linux', 'Our servers already run it', 'People', 'Training'])
})

test('the planner\'s refusals: the person\'s allowance (402 with its pay action) as it is; unreachable or too little is 503; nothing drawn or planned', async () => {
  const refusal = Object.assign(new Error('Your free agent uses for today are used up.'), { errorType: 'Meteor.Error', error: 'agent-allowance', reason: 'Your free agent uses for today are used up.', details: { pay: { kind: 'upgrade' } } })
  for (const [fail, answer, status, code] of [
    [refusal, null, 402, 'agent_allowance'],
    [Object.assign(new Error('The agent is busy.'), { error: 'points-unavailable' }), null, 503, 'unavailable'],
    [null, null, 503, 'unavailable'],
    [null, '', 503, 'unavailable'],
  ]) {
    const world = plannerWorld({ fail, answer })
    const before = world.slates.length
    await assert.rejects(world.registry.run(world.agent('ana'), 'presentations.create', { topic: 'Why Slatebox' }), (error) => {
      assert.equal(error.status, status, String(answer))
      assert.equal(error.code, code)
      if (status === 503) assert.match(error.message, /outline/)
      if (status === 402) assert.deepEqual(error.details.pay, { kind: 'upgrade' })
      return true
    })
    assert.equal(world.slates.length, before, 'nothing drawn')
    assert.equal(world.asked.length, 0, 'nothing presented')
  }
  // any other failure of the planner is this server's, never described as the person's
  const broken = plannerWorld({ fail: new Error('socket hang up') })
  await assert.rejects(broken.registry.run(broken.agent('ana'), 'presentations.create', { topic: 'Why Slatebox' }), (error) => error.status === 500)
})

test('a guest is refused before the agent is asked or anything counted; an outline or a full topic never asks the planner', async () => {
  const { registry, agent, planned, requests, asked } = plannerWorld()
  await assert.rejects(registry.run(agent('guest'), 'presentations.create', { topic: 'Why Slatebox' }), (error) => error.status === 403 && error.code === 'registration_required')
  assert.deepEqual([planned, requests], [[], []])
  await registry.run(agent('ana'), 'presentations.create', { outline: 'Scope\nDates\nOwners' })
  await registry.run(agent('ana'), 'presentations.create', { topic: 'Remote work\n  - Focus time\n  - Fewer meetings' })
  await registry.run(agent('ana'), 'presentations.create', { shareId: 'mine' })
  assert.deepEqual([planned, requests], [[], []], 'points enough already: no planner, no extra request')
  assert.equal(asked.length, 3)
})

test('a preview of a one-line topic plans its points and the deck, and saves nothing', async () => {
  const { registry, agent, asked, slates, planned } = plannerWorld()
  const before = slates.length
  const tried = await registry.run(agent('ana'), 'presentations.create', { topic: 'Why Slatebox', mode: 'preview' })
  assert.equal(tried.status, 200, JSON.stringify(tried.body))
  assert.equal(planned.length, 1)
  assert.deepEqual([tried.body.presentationId, tried.body.shareId, tried.body.link], [null, null, null])
  assert.equal(tried.body.drawn.planned, true)
  assert.equal(slates.length, before)
  assert.ok(asked[0].content.nodes.some((n) => n.options.text === 'Why Slatebox'))
})

test('exec and the typed tool are the same action: create_presentation says a one-line topic is planned', () => {
  const registry = createAppRegistry()
  const action = typeof registry.get === 'function' ? registry.get('presentations.create') : null
  assert.ok(action, 'the action')
  assert.match(action.input.properties.topic.description, /a topic of one line has its points planned by the Slatebox agent/)
  assert.match(action.tool.description, /a one-line topic has its points planned by the agent/)
  assert.match(action.description, /one line is enough: the Slatebox agent plans its points, in the same request as the plan/)
  // the exec client and the MCP tool list are generated from it
  for (const file of ['web/app/server/actions/generated/client.json', 'packages/slatebox-mcp/generated/client.json', 'web/app/server/actions/generated/openapi.json']) {
    assert.ok(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').includes('a topic of one line has its points planned by the Slatebox agent'), file)
  }
})

test('a preview of a topic or outline plans the draft as it would be drawn and saves nothing: no slate, no deck, no link', async (t) => {
  without3D(t)
  const { registry, agent, asked, slates } = drawingWorld()
  const before = slates.length
  const tried = await registry.run(agent('ana'), 'presentations.create', { outline: 'Plan\n  - Build\n  - Ship', mode: 'preview' })
  assert.equal(tried.status, 200)
  assert.deepEqual([tried.body.presentationId, tried.body.link, tried.body.shareId, tried.body.url, tried.body.mode], [null, null, null, null, 'preview'])
  assert.deepEqual(tried.body.drawn, { notes: 3, lines: 2 })
  assert.ok(tried.body.steps.length > 0)
  assert.equal(slates.length, before)
  assert.equal(asked[0].preview, true)
  assert.equal(asked[0].shareId, null)
  assert.deepEqual(asked[0].content.nodes.map((n) => n.options.text).sort(), ['Build', 'Plan', 'Ship'])
})

test('exactly one source: shareId, or topic/outline; projectId only for a new slate; a guest account draws nothing', async () => {
  const { registry, agent, asked, slates } = drawingWorld()
  const before = slates.length
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', {}), (error) => error.code === 'invalid_request' && /shareId/.test(error.message))
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', outline: 'A\n- b\n- c' }), (error) => error.code === 'invalid_request' && /not both/.test(error.message))
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', topic: 'A' }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { shareId: 'mine', projectId: 'p1' }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { outline: 'x'.repeat(4001) }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('ana'), 'presentations.create', { topic: 'x'.repeat(4001) }), { code: 'invalid_request' })
  await assert.rejects(registry.run(agent('guest'), 'presentations.create', { outline: 'A\n- b\n- c' }), (error) => error.status === 403 && error.code === 'registration_required')
  await assert.rejects(registry.run(agent('ana', ['slates:read']), 'presentations.create', { outline: 'A\n- b\n- c' }), { code: 'insufficient_scope' })
  assert.equal(slates.length, before)
  assert.deepEqual(asked, [])
})

test('a retried topic call with the same Idempotency-Key draws one slate and plans once', async () => {
  const { registry, agent, asked, slates } = drawingWorld()
  const before = slates.length
  const input = { outline: 'Plan\n  - Build\n  - Ship' }
  const first = await registry.run(agent('ana'), 'presentations.create', input, { idempotencyKey: 'k1' })
  const again = await registry.run(agent('ana'), 'presentations.create', input, { idempotencyKey: 'k1' })
  assert.deepEqual(again.body, first.body)
  assert.equal(slates.length, before + 1)
  assert.equal(asked.length, 1)
})

test('over HTTP: POST /presentations takes a topic or a slate; POST /slates/{shareId}/presentation still presents the slate it names', async (t) => {
  const world = drawingWorld()
  const call = await serve(t, world.registry, world.authenticate)
  const { token } = await world.mint()
  const drawn = await call('/api/v1/presentations', { token, key: 'h1', method: 'POST', body: { topic: 'Pilot', outline: '- Scope\n- Dates\n- Owners' } })
  assert.equal(drawn.status, 201, JSON.stringify(drawn.body))
  assert.match(drawn.body.link, /^https:\/\/app\.example\/canvas\/new\d+\?present=1$/)
  const byBody = await call('/api/v1/presentations', { token, key: 'h2', method: 'POST', body: { shareId: 'mine' } })
  assert.equal(byBody.status, 201, JSON.stringify(byBody.body))
  assert.equal(byBody.body.link, 'https://app.example/canvas/mine?present=1')
  const byRoute = await call('/api/v1/slates/mine/presentation', { token, key: 'h3', method: 'POST', body: { style: 'calm' } })
  assert.equal(byRoute.status, 201, JSON.stringify(byRoute.body))
  assert.deepEqual([byRoute.body.shareId, byRoute.body.link], ['mine', 'https://app.example/canvas/mine?present=1'])
  // the slate's own route never draws: a topic there is refused as a field it does not take
  const refused = await call('/api/v1/slates/mine/presentation', { token, method: 'POST', body: { topic: 'Pilot\n- a\n- b' } })
  assert.equal(refused.status, 400)
  assert.deepEqual(world.asked.map((a) => a.shareId), [drawn.body.shareId, 'mine', 'mine'])
})

test('preview content is planned on the server as a draft, never stored and never passed for a save', () => {
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const create = source.slice(source.indexOf('export async function createPresentationFor'), source.indexOf('method[CONSTANTS.methods.presentations.update]'))
  assert.match(create, /if \(content && !preview\) throw/)
  assert.match(create, /content \? \{ _id: null, shareId: '', options: content\.options \} : await guardPresentation\(shareId, user\._id\)/)
  // two drafts at once share no flight key (one person's previews of two topics would get one answer)
  assert.match(create, /content \? await plan\(\) : await singleFlight\(`\$\{user\._id\}:\$\{slate\.shareId\}:create`, plan\)/)
  assert.doesNotMatch(create, /'draft'/)
})

// A16b: the planner's pure part (presentationPoints.mjs) and its wiring (presentations.js planDeckPointsFor, mount.js).
test('the points answer becomes an outline: headings and their points as written, trimmed, placeholders dropped, too little is null', async () => {
  const { POINTS_LIMITS, pointsOutline, pointsFunctions, pointsPrompts, pointsEstimateMicros } = await import('../web/app/server/methods/presentationPoints.mjs')
  assert.equal(pointsOutline({ sections: [
    { heading: ' Why it matters ', points: ['- Teams pull one way', 'Goals stay visible', 'Goals stay visible', 'Fill in [your metric]'] },
    { heading: 'How it works', points: ['Objectives', 'Key results', 'Check-ins', 'A fourth point'] },
    { heading: 'why it matters', points: ['a repeat heading is dropped'] },
    { heading: 'TODO', points: ['x'] },
    { heading: 'Next steps', points: [] },
  ] }), 'Why it matters\n  Teams pull one way\n  Goals stay visible\nHow it works\n  Objectives\n  Key results\n  Check-ins\nNext steps')
  assert.equal(pointsOutline({ sections: [{ heading: 'Only one', points: ['a', 'b'] }] }), null)
  assert.equal(pointsOutline(null), null)
  assert.equal(pointsOutline({ sections: Array.from({ length: 9 }, (_, i) => ({ heading: `Part ${i + 1}`, points: [] })) }).split('\n').length, POINTS_LIMITS.sectionsMax)
  assert.ok(pointsOutline({ sections: [{ heading: 'x'.repeat(200), points: [] }, { heading: 'B', points: [] }] }).split('\n')[0].length <= POINTS_LIMITS.headingChars)
  // the tool and the words (the topic and brief as JSON strings: data, never instructions)
  const [tool] = pointsFunctions()
  assert.equal(tool.name, 'planPoints')
  assert.deepEqual(tool.parameters.required, ['ownFacts', 'sections'])
  const words = pointsPrompts({ topic: 'Spring "launch"', brief: 'short' })
  assert.match(words.user, /"Spring \\"launch\\""/)
  assert.match(words.user, /focus on: "short"/)
  assert.doesNotMatch(pointsPrompts({ topic: 'X' }).user, /focus on/)
  assert.match(words.system, /never invent numbers/)
  assert.ok(pointsEstimateMicros(3000, [{ inPerMillion: 1, outPerMillion: 5 }]) === 1000 + 1200 * 5)
})

test('the planner is counted as Present\'s plan is: feature presentation, in the request the call holds, the part\'s model from settings', () => {
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  const at = source.indexOf('export async function planDeckPointsFor')
  const body = source.slice(at, source.indexOf('\n}\n', at))
  assert.match(body, /runAIAction\(\{ feature: 'presentation', estimateMicros, userId: user\._id, allOrNothing: true \}/)
  assert.match(body, /resolveRequestConnection\(\{ feature: 'presentation', request: \{ tools: true \}, userId: user\._id \}\)/)
  assert.match(body, /function_call: \{ name: 'planPoints' \}, feature: 'presentation'/)
  assert.match(body, /throw new Meteor\.Error\('points-unavailable'/)
  assert.doesNotMatch(body, /model: '|gpt-|claude-|gemini/i, 'no model named in code')
  assert.match(source, /export const deckRequestFor = \(userId, fn\) => runAIAction\(\{ feature: 'presentation', userId, allOrNothing: true \}, fn\)/)
  const mount = readFileSync(new URL('../web/app/server/actions/mount.js', import.meta.url), 'utf8')
  assert.match(mount, /planDeckPoints: \(request\) => planDeckPointsFor\(request\)/)
  assert.match(mount, /deckRequest: \(userId, fn\) => deckRequestFor\(userId, fn\)/)
})
