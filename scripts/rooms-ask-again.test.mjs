// Join by phone, the same question asked again in one room (2026-12-28): before, the same askId opened the old round with its
// old answers. Now each time is a round of its own. The first round's answers stay as they are, every phone answers afresh, and
// the reveal draws the last two rounds side by side in the question's own results box.
// Run: node --import ./scripts/one-engine.mjs --test scripts/rooms-ask-again.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HOST, SHARE, roomWithSeats, roomsWorld } from './rooms-test-world.mjs'
import { askNoteIds, isAnswersNote, pollPart, resultsPlan, resultsPrefix, roomDrawingKey } from '../web/app/imports/api/common/rooms/layout.mjs'
import { buildRoomView } from '../web/app/imports/api/common/rooms/view.mjs'
import { answerArrived, askedBefore, isAskOf, liveCount, opensOnArrival } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'
import { screenModel } from '../web/app/private/rooms/phone-logic.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const HALF = { kind: 'poll', publicPart: { question: 'What is 1/2 + 1/3?', options: ['2/5', '5/6', '1/6'] } }
const LOST = 0, RIGHT = 1

async function asked(kind = HALF, count = 8, settings = {}) {
  const w = roomsWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 1, ...kind })
  const room = await roomWithSeats(w, count, settings)
  const open = (more = {}) => w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId, ...more })
  const answers = async (activityId, choices) => { for (const [i, c] of choices.entries()) await w.rooms.respond(room.roomId, room.tokens[i], { activityId, response: kind.kind === 'rating' ? { value: c } : { choices: [c] } }) }
  const stored = () => w.rooms.hostRoom(room.roomId, HOST)
  const onPhone = async (i) => {
    const doc = await w.rooms.viewState(room.roomId)
    const view = buildRoomView({ room: doc.room, activity: doc.activity, tally: doc.tally })
    const me = await w.rooms.me(room.roomId, room.tokens[i])
    return { view, mine: me.answer?.activityId === view.activity.id ? me.answer.response : null }
  }
  const text = (part) => w.nodeText(resultsPrefix(ask.askId) + part)
  const box = (id) => { const o = w.current().nodes.find((n) => n.options.id === id).options; return { x: o.xPos, y: o.yPos, width: o.width, height: o.height } }
  return { w, ask, room, open, answers, stored, onPhone, text, box, reveal: () => w.run('rooms.reveal', { roomId: room.roomId }) }
}
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('asked again after its answers closed: every phone answers afresh, and the first answers are untouched', async () => {
  const c = await asked()
  const first = (await c.open()).activity
  assert.equal(first.id, c.ask.askId)
  await c.answers(first.id, [LOST, LOST, LOST, LOST, LOST, RIGHT, RIGHT, RIGHT])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  const kept = JSON.stringify(await c.w.collections.responses.find({ activityId: first.id }).toArray())

  const second = (await c.open()).activity
  assert.notEqual(second.id, first.id, 'a round of its own')
  assert.deepEqual([second.status, second.kind, second.publicPart, second.stepIndex], ['open', first.kind, first.publicPart, first.stepIndex])
  assert.equal((await c.w.run('rooms.results', { roomId: c.room.roomId })).results.responders, 0)
  for (const i of [0, 7]) {
    const { view, mine } = await c.onPhone(i)
    assert.equal(mine, null, 'nothing is picked on the phone')
    const shown = screenModel({ view, mine })
    assert.equal(shown.screen, 'answer')
    assert.equal(shown.input.options.some((o) => o.picked), false)
    assert.match(shown.caption, /Asked again/)
  }
  await assert.rejects(c.w.rooms.respond(c.room.roomId, c.room.tokens[0], { activityId: first.id, response: { choices: [RIGHT] } }), { status: 409 })
  await c.answers(second.id, [RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, LOST])
  const now = await c.w.collections.responses.find({ activityId: first.id }).toArray()
  assert.equal(now.length, 8)
  assert.equal(JSON.stringify(now), kept)
})

