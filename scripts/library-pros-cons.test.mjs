// Pros and cons as a smart component (owner 2026-12-02 on /library: "pro con seems like it should be a smart
// component?"). The library's Pro/Con Analysis slate is retired (library-migrate.test.mjs); the built-in Pros and cons
// component carries what it had, as behaviour data: Pros, Cons, Criteria and Costs, Pros weighed against Cons (each card
// 1 to 5, none counts 1), and a lean the board says. The chat reshapes it in plain words; exec and agents send the same
// edits (workshop_edits: set_card_points, set_weighing); "Add pros and cons for <topic>" names it after the topic.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyWorkshopEdits, describeWorkshopEdits, validateWorkshop, workshopCardText, workshopLaneCaption, workshopLean } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { catalogAddRequest, catalogPreset } from 'slateboxjs/catalog'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { boardMoves, catalogSample, listedEntries, searchEntries } from '../web/app/imports/api/common/library.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { previewOf } from '../web/app/server/library/core.mjs'
import { readWorkshop } from '../web/app/server/workshop-read.mjs'

const sample = () => catalogSample('pros-cons')
const say = (board, message) => proposeLaneReply(board, message, null)
const lean = (board) => workshopLean(validateWorkshop(board)).words

test('listed under Decide as a smart component, found by the words people use for a pro/con analysis', () => {
  const entry = listedEntries().find((item) => item.id === 'pros-cons')
  assert.equal(entry.group, 'decide')
  assert.equal(entry.name, 'Pros and cons')
  assert.equal(entry.line, 'Weigh one decision: pros against cons, with criteria and costs')
  for (const words of ['pro con analysis', 'pro/con', 'weigh a decision', 'weighted pros and cons', 'criteria costs']) {
    assert.equal(searchEntries(words)[0]?.id, 'pros-cons', words)
  }
  // One pros and cons in the library: no second, plain-slate copy of it.
  assert.equal(listedEntries().filter((item) => /\bpros?\W*(?:and\W*)?cons?\b/i.test(item.name)).length, 1)
})

test('its picture is the board itself: four columns, example points with weights, and the lean', () => {
  const content = builtinContent({ id: 'pros-cons' })
  assert.equal(content.kind, 'component')
  const board = content.workshop
  assert.deepEqual(board.lanes.map((lane) => lane.label), ['Pros', 'Cons', 'Criteria', 'Costs'])
  assert.deepEqual(board.weigh, { for: 'pros', against: 'cons' })
  assert.deepEqual(board.cards.map((card) => [card.laneId, card.label, card.points ?? null]), [
    ['pros', 'Faster to launch', 3], ['pros', 'The team knows it', null], ['cons', 'Locks us to one vendor', 2],
    ['criteria', 'Support within a day', null], ['costs', 'Licenses for 12 people', null],
  ])
  assert.equal(lean(board), 'Leans Pros, 4 to 2')
  assert.equal(workshopLaneCaption(board, 'pros'), '+4')
  assert.equal(workshopLaneCaption(board, 'cons'), '−2')
  assert.equal(workshopCardText(board, board.cards[0]), 'Faster to launch\nweight 3')
  assert.deepEqual(previewOf(content), { kind: 'component', boardKind: 'lanes', notes: 5, plays: true })
  // No all-caps placeholder in anything it seeds (AGENTS.md prompt-content hygiene).
  assert.doesNotMatch(JSON.stringify(board), /\b[A-Z]{4,}(?:\s+[A-Z]{2,})+\b/)
})

test('add item and weights in plain words: the lean and score follow', () => {
  let board = say(sample(), 'Add a card called Easier hiring to Pros').workshop
  assert.equal(lean(board), 'Leans Pros, 5 to 2')
  const steps = [
    ['Weigh Locks us to one vendor 5', '“Locks us to one vendor” now weighs 5.', 'Even, 5 to 5'],
    ['Give Faster to launch a weight of 4', '“Faster to launch” now weighs 4.', 'Leans Pros, 6 to 5'],
    ['Set the weight of Easier hiring to 2', '“Easier hiring” now weighs 2.', 'Leans Pros, 7 to 5'],
    ['The team knows it weighs 1', '“The team knows it” now weighs 1.', 'Leans Pros, 7 to 5'],
  ]
  for (const [message, reply, words] of steps) {
    const made = say(board, message)
    assert.equal(made.kept, reply, message)
    board = made.workshop
    assert.equal(lean(board), words, message)
  }
  assert.equal(workshopLean(board).score, 2)
  assert.throws(() => say(board, 'Weigh Faster to launch 9'), /A card weighs from 1 to 5\./)
})

