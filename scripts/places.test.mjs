// Agent places, slice 1 server (scratchpad/agent-slots/SPEC.md U1 + U2): a fixed list of places in
// Slatebox (enterprise/common/places.mjs), gallery cards that declare where they show (card.places,
// checked by agent-plans.mjs checkPlaces for built-in cards and administrators' edits alike), and
// places.list / places.run on every surface (Meteor method, /api/v1, exec, MCP). A run never sends
// anything: it makes the entry's action card (origin 'place'), which waits on the same approval
// rules as every card: a token never approves Gamma's, only the inviter approves their own Drive save.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/places.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GALLERY, INVITE_CARDS, NATIVE_ADDRESSES, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { entriesFor, entryIdOf, entryTitle, parseEntryId, PLACE_IDS, PLACES } from '../enterprise/common/places.mjs'
import { checkAgentPlan, checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { checkCardEdit, liveGallery } from '../enterprise/server/gallery-admin.mjs'
import { readFileSync } from 'node:fs'
import { createConnectorService, memoryStore } from '../enterprise/server/service.mjs'
import { createPlaceMemory, HIDDEN_MAX, hiddenMemoryStore, RESUME_MS } from '../enterprise/server/place-memory.mjs'
import { proposeKnownWrite } from '../enterprise/server/write-proposal.mjs'
import { normalizeTools } from '../enterprise/server/tools.mjs'
import { cardText, publicCard } from '../enterprise/server/outside.mjs'
import { packContext } from '../enterprise/server/context.mjs'
import { connectorActions, placeActions } from '../enterprise/server/actions.mjs'
import { googleActions } from '../enterprise/server/google/actions.mjs'
import slateCanvaActions from '../web/app/server/actions/slate-canva.mjs'
import { canvaImportActions } from '../enterprise/server/canva-import.mjs'
import { miroActions } from '../enterprise/server/miro/actions.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { DRIVE_TOOL_KINDS, DRIVE_TOOLS } from '../enterprise/server/google/google.mjs'
import { sanitizeClientName } from '../web/app/imports/api/common/agent-label.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'
import { connectorSuggestions } from './connector-suggestions-world.mjs'

const GAMMA = GALLERY.find((c) => c.id === 'gamma')
const DRIVE = NATIVE_CARDS.find((c) => c.id === 'googledrive')
const GAMMA_ADDRESS = 'https://mcp.gamma.app/mcp'
const registryActions = () => new Map([...googleActions(() => ({})), ...slateCanvaActions, ...canvaImportActions(() => null), ...miroActions(() => ({})), ...liveActions(() => ({}))].map((a) => [a.id, { kind: a.kind, destructive: a.tool?.annotations?.destructiveHint === true || a.destructive === true }]))

// ---------- U1: the place table, gallery records, checkPlaces ----------

test('the places are a fixed, frozen table: each says what kinds, sends and landings it takes', () => {
  assert.ok(Object.isFrozen(PLACES))
  for (const id of ['present.menu', 'present.step', 'export.saveTo', 'import.from', 'make.picture', 'note.menu', 'ask.suggest', 'library.recipe']) assert.ok(PLACES[id], id)
  assert.deepEqual(PLACE_IDS, Object.keys(PLACES))
  for (const place of Object.values(PLACES)) {
    assert.ok(Object.isFrozen(place) && Object.isFrozen(place.kinds) && Object.isFrozen(place.sends) && Object.isFrozen(place.lands))
    assert.ok(place.max >= 1 && place.discover >= 0 && place.discover <= 2)
  }
  assert.equal(PLACES['note.menu'].discover, 0, 'no Connect rows in the note menu')
  assert.equal(entryIdOf('gamma', 'gamma-deck'), 'gamma.gamma-deck')
  assert.deepEqual(parseEntryId('gamma.gamma-deck'), { cardId: 'gamma', key: 'gamma-deck' })
  for (const bad of ['gamma', 'Gamma.deck', 'gamma.deck.x', '../x', 7]) assert.equal(parseEntryId(bad), null, String(bad))
  assert.equal(entryTitle({ title: '{slate}' }, '  Q1   plan '), 'Q1 plan')
  assert.equal(entryTitle({ title: '{slate}' }, ''), 'Untitled slate')
  assert.equal(entryTitle({}, 'Q1 plan'), null)
})

test('every built-in card\'s places pass checkPlaces unchanged; each action they name is a registry action and none is destructive', () => {
  const actions = registryActions()
  const cards = [...GALLERY, ...NATIVE_CARDS].filter((card) => card.places)
  // Miro's and a past Zoom meeting's Import entries are gallery data too (conversational parity unit 2, 2026-12-04);
  // GitHub, Linear, Slack and Google name their catalog recipes for Library > Recipes (agent places slice 3).
  assert.deepEqual(cards.map((c) => c.id).sort(), ['canva', 'gamma', 'github', 'googledrive', 'linear', 'miroboard', 'slack', 'zoom'])
  for (const card of cards) {
    const { places, problems } = checkPlaces(card.places, card, { actions })
    assert.deepEqual(problems, [], card.id)
    assert.equal(places.length, card.places.length, card.id)
    for (const entry of places) {
      assert.ok(entry.label.length <= 40, entry.key)
      assert.ok(!/\bAI\b/.test(entry.label), 'agent, not AI')
      assert.ok(!('cost' in entry), 'cost comes from the change, never the entry')
      if (entry.action) assert.equal(actions.get(entry.action).destructive, false, entry.action)
    }
  }
})

test('Gamma shows in the Present menu and in Save to, each running one of its known makes, titled with the slate\'s name', () => {
  const { places } = checkPlaces(GAMMA.places, GAMMA)
  const by = Object.fromEntries(places.map((e) => [e.key, e]))
  assert.deepEqual(by['gamma-deck'], { place: 'present.menu', key: 'gamma-deck', kind: 'write', sends: 'maySee', lands: 'embed-note', label: 'Make a Gamma version', write: 'deck', verb: 'deck', title: '{slate}', then: 'present-step' })
  assert.deepEqual([by['gamma-doc'].place, by['gamma-doc'].write, by['gamma-web'].place, by['gamma-web'].write], ['export.saveTo', 'doc', 'export.saveTo', 'webpage'])
  assert.equal(by['gamma-ask'].place, 'ask.suggest')
  assert.deepEqual(entriesFor([GAMMA, DRIVE], 'present.menu').map((e) => e.entryId), ['gamma.gamma-deck', 'googledrive.gslides-p'])
  assert.deepEqual(entriesFor([GAMMA, DRIVE], 'export.saveTo').map((e) => e.entryId), ['gamma.gamma-doc', 'gamma.gamma-web', 'googledrive.drive', 'googledrive.gdocs', 'googledrive.gslides'])
})

test('Google: Drive, Docs and Slides in Save to on the registry actions; Drive also names its card change for agents', () => {
  const { places } = checkPlaces(DRIVE.places, DRIVE, { actions: registryActions() })
  const by = Object.fromEntries(places.map((e) => [e.key, e]))
  assert.deepEqual([by.drive.action, by.drive.write, by.drive.sends, by.drive.formats, by.drive.client], ['google.saveToDrive', 'save', 'slateFile', ['png', 'pdf', 'slate'], 'render'])
  assert.deepEqual([by.gdocs.action, by.gdocs.write], ['google.exportDoc', undefined])
  assert.deepEqual([by.gslides.action, by['gslides-p'].place], ['google.exportSlides', 'present.menu'])
})

test('checkPlaces refuses, in plain words: unknown places and references, raw tools, planner-filled changes, kinds and sends a place does not take', () => {
  const card = { ...GAMMA }
  const one = (entry, options) => checkPlaces([entry], card, options)
  const base = { place: 'present.menu', key: 'k', write: 'deck', label: 'Make a deck' }
  assert.equal(one(base).places.length, 1)
  const refused = (entry, pattern, options) => {
    const { places, problems } = one(entry, options)
    assert.equal(places.length, 0, JSON.stringify(entry))
    assert.match(problems[0], pattern)
  }
  refused({ ...base, place: 'toolbar.secret' }, /not a place/)
  refused({ ...base, write: 'nope' }, /no known change called nope/)
  refused({ ...base, write: undefined, intent: 'nope' }, /no known lookup/)
  refused({ ...base, tool: 'generate' }, /never a tool/)
  refused({ ...base, args: { format: 'social' } }, /never a tool or its arguments/)
  refused({ place: 'present.menu', key: 'k', label: 'x' }, /must name a known change/)
  refused({ ...base, place: 'export.saveTo', write: undefined, intent: 'gammas' }, /does not take that kind/)
  // The note menu acts on the selection only: a change made from notes sends the selected ones there (slice 3)
  assert.deepEqual(one({ ...base, place: 'note.menu', lands: 'link-note' }).places.map((e) => e.sends), ['selection'])
  refused({ ...base, place: 'make.picture', write: undefined, action: 'slates.saveToCanva', verb: 'picture' }, /does not send the slate itself/)
  refused({ ...base, lands: 'file' }, /cannot land as file/)
  refused({ ...base, label: 'x'.repeat(41) }, /at most 40 characters/)
  refused({ ...base, label: 'Open https://evil.example' }, /no web address/)
  refused({ ...base, title: '{request}' }, /slate's name/)
  refused({ ...base, place: 'export.saveTo', then: 'present-step' }, /Present menu entry/)
  refused({ ...base, formats: ['exe'] }, /formats/)
  refused({ ...base, client: 'eval' }, /browser step/)
  refused({ ...base, verb: 'hack' }, /verb/)
  refused({ ...base, write: undefined, action: 'google.nothing' }, /not one Slatebox has/, { actions: registryActions() })
  // twice the same key: the second is refused
  const twice = checkPlaces([base, { ...base, label: 'Again' }], card)
  assert.equal(twice.places.length, 1)
  assert.match(twice.problems[0], /used twice/)
  // a change whose arguments only a planner fills (Linear's issue) has no words from a click
  const linear = GALLERY.find((c) => c.id === 'linear')
  const issue = checkAgentPlan(linear.recipe).writes[0]
  const { problems } = checkPlaces([{ place: 'export.saveTo', key: 'k', write: issue.key, label: 'File it' }], linear)
  assert.match(problems[0], /a click has no words/)
  assert.deepEqual(checkPlaces(undefined, card), { places: [], problems: [] })
  assert.match(checkPlaces('present.menu', card).problems[0], /must be a list/)
})

test('nothing destructive is ever offered: by its tool\'s name, its recipe word, its fixed arguments or an action\'s own word, whatever an administrator says', () => {
  const recipe = (write, tools = {}) => ({ ...GAMMA, recipe: { ...GAMMA.recipe, tools: { ...GAMMA.recipe.tools, ...tools }, writes: [{ key: 'w', label: 'W', keywords: ['^make\\b'], content: 'inputText', ...write }] } })
  const entry = { place: 'present.menu', key: 'k', write: 'w', label: 'Make it' }
  // a destructive name, even with the administrator's word 'change' over it
  assert.match(checkPlaces([entry], recipe({ tool: ['delete_deck'] }, { delete_deck: 'change' })).problems[0], /never offered/)
  // the recipe's own word
  assert.match(checkPlaces([entry], recipe({ tool: ['generate'] }, { generate: 'destructive' })).problems[0], /never offered/)
  // fixed arguments that close or archive
  assert.match(checkPlaces([entry], recipe({ tool: ['generate'], args: { state: 'archived' } })).problems[0], /never offered/)
  // a registry action whose own word is destructive
  const actions = new Map([['google.saveToDrive', { destructive: true }]])
  assert.match(checkPlaces([{ place: 'export.saveTo', key: 'k', action: 'google.saveToDrive', label: 'Drive' }], DRIVE, { actions }).problems[0], /never offered/)
})

test('an administrator\'s places are checked by the same code: a bad entry is refused on save, and only the card\'s own actions may be named', () => {
  const saved = checkCardEdit('gamma', { places: [{ place: 'present.menu', key: 'mine', write: 'deck', label: 'Our deck maker' }] })
  assert.deepEqual(saved.places.map((e) => [e.key, e.label, e.sends]), [['mine', 'Our deck maker', 'maySee']])
  assert.throws(() => checkCardEdit('gamma', { places: [{ place: 'present.menu', key: 'mine', write: 'nope', label: 'x' }] }), (e) => e.status === 400 && /could not be saved/.test(e.message))
  // an action a card's built-in entries do not name: refused, even a real one
  assert.throws(() => checkCardEdit('googledrive', { places: [{ place: 'export.saveTo', key: 'x', action: 'google.importFile', label: 'Import' }] }, NATIVE_CARDS), (e) => e.status === 400)
  assert.equal(checkCardEdit('googledrive', { places: [{ place: 'export.saveTo', key: 'x', action: 'google.exportDoc', label: 'Docs' }] }, NATIVE_CARDS).places.length, 1)
  // served: the saved entries replace the built-in ones, checked again against the plan as served
  const live = liveGallery([{ kind: 'outbound-connector', galleryId: 'gamma', places: [{ place: 'present.menu', key: 'mine', write: 'deck', label: 'Our deck maker' }, { place: 'present.menu', key: 'bad', write: 'gone', label: 'Gone' }] }])
  assert.deepEqual(live.find((c) => c.id === 'gamma').places.map((e) => e.key), ['mine'])
  assert.equal(liveGallery([]).find((c) => c.id === 'gamma').places, GAMMA.places, 'no edit: the built-in entries')
})

// ---------- U2: proposeKnownWrite, shared by asking and places.run ----------
// Gamma's known changes send fixed values too (feat/gamma-embed: 16:9 slides, anyone with the link can view;
// dotted keys nested by nestArgs), so a place entry's card carries them as well.

test('proposeKnownWrite: the notes the agent may see, fixed arguments over the entry\'s, nothing when it sees no notes', () => {
  const slate = { _id: 's', shareId: 'sh', nodes: [{ options: { id: 'n1', text: 'Launch plan', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] }
  const write = checkAgentPlan(GAMMA.recipe).writes.find((w) => w.key === 'deck')
  const tool = { name: 'generate', title: 'Generate', hash: 'a'.repeat(64) }
  const doc = { name: 'Gamma', contextLevel: 'slate' }
  const made = proposeKnownWrite({ doc, write, tool, packed: packContext({ slate, level: 'slate', request: 'x' }), extra: { title: 'Q1 plan', format: 'social', inputText: 'mine' } })
  assert.deepEqual(made.proposal.args, { title: 'Q1 plan', format: 'presentation', inputText: 'Launch plan', cardOptions: { dimensions: '16x9' }, sharingOptions: { externalAccess: 'view' } }, 'the entry never replaces the notes or a fixed argument')
  assert.equal(made.proposal.destructive, false)
  assert.equal(made.proposal.content.key, 'inputText')
  const none = proposeKnownWrite({ doc: { name: 'Gamma', contextLevel: 'request' }, write, tool, packed: packContext({ slate, level: 'request', request: 'x' }) })
  assert.match(none.missing, /Gamma sees only what you type/)
  const long = proposeKnownWrite({ doc, write, tool, packed: packContext({ slate, level: 'slate', request: 'x' }), extra: { title: 'x'.repeat(5000) } })
  assert.equal(long.refused, 'too_long')
})

// ---------- U2: places.list and places.run through the service ----------

const GAMMA_RAW = [
  { name: 'generate', description: 'Create a presentation, document, social post or webpage.', inputSchema: { type: 'object', properties: { inputText: { type: 'string' }, title: { type: 'string' }, format: { type: 'string' } }, required: ['inputText'] } },
  { name: 'get_generation_status', description: 'Poll a generation.', inputSchema: { type: 'object', properties: { generationId: { type: 'string' } }, required: ['generationId'] }, annotations: { readOnlyHint: true } },
]
const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })
const consent = (raw, kinds) => normalizeTools(raw, kinds).map(({ name, title, description, group, destructive, hash }) => ({ name, title, description, group, ...(destructive && { destructive }), hash, policy: destructive ? 'off' : 'allow' }))

function world({ cards = null, placeMemory = null, contextLevel = 'slate', origin = 'https://test.slatebox.com', gammaHere = true, gammaConnected = true, driveHere = true, roles = { ada: 'edit', sam: 'edit', viv: 'read' }, outsideAgents = null, nativeOn } = {}) {
  const slate = { _id: 'slateP', shareId: 'shareP', userId: 'ada', revision: 1, options: { name: 'Q1 plan' }, nodes: [
    { options: { id: 'n1', text: 'Launch plan', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } },
    { options: { id: 'n2', text: 'Pricing: free for teams', xPos: 0, yPos: 160, width: 200, height: 80 }, relationships: { associations: [] } },
  ] }
  const live = connectorSuggestions(slate)
  const calls = []
  const queued = []
  const audits = []
  const session = {
    discover: async (address) => ({ tools: structuredClone(address === NATIVE_ADDRESSES.googledrive ? DRIVE_TOOLS : GAMMA_RAW), serverInfo: { name: 'x' } }),
    callTool: async (address, _fetch, { name, args, check }) => {
      check?.(structuredClone(address === NATIVE_ADDRESSES.googledrive ? DRIVE_TOOLS : GAMMA_RAW))
      calls.push({ address, name, args })
      if (name === 'generate') return json({ generationId: 'gen_1', status: 'pending' })
      if (name === 'get_generation_status') return json({ status: 'completed', gammaUrl: 'https://gamma.app/docs/q1' })
      if (name === 'save_slate_to_drive') return { content: [{ type: 'text', text: 'Saved' }], structuredContent: { url: 'https://drive.google.com/file/d/abc123/view', fileId: 'abc123' } }
      return json({})
    },
  }
  const connections = memoryStore()
  const integrations = memoryStore()
  const gammaTools = consent(GAMMA_RAW, checkAgentPlan(GAMMA.recipe).tools)
  const driveTools = consent(DRIVE_TOOLS, DRIVE_TOOL_KINDS)
  if (gammaConnected) integrations.rows.push({ _id: 'ig', ownerId: 'ada', kind: 'mcp', address: GAMMA_ADDRESS, host: 'mcp.gamma.app', galleryId: 'gamma', name: 'Gamma', tools: gammaTools, status: 'active', defaultContextLevel: 'request', colorIndex: 2 })
  if (gammaHere) connections.rows.push({ _id: 'cg', ownerId: 'ada', inviterName: 'Ada', slateId: 'slateP', shareId: 'shareP', name: 'Gamma', address: GAMMA_ADDRESS, host: 'mcp.gamma.app', galleryId: 'gamma', integrationId: 'ig', tools: gammaTools, contextLevel, mode: 'suggest', colorIndex: 2, agentId: 'agent-cg', status: 'active' })
  integrations.rows.push({ _id: 'id', ownerId: 'ada', kind: 'native', address: NATIVE_ADDRESSES.googledrive, host: 'drive', galleryId: 'googledrive', name: 'Google Drive', tools: driveTools, status: 'active', defaultContextLevel: 'request', colorIndex: 3 })
  if (driveHere) connections.rows.push({ _id: 'cd', ownerId: 'ada', inviterName: 'Ada', slateId: 'slateP', shareId: 'shareP', name: 'Google Drive', address: NATIVE_ADDRESSES.googledrive, host: 'drive', galleryId: 'googledrive', integrationId: 'id', tools: driveTools, contextLevel: 'request', mode: 'suggest', colorIndex: 3, agentId: 'agent-cd', status: 'active', approvers: 'editors' })
  const outside = memoryStore()
  const slateSettings = memoryStore()
  if (outsideAgents) slateSettings.rows.push({ _id: 'slateP', outsideAgents })
  const service = createConnectorService({
    ...(nativeOn && { nativeOn }),
    ...(placeMemory && { placeMemory }),
    connections,
    outside,
    integrations,
    slateSettings,
    suggestions: {
      ...live.suggestions,
      retext: (s, change) => live.store.retext(s, change),
      actionOf: async (s, actionId) => (await live.store.list(s._id)).find((a) => a._id === actionId) || null,
      keep: async () => null,
    },
    fetch: async () => { throw new Error('no network in this test') },
    session,
    model: async () => { throw new Error('a place entry never asks the planner') },
    applyOperations: live.applyOperations,
    access: { forUser: async (shareId, userId) => (shareId === 'shareP' && roles[userId] ? { slate, canRead: true, canEdit: roles[userId] === 'edit' } : null), reload: async () => slate },
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: sanitizeClientName,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    gallery: async () => cards ?? INVITE_CARDS,
    origin: () => origin,
    sleep: async () => {},
    later: (fn) => queued.push(fn),
    audit: (entry) => audits.push(entry),
  })
  const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
  const token = (userId) => ({ kind: 'agent', userId, tokenId: 't-' + userId, scopes: ['slates:read', 'slates:write'] })
  return { service, slate, live, calls, queued, audits, outside, connections, integrations, ada: person('ada'), sam: person('sam'), viv: person('viv'), adaToken: token('ada') }
}

const run = async (fns) => {
  while (fns.length) await fns.shift()()
}

test('places.list: Ada\'s Present menu shows "Make a Gamma version" ready, with what it sends and what approving costs', async () => {
  const w = world()
  const listed = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu' })
  assert.equal(listed.where, 'Present menu')
  const gamma = listed.entries.find((e) => e.entryId === 'gamma.gamma-deck')
  assert.deepEqual({ ...gamma }, {
    entryId: 'gamma.gamma-deck', place: 'present.menu', cardId: 'gamma', system: 'Gamma', label: 'Make a Gamma version', icon: 'gamma', verb: 'deck', kind: 'write', state: 'ready', runs: 'card',
    sends: 'maySee', sendsWords: 'The text of every note on this slate', costWords: 'Approving uses your Gamma credits (more with pictures).', lands: 'embed-note', then: 'present-step',
    connectionId: 'cg', sees: 'slate', integrationId: 'ig',
  })
  // Google Slides is the person's own click (one action, their own account)
  const slides = listed.entries.find((e) => e.entryId === 'googledrive.gslides-p')
  assert.deepEqual([slides.state, slides.runs, slides.action, slides.client], ['ready', 'action', 'google.exportSlides', 'render'])
})

test('places.list states: needs-see when Gamma may see only what is typed; invite when connected but not here; Connect rows only when asked, at most two', async () => {
  const typed = await world({ contextLevel: 'request' }).service.placesList({ kind: 'person', userId: 'ada' }, { shareId: 'shareP', place: 'present.menu' })
  assert.equal(typed.entries.find((e) => e.cardId === 'gamma').state, 'needs-see')
  const away = await world({ gammaHere: false }).service.placesList({ kind: 'person', userId: 'ada' }, { shareId: 'shareP', place: 'present.menu' })
  assert.equal(away.entries.find((e) => e.cardId === 'gamma').state, 'invite')
  const none = world({ gammaHere: false, gammaConnected: false })
  assert.ok(!(await none.service.placesList(none.ada, { shareId: 'shareP', place: 'present.menu' })).entries.some((e) => e.cardId === 'gamma'), 'no dead control')
  const discover = await none.service.placesList(none.ada, { shareId: 'shareP', place: 'present.menu', discover: true })
  const connect = discover.entries.filter((e) => e.state === 'connect')
  assert.deepEqual(connect.map((e) => e.entryId), ['gamma.gamma-deck'])
  assert.ok(connect.length <= PLACES['present.menu'].discover)
  // order: ready first, then invite, then connect
  const states = discover.entries.map((e) => e.state)
  assert.deepEqual(states, [...states].sort((a, b) => ['ready', 'needs-see', 'paused', 'invite', 'connect'].indexOf(a) - ['ready', 'needs-see', 'paused', 'invite', 'connect'].indexOf(b)))
})

test('Send to\'s Connect more offers every tool not connected yet: with Gamma, Google and Canva all unconnected, Canva is not cut', async () => {
  // TEST, small train 5: a person with nothing connected opened Export; Connect more listed Gamma and Google only, as
  // the third agent's row fell past the place's Connect-row count. Send to keeps them behind one Connect more menu.
  const fresh = world({ gammaHere: false, gammaConnected: false, driveHere: false })
  fresh.integrations.rows.splice(0, fresh.integrations.rows.length)
  const saveTo = await fresh.service.placesList(fresh.ada, { shareId: 'shareP', place: 'export.saveTo', discover: true })
  const offered = saveTo.entries.filter((e) => e.state === 'connect' || e.state === 'unset')
  assert.deepEqual([...new Set(offered.map((e) => e.cardId))], ['gamma', 'googledrive', 'canva'], JSON.stringify(offered.map((e) => [e.entryId, e.state])))
  assert.equal(new Set(offered.map((e) => e.cardId)).size, offered.length, 'one row per tool')
  // the Present menu shows its Connect rows inline: still at most its own count
  const present = await fresh.service.placesList(fresh.ada, { shareId: 'shareP', place: 'present.menu', discover: true })
  assert.ok(present.entries.filter((e) => e.state === 'connect' || e.state === 'unset').length <= PLACES['present.menu'].discover)
})

test('places.list shows nothing to a viewer, a guest, an outside agent, where outside agents are off, or off Slatebox Cloud for Gamma', async () => {
  const w = world()
  assert.deepEqual((await w.service.placesList(w.viv, { shareId: 'shareP', place: 'present.menu' })).entries, [])
  assert.deepEqual((await w.service.placesList({ kind: 'guest', userId: 'ada' }, { shareId: 'shareP', place: 'present.menu' })).entries, [])
  assert.deepEqual((await w.service.placesList({ kind: 'agent', userId: 'ada', connector: { id: 'cg' } }, { shareId: 'shareP', place: 'present.menu' })).entries, [])
  const off = world({ outsideAgents: 'off' })
  assert.deepEqual((await off.service.placesList(off.ada, { shareId: 'shareP', place: 'export.saveTo' })).entries, [])
  const own = world({ origin: 'https://slates.example.com' })
  const listed = await own.service.placesList(own.ada, { shareId: 'shareP', place: 'export.saveTo' })
  assert.ok(!listed.entries.some((e) => e.cardId === 'gamma'), 'Gamma is offered on Slatebox Cloud\'s addresses only')
  assert.ok(listed.entries.some((e) => e.cardId === 'googledrive'))
  await assert.rejects(w.service.placesList(w.ada, { shareId: 'shareP', place: 'toolbar.secret' }), (e) => e.code === 'invalid_request')
  await assert.rejects(w.service.placesList(w.ada, { shareId: 'nope', place: 'present.menu' }), (e) => e.code === 'not_found')
})

test('agents see exactly the entries a person sees (same ids, labels, states); only how a click runs differs for the person\'s own Drive', async () => {
  const w = world()
  for (const place of ['present.menu', 'export.saveTo', 'ask.suggest']) {
    const person = await w.service.placesList(w.ada, { shareId: 'shareP', place })
    const agent = await w.service.placesList(w.adaToken, { shareId: 'shareP', place })
    const shape = (list) => list.entries.map(({ entryId, label, state, sendsWords, costWords }) => ({ entryId, label, state, sendsWords, costWords }))
    assert.deepEqual(shape(agent), shape(person), place)
  }
  const saveTo = await w.service.placesList(w.adaToken, { shareId: 'shareP', place: 'export.saveTo' })
  assert.deepEqual(saveTo.entries.filter((e) => e.cardId === 'googledrive').map((e) => [e.entryId, e.runs]), [['googledrive.drive', 'card'], ['googledrive.gdocs', 'person'], ['googledrive.gslides', 'person']])
})

test('places.run "Make a Gamma version": one waiting card from the slate\'s notes, titled with its name, origin place; nothing sent, no planner', async () => {
  const w = world()
  const ran = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' })
  assert.deepEqual(w.calls, [], 'no credits spent before approval')
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.equal(card.state, 'waiting')
  assert.deepEqual(card.args, { title: 'Q1 plan', format: 'presentation', inputText: 'Launch plan\n\nPricing: free for teams', cardOptions: { dimensions: '16x9' }, sharingOptions: { externalAccess: 'view' } })
  assert.deepEqual([card.origin, card.entryId, card.place], ['place', 'gamma.gamma-deck', 'present.menu'])
  assert.equal(card.label, 'Make Gamma presentation')
  assert.match(cardText(card), /Approving uses your Gamma credits/)
  assert.equal(ran.cards.length, 1)
  assert.deepEqual([ran.cards[0].origin, ran.cards[0].entryId, ran.cards[0].cost], ['place', 'gamma.gamma-deck', 'Approving uses your Gamma credits (more with pictures).'])
  assert.equal(ran.cards[0].nodeId, null, 'a person sees it in the popover where they clicked')
  assert.ok(w.audits.some((a) => a.kind === 'place_run' && a.entryId === 'gamma.gamma-deck'))
  // run again while it waits: the same card, not a second one (no credits twice)
  const again = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' })
  assert.equal(again.repeated, true)
  assert.equal(again.cards[0].cardId, card._id)
  assert.equal(w.outside.rows.filter((r) => r.kind === 'card').length, 1)
})

test('a run with the selection sends the selected notes only, when the agent may see the selection', async () => {
  const w = world({ contextLevel: 'selection' })
  await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-doc', selection: ['n2'] })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.deepEqual(card.args, { title: 'Q1 plan', format: 'document', inputText: 'Pricing: free for teams', sharingOptions: { externalAccess: 'view' } })
  assert.match(card.preview.more.join(' '), /the selected note/)
})

test('needs-see: never raised silently. A token is refused with how to change it; a person changes It may see on purpose (audited), then the card', async () => {
  const w = world({ contextLevel: 'request' })
  await assert.rejects(w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'needs_see' && /sees only what you type/.test(e.message))
  await assert.rejects(w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'gamma.gamma-deck', sees: 'slate' }), (e) => e.code === 'person_required')
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'needs_see')
  assert.equal(w.outside.rows.filter((r) => r.kind === 'card').length, 0)
  // only its inviter widens what it sees
  await assert.rejects(w.service.placesRun(w.sam, { shareId: 'shareP', entryId: 'gamma.gamma-deck', sees: 'slate' }), (e) => ['needs_connect', 'inviter_only'].includes(e.code))
  const ran = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck', sees: 'slate' })
  assert.equal(ran.cards.length, 1)
  assert.equal(w.connections.rows.find((r) => r._id === 'cg').contextLevel, 'slate')
  assert.ok(w.audits.some((a) => a.kind === 'context_level' && a.contextLevel === 'slate'))
})

