// Whose card is it? A recipe changes, moves or takes away a card only when it has the card's row on this very board, the card still
// says and stands as the recipe left it, and the board is as it was read; and it never draws one card twice. Every road below is
// played on boards as a slate has them (fakes/recipe-boards.mjs), where a number is given again once its card is gone, then two
// quiet runs more, and then: no card twice, every card a person wrote there, none a person took off come back.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-board-roads.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recipeBoards } from './fakes/recipe-boards.mjs'

const words = (n) => `ENG-${n} work`
const C = (n, lane = 'todo', label = words(n)) => ({ key: `E${n}`, label, lane })
const B = (key, ...cards) => ({ key, cards })
const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from)

function road(name, first, play, { recipes = 1, quiet = 2 } = {}) {
  test(name, async () => {
    const want = { now: first }
    const s = await recipeBoards({ boards: (instance) => (typeof want.now === 'function' ? want.now(instance.config.repo) : want.now), recipes })
    const slateId = await s.slateId()
    const own = new Map() // the cards a person wrote: words → board
    const gone = [] // the cards a person took off
    const t = {
      s, slateId, own,
      set: (...boards) => { want.now = typeof boards[0] === 'function' ? boards[0] : boards },
      go: async (times, id) => { for (const run of await s.go(times, id)) assert.equal(run.state, 'done', JSON.stringify(run.run.log)) },
      id: (label, board = 'main') => s.board(slateId, board).cards.find((c) => c.label === label)?.id,
      person(edits, board = 'main') {
        for (const edit of edits) {
          if (edit.kind === 'add_card' || edit.kind === 'rename_card') own.set(edit.label, board)
          if (edit.kind === 'remove_card') gone.push([s.board(slateId, board).cards.find((c) => c.id === edit.card.id).label, board])
        }
        s.person(slateId, edits, board)
      },
      takeOff: (label) => ({ kind: 'remove_card', card: { id: t.id(label) } }),
    }
    const { on = {}, off = {} } = (await play(t)) || {}
    if (quiet) await t.go(quiet)
    for (const board of s.boardIds(slateId)) {
      const cards = s.cards(slateId, board)
      const drawn = cards.filter((label) => !own.has(label))
      assert.deepEqual(drawn, [...new Set(drawn)], `${board}: no card twice`)
      for (const [label, at] of own) if (at === board) assert.ok(cards.includes(label), `${board}: a person's "${label}" stays`)
      for (const [label, at] of gone) if (at === board) assert.ok(!cards.includes(label), `${board}: "${label}", taken off by a person, stays off`)
      for (const label of on[board] || []) assert.ok(cards.includes(label), `${board}: "${label}" is there, of ${cards}`)
      for (const label of off[board] || []) assert.ok(!cards.includes(label), `${board}: "${label}" is gone, of ${cards}`)
    }
  })
}
const mine = { kind: 'add_card', lane: 'To do', label: 'Mine' }

