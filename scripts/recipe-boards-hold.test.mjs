// A recipe's board shows the recipe's cards: never the library's made-up samples, whatever board it asks for. Played on the
// boards as a slate has them (fakes/recipe-boards.mjs: the engine refuses what a board cannot hold).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-boards-hold.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RENDER_COMPONENTS } from '../enterprise/recipes/_shared/render-input.mjs'
import { recipeTokenId } from '../enterprise/server/recipes/principal.mjs'
import { boardThatHolds, fitLanes } from '../enterprise/server/recipes/reconcile.mjs'
import { boardCall, lastRunLine } from '../enterprise/client/recipes/recipesModel.mjs'
import { runNote } from '../enterprise/server/recipes/runner.mjs'
import { recipeBoards } from './fakes/recipe-boards.mjs'

const WEEKS = [{ key: 'w1', label: 'Week of Jan 4' }, { key: 'w2', label: 'Week of Jan 11' }]
const TASKS = [{ key: 't1', label: 'Print the badges · Ana', lane: 'w1' }, { key: 't2', label: 'Book the hall · Bo', lane: 'w2' }]
const TOLD = 'Your cards are on a new board. The earlier one held example cards; you can delete it.'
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

test('a person touched one of the samples (as a customer\'s board stands): it stays to the letter, and theirs is on a new board beside it', async () => {
  for (const [how, touch] of Object.entries({
    reworded: (card) => ({ kind: 'rename_card', card: { id: card.id }, label: 'Our own launch day' }),
    moved: (card, lanes) => ({ kind: 'move_card', card: { id: card.id }, lane: lanes.find((l) => l.id !== card.laneId).id }),
  })) {
    const { s, slateId } = await withSamples()
    const { cards, lanes } = s.board(slateId)
    s.person(slateId, [touch(cards[0], lanes)])
    assert.equal(s.whole(slateId).revision, 1)
    const theirs = structuredClone(s.whole(slateId))
    const [run] = await s.go()
    assert.equal(run.state, 'done', how)
    assert.deepEqual(runNote(run.run.log), { text: TOLD, action: 'told' }, how)
    assert.match(lastRunLine({ at: new Date(), outcome: run.state, changed: 2, note: run.run.note }), /2 notes changed · Your cards are on a new board\./)
    assert.deepEqual([laneNames(s.board(slateId, 'b2')), s.cards(slateId, 'b2')], [['Week of Jan 4', 'Week of Jan 11'], TASKS.map((c) => c.label)], how)
    for (const next of await s.go(2)) assert.deepEqual([next.state, runNote(next.run.log)], ['done', null], `${how}: said once`)
    assert.deepEqual([s.whole(slateId), s.boardIds(slateId), s.cards(slateId, 'b2').length], [theirs, ['main', 'b2'], 2], how)
    s.deleteBoard(slateId)
    for (const next of await s.go(2)) assert.deepEqual([next.state, runNote(next.run.log)], ['done', null], how)
    assert.deepEqual([s.boardIds(slateId), s.cards(slateId, 'b2')], [['b2'], TASKS.map((c) => c.label)], `${how}: goes on with the new one`)
  }
})

test('a person added a card of theirs beside the samples: the board stays, and nobody is told to delete it', async () => {
  const { s, slateId } = await withSamples()
  s.person(slateId, [{ kind: 'add_card', lane: { id: s.board(slateId).lanes[0].id }, label: 'Our own launch day' }])
  const theirs = structuredClone(s.whole(slateId))
  const [run] = await s.go()
  assert.match(runNote(run.run.log).text, /^The earlier board has cards of your own and is left alone\./)
  assert.deepEqual([s.whole(slateId), s.cards(slateId, 'b2')], [theirs, TASKS.map((c) => c.label)])
})

test('what is missing is told before what is only good to know', () => {
  const beside = { code: 'board_beside', msg: TOLD }
  for (const code of ['board_refused', 'out_of_credits']) assert.equal(runNote([beside, { code, msg: 'missing' }]).text, 'missing')
})

