// Agent places, the confirm slice (posture 12-11 edges B5): a custom MCP server (added by its address, no gallery
// card) gets suggested places from its allowed tools' words (places.mjs suggestPlaces), and its person confirms them
// on a small card (Keep / Not now) in Ask Slatebox and on the Integrations page. Nothing binds until kept; Keep binds
// exactly the ticked places; Not now is remembered (on the integration, so on every device); a kept place shows in
// places.list as a row that opens Ask Slatebox replying to that agent, only where the agent is on the slate.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/custom-places.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { INVITE_CARDS } from '../enterprise/common/gallery.mjs'
import {
  confirmWords, customEntryId, isCustomEntryId, keepChoices, keptLabel, notNowChoices, pendingSuggestions, placeSuggestions, suggestionKey, toolWords,
} from '../enterprise/common/custom-places.mjs'
import { parseEntryId, PLACES } from '../enterprise/common/places.mjs'
import { createConnectorService, memoryStore } from '../enterprise/server/service.mjs'
import { placeActions } from '../enterprise/server/actions.mjs'
import { placeClick, placeEntries, readEntry, RUNS } from '../enterprise/client/places/place-model.mjs'
import { sanitizeClientName } from '../web/app/imports/api/common/agent-label.mjs'
import { connectorSuggestions } from './connector-suggestions-world.mjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ACME = 'https://mcp.acme.example/mcp'
// What a person consented to for Acme (normalizeTools' shape): a deck maker, an uploader, a search, a delete
// (destructive, never offered) and an image maker they left off.
const ACME_TOOLS = [
  { name: 'create_presentation', title: 'Create a presentation', group: 'change', policy: 'allow', hash: 'h-deck' },
  { name: 'upload_file', group: 'change', policy: 'allow', hash: 'h-up' },
  { name: 'search_docs', group: 'lookup', policy: 'allow', hash: 'h-search' },
  { name: 'delete_presentation', group: 'change', destructive: true, policy: 'off', hash: 'h-del' },
  { name: 'generate_image', group: 'change', policy: 'off', hash: 'h-img' },
]
const acme = (extra = {}) => ({ _id: 'iAcme', ownerId: 'ada', kind: 'mcp', address: ACME, host: 'mcp.acme.example', galleryId: null, name: 'Acme', tools: structuredClone(ACME_TOOLS), status: 'active', defaultContextLevel: 'request', colorIndex: 4, ...extra })
const keys = (list) => list.map((s) => s.key)

function world({ acmeHere = true, roles = { ada: 'edit', sam: 'edit' } } = {}) {
  const slate = { _id: 'slateP', shareId: 'shareP', userId: 'ada', revision: 1, options: { name: 'Q1 plan' }, nodes: [] }
  const live = connectorSuggestions(slate)
  const audits = []
  const connections = memoryStore()
  const integrations = memoryStore()
  integrations.rows.push(acme())
  // Sam's own custom server: never Ada's to see or answer.
  integrations.rows.push(acme({ _id: 'iSam', ownerId: 'sam', name: 'Sam tools' }))
  if (acmeHere) connections.rows.push({ _id: 'cAcme', ownerId: 'ada', inviterName: 'Ada', slateId: 'slateP', shareId: 'shareP', name: 'Acme', address: ACME, host: 'mcp.acme.example', integrationId: 'iAcme', tools: structuredClone(ACME_TOOLS), contextLevel: 'request', mode: 'suggest', colorIndex: 4, agentId: 'agent-acme', status: 'active' })
  const service = createConnectorService({
    connections,
    outside: memoryStore(),
    integrations,
    slateSettings: memoryStore(),
    suggestions: { ...live.suggestions, keep: async () => null },
    fetch: async () => { throw new Error('no network in this test') },
    session: { discover: async () => { throw new Error('no network') }, callTool: async () => { throw new Error('nothing is called from a place') } },
    model: async () => { throw new Error('a place never asks the planner') },
    applyOperations: live.applyOperations,
    access: { forUser: async (shareId, userId) => (shareId === 'shareP' && roles[userId] ? { slate, canRead: true, canEdit: roles[userId] === 'edit' } : null), reload: async () => slate },
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: sanitizeClientName,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    gallery: async () => INVITE_CARDS,
    origin: () => 'https://test.slatebox.com',
    sleep: async () => {},
    later: () => {},
    audit: (entry) => audits.push(entry),
  })
  const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
  return { service, integrations, connections, audits, ada: person('ada'), sam: person('sam'), adaToken: { kind: 'agent', userId: 'ada', tokenId: 't-ada', scopes: ['slates:read', 'slates:write'] } }
}
const customRows = async (w, place, who = w.ada) => (await w.service.placesList(who, { shareId: 'shareP', place })).entries.filter((e) => e.runs === 'ask')
const refusal = (code) => (error) => error.code === code

