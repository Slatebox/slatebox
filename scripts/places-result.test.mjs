// places.result: what became of a save an agent asked for, told only to its person and the agent that asked, with the
// address of what was made. The person's click runs each save (Canva, Google Docs, Google Slides); Drive and Gamma run
// from their cards. (enterprise/server/service.mjs placesResult, placeSaving; place-memory.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/places-result.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exportWorld } from './chat-transcripts/export-world.mjs'
import { ANSWERED_MS, SAVING_MS, createPlaceMemory, handoffMemoryStore, hiddenMemoryStore } from '../enterprise/server/place-memory.mjs'
import { createCanvaHandoff } from '../enterprise/server/canva-handoff.mjs'
import { memoryStore } from '../enterprise/server/service.mjs'
import { placeActions } from '../enterprise/server/actions.mjs'
import { googleActions } from '../enterprise/server/google/actions.mjs'
import { PLACE_PENDING_MS } from '../enterprise/common/places.mjs'
import { sendFileToCanva } from '../web/app/server/canva/send.mjs'

const other = (token) => ({ ...token, tokenId: 't-another', tokenName: 'Another' })
const approve = async (w, cardId) => w.service.placesSettlePending(w.ada, { cardId, outcome: 'approved' })
const gone = { status: 404, code: 'not_found' }

test('Canva and Google: waiting, then approved and being made, then done with the address, through the actions the click runs', async () => {
  const DOC = 'https://docs.google.com/document/d/abc/edit'
  const DECK = 'https://docs.google.com/presentation/d/abc/edit'
  const DESIGN = 'https://www.canva.com/design/DAF/edit'
  const w = exportWorld()
  const saving = w.service.placeSaving
  const google = Object.fromEntries(googleActions(() => ({ exportDoc: async () => ({ url: DOC }), exportSlides: async () => ({ url: DECK }) }), { saving }).map((a) => [a.id, a]))
  const canva = createCanvaHandoff(() => ({ configured: async () => true, importFile: async () => ({ editUrl: DESIGN, title: 'Q1' }), uploadAsset: async () => ({ name: 'Q1' }) }), { saving })
  const toCanva = (target) => sendFileToCanva({ principal: w.ada, slate: w.slate, made: { bytes: Buffer.from('x'), mimeType: 'x/y', fileName: 'q1.pptx' }, target, deps: { appOrigin: () => 'https://test.slatebox.com', exportFiles: { put: async () => ({ ticket: 't', expiresAt: 'soon' }) }, handoff: canva } })
  for (const [entryId, run, url] of [
    ['canva.canva-design', () => toCanva('design'), DESIGN],
    ['canva.canva-graphic', () => toCanva('graphic'), undefined],
    ['googledrive.gdocs', () => google['google.exportDoc'].handler(w.ada, { shareId: 'shareX' }), DOC],
    ['googledrive.gslides', () => google['google.exportSlides'].handler(w.ada, { shareId: 'shareX', slides: [{}] }), DECK],
  ]) {
    const { cardId } = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId })
    const now = () => w.service.placesResult(w.adaToken, { cardId })
    assert.equal((await now()).state, 'waiting', entryId)
    assert.match((await now()).say, /still waits for the person to approve it/)
    await approve(w, cardId)
    assert.equal((await now()).state, 'waiting')
    assert.match((await now()).say, /approved, and being made now/)
    await run()
    const done = await now()
    assert.deepEqual([done.state, done.url, done.shareId, done.entryId], ['done', url, 'shareX', entryId])
    assert.equal(done.say.includes(url || 'is saved'), true)
    // its person hears the same; nobody else hears anything, as if there were no card
    assert.deepEqual(await w.service.placesResult(w.ada, { cardId }), done)
    for (const who of [w.sam, other(w.adaToken), { ...w.adaToken, tokenId: null }, { ...w.adaToken, userId: 'sam' }]) await assert.rejects(w.service.placesResult(who, { cardId }), gone, `${who.kind} ${who.userId} ${who.tokenId}`)
  }
})

test('declined, failed and never finished are said; a failed save still fails for the person who ran it', async () => {
  const w = exportWorld()
  const ask = async () => (await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'googledrive.gdocs' })).cardId
  const no = await ask()
  await w.service.placesSettlePending(w.ada, { cardId: no, outcome: 'declined' })
  assert.deepEqual([(await w.service.placesResult(w.adaToken, { cardId: no })).state], ['declined'])
  const bad = await ask()
  await approve(w, bad)
  const what = { shareId: 'shareX', action: 'google.exportDoc' }
  await assert.rejects(w.service.placeSaving(w.ada, what, async () => { throw Object.assign(new Error('Google is full.'), { status: 409, code: 'full' }) }), { code: 'full' })
  let said = await w.service.placesResult(w.adaToken, { cardId: bad })
  assert.deepEqual([said.state, said.error, said.url], ['failed', 'Google is full.', undefined])
  // tried again from the same card: done
  await w.service.placeSaving(w.ada, what, async () => ({ url: 'https://docs.google.com/document/d/2/edit' }))
  said = await w.service.placesResult(w.adaToken, { cardId: bad })
  assert.deepEqual([said.state, said.url], ['done', 'https://docs.google.com/document/d/2/edit'])
  // what went wrong inside is never repeated, and an address that is none is not passed on
  const inside = await ask()
  await approve(w, inside)
  await assert.rejects(w.service.placeSaving(w.ada, what, async () => { throw new Error('secret at 10.0.0.1') }))
  assert.equal((await w.service.placesResult(w.adaToken, { cardId: inside })).error, 'It could not be saved.')
  await w.service.placeSaving(w.ada, what, async () => ({ url: 'javascript:alert(1)' }))
  assert.equal((await w.service.placesResult(w.adaToken, { cardId: inside })).url, undefined)
})

