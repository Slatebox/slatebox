// Conversational parity guard (owner, 2026-12-04): anything a person can do on the slate UI they can do by plain
// conversation in Ask Slatebox, and an outside agent can do over MCP, exec and the API, with the person's click
// kept for consent and outward writes. Modeled on scripts/agent-parity.test.mjs. One data table,
// scripts/conversational-parity.table.mjs; this test fails when:
//   1. an integrations gallery card or a place entry exists with no row;
//   2. a row has neither (askIntent and mcpTool) nor (personOnlyReason and a handoff);
//   3. a row's actionId is not in the registry;
//   4. a row's mcpTool is not in the advertised manifest (what hosted /mcp, exec and GET /api/v1/client.json serve);
//   and when a row's askIntent is neither an Ask Slatebox route that exists nor a chat-intents row.
// A row marked pending (a parity unit not landed yet) has its missing parts reported, not failed.
// Run: node --test scripts/conversational-parity.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { servedClient, fullRegistry } from './advertised-surface.mjs'
import { BUILT_ROUTES, ROWS, UNITS } from './conversational-parity.table.mjs'
import { GALLERY, NATIVE_CARDS, OWN_ADDRESS_CARDS } from '../enterprise/common/gallery.mjs'
import { entryIdOf } from '../enterprise/common/places.mjs'

const root = new URL('../', import.meta.url)
const INTENTS_DIR = new URL('web/app/imports/api/common/chat-intents/', root)

// Ask Slatebox's intents (U1's contract: INTENT_ROWS, exported from chat-intents/), once that directory exists.
async function loadIntentRows() {
  if (!existsSync(INTENTS_DIR)) return null
  const rows = []
  for (const file of readdirSync(INTENTS_DIR).filter((name) => /\.m?js$/.test(name) && !/\.test\./.test(name))) {
    const mod = await import(new URL(file, INTENTS_DIR))
    if (Array.isArray(mod.INTENT_ROWS)) rows.push(...mod.INTENT_ROWS)
  }
  return rows
}

const routeBuilt = (route) => (BUILT_ROUTES[route] ?? []).length > 0 &&
  BUILT_ROUTES[route].every(([file, marker]) => existsSync(new URL(file, root)) && readFileSync(new URL(file, root), 'utf8').includes(marker))

const allCards = () => {
  const seen = new Map()
  for (const card of [...GALLERY, ...NATIVE_CARDS, ...OWN_ADDRESS_CARDS]) if (!seen.has(card.id)) seen.set(card.id, card)
  return [...seen.values()]
}

const isActionHandoff = (handoff) => /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/.test(handoff)
const handoffKind = (handoff) => (typeof handoff !== 'string' || !handoff ? null : handoff.startsWith('/') ? 'link' : handoff.startsWith('card:') ? 'card' : isActionHandoff(handoff) ? 'action' : null)

/**
 * The parity check, pure: { failures, pending, stale }. cards: gallery cards (with places); registryIds and toolNames:
 * what exists; intentIds: Ask Slatebox's chat-intents ids (null before U1 lands); routeBuilt(route) -> boolean.
 */