road('one card off, one on', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2), C(3)))
  await t.go()
  return { on: { main: [words(2), words(3)] }, off: { main: [words(1)] } }
})
road('two off, two on', [B('one', C(1), C(2), C(3))], async (t) => {
  t.set(B('one', C(3), C(4), C(5, 'done')))
  await t.go()
  return { on: { main: [3, 4, 5].map(words) } }
})
road('two off, two on, then those two off', [B('one', C(1), C(2), C(3))], async (t) => {
  t.set(B('one', C(3), C(4), C(5)))
  await t.go()
  t.set(B('one', C(3)))
  await t.go()
  return { off: { main: [4, 5].map(words) } }
})
road('one card off and on again', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2)))
  await t.go()
  t.set(B('one', C(1), C(2)))
  await t.go()
  return { on: { main: [1, 2].map(words) } }
})
road('a card\'s key changes, its words stay', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', { key: 'E1b', label: words(1), lane: 'todo' }, C(2)))
  await t.go()
  return { on: { main: [1, 2].map(words) } }
})
road('all off, all new, twice', [B('one', C(1), C(2), C(3))], async (t) => {
  t.set(B('one', C(4), C(5), C(6)))
  await t.go()
  t.set(B('one', C(7), C(8), C(9)))
  await t.go()
  return { on: { main: [7, 8, 9].map(words) }, off: { main: [4, 5, 6].map(words) } }
})
road('a person takes a card off, the recipe adds one', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1))])
  t.set(B('one', C(1), C(2), C(3)))
  await t.go()
  return { on: { main: [2, 3].map(words) } }
})
road('the same with a run between', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1))])
  await t.go()
  t.set(B('one', C(1), C(2), C(3)))
  await t.go()
  return { on: { main: [2, 3].map(words) } }
})
road('the same, and the new one leaves the source', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1))])
  await t.go()
  t.set(B('one', C(1), C(2), C(3)))
  await t.go()
  t.set(B('one', C(1), C(2)))
  await t.go()
  return { off: { main: [words(3)] } }
})
road('a person takes a card off and adds an own', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1))])
  t.person([mine])
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
})
road('the same in one save', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1)), mine])
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
})
road('a person\'s own card on the number of one taken off, which gets new words', [B('one', C(1), C(2))], async (t) => {
  t.person([t.takeOff(words(1))])
  t.person([mine])
  t.set(B('one', C(1, 'done', 'ENG-1 other words'), C(2)))
  await t.go()
})
road('the recipe takes a card off, a person adds an own on its number', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2)))
  await t.go()
  t.person([mine])
  await t.go()
  t.set(B('one', C(2), C(3)))
  await t.go()
  t.set(B('one', C(3)))
  await t.go()
  return { on: { main: [words(3)] } }
})
road('the same, and the card comes back', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2)))
  await t.go()
  t.person([mine])
  t.set(B('one', C(1), C(2)))
  await t.go()
  t.set(B('one'))
  await t.go()
  return { off: { main: [1, 2].map(words) } }
})
road('a person takes a whole column off', [B('one', C(1), C(2, 'doing'), C(3, 'doing'))], async (t) => {
  t.person([t.takeOff(words(2)), t.takeOff(words(3)), { kind: 'remove_lane', lane: 'Doing' }])
  await t.go()
  t.set(B('one', C(1), C(2, 'doing'), C(3, 'doing'), C(4, 'doing')))
  await t.go()
  return { on: { main: [1, 4].map(words) } }
})
road('a person puts an own column in the place of one', [B('one', C(1), C(2, 'doing'))], async (t) => {
  t.person([t.takeOff(words(2)), { kind: 'remove_lane', lane: 'Doing' }, { kind: 'add_lane', label: 'Ideas' }])
  t.person([{ kind: 'add_card', lane: 'Ideas', label: 'Mine' }])
  await t.go()
  t.set(B('one', C(1), C(3, 'doing')))
  await t.go()
  t.set(B('one', C(1)))
  await t.go()
})
road('two boards of one recipe, nothing new', [B('one', C(1), C(2)), B('two', C(11), C(12))], async (t) => {
  await t.go(2)
  return { on: { main: [1, 2].map(words), b2: [11, 12].map(words) } }
})
road('two boards, one off and one on, on each', [B('one', C(1), C(2)), B('two', C(11), C(12))], async (t) => {
  t.set(B('one', C(2), C(3)), B('two', C(12), C(13)))
  await t.go()
  return { on: { main: [2, 3].map(words), b2: [12, 13].map(words) }, off: { main: [words(1)], b2: [words(11)] } }
})
road('a card goes from one board to the other', [B('one', C(1), C(2)), B('two', C(11))], async (t) => {
  t.set(B('one', C(2)), B('two', C(11), C(1)))
  await t.go()
  return { on: { main: [words(2)], b2: [11, 1].map(words) }, off: { main: [words(1)] } }
})
road('on the second board a person takes a card off and adds an own', [B('one', C(1)), B('two', C(11), C(12))], async (t) => {
  t.person([{ kind: 'remove_card', card: { id: t.id(words(11), 'b2') } }], 'b2')
  t.person([mine], 'b2')
  await t.go()
  t.set(B('one', C(1)), B('two', C(12)))
  await t.go()
})
road('on the second board a person rewords a card the source then moves', [B('one', C(1)), B('two', C(11))], async (t) => {
  t.person([{ kind: 'rename_card', card: { id: t.id(words(11), 'b2') }, label: 'My words' }], 'b2')
  t.set(B('one', C(1)), B('two', C(11, 'done')))
  await t.go()
})
road('on the first board a person rewords a card the source then moves and drops', [B('one', C(1), C(2))], async (t) => {
  t.person([{ kind: 'rename_card', card: { id: t.id(words(1)) }, label: 'My words' }])
  t.set(B('one', C(1, 'done'), C(2)))
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
})
road('a person\'s own card says the very words the recipe wants next', [B('one', C(1), C(2))], async (t) => {
  t.person([{ kind: 'add_card', lane: 'To do', label: words(3) }])
  t.set(B('one', C(2), C(3)))
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
})
for (const when of ['before', 'after']) road(`somebody saves just ${when} the recipe: a card off, an own on`, [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2), C(3)))
  t.s.hooks[when] = () => {
    t.s.hooks[when] = null
    t.person([t.takeOff(words(2)), mine])
  }
  await t.go()
  t.set(B('one', C(3)))
  await t.go()
  return { on: { main: [words(3)] } }
})
road('somebody takes the very card off just before the recipe does, with an own on its number', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2), C(3)))
  t.s.hooks.before = () => {
    t.s.hooks.before = null
    t.person([t.takeOff(words(1)), mine])
  }
  await t.go()
  return { on: { main: [words(3)] } }
})
road('somebody adds a card just after the recipe saved', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2), C(3)))
  t.s.hooks.after = () => {
    t.s.hooks.after = null
    t.person([mine])
  }
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
  return { off: { main: [words(3)] } }
})
road('a person takes a card off while the recipe works, and its new card on that number still follows the source', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', C(2), C(3)))
  t.s.hooks.before = () => {
    t.s.hooks.before = null
    t.person([t.takeOff(words(1))])
  }
  await t.go()
  assert.equal(t.id(words(3)), 'card-1')
  await t.go()
  t.set(B('one', C(2)))
  await t.go()
  return { off: { main: [words(3)] } }
})
road('two new cards with the same words', [B('one', C(1), C(2))], async (t) => {
  t.set(B('one', { key: 'x', label: 'Same', lane: 'todo' }, { key: 'y', label: 'Same', lane: 'done' }))
  await t.go(3)
  assert.deepEqual(t.s.cards(t.slateId), ['Same', 'Same'])
  t.own.set('Same', 'main')
})
road('words with a number, long, marked up', [B('one', C(1))], async (t) => {
  t.set(B('one', { key: 'a', label: 'ENG-9 Pay 5 points', lane: 'todo' }, { key: 'b', label: '  Two   spaces  and <b>marks</b> ', lane: 'todo' }, { key: 'c', label: 'x'.repeat(130), lane: 'done' }, { key: 'd', label: 'Line one\nline two', lane: 'todo' }, { key: 'e', label: 'Émile’s “plan” – 40 h', lane: 'todo' }))
  await t.go(3)
  assert.equal(t.s.cards(t.slateId).length, 5)
  t.set(B('one'))
  await t.go()
  assert.deepEqual(t.s.cards(t.slateId), [], 'each still known as the recipe\'s own')
})
road('a full board, ten cards swapped each run', [B('one', ...range(24).map((n) => C(n)))], async (t) => {
  for (const k of [1, 2, 3]) {
    t.set(B('one', ...range(24, k * 10).map((n) => C(n))))
    await t.go()
  }
  return { on: { main: range(24, 30).map(words) } }
})
road('off and on over six runs', [B('one', C(1), C(2))], async (t) => {
  for (const k of range(6)) {
    t.set(B('one', C(2 + k), C(3 + k)))
    await t.go()
  }
  return { on: { main: [7, 8].map(words) }, off: { main: range(6, 1).map(words) } }
})
road('one recipe on each of two slates', [B('one', C(1), C(2))], async (t) => {
  t.set((repo) => [B('one', C(2), C(repo.endsWith('0') ? 3 : 4))])
  for (const id of t.s.ids) await t.go(1, id)
  assert.deepEqual(t.s.cards(await t.s.slateId(t.s.ids[1])).sort(), [2, 4].map(words))
  return { on: { main: [2, 3].map(words) } }
}, { recipes: 2 })

