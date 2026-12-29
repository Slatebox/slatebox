// A board deleted from its slate, and brought back by Undo (web/app/server/boards-away, slate-boards.mjs boardOffSet and
// boardBackSet), on the real save core with a collection in memory. And what every reader of a slate answers once its first
// board, its second or its last one is gone: the same as for a slate that only ever had the boards that are left.
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-away.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogPreset } from 'slateboxjs/catalog'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { addWorkshopCard, validateWorkshop } from 'slateboxjs/workshops/model'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { AWAY_DAYS, awayRefusal, createBoardsAway } from '../web/app/server/boards-away/core.mjs'
import { BOARD_AWAY_WORDS as SAID, addedToCopy, boardAwayAsk, cardNotesOf } from '../web/app/imports/api/common/board-away.mjs'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import { boardBackSet, boardOffSet, boardPlaceFree, boardRecords, boardsCounter, boardSaveWrite, counterWrite, emptyFirstPlace, firstBoard, nextBoardId, slateAsBoard, slateBoards, storedBoard } from '../web/app/imports/api/common/slate-boards.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { mermaidFormats } from '../web/app/imports/api/common/mermaid/export.mjs'
import { boardToMarkdown } from '../web/app/imports/api/common/markdown/board-md.mjs'
import { storedKinds as slateKinds } from '../web/app/imports/api/common/slate-kinds.mjs'
import { hasWorkshop } from '../web/app/imports/api/common/workshop-notes.mjs'
import { canvasShellBoard } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { createSlateReader } from '../web/app/server/slate-read.mjs'
import { votableNotes } from '../web/app/server/voting/notes.mjs'
import { checkMove } from '../web/app/server/actions/slate-check-move.mjs'
import { changesOfSave } from '../web/app/server/board-changes/between.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'

const put = (slate, set) => {
  const next = structuredClone(slate)
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split('.'), last = keys.pop()
    const at = keys.reduce((held, key) => (held[key] ??= {}), next)
    at[last] = value
  }
  return next
}
const board = (component, title) => {
  const made = { ...validateWorkshop(catalogPreset(component, undefined, samples)), title }
  return ['Sign the lease', 'Hire two drivers'].reduce((model, label) => addWorkshopCard(model, model.lanes[0].id, { label: `${label} (${title})` }), made)
}
const bare = () => ({ _id: 's', shareId: 'share', userId: 'ann', revision: 1, created: new Date(1000), nodes: [], options: { name: 'Q3' } })
const add = (slate, component, title) => put(slate, componentAddition(slate, { workshop: board(component, title) }, samples).set)
const two = () => add(add(bare(), 'retro', 'Sprint retro'), 'pros-cons', 'Build or buy')
const off = (slate, id) => put(slate, boardOffSet(slate, id))

test('the first of two goes: its place stays as an empty one, the other keeps its id, and no reader finds the first', () => {
  const was = two(), now = off(was, 'main')
  assert.deepEqual(slateBoards(now).map(({ id }) => id), ['b2'])
  assert.equal(emptyFirstPlace(now), true)
  assert.equal(now.creative.revision, was.creative.revision + 1, 'a page that still holds the board can’t save over it')
  assert.equal(now.options.workshopOrigin, null)
  assert.deepEqual(now.boards.b2, was.boards.b2)
  assert.equal(slateAsBoard(now, 'main'), null)
})

test('the last one goes: the slate holds no board at all, whichever of them was the last', () => {
  for (const order of [['main', 'b2'], ['b2', 'main']]) {
    const now = order.reduce(off, two())
    assert.equal(now.creative, null)
    assert.deepEqual(slateBoards(now), [])
    assert.equal(hasWorkshop(now), false)
  }
})

test('no id is given out twice, the first one’s included', () => {
  let slate = off(add(bare(), 'retro', 'One'), 'main')
  const seen = ['main']
  for (let i = 0; i < 3; i += 1) {
    slate = add(slate, 'retro', `More ${i}`)
    const [{ id }] = slateBoards(slate)
    assert.ok(!seen.includes(id), id)
    assert.equal(emptyFirstPlace(slate), true, 'the first place is there for its own board')
    seen.push(id)
    slate = off(slate, id)
    assert.equal(slate.creative, null)
  }
  assert.deepEqual(seen, ['main', 'b2', 'b3', 'b4'])
  assert.equal(nextBoardId(slate), 'b5')
})