export function checkParity({ rows, cards, registryIds, toolNames, intentIds, routeBuilt: isRoute }) {
  const failures = []
  const pending = []
  const stale = []
  const units = new Set(Object.values(UNITS))
  // 1. every gallery card and place entry has a row
  const coveredCards = new Set(rows.map((row) => row.galleryCard).filter(Boolean))
  const coveredEntries = new Set(rows.map((row) => row.placeEntry).filter(Boolean))
  for (const card of cards) {
    if (!coveredCards.has(card.id)) failures.push(`gallery card ${card.id} has no row in scripts/conversational-parity.table.mjs`)
    for (const entry of card.places ?? []) {
      const id = entryIdOf(card.id, entry.key)
      if (!coveredEntries.has(id)) failures.push(`place entry ${id} (${entry.place}) has no row`)
    }
  }
  const cardIds = new Set(cards.map((card) => card.id))
  for (const row of rows) {
    const label = row.uiAction
    if (row.galleryCard && !cardIds.has(row.galleryCard)) failures.push(`${label}: gallery card ${row.galleryCard} no longer exists (drop the row)`)
    if (row.pending !== undefined && !units.has(row.pending)) failures.push(`${label}: pending '${row.pending}' is not a parity unit`)
    // 2. a plan: Ask plus MCP, or a person-only reason plus a handoff
    const conversational = Boolean(row.askIntent && row.mcpTool)
    const handedOver = Boolean(row.personOnlyReason && handoffKind(row.handoff))
    if (!conversational && !handedOver) failures.push(`${label}: no plan (needs askIntent and mcpTool, or personOnlyReason and a handoff link, action or card)`)
    if (row.handoff !== undefined && !handoffKind(row.handoff)) failures.push(`${label}: handoff '${row.handoff}' is not a link, an action id or card:<name>`)
    // a connect link must open something: IntegrationsPage.jsx opens ?connect=<id> only for a gallery card with an MCP address
    const connectId = handoffKind(row.handoff) === 'link' ? /[?&]connect=([^&]+)/.exec(row.handoff)?.[1] : null
    if (connectId && !cards.some((card) => card.id === connectId && /^https:\/\//.test(card.url || '')))
      failures.push(`${label}: handoff ${row.handoff} opens nothing (no gallery card ${connectId} with an MCP address); hand over integrations.connectLink`)
    if (row.actionId === null && !row.personOnlyReason) failures.push(`${label}: no actionId needs a personOnlyReason (a client-only step)`)
    if (!row.card) failures.push(`${label}: names no card`)
    // 3, 4 and the Ask intent: what is missing fails, unless the row is pending
    const missing = []
    if (row.actionId && !registryIds.has(row.actionId)) missing.push(`actionId ${row.actionId} is not in the registry`)
    if (row.mcpTool && !toolNames.has(row.mcpTool)) missing.push(`mcpTool ${row.mcpTool} is not in the advertised manifest`)
    if (handoffKind(row.handoff) === 'action' && !registryIds.has(row.handoff)) missing.push(`handoff action ${row.handoff} is not in the registry`)
    if (row.askIntent) {
      const built = row.askIntent.startsWith('route:') ? isRoute(row.askIntent) : Boolean(intentIds?.has(row.askIntent))
      if (!built) missing.push(row.askIntent.startsWith('route:') ? `Ask route ${row.askIntent} is not in the source` : `Ask intent ${row.askIntent} is not a chat-intents row`)
    }
    if (missing.length && row.pending) pending.push(`${row.pending}: ${label}: ${missing.join('; ')}`)
    else if (missing.length) failures.push(`${label}: ${missing.join('; ')}`)
    else if (row.pending) stale.push(`${label} is built: drop pending '${row.pending}'`)
  }
  return { failures, pending, stale }
}

async function world() {
  // with 3D on: a row for it is a row, though a server without it has neither the button nor the action
  const registry = fullRegistry('cloud', { solids: true, sound: true })
  const served = servedClient('cloud', { solids: true, sound: true })
  const intentRows = await loadIntentRows()
  return {
    rows: ROWS,
    cards: allCards(),
    registryIds: new Set(registry.list().map((action) => action.id)),
    toolNames: new Set(served.typed.map((tool) => tool.name)),
    intentIds: intentRows ? new Set(intentRows.map((row) => row.intent ?? row.id).filter(Boolean)) : null,
    routeBuilt,
  }
}

test('every UI action has a conversational plan: Ask Slatebox, MCP, or the person\'s click with a handoff', async (t) => {
  const w = await world()
  if (!w.intentIds) t.diagnostic('web/app/imports/api/common/chat-intents/ does not exist yet (U1): every non-route Ask intent is pending')
  const { failures, pending, stale } = checkParity(w)
  for (const line of pending) t.diagnostic(`pending ${line}`)
  for (const line of stale) t.diagnostic(`stale pending: ${line}`)
  t.diagnostic(`${ROWS.length} rows; ${pending.length} pending; ${ROWS.length - pending.length} built`)
  assert.deepEqual(failures, [])
})

test('the Ask Slatebox routes the table counts as built exist in the source', () => {
  for (const route of Object.keys(BUILT_ROUTES)) assert.ok(routeBuilt(route), route)
})

test('the table covers the owner\'s three examples', () => {
  const find = (fn) => ROWS.find(fn)
  assert.ok(find((row) => row.placeEntry === 'canva.canva-design' && row.askIntent === 'export.saveTo'), 'export to Canva')
  assert.ok(find((row) => row.placeEntry === 'canva.canva-import' && row.card === 'picker'), 'import from Canva shows a picker')
  const posthog = find((row) => row.galleryCard === 'posthog')
  assert.equal(posthog.card, 'connect')
  assert.equal(posthog.handoff, '/integrations?connect=posthog', 'connect to PostHog hands over the connect link')
})

test('SharePoint and OneDrive import and connect are rows: Ask Slatebox\'s picker card, the person\'s own click', () => {
  const imports = ROWS.find((row) => row.actionId === 'microsoft.importFile')
  const connect = ROWS.find((row) => row.actionId === 'microsoft.connect')
  for (const row of [imports, connect]) {
    assert.ok(row, 'a row')
    assert.deepEqual([row.askIntent, row.card, row.handoff, row.mcpTool], ['import.pick', 'picker', 'card:picker', undefined])
    assert.ok(row.personOnlyReason)
  }
})

test('rows never claim an agent does the person\'s click: person-only actions are not mcpTools', async () => {
  const served = servedClient('cloud')
  const methodOf = new Map(served.typed.map((tool) => [tool.name, tool.method]))
  for (const row of ROWS.filter((r) => r.personOnlyReason && r.mcpTool && methodOf.has(r.mcpTool)))
    assert.notEqual(methodOf.get(row.mcpTool), row.actionId, `${row.uiAction}: its mcpTool must not run the person-only action itself`)
})

// Fixtures: the guard fails where it should.
test('fixture: a new gallery card with no row fails the guard', async () => {
  const w = await world()
  const { failures } = checkParity({ ...w, cards: [...w.cards, { id: 'fakevendor', name: 'Fake vendor' }] })
  assert.ok(failures.some((line) => line.includes('gallery card fakevendor has no row')), failures.join('\n'))
})

test('fixture: a new place entry with no row fails the guard', async () => {
  const w = await world()
  const cards = w.cards.map((card) => (card.id === 'canva' ? { ...card, places: [...card.places, { place: 'import.from', key: 'canva-fake', verb: 'import', label: 'Fake' }] } : card))
  const { failures } = checkParity({ ...w, cards })
  assert.ok(failures.some((line) => line.includes('place entry canva.canva-fake')), failures.join('\n'))
})

test('fixture: a row with no plan, an unknown action or an unadvertised tool fails; pending only excuses what is missing', async () => {
  const w = await world()
  const extra = [
    { uiAction: 'No plan', actionId: 'slates.copy', askIntent: null, card: 'reply', mcpTool: null },
    { uiAction: 'Unknown action', actionId: 'nope.nothing', askIntent: 'route:draw', card: 'reply', mcpTool: 'edit_slate' },
    { uiAction: 'Unadvertised tool', actionId: 'slates.saveToCanva', askIntent: 'route:draw', card: 'reply', mcpTool: 'slates_save_to_canva' },
    { uiAction: 'Pending but no plan', actionId: 'slates.copy', askIntent: null, card: 'reply', mcpTool: null, pending: UNITS.u5 },
  ]
  const { failures } = checkParity({ ...w, rows: [...w.rows, ...extra] })
  assert.ok(failures.some((line) => line.startsWith('No plan: no plan')))
  assert.ok(failures.some((line) => line.startsWith('Unknown action: actionId nope.nothing')))
  assert.ok(failures.some((line) => line.startsWith('Unadvertised tool: mcpTool slates_save_to_canva')))
  assert.ok(failures.some((line) => line.startsWith('Pending but no plan: no plan')), 'pending never excuses having no plan')
})

test('fixture: a connect link the Integrations page does not open fails the guard', async () => {
  const w = await world()
  const row = { uiAction: 'Dead link', actionId: 'canva.connect', askIntent: 'connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: 'x', handoff: '/integrations?connect=canva', pending: UNITS.u1 }
  const { failures } = checkParity({ ...w, rows: [...w.rows, row] })
  assert.ok(failures.some((line) => line.startsWith('Dead link: handoff /integrations?connect=canva opens nothing')), failures.join('\n'))
})

test('fixture: once chat-intents has the intent, a pending row is reported as built (stale)', async () => {
  const w = await world()
  // a row marked pending whose intent exists (Copy link, as it was before U4 landed)
  const row = { ...ROWS.find((r) => r.uiAction === 'Copy link'), pending: UNITS.u4 }
  const { stale, pending } = checkParity({ ...w, rows: [row], cards: [], intentIds: new Set([row.askIntent]) })
  assert.deepEqual(pending, [])
  assert.equal(stale.length, 1)
})

// Everything is conversational, everywhere (owner, 2026-12-04): a board's or workshop's chat reads the same router as the
// slate's Ask Slatebox, before any board edit or drawing (chat-intents/route.mjs; phrase by phrase in
// scripts/board-chat-intents.test.mjs). A new chat surface that takes a message on a slate is added to CHAT_SURFACES.
const CHAT_SURFACES = Object.freeze({
  'web/app/imports/ui/components/NativeCanvasConversation.jsx': ['routeImport(message', 'matchSharePresent(message', 'matchFacilitationIntent(message', 'matchChatIntent(message'],
  'web/app/imports/ui/components/workshop/WorkshopConversation.jsx': ['intentRouter.current.route(said'],
})

test('every chat on a slate (the slate\'s Ask Slatebox and a board\'s chat) reads every chat-intents area', async () => {
  const route = readFileSync(new URL('web/app/imports/api/common/chat-intents/route.mjs', root), 'utf8')
  for (const matcher of ['matchImportIntent', 'matchSharePresent', 'matchFacilitationIntent', 'matchChatIntent']) assert.ok(route.includes(matcher + '('), `route.mjs reads ${matcher}`)
  // the router's matchers together cover every row of INTENT_ROWS
  const intents = await import(new URL('index.mjs', INTENTS_DIR))
  const areas = await Promise.all(['import.mjs', 'share-present.mjs', 'facilitation.mjs'].map((file) => import(new URL(file, INTENTS_DIR))))
  const covered = new Set([...intents.ROUTED_ROWS, ...areas[0].IMPORT_ROWS, ...areas[1].SHARE_PRESENT_ROWS, ...areas[2].FACILITATION_ROWS].map((row) => row.intent))
  for (const row of intents.INTENT_ROWS) assert.ok(covered.has(row.intent), `${row.intent} is read by the router`)
  for (const [file, markers] of Object.entries(CHAT_SURFACES)) {
    const src = readFileSync(new URL(file, root), 'utf8')
    for (const marker of markers) assert.ok(src.includes(marker), `${file} reads ${marker}`)
  }
  // a board's chat asks the router before its own edits and the board editor's agent
  const board = readFileSync(new URL('web/app/imports/ui/components/workshop/WorkshopConversation.jsx', root), 'utf8')
  const submit = board.slice(board.indexOf('async function submit('))
  assert.ok(submit.indexOf('intentRouter.current.route(said') < submit.indexOf('propose(text, target)')) // Restated (chat that flows, 2026-12-26)
})