test('invite: running an entry for an agent Ada connected but did not bring here invites it, with what she chose it may see', async () => {
  const w = world({ gammaHere: false })
  const ran = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck', sees: 'selection', selection: ['n1'] })
  const doc = w.connections.rows.find((r) => r.galleryId === 'gamma' && r.status === 'active')
  assert.equal(doc.contextLevel, 'selection')
  assert.equal(doc.joinedBy, 'place')
  assert.equal(ran.cards[0].connectionId, doc._id)
  assert.deepEqual(w.outside.rows[0].args.inputText, 'Launch plan')
  // never connected: nothing to invite, says where to connect
  const none = world({ gammaHere: false, gammaConnected: false })
  await assert.rejects(none.service.placesRun(none.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'needs_connect' && /Integrations page/.test(e.message))
})

test('places.run refuses what is not offered here: unknown entries, viewers, a slate with outside agents off, an outside agent, the wrong format', async () => {
  const w = world()
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.nope' }), (e) => e.code === 'not_found')
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'linear.file' }), (e) => e.code === 'not_found')
  await assert.rejects(w.service.placesRun(w.viv, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'forbidden')
  await assert.rejects(w.service.placesRun({ kind: 'agent', userId: 'ada', connector: { id: 'cg' } }, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_allowed')
  await assert.rejects(world({ outsideAgents: 'off' }).service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'agents_off')
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck', format: 'png' }), (e) => e.code === 'invalid_request')
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'googledrive.drive', format: 'svg' }), (e) => e.code === 'invalid_request')
  // Docs draws pictures in the browser: never a waiting card. An agent's run is a pending card for Ada
  // (conversational parity, scripts/places-handoff.test.mjs), which only her click in the app runs.
  const docs = await w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'googledrive.gdocs' })
  assert.deepEqual([docs.pending, docs.cards], [true, []])
  await assert.rejects(world({ origin: 'https://slates.example.com' }).service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_found')
  assert.equal(w.outside.rows.length, 0)
})