test('Undo puts the same board back in its own place, with a revision of its own, also once another board has come', () => {
  for (const id of ['main', 'b2']) {
    const was = two(), kept = storedBoard(was, id), without = off(was, id)
    for (const now of [without, add(without, 'retro', 'New one')]) {
      assert.equal(boardPlaceFree(now, id), true)
      const back = put(now, boardBackSet(now, id, kept)), it = slateBoards(back).find((one) => one.id === id)
      const before = slateBoards(was).find((one) => one.id === id)
      assert.deepEqual({ ...it, revision: 0 }, { ...before, revision: 0 })
      assert.ok(it.revision > Math.max(before.revision, now.creative.revision * Number(id === 'main')))
      assert.equal(boardPlaceFree(back, id), false)
    }
  }
  const alone = add(bare(), 'retro', 'One'), gone = off(alone, 'main')
  assert.deepEqual(slateBoards(put(gone, boardBackSet(gone, 'main', storedBoard(alone, 'main'))))[0].model, alone.creative.model)
})

test('the counter for all boards never stops or goes back: a trade after a delete is newer than every page’s', () => {
  const was = two(), one = off(was, 'b2')
  assert.equal(boardsCounter(one), boardsCounter(was) + 1)
  assert.equal(counterWrite(one).set.boardsRevision, boardsCounter(one) + 1, 'with one board left it goes on')
  const write = boardSaveWrite(slateAsBoard(one, 'main'), one, { model: one.creative.model, revision: 0 })
  assert.equal(write.set.boardsRevision, boardsCounter(one) + 1)
  assert.equal(write.conditions.boardsRevision, one.boardsRevision)
  const none = off(one, 'main')
  assert.ok(boardsCounter(none) > boardsCounter(one))
  assert.deepEqual(counterWrite(add(bare(), 'retro', 'One')).set, {}, 'a slate that only ever had one board counts as it always did')
})

test('a Keep that put this board here is not remembered once it is gone; another board’s is', () => {
  const kept = { ...two(), lastNativeCanvasProposal: { id: 'k', uid: 'ann', boardId: 'b2' } }
  assert.equal(off(kept, 'b2').lastNativeCanvasProposal, null)
  assert.deepEqual(off(kept, 'main').lastNativeCanvasProposal, kept.lastNativeCanvasProposal)
})

// What a reader answers, for a slate and for the one that only ever had the boards that are left. ids: the one, as the other.
const READERS = {
  'the boards’ words and places (slate-preview)': (slate) => { const read = slatePreview(slate); return { drawn: read.drawnFromModel ?? false, texts: read.nodes.map(({ options }) => options.text ?? '').sort() } },
  'Mermaid formats': mermaidFormats,
  Markdown: (slate) => boardToMarkdown(slate),
  'the kinds in My slates': slateKinds,
  'cards to vote on': (slate) => votableNotes(slate).map(({ options }) => options.text),
  'whether it holds a board': hasWorkshop,
  'a card’s move': (slate) => {
    const one = firstBoard(slate)?.model.workshop
    try { const { rev, ok } = checkMove(slate, { card: one?.cards[0]?.id ?? 'none', lane: one?.lanes.at(-1).id ?? 'none' }); return { rev, ok } } catch (error) { return error.code }
  },
  // (where it stands differs: beside where the first one was)
  'the first view of a public slate, on a desk and on a phone': (slate) => {
    const shell = canvasShellBoard({ ...slate, options: { ...slate.options, isPublic: true } })
    return shell && { words: shell.notes.map(({ lines, text }) => text ?? lines), size: [shell.w, shell.h], phone: shell.phone && [shell.phone.w, shell.phone.h] }
  },
  'what an agent reads': async (slate) => {
    const read = createSlateReader({ listComments: async () => [], findPresentation: async () => null, appOrigin: () => 'https://a.test', embedOrigin: () => 'https://e.test' })
    const { workshop = null, boards = [], conversation } = await read(slate, { role: 'EDIT', canEdit: true })
    const plain = (one) => one && { title: one.title, lanes: one.lanes, cards: one.cards, can: one.can }
    return { workshop: plain(workshop), boards: boards.map(plain), starters: conversation.starters }
  },
  'the page’s records': (slate) => boardRecords({ slateBase: slate, canEdit: true }, 'share').slice(1).map(([, { model }]) => model.workshop.title),
}
const left = {
  'the first of two gone': [off(two(), 'main'), add(bare(), 'pros-cons', 'Build or buy')],
  'the second gone': [off(two(), 'b2'), add(bare(), 'retro', 'Sprint retro')],
  'the last gone': [off(add(bare(), 'retro', 'Sprint retro'), 'main'), bare()],
  'all gone, then a new one': [add(off(off(two(), 'b2'), 'main'), 'pros-cons', 'Build or buy'), add(bare(), 'pros-cons', 'Build or buy')],
}
test('those readers do say something of a slate with boards', async () => {
  const [slate] = left['the first of two gone']
  assert.equal(READERS['the boards’ words and places (slate-preview)'](slate).drawn, true)
  const { words, phone } = READERS['the first view of a public slate, on a desk and on a phone'](slate)
  assert.ok(words.length > 2 && phone)
  assert.equal((await READERS['what an agent reads'](slate)).workshop.title, 'Build or buy')
})
for (const [reader, read] of Object.entries(READERS)) {
  test(`every way a board goes, ${reader}: as if it had never been there`, async () => {
    for (const [name, [slate, same]] of Object.entries(left)) assert.deepEqual(await read(slate), await read(same), name)
  })
}

