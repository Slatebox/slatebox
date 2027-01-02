// Play on a smart component of the library (web/app/server/library/board-play.mjs): the board as its canvas draws it, whole, lane by lane, whole again,
// through the method the page calls (board-play-method.mjs) and the player's own reading of it (libraryPlay.mjs). What readers of the page may not see is in none of it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-play.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { boardPlayMethod } from '../web/app/server/library/board-play-method.mjs'
import { boardPlay } from '../web/app/server/library/board-play.mjs'
import { itemActions } from '../web/app/server/seo/library-crawl.mjs'
import { playsAsBoard } from '../web/app/imports/api/common/library-model.mjs'
import { libraryPlayRow, playerCanPlay } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }
async function setup(t) {
  const world = makeExecWorld()
  t.after(() => world.close())
  await world.libraryReady
  const method = boardPlayMethod({
    library: world.library.library, scopes: API_TOKEN_SCOPES, loadUser: async (id) => world.users.docs.find((user) => user._id === id) ?? null,
    makeError: (code, message, details) => Object.assign(new Error(message), { code, ...details }),
  })
  return {
    world, play: (userId, itemId) => method.call({ userId }, { itemId }),
    run: (principal, id, input, options) => world.registry.run(principal, id, input, options).then((result) => result.body),
  }
}
const boards = (env) => env.world.library.items.docs.filter((item) => item.kind === 'component' && item.status === 'published')

test('every board of Slatebox\'s own: it plays in the real player, but not one on which people answer, vote or write', async (t) => {
  const env = await setup(t)
  let plays = 0, quiet = 0
  for (const item of boards(env)) {
    const { version } = await env.run(visitor, 'library.get', { itemId: item._id })
    const { presentation } = await env.play(null, item.slug)
    assert.equal(Boolean(presentation), playsAsBoard(version.content), item.slug)
    assert.equal(item.preview.plays === true, playsAsBoard(version.content), `${item.slug}: its card says the same`)
    if (!presentation) { quiet += 1; continue }
    plays += 1
    const notes = JSON.parse(presentation.slateJSON).nodes, ids = new Set(notes.map((note) => String(note.options.id)))
    assert.equal(presentation.name, item.title)
    assert.ok(presentation.viewpoints.length > 2, `${item.slug}: more to see than its picture`)
    assert.deepEqual([...presentation.viewpoints[0].nodeIds].sort(), [...ids].sort(), `${item.slug}: the first step is the whole board`)
    for (const step of presentation.viewpoints) assert.ok(step.nodeIds.length && step.nodeIds.every((id) => ids.has(String(id))), `${item.slug}: a step names notes that are there`)
    const row = libraryPlayRow({ deck: presentation })
    assert.ok(playerCanPlay(row), `${item.slug}: the player takes it`)
    assert.equal(row.viewpoints.length, presentation.viewpoints.length)
    // plain notes: nothing on it can be moved or asked
    assert.ok(!/"workshop"|"creative"|"behaviour"/.test(presentation.slateJSON), item.slug)
  }
  assert.ok(plays >= 20, `${plays} play`)
  t.diagnostic(`${plays} boards play, ${quiet} are for doing`)
})

const card = (id, laneId, label) => ({ id, label, laneId })
const board = (more = {}) => ({ kind: 'component', workshop: { version: 1, title: 'Week 27', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [card('c1', 'todo', 'Call the venue'), card('c2', 'done', 'Send the invoice')], behaviour: { version: 1, rev: 0, rules: [] }, ...more } })

test('a new name shows in Play at once, also where the board was played before', async (t) => {
  const env = await setup(t), item = boards(env).find(({ preview }) => preview.plays)
  assert.equal((await env.play(null, item.slug)).presentation.name, item.title)
  env.world.library.items.docs.find(({ _id }) => _id === item._id).title = 'Our own plan'
  assert.equal((await env.play(null, item.slug)).presentation.name, 'Our own plan')
})

test('the steps of a board: whole, each lane, whole again', () => {
  const played = boardPlay(board(), 'My week')
  assert.equal(played.viewpoints.length, 4)
  assert.equal(played.name, 'My week')
  assert.match(played.slateJSON, /Call the venue/)
  // a lane's step has its heading, its cards and its count, nothing of the lane beside it; its panel is not framed
  const [, first, second] = played.viewpoints
  assert.ok(first.nodeIds.includes('lane-todo') && first.nodeIds.includes('card-c1'), first.nodeIds.join())
  assert.ok(!first.nodeIds.some((id) => second.nodeIds.includes(id)))
  assert.ok(!first.nodeIds.includes('column-todo'))
})

test('what lies on a lane belongs to its step: a retro\'s counts, the fields of impact and effort', async (t) => {
  const env = await setup(t), steps = async (itemId) => (await env.play(null, itemId)).presentation.viewpoints
  assert.ok((await steps('retro'))[1].nodeIds.includes('caption-well'))
  const matrix = (await steps('impact-effort'))[1].nodeIds
  for (const id of ['column-q-do-now', 'caption-q-skip', 'caption-axis-x']) assert.ok(matrix.includes(id), id)
  assert.ok(!matrix.includes('caption-unscored'))
})

test('a board with questions, an empty item and one that cannot be drawn have no Play, and nothing is thrown', (t) => {
  t.mock.method(console, 'warn', () => {})
  assert.equal(boardPlay(board({ quiz: { mode: 'sort' } })), null)
  for (const kind of ['answer', 'tally', 'write']) assert.equal(boardPlay(board({ behaviour: { version: 1, rev: 0, rules: [{ kind, private: true }] } })), null, kind)
  assert.equal(boardPlay({ kind: 'component' }), null)
  assert.equal(boardPlay({ kind: 'component', workshop: { lanes: 7, cards: 'x' } }), null)
})

test('a board of a person\'s: only the published version plays, as its page shows it, and none once it is taken out', async (t) => {
  const env = await setup(t)
  const item = boards(env).find((one) => one.slug === 'pros-cons'), n = item.publishedVersion
  const stored = env.world.library.versions.docs.find((one) => one.itemId === item._id && one.n === n)
  // a newer version nobody has approved, and the author's draft
  env.world.library.versions.docs.push({ ...structuredClone(stored), _id: `${item._id}:${n + 1}`, n: n + 1, content: board({ title: 'NOT YET' }) })
  Object.assign(item, { origin: 'user', authorId: 'owner', pendingVersion: n + 1, draft: board({ title: 'A DRAFT' }) })
  for (const who of [null, 'owner']) {
    const { presentation } = await env.play(who, item._id)
    assert.ok(presentation)
    assert.doesNotMatch(JSON.stringify(presentation), /NOT YET|A DRAFT/)
  }
  Object.assign(item, { status: 'unpublished' })
  await assert.rejects(env.play(null, item._id), { code: 'not_found', status: 404 })
  for (const odd of [undefined, 7, 'x'.repeat(500), { $ne: '' }]) await assert.rejects(env.play(null, odd), { status: 404 })
})

test('the page\'s actions for readers without the app: Add to a slate first, then Play where the board plays', () => {
  const item = { slug: 'retro', kind: 'component', preview: { plays: true } }
  assert.deepEqual(itemActions(item, 'https://app.example').map(({ href }) => href), ['https://app.example/library/retro?copy=1', 'https://app.example/library/retro/play'])
  assert.equal(itemActions({ ...item, preview: {} }, 'https://app.example').length, 1)
})
