// A full board and one refusing slate (enterprise/server/recipes reconcile.mjs reconcileBoard, runner.mjs):
// a board's edits remove before they add, so a full board (24 cards) takes a run's new cards; new cards
// past the limit wait, the oldest first, and the run log says so; one slate or board that refuses
// (409 edit_refused) is skipped and named, the rest of the run lands and the run ends partial (its
// cursor kept, never counted toward the pause); a run that fails partway keeps what it saved.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-board-order.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { BOARD_CARD_LIMIT, reconcileBoard } from '../enterprise/server/recipes/reconcile.mjs'

const LANES = [{ key: 'this-week', label: 'This week' }, { key: 'earlier', label: 'Earlier' }]
const card = (k, lane = 'this-week') => ({ key: k, label: `Change ${k}`, lane })
const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i)

// A board as the recipe left it: lanes l1, l2 and the given cards, each kept by the recipe.
function boardWith(keys) {
  const lanes = [{ id: 'l1', label: 'This week' }, { id: 'l2', label: 'Earlier' }]
  const cards = keys.map((k) => ({ id: `c${k}`, label: `Change ${k}`, laneId: 'l1' }))
  const owned = new Map()
  for (const lane of LANES) {
    const id = lane.key === 'this-week' ? 'l1' : 'l2'
    owned.set(id, { noteId: id, key: `lane:${lane.key}`, kind: 'lane', owner: 'recipe', personProps: [] })
  }
  for (const k of keys) owned.set(`c${k}`, { noteId: `c${k}`, key: `card:${k}`, kind: 'card', owner: 'recipe', personProps: [], hash: null })
  return { current: { lanes, cards }, owned }
}

// The edits played on a board in order, as the engine does: refused at the first card past the limit.
function play(current, edits) {
  let count = current.cards.length
  for (const [index, edit] of edits.entries()) {
    if (edit.kind === 'remove_card') count -= 1
    if (edit.kind === 'add_card') {
      if (count >= BOARD_CARD_LIMIT) return { refusedAt: index, count }
      count += 1
    }
  }
  return { refusedAt: null, count }
}

test('a 9-card board takes 20 new cards and drops 5: removes first, the batch fits, 24 cards', () => {
  const { current, owned } = boardWith(range(1, 10))
  // keeps 6..9 (4 cards), drops 1..5, adds 100..119 (newest first, as Living architecture lists them)
  const desired = { key: 'changes', lanes: LANES, cards: [...range(100, 120).map((k) => card(k)), ...range(6, 10).map((k) => card(k))] }
  const out = reconcileBoard({ desired, current, owned, instanceId: 'i1', slateId: 's1' })
  const kinds = out.edits.map((e) => e.kind)
  assert.equal(kinds.filter((k) => k === 'add_card').length, 20)
  assert.equal(kinds.filter((k) => k === 'remove_card').length, 5)
  assert.ok(kinds.lastIndexOf('remove_card') < kinds.indexOf('add_card'), 'every remove before the first add')
  assert.equal(out.capped, 0)
  assert.deepEqual(play(current, out.edits), { refusedAt: null, count: 24 })
  assert.equal(out.stats.added, 20)
  assert.equal(out.stats.removed, 5)
})

test('edits go lanes, then removes, then renames and moves, then adds', () => {
  const { current, owned } = boardWith([1, 2, 3])
  const desired = { key: 'b', lanes: [...LANES, { key: 'old', label: 'Old' }], cards: [card(50), { key: 1, label: 'Change 1 renamed', lane: 'this-week' }, card(2, 'earlier')] }
  const out = reconcileBoard({ desired, current, owned, instanceId: 'i1', slateId: 's1' })
  assert.deepEqual(out.edits.map((e) => e.kind), ['add_lane', 'remove_card', 'rename_card', 'move_card', 'add_card'])
})

test('a board still past its limit leaves out the oldest new cards and counts them', () => {
  const { current, owned } = boardWith(range(1, 10))
  // keeps 3..9 (7 cards), drops 1 and 2, asks 20 new: 27 > 24, so the 3 oldest new cards wait
  const newest = range(100, 120)
  const desired = { key: 'changes', lanes: LANES, cards: [...newest.map((k) => card(k)), ...range(3, 10).map((k) => card(k))] }
  const out = reconcileBoard({ desired, current, owned, instanceId: 'i1', slateId: 's1' })
  assert.equal(out.capped, 3)
  const added = out.edits.filter((e) => e.kind === 'add_card').map((e) => e.key)
  assert.deepEqual(added, newest.slice(0, 17).map((k) => `card:${k}`), 'the first-listed (newest) are kept')
  assert.equal(out.stats.added, 17)
  assert.deepEqual(play(current, out.edits), { refusedAt: null, count: 24 })
})

