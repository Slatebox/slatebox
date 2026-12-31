// Slatebox Live's boards give a card's number again once it is gone: a decision that leaves and another that comes in one update,
// the updates after it, and its Undo. The fake app over the real engine (scripts/fakes/live-app.mjs).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-board-numbers.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { boardLanes, liveRig } from './fakes/live-rig.mjs'

const OLD = 'Hold release until SSO fix · Ana · 1:00', NEW = 'Release on Friday · Ana · 1:00'

/** The decision log with one card, and then the update in which another decision takes its place. */
async function swapped() {
  const r = await liveRig()
  await r.playTo(5 * 15_000 - 1)
  const log = () => r.app.board('Decision log')
  const cards = () => Object.values(boardLanes(log())).flat()
  const ids = () => log().model.workshop.cards.map((c) => c.id)
  const kept = async () => [...(await r.store.notes.board(r.sessionId, r.session.slateId, 'decisions')).values()].filter((row) => row.kind === 'card')
  assert.deepEqual(cards(), [OLD])
  const number = ids()[0]
  const old = (await r.rows()).find((row) => row.kind === 'decision')
  const other = { ...old, key: 'decision:release-friday', data: { ...old.data, text: 'Release on Friday' } }
  await r.ledger.deleteOne({ _id: `${r.sessionId}:${old.key}` })
  await r.store.ledger.save(r.sessionId, [other])
  let seq = 100
  const update = async () => r.pipeline.saveWindow(r.session, await r.rows(), seq += 1)
  assert.equal((await update()).outcome, 'saved')
  assert.deepEqual([cards(), ids()], [[NEW], [number]], 'the number is given again')
  return { r, cards, ids, kept, number, old, other, log, update }
}

test('the new card keeps its record, and the next updates draw nothing twice', async () => {
  const { cards, kept, number, other, update } = await swapped()
  assert.deepEqual((await kept()).map((row) => [row.noteId, row.key]), [[number, `card:${other.key}`]])
  for (let n = 0; n < 2; n += 1) await update()
  assert.deepEqual(cards(), [NEW])
})

test('Undo of that update brings the old card back with its record, and takes the new one off', async () => {
  const { r, cards, ids, kept, old, other } = await swapped()
  assert.equal((await r.sink.undo()).ok, true)
  assert.deepEqual(cards(), [OLD])
  const rows = await kept()
  assert.deepEqual(rows.filter((row) => row.owner === 'recipe').map((row) => [row.noteId, row.key]), [[ids()[0], `card:${old.key}`]])
  assert.deepEqual(rows.filter((row) => row.owner === 'person').map((row) => row.key), [`card:${other.key}`], 'the undone one is never added again')
})

test('a person changed the new card in between: Undo leaves it', async () => {
  const { r, cards, number, log } = await swapped()
  r.app.personBoardEdit(log().id, [{ kind: 'rename_card', card: { id: number }, label: 'Release on Friday, says Bo' }])
  await r.sink.undo()
  assert.deepEqual(cards(), ['Release on Friday, says Bo'])
})