test('chat reshapes it: other columns, a new column, weighing other columns, stopping', () => {
  const renamed = say(sample(), 'Rename Pros to Upsides').workshop
  assert.equal(lean(renamed), 'Leans Upsides, 4 to 2')
  const more = say(renamed, 'Add a column called Risks').workshop
  assert.deepEqual(more.lanes.map((lane) => lane.label), ['Upsides', 'Cons', 'Criteria', 'Costs', 'Risks'])
  assert.deepEqual(more.weigh, { for: 'pros', against: 'cons' })
  const other = say(more, 'Weigh Criteria against Risks')
  assert.equal(other.kept, 'Weighing “Criteria” against “Risks”: each card counts its weight (1 if it has none).')
  assert.equal(lean(other.workshop), 'Leans Criteria, 1 to 0')
  const off = say(sample(), 'Stop weighing').workshop
  assert.equal(off.weigh, undefined)
  assert.equal(off.cards.some((card) => card.points !== undefined), false)
  assert.throws(() => say(off, 'Weigh Faster to launch 3'), /Weigh one column against another first, for example “Weigh Pros against Cons”/)
  // A column the board weighs, once empty and removed, takes the weighing with it.
  const emptied = say(say(sample(), 'Remove Locks us to one vendor').workshop, 'Remove the column Cons').workshop
  assert.equal(emptied.weigh, undefined)
})

test('the board offers its moves with phrases that work on it, the weight first', () => {
  const moves = boardMoves(sample())
  assert.deepEqual(moves.slice(0, 2).map((move) => move.words), ['Weigh a point', 'Weigh other columns'])
  for (const { text } of moves.slice(0, 2)) assert.ok(say(sample(), text).workshop, text)
})

test('an agent fills it from a topic with the same edits exec takes (workshop_edits)', () => {
  assert.deepEqual(catalogAddRequest('Add pros and cons for moving to a four-day week'), { id: 'pros-cons', topic: 'moving to a four-day week' })
  const empty = validateWorkshop(catalogPreset('pros-cons', 'moving to a four-day week'))
  assert.equal(empty.title, 'Pros and cons: moving to a four-day week')
  const accepted = new Map(describeWorkshopEdits(empty).map((item) => [item.kind, item.accepted]))
  assert.deepEqual([accepted.get('add_card'), accepted.get('set_card_points'), accepted.get('set_weighing')], [true, true, true])
  const result = applyWorkshopEdits(empty, [
    { kind: 'add_card', lane: 'Pros', label: 'Happier, more focused team' }, { kind: 'add_card', lane: 'Pros', label: 'Easier hiring' },
    { kind: 'add_card', lane: 'Cons', label: 'Slower support on Fridays' }, { kind: 'add_card', lane: 'Criteria', label: 'Response time under a day' },
    { kind: 'add_card', lane: 'Costs', label: 'Cover for support' },
    { kind: 'set_card_points', card: 'Happier, more focused team', points: 4 }, { kind: 'set_card_points', card: 'Slower support on Fridays', points: 3 },
  ])
  assert.ok(!('refused' in result), result.refused?.reason)
  assert.equal(workshopLean(result.workshop).words, 'Leans Pros, 5 to 3')
  assert.deepEqual(result.report.edits.slice(-1).map((edit) => edit.said), ['“Slower support on Fridays” now weighs 3.'])
})

test('an agent reads what a person sees: the lean and each card\'s weight (slates.get, a refused write)', () => {
  const read = readWorkshop(validateWorkshop(sample()), { creative: { revision: 3 } })
  assert.deepEqual(read.weigh, { for: 'pros', against: 'cons', forWeight: 4, againstWeight: 2, leans: 'for', score: 2, words: 'Leans Pros, 4 to 2' })
  assert.deepEqual(read.cards.map((card) => [card.label, card.weight]), [['Faster to launch', 3], ['The team knows it', 1],
    ['Locks us to one vendor', 2], ['Support within a day', 1], ['Licenses for 12 people', 1]])
  assert.deepEqual(read.lanes.slice(0, 2).map((lane) => lane.caption), ['+4', '−2'])
  // A board that does not weigh says nothing of weights.
  const plain = readWorkshop(validateWorkshop(say(sample(), 'Stop weighing').workshop), { creative: { revision: 4 } })
  assert.equal('weigh' in plain, false)
  assert.equal(plain.cards.some((card) => 'weight' in card), false)
})