// ---------- approval regressions: a place card waits on the same rules as every card ----------

test('a token cannot approve a Gamma place card (Gamma always asks); Ada approves, Gamma is followed, and the link lands as a note', async () => {
  const w = world()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'gamma.gamma-deck' })
  const cardId = ran.cards[0].cardId
  // the agent's card lands on the slate for the person to see (Approve and Decline on its note)
  const card = w.outside.rows.find((r) => r._id === cardId)
  assert.ok(card.nodeId && card.actionId, 'an agent\'s card is on the slate')
  await assert.rejects(w.service.approve(w.adaToken, { cardId }), (e) => e.code === 'approver_only')
  await assert.rejects(w.service.setActing(w.ada, { connectionId: 'cg', actWithoutAsking: 'on' }), (e) => e.code === 'always_asks')
  assert.deepEqual(w.calls, [])
  const approved = await w.service.approve(w.ada, { cardId })
  assert.equal(approved.card.state, 'done')
  assert.deepEqual(w.calls.map((c) => c.name), ['generate'])
  await run(w.queued)
  const notes = (await w.live.store.list('slateP')).flatMap((a) => a.items).filter((i) => i.kind === 'add')
  const ready = notes.find((i) => /^Ready in Gamma/.test(i.node.options.text))
  assert.ok(ready, 'the finished result lands as a linked note')
  assert.equal(ready.node.options.link?.data, 'https://gamma.app/docs/q1')
})

