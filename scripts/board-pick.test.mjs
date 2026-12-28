// Which board a chat message is about on a slate of many boards (boards S4a, plan §2.4): the board in
// focus, the board of the selection, a board the message names, the only board; otherwise the chat asks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import '../web/app/imports/api/common/drawings.mjs'
import { boardInMessage, boardNames, forTheSlate, pickBoard, whichBoard } from '../web/app/imports/api/common/board-pick.mjs'

// Drawings are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = '1'

const board = (boardId, title, extra = {}) => ({ boardId, model: { title, lanes: [{ id: 'a', label: 'A' }] }, focus: null, selection: null, preview: null, ...extra })
const retro = board('main', 'Retro')
const sprint = board('b2', 'Sprint board')
const launch = board('b3', 'Launch plan: Q3 launch')

test('a board is called by its title, or the part before a colon', () => {
  assert.deepEqual(boardNames(launch.model), ['launch plan q3 launch', 'launch plan'])
  assert.deepEqual(boardNames(retro.model), ['retro'])
})

test('1. the board in focus takes the message, whatever it names', () => {
  const focused = { ...sprint, focus: 'b2' }
  assert.equal(pickBoard([retro, focused], 'on the Retro board, add a column called Blocked').board, focused)
})

test('2. then the board of the card or lane selected on it', () => {
  const selected = { ...retro, selection: { kind: 'lane', id: 'a' } }
  assert.equal(pickBoard([selected, sprint], 'add a column called Blocked').board, selected)
  // A preview waiting on a board keeps the chat on it until Keep or Discard.
  const waiting = { ...sprint, preview: { workshop: {} } }
  assert.equal(pickBoard([selected, waiting], 'add a column called Blocked').board, waiting)
})

test('3. then a board the message names, at its start or end, and the naming is taken off', () => {
  assert.deepEqual(pickBoard([retro, sprint], 'On the Sprint board, add a column called Blocked'), { board: sprint, message: 'add a column called Blocked' })
  assert.deepEqual(pickBoard([retro, sprint], 'add a column called Blocked on the retro'), { board: retro, message: 'add a column called Blocked' })
  assert.deepEqual(pickBoard([retro, sprint, launch], 'in launch plan: move go-live to 23 Dec'), { board: launch, message: 'move go-live to 23 Dec' })
  // A name in the middle of a sentence is a card's words, not the board's.
  assert.equal(boardInMessage([retro, sprint], 'add a card called Sprint retro notes'), null)
})

test('4. the only board takes every message; 5. otherwise the chat asks which, one chip per board', () => {
  assert.equal(pickBoard([retro], 'add a column called Blocked').board, retro)
  const asked = pickBoard([retro, sprint], 'add a column called Blocked')
  assert.deepEqual(asked.ask, [retro, sprint])
  assert.equal(whichBoard(asked.ask), 'Which board, Retro or Sprint board?')
  assert.equal(whichBoard([retro, sprint, launch]), 'Which board, Retro, Sprint board or Launch plan: Q3 launch?')
  // The board picked from the chips takes the message as it was typed.
  assert.deepEqual(pickBoard([retro, sprint], 'add a column called Blocked', sprint), { board: sprint, message: 'add a column called Blocked' })
})

test('a message for the slate itself (notes, a drawing, a question) goes to the slate: no "Which board?"', () => {
  const launchPlan = board('main', 'Launch plan'), path = board('b2', 'Decision path')
  for (const said of ['add 3 notes about risks', 'Can you add a few sticky notes on hiring?', 'add two notes', 'add notes: Budget, Venue and Catering',
    'draw a flowchart of our onboarding', 'Idea -> Draft -> Ship', 'what should we focus on this quarter?']) {
    assert.deepEqual(pickBoard([launchPlan, path], said), { slate: true, message: said }, said)
  }
  // A change to a board still asks which; so does a question or notes put into what a board holds.
  for (const said of ['add a column called Blocked', 'add a note called Blocked to the Todo lane', 'how many cards are in Doing?', 'what can this board do?']) {
    assert.deepEqual(pickBoard([launchPlan, path], said).ask, [launchPlan, path], said)
  }
  // Only a plain drawing request can be the slate's: a new board, an interactive route or a library entry is read elsewhere.
  assert.equal(forTheSlate('add 3 notes about risks', 'play'), false)
  // A board in focus, selected or named still takes notes asked for there (its own chat sends them to the slate).
  assert.equal(pickBoard([{ ...launchPlan, focus: 'main' }, path], 'add 3 notes about risks').board.boardId, 'main')
  // The chat passes how the slate's conversation reads the message.
  const chat = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(chat, /pickBoard\(boards, said, chosen, nativeRequestKind\(said\)\)/)
  // Restated (chat that flows, 2026-12-26): how it is asked for is one function, which a waiting preview has its own ways in.
  assert.match(chat, /: onSlate \? drawOnSlate\(text\) : propose\(text, target\)\)/)
  assert.match(chat, /await ask\(onSlate \? said : message\)/)
})