test('an own board in the place of the samples somebody deleted is never taken off', async () => {
  for (const older of [true, false]) {
    const { s, slateId } = await withSamples()
    s.deleteBoard(slateId, 'main', { older })
    const own = s.ownBoard(slateId, 'launch-plan') // the very same samples, put there by a person
    assert.equal(own, older ? 'main' : 'b2')
    const samples = structuredClone(s.whole(slateId, own))
    assert.equal(samples.revision, 0)
    const [run] = await s.go(2)
    assert.doesNotMatch(runNote(run.run.log)?.text ?? '', /delete/, 'nobody is told to delete their own')
    assert.deepEqual(s.whole(slateId, own), samples)
    assert.deepEqual(s.boardIds(slateId).filter((id) => id !== own).map((id) => s.cards(slateId, id)), [TASKS.map((c) => c.label)])
  }
})

test('somebody saves on the samples just before they are taken off: nothing is taken, the new board is beside it', async () => {
  const { s, slateId } = await withSamples()
  s.hooks.take = () => {
    s.hooks.take = null
    s.person(slateId, [{ kind: 'rename_card', card: { id: s.board(slateId).cards[0].id }, label: 'Our own launch day' }])
  }
  const [run] = await s.go()
  assert.equal(runNote(run.run.log).text, TOLD)
  assert.ok(s.cards(slateId).includes('Our own launch day'))
  assert.deepEqual(s.cards(slateId, 'b2'), TASKS.map((c) => c.label))
})

