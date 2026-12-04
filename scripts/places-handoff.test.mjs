// Conversational parity, unit 3: places.run's hand-off for built-in actions into the person's own account
// (Save to Canva, Google Docs, Google Slides). An agent's run (MCP run_place_action, save_to, exec, the API)
// sends nothing: it queues a pending card for that person on that slate ({ pending, cardId, url }), shown in
// their Ask Slatebox and on the slate, which only they approve (their click then runs the same person-only
// action) or decline. It expires; nobody else sees it; an agent never lists, approves or declines it.
// Gamma's entries still make the action card that waits for Approve.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/places-handoff.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exportWorld } from './chat-transcripts/export-world.mjs'
import { createPlaceMemory, handoffMemoryStore, hiddenMemoryStore } from '../enterprise/server/place-memory.mjs'
import { memoryStore } from '../enterprise/server/service.mjs'
import { PLACE_PENDING_MAX, PLACE_PENDING_MS } from '../enterprise/common/places.mjs'
import { placeActions } from '../enterprise/server/actions.mjs'
import { chatEntry, clickSteps, pendingOf, readPending, saveToState } from '../enterprise/client/places/place-model.mjs'

const PENDING_ID = /^h[A-Za-z0-9_-]{10,40}$/

test('places.run from an agent: Canva design, Canva graphic, Google Docs and Google Slides each come back pending, with the card and the address that opens it', async () => {
  const w = exportWorld()
  for (const entryId of ['canva.canva-design', 'canva.canva-graphic', 'googledrive.gdocs', 'googledrive.gslides']) {
    const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId })
    assert.equal(ran.pending, true, entryId)
    assert.match(ran.cardId, PENDING_ID, entryId)
    assert.equal(ran.url, `https://test.slatebox.com/canvas/shareX?place-pending=${ran.cardId}`, entryId)
    assert.deepEqual(ran.cards, [])
    assert.match(ran.say, /waits for you: approve it in Ask Slatebox or on the slate\. Nothing is sent until you do\./)
    assert.ok(Date.parse(ran.expiresAt) > Date.now())
  }
  const pending = (await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending
  assert.deepEqual(pending.map((p) => [p.entryId, p.format ?? null]), [['canva.canva-design', 'design'], ['canva.canva-graphic', 'graphic'], ['googledrive.gdocs', null], ['googledrive.gslides', null]])
  assert.equal(w.outsideCalls.length, 0, 'nothing reached Canva or Google')
})

test('Google Drive from an agent: its card on the slate (only Ada approves it), said as pending with the card and the slate\'s address', async () => {
  const w = exportWorld()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'googledrive.drive', format: 'pdf' })
  assert.equal(ran.pending, true)
  assert.equal(ran.cardId, ran.cards[0].cardId)
  assert.equal(ran.url, 'https://test.slatebox.com/canvas/shareX')
  assert.deepEqual([ran.cards[0].state, ran.cards[0].tool, ran.cards[0].args], ['waiting', 'save_slate_to_drive', { format: 'pdf' }])
  assert.ok(ran.cards[0].nodeId, 'its card is on the slate for Ada')
  await assert.rejects(w.service.approve(w.adaToken, { cardId: ran.cardId }), (e) => e.code === 'approver_only')
  assert.equal(w.outsideCalls.length, 0)
})