// ---- Boards from before 2.101.1

const change = (n) => ({ key: `pr${n}`, label: `Change ${n}`, lane: 'todo' })
const newest = (top) => range(24).map((n) => change(top - n))
/** As 2.101.0 left a board: no card has a row, and no run has gone over it since. */
async function forget(s) {
  await s.world.store.notes.deleteMany({ kind: 'card' })
  await s.world.store.notes.updateOne({ kind: 'board' }, { $unset: { cardsKept: '' } })
}
const kept = async (s) => (await s.world.store.notes.find({ kind: 'card', owner: 'recipe' }).toArray()).length

test('a full board that lost all its rows (24 cards, none known) wakes at its next run, and stays awake', async () => {
  const want = { top: 22 }
  const s = await recipeBoards({ boards: () => [{ key: 'changes', title: 'What changed', cards: newest(want.top) }] })
  const slateId = await s.slateId()
  for (const top of [23, 24]) {
    want.top = top
    await s.go()
  }
  assert.deepEqual([s.whole(slateId).revision, s.cards(slateId).length], [3, 24])
  await forget(s)
  want.top = 60 // (it stood still for 36 changes: not one of its cards is wanted any more)
  const [run] = await s.go()
  assert.deepEqual([run.state, s.cards(slateId).sort()], ['done', newest(60).map((c) => c.label).sort()])
  for (let n = 0; n < 5; n += 1) {
    want.top += 3
    await s.go()
    assert.deepEqual([s.cards(slateId).sort(), await kept(s)], [newest(want.top).map((c) => c.label).sort(), 24])
  }
})

