// The first drag somebody tries must work. Every board as it arrives (a library component's story, a start board, a roadmap made
// of a person's own list) is asked by its own rules: a card of the first column may go to the next one, and no column with a
// limit, and no square of a matrix, is full before anybody touched it. The limit itself keeps speaking: a column somebody fills says why it takes no more.
//   node --import ./scripts/one-engine.mjs --test scripts/first-drag.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { nestLegal } from 'slateboxjs/workshops/rules'
import 'slateboxjs/workshops/behaviour'
import { workshopCandidate, workshopRefusal } from 'slateboxjs/workshops/model'
import { catalog } from 'slateboxjs/catalog'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { boardFull } from '../web/app/server/methods/lane-chat.mjs'
import { firstWorkshop } from '../web/app/server/first-slate-board.mjs'
import { PLAN_KEYS, TEXT_PLAN_KEYS, firstSlatePlan, firstTextPlan } from '../web/app/imports/api/common/first-slate.mjs'
import { catalogSample } from '../web/app/imports/api/common/library.mjs'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import '../web/app/imports/api/common/board-chat.mjs'

// Two of the engine's own samples arrive with a full place; their first cards move all the same. They are told in the engine,
// not here: these two lines go in the change that takes the engine which leaves a place free (with example-reliable.test.mjs's).
const FULL_IN_THE_ENGINE = {
  'library sales-pipeline': ['Proposal holds 3 of 3: add or move no cards there'],
  'library impact-effort': ['Do now holds 3 of 3: score no more cards into it'],
}

const inLane = (board, lane) => board.cards.filter(card => card.laneId === lane.id)

/** Why the first move somebody would try is refused, or null when the board takes it. */
function firstMoveRefused(board) {
  const [first, next] = board.lanes
  // A tree: every card beside it has a card in the tree it may go under, or the tree itself.
  if (board.kind === 'nest') {
    const stuck = board.cards.filter(card => card.laneId !== first.id && !nestLegal(board, card.id).some(({ spot }) => spot.laneId === first.id))
    return stuck.length ? 'nothing takes ' + stuck.map(card => card.label).join(', ') : null
  }
  // A question with a tray: its first piece finds a place. Every other board: from the first column to the next.
  const tray = board.lanes.find(lane => lane.id === board.quiz?.tray) ?? (board.kind === 'axis' ? board.lanes.at(-1) : null)
  const from = tray ?? first, to = tray ? board.lanes.filter(lane => lane !== tray) : [next].filter(Boolean)
  const card = inLane(board, from)[0]
  if (!to.length || !card || to.some(lane => workshopCandidate(board, card.id, lane.id))) return null
  return `${card.label} to ${to[0].label}: ${workshopRefusal(board, card.id, to[0].id)}`
}

const starts = [
  ...PLAN_KEYS.map(key => { const [job, withId] = key.split('.'); return ['start ' + key, firstSlatePlan({ job, with: withId })] }),
  ...TEXT_PLAN_KEYS.map(key => ['words ' + key, firstTextPlan(key === 'onboard' ? 'Onboard a new hire' : 'Product roadmap')]),
  ['words a list', firstTextPlan('Kanban for: sign-in, exports, search')],
  ['words a roadmap of their own', firstTextPlan('Roadmap: Search, Billing, Dark mode, Mobile app, Sign-in, Audit log')],
].map(([name, plan]) => [name, firstWorkshop(plan, { today: '2026-11-23' })])
const boards = [
  // A page is filled by row and column, not from one column to the next.
  ...catalog.map(entry => ['library ' + entry.id, builtinContent({ id: entry.id }).workshop]).filter(([, board]) => board && board.kind !== 'grid'),
  ...starts,
]

test('the first card somebody drags finds room, on every board as it arrives', () => {
  assert.ok(boards.length > 45, String(boards.length))
  assert.deepEqual(boards.map(([name, board]) => [name, firstMoveRefused(board)]).filter(([, why]) => why), [])
})

test('no column and no square is full before anybody touched the board', () => {
  assert.deepEqual(Object.fromEntries(boards.map(([name, board]) => [name, boardFull(board)]).filter(([, full]) => full.length)), FULL_IN_THE_ENGINE)
})

test('a column somebody fills still says why it takes no more, on the canvas and in the chat', () => {
  let board = catalogSample('team-board', catalogSamples)
  const [one, two] = inLane(board, board.lanes[0])
  board = workshopCandidate(board, one.id, 'doing')
  assert.ok(board)
  assert.deepEqual(boardFull(board), ['Doing holds 3 of 3: add or move no cards there'])
  assert.equal(workshopCandidate(board, two.id, 'doing'), null)
  assert.match(workshopRefusal(board, two.id, 'doing'), /^Doing holds 3\. It has 3\./)
  // The card's name holds an "in" of its own: the question is about the card, not about "euros".
  assert.equal(two.label, 'Add prices in euros')
  const asked = proposeLaneReply(board, `Why can’t I move ${two.label} to Doing?`, null, null)
  assert.match(asked.reply, /^Doing holds 3\. It has 3\. That rule came with the board\./)
  const told = proposeLaneReply(board, `Move ${two.label} to Doing`, null, null)
  assert.match(told.reply, /can’t move to “Doing” by this board’s rules\. Doing holds 3\. It has 3\. Move it anyway\?$/)
})
