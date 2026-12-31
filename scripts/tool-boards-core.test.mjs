// Who a board from a tool is filled for, and what happens to it when the tool cannot be read (server/tool-boards/core.mjs),
// over a slate held in memory and a tool that answers what each case says.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { createToolBoards } from '../web/app/server/tool-boards/core.mjs'
import { rebaseBoardStep, together } from '../web/app/imports/api/common/board-undo.mjs'
import { exampleSource, lanesBoard, toolSource, untouched } from '../web/app/imports/api/common/tool-boards.mjs'

const TOOL = { ref: 'github', name: 'GitHub', subject: 'prs' }
const item = (number, lane = 'review') => ({ id: String(number).padStart(12, '0'), url: `https://github.com/northwind/ledger/pull/${number}`, title: `Change ${number}`, where: `ledger#${number}`, by: 'mira-w', on: '2026-12-20T00:00:00Z', lane })
const found = (items, extra = {}) => ({ items, total: items.length, partial: false, scopeKind: 'owner', scopes: [{ key: 'northwind', label: 'northwind', count: items.length }, { key: 'contoso', label: 'contoso', count: 1 }], ...extra })
const put = (row, path, value) => { const keys = path.split('.'), last = keys.pop(); let at = row; for (const key of keys) at = at[key] ??= {}; at[last] = value }

function world({ slate = {}, may = true, alone = true, answered = [], tools = [{ name: 'GitHub', cardId: 'github' }], answer = () => found([item(1), item(2)]) } = {}) {
  const row = { _id: 's1', shareId: 'abc', userId: 'mira', revision: 1, options: { name: 'x', boardSource: { main: toolSource(TOOL) } }, creative: { revision: 0, model: { kind: 'workshop', workshop: validateWorkshop(lanesBoard(TOOL, 'Mine')) } }, nodes: [], ...slate }
  const reads = []
  const service = createToolBoards({
    now: () => Date.parse('2026-12-26T08:00:00Z'),
    resolveSlateForUser: async (shareId, userId) => (shareId === 'abc' && ['mira', 'sam'].includes(userId) ? { slate: structuredClone(row), canEdit: true } : null),
    saveCore: { async save({ build }) { const write = build(structuredClone(row)); if (!write) return; for (const [path, value] of Object.entries(write.set)) put(row, path, value); for (const [path, by] of Object.entries(write.inc ?? {})) put(row, path, (path.split('.').reduce((at, key) => at?.[key], row) ?? 0) + by) } },
    connectedTools: async () => tools, mayRead: async () => may, alone: async () => alone,
    answeredOn: async (_slate, notes) => new Set(notes.filter((note) => answered.includes(note))),
    readItems: async (_principal, input) => { reads.push(input); return answer(input) },
  })
  return { row, reads, service, cards: () => row.creative.model.workshop.cards.map((card) => card.label), source: () => row.options.boardSource.main }
}
const mira = { kind: 'person', userId: 'mira' }, sam = { kind: 'person', userId: 'sam' }
const refusal = (code) => () => { throw Object.assign(new Error('x'), { code }) }

test('filled with what the tool holds, for the slate’s owner alone: a teammate who may edit it reads nothing', async () => {
  const w = world()
  await assert.rejects(w.service.read(sam, { shareId: 'abc' }), (error) => error.code === 'not_found')
  assert.match((await w.service.make(sam, { shareId: 'abc', message: 'a board of my open PRs' })).reply, /only on a slate of your own/)
  assert.deepEqual([w.reads, w.cards()], [[], []])
  await w.service.fill(mira, { shareId: 'abc' })
  assert.deepEqual([w.source().state, w.source().count, w.cards().length], ['filled', 2, 2])
})

