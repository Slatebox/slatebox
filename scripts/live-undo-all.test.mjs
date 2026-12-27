// Slatebox Live's Undo last and Undo everything (enterprise/server/live/pipeline.mjs undo, undoAll):
// a window's notes (slates.undo) and its board cards (the edits that reverse them) taken back as
// that window's principal; everything from a call taken back newest first, stopping at the first
// update a person changed something of since (it stays as they left it), with how many it undid.
// Against the fake app over the real engine (scripts/fakes/live-app.mjs).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-undo-all.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { UPDATE_WORDS } from '../enterprise/common/live/words.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { liveTokenId } from '../enterprise/server/live/principal.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { LIVE_PREFIX } from '../enterprise/server/live/pipeline.mjs'
import { liveRig, boardLanes } from './fakes/live-rig.mjs'

const idOf = (key) => noteId(LIVE_PREFIX, `node:${key}`)
const cards = (board) => Object.values(boardLanes(board)).flat()

test('Undo last takes back a window\'s notes and its board cards; the card is not brought back', async () => {
  const r = await liveRig()
  await r.playTo(5 * 15_000 - 1) // window 5: the hold decision (a note, the decision log and its card)
  const log = r.app.board('Decision log')
  assert.deepEqual(cards(log), ['Hold release until SSO fix · Ana · 1:00'])
  const receipt = (await r.store.receipts.list(r.sessionId)).at(-1)
  assert.equal(receipt.boardSaves.length, 1)
  assert.deepEqual(receipt.boardsAdded.map((b) => b.key), ['decisions'])
  const out = await r.sink.undo()
  assert.equal(out.ok, true)
  assert.deepEqual(cards(r.app.board('Decision log')), [], 'its card is gone; the board stays (a board cannot be taken off a slate)')
  assert.equal(r.app.slate.nodes.find((n) => n.options.id === idOf('point:hold-release')), undefined)
  // the inverse edits ran as the window's own principal
  const reverse = r.app.boardSaves().at(-1)
  assert.equal(reverse.principal.runId, receipt.runId)
  assert.equal(reverse.principal.tokenId, liveTokenId(r.sessionId))
  assert.deepEqual(reverse.input.plan.operations[0].edits.map((e) => e.kind), ['remove_card'])
  // the rest of the call goes on: later decisions arrive, the undone one stays away
  await r.playTo(16 * 15_000)
  const after = cards(r.app.board('Decision log'))
  assert.ok(!after.some((label) => label.startsWith('Hold release')))
  assert.ok(after.includes('Book the lake house · Ana · 3:00'))
  assert.equal(r.app.boards().filter((b) => b.model.workshop.title.endsWith('Decision log')).length, 1, 'the same board is filled on')
})

test('Undo everything takes back every receipt, newest first, each as its own window', async () => {
  const audits = []
  const r = await liveRig({ audit: { undone: async (entry) => audits.push(entry) } })
  await r.playTo(16 * 15_000)
  const receipts = await r.store.receipts.list(r.sessionId)
  assert.ok(receipts.length >= 10)
  const undoCalls = () => r.app.calls.filter((c) => c.id === 'slates.undo')
  const out = await r.sink.undoAll()
  assert.equal(out.ok, true)
  assert.equal(out.count, receipts.length)
  assert.equal(out.stoppedAt, null)
  assert.equal(out.message, `${UPDATE_WORDS.undoneAll(receipts.length)} ${UPDATE_WORDS.boardsStay}`)
  // newest first: each canvas undo as its window's principal, in reverse order of the windows
  const runs = undoCalls().map((c) => c.principal.runId)
  const expected = [...receipts].reverse().flatMap((x) => x.operationRunIds.map(() => x.runId))
  assert.deepEqual(runs, expected)
  // nothing of the agent's is left: no notes, no cards; the boards stay, empty
  assert.equal(r.app.slate.nodes.length, 0)
  for (const board of r.app.boards()) assert.deepEqual(cards(board), [], board.model.workshop.title)
  for (const x of await r.store.receipts.list(r.sessionId)) assert.ok(x.undoneAt, x._id)
  assert.ok(r.emitted.some((e) => e.type === 'undone' && e.ok && e.message === out.message))
  assert.deepEqual(audits.map((a) => a.count), [receipts.length], 'one activity log entry with the count')
  // again: nothing left
  const none = await r.pipeline.undoAll({ sessionId: r.sessionId, userId: 'ana' })
  assert.deepEqual([none.ok, none.count, none.code], [false, 0, 'nothing_to_undo'])
})

