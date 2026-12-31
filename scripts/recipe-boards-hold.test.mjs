// A recipe's board shows the recipe's cards: never the library's made-up samples, whatever board it asks for. Played on the
// boards as a slate has them (fakes/recipe-boards.mjs: the engine refuses what a board cannot hold).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-boards-hold.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RENDER_COMPONENTS } from '../enterprise/recipes/_shared/render-input.mjs'
import { recipeTokenId } from '../enterprise/server/recipes/principal.mjs'
import { boardThatHolds, fitLanes } from '../enterprise/server/recipes/reconcile.mjs'
import { runNote } from '../enterprise/server/recipes/runner.mjs'
import { recipeBoards } from './fakes/recipe-boards.mjs'

const WEEKS = [{ key: 'w1', label: 'Week of Jan 4' }, { key: 'w2', label: 'Week of Jan 11' }]
const TASKS = [{ key: 't1', label: 'Print the badges · Ana', lane: 'w1' }, { key: 't2', label: 'Book the hall · Bo', lane: 'w2' }]
const laneNames = (board) => board.lanes.map((l) => l.label)
const codes = (run) => run.run.log.map((l) => l.code)

test('every board a recipe can ask for shows its own columns and cards, and no sample', async () => {
  for (const component of RENDER_COMPONENTS) {
    const s = await recipeBoards({ boards: () => [{ key: 'plan', component, lanes: WEEKS, cards: TASKS }] })
    assert.equal(s.first[0].state, 'done', component)
    const slateId = await s.slateId()
    assert.deepEqual([laneNames(s.board(slateId)), s.cards(slateId)], [['Week of Jan 4', 'Week of Jan 11'], TASKS.map((c) => c.label)], component)
    const [run] = await s.go()
    assert.deepEqual([run.state, s.cards(slateId).length, s.boardIds(slateId)], ['done', 2, ['main']], component)
  }
})

test('a board asked for that no library has is a team board', () => {
  for (const component of [undefined, 'launch-plan', 'something-else']) assert.equal(boardThatHolds(component), 'team-board')
})

/** A slate as 2.101.0 left it: the board asked for, its five samples on it, and none of the recipe's cards. */
async function withSamples() {
  const want = { now: [] }
  const s = await recipeBoards({ boards: () => want.now })
  const slateId = await s.slateId()
  await s.add({ userId: 'ana', tokenId: recipeTokenId(s.ids[0]) }, slateId, { key: 'board:plan', component: 'launch-plan', title: 'Plan', instanceId: s.ids[0] })
  assert.equal(s.cards(slateId).length, 5, 'the samples')
  want.now = [{ key: 'plan', component: 'launch-plan', title: 'Plan', lanes: WEEKS, cards: TASKS }]
  return { s, slateId, want }
}

test('a board that stands with its samples since 2.101.0: the next run puts the recipe\'s own in its place', async () => {
  const { s, slateId } = await withSamples()
  const [run] = await s.go()
  assert.equal(run.state, 'done')
  assert.ok(codes(run).includes('board_replaced'))
  assert.equal(s.boardIds(slateId).length, 1, 'one board, not two')
  const [id] = s.boardIds(slateId)
  assert.deepEqual([laneNames(s.board(slateId, id)), s.cards(slateId, id)], [['Week of Jan 4', 'Week of Jan 11'], TASKS.map((c) => c.label)])
  const [next] = await s.go()
  assert.deepEqual([codes(next).includes('board_replaced'), s.cards(slateId, id).length], [false, 2])
})

test('people worked on the samples: their board stays as it is, and the recipe\'s cards are beside it', async () => {
  const { s, slateId } = await withSamples()
  s.person(slateId, [{ kind: 'rename_card', card: { id: s.board(slateId).cards[0].id }, label: 'Our own launch day' }])
  const theirs = structuredClone(s.board(slateId))
  const [run] = await s.go()
  assert.match(run.run.log.find((l) => l.code === 'board_replaced').msg, /stays as people left it/)
  assert.deepEqual(s.board(slateId), theirs)
  assert.deepEqual(s.cards(slateId, 'b2'), TASKS.map((c) => c.label))
  await s.go(2)
  assert.deepEqual([s.board(slateId), s.boardIds(slateId), s.cards(slateId, 'b2').length], [theirs, ['main', 'b2'], 2])
})

test('more columns than a board holds: the last share Other, no card is left out, and the run says so', async () => {
  const lanes = Array.from({ length: 8 }, (_, n) => ({ key: `w${n}`, label: `Week ${n + 1}` }))
  const cards = lanes.map((lane) => ({ key: lane.key, label: `Task of ${lane.label}`, lane: lane.key }))
  const s = await recipeBoards({ boards: () => [{ key: 'plan', component: 'launch-plan', title: 'Plan', lanes, cards }] })
  const slateId = await s.slateId()
  assert.deepEqual(laneNames(s.board(slateId)), ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Other'])
  assert.deepEqual(s.cards(slateId), cards.map((c) => c.label))
  assert.match(s.first[0].run.log.find((l) => l.code === 'board_columns').msg, /holds 5 columns: Week 5, Week 6, Week 7, Week 8 are together in Other/)
  assert.deepEqual(fitLanes({ lanes: lanes.slice(0, 5), cards }).together, [], 'five are a board\'s own')
})

test('a board that refuses an update: the run is not done, and its person reads what is missing', async () => {
  const s = await recipeBoards({ boards: () => [{ key: 'plan', title: 'Plan', cards: TASKS.map((c) => ({ ...c, lane: 'todo' })) }] })
  s.hooks.before = () => { throw Object.assign(new Error('This board is read only.'), { status: 409, code: 'edit_refused' }) }
  s.person(await s.slateId(), [{ kind: 'remove_card', card: { id: 'card-1' } }])
  s.world.store.notes.deleteOne({ kind: 'card' })
  const [run] = await s.go()
  assert.equal(run.state, 'partial')
  const note = runNote(run.run.log)
  assert.match(note.text, /^The Plan board does not show the newest cards: it refused them \(This board is read only\)\.$/)
})