// The runtime over fakes: a recipe drawing a map and a "What changed" board of the cards asked.
function world() {
  const state = { cards: range(1, 10).map((k) => card(k)), nodes: [{ key: 'web', text: 'web' }, { key: 'api', text: 'api' }], sha: 'a1' }
  const run = async (ctx) => {
    ctx.setCursor({ lastSha: state.sha })
    return {
      desired: {
        slates: [
          { role: 'map', key: '', name: 'Service map', graph: { nodes: state.nodes, edges: [], layout: 'layered' } },
          { role: 'changes', key: '', name: 'What changed', boards: [{ key: 'changes', component: 'team-board', title: 'What changed', lanes: LANES, cards: state.cards }] },
        ],
      },
      summary: 'drawn',
    }
  }
  const w = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run }], vendors: { github: { tree: async () => ({ nodes: [], edges: [], sha: state.sha }) } } })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  return { w, drive, ana: w.person('ana'), state }
}

async function firstRun({ w, drive, ana }) {
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  await w.service.activate(ana, made.instanceId)
  const [run] = await w.drain()
  assert.equal(run.state, 'done')
  return made.instanceId
}

const instanceOf = (w, id) => w.store.instances.findOne({ _id: id })
const boardOf = async (w, id) => w.slates.adapter.board((await instanceOf(w, id)).slateMap.changes, 'board:changes')
async function runAgain(w, ana, id) {
  w.advance(60_000)
  await w.service.runNow(ana, id)
  return w.drain()
}

test('runtime: the full "What changed" board takes 20 new cards and drops 5 in one run', async () => {
  const t = world()
  const id = await firstRun(t)
  assert.equal((await boardOf(t.w, id)).cards.length, 9)
  t.state.cards = [...range(100, 120).map((k) => card(k)), ...range(6, 10).map((k) => card(k))]
  t.state.sha = 'b2'
  const [run] = await runAgain(t.w, t.ana, id)
  assert.equal(run.state, 'done', JSON.stringify(run.run.log))
  const board = await boardOf(t.w, id)
  assert.equal(board.cards.length, 24)
  assert.ok(!board.cards.some((c) => /^Change [1-5]$/.test(c.label)))
})

test('runtime: new cards past the limit wait, and the run log says so', async () => {
  const t = world()
  const id = await firstRun(t)
  t.state.cards = [...range(100, 120).map((k) => card(k)), ...range(3, 10).map((k) => card(k))]
  const [run] = await runAgain(t.w, t.ana, id)
  assert.equal(run.state, 'done')
  const board = await boardOf(t.w, id)
  assert.equal(board.cards.length, 24)
  assert.ok(!board.cards.some((c) => ['Change 117', 'Change 118', 'Change 119'].includes(c.label)), 'the oldest new cards wait')
  const line = run.run.log.find((l) => l.code === 'board_full')
  assert.ok(line, 'a board_full line')
  assert.match(line.msg, /3 new cards wait/)
})

test('runtime: one board that refuses is named and skipped; the other slate lands, the run is partial, the cursor moves', async () => {
  const t = world()
  const id = await firstRun(t)
  const changesId = (await instanceOf(t.w, id)).slateMap.changes
  t.w.slates.failBoard.set(changesId, Object.assign(new Error('That lane does not take cards.'), { status: 409, code: 'edit_refused' }))
  t.state.nodes = [...t.state.nodes, { key: 'db', text: 'db' }]
  t.state.cards = [card(200), ...t.state.cards]
  t.state.sha = 'c3'
  const [run] = await runAgain(t.w, t.ana, id)
  assert.equal(run.state, 'partial')
  const line = run.run.log.find((l) => l.code === 'board_refused')
  assert.ok(line)
  assert.match(line.msg, /What changed/)
  assert.match(line.msg, /That lane does not take cards/)
  const inst = await instanceOf(t.w, id)
  assert.equal(inst.cursor.lastSha, 'c3', 'the cursor moved')
  assert.equal(inst.lastRun.outcome, 'partial')
  assert.equal(inst.failures || 0, 0)
  const mapNotes = t.w.slates.applied.filter((a) => a.slateId === inst.slateMap.map)
  assert.ok(mapNotes.length >= 2, 'the map slate took this run\'s change')
  assert.ok(run.run.changes.some((c) => c.slateId === inst.slateMap.map), 'the run records what it saved')
})