test('a save with no card, another slate or another person changes no card; an agent cannot say one was made', async () => {
  const w = exportWorld()
  const { cardId } = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'googledrive.gdocs' })
  const made = async () => ({ url: 'https://docs.google.com/document/d/9/edit' })
  const state = async () => (await w.service.placesResult(w.adaToken, { cardId })).url
  // before the yes, the person's own save of the same slate is not this card's
  await w.service.placeSaving(w.ada, { shareId: 'shareX', action: 'google.exportDoc' }, made)
  assert.equal(await state(), undefined)
  await approve(w, cardId)
  await w.service.placeSaving(w.sam, { shareId: 'shareX', action: 'google.exportDoc' }, made)
  await w.service.placeSaving(w.ada, { shareId: 'else', action: 'google.exportDoc' }, made)
  await w.service.placeSaving(w.ada, { shareId: 'shareX', action: 'google.exportSlides' }, made)
  await w.service.placeSaving(w.adaToken, { shareId: 'shareX', action: 'google.exportDoc' }, made)
  assert.equal(await state(), undefined)
  await w.service.placeSaving(w.ada, { shareId: 'shareX', action: 'google.exportDoc' }, made)
  assert.equal(await state(), 'https://docs.google.com/document/d/9/edit')
})

test('nobody answered in time: ended; approved and never made: failed; an answered card is kept a week', async () => {
  let now = Date.parse('2026-12-22T12:00:00Z')
  const handoffs = handoffMemoryStore()
  const memory = createPlaceMemory({ hidden: hiddenMemoryStore(), resumes: memoryStore(), handoffs, now: () => now })
  const ask = (entryId, tokenId = 't') => memory.queue('ada', { shareId: 's', entryId, place: 'export.saveTo', by: { kind: 'agent', tokenId, name: 'Claude' } })
  const late = await ask('googledrive.gdocs')
  const stuck = await ask('googledrive.gslides')
  await memory.settle('ada', stuck.cardId, 'approved')
  assert.equal(handoffs.rows.find((row) => row._id === stuck.cardId).expiresAt.getTime(), now + ANSWERED_MS)
  now += SAVING_MS + 1
  assert.equal((await memory.resultOf('ada', stuck.cardId, { tokenId: 't' })).state, 'failed')
  assert.equal(await memory.saved('ada', { shareId: 's', entryIds: ['googledrive.gslides'], link: 'https://x.example/late' }), false, 'a save much later is another one')
  // another agent that asked for the same waiting card hears of it too; one that never asked does not
  assert.equal((await ask('googledrive.gdocs', 'second')).cardId, late.cardId)
  assert.equal((await memory.resultOf('ada', late.cardId, { tokenId: 'second' })).state, 'waiting')
  assert.equal(await memory.resultOf('ada', late.cardId, { tokenId: 'third' }), null)
  now += PLACE_PENDING_MS
  assert.equal((await memory.resultOf('ada', late.cardId, { tokenId: 't' })).state, 'ended')
  for (const id of ['h', 'nope', null, { $ne: 1 }]) assert.equal(await memory.resultOf('ada', id), null)
})

test('Gamma and Drive: the card itself says it', async () => {
  const w = exportWorld()
  const { cards: [card] } = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'gamma.gamma-doc' })
  const result = (who = w.adaToken) => w.service.placesResult(who, { cardId: card.cardId })
  assert.equal((await result()).state, 'waiting')
  for (const who of [w.sam, other(w.adaToken)]) await assert.rejects(result(who), gone)
  await w.service.placesRun(other(w.adaToken), { shareId: 'shareX', entryId: 'gamma.gamma-doc' })
  assert.equal((await result(other(w.adaToken))).state, 'waiting', 'it asked for the same one')
  await w.service.approve(w.ada, { cardId: card.cardId })
  const making = await result()
  assert.equal(making.state, 'waiting')
  assert.match(making.say, /approved, and being made now/)
  const { cards: [drive] } = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'googledrive.drive', format: 'pdf' })
  await w.service.decline(w.ada, { cardId: drive.cardId })
  assert.equal((await w.service.placesResult(w.adaToken, { cardId: drive.cardId })).state, 'declined')
})

test('the action: a read for the person and their agent, held off the lists, and it approves nothing', () => {
  const action = placeActions(() => ({})).find((a) => a.id === 'places.result')
  assert.deepEqual([action.kind, action.scope, action.heldTool, action.tool.name, action.mounts.http.method, action.mounts.http.path], ['read', 'slates:read', true, 'get_place_result', 'GET', '/places/cards/{cardId}'])
  assert.deepEqual(action.principals, ['person', 'agent'])
})
