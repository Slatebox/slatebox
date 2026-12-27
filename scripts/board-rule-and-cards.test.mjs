// One request that changes a rule of a board and its cards ("let Doing hold three and move Search there"): until 2026-12-27
// its Keep was refused with "Change the rules on their own, then move cards." The rules are made first, the cards are judged
// by them, in one save and one undo; nothing is saved when either half is refused, and the reply says which.
//   node --import ./scripts/one-engine.mjs --test scripts/board-rule-and-cards.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { launchPlanSample } from 'slateboxjs/workshops/rules'
import { catalogPreset } from 'slateboxjs/catalog'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { rebaseBoardStep } from '../web/app/imports/api/common/board-undo.mjs'
import { recordedUndo, replaceWorkshop } from '../web/app/server/methods/workshop-replace.mjs'

const team = () => validateWorkshop({ ...catalogPreset('team-board'), cards: [
  { id: 'billing', label: 'Billing', laneId: 'todo' }, { id: 'search', label: 'Search', laneId: 'todo' },
  ...['one', 'two', 'three'].map((id) => ({ id, label: `Card ${id}`, laneId: 'doing' })),
] })
const plan = () => validateWorkshop(launchPlanSample('2026-11-21'))
/** What a request of several parts makes in the page: each part on the board the one before it left. */
const asked = (board, parts) => parts.reduce((now, part) => {
  if (typeof part === 'string') return proposeLaneReply(now, part, null, { by: 'Tim' }).workshop
  const made = applyWorkshopEdits(now, [part], { actor: { by: 'Tim', via: 'chat' } })
  assert.ok(made.workshop, made.refused?.reason)
  return made.workshop
}, board)
const save = (stored, next, more = {}) => replaceWorkshop(stored, next, { revision: 4, current: 4, userId: 'tim', actor: { by: 'Tim' }, ...more })
const laneOf = (board, id) => board.cards.find((card) => card.id === id)?.laneId
const limit = (board, lane) => board.behaviour.rules.find((rule) => rule.kind === 'capacity' && rule.where === lane)?.max

test('a rule and a move, a rule and a new card, a new column with its limit and a move into it, an unlock and a move', () => {
  const board = team()
  const four = save(board, asked(board, ['Doing holds 4', 'Move Search to Doing']))
  assert.ok(four.workshop, four.refused?.reason)
  assert.deepEqual([limit(four.workshop, 'doing'), laneOf(four.workshop, 'search')], [4, 'doing'])
  assert.equal(four.workshop.behaviour.rules.find((rule) => rule.where === 'doing').set.by, 'Tim')

  const card = save(board, asked(board, ['Review holds 2', { kind: 'add_card', lane: { id: 'todo' }, label: 'Invoices' }]))
  assert.ok(card.workshop, card.refused?.reason)
  assert.equal(limit(card.workshop, 'review'), 2)
  assert.ok(card.workshop.cards.some((one) => one.label === 'Invoices' && one.laneId === 'todo'))

  // (a board with room for one more column)
  const three = validateWorkshop({ ...board, lanes: board.lanes.slice(0, 3), behaviour: { version: 1, rev: 1, rules: board.behaviour.rules.filter((rule) => rule.kind === 'capacity' && rule.where === 'doing') } })
  const withColumn = asked(three, [{ kind: 'add_lane', label: 'Testing' }])
  const testing = withColumn.lanes.at(-1).id
  const column = save(three, asked(withColumn, [{ kind: 'add_rule', rule: { kind: 'capacity', where: { id: testing }, max: 1 } }, { kind: 'move_card', card: { id: 'search' }, lane: { id: testing } }]))
  assert.ok(column.workshop, column.refused?.reason)
  assert.deepEqual([column.workshop.lanes.at(-1).label, limit(column.workshop, testing), laneOf(column.workshop, 'search')], ['Testing', 1, testing])

  const locked = asked(plan(), ['Lock QA, the agency booked it'])
  const start = locked.cards.find((one) => one.id === 'design')
  const unlocked = asked(locked, ['Unlock QA', 'Start Design 1 day later']) // (which takes QA along)
  const freed = save(locked, unlocked)
  assert.ok(freed.workshop, freed.refused?.reason)
  assert.equal(freed.workshop.behaviour.rules.some((rule) => rule.kind === 'locked'), false)
  assert.notDeepEqual(freed.workshop.cards.find((one) => one.id === start.id), start)
})