test('a person\'s place card never acts without asking, even for an agent whose inviter lets it act', async () => {
  const w = world()
  w.connections.rows.find((r) => r._id === 'cd').acting = 'on'
  await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'googledrive.drive', format: 'pdf' })
  assert.deepEqual(w.calls, [], 'a click never sends anything by itself')
  assert.equal(w.outside.rows.find((r) => r.kind === 'card').state, 'waiting')
})

test('Drive from an agent: a card only Ada (its inviter) approves, whatever approvers says; her approval saves and the link lands', async () => {
  const w = world()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'googledrive.drive', format: 'slate' })
  const card = w.outside.rows.find((r) => r._id === ran.cards[0].cardId)
  assert.deepEqual([card.tool, card.args, card.origin], ['save_slate_to_drive', { format: 'slatebox' }, 'place'])
  // Sam can edit, and the connection says editors, but the save lands in Ada's own Drive
  await assert.rejects(w.service.approve(w.sam, { cardId: card._id }), (e) => e.code === 'approver_only')
  // Ada's token: only for an agent that acts without asking, which this one does not
  await assert.rejects(w.service.approve(w.adaToken, { cardId: card._id }), (e) => e.code === 'approver_only')
  assert.deepEqual(w.calls, [])
  const approved = await w.service.approve(w.ada, { cardId: card._id })
  assert.equal(approved.card.state, 'done')
  assert.deepEqual(w.calls.map((c) => [c.name, c.args]), [['save_slate_to_drive', { format: 'slatebox' }]])
  await run(w.queued)
  const notes = (await w.live.store.list('slateP')).flatMap((a) => a.items).filter((i) => i.kind === 'add')
  assert.ok(notes.some((i) => i.node.options.link?.data === 'https://drive.google.com/file/d/abc123/view'), 'the saved file\'s link lands as a note')
})