// ---------- the model ----------

test('suggestions come from the allowed tools\' own words, never a destructive or switched-off tool, and start pending', () => {
  const suggested = placeSuggestions(acme())
  assert.deepEqual(suggested.map((s) => [s.place, s.tool, s.state]), [
    ['present.menu', 'create_presentation', 'pending'],
    ['ask.suggest', 'create_presentation', 'pending'],
    ['export.saveTo', 'upload_file', 'pending'],
    ['ask.suggest', 'search_docs', 'pending'],
  ])
  assert.ok(!suggested.some((s) => ['delete_presentation', 'generate_image'].includes(s.tool)))
  assert.deepEqual(suggested.map((s) => s.where), ['Present menu', 'Ask Slatebox suggestions', 'Export > Save to', 'Ask Slatebox suggestions'])
  assert.equal(suggested[0].toolTitle, 'Create a presentation')
  assert.equal(toolWords({ name: 'upload_file' }), 'upload file')
  assert.equal(suggestionKey(suggested[0]), 'present.menu|create_presentation')
  // a gallery agent's card says where it shows; a paused or signed-out server offers nothing yet
  assert.deepEqual(placeSuggestions(acme({ galleryId: 'gamma' })), [])
  assert.deepEqual(placeSuggestions(acme({ status: 'paused' })), [])
  assert.deepEqual(placeSuggestions(acme({ kind: 'slack' })), [])
})

test('Keep binds exactly the ticked places; the rest of the card is answered Not now; a changed tool is asked about again', () => {
  const at = new Date('2026-12-11T00:00:00Z')
  const made = keepChoices(acme(), ['present.menu|create_presentation', 'export.saveTo|upload_file'], at)
  assert.deepEqual(made.kept, ['present.menu|create_presentation', 'export.saveTo|upload_file'])
  assert.deepEqual(made.notNow, ['ask.suggest|create_presentation', 'ask.suggest|search_docs'])
  const after = acme({ placeChoices: made.choices })
  assert.deepEqual(placeSuggestions(after).map((s) => s.state), ['kept', 'notNow', 'kept', 'notNow'])
  assert.deepEqual(pendingSuggestions(after), [])
  // the tool's definition moved (a new consent, a new hash): its place is not kept any more, it waits again
  const moved = structuredClone(after)
  moved.tools[0].hash = 'h-deck-2'
  assert.deepEqual(placeSuggestions(moved).map((s) => s.state), ['pending', 'notNow', 'kept', 'notNow'])
  // refused: none, or one not suggested now; nothing changed
  assert.deepEqual(keepChoices(acme(), []), { empty: true })
  assert.deepEqual(keepChoices(acme(), ['present.menu|delete_presentation']), { unknown: ['present.menu|delete_presentation'] })
  // rest 'leave' (Integrations' Show here): the others keep waiting
  const one = keepChoices(acme(), ['ask.suggest|search_docs'], at, { rest: 'leave' })
  assert.deepEqual(one.notNow, [])
  assert.deepEqual(placeSuggestions(acme({ placeChoices: one.choices })).map((s) => s.state), ['pending', 'pending', 'pending', 'kept'])
})