test('a board whose cards lie under each other, as before: the limit and the card, how piles are sorted and a card', () => {
  const board = validateWorkshop(catalogSamples['impact-effort']())
  const kept = save(board, asked(board, ['Do now holds 4', 'Move AI summaries to Do now']))
  assert.ok(kept.workshop, kept.refused?.reason)
  const evidence = validateWorkshop(catalogSamples['sort-evidence']())
  const sorted = save(evidence, asked(evidence, ['Weight by ARR', 'Move Invite flow is confusing to Unsorted']))
  assert.ok(sorted.workshop, sorted.refused?.reason)
  assert.equal(sorted.workshop.behaviour.rules.find((rule) => rule.kind === 'rank').by, 'arr')
  assert.equal(laneOf(sorted.workshop, 'invites'), 'unsorted')
})

test('the cards are judged by the new rules; nothing is saved when either half is refused, and it says which', () => {
  const board = team(), forged = structuredClone(asked(board, ['Doing holds 4']))
  // the limit raised to four, two cards sent there: five
  for (const id of ['billing', 'search']) forged.cards.find((one) => one.id === id).laneId = 'doing'
  assert.match(save(board, forged).refused.reason, /^The rules are fine, the rest is not: Doing holds 4\. It has 3\. Nothing was saved\.$/)
  // a new rule that the same request breaks
  const strict = structuredClone(asked(board, ['Review holds 1']))
  for (const id of ['one', 'two']) strict.cards.find((one) => one.id === id).laneId = 'review'
  assert.match(save(board, strict).refused.reason, /^The rules are fine, the rest is not: Review holds 1\./)
  // a rule nobody can make, with a move that is fine by itself
  const wrong = structuredClone(board)
  wrong.cards.find((one) => one.id === 'three').laneId = 'review'
  wrong.behaviour = { ...wrong.behaviour, rev: 9, rules: [...wrong.behaviour.rules, { ...wrong.behaviour.rules.find((rule) => rule.where === 'doing'), id: 'rule-99' }] }
  const refused = save(board, wrong).refused.reason
  assert.match(refused, /^The rules could not be changed: .+ Nothing was saved\.$/)
  // one half alone is refused in its own words
  const alone = structuredClone(board)
  alone.cards.find((one) => one.id === 'search').laneId = 'doing'
  assert.equal(save(board, alone).refused.reason, 'Doing holds 3. It has 3.')
})

test('one undo takes back both, also after another change, and one redo makes both again', () => {
  const board = team(), next = save(board, asked(board, ['Doing holds 4', 'Move Search to Doing'])).workshop
  const undo = recordedUndo(board, 5, 'tim')
  const back = save(next, board, { undo, revision: 5, current: 5 })
  assert.equal(back.undone, true)
  assert.deepEqual([limit(back.workshop, 'doing'), laneOf(back.workshop, 'search')], [3, 'todo'])
  // Billing renamed since: the step is made back on the board as it stands
  const renamed = { ...next, cards: next.cards.map((one) => (one.id === 'billing' ? { ...one, label: 'Invoicing' } : one)) }
  const { board: rebased } = rebaseBoardStep({ from: next, to: board, current: renamed })
  const later = save(renamed, { ...rebased, behaviour: { ...rebased.behaviour, rev: 9 } }, { undoing: true })
  assert.ok(later.workshop, later.refused?.reason)
  assert.deepEqual([limit(later.workshop, 'doing'), laneOf(later.workshop, 'search'), later.workshop.cards.find((one) => one.id === 'billing').label], [3, 'todo', 'Invoicing'])
  const { board: again } = rebaseBoardStep({ from: board, to: next, current: later.workshop })
  const redone = save(later.workshop, { ...again, behaviour: { ...again.behaviour, rev: 19 } }, { undoing: true })
  assert.deepEqual([limit(redone.workshop, 'doing'), laneOf(redone.workshop, 'search')], [4, 'doing'])
})

test('an unlock and a move in one are taken back in one, after another change too', () => {
  const locked = asked(plan(), ['Lock QA, the agency booked it']), next = save(locked, asked(locked, ['Unlock QA', 'Start Design 1 day later'])).workshop
  const renamed = { ...next, cards: next.cards.map((one) => (one.id === 'copy' ? { ...one, label: 'Words' } : one)) }
  const { board: rebased } = rebaseBoardStep({ from: next, to: locked, current: renamed })
  const back = save(renamed, { ...rebased, behaviour: { ...rebased.behaviour, rev: 19 } }, { undoing: true })
  assert.ok(back.workshop, back.refused?.reason)
  assert.equal(back.workshop.behaviour.rules.some((rule) => rule.kind === 'locked'), true)
  assert.deepEqual(back.workshop.cards.find((one) => one.id === 'design'), locked.cards.find((one) => one.id === 'design'))
  assert.equal(back.workshop.cards.find((one) => one.id === 'copy').label, 'Words')
})