// ---------- one registry: Meteor method, /api/v1, exec and MCP ----------

test('places.list and places.run are registry actions on every surface, agents included, and run is audited', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const registry = createAppRegistry({ extraActions: [...connectorActions(() => ({})), ...placeActions(() => ({}))] })
  const list = registry.get('places.list')
  const runIt = registry.get('places.run')
  assert.deepEqual([list.kind, list.tool.name, list.mounts.http.method, list.mounts.http.path], ['read', 'list_place_actions', 'GET', '/slates/{shareId}/places/{place}'])
  assert.deepEqual([runIt.kind, runIt.tool.name, runIt.mounts.http.method, runIt.mounts.http.path], ['write', 'run_place_action', 'POST', '/slates/{shareId}/places/run'])
  for (const action of [list, runIt]) {
    assert.ok(action.mounts.ddp, action.id)
    assert.deepEqual(action.principals, ['person', 'agent'], action.id)
  }
  assert.equal(runIt.audit.action, 'integration.proposed')
  assert.ok(AUDIT_ACTIONS['integration.proposed'])
  assert.deepEqual(runIt.audit.target({ shareId: 'shareP' }), { type: 'slate', id: 'shareP' })
  assert.deepEqual(list.input.properties.place.enum, PLACE_IDS)
  // the words agents read say a run waits on a card and who approves
  assert.match(runIt.description, /Nothing is sent/)
  assert.match(runIt.description, /never approves a card for an agent that always asks/)
  assert.ok(!/\bAI\b/.test(JSON.stringify([list.description, runIt.description, list.tool, runIt.tool])), 'agent, not AI')
})

test('the handlers call the service with the principal and input as given (the same path for a method, a route, exec and MCP)', async () => {
  const seen = []
  const fake = { placesList: async (p, i) => (seen.push(['list', p.kind, i]), { place: i.place, where: 'x', entries: [] }), placesRun: async (p, i) => (seen.push(['run', p.kind, i]), { cards: [] }) }
  const [list, runIt] = placeActions(() => fake)
  assert.deepEqual(await list.handler({ kind: 'agent', userId: 'ada' }, { shareId: 'shareP', place: 'present.menu' }), { status: 200, body: { place: 'present.menu', where: 'x', entries: [] } })
  assert.deepEqual(await runIt.handler({ kind: 'person', userId: 'ada' }, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), { status: 200, body: { cards: [] } })
  assert.deepEqual(seen.map((s) => s.slice(0, 2)), [['list', 'agent'], ['run', 'person']])
})

// ---------- slice 1 integration (U5): Google on the list, one click only for the person's own Drive ----------

test('Save to for a person: Google Drive is the one-click save; Docs and Slides run their action after the card shown in the app; agents get none one-click', async () => {
  const w = world()
  const person = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'export.saveTo' })
  const google = (list) => list.entries.filter((e) => e.cardId === 'googledrive').map((e) => [e.entryId, e.runs, e.action || null, Boolean(e.oneClick), e.lands, e.sendsWords])
  assert.deepEqual(google(person), [
    ['googledrive.drive', 'action', 'google.saveToDrive', true, 'file', 'This slate, as the file you pick'],
    ['googledrive.gdocs', 'action', 'google.exportDoc', false, 'file', 'The text of this slate\'s notes and a picture of it'],
    ['googledrive.gslides', 'action', 'google.exportSlides', false, 'file', 'A picture of each step of this slate\'s presentation, with its titles'],
  ])
  const agent = await w.service.placesList(w.adaToken, { shareId: 'shareP', place: 'export.saveTo' })
  assert.ok(agent.entries.every((e) => !e.oneClick && !e.action), 'an agent never runs an action from the list: its Drive save is a card')
  // Gamma never runs at once, for anyone
  assert.ok(person.entries.filter((e) => e.cardId === 'gamma').every((e) => e.runs === 'card' && !e.oneClick))
})