test('a person deletes the recipe\'s board: it comes back whole; puts an own one there: that is left alone', async () => {
  for (const older of [true, false]) for (const own of [true, false]) {
    const s = await recipeBoards({ boards: () => [{ key: 'plan', title: 'Plan', lanes: WEEKS, cards: TASKS }] })
    const slateId = await s.slateId()
    s.deleteBoard(slateId, 'main', { older })
    const theirs = own ? s.ownBoard(slateId) : null
    if (own) s.person(slateId, [{ kind: 'add_card', lane: { id: s.board(slateId, theirs).lanes[0].id }, label: 'Ours' }], theirs)
    const before = own && structuredClone(s.whole(slateId, theirs))
    await s.go(3)
    const recipes = s.boardIds(slateId).filter((id) => id !== theirs)
    assert.deepEqual(recipes.map((id) => s.cards(slateId, id)), [TASKS.map((c) => c.label)], `older ${older}, own ${own}`)
    if (own) assert.deepEqual(s.whole(slateId, theirs), before)
  }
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
  const own = fitLanes({ lanes: [{ key: 'o', label: 'other' }, ...lanes], cards })
  assert.deepEqual([own.board.lanes.map((l) => l.label), own.board.cards.at(-1).lane], [['Week 1', 'Week 2', 'Week 3', 'Week 4', 'other'], 'o'], 'its own Other takes the rest')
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

test('a last run from 2.101.0 that left the board without the data says so, with what helps; a good run takes it away', async () => {
  const { s, slateId, want } = await withSamples()
  const [id] = s.ids
  const last = async (codes) => {
    const { lastRun, state } = await s.world.store.instances.findOne({ _id: id })
    if (codes) await s.world.store.runs.updateOne({ _id: lastRun.runId }, { $set: { log: codes.map((code) => ({ at: new Date(), level: 'warn', code, msg: 'x' })) } })
    const call = await s.world.service.boardCall('ana', id, lastRun.runId)
    return boardCall({ _id: id, state, lastRun, ...(call && { boardCall: { runId: lastRun.runId, call } }) }, { canRun: true })
  }
  assert.equal(await last(), null)
  assert.deepEqual(await last(['board_refused']), { text: 'The last run couldn’t put your data on the board. Run it again to get it on a new one.', action: 'Run it again' })
  await s.go()
  assert.equal(await last(), null)
  assert.equal(await last(['board_refused']), null, 'a refusal of a board that holds them: another run is no help')
  // a board that stood full: a full one the recipe knows is only full
  want.now = [{ key: 'plan', title: 'Plan', lanes: WEEKS, cards: [...Array(30)].map((_, n) => ({ key: `n${n}`, label: `Task ${n}`, lane: 'w1' })) }]
  await s.go()
  assert.ok(s.cards(slateId, 'b2').length === 24 || s.cards(slateId).length === 24)
  assert.equal(await last(), null)
  await asBefore(s)
  assert.match((await last(['board_full'])).text, /Run it again to bring the board up to date\.$/)
})

/** The recipe's boards as 2.101.0 left a full one: no card on record, and never gone over since. */
async function asBefore(s, boardKey) {
  await s.world.store.notes.deleteMany({ kind: 'card', ...(boardKey && { boardKey }) })
  await s.world.store.notes.updateMany({ kind: 'board' }, { $unset: { cardsKept: '' } })
}
const tasks = (from, to, lane = 'todo') => Array.from({ length: to - from + 1 }, (_, i) => ({ key: `k${from + i}`, label: `Task ${from + i}`, lane }))
/** What the recipe's card says after its last run, as it stands in the store. */
async function saidNow(s) {
  const id = s.ids[0]
  const { lastRun, state } = await s.world.store.instances.findOne({ _id: id })
  const call = await s.world.service.boardCall('ana', id, lastRun.runId)
  return boardCall({ _id: id, state, lastRun, ...(call && { boardCall: { runId: lastRun.runId, call } }) }, { canRun: true })
}
const refuse = (s) => { s.hooks.before = async () => { throw Object.assign(new Error('Refused.'), { status: 409, code: 'edit_refused' }) } }

test('run it again is never said where another run changes nothing: a full board beside one that is rightly empty', async () => {
  let boards = [{ key: 'a', cards: tasks(1, 23) }, { key: 'z', cards: [] }]
  const s = await recipeBoards({ boards: () => boards })
  const slateId = await s.slateId()
  s.person(slateId, [{ kind: 'add_card', lane: s.board(slateId).lanes[0].id, label: 'Mine' }])
  boards = [{ key: 'a', cards: tasks(1, 24) }, { key: 'z', cards: [] }]
  for (let run = 0; run < 2; run += 1) {
    const [made] = await s.go()
    assert.ok(codes(made).includes('board_full'))
    assert.equal(await saidNow(s), null)
  }
})

test('run it again is never said where another run changes nothing: full boards whose cards are left to people', async () => {
  // a further board, of which the log names no card; and a first one whose log does not tell
  for (const first of [false, true]) {
    let boards = [...(first ? [] : [{ key: 'x', cards: tasks(100, 100) }]), { key: 'a', cards: tasks(1, 24) }]
    const s = await recipeBoards({ boards: () => boards })
    await asBefore(s, 'board:a')
    if (first) for (const row of s.world.slates.events) if (row.moves) row.moves = []
    boards = [...boards.slice(0, -1), { key: 'a', cards: tasks(41, 64) }]
    for (let run = 0; run < 2; run += 1) {
      const [made] = await s.go()
      assert.ok(codes(made).includes('board_full'), `first ${first}`)
      assert.equal(await saidNow(s), null, `first ${first}`)
    }
  }
})

test('a new board is never promised where no run makes one: an old board the recipe draws no more', async () => {
  let cards = tasks(1, 1)
  const s = await recipeBoards({ boards: () => [{ key: 'new', cards }] })
  const slateId = await s.slateId()
  await s.add({ userId: 'ana', tokenId: recipeTokenId(s.ids[0]) }, slateId, { key: 'board:old', component: 'launch-plan', title: 'Old', instanceId: s.ids[0] })
  refuse(s)
  cards = tasks(1, 2)
  const [made] = await s.go()
  assert.ok(codes(made).includes('board_refused'))
  assert.equal(await saidNow(s), null)
})

test('a new board is never promised where no run makes one: a board that has the recipe’s columns', async () => {
  const { s: plan, slateId: planSlate } = await withSamples()
  const [boardId] = plan.boardIds(planSlate)
  for (const [n, lane] of plan.board(planSlate, boardId).lanes.entries()) await plan.world.store.notes.insertOne({ _id: `lane${n}`, instanceId: plan.ids[0], slateId: planSlate, noteId: lane.id, key: `lane:w${n + 1}`, kind: 'lane', boardKey: 'board:plan', owner: 'person', personProps: [], gone: false })
  refuse(plan)
  const [kept] = await plan.go()
  assert.ok(codes(kept).includes('board_refused'))
  assert.equal(await saidNow(plan), null)
})

test('the words on the card: only of the last run, not while one is under way, and the button for whoever may run it', () => {
  const instance = { state: 'active', lastRun: { runId: 'r1' }, boardCall: { runId: 'r1', call: 'new' } }
  assert.equal(boardCall(instance).action, null)
  assert.doesNotMatch(boardCall(instance).text, /run it/i)
  assert.deepEqual(boardCall(instance, { elsewhere: true }), { text: 'The last run couldn’t put your data on the board. On a computer, run it again to get it on a new one.', action: null })
  for (const more of [{ running: true }, { state: 'paused' }, { lastRun: { runId: 'r2' } }, { boardCall: null }]) assert.equal(boardCall({ ...instance, ...more }, { canRun: true }), null)
})
