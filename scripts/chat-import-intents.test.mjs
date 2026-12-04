// Conversational parity unit 2: import pickers in Ask Slatebox (owner, 2026-12-04: "import from Canva"
// shows the list of importable designs inline). Canva, Miro and a past Zoom meeting are one kind of data:
// import.from entries that name a pick action and the action it runs (enterprise/common/gallery.mjs), read
// by the chat's picker card, the Import a diagram dialog and places.list alike. The chat's import rows
// (web/app/imports/api/common/chat-intents/import.mjs) resolve a source from those entries; drawing words
// still draw. Every action they call is agent-bound (exec, MCP, API), except Google's browser Picker.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/chat-import-intents.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GALLERY, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { entriesFor, PLACE_PICK_SHAPES, pickStateOf } from '../enterprise/common/places.mjs'
import { checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { chatImportSources } from '../enterprise/client/places/chat-import-sources.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { canvaImportActions } from '../enterprise/server/canva-import.mjs'
import { miroActions } from '../enterprise/server/miro/actions.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { googleActions } from '../enterprise/server/google/actions.mjs'
import { placeActions } from '../enterprise/server/actions.mjs'
import { IMPORT_ROUTER_ROWS as CHAT_INTENT_ROWS, matchImportIntent as matchChatIntent } from '../web/app/imports/api/common/chat-intents/import-match.mjs'
import { IMPORT_ROWS, importReply, namedSource } from '../web/app/imports/api/common/chat-intents/import.mjs'
import { loadPicks } from '../web/app/imports/api/common/chat-intents/import-flow.mjs'
import { readFileSync } from 'node:fs'

const none = () => ({})
const registry = createAppRegistry({ extraActions: [...canvaImportActions(() => null), ...miroActions(none), ...liveActions(none), ...googleActions(none), ...placeActions(none)] })
const actions = new Map(registry.list().map((a) => [a.id, { kind: a.kind, destructive: a.tool?.annotations?.destructiveHint === true || a.destructive === true }]))
const SOURCES = chatImportSources()
const byName = Object.fromEntries(SOURCES.map((s) => [s.name, s]))

test('import.from holds Canva, Miro and a past Zoom meeting as data: each a pick action and the action it runs, checked like any entry', () => {
  const picks = entriesFor([...GALLERY, ...NATIVE_CARDS], 'import.from').filter(({ entry }) => entry.pick)
  assert.deepEqual(picks.map(({ card, entry }) => [card.id, entry.pick, entry.action]), [
    ['miroboard', 'miro.boards', 'miro.importBoard'],
    ['zoom', 'live.zoom.meetings', 'live.zoom.import'],
    ['canva', 'canva.designs', 'canva.importDesign'],
  ])
  for (const { card, entry } of picks) {
    const { places, problems } = checkPlaces(card.places, card, { actions })
    assert.deepEqual(problems, [], card.id)
    const checked = places.find((e) => e.key === entry.key)
    assert.deepEqual([checked.kind, checked.sends, checked.lands, checked.verb, checked.pick], ['native', 'none', 'notes', 'import', entry.pick], card.id)
    assert.ok(PLACE_PICK_SHAPES[entry.pick], `${entry.pick} says how it answers`)
    assert.equal(actions.get(entry.pick).kind, 'read', entry.pick)
    assert.ok(!/\bAI\b/.test(entry.label), 'agent, not AI')
  }
})

test('each pick shape names fields its action really answers, and the input its run action takes', () => {
  for (const [pick, shape] of Object.entries(PLACE_PICK_SHAPES)) {
    const action = registry.get(pick)
    assert.ok(action.output.properties[shape.list], `${pick} answers ${shape.list}`)
    const item = action.output.properties[shape.list].items.properties
    for (const field of [shape.id, shape.title, shape.thumbnail, shape.when].filter(Boolean)) assert.ok(item[field], `${pick} items have ${field}`)
    if (shape.more) assert.ok(action.input.properties[shape.more] && action.output.properties[shape.more], `${pick} pages with ${shape.more}`)
    if (shape.status) assert.equal(registry.get(shape.status).kind, 'read', shape.status)
  }
  const runOf = Object.fromEntries(SOURCES.map((s) => [s.pick, s.run]))
  for (const [pick, shape] of Object.entries(PLACE_PICK_SHAPES)) {
    const run = registry.get(runOf[pick])
    assert.ok(run.input.properties[shape.arg], `${runOf[pick]} takes ${shape.arg}`)
    if (shape.slate) assert.ok(run.input.properties.shareId, `${runOf[pick]} builds on a slate`)
    else assert.ok(run.input.properties.suggest, `${runOf[pick]} can land as suggestions to keep or discard`)
  }
  assert.ok(registry.get('slates.importDiagram').input.properties.suggest, 'a file lands as suggestions too')
})

test('every action the chat\'s import cards call is agent-bound with an HTTP mount (exec, MCP, API); Google\'s Picker stays the person\'s', () => {
  const bound = new Set(boundActions(registry).map((a) => a.id))
  for (const id of ['canva.designs', 'canva.importDesign', 'miro.boards', 'miro.importBoard', 'live.zoom.meetings', 'live.zoom.import', 'google.importFile', 'slates.importDiagram', 'places.list']) {
    assert.ok(bound.has(id), `${id} is in the exec client`)
    assert.ok(registry.get(id).mounts.http, `${id} has a route`)
    assert.ok(registry.get(id).tool?.name || id === 'slates.importDiagram', `${id} has a typed tool`)
  }
  const tools = Object.fromEntries(['canva.designs', 'canva.importDesign', 'miro.boards', 'miro.importBoard', 'live.zoom.meetings', 'live.zoom.import', 'google.importFile', 'places.list'].map((id) => [id, registry.get(id).tool.name]))
  assert.deepEqual(tools, {
    'canva.designs': 'list_canva_designs', 'canva.importDesign': 'import_canva_design', 'miro.boards': 'list_miro_boards', 'miro.importBoard': 'import_miro_board',
    'live.zoom.meetings': 'list_zoom_meetings', 'live.zoom.import': 'import_zoom_meeting', 'google.importFile': 'import_google_file', 'places.list': 'list_place_actions',
  })
  const google = CHAT_INTENT_ROWS.find((row) => row.intent === 'import.google')
  assert.deepEqual([google.personOnly, google.personOnlyReason, google.actionId], [true, 'browser picker', 'google.importFile'])
})

test('the chat\'s sources are those entries, with how each answers and where to connect', () => {
  assert.deepEqual(SOURCES.map((s) => [s.entryId, s.name, s.pick, s.run]), [
    ['miroboard.miro-import', 'Miro', 'miro.boards', 'miro.importBoard'],
    ['zoom.zoom-meeting', 'Zoom', 'live.zoom.meetings', 'live.zoom.import'],
    ['canva.canva-import', 'Canva', 'canva.designs', 'canva.importDesign'],
  ])
  for (const s of SOURCES) assert.equal(s.shape, PLACE_PICK_SHAPES[s.pick])
  assert.match(byName.Canva.connectHref, /^\/integrations\?open=/)
  const connect = () => {}
  assert.equal(chatImportSources(undefined, { connects: { 'miro.boards': connect } }).find((s) => s.name === 'Miro').connect, connect)
  // SharePoint and OneDrive join last, only where their switch is on (scripts/microsoft-chat-import.test.mjs): not a
  // gallery entry, read only by the person, with its own sign-in
  const withMicrosoft = chatImportSources(undefined, { microsoft: { connect } })
  assert.deepEqual(withMicrosoft.map((s) => s.entryId), [...SOURCES.map((s) => s.entryId), 'microsoft.sharepoint-import'])
  const microsoft = withMicrosoft.at(-1)
  assert.deepEqual([microsoft.pick, microsoft.run, microsoft.personOnly, microsoft.ownConnect, microsoft.connect], ['microsoft.browse', 'microsoft.importFile', true, true, connect])
  assert.ok(!PLACE_PICK_SHAPES[microsoft.pick], 'no gallery entry carries it')
})

const ctx = { importSources: SOURCES }
const said = (text, extra = {}) => matchChatIntent(text, { ...ctx, ...extra })

test('import rows resolve each source from the words: Canva, Miro, a Zoom meeting, Google Drive, a file', () => {
  for (const [text, name] of [
    ['import from Canva', 'Canva'], ['Import from canva', 'Canva'], ['bring in my Canva design', 'Canva'], ['can you import my latest canva design?', 'Canva'], ['show me my Canva designs', 'Canva'],
    ['import a Miro board', 'Miro'], ['please pull in our retro board from Miro', 'Miro'],
    ['turn my last Zoom meeting into a slate', 'Zoom'], ['import yesterday\'s zoom call', 'Zoom'], ['add my Zoom meeting', 'Zoom'],
  ]) {
    const hit = said(text)
    assert.equal(hit?.intent, 'import.pick', text)
    assert.equal(hit.params.source.name, name, text)
    assert.equal(hit.actionId, hit.params.source.pick, text)
    assert.equal(hit.card, 'picker', text)
    assert.equal(hit.mcpTool, 'list_place_actions', text)
  }
  for (const text of ['import from Google Drive', 'import a Google Doc', 'bring in my google sheet', 'import from my drive']) {
    const hit = said(text)
    assert.deepEqual([hit?.intent, hit?.card, hit?.actionId, hit?.personOnly, hit?.personOnlyReason], ['import.google', 'google', 'google.importFile', true, 'browser picker'], text)
  }
  const drawio = { name: 'flow.drawio', text: '<mxfile/>' }
  for (const text of ['import this file', 'import this drawio', 'import this', 'bring this in', '']) {
    const hit = said(text, { attachment: drawio })
    assert.deepEqual([hit?.intent, hit?.card, hit?.actionId, hit?.mcpTool], ['import.file', 'file', 'slates.importDiagram', 'import_diagram'], text)
    assert.equal(hit.params.attachment, drawio, text)
  }
  for (const text of ['import this file', 'import a drawio', 'import my visio diagram', 'import the attached file']) {
    const hit = said(text)
    assert.equal(hit?.intent, 'import.file', text)
    assert.equal(hit.params.attachment, null, `${text}: no attachment, so a Choose a file card`)
  }
})

test('drawing words still draw: "draw an import pipeline" and friends match no import row', () => {
  for (const text of [
    'draw an import pipeline', 'make a flowchart of our import process', 'add a note about Zoom', 'Draw a Canva-style mood board', 'brainstorm Miro alternatives',
    'how do I import from Canva?', 'import pipeline', 'a mind map of Zoom features', 'add a step: import the file', 'turn this into a mind map', 'what is in this file',
    'summarize my google doc notes', '',
  ]) assert.equal(said(text), null, text)
  // no sources here (enterprise code not running): naming a tool matches nothing, and the message goes on as before
  assert.equal(matchChatIntent('import from Canva', { importSources: [] }), null)
  assert.equal(namedSource('import from Canva', [{ name: 'Canva' }]), null, 'a source with no pick or run is not one')
})

test('more ways to ask: "Canva import", "make a slate from my last Zoom call"; sending TO a tool never opens its import picker', () => {
  for (const [text, name] of [
    ['Canva import', 'Canva'], ['miro import please', 'Miro'], ['make a slate from my last zoom call', 'Zoom'], ['start a new slate from a Canva design', 'Canva'],
    ['can you pull my canva designs in', 'Canva'], ['grab the retro board from miro', 'Miro'], ['bring in our Miro board', 'Miro'],
  ]) assert.equal(said(text)?.params?.source?.name, name, text)
  assert.equal(said('make a slate from my google doc')?.intent, 'import.google')
  // Export-direction words belong to Save to / export (or a drawing), not the import picker.
  for (const text of [
    'export to Canva', 'send this to Canva', 'bring this slate over to Canva', 'copy this board to Miro', 'add my boards to Miro',
    'put these notes into Miro', 'open this file in Miro', 'import this slate into Canva', 'bring this over to Google Drive', 'pull these notes into my google doc',
  ]) assert.equal(said(text), null, text)
  // Both directions named: from wins ("bring the board from Miro into this slate").
  assert.equal(said('bring the board from Miro into this slate')?.params?.source?.name, 'Miro')
})

test('a search is cut to what the pick action takes (Miro: 60 characters), so a long search is never refused', async () => {
  const calls = []
  const call = async (method, input) => { calls.push([method, input]); return { boards: [] } }
  await loadPicks(byName.Miro, call, { query: 'x'.repeat(100) })
  await loadPicks(byName.Canva, async (m, i) => { calls.push([m, i]); return { designs: [] } }, { query: 'y'.repeat(100) })
  assert.equal(calls[0][1].query.length, 60)
  assert.equal(calls[1][1].query.length, 100)
  assert.equal(registry.get('miro.boards').input.properties.query.maxLength, PLACE_PICK_SHAPES['miro.boards'].queryMax)
})

test('what Slatebox says above each card, in plain words (agent, not AI)', () => {
  assert.equal(importReply(said('import from Canva')), 'Pick a Canva design to bring in.')
  assert.equal(importReply(said('import a Miro board')), 'Pick a Miro board to bring in.')
  assert.equal(importReply(said('turn my last Zoom meeting into a slate')), 'Pick a Zoom meeting: the Slatebox agent builds this slate from it.')
  assert.match(importReply(said('import from Google Drive')), /Google Picker/)
  assert.equal(importReply(said('import this', { attachment: { name: 'flow.drawio', text: 'x' } })), 'Bringing in flow.drawio.')
  assert.equal(importReply(said('import this file')), 'Choose a diagram file to bring in.')
  for (const row of IMPORT_ROWS) assert.ok(row.mcpTool, `${row.intent} names its MCP tool`)
})

test('a pick entry\'s state comes from its status action, never the vendor: unset, connect, ready', () => {
  assert.equal(pickStateOf({ enabled: true, configured: false, connected: false }), 'unset')
  assert.equal(pickStateOf({ enabled: false, configured: true, connected: true }), 'unset')
  assert.equal(pickStateOf({ on: false, connected: false }), 'unset')
  assert.equal(pickStateOf({ enabled: true, configured: true, connected: false }), 'connect')
  assert.equal(pickStateOf({ on: true, connected: true }), 'ready')
  assert.equal(pickStateOf(null), null)
  assert.equal(pickStateOf({ plan: 'pro' }), null)
})

test('the chat runs the router before the drawing fallback, and renders a matched card by name', () => {
  const chat = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const router = chat.indexOf('matchChatIntent(message')
  assert.ok(router > 0 && router < chat.indexOf("Meteor.callAsync(via+'.preview'"), 'the router runs before the drawing preview')
  assert.ok(router < chat.indexOf('lib?.libraryTurn(message)'), 'and before the library reads the words')
  assert.match(chat, /turn\.card \? <ChatCardTurn/)
  assert.match(chat, /importSources:enterpriseSlots\.get\('chat\.importSources'\)/)
  const enterprise = readFileSync(new URL('../enterprise/client/index.jsx', import.meta.url), 'utf8')
  assert.match(enterprise, /api\.fill\('chat\.importSources', chatImportSources\(/)
  assert.match(enterprise, /api\.fill\('chat\.googlePicker', ChatGooglePick\)/)
  // The Import a diagram dialog keeps Miro's own component and leaves the Zoom meeting to the + menu.
  const picks = readFileSync(new URL('../enterprise/client/places/ImportPicks.jsx', import.meta.url), 'utf8')
  assert.match(picks, /OWN_COMPONENT = new Set\(\['miro\.boards', 'live\.zoom\.meetings'\]\)/)
})

test('a card kept on this device comes back closed and without a file\'s bytes, so reopening never repeats an import', () => {
  const chat = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(chat, /\.map\(\(\{next:_n,hint:_h,pending:_p,\.\.\.turn\}\)=>keptTurn\(turn\)\)/, 'every stored turn goes through keptTurn')
  // the import card's turn is shared with the board's chat (chat-cards/RoutedIntentCard.jsx ChatCardTurn)
  assert.match(chat, /import \{ChatCardTurn\} from '\.\/chat-cards\/RoutedIntentCard\.jsx'/)
  const cardTurn = readFileSync(new URL('../web/app/imports/ui/components/chat-cards/RoutedIntentCard.jsx', import.meta.url), 'utf8')
  assert.match(cardTurn, /useState\(!card\.resumed\)/, 'a resumed card waits for the person')
  assert.match(cardTurn, /data-chat-card-again=\{card\.name\}/)
  // keptTurn itself (the same lines, run here without React)
  const body = chat.slice(chat.indexOf('export function keptTurn'), chat.indexOf('/** A catalogue turn:'))
  const keptTurn = new Function(`${body.replace('export function', 'return function')}`)()
  const file = { id: 't1', reply: 'Bringing in flow.drawio.', card: { name: 'file', intent: 'import.file', params: { attachment: { name: 'flow.drawio', data: 'QUJD' } } } }
  assert.deepEqual(keptTurn(file).card, { name: 'file', intent: 'import.file', resumed: true, params: {} })
  const picker = { id: 't2', card: { name: 'picker', intent: 'import.pick', params: { source: { entryId: 'canva.canva-import' } } } }
  assert.deepEqual(keptTurn(picker).card.params, { source: { entryId: 'canva.canva-import' } })
  assert.equal(keptTurn(picker).card.resumed, true)
  const plain = { id: 't3', reply: 'hi' }
  assert.equal(keptTurn(plain), plain)
})