test('Not now answers every pending place (or the ones named); a kept one named is removed; ids and labels are safe', () => {
  const none = notNowChoices(acme())
  assert.deepEqual(none.notNow.length, 4)
  assert.deepEqual(placeSuggestions(acme({ placeChoices: none.choices })).map((s) => s.state), ['notNow', 'notNow', 'notNow', 'notNow'])
  const kept = keepChoices(acme(), ['present.menu|create_presentation']).choices
  const removed = notNowChoices(acme({ placeChoices: kept }), ['present.menu|create_presentation'])
  assert.equal(placeSuggestions(acme({ placeChoices: removed.choices }))[0].state, 'notNow')
  assert.deepEqual(notNowChoices(acme(), ['x.y|z']), { unknown: ['x.y|z'] })
  const id = customEntryId('iAcme', 'present.menu|create_presentation')
  assert.ok(isCustomEntryId(id) && parseEntryId(id), id)
  assert.equal(customEntryId('iAcme', 'present.menu|create_presentation'), id, 'stable')
  assert.notEqual(customEntryId('iSam', 'present.menu|create_presentation'), id)
  assert.ok(!isCustomEntryId('gamma.gamma-deck'))
  const label = keptLabel('A very long agent name for tests', { toolTitle: 'Create a presentation from these notes' })
  assert.ok(label.length <= 40 && label.startsWith('Ask '), label)
  const words = confirmWords('Acme', pendingSuggestions(acme()))
  assert.equal(words.title, 'Show Acme in your menus?')
  assert.equal(words.about, 'Acme has tools that fit 3 places in Slatebox. Nothing shows there until you keep them.', 'two tools in Ask Slatebox\'s suggestions are one place')
  assert.equal(confirmWords('Acme', pendingSuggestions(acme()).slice(0, 1)).about, 'Acme has a tool that fits one place in Slatebox. Nothing shows there until you keep it.')
  assert.deepEqual([words.keep(4), words.keep(1), words.keep(0)], ['Keep all', 'Keep 1', 'Keep'])
  assert.ok(!/\bAI\b/.test(Object.values(words).filter((v) => typeof v === 'string').join(' ')), 'agent, not AI')
})

// ---------- the server ----------

test('suggestions are inert until kept: nothing shows in any place, and places.suggested lists them pending', async () => {
  const w = world()
  for (const place of Object.keys(PLACES).filter((p) => !PLACES[p].slateless)) assert.deepEqual(await customRows(w, place), [], place)
  const { servers } = await w.service.placesSuggested(w.ada, { pending: true })
  assert.deepEqual(servers.map((s) => [s.integrationId, s.name]), [['iAcme', 'Acme']], 'only Ada\'s own custom server')
  assert.deepEqual(servers[0].suggestions.map((s) => s.state), ['pending', 'pending', 'pending', 'pending'])
  assert.equal(servers[0].title, 'Show Acme in your menus?')
  assert.equal(w.integrations.rows.find((r) => r._id === 'iAcme').placeChoices, undefined, 'listing saves nothing')
})

test('Keep binds exactly those: the kept place shows a row that opens Ask Slatebox replying to the agent; nothing else shows', async () => {
  const w = world()
  const answer = await w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'] })
  assert.deepEqual(answer.kept, ['present.menu|create_presentation'])
  assert.deepEqual(answer.suggestions.map((s) => s.state), ['kept', 'notNow', 'notNow', 'notNow'])
  const rows = await customRows(w, 'present.menu')
  assert.equal(rows.length, 1)
  assert.deepEqual({ ...rows[0] }, {
    entryId: customEntryId('iAcme', 'present.menu|create_presentation'), place: 'present.menu', cardId: null, system: 'Acme', label: 'Ask Acme: Create a presentation', icon: null,
    verb: 'deck', kind: 'write', state: 'ready', runs: 'ask', agentId: 'agent-acme', custom: true, tool: 'create_presentation', sends: 'none',
    sendsWords: 'What you ask Acme, and the notes it may see here', costWords: '', lands: 'link-note', connectionId: 'cAcme', sees: 'request', integrationId: 'iAcme',
  })
  for (const place of ['ask.suggest', 'export.saveTo', 'import.from', 'make.picture', 'note.menu', 'present.step']) assert.deepEqual(await customRows(w, place), [], place)
  assert.ok(w.audits.some((a) => a.kind === 'integration_places_kept' && a.integrationId === 'iAcme'))
  // the row reads as an ask in the app, and its click is Ask Slatebox
  const [entry] = placeEntries(rows, 'present.menu')
  assert.deepEqual([entry.runs, entry.agentId, placeClick(entry)], ['ask', 'agent-acme', 'ask'])
  // places.run never runs it: it says where it is asked
  await assert.rejects(w.service.placesRun(w.ada, { shareId: 'shareP', entryId: entry.id }), refusal('runs_in_ask'))
})