test('a class’s slate or a student: no tool is read; a guest signs up first; a slate others can open waits for the owner’s press', async () => {
  const student = world({ may: false })
  await assert.rejects(student.service.read(mira, { shareId: 'abc' }), (error) => error.code === 'not_here')
  assert.match((await student.service.make(mira, { shareId: 'abc', message: 'a board of my open PRs' })).reply, /No tool is read/)
  const guest = world({ may: 'guest' })
  assert.equal((await guest.service.read(mira, { shareId: 'abc' })).source.state, 'sign_up')
  const shared = world({ alone: false })
  await shared.service.fill(mira, { shareId: 'abc' })
  assert.deepEqual([shared.source().state, shared.source().shared], ['unread', true])
  assert.deepEqual([student.reads, guest.reads, shared.reads], [[], [], []])
  await shared.service.read(mira, { shareId: 'abc' })
  assert.equal(shared.source().state, 'filled')
})

test('each way a read can fail is said as it is, the cards of an earlier look stay, and none is only ever none', async () => {
  let next = () => found([item(1), item(2)])
  const w = world({ answer: (input) => next(input) })
  await w.service.read(mira, { shareId: 'abc' })
  for (const [code, state] of [['not_connected', 'connect'], ['needs_sign_in', 'sign_in'], ['not_allowed', 'not_allowed'], ['tools_changed', 'not_allowed'], ['unavailable', 'failed'], ['busy', 'failed'], [undefined, 'failed']]) {
    next = refusal(code)
    const { source } = await w.service.read(mira, { shareId: 'abc' })
    assert.deepEqual([source.state, source.held, w.cards().length], [state, 2, 2], String(code))
  }
  next = () => found([], { scopes: [], scopeKind: null })
  assert.equal((await w.service.read(mira, { shareId: 'abc' })).source.state, 'none')
  assert.deepEqual(w.cards(), [])
})

test('one organization: only one of the names shown, kept for the next look, and everything again with one press', async () => {
  const w = world()
  await w.service.read(mira, { shareId: 'abc' })
  await assert.rejects(w.service.read(mira, { shareId: 'abc', scope: 'somebody-else' }), (error) => error.code === 'invalid_request')
  await w.service.read(mira, { shareId: 'abc', scope: 'contoso' })
  await w.service.read(mira, { shareId: 'abc' })
  await w.service.read(mira, { shareId: 'abc', scope: null })
  assert.deepEqual(w.reads.map((input) => input.scope), [null, 'contoso', 'contoso', null])
  assert.equal(w.source().scopes.length, 2)
})

test('kept up to date: on, off, and a failed look does not turn it off', async () => {
  let next = () => found([item(1)])
  const w = world({ answer: (input) => next(input) })
  await w.service.read(mira, { shareId: 'abc', keep: true })
  next = refusal('unavailable')
  await w.service.read(mira, { shareId: 'abc' })
  assert.equal(w.source().keep, true)
  await w.service.read(mira, { shareId: 'abc', keep: false })
  assert.equal(w.source().keep, undefined)
})

test('a board already full of the person’s own cards: never "you have none", and a lane they gave a limit is no failure', async () => {
  const lanes = lanesBoard(TOOL, 'Mine').lanes
  const own = Array.from({ length: 24 }, (_, i) => ({ id: `o${i}`, label: `Mine ${i}`, laneId: 'draft' }))
  const full = world({ slate: { creative: { revision: 0, model: { kind: 'workshop', workshop: validateWorkshop({ ...lanesBoard(TOOL, 'Mine'), cards: own }) } } } })
  const { source } = await full.service.read(mira, { shareId: 'abc' })
  assert.deepEqual([source.state, source.count, source.more, full.cards().length], ['filled', 0, 2, 24])
  const limited = world({ slate: { creative: { revision: 0, model: { kind: 'workshop', workshop: validateWorkshop({ ...lanesBoard(TOOL, 'Mine'), lanes: lanes.map((lane) => (lane.id === 'review' ? { ...lane, capacity: 1 } : lane)) }) } } } })
  assert.deepEqual([(await limited.service.read(mira, { shareId: 'abc' })).source.count, limited.cards().length], [2, 2])
})