test('Undo everything stops at an update a person changed something of since, and says how many it undid', async () => {
  const r = await liveRig()
  await r.playTo(9 * 15_000 - 1) // windows through the lake house
  const receipts = await r.store.receipts.list(r.sessionId)
  const holdReceipt = receipts.find((x) => (x.added || []).some((a) => a.noteId === idOf('point:hold-release')))
  assert.ok(holdReceipt)
  // a person rewrites the hold decision's note
  r.app.personEdit((nodes) => { nodes.find((n) => n.options.id === idOf('point:hold-release')).options.text = 'Hold 2.4 (Ana to confirm Friday)' })
  const newer = receipts.filter((x) => x.windowSeq > holdReceipt.windowSeq)
  const out = await r.pipeline.undoAll({ sessionId: r.sessionId, userId: 'ana' })
  assert.equal(out.count, newer.length)
  assert.equal(out.stoppedAt, holdReceipt._id)
  assert.equal(out.code, 'changed')
  assert.equal(out.message.startsWith(UPDATE_WORDS.undoneSome(newer.length)), true)
  const after = await r.store.receipts.list(r.sessionId)
  for (const x of after) assert.equal(Boolean(x.undoneAt), x.windowSeq > holdReceipt.windowSeq, `${x._id} undone only if newer`)
  // the person's note stays as they left it, and so does everything before it
  assert.equal(r.app.slate.nodes.find((n) => n.options.id === idOf('point:hold-release')).options.text, 'Hold 2.4 (Ana to confirm Friday)')
  assert.ok(r.app.slate.nodes.find((n) => n.options.id === idOf('point:beta-smoke')))
  assert.equal(r.app.slate.nodes.find((n) => n.options.id === idOf('point:lake-house')), undefined, 'newer windows are undone')
})

test('a card a person moved stops Undo everything at the update that made it', async () => {
  const r = await liveRig()
  await r.playTo(6 * 15_000 - 1) // window 6: the Okta fix action (its board and card)
  const actions = r.app.board('Action items')
  const fix = actions.model.workshop.cards.find((c) => c.label.startsWith('Fix Okta'))
  r.app.personBoardEdit(actions.id, [{ kind: 'move_card', card: { id: fix.id }, lane: { id: actions.model.workshop.lanes[1].id } }])
  const out = await r.pipeline.undoAll({ sessionId: r.sessionId, userId: 'ana' })
  assert.deepEqual([out.count, out.code], [0, 'changed'], 'the newest update holds the card the person moved')
  assert.deepEqual(boardLanes(r.app.board('Action items')).Doing, ['Fix Okta callback · Cy · due Dec 2'])
  // Undo last is not stopped: it takes back what is still the agent's and leaves the person's
  const last = await r.pipeline.undo({ sessionId: r.sessionId, userId: 'ana' })
  assert.equal(last.ok, true)
  assert.deepEqual(boardLanes(r.app.board('Action items')).Doing, ['Fix Okta callback · Cy · due Dec 2'], 'the person\'s card stays')
  assert.equal(r.app.slate.nodes.find((n) => n.options.id === idOf('point:fix-okta')), undefined)
})

