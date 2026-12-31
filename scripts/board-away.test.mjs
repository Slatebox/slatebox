// A board deleted from its slate, and brought back by Undo (web/app/server/boards-away, slate-boards.mjs boardOffSet and
// boardBackSet), on the real save core with a collection in memory. And what every reader of a slate answers once its first
// board, its second or its last one is gone: the same as for a slate that only ever had the boards that are left.
// Run: node --import ./scripts/one-engine.mjs --test scripts/board-away.test.mjs
import { firstRunReplace } from '../web/app/server/first-slate-board.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { catalogPreset } from 'slateboxjs/catalog'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { addWorkshopCard, validateWorkshop } from 'slateboxjs/workshops/model'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { AWAY_DAYS, awayRefusal, createBoardsAway } from '../web/app/server/boards-away/core.mjs'
import { BOARD_AWAY_WORDS as SAID, addedToCopy, awayStep, boardAwayAsk, boardsKeptOff, cardNotesOf, keptAwayStep } from '../web/app/imports/api/common/board-away.mjs'
import { boardAwayAsked } from '../web/app/imports/api/common/board-away-words.mjs'
import { componentAddition } from '../web/app/imports/api/common/component-add.mjs'
import { boardBackSet, boardOffSet, boardPlaceFree, boardRecords, boardSlots, boardsCounter, boardSaveWrite, counterWrite, emptyFirstPlace, firstBoard, nextBoardId, slateAsBoard, slateBoards, storedBoard } from '../web/app/imports/api/common/slate-boards.mjs'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { mermaidFormats } from '../web/app/imports/api/common/mermaid/export.mjs'
import { boardToMarkdown } from '../web/app/imports/api/common/markdown/board-md.mjs'
import { storedKinds as slateKinds } from '../web/app/imports/api/common/slate-kinds.mjs'
import { hasWorkshop } from '../web/app/imports/api/common/workshop-notes.mjs'
import { canvasShellBoard } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { createSlateReader } from '../web/app/server/slate-read.mjs'
import { applyDeleteBoard } from '../web/app/server/actions/board-away-op.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { votableNotes } from '../web/app/server/voting/notes.mjs'
import { checkKeyRefs } from '../web/app/server/learn/check-board.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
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
  'a course’s check': (slate) => checkKeyRefs(slate),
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