test('places.addStep: a landed note becomes the last step of the person\'s own deck (and of its kept deck), once; no deck, no note: said plainly', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { withNoteStep } = await import('../enterprise/server/place-step.mjs')
  const registry = createAppRegistry({ extraActions: placeActions(() => ({})) })
  const action = registry.get('places.addStep')
  assert.deepEqual([action.kind, action.tool.name, action.mounts.http.path, action.principals], ['write', 'add_presentation_step', '/slates/{shareId}/places/step', ['person', 'agent']])
  assert.ok(action.mounts.ddp)
  const slate = { shareId: 'shareP', nodes: [{ options: { id: 'n1', xPos: 0, yPos: 0, width: 100, height: 60 } }, { options: { id: 'gammaNote', xPos: 400, yPos: 50, width: 220, height: 90 } }] }
  const row = { _id: 'p1', userId: 'ada', viewpoints: [{ nodeIds: ['n1'], narrative: 'Intro' }], speakerNotes: ['Say hi'] }
  const made = withNoteStep(row, slate, 'gammaNote')
  assert.deepEqual([made.step, made.set.viewpoints.length, made.set.viewpoints[1].nodeIds], [2, 2, ['gammaNote']])
  assert.equal(made.set.deck, undefined, 'a camera deck is made from its steps when played')
  assert.equal(made.set.speakerNotes, undefined, 'the notes stay with their steps')
  // a kept deck (one that wears a style) gets the step too, framing the note
  const baked = { ...row, deck: { version: 5, style: null, decor: [], steps: [{ nodeIds: ['n1'], box: { x: 0, y: 0, width: 100, height: 60 } }] } }
  const kept = withNoteStep(baked, slate, 'gammaNote')
  assert.equal(kept.set.deck.steps.length, 2)
  assert.deepEqual(kept.set.deck.steps[1].nodeIds, ['gammaNote'])
  assert.equal(kept.set.deck.steps[1].box.x, 400)
  assert.deepEqual(withNoteStep({ ...row, viewpoints: [...row.viewpoints, { nodeIds: ['gammaNote'] }] }, slate, 'gammaNote'), { already: 2 })
  assert.deepEqual(withNoteStep(row, slate, 'nope'), { missing: true })
  // the handler: the caller's own latest deck, saved once
  const saved = []
  const deps = { latestPresentation: async (shareId, userId) => (userId === 'ada' ? row : null), savePresentation: async (id, set) => saved.push([id, set]) }
  const answer = await action.handler({ kind: 'person', userId: 'ada' }, { shareId: 'shareP', nodeId: 'gammaNote' }, { deps, resource: slate })
  assert.deepEqual(answer.body, { presentationId: 'p1', step: 2, steps: 2, already: false })
  assert.equal(saved.length, 1)
  await assert.rejects(action.handler({ kind: 'person', userId: 'sam' }, { shareId: 'shareP', nodeId: 'gammaNote' }, { deps, resource: slate }), (e) => e.code === 'no_presentation')
  await assert.rejects(action.handler({ kind: 'person', userId: 'ada' }, { shareId: 'shareP', nodeId: 'gone' }, { deps, resource: slate }), (e) => e.code === 'not_found')
  assert.ok(!/\bAI\b/.test(JSON.stringify([action.description, action.tool])), 'agent, not AI')
})

// ---------- review fixes (2026-12-03) ----------

test('a person\'s "Make a Gamma version": the card knows the note its result landed as, so "Add as step" can add it', async () => {
  const w = world()
  const ran = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' })
  const cardId = ran.cards[0].cardId
  const row = () => w.outside.rows.find((r) => r._id === cardId)
  assert.equal(row().nodeId, null, 'a person\'s place card is shown in their popover, not as a note')
  await w.service.approve(w.ada, { cardId })
  await run(w.queued)
  const notes = (await w.live.store.list('slateP')).flatMap((a) => a.items).filter((i) => i.kind === 'add')
  const ready = notes.find((i) => /^Ready in Gamma/.test(i.node.options.text))
  assert.ok(ready, 'the finished result lands as a linked note')
  assert.equal(row().resultNodeId, String(ready.node.options.id), 'the card keeps the id of its result note')
  const shown = publicCard(row(), 'ada')
  assert.equal(shown.resultNodeId, row().resultNodeId, 'the app reads it from the card')
  assert.equal(shown.link, 'https://gamma.app/docs/q1')
})

test('invite from places.run never defaults to the whole slate: only a person chooses it; an entry with nothing to send invites nothing', async () => {
  const w = world({ gammaHere: false })
  w.integrations.rows.find((r) => r._id === 'ig').defaultContextLevel = 'slate'
  // an agent (a token): nothing it may see, so it is refused before anything is invited
  await assert.rejects(w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'needs_see' && /person chooses/.test(e.message))
  assert.equal(w.connections.rows.filter((r) => r.galleryId === 'gamma').length, 0, 'nothing invited')
  // a person who chose nothing: the same
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'needs_see')
  assert.equal(w.connections.rows.filter((r) => r.galleryId === 'gamma').length, 0)
  assert.equal(w.outside.rows.length, 0)
  // a person who chose the whole slate here, on purpose: invited with it
  await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck', sees: 'slate' })
  assert.equal(w.connections.rows.find((r) => r.galleryId === 'gamma').contextLevel, 'slate')
  // a narrower default still counts (the selection), and an agent may then run with the selection
  const v = world({ gammaHere: false })
  v.integrations.rows.find((r) => r._id === 'ig').defaultContextLevel = 'selection'
  const ran = await v.service.placesRun(v.adaToken, { shareId: 'shareP', entryId: 'gamma.gamma-deck', selection: ['n2'] })
  assert.equal(v.connections.rows.find((r) => r.galleryId === 'gamma').contextLevel, 'selection')
  assert.equal(v.outside.rows.find((r) => r._id === ran.cards[0].cardId).args.inputText, 'Pricing: free for teams')
})

// 2026-12-03 TEST: the server wires nativeOn as a plain (sync) function; places.list must not call .catch on its result.
test('places.list works when the server wires nativeOn as a plain function, not a promise', async () => {
  const w = world({ nativeOn: () => true })
  const listed = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu' })
  assert.ok(listed.entries.some((e) => e.cardId === 'gamma'), 'Make a Gamma version is listed')
  const off = world({ nativeOn: () => false })
  const saveTo = await off.service.placesList(off.ada, { shareId: 'shareP', place: 'export.saveTo' })
  assert.ok(Array.isArray(saveTo.entries), 'a native integration turned off is left out, not an error')
})

// ---------- slice 2 (U6): Connect rows hidden per person, on the server; Connect's way back into a card ----------

function memory(clock = { t: 1_000_000 }) {
  const hidden = hiddenMemoryStore()
  const resumes = memoryStore()
  return { clock, hidden, resumes, store: createPlaceMemory({ hidden, resumes, now: () => clock.t }) }
}

test('place memory: a person hides and shows again their own Connect rows; another person\'s stay theirs; the list is capped', async () => {
  const { store } = memory()
  assert.deepEqual([...(await store.hiddenOf('ada'))], [])
  await store.hide('ada', 'gamma.gamma-deck')
  await store.hide('ada', 'gamma.gamma-deck')
  await store.hide('ada', 'gamma.gamma-doc')
  assert.deepEqual([...(await store.hiddenOf('ada'))], ['gamma.gamma-deck', 'gamma.gamma-doc'])
  assert.deepEqual([...(await store.hiddenOf('sam'))], [], 'per person')
  assert.deepEqual(await store.restore('ada', { entryIds: ['gamma.gamma-doc', 'nope.x'] }), { restored: ['gamma.gamma-doc'] })
  assert.deepEqual(await store.restore('ada'), { restored: ['gamma.gamma-deck'] })
  assert.equal((await store.hiddenOf('ada')).size, 0)
  for (let i = 0; i < HIDDEN_MAX + 5; i++) await store.hide('ada', `card${i}.e`)
  assert.equal((await store.hiddenOf('ada')).size, HIDDEN_MAX)
  assert.ok(!(await store.hiddenOf('ada')).has('card0.e'), 'the oldest drop off')
})

test('two hides at once both land (one atomic update each, the first one made by an upsert): none lost', async () => {
  const { store } = memory()
  await Promise.all([store.hide('ada', 'gamma.gamma-deck'), store.hide('ada', 'gamma.gamma-doc'), store.hide('ada', 'drive.save')])
  assert.deepEqual([...(await store.hiddenOf('ada'))].sort(), ['drive.save', 'gamma.gamma-deck', 'gamma.gamma-doc'])
  await Promise.all([store.restore('ada', { entryIds: ['gamma.gamma-doc'] }), store.hide('ada', 'gamma.gamma-web')])
  assert.deepEqual([...(await store.hiddenOf('ada'))].sort(), ['drive.save', 'gamma.gamma-deck', 'gamma.gamma-web'])
})