test('a kept place shows only where the agent is on the slate, still allowed there, and only to its person in the app', async () => {
  const away = world({ acmeHere: false })
  await away.service.placesKeepSuggested(away.ada, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'] })
  assert.deepEqual(await customRows(away, 'present.menu'), [], 'not invited here: no row to click into nothing')
  const w = world()
  await w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'] })
  assert.deepEqual(await customRows(w, 'present.menu', w.sam), [], 'Sam edits the slate but did not keep it')
  assert.deepEqual(await customRows(w, 'present.menu', w.adaToken), [], 'an agent token asks the agent itself')
  // turned off on this slate: no row
  w.connections.rows[0].tools[0].policy = 'off'
  assert.deepEqual(await customRows(w, 'present.menu'), [])
  w.connections.rows[0].tools[0].policy = 'allow'
  w.connections.rows[0].status = 'paused'
  assert.deepEqual(await customRows(w, 'present.menu'), [])
})

test('Not now is remembered on the integration: the chat card does not ask again, and the Integrations page can show one again', async () => {
  const w = world()
  const answer = await w.service.placesNotNowSuggested(w.ada, { integrationId: 'iAcme' })
  assert.equal(answer.notNow.length, 4)
  assert.deepEqual((await w.service.placesSuggested(w.ada, { pending: true })).servers, [], 'nothing left for the chat card')
  assert.deepEqual(w.integrations.rows.find((r) => r._id === 'iAcme').placeChoices.notNow.length, 4, 'kept on the server, for every device')
  // still listed for the Integrations page, as Not now
  const page = (await w.service.placesSuggested(w.ada, { integrationId: 'iAcme' })).servers[0]
  assert.deepEqual(page.suggestions.map((s) => s.state), ['notNow', 'notNow', 'notNow', 'notNow'])
  assert.deepEqual(await customRows(w, 'present.menu'), [])
  // Show here: kept one, the others stay as they were
  const again = await w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['export.saveTo|upload_file'], rest: 'leave' })
  assert.deepEqual(again.suggestions.map((s) => s.state), ['notNow', 'notNow', 'kept', 'notNow'])
  assert.deepEqual((await customRows(w, 'export.saveTo')).map((r) => r.label), ['Ask Acme: upload file'])
  // Save to by name (Ask Slatebox's "save to Acme") never answers with it: it saves nothing itself
  await assert.rejects(w.service.placesSaveTo(w.ada, { shareId: 'shareP', to: 'Acme', check: true }), refusal('not_found'))
  // Remove: back to Not now, gone from the place
  await w.service.placesNotNowSuggested(w.ada, { integrationId: 'iAcme', keys: ['export.saveTo|upload_file'] })
  assert.deepEqual(await customRows(w, 'export.saveTo'), [])
})