test('the same entry run again while it waits is that card (repeated), not a second one; another slate is another card', async () => {
  const w = exportWorld()
  const one = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' })
  const two = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' })
  assert.equal(two.cardId, one.cardId)
  assert.equal(two.repeated, true)
  assert.equal((await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending.length, 1)
})

test('an agent principal cannot list, approve or decline a pending card; another person cannot see or answer it', async () => {
  const w = exportWorld()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' })
  for (const who of [w.adaToken, { kind: 'agent', userId: 'ada', connector: { id: 'cg' } }, { kind: 'guest', userId: 'ada' }]) {
    await assert.rejects(w.service.placesPending(who, { shareId: 'shareX' }), (e) => e.code === 'not_allowed')
    await assert.rejects(w.service.placesSettlePending(who, { cardId: ran.cardId, outcome: 'approved' }), (e) => e.code === 'not_allowed')
  }
  // Sam can edit the slate, but the card is Ada's alone: he sees none, and answering it reads as no card
  assert.deepEqual((await w.service.placesPending(w.sam, { shareId: 'shareX' })).pending, [])
  await assert.rejects(w.service.placesSettlePending(w.sam, { cardId: ran.cardId, outcome: 'approved' }), (e) => e.code === 'not_found')
  // Ada approves, once
  const settled = await w.service.placesSettlePending(w.ada, { cardId: ran.cardId, outcome: 'approved' })
  assert.deepEqual([settled.state, settled.entryId, settled.shareId], ['approved', 'canva.canva-design', 'shareX'])
  await assert.rejects(w.service.placesSettlePending(w.ada, { cardId: ran.cardId, outcome: 'approved' }), (e) => e.code === 'expired')
  assert.deepEqual((await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending, [])
})

test('declined is gone; a pending card expires after a day and can no longer be approved', async () => {
  let now = Date.parse('2026-12-04T12:00:00Z')
  const memory = createPlaceMemory({ hidden: hiddenMemoryStore(), resumes: memoryStore(), handoffs: handoffMemoryStore(), now: () => now })
  const made = await memory.queue('ada', { shareId: 's', entryId: 'canva.canva-design', place: 'export.saveTo', format: 'design', by: { kind: 'agent', tokenId: 't', name: 'Claude' } })
  assert.equal(Date.parse(made.expiresAt) - now, PLACE_PENDING_MS)
  assert.deepEqual((await memory.pendingOf('ada', { shareId: 's' })).map((p) => [p.cardId, p.by]), [[made.cardId, 'Claude']])
  const other = await memory.queue('ada', { shareId: 's', entryId: 'googledrive.gdocs', place: 'export.saveTo' })
  await memory.settle('ada', other.cardId, 'declined')
  assert.deepEqual((await memory.pendingOf('ada')).map((p) => p.cardId), [made.cardId])
  now += PLACE_PENDING_MS + 1
  assert.deepEqual(await memory.pendingOf('ada'), [])
  await assert.rejects(memory.settle('ada', made.cardId, 'approved'), (e) => e.code === 'expired')
  await assert.rejects(memory.settle('ada', 'not-a-card', 'approved'), (e) => e.code === 'not_found')
  await assert.rejects(memory.settle('ada', made.cardId, 'maybe'), (e) => e.code === 'invalid_request')
  // a flood is refused: at most PLACE_PENDING_MAX waiting for one person
  for (let i = 0; i < PLACE_PENDING_MAX; i++) await memory.queue('bo', { shareId: `s${i}`, entryId: 'canva.canva-design', place: 'export.saveTo' })
  await assert.rejects(memory.queue('bo', { shareId: 'more', entryId: 'canva.canva-design', place: 'export.saveTo' }), (e) => e.code === 'too_many')
})

test('not connected: needs_connect with the Integrations address (the person connects it); not set up here: not_configured; nothing queued', async () => {
  const off = exportWorld({ canva: 'connect' })
  await assert.rejects(off.service.placesRun(off.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' }), (e) => e.code === 'needs_connect' && e.details?.url === 'https://test.slatebox.com/integrations?open=canva')
  const unset = exportWorld({ canva: 'unset' })
  await assert.rejects(unset.service.placesRun(unset.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' }), (e) => e.code === 'not_configured')
  assert.deepEqual((await off.service.placesPending(off.ada, { shareId: 'shareX' })).pending, [])
  // a format the entry does not offer
  const w = exportWorld()
  await assert.rejects(w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design', format: 'png' }), (e) => e.code === 'invalid_request')
})

test('Gamma still yields its approval card from an agent (not a hand-off); the agent cannot approve it', async () => {
  const w = exportWorld()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'gamma.gamma-doc' })
  assert.equal(ran.pending, undefined)
  assert.equal(ran.cards.length, 1)
  assert.equal(ran.cards[0].state, 'waiting')
  await assert.rejects(w.service.approve(w.adaToken, { cardId: ran.cards[0].cardId }), (e) => e.code === 'approver_only')
  assert.deepEqual(w.outsideCalls, [])
})

test('places.saveTo (save_to): by name; resolve says which entry and its state, run queues it as places.run does', async () => {
  const w = exportWorld()
  const resolved = await w.service.placesSaveTo(w.ada, { shareId: 'shareX', to: 'a Google Doc', check: true })
  assert.deepEqual([resolved.entry.entryId, resolved.entry.state, resolved.entry.runs], ['googledrive.gdocs', 'ready', 'action'])
  const ran = await w.service.placesSaveTo(w.adaToken, { shareId: 'shareX', to: 'Canva graphic' })
  assert.equal(ran.pending, true)
  assert.equal((await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending[0].entryId, 'canva.canva-graphic')
  const gamma = await w.service.placesSaveTo(w.adaToken, { shareId: 'shareX', to: 'Gamma webpage' })
  assert.equal(gamma.cards[0].entryId, 'gamma.gamma-web')
  await assert.rejects(w.service.placesSaveTo(w.adaToken, { shareId: 'shareX', to: 'my notes' }), (e) => e.code === 'not_found' && /Slatebox can save this slate to .*Canva design/.test(e.message) && e.details.offered.includes('Google Docs'))
  const off = exportWorld({ canva: 'connect' })
  const connect = await off.service.placesSaveTo(off.ada, { shareId: 'shareX', to: 'Canva', check: true })
  assert.deepEqual([connect.entry.state, connect.connectUrl], ['connect', 'https://test.slatebox.com/integrations?open=canva'])
})

test('the registry actions: save_to on every surface; pending and settle are the person\'s own (DDP only)', () => {
  const by = Object.fromEntries(placeActions(() => ({})).map((a) => [a.id, a]))
  const saveTo = by['places.saveTo']
  assert.deepEqual([saveTo.tool.name, saveTo.kind, saveTo.mounts.http.method, saveTo.mounts.http.path, saveTo.mounts.ddp], ['save_to', 'write', 'POST', '/slates/{shareId}/save-to', true])
  assert.deepEqual(saveTo.principals, ['person', 'agent'])
  for (const id of ['places.pending', 'places.settlePending']) {
    assert.deepEqual(by[id].principals, ['person'], id)
    assert.deepEqual([by[id].mounts.ddp, by[id].mounts.http ?? null], [true, null], id)
    assert.equal(by[id].tool ?? null, null, `${id} is no tool`)
  }
  const run = by['places.run']
  for (const key of ['pending', 'cardId', 'url', 'expiresAt', 'cards']) assert.ok(run.output.properties[key], key)
  assert.match(run.description, /pending card for that person/)
  assert.doesNotMatch(run.description, /runs_in_app/)
})

test('the app reads a pending card and the Save to answer the same way the server writes them', () => {
  const entry = { entryId: 'googledrive.drive', place: 'export.saveTo', cardId: 'googledrive', system: 'Google Drive', label: 'Google Drive', state: 'ready', runs: 'action', action: 'google.saveToDrive', oneClick: true, formats: ['png', 'pdf', 'slate'], client: 'render', lands: 'file' }
  const item = readPending({ cardId: 'hAbCdEfGhIjK12', by: 'Claude', expiresAt: '2026-12-05T12:00:00.000Z', format: 'pdf', entry })
  assert.deepEqual([item.cardId, item.by, item.entry.oneClick, item.entry.formats], ['hAbCdEfGhIjK12', 'Claude', false, ['pdf', 'png', 'slate']], 'the card first, the asked format first')
  assert.deepEqual(clickSteps(item.entry), ['render', 'google.saveToDrive'])
  assert.equal(readPending({ cardId: 'h1', entry: { ...entry, runs: 'card' } }), null, 'only built-in actions are pending cards')
  assert.equal(pendingOf('?place-pending=hAbCdEfGhIjK12'), 'hAbCdEfGhIjK12')
  assert.equal(pendingOf('?place-pending=../x'), null)
  assert.equal(chatEntry({ oneClick: true }).oneClick, false)
  assert.deepEqual(saveToState({ entry: { ...entry, state: 'connect' }, connectUrl: 'https://x/integrations?open=googledrive' }).kind, 'connect')
  assert.deepEqual(saveToState(null, { reason: 'Slatebox can save this slate to Canva design.', details: { offered: ['Canva design'] } }), { kind: 'none', entry: null, others: [], offered: ['Canva design'], message: 'Slatebox can save this slate to Canva design.' })
})