test('plain notes asked for with several boards on the slate go beside them, however it is said', () => {
  const budget = board('main', 'Next year’s budget'), went = { ...retro, boardId: 'b2', model: { title: 'Retro', lanes: [{ id: 'w', label: 'Went well' }], cards: [{ id: 'c', label: 'Pairing' }] } }
  const slate = [budget, went, launch]
  for (const said of ['add a few plain notes', 'add some plain notes', 'just add plain notes', 'please add several plain notes here', 'add a few plain notes, not cards',
    'add a few plain notes next to the board', 'add a few plain notes outside the boards', 'add three sticky notes with ideas for the offsite',
    'add a couple more regular notes under the budget with two ideas for saving money']) {
    assert.deepEqual(pickBoard(slate, said), { slate: true, message: said }, said)
    // A card selected on one of them changes nothing: these are not cards.
    if (!/here$/.test(said)) assert.deepEqual(pickBoard([budget, { ...went, selection: { kind: 'card', id: 'c' } }], said), { slate: true, message: said }, said)
  }
  // Said without a verb of adding, or with another one.
  for (const said of ['I need a few plain notes', 'some plain notes please', 'a few plain notes', 'throw in some sticky notes', 'we need three more notes']) assert.deepEqual(pickBoard(slate, said), { slate: true, message: said }, said)
  // A board called by a part of its title is that board; a card or lane by its name, called so, is its board's.
  for (const [said, on] of [['add a note to Retro: buy milk', went], ['add a few notes to the budget', budget], ['add two notes on the launch plan', launch], ['add a note on the Pairing card', went]]) assert.equal(pickBoard(slate, said).board, on, said)
  // A part of no title, or of what a note is about, is not.
  for (const said of ['add a few notes to the slate', 'add three notes on saving money for the budget']) assert.deepEqual(pickBoard(slate, said), { slate: true, message: said }, said)
  // Notes on a subject are about it, also when a lane has that name; on the lane, they are its board's.
  const fair = { ...retro, boardId: 'b5', model: { title: 'Fair', lanes: [{ id: 'e', label: 'Events' }], cards: [] } }
  for (const said of ['add notes on events', 'add a few notes on events']) assert.deepEqual(pickBoard([...slate, fair], said), { slate: true, message: said }, said)
  for (const said of ['add two notes on the Events lane', 'add a note on “Events”', 'add notes to events']) assert.equal(pickBoard([...slate, fair], said).board, fair, said)
  // A column of notes is a change to a board.
  for (const said of ['create a notes column', 'add a sticky notes lane']) assert.ok(pickBoard(slate, said).ask, said)
  // Put into a lane or under a card, they are that board's; so are notes for "here" with its lane selected, and all that is said of a board in focus.
  for (const said of ['add three notes to Went well', 'add a note called Thanks to Went well', 'add two notes under “Pairing” about reviews']) assert.equal(pickBoard(slate, said).board, went, said)
  const selected = { ...went, selection: { kind: 'lane', id: 'w' } }
  assert.equal(pickBoard([budget, selected], 'add two notes here').board, selected)
  assert.equal(pickBoard([budget, { ...went, focus: 'b2' }], 'add some plain notes').board.boardId, 'b2')
  // Two boards with that lane: the chat asks between those two.
  const other = { ...went, boardId: 'b4', model: { ...went.model, title: 'Last retro' } }
  assert.deepEqual(pickBoard([...slate, other], 'add three notes to Went well').ask, [went, other])
  // Notes put into what every board holds, and notes already there, still ask.
  for (const said of ['add plain notes to the Doing column', 'turn the notes into cards', 'move the notes to Went well']) assert.ok(pickBoard(slate, said).ask, said)
})

test('the board chat adds a library entry beside the boards, and says "Add on a new slate" only at 8 boards', () => {
  const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  const chat = app('imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(chat, /pickBoard\(boards, said, chosen, nativeRequestKind\(said\)\)/)
  assert.match(chat, /Add it beside this board/)
  assert.doesNotMatch(chat, /This slate has a board already/)
  const view = app('imports/ui/components/library/LibraryView.jsx')
  assert.match(view, /full \? 'Add on a new slate' : 'Add'/)
  assert.match(view, /hasBoard \? 'Add beside the board'/)
  assert.doesNotMatch(view, /This slate already has a board/)
})

test('a picture goes to the slate, beside one board as beside two, unless its words name something on a board', () => {
  const withFox = { ...sprint, model: { title: 'Sprint board', lanes: [{ id: 'todo', label: 'To do' }], cards: [{ id: 'c', label: 'Fox', laneId: 'todo' }] } }
  const focused = { ...retro, focus: 'main' }
  for (const boards of [[retro], [focused], [retro, sprint], [focused, sprint], [{ ...retro, selection: { kind: 'lane', id: 'a' } }, launch]])
    for (const ask of ['draw a fox', 'draw a quokka', 'illustrate a tree', 'make an illustration of a whale', 'can you draw me a red bicycle?'])
      assert.deepEqual(pickBoard(boards, ask), { slate: true, message: ask }, ask)
  // its card, its title, its lane: that board reads the words first, on one board or two
  for (const boards of [[withFox], [retro, withFox], [focused, withFox]]) assert.equal(pickBoard(boards, 'draw a fox').board, withFox)
  assert.deepEqual(pickBoard([retro, withFox], 'draw an owl'), { slate: true, message: 'draw an owl' })
  assert.equal(pickBoard([{ ...retro, model: { ...retro.model, title: 'Lighthouse' } }], 'draw a lighthouse at night').board.model.title, 'Lighthouse')
  assert.equal(pickBoard([withFox], 'add a picture of a cat to this board').board, withFox)
  assert.equal(pickBoard([retro, sprint], 'on the Sprint board, draw a fox').board, sprint)
  // only the whole name counts: a card about a fox is not called Fox
  const about = { ...withFox, model: { ...withFox.model, cards: [{ id: 'c', label: 'Buy a fox costume', laneId: 'todo' }] } }
  assert.deepEqual(pickBoard([about], 'draw a fox'), { slate: true, message: 'draw a fox' })
  // what is not a picture still goes where it did
  for (const ask of ['draw a line from Fox to Owl', 'add a card called Fox', 'draw a conclusion']) assert.equal(pickBoard([withFox], ask).board, withFox, ask)
  assert.equal(pickBoard([retro], 'draw a fox', retro).board, retro, 'a board the person picked is theirs')
})