test('the Mongo hidden store is one atomic update per hide and per restore (no read, then write)', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  const block = src.slice(src.indexOf('const placeMemory = createPlaceMemory({'), src.indexOf('function storeOfLater('))
  assert.match(block, /async add\(userId, entryId, \{ max, at \}\) \{[\s\S]*?updateOne\(\{ _id: userId \}, pipeline, \{ upsert: true \}\)/)
  assert.match(block, /error\?\.code !== 11000/, 'the loser of a first-hide race is retried as an update')
  assert.match(block, /\$slice: \[\{ \$concatArrays/, 'moved to the end and capped in the same update')
  assert.match(block, /async remove\(userId, entryIds, \{ at \}\) \{[\s\S]*?updateOne\(\{ _id: userId \}, set\)/)
  assert.doesNotMatch(block, /PlaceHidden\.(findOneAsync|insertAsync|updateAsync)\([^)]*\)[\s\S]{0,80}PlaceHidden\.(insertAsync|updateAsync)/, 'no read-then-write')
})

test('hide, show again and the way back are rate-limited per person (30 a minute), like Cloud connect', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(src, /import \{ DDPRateLimiter \} from 'meteor\/ddp-rate-limiter'/)
  assert.match(src, /PLACE_MEMORY_METHODS = Object\.freeze\(\['places\.hide', 'places\.restore', 'places\.resumeStart', 'places\.resumeTake', 'places\.pending', 'places\.settlePending'\]\)/)
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: \(name\) => PLACE_MEMORY_METHODS\.includes\(name\), userId: \(\) => true \}, 30, 60_000\)/)
  const actions = readFileSync(new URL('../enterprise/server/actions.mjs', import.meta.url), 'utf8')
  for (const id of ['places.hide', 'places.restore', 'places.resumeStart', 'places.resumeTake']) assert.ok(actions.includes(`id: '${id}'`), `${id} is the method the rule names`)
})

test('the way back: a token bound to its person, taken once, within a quarter of an hour; only its hash is kept', async () => {
  const { store, resumes, clock } = memory()
  const made = await store.start('ada', { shareId: 'shareP', entryId: 'gamma.gamma-deck', place: 'present.menu' })
  assert.match(made.token, /^[A-Za-z0-9_-]{43}$/)
  assert.ok(!JSON.stringify(resumes.rows).includes(made.token), 'the token itself is never stored')
  assert.equal(new Date(made.expiresAt).getTime(), clock.t + RESUME_MS)
  // another person: as if there were no token
  await assert.rejects(store.take('sam', made.token), (e) => e.code === 'not_found')
  assert.deepEqual(await store.take('ada', made.token), { shareId: 'shareP', entryId: 'gamma.gamma-deck', place: 'present.menu' })
  await assert.rejects(store.take('ada', made.token), (e) => e.code === 'expired', 'one use')
  const late = await store.start('ada', { shareId: 'shareP', entryId: 'gamma.gamma-deck', place: 'present.menu' })
  clock.t += RESUME_MS
  await assert.rejects(store.take('ada', late.token), (e) => e.code === 'expired' && /expired/.test(e.message))
  for (const bad of ['', 'short', 'x'.repeat(65), 'has space'.padEnd(40, 'x'), null, 7]) await assert.rejects(store.take('ada', bad), (e) => e.code === 'invalid_request', String(bad))
})

test('two takes at once get it once (the store\'s claim), not twice', async () => {
  const { store } = memory()
  const made = await store.start('ada', { shareId: 'shareP', entryId: 'gamma.gamma-deck', place: 'present.menu' })
  const results = await Promise.allSettled([store.take('ada', made.token), store.take('ada', made.token)])
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
})

test('places.list leaves out the Connect rows a person hid (and says how many), for agents acting for them too; Show hidden brings them back', async () => {
  const { store } = memory()
  const w = world({ placeMemory: store, gammaHere: false, gammaConnected: false })
  const before = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu', discover: true })
  assert.deepEqual(before.entries.filter((e) => e.state === 'connect').map((e) => e.entryId), ['gamma.gamma-deck'])
  assert.equal(before.hidden, 0)
  assert.deepEqual(await w.service.placesHide(w.ada, { entryId: 'gamma.gamma-deck' }), { hidden: true })
  const after = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu', discover: true })
  assert.ok(!after.entries.some((e) => e.entryId === 'gamma.gamma-deck'))
  assert.equal(after.hidden, 1)
  // an agent acting for Ada sees what she sees
  const agent = await w.service.placesList(w.adaToken, { shareId: 'shareP', place: 'present.menu', discover: true })
  assert.ok(!agent.entries.some((e) => e.entryId === 'gamma.gamma-deck'))
  // Sam's menu is his own
  const sam = await w.service.placesList(w.sam, { shareId: 'shareP', place: 'present.menu', discover: true })
  assert.equal(sam.hidden, 0)
  // without discover, no Connect rows and no count
  assert.equal('hidden' in (await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu' })), false)
  // Show hidden for this place
  assert.deepEqual(await w.service.placesRestore(w.ada, { place: 'present.menu' }), { restored: ['gamma.gamma-deck'] })
  assert.equal((await w.service.placesList(w.ada, { shareId: 'shareP', place: 'present.menu', discover: true })).hidden, 0)
  // hidden in one place, it is hidden wherever that entry shows; another entry of the card is its own
  await w.service.placesHide(w.ada, { entryId: 'gamma.gamma-doc' })
  const saveTo = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'export.saveTo', discover: true })
  assert.ok(!saveTo.entries.some((e) => e.entryId === 'gamma.gamma-doc'))
})