test('runtime: one slate that refuses its plan is skipped by name; the board slate after it lands; partial', async () => {
  const t = world()
  const id = await firstRun(t)
  const inst0 = await instanceOf(t.w, id)
  t.w.slates.failApply.set(inst0.slateMap.map, Object.assign(new Error('A note there is locked.'), { status: 409, code: 'edit_refused' }))
  t.state.nodes = [...t.state.nodes, { key: 'db', text: 'db' }]
  t.state.cards = [card(300), ...t.state.cards]
  t.state.sha = 'd4'
  const [run] = await runAgain(t.w, t.ana, id)
  assert.equal(run.state, 'partial')
  const line = run.run.log.find((l) => l.code === 'slate_refused')
  assert.ok(line)
  assert.match(line.msg, /Service map was skipped: A note there is locked/)
  assert.ok((await boardOf(t.w, id)).cards.some((c) => c.label === 'Change 300'), 'the board after it landed')
  const inst = await instanceOf(t.w, id)
  assert.equal(inst.cursor.lastSha, 'd4')
  assert.equal(inst.lastRun.outcome, 'partial')
  // the status slate was kept up to date after the run (afterRun ran)
  const statusText = t.w.slates.notesOf(inst.slateMap.status).map((n) => n.text).join('\n')
  assert.match(statusText, /Last run/)
})

test('runtime: a run that fails partway keeps the changes it saved on its record', async () => {
  const t = world()
  const id = await firstRun(t)
  const inst0 = await instanceOf(t.w, id)
  // not a refusal and not worth trying again: the run fails
  t.w.slates.failBoard.set(inst0.slateMap.changes, Object.assign(new Error('bad request'), { status: 400, code: 'invalid_operation_plan' }))
  t.state.nodes = [...t.state.nodes, { key: 'db', text: 'db' }]
  t.state.cards = [card(400), ...t.state.cards]
  t.state.sha = 'e5'
  const [run] = await runAgain(t.w, t.ana, id)
  assert.equal(run.state, 'failed')
  assert.ok(run.run.changes.length >= 1, 'the saved map change stays on the failed run')
  assert.ok(run.run.changes.every((c) => c.slateId === inst0.slateMap.map))
  assert.equal((await instanceOf(t.w, id)).cursor.lastSha, 'a1', 'a failed run keeps the old cursor')
})

test('runtime: a retried run keeps what its first attempt saved, once', async () => {
  const t = world()
  const id = await firstRun(t)
  const inst0 = await instanceOf(t.w, id)
  t.w.slates.failBoard.set(inst0.slateMap.changes, Object.assign(new Error('try later'), { status: 503, code: 'unavailable' }))
  t.state.nodes = [...t.state.nodes, { key: 'db', text: 'db' }]
  t.state.sha = 'f6'
  t.state.cards = [card(600), ...t.state.cards]
  const [first] = await runAgain(t.w, t.ana, id)
  assert.equal(first.state, 'queued')
  const saved = first.run.changes
  assert.ok(saved.length >= 1, 'the first attempt\'s saves are on the queued run')
  t.w.slates.failBoard.delete(inst0.slateMap.changes)
  t.w.advance(24 * 3600_000)
  const [second] = await t.w.drain()
  assert.equal(second.state, 'done')
  for (const c of saved) assert.equal(second.run.changes.filter((x) => x.operationRunId === c.operationRunId && x.actionId === c.actionId).length, 1)
})

test('runtime: partial runs never count toward the pause after 3 failures', async () => {
  const t = world()
  const id = await firstRun(t)
  const inst0 = await instanceOf(t.w, id)
  await t.w.store.instances.updateOne({ _id: id }, { $set: { failures: 2 } })
  t.w.slates.failBoard.set(inst0.slateMap.changes, Object.assign(new Error('refused'), { status: 409, code: 'edit_refused' }))
  for (let k = 0; k < 4; k += 1) {
    t.state.cards = [card(500 + k), ...t.state.cards]
    const [run] = await runAgain(t.w, t.ana, id)
    assert.equal(run.state, 'partial')
  }
  const inst = await instanceOf(t.w, id)
  assert.notEqual(inst.state, 'paused')
  assert.ok((inst.failures || 0) < 3)
  assert.equal(t.w.pauseMails.length, 0)
})