test('asked for twice in Ask Slatebox: the same board, read again', async () => {
  const w = world({ slate: { options: { name: 'Untitled Slate' }, creative: null } })
  assert.match((await w.service.make(mira, { shareId: 'abc', message: 'a board of my open PRs' })).reply, /^Here is the board\. 2 pull requests from your GitHub\./)
  assert.match((await w.service.make(mira, { shareId: 'abc', message: 'show my open PRs here' })).reply, /^That board is here already/)
  // two tools named: one board is one tool's, and it is said
  const both = world({ slate: { options: { name: 'Untitled Slate' }, creative: null } })
  assert.match((await both.service.make(mira, { shareId: 'abc', message: 'Make a board of my open PRs and my Linear issues' })).reply, /It holds GitHub only: ask for Linear next/)
})

test('the words the agent’s decision asks with (own-facts.mjs wayTo) make each tool’s board, or it says why it is empty', async () => {
  const fresh = (extra = {}) => world({ slate: { options: { name: 'Untitled Slate' }, creative: null }, ...extra })
  const w = fresh()
  assert.match((await w.service.make(mira, { shareId: 'abc', message: 'a board of my GitHub pull requests' })).reply, /^Here is the board\. 2 pull requests from your GitHub\./)
  assert.deepEqual(w.cards().map((label) => label.slice(0, 8)), ['Change 1', 'Change 2'])
  const jira = fresh({ answer: refusal('not_connected') })
  assert.match((await jira.service.make(mira, { shareId: 'abc', message: 'a board of my Jira issues' })).reply, /^Here is the board\. Jira is not connected, so this board is empty\./)
  const failing = fresh({ answer: refusal('unavailable') })
  assert.match((await failing.service.make(mira, { shareId: 'abc', message: 'a board of my GitHub issues' })).reply, /could not read your GitHub just now, so this board is empty/)
  assert.deepEqual([jira.cards(), failing.cards()], [[], []])
  const inClass = fresh({ may: false, tools: [] })
  assert.match((await inClass.service.make(mira, { shareId: 'abc', message: 'a board of my GitHub issues' })).reply, /^No tool is read on a class/)
  assert.deepEqual([inClass.row.creative, inClass.reads], [null, []])
})

test('example cards are cleared; a board their own cards are on too is never cleared, only what is said of it goes', async () => {
  const cards = [{ id: 'c0', laneId: 'review', label: 'Ana Ruiz' }, { id: 'c1', laneId: 'review', label: 'Maya Lopez' }]
  const on = (some) => { const w = world(); w.row.creative.model.workshop = validateWorkshop({ ...lanesBoard(TOOL, 'Mine'), cards: structuredClone(cards) }); w.row.options.boardSource.main = exampleSource(w.row.creative.model.workshop, { some }); return w }
  const plain = on(null)
  await plain.service.examples(mira, { shareId: 'abc', keep: false })
  assert.deepEqual([plain.cards(), Object.keys(plain.source().cards)], [[], ['c0', 'c1']])
  const held = on('de')
  for (const input of [{ keep: false }, {}, { keep: false, some: true }]) await assert.rejects(held.service.examples(mira, { shareId: 'abc', ...input }), (error) => error.code === 'holds_own')
  // the other boards' press leaves it, and what is said of it, alone
  await held.service.examples(mira, { shareId: 'abc', keep: true })
  assert.deepEqual([held.cards(), held.source().some], [['Ana Ruiz', 'Maya Lopez'], 'de'])
  await assert.rejects(held.service.examples(sam, { shareId: 'abc', keep: true, some: true }), (error) => error.code === 'not_found')
  await held.service.examples(mira, { shareId: 'abc', keep: true, some: true })
  assert.deepEqual([held.cards(), held.source()], [['Ana Ruiz', 'Maya Lopez'], null])
})