test('only the person answers, for their own custom server, with keys suggested now', async () => {
  const w = world()
  await assert.rejects(w.service.placesKeepSuggested(w.adaToken, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'] }), refusal('not_allowed'))
  await assert.rejects(w.service.placesNotNowSuggested(w.adaToken, { integrationId: 'iAcme' }), refusal('not_allowed'))
  await assert.rejects(w.service.placesSuggested(w.adaToken, {}), refusal('not_allowed'))
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iSam', keys: ['present.menu|create_presentation'] }), refusal('not_found'), 'someone else\'s is not found')
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['present.menu|delete_presentation'] }), refusal('not_found'))
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: [] }), refusal('invalid_request'))
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'], rest: 'all' }), refusal('invalid_request'))
  // a gallery agent's card says where it shows
  w.integrations.rows.push(acme({ _id: 'iGamma', address: 'https://mcp.gamma.app/mcp', name: 'Gamma' }))
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iGamma', keys: ['present.menu|create_presentation'] }), refusal('invalid_request'))
  w.integrations.rows.find((r) => r._id === 'iAcme').status = 'paused'
  await assert.rejects(w.service.placesKeepSuggested(w.ada, { integrationId: 'iAcme', keys: ['present.menu|create_presentation'] }), refusal('not_active'))
  assert.equal(w.integrations.rows.find((r) => r._id === 'iAcme').placeChoices, undefined, 'nothing changed by a refusal')
})

test('the three actions are a person\'s own, in the app only (DDP), rate limited, and keepSuggested is audited', () => {
  const actions = new Map(placeActions(() => ({})).map((a) => [a.id, a]))
  for (const id of ['places.suggested', 'places.keepSuggested', 'places.notNowSuggested']) {
    const action = actions.get(id)
    assert.ok(action, id)
    assert.deepEqual(action.principals, ['person'], id)
    assert.deepEqual(action.mounts, { ddp: true, http: null }, id)
    assert.equal(action.tool, null, `${id}: no MCP tool, an agent never answers for its person`)
  }
  assert.equal(actions.get('places.keepSuggested').audit.action, 'integration.changed')
  const meteor = read('enterprise/server/meteor.js')
  assert.match(meteor, /CUSTOM_PLACE_METHODS = Object\.freeze\(\['places\.suggested', 'places\.keepSuggested', 'places\.notNowSuggested'\]\)/)
  assert.match(meteor, /name: \(name\) => CUSTOM_PLACE_METHODS\.includes\(name\), userId: \(\) => true \}, 30, 60_000\)/)
})

// ---------- the app ----------