// ---- on the save core ----

async function server({ others = false, standing = {} } = {}) {
  const slates = createMemoryCollection('slates'), rows = createMemoryCollection('boardsAway')
  await slates.insertOne(two())
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  let n = 0
  const away = createBoardsAway({ rows, saveCore, newId: () => `away${++n}`, now: () => 5000, othersIn: async () => others, standing: async () => ({ student: false, ofClass: false, runs: false, ...standing }) })
  const slate = () => slates.findOne({ _id: 's' })
  const actor = { kind: 'person', userId: 'ann' }
  return { slates, rows, away, slate, actor, saveCore,
    take: async (boardId, more = {}) => away.take({ slate: await slate(), boardId, actor, ...more }),
    back: async (id, more = {}) => away.back({ slate: await slate(), id, actor, ...more }) }
}

test('deleted and undone on the server: kept apart meanwhile, back as it was, and nothing kept after', async () => {
  const at = await server(), was = await at.slate()
  const { id, title } = await at.take('main')
  assert.equal(title, 'Sprint retro')
  const now = await at.slate(), [row] = await at.rows.find({}).toArray()
  assert.deepEqual([row.slateId, row.boardId, row.by, row.at], ['s', 'main', 'ann', new Date(5000)])
  assert.deepEqual(row.record, was.creative)
  assert.ok(!JSON.stringify(now).includes('Sprint retro'), 'nothing of it stays on the slate')
  assert.equal(now.nativeConversationRevision, 1, 'every open page hears of it')
  await at.back(id)
  const again = await at.slate()
  assert.deepEqual({ ...again.creative, revision: 0 }, { ...was.creative, revision: 0 })
  assert.deepEqual(again.options.workshopOrigin, was.options.workshopOrigin)
  assert.equal(await at.rows.countDocuments({}), 0)
  await assert.rejects(at.back(id), { reason: SAID.late })
})

test('others worked on it: asked once, with the number of cards, and nothing goes until they say yes', async () => {
  const at = await server({ others: true })
  const { asks } = await at.take('main')
  assert.equal(asks.cards, (await at.slate()).creative.model.workshop.cards.length)
  assert.match(boardAwayAsk(asks).words, new RegExp(`Its ${asks.cards} cards go with it`))
  assert.equal(await at.rows.countDocuments({}), 0)
  assert.equal(slateBoards(await at.slate()).length, 2)
  assert.ok((await at.take('main', { sure: true })).id)
})