test('after the reveal both rounds stand side by side in the question\'s own box', async () => {
  const c = await asked()
  await c.answers((await c.open()).activity.id, [LOST, LOST, LOST, LOST, LOST, RIGHT, RIGHT, RIGHT])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.answers((await c.open()).activity.id, [RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, LOST])
  const out = await c.reveal()
  assert.equal(out.drawn, true)
  assert.equal(out.results.rows[RIGHT].count, 7, 'the answer is the round just asked')
  assert.deepEqual([c.text('h1'), c.text('h'), c.text('c11'), c.text('c1'), c.text('l1')], ['First', 'Now', '3 of 8', '7 of 8', '5/6'])
  const area = c.box(c.ask.noteIds.results), all = out.noteIds.map((id) => [id, c.box(id)])
  for (const [id, b] of all) assert.ok(inside(b, area), `${id} ${JSON.stringify(b)} is in the box ${JSON.stringify(area)}`)
  for (const [i, [a, one]] of all.entries()) for (const [b, two] of all.slice(i + 1)) assert.ok(!overlap(one, two), `${a} and ${b}`)
  assert.ok(c.box(resultsPrefix(c.ask.askId) + 'c11').x < c.box(resultsPrefix(c.ask.askId) + 'b1').x, 'the first round on the left')
  assert.equal(c.w.nodeText(c.ask.noteIds.results) || '', '', 'the box no longer says that results come')
  assert.ok(c.w.deck.viewpoints[1].nodeIds.includes(`${resultsPrefix(c.ask.askId)}h1`), 'the step shows it')
  // revealing twice is one reveal
  assert.equal((await c.reveal()).drawn, false)
  assert.equal(new Set(c.w.nodeIds()).size, c.w.nodeIds().length)
})

test('a round revealed at once, then asked again: the box holds the first until the second is revealed', async () => {
  const c = await asked()
  await c.answers((await c.open()).activity.id, [LOST, RIGHT])
  await c.reveal()
  assert.equal(c.text('c1'), '1 (50%)')
  const second = (await c.open()).activity
  assert.equal(second.status, 'open')
  assert.equal(c.text('c1'), '1 (50%)')
  await c.answers(second.id, [RIGHT, RIGHT])
  await c.reveal()
  assert.deepEqual([c.text('c11'), c.text('c1')], ['1 of 2', '2 of 2'])
})

test('a third round pushes the first out of the picture, not out of the record', async () => {
  const c = await asked()
  const ids = []
  for (const choices of [[LOST, LOST, LOST], [LOST, LOST, RIGHT], [RIGHT, RIGHT, RIGHT]]) {
    ids.push((await c.open()).activity.id)
    await c.answers(ids.at(-1), choices)
    await c.reveal()
  }
  assert.equal(new Set(ids).size, 3)
  assert.deepEqual([c.text('h1'), c.text('h'), c.text('c11'), c.text('c1')], ['Before', 'Now', '1 of 3', '3 of 3'])
  for (const id of ids) {
    assert.equal((await c.w.collections.responses.find({ activityId: id }).toArray()).length, 3)
    assert.equal((await c.w.collections.tallies.find({ activityId: id }).toArray())[0].counts.responders, 3)
  }
})

test('the same open question is one round however often it is opened; one nobody answered is not a round to compare', async () => {
  const c = await asked()
  const first = (await c.open()).activity.id
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  assert.equal((await c.open()).activity.id, first, 'no answer yet: the same round')
  await c.answers(first, [LOST])
  assert.equal((await c.open()).activity.id, first, 'still open')
  assert.equal((await c.w.run('rooms.results', { roomId: c.room.roomId })).results.responders, 1)
  // two presses at once are one new round
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  const both = await Promise.all([c.open(), c.open()])
  assert.equal(new Set(both.map((r) => r.activity.id)).size, 1)
  assert.equal((await c.stored()).asked[c.ask.askId], 2)
  // more answers to the round that was closed: it is named
  await c.answers(both[0].activity.id, [RIGHT])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  assert.equal((await c.open({ activityId: both[0].activity.id })).activity.id, both[0].activity.id)
  assert.equal((await c.w.run('rooms.results', { roomId: c.room.roomId })).results.responders, 1)
})

test('another question in between, then the first again: a new round of the first', async () => {
  const c = await asked()
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST, LOST])
  const help = await c.w.run('rooms.openActivity', { roomId: c.room.roomId, kind: 'poll', publicPart: { question: 'Is 2/5 more or less than 1/2?', options: ['More', 'Less'] } })
  await c.w.rooms.respond(c.room.roomId, c.room.tokens[0], { activityId: help.activity.id, response: { choices: [1] } })
  const again = (await c.open()).activity.id
  assert.notEqual(again, first)
  await c.answers(again, [RIGHT, RIGHT])
  await c.reveal()
  assert.deepEqual([c.text('c10'), c.text('c1')], ['2 of 2', '2 of 2'])
})

test('a room opened before rounds were counted goes on with the round it had', async () => {
  const c = await asked()
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST])
  await c.w.collections.rooms.updateOne({ _id: c.room.roomId }, { $unset: { asked: '', 'activity.askId': '', 'activity.round': '' } })
  assert.equal((await c.open()).activity.id, first)
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.w.collections.rooms.updateOne({ _id: c.room.roomId }, { $unset: { asked: '', 'activity.askId': '', 'activity.round': '' } })
  assert.notEqual((await c.open()).activity.id, first)
})