test('the same board with people on it: their cards stay, also one they only moved or reworded, and the run says why cards wait', async () => {
  const want = { top: 24 }
  const s = await recipeBoards({ boards: () => [{ key: 'changes', title: 'What changed', cards: newest(want.top) }] })
  const slateId = await s.slateId()
  const at = (label) => s.board(slateId).cards.find((c) => c.label === label).id
  s.person(slateId, [{ kind: 'remove_card', card: { id: at('Change 1') } }, { kind: 'add_card', lane: 'To do', label: 'Ask Ana' }])
  s.person(slateId, [{ kind: 'move_card', card: { id: at('Change 2') }, lane: 'Done' }])
  s.person(slateId, [{ kind: 'rename_card', card: { id: at('Change 3') }, label: 'Change 3, by Bo' }])
  await forget(s)
  want.top = 60
  const [run] = await s.go()
  const cards = s.cards(slateId)
  for (const label of ['Ask Ana', 'Change 2', 'Change 3, by Bo']) assert.ok(cards.includes(label), label)
  assert.deepEqual(cards.filter((c) => newest(60).some((w) => w.label === c)).length, 21)
  assert.equal(run.state, 'partial', 'three changes are not on it')
  assert.match(run.run.log.find((l) => l.code === 'board_full').msg, /The What changed board is full: 3 new cards wait .*3 cards there are not this recipe's to take away/)
})

test('a board without rows whose log does not tell: what says the wanted words in the wanted column is taken over, the rest stays', async () => {
  const want = { cards: [change(1), change(2)] }
  const s = await recipeBoards({ boards: () => [{ key: 'changes', cards: want.cards }] })
  const slateId = await s.slateId()
  await forget(s)
  s.world.slates.events.splice(0)
  want.cards = [change(2), change(3)]
  await s.go()
  assert.deepEqual(s.cards(slateId), ['Change 1', 'Change 2', 'Change 3'])
  want.cards = [change(3)]
  await s.go()
  assert.deepEqual(s.cards(slateId), ['Change 1', 'Change 3'], 'taken over: the recipe\'s to take away again')
})

test('one card stood twice: the double goes, the other is the recipe\'s; and where a person took one of the two off, the other stays', async () => {
  for (const personTook of [false, true]) {
    const want = { cards: [change(1), change(2)] }
    const s = await recipeBoards({ boards: () => [{ key: 'changes', cards: want.cards }] })
    const slateId = await s.slateId()
    // as 2.101.0 left it: the recipe drew Change 1 a second time, and only the second has a row
    s.edit(slateId, [{ kind: 'add_card', lane: 'To do', label: 'Change 1' }])
    await s.world.store.notes.updateOne({ kind: 'card', key: 'card:pr1' }, { $set: { noteId: 'card-3' } })
    if (personTook) s.person(slateId, [{ kind: 'remove_card', card: { id: 'card-3' } }])
    await s.go()
    assert.deepEqual(s.cards(slateId).sort(), ['Change 1', 'Change 2'], `${personTook}`)
    want.cards = [change(2)]
    await s.go()
    assert.deepEqual(s.cards(slateId), ['Change 2'], `${personTook}`)
  }
})

test('a board somebody keeps changing is left to the next run, and the run says so', async () => {
  const want = { cards: [change(1)] }
  const s = await recipeBoards({ boards: () => [{ key: 'changes', title: 'What changed', cards: want.cards }] })
  const slateId = await s.slateId()
  want.cards = [change(2)]
  let n = 0
  s.hooks.before = () => s.person(slateId, [{ kind: 'add_card', lane: 'To do', label: `Mine ${n += 1}` }])
  const [run] = await s.go()
  assert.equal(run.state, 'partial')
  assert.match(run.run.log.find((l) => l.code === 'board_changing').msg, /What changed board kept changing/)
  assert.deepEqual(s.cards(slateId), ['Change 1', 'Mine 1', 'Mine 2', 'Mine 3'])
  s.hooks.before = null
  assert.equal((await s.go())[0].state, 'done')
  assert.deepEqual(s.cards(slateId).sort(), ['Change 2', 'Mine 1', 'Mine 2', 'Mine 3'])
})