test('a slate that stored no place for its first board: it goes back beside the notes it stood beside, never on them', async () => {
  const at = await server(), notes = [{ options: { id: 'n1', xPos: 200, yPos: 300, width: 180, height: 60 } }]
  await at.slates.updateOne({ _id: 's' }, { $set: { nodes: notes, 'options.workshopOrigin': null } })
  const stood = firstBoard(await at.slate()).origin
  assert.deepEqual(stood, { x: 460, y: 300 })
  const { id } = await at.take('main')
  await at.back(id)
  assert.deepEqual(firstBoard(await at.slate()).origin, stood)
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

test('the server itself refuses them, whoever asks: the board stays and nothing is kept', async () => {
  const at = await server({ standing: { student: true, ofClass: true } }), was = await at.slate()
  for (const more of [{}, { sure: true }]) await assert.rejects(at.take('main', { ...more, actor: { kind: 'person', userId: 'sam' } }), { code: 'refused', reason: SAID.ofClass })
  assert.deepEqual(await at.slate(), was)
  assert.equal(await at.rows.countDocuments({}), 0)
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

test('the other boards keep their places on the page, so none is drawn again', () => {
  let at = boardSlots([], ['b2', 'b3', 'b4'])
  assert.deepEqual(at, ['b2', 'b3', 'b4'])
  at = boardSlots(at, ['b3', 'b4'])
  assert.deepEqual(at, [null, 'b3', 'b4'])
  assert.deepEqual(boardSlots(at, ['b3', 'b4', 'b5']), ['b5', 'b3', 'b4'])
  assert.deepEqual(boardSlots(at, ['b2', 'b3', 'b4']), ['b2', 'b3', 'b4'], 'an Undo gives it its own back')
  assert.equal(boardSlots([], ['b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9']).length, 7)
})

test('Undo and Redo of a delete, as the canvas asks for them: each does what it says once, and says why it can’t', async () => {
  const did = [], fail = { with: null }
  const call = async (method, ...args) => { if (fail.with) throw fail.with; did.push([method, ...args]); return { id: 'away2', boardId: 'b2' } }
  const step = awayStep({ id: 'away1', boardId: 'b2' }, { call, off: () => did.push('off'), on: () => did.push('on') })
  assert.deepEqual(await step.undo(), { ok: true })
  assert.deepEqual(await step.undo(), { ok: false, message: null }, 'it is back already')
  assert.deepEqual(await step.redo(), { ok: true })
  assert.deepEqual(await step.undo(), { ok: true })
  assert.deepEqual(did, [['boards.putBack', 'away1'], 'on', ['boards.delete', 'b2', true], 'off', ['boards.putBack', 'away2'], 'on'])
  const again = awayStep({ id: 'away3', boardId: 'b2' }, { call, off() {}, on() {} })
  fail.with = new Error('offline')
  assert.deepEqual(await again.undo(), { ok: false, message: SAID.failed, keep: true }, 'the connection was away: it waits')
  fail.with = { reason: SAID.late }
  assert.deepEqual(await again.undo(), { ok: false, message: SAID.late })
})

test('a deletion an agent suggested and a person kept is a step of theirs: the first Undo is that suggestion’s own', async () => {
  const shown = [{ actionId: 'a1', items: [{ id: 'i1', kind: 'board', boardId: 'main', title: 'Sprint 14 retro' }] }, { actionId: 'a2', items: [{ id: 'i2', kind: 'add', nodeId: 'n' }] }]
  assert.deepEqual(boardsKeptOff(shown, [{ actionId: 'a1', itemId: 'i1' }, { actionId: 'a2', itemId: 'i2' }]), [{ actionId: 'a1', boardId: 'main', title: 'Sprint 14 retro' }])
  assert.deepEqual([boardsKeptOff(shown, []), boardsKeptOff(null, null)], [[], []], 'refused, or nothing kept')
  const did = [], says = { undone: ['i1'], left: [] }
  const step = () => keptAwayStep({ actionId: 'a1', boardId: 'main' }, { decide: async (input) => { did.push(input); return says }, call: async (...args) => { did.push(args); return { id: 'away2' } }, off: () => did.push('off'), on: () => did.push('on') })
  const one = step()
  assert.deepEqual([await one.undo(), await one.redo(), await one.undo()], [{ ok: true }, { ok: true }, { ok: true }])
  assert.deepEqual(did, [{ decision: 'undo', actionId: 'a1' }, ['boards.delete', 'main', true], 'off', ['boards.putBack', 'away2'], 'on'])
  Object.assign(says, { undone: [], left: [{ itemId: 'i1', reason: SAID.taken }] })
  assert.deepEqual(await step().undo(), { ok: false, message: SAID.taken })
})

// ---- by an agent ----

async function withAgent(standing = {}, boards = (away) => away) {
  const at = await server({ others: true, standing })
  let n = 0
  const suggestions = createSuggestionStore({ collection: createMemoryCollection('suggestions'), controls: createMemoryCollection('controls'), newId: () => `s${++n}`, findName: async () => 'Ann',
    identify: async () => ({ agentId: 'claude', label: 'Claude' }), applyPlan: async () => { throw new Error('no note changes here') }, boards: () => boards(at.away) })
  const who = await suggestions.agentsOf('s', null).then(() => ({ agentId: 'claude', label: 'Claude' })), agent = { kind: 'agent', userId: 'ann', tokenId: 't' }, ann = { kind: 'person', userId: 'ann' }
  const ask = async (kind, op = { boardId: 'main' }, mode = 'save') => applyDeleteBoard(agent, { plan: { message: 'The retro is over', operations: [{ kind: 'delete_board', ...op }] } }, { deps: { boardsAway: at.away, suggestions }, mode, resource: await at.slate() }, { kind, who })
  return { ...at, suggestions, agent, ann, ask }
}

test('an agent asks for a board to go: it waits for a person, whose Keep deletes it and whose Undo brings it back', async () => {
  const at = await withAgent(), was = await at.slate()
  const { status, body } = await at.ask('suggest')
  assert.deepEqual([status, body.outcome, body.report], [202, 'suggested', { boardId: 'main', title: 'Sprint retro', cards: was.creative.model.workshop.cards.length }])
  assert.match(body.suggestion.alsoSets, /^Deletes the board “Sprint retro” with its \d+ cards\. Undo brings it back\.$/)
  assert.deepEqual(await at.slate(), was, 'nothing of the slate changed')
  assert.equal((await at.ask('suggest')).body.suggestion.actionId, body.suggestion.actionId, 'asked twice, it waits once')
  const { actionId } = body.suggestion
  await assert.rejects(at.suggestions.keep(at.agent, was, { actionId }), { code: 'people_only' })
  const kept = await at.suggestions.keep(at.ann, await at.slate(), { actionId })
  assert.deepEqual([kept.kept.length, kept.refused.length, kept.revisions], [1, 0, []])
  assert.deepEqual(slateBoards(await at.slate()).map(({ id }) => id), ['b2'])
  const [now] = await at.suggestions.list('s')
  assert.deepEqual([now.items[0].state, now.items[0].decidedBy, now.summary], ['kept', 'Ann', 'the removal of the board “Sprint retro”'])
  const { undone } = await at.suggestions.undo({ kind: 'person', userId: 'ben' }, await at.slate(), { actionId })
  assert.equal(undone.length, 1, 'anybody who may change the slate')
  assert.deepEqual((await at.slate()).creative.model, was.creative.model)
})

const people = ['ann', 'ben', 'cem'].map((userId) => ({ kind: 'person', userId }))
// Who answers what, and whose Keep reaches the board only after everybody else's answer is written.
const ANSWERS = [
  { name: 'two keep it at the same moment', says: ['keep', 'keep'] },
  { name: 'two keep it, the first one late', says: ['keep', 'keep'], late: 'ann' },
  { name: 'two keep it, the second one late', says: ['keep', 'keep'], late: 'ben' },
  { name: 'three keep it at the same moment', says: ['keep', 'keep', 'keep'] },
  { name: 'three keep it, one of them late', says: ['keep', 'keep', 'keep'], late: 'cem' },
  { name: 'one keeps it, one refuses it', says: ['keep', 'discard'] },
  { name: 'one refuses it, one keeps it', says: ['discard', 'keep'] },
  { name: 'one refuses it, one keeps it late', says: ['discard', 'keep'], late: 'ben' },
  { name: 'two keep it, one late, and one refuses it', says: ['keep', 'keep', 'discard'], late: 'ben' },
]
for (const { name, says, late } of ANSWERS) for (const by of people) test(`an agent asks for a board to go, ${name}: ${by.userId} brings it back`, async () => {
  let go
  const others = new Promise((done) => { go = done })
  const at = await withAgent({}, (away) => ({ ...away, take: async (input) => { if (input.actor.userId === late) await others; return away.take(input) } }))
  const was = await at.slate(), { actionId } = (await at.ask('suggest')).body.suggestion
  const answers = says.map((say, k) => at.suggestions[say](people[k], was, { actionId }))
  await Promise.all(answers.filter((_, k) => people[k].userId !== late))
  go()
  const said = await Promise.all(answers)
  assert.deepEqual(slateBoards(await at.slate()).map(({ id }) => id), ['b2'], 'kept by one of them, it goes')
  assert.equal(said.flatMap(({ kept = [] }) => kept).length, 1, 'one of them deleted it')
  const [{ items: [item] }] = await at.suggestions.list('s')
  assert.deepEqual([item.state, item.reason], ['kept', undefined], 'an answer that came second changes nothing')
  const { undone, left } = await at.suggestions.undo(by, await at.slate(), { actionId })
  assert.deepEqual([undone.length, left], [1, []])
  assert.deepEqual((await at.slate()).creative.model, was.creative.model, 'the whole board is back')
})

test('discarded, the board stays; kept once it is gone already, the suggestion says so', async () => {
  const at = await withAgent()
  const first = (await at.ask('suggest')).body.suggestion.actionId
  await at.suggestions.discard(at.ann, await at.slate(), { actionId: first })
  assert.equal(slateBoards(await at.slate()).length, 2)
  const second = (await at.ask('suggest')).body.suggestion.actionId
  await at.take('main', { sure: true })
  const { kept, refused } = await at.suggestions.keep(at.ann, await at.slate(), { actionId: second })
  assert.deepEqual([kept.length, refused[0].reason], [0, SAID.gone])
})

test('an agent let to edit directly deletes it at once, as one step anybody there can undo', async () => {
  const at = await withAgent(), was = await at.slate()
  const { status, body } = await at.ask('direct', { boardId: 'b2' })
  assert.deepEqual([status, body.outcome], [201, 'saved'])
  assert.deepEqual(slateBoards(await at.slate()).map(({ id }) => id), ['main'])
  const [action] = await at.suggestions.list('s')
  await at.suggestions.undo(at.ann, await at.slate(), { actionId: action._id })
  assert.deepEqual((await at.slate()).boards.b2.model, was.boards.b2.model)
})

test('an agent that names the revision it read deletes only the board it read: whatever was saved since stays', async () => {
  const at = await withAgent(), read = await at.slate()
  const ask = (slate, deps = {}) => applyDeleteBoard(at.agent, { expectedRevision: read.revision, plan: { message: '', operations: [{ kind: 'delete_board', boardId: 'b2' }] } }, { deps: { boardsAway: at.away, suggestions: at.suggestions, ...deps }, mode: 'save', resource: slate }, { kind: 'direct', who: { agentId: 'claude', label: 'Claude' } })
  const somebody = () => at.saveCore.save({ slateId: 's', actor: at.ann, source: 'autosave', build: () => ({ set: { 'options.name': 'Q4' } }) })
  // saved between the check and the delete
  // (a board nobody deleted is never said to be gone)
  const no = { status: 409, code: 'slate_changed', message: SAID.changed }
  await assert.rejects(ask(read, { boardsAway: { ...at.away, mayNot: async (...args) => { await somebody(); return at.away.mayNot(...args) } } }), no)
  // and before it
  await assert.rejects(ask(await at.slate()), no)
  assert.deepEqual(slateBoards(await at.slate()).map(({ id }) => id), ['main', 'b2'])
  assert.equal(await at.rows.countDocuments({}), 0)
})

test('an agent is told no as its person would be, tries it first without a change, and names a board that is there', async () => {
  const at = await withAgent({ ofClass: true })
  await at.slates.updateOne({ _id: 's' }, { $set: { userId: 'teacher' } })
  await assert.rejects(at.ask('suggest'), { status: 403, message: SAID.ofClass })
  const free = await withAgent()
  assert.equal((await free.ask('suggest', undefined, 'preview')).status, 200)
  assert.equal((await free.suggestions.list('s')).length, 0)
  await assert.rejects(free.ask('suggest', { boardId: 'b9' }), { status: 404 })
  await assert.rejects(free.ask('suggest', { boardId: 'main', cards: 'all' }), { status: 400 })
})

test('an agent that edits directly asks its person first, naming the board; on somebody else’s slate it says that too', async (t) => {
  for (const [userId, rules] of [['owner', ['removes']], ['other', ['removes', 'others_notes']]]) {
    const world = makeExecWorld({ grants: [{ slateId: 'slate-b', type: 'public', userId: 'owner', slateAccessPermissionId: 'EDIT' }] })
    t.after(() => world.close())
    world.slates.push({ ...two(), _id: 'slate-b', shareId: 'board', userId, orgId: null, lastSaved: 1000, options: { name: 'Q3', isPublic: true, isPrivate: false } })
    world.deps.boardsAway = createBoardsAway({ rows: createMemoryCollection('boardsAway'), saveCore: world.deps.saveCore, newId: () => 'away1', othersIn: async () => true, standing: async () => ({ student: false, ofClass: false, runs: false }) })
    const principal = await world.principalFor(['slates:read', 'slates:write']), { gate } = world.exec, was = structuredClone(world.slate('board'))
    const run = (operation) => gate.call(gate.newContext({ execId: randomUUID(), principal, surface: 'api', codeSha256: 'a'.repeat(64), intent: 'test' }), { seq: 1, method: 'slates.applyOperations', input: { shareId: 'board', plan: { message: 'It is over', operations: [operation] } } })
    const { error } = await run({ kind: 'delete_board', boardId: 'b2' }), cards = was.boards.b2.model.workshop.cards.length
    assert.equal(error?.code, 'confirmation_required', userId)
    assert.deepEqual(error.details.reasons.map(({ rule }) => rule), rules)
    assert.equal(error.details.reasons[0].say, `Deletes the board “Build or buy” with its ${cards} cards.`)
    if (rules[1]) assert.equal(error.details.reasons[1].count, cards)
    assert.deepEqual(world.slate('board').boards, was.boards, 'nothing is gone yet')
  }
})

test('the program the conversation’s own agent writes, and a task it was given, delete no board: they say who does', async () => {
  const at = await withAgent()
  for (const more of [{ modelPlans: true }, { builtin: 'slatebox' }]) for (const mode of ['preview', 'save']) {
    const plan = { message: 'Done', operations: [{ kind: 'delete_board', boardId: 'main' }] }
    await assert.rejects(applyDeleteBoard({ ...at.agent, ...more }, { plan }, { deps: { boardsAway: at.away, suggestions: at.suggestions }, mode, resource: await at.slate() }, { kind: 'save', who: null }), { status: 403, message: SAID.byPerson })
  }
  assert.equal(slateBoards(await at.slate()).length, 2)
})

test('in plain words: which board, or which of them, and never a card, a column or the slate', () => {
  const page = (id, component, title, more = {}) => ({ boardId: id, model: board(component, title), ...more })
  const retro = page('main', 'retro', 'Sprint retro'), buy = page('b2', 'pros-cons', 'Build or buy'), pair = [retro, buy]
  for (const said of ['Delete this board', 'please remove the board', 'Can you get rid of this board from the slate?', 'take this board off the slate', 'trash the whole board', 'Delete the Sprint retro board',
    'remove Sprint retro', 'delete the board called “Sprint retro”', 'throw away my board, please'])
    assert.equal(boardAwayAsked([retro], said)?.board, retro, said)
  for (const said of ['delete this card', 'delete the board members card', 'remove all cards from this board', 'clear the board', 'delete this slate', 'remove the first column from the board', 'delete the vote',
    'don’t delete this board', 'how do I delete a board?', 'delete Sprint', 'remove the WIP limit', 'take a look at this board', 'Delete the lane Sprint retro'])
    assert.equal(boardAwayAsked([retro], said), null, said)
  assert.deepEqual(boardAwayAsked(pair, 'delete this board'), { ask: pair })
  assert.equal(boardAwayAsked(pair, 'delete this board', buy).board, buy, 'picked for these words')
  assert.equal(boardAwayAsked([retro, { ...buy, focus: 'b2' }], 'delete this board').board.boardId, 'b2')
  assert.equal(boardAwayAsked(pair, 'remove the build or buy board').board, buy)
  const twins = [retro, page('b2', 'retro', 'Sprint retro')]
  assert.deepEqual(boardAwayAsked(twins, 'delete the Sprint retro board'), { ask: twins })
  const card = structuredClone(buy)
  card.model.cards[0].label = 'Sprint retro'
  assert.equal(boardAwayAsked([retro, card], 'delete Sprint retro'), null, 'a card has that name: the board reads it')
  assert.equal(boardAwayAsked([retro, card], 'delete the Sprint retro board').board, retro)
})

test('a first slate whose second board was deleted has one board again: its brief rebuilds that one in place', () => {
  const model = { ...validateWorkshop(catalogPreset('launch-plan', undefined, samples)), title: 'Spring launch' }, slate = { options: { firstRun: { kind: 'board' } }, creative: { model: { kind: 'workshop', workshop: model }, revision: 0 }, boards: { b2: { model: { kind: 'workshop', workshop: board('pros-cons', 'Build or buy') }, revision: 0 } } }
  assert.equal(firstRunReplace(slate, model), null, 'two boards: it is added beside')
  assert.equal(firstRunReplace({ ...slate, boards: { b2: null } }, model)?.title, 'Spring launch')
})
