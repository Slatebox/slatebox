// Ask Slatebox import transcripts (conversational parity unit 2): one per action, through the chat's own
// router and cards (scripts/chat-transcripts/import-harness.mjs), every call a registry action an agent reaches too.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/chat-transcripts/import.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { transcript } from './import-harness.mjs'
import { chatImportSources } from '../../enterprise/client/places/chat-import-sources.mjs'
import { GALLERY, NATIVE_CARDS } from '../../enterprise/common/gallery.mjs'
import { createConnectorService, memoryStore } from '../../enterprise/server/service.mjs'
import { React } from '../jsx-render.mjs'

const sources = chatImportSources()
const DESIGNS = { connected: true, status: 'active', designs: [{ id: 'DAF_LAUNCH01', title: 'Launch deck', url: 'https://www.canva.com/design/DAF_LAUNCH01/view', thumbnail: 'https://document-export.canva.com/launch.png' }, { id: 'DAF_RETRO002', title: 'Retro board' }], continuation: 'next-1' }
const SUGGESTED = (label) => ({ ok: true, mode: 'save', shareId: 'shareA', format: label.toLowerCase(), notes: 6, lines: 2, outcome: 'suggested', suggestions: [{ actionId: 'act-1' }], message: `${label}: 6 notes and 2 lines, suggested on the slate to keep or discard.` })

test('1. "import from Canva" lists the designs (canva.designs) on a picker card; picking one runs canva.importDesign as a keep/discard suggestion', async () => {
  const t = transcript({ sources, answers: { 'canva.designs': DESIGNS, 'canva.importDesign': SUGGESTED('Canva') } })
  const turn = await t.say('import from Canva')
  assert.equal(turn.reply, 'Pick a Canva design to bring in.')
  assert.deepEqual(t.calls, [['canva.designs', {}]])
  assert.match(turn.html, /data-picker-card="canva.canva-import"/)
  assert.match(turn.html, /data-picker-state="ready"/)
  assert.match(turn.html, /Launch deck/)
  assert.match(turn.html, /Retro board/)
  assert.match(turn.html, /src="https:\/\/document-export\.canva\.com\/launch\.png"/)
  assert.match(turn.html, /data-picker-more=""/, 'More: Canva has another page')
  await t.pick(turn, 'DAF_LAUNCH01')
  assert.deepEqual(t.calls.at(-1), ['canva.importDesign', { design: 'DAF_LAUNCH01', shareId: 'shareA', suggest: true }])
  assert.deepEqual(turn.suggestion, { actionId: 'act-1' }, 'Keep and Discard in the turn (SuggestionChoice)')
  assert.match(turn.reply, /keep or discard/)
})

test('1b. More asks canva.designs for the next page with its continuation and joins it on', async () => {
  const t = transcript({ sources, answers: { 'canva.designs': (input) => (input.continuation ? { connected: true, status: 'active', designs: [{ id: 'DAF_RETRO002', title: 'Retro board' }, { id: 'DAF_PLAN0003', title: 'Plan' }], continuation: null } : DESIGNS) } })
  const turn = await t.say('bring in my Canva design')
  await t.more(turn)
  assert.deepEqual(t.calls.at(-1), ['canva.designs', { continuation: 'next-1' }])
  assert.deepEqual(turn.picks.items.map((i) => i.id), ['DAF_LAUNCH01', 'DAF_RETRO002', 'DAF_PLAN0003'])
  assert.doesNotMatch(turn.html, /data-picker-more/, 'no More on the last page')
})

test('2. "import from Canva" when Canva is not connected answers the Connect card (U1), never a list', async () => {
  const notConnected = { connected: false, status: 'not_connected', designs: [], message: 'Connect Canva on the Integrations page.' }
  const ConnectCard = (props) => React.createElement('div', { 'data-connect-card': props.cardId, 'data-state': props.state }, `Connect ${props.name}`)
  const t = transcript({ sources, answers: { 'canva.designs': notConnected }, ConnectCard })
  const turn = await t.say('import from Canva')
  assert.equal(turn.picks.kind, 'connect')
  assert.match(turn.html, /data-connect-card="canva" data-state="connect"/)
  assert.doesNotMatch(turn.html, /data-picker-list/)
  // where no Connect card is registered yet, the card's own plain way to Integrations
  const bare = await transcript({ sources, answers: { 'canva.designs': notConnected } }).say('import from Canva')
  assert.match(bare.html, /data-picker-connect="canva"/)
  assert.match(bare.html, /href="\/integrations\?open=canva"/)
  // not set up on this server: it says so, nothing to click through to
  const unset = await transcript({ sources, answers: { 'canva.designs': { connected: false, status: 'not_configured', designs: [], message: 'Canva is not set up on this server yet.' } }, ConnectCard }).say('import from Canva')
  assert.match(unset.html, /data-state="unset"/)
})