test('live.undoAll: only the person who started the session; refused while agents are paused', async () => {
  const r = await liveRig()
  await r.playTo(4 * 15_000 - 1)
  const actions = liveActions(() => ({ undoAll: r.pipeline.undoAll }))
  const undoAll = actions.find((a) => a.id === 'live.undoAll')
  assert.equal(undoAll.kind, 'write')
  assert.deepEqual(undoAll.principals, ['person'])
  await assert.rejects(undoAll.handler({ kind: 'person', userId: 'ben' }, { sessionId: r.sessionId }), (e) => e.status === 404 && e.message === UPDATE_WORDS.notYours)
  r.app.paused = true
  const paused = await undoAll.handler({ kind: 'person', userId: 'ana' }, { sessionId: r.sessionId })
  assert.deepEqual([paused.body.ok, paused.body.count, paused.body.code, paused.body.message], [false, 0, 'agents_paused', UPDATE_WORDS.undoPaused])
  r.app.paused = false
  const done = await undoAll.handler({ kind: 'person', userId: 'ana' }, { sessionId: r.sessionId })
  assert.equal(done.body.ok, true)
  assert.equal(done.body.count, (await r.store.receipts.list(r.sessionId)).length)
  assert.equal(r.app.slate.nodes.length, 0)
})

test('a save somebody took back by hand stops nothing: every other save of the call still goes, each in its own turn', async () => {
  const r = await liveRig()
  await r.playTo(16 * 15_000)
  const receipts = await r.store.receipts.list(r.sessionId)
  // the newest save, and one in the middle, were taken back on the slate already
  const middle = receipts[Math.floor(receipts.length / 2)].operationRunIds.at(-1)
  r.app.gone = new Set([receipts.at(-1).operationRunIds.at(-1), middle].filter(Boolean))
  const out = await r.pipeline.undoAll({ sessionId: r.sessionId, userId: 'ana' })
  assert.deepEqual([out.ok, out.count, out.stoppedAt], [true, receipts.length, null])
  for (const run of r.app.runs) assert.ok(run.undoneBy, run._id)
})

test('an update too large to take back: the person hears it in a sentence, during the call and after it, and it stays', async () => {
  const r = await liveRig()
  await r.playTo(9 * 15_000 - 1)
  const receipts = await r.store.receipts.list(r.sessionId)
  const large = receipts.filter((x) => x.operationRunIds?.length).at(-3)
  const newer = receipts.filter((x) => x.windowSeq > large.windowSeq).length
  r.app.tooLarge = new Set(large.operationRunIds)
  const said = () => r.emitted.filter((e) => e.type === 'undone').at(-1)
  // everything: the newer ones go, and it says where it stopped
  const all = await r.sink.undoAll()
  assert.deepEqual([all.ok, all.count, all.code, all.stoppedAt], [true, newer, 'edit_too_large', null])
  assert.equal(all.message, UPDATE_WORDS.undoTooLargeAfter(newer))
  assert.equal(said().message, all.message)
  // the last one, during the call and by the action after it
  const notes = JSON.stringify(r.app.slate.nodes)
  const last = await r.sink.undo()
  assert.deepEqual([last.ok, last.code, last.message], [false, 'edit_too_large', UPDATE_WORDS.undoTooLarge])
  assert.deepEqual([said().ok, said().message], [false, UPDATE_WORDS.undoTooLarge])
  const undo = liveActions(() => ({ undo: r.pipeline.undo })).find((a) => a.id === 'live.undo')
  const after = await undo.handler({ kind: 'person', userId: 'ana' }, { sessionId: r.sessionId })
  assert.equal(after.body.message, UPDATE_WORDS.undoTooLarge)
  assert.equal(JSON.stringify(r.app.slate.nodes), notes, 'it stays, and no older update goes in its place')
  for (const x of await r.store.receipts.list(r.sessionId)) assert.equal(Boolean(x.undoneAt), x.windowSeq > large.windowSeq, x._id)
  // the newest one of a call: nothing went, and it says so
  const other = await liveRig()
  await other.playTo(4 * 15_000 - 1)
  other.app.tooLarge = new Set(other.app.runs.map((run) => run._id))
  const none = await other.pipeline.undoAll({ sessionId: other.sessionId, userId: 'ana' })
  assert.deepEqual([none.ok, none.count, none.message], [false, 0, UPDATE_WORDS.undoTooLarge])
})