test('what a teammate changed as it was deleted is in what comes back', async () => {
  const at = await server(), read = await at.slate()
  const moved = structuredClone(read.creative.model)
  moved.workshop.cards[0].label = 'Changed by Ben'
  await at.saveCore.save({ slateId: 's', actor: { kind: 'person', userId: 'ben' }, source: 'workshop', build: () => ({ set: { 'creative.model': moved }, inc: { 'creative.revision': 1 } }) })
  const { id } = await at.away.take({ slate: read, boardId: 'main', actor: at.actor })
  await at.back(id)
  assert.equal((await at.slate()).creative.model.workshop.cards[0].label, 'Changed by Ben')
})

test('two delete the same board at once: one does, the other is told, and only one is kept', async () => {
  const at = await server(), slate = await at.slate()
  const said = await Promise.allSettled(['ann', 'ben'].map((userId) => at.away.take({ slate, boardId: 'b2', actor: { kind: 'person', userId } })))
  assert.deepEqual(said.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
  assert.equal(said.find(({ reason }) => reason).reason.reason, SAID.gone)
  assert.equal(await at.rows.countDocuments({}), 1)
})

test('a save that fails leaves the board and keeps nothing', async () => {
  const at = await server()
  await assert.rejects(at.take('main', { conditions: { userId: 'somebody else' } }))
  assert.equal(await at.rows.countDocuments({}), 0)
  assert.equal(slateBoards(await at.slate()).length, 2)
})

test('only whoever deleted it brings it back, on that slate', async () => {
  const at = await server(), { id } = await at.take('b2')
  await assert.rejects(at.back(id, { actor: { kind: 'person', userId: 'ben' } }), { reason: SAID.late })
  await assert.rejects(at.away.back({ slate: { ...await at.slate(), _id: 'other' }, id, actor: at.actor }), { reason: SAID.late })
  await assert.rejects(at.back({ $ne: null }), { reason: SAID.late })
})

test('who may: in a class whoever runs it; on a student’s copy the teacher’s boards stay and their own may go', () => {
  const slate = { userId: 'sam', created: new Date(2000) }, sam = { userId: 'sam', student: true, ofClass: true, runs: false }
  const came = { id: 'b2', createdAt: 1000 }, own = { id: 'b3', createdAt: 3000 }, first = { id: 'main' }
  const says = (one, board, who = sam) => awayRefusal({ slate: one, board, ...who })
  for (const mark of [true, 'unsure']) {
    const copy = { ...slate, classCopy: mark }
    assert.equal(says(copy, came), SAID.ofTeacher)
    assert.equal(says(copy, first), SAID.ofTeacher)
    assert.equal(says(copy, own), null)
  }
  assert.equal(says(slate, first), null, 'a slate of their own')
  assert.equal(says({ ...slate, userId: 'teacher' }, own), SAID.ofClass)
  const adult = { userId: 'eve', student: false, ofClass: true }
  assert.equal(says({ ...slate, userId: 'teacher' }, own, { ...adult, runs: false }), SAID.ofClass)
  assert.equal(says({ ...slate, userId: 'teacher' }, own, { ...adult, runs: true }), null)
  assert.equal(says({ ...slate, userId: 'eve' }, own, { ...adult, runs: false }), null)
  assert.equal(says(slate, first, { userId: 'eve', student: false, ofClass: false, runs: false }), null)
  assert.equal(addedToCopy({}, own), false)
})

test('a board added to a copy after it was made says when', () => {
  const copy = add({ ...bare(), created: new Date(1000) }, 'retro', 'Mine')
  assert.equal(addedToCopy(copy, slateBoards(copy)[0]), true)
})

test('the history says a board was taken off; its cards are named as comments name them; it goes with its slate', () => {
  const was = two()
  assert.deepEqual(changesOfSave(was, boardOffSet(was, 'b2')).items, [{ did: 'board-removed', label: 'Build or buy', board: 'b2' }])
  assert.deepEqual(changesOfSave(was, boardOffSet(was, 'main')).items, [{ did: 'board-removed', label: 'Sprint retro' }])
  const [first, second] = slateBoards(was)
  assert.equal(cardNotesOf(first)[0], `card-${first.model.workshop.cards[0].id}`)
  assert.equal(cardNotesOf(second)[0], `b2:card-${second.model.workshop.cards[0].id}`)
  assert.ok(purgeSelectors(was).some(({ collection, selector }) => collection === 'boardsAway' && selector.slateId === 's'))
  assert.equal(AWAY_DAYS, 30)
})