test('3. "import a Miro board" lists miro.boards; picking one runs miro.importBoard as a suggestion', async () => {
  const t = transcript({ sources, answers: { 'miro.boards': { boards: [{ id: 'uXjVOab12cd=', name: 'Q3 retro', modifiedAt: '2026-12-01T10:00:00Z', url: 'https://miro.com/app/board/uXjVOab12cd=/' }] }, 'miro.importBoard': SUGGESTED('Miro') } })
  const turn = await t.say('import a Miro board')
  assert.deepEqual(t.calls, [['miro.boards', {}]])
  assert.match(turn.html, /Your Miro boards/)
  assert.match(turn.html, /Q3 retro/)
  await t.pick(turn, 'uXjVOab12cd=')
  assert.deepEqual(t.calls.at(-1), ['miro.importBoard', { board: 'uXjVOab12cd=', shareId: 'shareA', suggest: true }])
  assert.equal(turn.outcome.kind, 'suggestion')
  // Miro not connected (it refuses not_connected): the Connect card, with Miro's own sign-in where the app hands one in
  const refused = transcript({ sources, answers: { 'miro.boards': () => { throw Object.assign(new Error('Connect Miro first.'), { error: 'not_connected', reason: 'Connect Miro first.' }) } } })
  const away = await refused.say('import a Miro board')
  assert.equal(away.picks.kind, 'connect')
  assert.match(away.html, /Connect Miro/)
})

test('4. "turn my last Zoom meeting into a slate" lists live.zoom.meetings; picking one runs live.zoom.import on this slate', async () => {
  const t = transcript({ sources, answers: {
    'live.zoom.meetings': { meetings: [{ uuid: 'mtg-uuid-1', meetingId: '81234567890', topic: 'Monday standup', startTime: '2026-12-01T15:00:00Z', minutes: 15 }] },
    'live.zoom.import': { ok: true, sessionId: 's1', updates: 3, recap: true, topic: 'Monday standup', minutes: 15, shareId: 'shareA', from: 'transcript' },
  } })
  const turn = await t.say('turn my last Zoom meeting into a slate')
  assert.equal(turn.reply, 'Pick a Zoom meeting: the Slatebox agent builds this slate from it.')
  assert.deepEqual(t.calls, [['live.zoom.meetings', {}]])
  assert.match(turn.html, /Monday standup/)
  await t.pick(turn, 'mtg-uuid-1')
  assert.deepEqual(t.calls.at(-1), ['live.zoom.import', { uuid: 'mtg-uuid-1', shareId: 'shareA' }])
  assert.deepEqual([turn.outcome.kind, turn.reply], ['built', 'Built from Monday standup: 3 updates on this slate. Undo takes each one back.'])
})

test('5. "import from Google Drive" answers Choose in Google Picker; the click and the file chosen run google.importFile', async () => {
  const Picker = (props) => React.createElement('button', { 'data-chat-google-pick': '' }, props.label)
  const t = transcript({ sources, Picker, answers: { 'google.importFile': { name: 'Roadmap', actions: ['act-g'], added: { notes: 4, lines: 0 } } } })
  const turn = await t.say('import from Google Drive')
  assert.equal(turn.intent.personOnly, true)
  assert.equal(turn.intent.personOnlyReason, 'browser picker')
  assert.match(turn.html, /data-google-import-card="ready"/)
  assert.match(turn.html, /Choose in Google Picker/)
  assert.deepEqual(t.calls, [], 'nothing runs before the person\'s click')
  await t.chooseGoogle(turn, { id: 'docFile0000001', name: 'Roadmap' })
  assert.deepEqual(t.calls, [['google.importFile', { shareId: 'shareA', fileId: 'docFile0000001' }]])
  assert.deepEqual(turn.suggestion, { actionId: 'act-g' })
  assert.equal(turn.reply, 'Roadmap: 4 notes on the slate to keep or discard.')
  // no Picker on this server: said plainly
  const none = await transcript({ sources }).say('import a Google Doc')
  assert.match(none.html, /not available on this server/)
})