test('the app reads an ask row only with its agent, and each surface draws the confirm card', () => {
  assert.ok(RUNS.includes('ask'))
  const row = { entryId: 'xabc.present-menu-1', place: 'present.menu', label: 'Ask Acme: Create a presentation', state: 'ready', runs: 'ask', agentId: 'agent-acme' }
  assert.equal(placeClick(readEntry(row)), 'ask')
  assert.equal(readEntry({ ...row, agentId: undefined }), null, 'no agent on this slate: no row')
  assert.equal(readEntry({ ...row, state: 'invite' }), null)
  const host = read('enterprise/client/places/PlaceEntries.jsx')
  assert.match(host, /if \(click === 'ask'\) \{\n\s+setChatOpen\(true\)\n\s+return setChatWith\(\{ agentId: entry\.agentId, nonce: Date\.now\(\) \}\)/)
  // Ask Slatebox (conversational parity): under the waiting cards, in the chat.pendingPlaces slot
  const chat = read('enterprise/client/places/ChatPendingPlaces.jsx')
  assert.match(chat, /<ChatPlaceSuggestions \/>/)
  assert.match(read('web/app/imports/ui/components/NativeCanvasConversation.jsx'), /<EnterpriseSlot name="chat\.pendingPlaces" shareId=\{shareId\} \/>/)
  // the Integrations page: inside a custom agent's controls only
  const page = read('enterprise/client/IntegrationsPage.jsx')
  assert.match(page, /\{integration\.kind === 'mcp' && !integration\.galleryId && integration\.status === 'active' && <IntegrationPlaces integrationId=\{integration\.integrationId\} \/>\}/)
  const wrappers = read('enterprise/client/places/CustomPlaces.jsx')
  assert.match(wrappers, /placesApi\.suggested/)
  assert.match(wrappers, /placesApi\.keepSuggested\(\{ integrationId: id, keys \}\)/)
  assert.match(wrappers, /placesApi\.notNowSuggested\(\{ integrationId: id \}\)/)
})

test('the card: every pending place ticked, Keep all and Not now; settings adds Shows in (Remove) and Not shown (Show here)', async () => {
  const { default: PlaceSuggestionsCard, keepLabel } = await import('../enterprise/client/places/PlaceSuggestionsCard.jsx')
  const server = (states) => {
    const suggestions = placeSuggestions(acme()).map((s, i) => ({ ...s, state: states[i] }))
    const words = confirmWords('Acme', suggestions.filter((s) => s.state === 'pending'))
    return { integrationId: 'iAcme', name: 'Acme', suggestions, title: words.title, about: words.about, how: words.how }
  }
  // the card's Keep words are the model's
  for (const [count, of] of [[0, 4], [1, 4], [4, 4], [1, 1]]) assert.equal(keepLabel(count, of), confirmWords('Acme', Array.from({ length: of }, (_, i) => ({ place: `p${i}` }))).keep(count))
  const html = renderToStaticMarkup(React.createElement(PlaceSuggestionsCard, { server: server(['pending', 'pending', 'pending', 'pending']) })).replace(/<style[^>]*>[^<]*<\/style>/g, '')
  assert.match(html, /Show Acme in your menus\?/)
  assert.equal((html.match(/data-place-suggestion-tick=/g) || []).length, 4)
  assert.equal((html.match(/checked=""/g) || []).length, 4, 'each starts ticked')
  assert.match(html, />Keep all</)
  assert.match(html, />Not now</)
  assert.match(html, /Present menu/)
  assert.match(html, /Nothing shows there until you keep them\./)
  assert.doesNotMatch(html, /\bAI\b/)
  // all answered, in the chat: nothing to draw
  assert.equal(renderToStaticMarkup(React.createElement(PlaceSuggestionsCard, { server: server(['kept', 'notNow', 'notNow', 'notNow']) })), '')
  const settings = renderToStaticMarkup(React.createElement(PlaceSuggestionsCard, { server: server(['kept', 'notNow', 'notNow', 'notNow']), settings: true })).replace(/<style[^>]*>[^<]*<\/style>/g, '')
  assert.match(settings, /Shows in/)
  assert.equal((settings.match(/data-place-suggestion-remove=/g) || []).length, 1)
  assert.equal((settings.match(/data-place-suggestion-keep-again=/g) || []).length, 3)
  assert.doesNotMatch(settings, /data-place-suggestions-keep=""/, 'nothing pending: no Keep button')
})

// r2w2-1213 walk: "Show <agent> in your menus? Keep / Not now" stayed in Ask Slatebox after the agent was removed from the
// slate. Removed on this page, its card goes too; invited again, it comes back.
test('the chat card for an agent goes when the agent is removed from the slate, and comes back when it is invited again', async () => {
  const { placeCardsShown } = await import('../enterprise/common/custom-places.mjs')
  const servers = [{ integrationId: 'i-acme', name: 'Acme' }, { integrationId: 'i-walk', name: 'Walk Ideas' }]
  assert.deepEqual(placeCardsShown(servers, [], []), servers, 'nothing removed: every card')
  assert.deepEqual(placeCardsShown(servers, ['i-walk'], []).map((s) => s.name), ['Acme'], 'removed: its card goes')
  assert.deepEqual(placeCardsShown(servers, ['i-walk'], [{ agentId: 'a', integrationId: 'i-walk' }]).map((s) => s.name), ['Acme', 'Walk Ideas'], 'invited again: back')
  assert.deepEqual(placeCardsShown(servers, ['i-walk'], [{ agentId: 'b' }]).map((s) => s.name), ['Acme'], 'another agent on the slate does not bring it back')
  assert.deepEqual(placeCardsShown(null, ['i-walk'], null), [])

  // wired: Remove marks the agent's integration; the roster carries it; the chat card reads both
  const agents = read('enterprise/client/AgentsOnSlate.jsx')
  // Remove marks it on this page and keeps it for after a reload (r2w3-1213 walk B: removedAgentCards)
  assert.match(agents, /if \(c\.integrationId\) \{\s*setRemovedIntegrations\(\(ids\) => \(ids\.includes\(c\.integrationId\) \? ids : \[\.\.\.ids, c\.integrationId\]\)\)\s*\/\/[^\n]*\n\s*rememberRemovedAgentCard\(Meteor\.userId\(\), c\.integrationId\)/)
  // and so does removing it by chat (the Disconnect card's Remove, connectors.disconnect)
  const disconnect = read('web/app/imports/ui/components/chat-cards/DisconnectCard.jsx')
  assert.match(disconnect, /setRemovedIntegrations\(\(ids\) => \(ids\.includes\(gone\) \? ids : \[\.\.\.ids, gone\]\)\)\s*rememberRemovedAgentCard\(Meteor\.userId\(\), gone\)/)
  assert.match(agents, /\.\.\.\(c\.integrationId && \{ integrationId: c\.integrationId \}\)/)
  const atoms = read('web/app/imports/ui/components/agentPresenceAtoms.mjs')
  assert.match(atoms, /export const removedIntegrationsAtom = atom\(\[\]\)/)
  const wrappers = read('enterprise/client/places/CustomPlaces.jsx')
  const chat = wrappers.slice(wrappers.indexOf('export function ChatPlaceSuggestions('), wrappers.indexOf('export function IntegrationPlaces('))
  assert.match(chat, /const servers = placeCardsShown\(all, removed, roster\)/)
  assert.match(chat, /useAtomValue\(removedIntegrationsAtom\)/)
  assert.match(chat, /const removed = \[\.\.\.removedHere, \.\.\.removedAgentCards\(userId\)\]/)
  assert.match(chat, /useAtomValue\(rosterExtrasAtom\)/)
})

// r2w4-1213 walk B: an agent invited after Ask Slatebox opened never showed its "Show <agent> in your menus?" card until
// a reload (places.suggested was read once, when the chat mounted). The roster gaining an integration reads it again.
test('the menus card is read again when an agent joins the slate after the chat opened, never twice on mount', async () => {
  const { rosterGained } = await import('../enterprise/common/custom-places.mjs')
  assert.equal(rosterGained(null, ['i-walk']), false, 'the mount reads it already')
  assert.equal(rosterGained([], ['i-walk']), true, 'invited after the chat opened')
  assert.equal(rosterGained(['i-walk'], ['i-walk', 'i-deep']), true)
  assert.equal(rosterGained(['i-walk', 'i-deep'], ['i-walk']), false, 'one leaving is not new')
  assert.equal(rosterGained(['i-walk'], ['i-walk']), false)
  assert.equal(rosterGained([], [null, '']), false)
  const wrappers = read('enterprise/client/places/CustomPlaces.jsx')
  const chat = wrappers.slice(wrappers.indexOf('export function ChatPlaceSuggestions('), wrappers.indexOf('export function IntegrationPlaces('))
  assert.match(chat, /const \[all, setServers, readSuggested\] = useSuggested\(\{ pending: true \}\)/)
  assert.match(chat, /if \(rosterGained\(rosterSeen\.current, onRoster\)\) readSuggested\(\)\s*rosterSeen\.current = onRoster/)
  // the chat's agents carry their connection, so "remove <agent>" can take one off (chat-intents/connect.mjs)
  const agents = read('enterprise/client/AgentsOnSlate.jsx')
  assert.match(agents, /connectionId: c\._id,\s*integrationId: c\.integrationId \|\| null,\s*removable: Boolean\(c\.removable\),/)
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /matchChatIntent\(message,\{vendors,onSlate:slateAgentsForIntents\(agents\),agentsHere:agents,shareId,integrations:integrationsOpen,pictures:held\.ask\?\.picturesHere\(\) \?\? null\}\)/)
  const board = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(board, /onSlate: slateAgentsForIntents\(agents\)/)
})