test('clearing the examples answers with what the page can take back; one somebody commented or voted on stays', async () => {
  const lanes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], card = (n, laneId) => ({ id: `c${n}`, label: `Card ${n}`, laneId })
  const made = validateWorkshop({ version: 1, title: 'Fair', lanes, cards: [card(1, 'a'), card(2, 'a'), card(3, 'b')], lines: [{ id: 'l1', parentId: 'c1', childId: 'c3' }] })
  const w = world({ answered: ['card-c2'] })
  w.row.creative.model.workshop = structuredClone(made)
  w.row.options.boardSource.main = exampleSource(made)
  const { cleared: [change] } = await w.service.examples(mira, { shareId: 'abc' })
  assert.deepEqual([change.boardId, change.gone, change.revision, w.row.creative.revision], ['main', ['c1', 'c3'], 1, 1])
  assert.deepEqual([w.cards(), w.row.creative.model.workshop.lines ?? []], [['Card 2'], []])
  assert.deepEqual([change.before, change.after], [made, w.row.creative.model.workshop])
  // the words beside them are said of those that went, so not of the one that stayed
  assert.deepEqual([Object.keys(w.source().cards), untouched(w.source(), w.row.creative.model.workshop)], [['c1', 'c3'], []])
  // taken back after a teammate added a card and named a lane anew: all as it stood, and theirs as they left it
  const now = validateWorkshop({ ...w.row.creative.model.workshop, lanes: [{ id: 'a', label: 'Ideas' }, lanes[1]], cards: [...w.row.creative.model.workshop.cards, { id: 't1', label: 'Theirs', laneId: 'b' }] })
  const { board, conflicts } = rebaseBoardStep({ from: change.after, to: change.before, current: now })
  assert.deepEqual([conflicts, board.lanes[0].label, board.lines, board.cards.filter((one) => one.id !== 't1')], [0, 'Ideas', made.lines, made.cards])
  assert.ok(board.cards.some((one) => one.id === 't1'))
  assert.deepEqual(untouched(w.source(), board), ['c1', 'c3'], 'and they can be cleared again')
  // all of them worked on: nothing goes, nothing is left to offer
  const all = world({ answered: ['card-c1', 'card-c2', 'card-c3'] })
  all.row.creative.model.workshop = structuredClone(made)
  all.row.options.boardSource.main = exampleSource(made)
  assert.deepEqual(await all.service.examples(mira, { shareId: 'abc' }), { cleared: [] })
  assert.deepEqual([all.cards().length, all.source(), all.row.creative.revision], [3, null, 0])
})

test('two boards cleared by one press: the one refused is tried again alone, and what was done on the other since stays', async () => {
  const board = (...answers) => { const said = []; const answer = (which) => async () => { said.push(which); return answers.shift() ?? { ok: true, message: null } }; return { said, undo: answer('undo'), redo: answer('redo') } }
  const first = board(), second = board({ ok: false, keep: true, message: 'No room.' }), told = []
  const step = together([first, second], { undone: () => told.push('undone'), redone: () => told.push('redone') })
  assert.deepEqual(await step.undo(), { ok: false, message: 'No room.', keep: true })
  assert.deepEqual([first.said, second.said, told], [['undo'], ['undo'], []])
  assert.deepEqual(await step.undo(), { ok: true, message: null })
  assert.deepEqual([first.said, second.said, told], [['undo'], ['undo', 'undo'], ['undone']], 'the first is not asked again')
  assert.deepEqual(await step.undo(), { ok: false, message: null }, 'taken back already')
  assert.deepEqual([first.said.length, second.said.length, told], [1, 2, ['undone']])
  assert.deepEqual([(await step.redo()).ok, first.said.at(-1), second.said.at(-1), told.at(-1)], [true, 'redo', 'redo', 'redone'])
  // back already by another way, or a board that is gone, which says so: nothing is left to offer
  const there = [], one = (answer) => together([board(answer)], { undone: () => there.push(1), redone() {} }).undo()
  assert.equal((await one({ ok: false, message: null })).ok, false)
  assert.equal((await one({ ok: false, message: 'Gone.' })).message, 'Gone.')
  assert.equal(there.length, 2)
})