test('6. "import this file" with a .drawio attachment runs slates.importDiagram as suggestions; without one, a Choose a file card', async () => {
  const t = transcript({ sources, answers: { 'slates.importDiagram': SUGGESTED('draw.io') } })
  const turn = await t.say('import this file', { attachment: { name: 'flow.drawio', text: '<mxfile><diagram/></mxfile>' } })
  assert.equal(turn.intent.intent, 'import.file')
  assert.deepEqual(t.calls, [['slates.importDiagram', { fileName: 'flow.drawio', text: '<mxfile><diagram/></mxfile>', shareId: 'shareA', suggest: true }]])
  assert.deepEqual(turn.suggestion, { actionId: 'act-1' })
  assert.match(turn.reply, /draw\.io: 6 notes and 2 lines/)
  const ask = await transcript({ sources }).say('import this drawio')
  assert.match(ask.html, /data-file-import-choose=""/)
})

test('7. places.list for import.from lists Canva, Miro and Zoom with their pick and run actions, as agents discover them', async () => {
  const slate = { _id: 'slateA', shareId: 'shareA', userId: 'ada', name: 'Plan', nodes: [] }
  const service = createConnectorService({
    connections: memoryStore(), integrations: memoryStore(), slateSettings: memoryStore(), outside: memoryStore(), suggestions: {},
    access: { forUser: async (shareId, userId) => (shareId === 'shareA' && userId === 'ada' ? { slate, canRead: true, canEdit: true } : null), forToken: async (_principal, shareId) => (shareId === 'shareA' ? { slate, canRead: true, canEdit: true } : null), reload: async () => slate },
    gallery: async () => [...GALLERY],
    oauthApps: { zoom: { clientId: 'zoom-app' }, canva: { clientId: 'canva-app' } },
    nativeState: async (address) => (address === NATIVE_CARDS.find((c) => c.id === 'canva').url ? 'ready' : null),
    pickState: async (pick) => ({ 'miro.boards': 'ready', 'live.zoom.meetings': 'ready' })[pick] ?? null,
    origin: () => 'https://app.slatebox.com',
  })
  for (const who of [{ kind: 'person', userId: 'ada', scopes: ['slates:read', 'slates:write'] }, { kind: 'agent', userId: 'ada', tokenId: 't-ada', scopes: ['slates:read', 'slates:write'] }]) {
    const listed = await service.placesList(who, { shareId: 'shareA', place: 'import.from' })
    const rows = listed.entries.map((e) => [e.entryId, e.system, e.state, e.pick, e.action])
    assert.deepEqual(rows, [
      ['miroboard.miro-import', 'Miro', 'ready', 'miro.boards', 'miro.importBoard'],
      ['zoom.zoom-meeting', 'Zoom', 'ready', 'live.zoom.meetings', 'live.zoom.import'],
      ['canva.canva-import', 'Canva', 'ready', 'canva.designs', 'canva.importDesign'],
    ], who.kind)
  }
  // not connected: Connect rows, only when asked (discover), at most the place's two, one per agent
  const away = createConnectorService({
    connections: memoryStore(), integrations: memoryStore(), slateSettings: memoryStore(), outside: memoryStore(), suggestions: {},
    access: { forUser: async () => ({ slate, canRead: true, canEdit: true }), reload: async () => slate },
    gallery: async () => [...GALLERY], oauthApps: { zoom: { clientId: 'zoom-app' } },
    pickState: async () => 'connect', nativeState: async () => 'connect', origin: () => 'https://app.slatebox.com',
  })
  const ada = { kind: 'person', userId: 'ada', scopes: ['slates:read', 'slates:write'] }
  assert.deepEqual((await away.placesList(ada, { shareId: 'shareA', place: 'import.from' })).entries, [])
  const discovered = await away.placesList(ada, { shareId: 'shareA', place: 'import.from', discover: true })
  assert.deepEqual(discovered.entries.map((e) => [e.cardId, e.state]), [['miroboard', 'connect'], ['zoom', 'connect']])
})