test('hide, show again and the way back are a person\'s own, in the app: a token, an outside agent or a guest is refused; unknown entries and places too', async () => {
  const { store } = memory()
  const w = world({ placeMemory: store, gammaHere: false, gammaConnected: false })
  for (const who of [w.adaToken, { kind: 'agent', userId: 'ada', connector: { id: 'cg' } }, { kind: 'guest', userId: 'ada' }]) {
    await assert.rejects(w.service.placesHide(who, { entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_allowed')
    await assert.rejects(w.service.placesRestore(who, {}), (e) => e.code === 'not_allowed')
    await assert.rejects(w.service.placesResumeStart(who, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_allowed')
    await assert.rejects(w.service.placesResumeTake(who, { token: 'a'.repeat(43) }), (e) => e.code === 'not_allowed')
  }
  await assert.rejects(w.service.placesHide(w.ada, { entryId: 'gamma.not-an-entry' }), (e) => e.code === 'not_found')
  await assert.rejects(w.service.placesRestore(w.ada, { place: 'toolbar.secret' }), (e) => e.code === 'invalid_request')
})

test('the way back through the service: Ada, on a slate she edits, heading for an entry; Integrations hands it back once; a viewer gets none', async () => {
  const { store } = memory()
  const w = world({ placeMemory: store, gammaHere: false, gammaConnected: false })
  const back = await w.service.placesResumeStart(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-deck' })
  assert.equal(back.open, 'gamma', 'the Integrations page that connects it')
  assert.match(back.token, /^[A-Za-z0-9_-]{43}$/)
  await assert.rejects(w.service.placesResumeTake(w.sam, { token: back.token }), (e) => e.code === 'not_found', 'another person')
  assert.deepEqual(await w.service.placesResumeTake(w.ada, { token: back.token }), { shareId: 'shareP', entryId: 'gamma.gamma-deck', place: 'present.menu' })
  await assert.rejects(w.service.placesResumeTake(w.ada, { token: back.token }), (e) => e.code === 'expired')
  const drive = await w.service.placesResumeStart(w.ada, { shareId: 'shareP', entryId: 'googledrive.drive' })
  assert.equal(drive.open, 'google', 'the Drive card is the Google tile')
  await assert.rejects(w.service.placesResumeStart(w.viv, { shareId: 'shareP', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_allowed')
  await assert.rejects(w.service.placesResumeStart(w.ada, { shareId: 'shareP', entryId: 'gamma.nope' }), (e) => e.code === 'not_found')
  await assert.rejects(w.service.placesResumeStart(w.ada, { shareId: 'nope', entryId: 'gamma.gamma-deck' }), (e) => e.code === 'not_found')
})

test('hide, show again and the way back are Meteor methods only, for people (no route, no tool), with plain words', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const registry = createAppRegistry({ extraActions: [...connectorActions(() => ({})), ...placeActions(() => ({}))] })
  for (const id of ['places.hide', 'places.restore', 'places.resumeStart', 'places.resumeTake']) {
    const action = registry.get(id)
    assert.ok(action, id)
    assert.deepEqual(action.principals, ['person'], id)
    assert.equal(action.mounts.ddp, true, id)
    assert.ok(!action.mounts.http, `${id}: no route`)
    assert.ok(!action.tool, `${id}: no tool`)
    assert.ok(!/\bAI\b/.test(`${action.title} ${action.description}`), id)
  }
  assert.deepEqual(registry.get('places.restore').input.properties.place.enum, PLACE_IDS)
  assert.ok(registry.get('places.list').output.properties.hidden)
  const seen = []
  const fake = Object.fromEntries(['placesHide', 'placesRestore', 'placesResumeStart', 'placesResumeTake'].map((name) => [name, async (p, i) => (seen.push([name, p.kind, i]), { ok: name })]))
  const actions = Object.fromEntries(placeActions(() => fake).map((a) => [a.id, a]))
  assert.deepEqual(await actions['places.hide'].handler({ kind: 'person', userId: 'ada' }, { entryId: 'gamma.gamma-deck' }), { status: 200, body: { ok: 'placesHide' } })
  assert.deepEqual(await actions['places.resumeTake'].handler({ kind: 'person', userId: 'ada' }, { token: 'x' }), { status: 200, body: { ok: 'placesResumeTake' } })
  assert.deepEqual(seen.map((s) => s[0]), ['placesHide', 'placesResumeTake'])
})

// ---------- slice 3: Library > Recipes (library.recipe) and the note menu (note.menu) ----------

const LINEAR_ROW = { _id: 'il', ownerId: 'ada', kind: 'mcp', address: 'https://mcp.linear.app/mcp', host: 'mcp.linear.app', galleryId: 'linear', name: 'Linear', tools: [], status: 'active', defaultContextLevel: 'request', colorIndex: 4 }

test('Library > Recipes: with no slate, the catalog recipes of the tools a person connected are ready (their install wizard); one Connect row for the rest; a slate place still needs its shareId', async () => {
  const w = world()
  w.integrations.rows.push(LINEAR_ROW)
  const listed = await w.service.placesList(w.ada, { place: 'library.recipe', discover: true })
  assert.equal(listed.where, 'Library > Recipes')
  const ready = listed.entries.filter((e) => e.state === 'ready')
  // Linear (connected here) and Google Drive (Ada's Drive is connected in this world); Slack and GitHub are not
  assert.deepEqual(ready.map((e) => e.entryId), ['linear.linear-roadmap', 'linear.linear-cycle-board', 'linear.linear-release-map', 'googledrive.google-sheet-board', 'googledrive.google-design-doc'])
  assert.deepEqual([ready[0].kind, ready[0].sends, ready[0].recipe, ready[0].href, ready[0].sendsWords], ['recipe', 'none', 'linear-roadmap', '/recipes/install/linear-roadmap', 'Nothing from this slate'])
  const offered = listed.entries.filter((e) => e.state === 'connect' || e.state === 'unset')
  assert.ok(offered.length <= PLACES['library.recipe'].discover, JSON.stringify(offered))
  assert.ok(listed.entries.length <= PLACES['library.recipe'].max + PLACES['library.recipe'].discover)
  // nothing connected: no ready rows, never a dead one
  const none = world({ gammaConnected: false, gammaHere: false, driveHere: false })
  none.integrations.rows.splice(0, none.integrations.rows.length)
  assert.deepEqual((await none.service.placesList(none.ada, { place: 'library.recipe' })).entries, [])
  // every other place is on a slate
  await assert.rejects(w.service.placesList(w.ada, { place: 'present.menu' }), /shareId/)
  // an outside agent itself sees none; an agent acting for Ada sees what she sees
  assert.deepEqual((await w.service.placesList({ ...w.adaToken, connector: { id: 'c1' } }, { place: 'library.recipe' })).entries, [])
  assert.deepEqual((await w.service.placesList(w.adaToken, { place: 'library.recipe' })).entries.map((e) => e.entryId), ready.map((e) => e.entryId))
})

test('places.run on a recipe entry adds and sends nothing: it answers the install wizard link (MCP run_place_action), audited', async () => {
  const w = world()
  w.integrations.rows.push(LINEAR_ROW)
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareP', entryId: 'linear.linear-roadmap' })
  assert.deepEqual([ran.install, ran.recipe, ran.url, ran.cards], [true, 'linear-roadmap', 'https://test.slatebox.com/recipes/install/linear-roadmap', []])
  assert.equal(ran.state, undefined, 'ready: no state to explain')
  assert.match(ran.say, /Nothing is added until its person turns it on/)
  const person = await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'linear.linear-roadmap' })
  assert.equal(person.url, ran.url)
  // a recipe is not on a slate: the slate named does not decide it (one the person cannot edit, or agents paused there)
  assert.equal((await w.service.placesRun(w.ada, { shareId: 'no-such-slate', entryId: 'linear.linear-roadmap' })).url, ran.url)
  // every other entry still needs a slate the person edits
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'no-such-slate', entryId: 'gamma.gamma-deck' }))
  assert.deepEqual(w.calls, [])
  assert.equal(w.outside.rows.length, 0, 'no card')
  assert.ok(w.audits.some((a) => a.kind === 'place_install' && a.entryId === 'linear.linear-roadmap'))
  // not connected yet: the same link (the wizard connects inline), and its state says so
  const fresh = world()
  assert.equal((await fresh.service.placesRun(fresh.ada, { shareId: 'shareP', entryId: 'linear.linear-roadmap' })).state, 'connect')
  await assert.rejects(w.service.placesRun({ ...w.adaToken, connector: { id: 'c1' } }, { shareId: 'shareP', entryId: 'linear.linear-roadmap' }), /outside agent/)
  // Library > Recipes off a slate is listed by its own Meteor method, for people only (no route, no tool)
  const action = placeActions(() => w.service).find((a) => a.id === 'places.listLibrary')
  assert.deepEqual([action.kind, action.principals, action.mounts.ddp, action.mounts.http ?? null, action.tool ?? null], ['read', ['person'], true, null, null])
  assert.deepEqual((await action.handler(w.ada, { discover: true })).body.entries.filter((e) => e.state === 'ready').map((e) => e.entryId).slice(0, 3), ['linear.linear-roadmap', 'linear.linear-cycle-board', 'linear.linear-release-map'])
})

test('the note menu acts on the selection only: a change there sends the selected notes, never the slate, and asks for a selection first', async () => {
  const gammaNote = { ...GAMMA, places: [...GAMMA.places, { place: 'note.menu', key: 'gamma-note', write: 'doc', verb: 'doc', label: 'Make a Gamma doc', lands: 'link-note' }] }
  const cards = INVITE_CARDS.map((card) => (card.id === 'gamma' ? gammaNote : card))
  const w = world({ cards })
  const listed = await w.service.placesList(w.ada, { shareId: 'shareP', place: 'note.menu' })
  assert.deepEqual(listed.entries.map((e) => [e.entryId, e.sends, e.state]), [['gamma.gamma-note', 'selection', 'ready']])
  // its card says what goes: the selected notes, never "nothing" (review, 2026-12-10)
  assert.equal(listed.entries[0].sendsWords, 'The text of the notes you select')
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-note' }), /Select the notes/)
  await w.service.placesRun(w.ada, { shareId: 'shareP', entryId: 'gamma.gamma-note', selection: ['n2'] })
  const card = w.outside.rows.find((r) => r.kind === 'card')
  assert.equal(card.args.inputText, 'Pricing: free for teams', 'Gamma may see the whole slate, yet only the selected note goes')
  // an agent that may see only what is typed: needs-see first, never widened silently
  const typed = world({ cards, contextLevel: 'request' })
  assert.equal((await typed.service.placesList(typed.ada, { shareId: 'shareP', place: 'note.menu' })).entries[0].state, 'needs-see')
  // connected but not on this slate yet: no selection is refused before it is invited (nothing changes)
  const away = world({ cards, gammaHere: false })
  const before = away.connections.rows.length
  await assert.rejects(away.service.placesRun(away.ada, { shareId: 'shareP', entryId: 'gamma.gamma-note', sees: 'selection' }), /Select the notes/)
  assert.equal(away.connections.rows.length, before, 'nothing invited')
})