test('another room asks the question for the first time: its picture is that room\'s alone', async () => {
  const c = await asked()
  await c.answers((await c.open()).activity.id, [LOST])
  await c.reveal()
  await c.w.run('rooms.end', { roomId: c.room.roomId })
  const next = await roomWithSeats(c.w, 1)
  const open = await c.w.run('rooms.openActivity', { roomId: next.roomId, askId: c.ask.askId })
  await c.w.rooms.respond(next.roomId, next.tokens[0], { activityId: open.activity.id, response: { choices: [RIGHT] } })
  await c.w.run('rooms.reveal', { roomId: next.roomId })
  assert.equal(c.text('c1'), '1 (100%)')
  assert.ok(!c.w.nodeIds().includes(`${resultsPrefix(c.ask.askId)}h1`))
})

test('in an anonymous room, no answer that is shown keeps its seat, in either round', async () => {
  const c = await asked(HALF, 2, { identity: 'anonymous' })
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST, RIGHT])
  const second = (await c.open({ })).activity.id
  assert.equal(second, first)
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  const now = (await c.open()).activity.id
  await c.answers(now, [RIGHT, RIGHT])
  await c.reveal()
  assert.deepEqual((await c.w.collections.responses.find({}).toArray()).map((r) => r.seatId), [null, null, null, null])
})

test('a rating asked again says both averages, and a poll of ten options fits the box', async () => {
  const c = await asked({ kind: 'rating', publicPart: { question: 'How sure are you?' } }, 2)
  await c.answers((await c.open()).activity.id, [1, 2])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.answers((await c.open()).activity.id, [4, 5])
  await c.reveal()
  assert.deepEqual([c.text('h1'), c.text('h')], ['First · average 1.5', 'Now · average 4.5'])
  const rows = (n) => Array.from({ length: 10 }, (_, i) => ({ label: `Option ${i}`, count: i === n ? 500 : 0, percent: i === n ? 100 : 0 }))
  const area = { x: 100, y: 100, width: 720, height: 400 }
  const plan = resultsPlan({ activity: { id: 'x-r2', askId: 'x', kind: 'poll' }, results: { responders: 500, rows: rows(0) }, earlier: { round: 1, results: { responders: 500, rows: rows(9) } }, area })
  const boxes = plan.operations.map((op) => ({ x: op.x, y: op.y, width: op.width, height: op.height }))
  boxes.forEach((b, i) => { assert.ok(inside(b, area), plan.noteIds[i]); boxes.slice(i + 1).forEach((o, j) => assert.ok(!overlap(b, o), `${plan.noteIds[i]} ${plan.noteIds[i + 1 + j]}`)) })
  for (const id of plan.noteIds) assert.ok(pollPart(id) && isAnswersNote(id) && roomDrawingKey(id) === roomDrawingKey(askNoteIds('x').card), id)
})

test('the presenter: arriving at a step never asks again by itself; the panel offers Ask again, and more answers to a closed round', () => {
  const ask = { askId: 'askOneAAAAAA', noteIds: askNoteIds('askOneAAAAAA') }
  const room = { status: 'open', asked: { askOneAAAAAA: 2 }, activity: { id: 'other', status: 'open' } }
  assert.equal(opensOnArrival(room, ask), false)
  assert.equal(opensOnArrival({ ...room, asked: {} }, ask), true)
  const second = { id: 'askOneAAAAAA-r2', askId: 'askOneAAAAAA', round: 2, status: 'open' }
  assert.equal(isAskOf(second, ask), true)
  assert.equal(isAskOf({ id: 'askOneAAAAAA' }, ask), true)
  assert.equal(isAskOf(room.activity, ask), false)
  assert.equal(askedBefore(room, ask), true)
  assert.equal(askedBefore({ activity: { id: 'askOneAAAAAA' } }, ask), true)
  assert.equal(askedBefore({ activity: null }, ask), false)
  const seen = answerArrived({ activityId: second.id, responders: 1 }, { activity: second }, { counts: { responders: 2 } }, [ask])
  assert.equal(seen.noteId, ask.noteIds.card, 'an answer to the second round pulses the same card')
  assert.equal(liveCount({ activity: second }, { counts: { responders: 2 } }).text, 'Asked again · 2 answers · answering')
  const src = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.match(src, /askedBefore\(room, each\) \? 'Ask again' : 'Open'/)
  assert.match(src, /act\('rooms\.openActivity', \{ askId: opened\.askId, activityId: activity\.id \}\)/)
  assert.match(src, />Take more answers</)
})
