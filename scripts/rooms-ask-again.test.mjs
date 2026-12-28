// Join by phone, the same question asked again in one room (2026-12-28): before, the same askId opened the old round with its
// old answers. Now Ask again, or opening it after a reveal, is a round of its own; opened again before that, the last round goes on.
// The first round's answers stay as they are, every phone answers afresh, and the reveal draws the last two rounds side by side in
// the question's own results box.
// Run: node --import ./scripts/one-engine.mjs --test scripts/rooms-ask-again.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HOST, SHARE, roomWithSeats, roomsWorld } from './rooms-test-world.mjs'
import { askNoteIds, isAnswersNote, pollPart, resultsPlan, resultsPrefix, roomDrawingKey } from '../web/app/imports/api/common/rooms/layout.mjs'
import { buildRoomView } from '../web/app/imports/api/common/rooms/view.mjs'
import { answerArrived, arrivalAt, askState, isAskOf, lastRoundOf, liveCount, opensOnArrival, pressesFor } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'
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
  const again = async () => open(pressesFor(await stored(), ask).find((one) => one.words === 'Ask again').input)
  const onPhone = async (i) => {
    const doc = await w.rooms.viewState(room.roomId)
    const view = buildRoomView({ room: doc.room, activity: doc.activity, tally: doc.tally })
    const me = await w.rooms.me(room.roomId, room.tokens[i])
    return { view, mine: me.answer?.activityId === view.activity.id ? me.answer.response : null }
  }
  const text = (part) => w.nodeText(resultsPrefix(ask.askId) + part)
  const box = (id) => { const o = w.current().nodes.find((n) => n.options.id === id).options; return { x: o.xPos, y: o.yPos, width: o.width, height: o.height } }
  return { w, ask, room, open, again, answers, stored, onPhone, text, box, reveal: () => w.run('rooms.reveal', { roomId: room.roomId }) }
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

  const second = (await c.again()).activity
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
  await c.answers((await c.again()).activity.id, [RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, LOST])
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
  const both = await Promise.all([c.again(), c.again()])
  assert.equal(new Set(both.map((r) => r.activity.id)).size, 1)
  assert.equal((await c.stored()).asked[c.ask.askId], 2)
  // more answers to the round that was closed: it is named
  await c.answers(both[0].activity.id, [RIGHT])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  assert.equal((await c.open({ activityId: both[0].activity.id })).activity.id, both[0].activity.id)
  assert.equal((await c.w.run('rooms.results', { roomId: c.room.roomId })).results.responders, 1)
})

test('another question in between, then the first asked again: a new round of the first', async () => {
  const c = await asked()
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST, LOST])
  const help = await c.w.run('rooms.openActivity', { roomId: c.room.roomId, kind: 'poll', publicPart: { question: 'Is 2/5 more or less than 1/2?', options: ['More', 'Less'] } })
  await c.w.rooms.respond(c.room.roomId, c.room.tokens[0], { activityId: help.activity.id, response: { choices: [1] } })
  const again = (await c.again()).activity.id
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
  assert.equal((await c.open()).activity.id, first, 'its answers are not shown yet')
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.w.collections.rooms.updateOne({ _id: c.room.roomId }, { $unset: { asked: '', 'activity.askId': '', 'activity.round': '' } })
  assert.notEqual((await c.again()).activity.id, first)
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
  const now = (await c.again()).activity.id
  await c.answers(now, [RIGHT, RIGHT])
  await c.reveal()
  assert.deepEqual((await c.w.collections.responses.find({}).toArray()).map((r) => r.seatId), [null, null, null, null])
})

test('a rating asked again says both averages, and a poll of ten options fits the box', async () => {
  const c = await asked({ kind: 'rating', publicPart: { question: 'How sure are you?' } }, 2)
  await c.answers((await c.open()).activity.id, [1, 2])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.answers((await c.again()).activity.id, [4, 5])
  await c.reveal()
  assert.deepEqual([c.text('h1'), c.text('h')], ['First · average 1.5', 'Now · average 4.5'])
  const rows = (n) => Array.from({ length: 10 }, (_, i) => ({ label: `Option ${i}`, count: i === n ? 500 : 0, percent: i === n ? 100 : 0 }))
  const area = { x: 100, y: 100, width: 720, height: 400 }
  const plan = resultsPlan({ activity: { id: 'x-r2', askId: 'x', kind: 'poll' }, results: { responders: 500, rows: rows(0) }, earlier: { round: 1, results: { responders: 500, rows: rows(9) } }, area })
  const boxes = plan.operations.map((op) => ({ x: op.x, y: op.y, width: op.width, height: op.height }))
  boxes.forEach((b, i) => { assert.ok(inside(b, area), plan.noteIds[i]); boxes.slice(i + 1).forEach((o, j) => assert.ok(!overlap(b, o), `${plan.noteIds[i]} ${plan.noteIds[i + 1 + j]}`)) })
  for (const id of plan.noteIds) assert.ok(pollPart(id) && isAnswersNote(id) && roomDrawingKey(id) === roomDrawingKey(askNoteIds('x').card), id)
})

test('two rounds of a few short options fill their box in large letters; long options, ten rows and a hall full of people keep the small ones', () => {
  const area = { x: 100, y: 100, width: 720, height: 400 }
  const plan = (labels, all = 8) => {
    const rows = (n) => labels.map((label, i) => ({ label, count: i === n ? all : 0, percent: i === n ? 100 : 0 }))
    return resultsPlan({ activity: { id: 'x-r2', askId: 'x', kind: 'poll' }, results: { responders: all, rows: rows(1) }, earlier: { round: 1, results: { responders: all, rows: rows(0) } }, area }).operations
  }
  const part = (ops, id) => ops.find((op) => op.ids[0].endsWith(`-${id}`))
  const few = plan(['2/5', '5/6', '1/6'], 99)
  for (const id of ['h', 'h1', 'l0', 'c0', 'c10']) assert.equal(part(few, id).style.fontSize, 22, id)
  assert.ok(Math.max(...few.map((op) => op.y + op.height)) > area.y + area.height * 0.85, 'down to the foot of the box')
  few.forEach((a, i) => { assert.ok(inside(a, area), a.ids[0]); few.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.ids[0]} ${b.ids[0]}`)) })
  assert.notEqual(part(few, 'c0').style.foregroundColor, part(few, 'c10').style.foregroundColor, 'the round now is the stronger one')
  for (const ops of [plan(['The pieces are not the same size', '5/6']), plan(['Electroencephalogram', 'X-ray']), plan(Array.from({ length: 10 }, (_, i) => `${i}`)), plan(['2/5', '5/6'], 100)]) assert.equal(part(ops, 'l0').style.fontSize, 16)
})

test('two rounds: a label in wide letters gets its width, and a narrow box keeps small letters and room for its bars', () => {
  const plan = (labels, width = 720) => {
    const rows = (n) => labels.map((label, i) => ({ label, count: i === n ? 8 : 0, percent: 0 }))
    return resultsPlan({ activity: { id: 'x-r2', askId: 'x', kind: 'poll' }, results: { responders: 8, rows: rows(1) }, earlier: { round: 1, results: { responders: 8, rows: rows(0) } }, area: { x: 100, y: 100, width, height: 400 } }).operations
  }
  const part = (ops, id) => ops.find((op) => op.ids[0].endsWith(`-${id}`))
  // a wide letter is as wide as it is tall; the engine keeps 14 of a note's width free
  for (const labels of [['光合作用', '呼吸'], ['どちらでもない', 'はい'], ['그렇다', '아니다'], ['光合作用は日光で行われる', 'はい']]) {
    const label = part(plan(labels), 'l0')
    assert.ok(label.width - 14 >= Math.min(...[labels[0].length, 11]) * label.style.fontSize, `${labels[0]}: ${label.style.fontSize} in ${label.width}`)
  }
  assert.equal(part(plan(['どちらでもない', 'はい']), 'l0').style.fontSize, 22)
  for (const width of [720, 640, 560, 460, 400, 360]) {
    const ops = plan(['2/5', '5/6'], width)
    ops.forEach((a, i) => ops.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${width}: ${a.ids[0]} ${b.ids[0]}`)))
    // "1 of 8" stays in one line (the engine keeps 14 of a note's width free)
    assert.ok(part(ops, 'c0').width - 14 >= 6 * 0.5 * part(ops, 'c0').style.fontSize, `${width}: ${part(ops, 'c0').width}`)
    if (part(ops, 'l0').style.fontSize === 22) assert.ok(part(ops, 'b1').width >= 100, `${width}: ${part(ops, 'b1').width}`)
  }
  assert.equal(part(plan(['2/5', '5/6'], 460), 'l0').style.fontSize, 16)
})

test('one answer of a class of 30 is saved and drawn, with 3D on this server and without', async () => {
  const was = process.env.SLATEBOX_3D
  try {
    for (const on of ['1', '0']) {
      process.env.SLATEBOX_3D = on
      const c = await asked(HALF, 30)
      const choices = Array.from({ length: 30 }, (_, i) => (i ? RIGHT : LOST))
      const bar = (id) => c.box(resultsPrefix(c.ask.askId) + id)
      await c.answers((await c.open()).activity.id, choices)
      assert.equal((await c.reveal()).drawn, true, `one round, 3D ${on}`)
      assert.ok(bar('b0').width < bar('b1').width / 10)
      await c.answers((await c.again()).activity.id, choices)
      assert.equal((await c.reveal()).drawn, true, `two rounds, 3D ${on}`)
      // without 3D no note is under 20
      for (const id of ['b0', 'b10']) assert.equal(bar(id).width, on === '1' ? Math.round(bar('b1').width / 29) : 20, `${id}, 3D ${on}`)
    }
  } finally { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
})

test('one round is drawn by the rule of two: the same letters and rows, over the whole box, clear of its edges', () => {
  const area = { x: 100, y: 100, width: 720, height: 400 }
  for (const [labels, large] of [[['2/5', '5/6'], true], [['2/5', '5/6', '1/6', '3/4'], true], [Array.from({ length: 10 }, (_, i) => `Option ${i}`), false]]) {
    const results = { responders: 8, rows: labels.map((label, i) => ({ label, count: i ? 0 : 8, percent: i ? 0 : 100 })) }
    const draw = (earlier) => resultsPlan({ activity: { id: 'x', kind: 'poll' }, results, earlier, area }).operations
    const [one, two] = [draw(null), draw({ round: 1, results })]
    const part = (ops, id) => ops.find((op) => op.ids[0].endsWith(`-${id}`))
    for (const i of labels.keys()) for (const id of [`l${i}`, `c${i}`]) {
      const [a, b] = [part(one, id), part(two, id)]
      assert.deepEqual([a.style.fontSize, a.y, a.height], [b.style.fontSize, b.y, b.height], `${labels.length} options, ${id}`)
      assert.equal(a.style.fontSize, large ? 22 : 16)
    }
    for (const ops of [one, two]) {
      // words of 16 make a note 36 tall, downwards: a row's words have all of it, and the bar stands in the middle
      for (const i of labels.keys()) for (const id of [`b${i}`, `b${10 + i}`]) {
        const [bar, words] = [part(ops, id), part(ops, `l${i}`)]
        if (bar) assert.ok(words.height >= 34 && Math.abs(bar.y + bar.height / 2 - words.y - words.height / 2) <= 1, `${labels.length} options, ${id}`)
      }
      assert.ok(ops.every((op) => op.x >= area.x + 12 && op.x + op.width <= area.x + area.width - 12), 'clear left and right')
      const rows = labels.map((_, i) => part(ops, `l${i}`)), between = rows[1].y - rows[0].y - rows[0].height
      const under = area.y + area.height - Math.max(...ops.map((op) => op.y + op.height))
      assert.ok(under >= 12 && under <= between / 2 + 14, `${labels.length} options end ${under} above the edge, ${between} between them`)
    }
  }
})

test('an option that had answers and has none now: its old bar goes with the new drawing, on the slate and in the step', async () => {
  const c = await asked({ kind: 'poll', publicPart: { question: 'What is a half and a third?', options: ['2/5', '5/6'] } }, 2)
  await c.answers((await c.open()).activity.id, [0, 0])
  await c.reveal()
  const prefix = resultsPrefix(c.ask.askId), bars = () => c.w.nodeIds().filter((id) => id.startsWith(`${prefix}b`)).sort()
  assert.deepEqual(bars(), [`${prefix}b0`])
  await c.answers((await c.again()).activity.id, [1, 1])
  await c.reveal()
  assert.deepEqual(bars(), [`${prefix}b1`, `${prefix}b10`], 'now: only 5/6; first: only 2/5')
  const inStep = c.w.deck.viewpoints.flatMap((point) => point.nodeIds).filter((id) => String(id).startsWith(`${prefix}b`)).sort()
  assert.deepEqual(inStep, bars())
})

// Two questions on two steps, and what the presenter's screen makes of the room as it is stored.
async function twoSteps(count = 5, settings = {}) {
  const c = await asked(HALF, count, settings)
  const next = await c.w.run('rooms.ask', { shareId: SHARE, stepIndex: 2, kind: 'poll', publicPart: { question: 'And 1/2 + 1/4?', options: ['3/4', '2/6'] } })
  const openNext = () => c.w.run('rooms.openActivity', { roomId: c.room.roomId, askId: next.askId })
  const responders = async () => (await c.w.run('rooms.results', { roomId: c.room.roomId })).results.responders
  const offered = async (ask = c.ask) => pressesFor(await c.stored(), ask)
  const press = async (words) => (await c.open((await offered()).find((one) => one.words === words).input)).activity.id
  return { ...c, next, openNext, responders, offered, press }
}
const words = (presses) => presses.map((one) => one.words)

test('a step too far and back: the first poll goes on with the answers it had, and its count runs', async () => {
  const c = await twoSteps()
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST, LOST, RIGHT])
  await c.openNext()
  assert.equal(opensOnArrival(await c.stored(), c.ask), false, 'answers are in: nothing opens by itself')
  assert.deepEqual(words(await c.offered()), ['Take more answers', 'Ask again'], 'the harmless one first')
  assert.equal(await c.press('Take more answers'), first)
  for (const i of [3, 4]) await c.w.rooms.respond(c.room.roomId, c.room.tokens[i], { activityId: first, response: { choices: [RIGHT] } })
  assert.equal(await c.responders(), 5, 'counted while it is open')
  await c.reveal()
  assert.equal(c.text('h1'), undefined, 'one round: nothing beside it')
  assert.equal(c.text('c1'), '3 (60%)')
  assert.deepEqual(words(await c.offered()), ['Ask again'], 'what the class has seen is not added to')
  await c.openNext()
  assert.deepEqual(words(await c.offered()), ['Ask again'], 'nor after another question')
  // and once more after a real second round
  const second = await c.press('Ask again')
  await c.answers(second, [RIGHT, RIGHT])
  await c.openNext()
  assert.equal(await c.press('Take more answers'), second)
  await c.w.rooms.respond(c.room.roomId, c.room.tokens[2], { activityId: second, response: { choices: [RIGHT] } })
  assert.equal(await c.responders(), 3)
})

test('only the round that is opened counts again', async () => {
  const c = await twoSteps()
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  const second = await c.press('Ask again')
  await c.answers(second, [RIGHT])
  await c.openNext()
  await c.press('Take more answers')
  const final = Object.fromEntries((await c.w.collections.tallies.find({}).toArray()).map((one) => [one.activityId, one.final]))
  assert.deepEqual(final, { [first]: true, [second]: false, [c.next.askId]: true })
})

test('a step too far and back before anybody answered: the same poll opens by itself again', async () => {
  const c = await twoSteps()
  const first = (await c.open()).activity.id
  await c.openNext()
  const room = await c.stored()
  assert.equal(opensOnArrival(room, c.ask), true)
  assert.equal((await c.open({ activityId: lastRoundOf(room, c.ask) })).activity.id, first)
  // closed by hand with no answer, on the step still: it stays closed, and Open opens it
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  assert.equal(opensOnArrival(await c.stored(), c.ask), false)
  assert.deepEqual(words(await c.offered()), ['Open'])
  // an arrival names the last round: whatever this screen has missed, it starts no new one
  await c.open()
  await c.answers(first, [LOST])
  await c.openNext()
  assert.equal((await c.open({ activityId: lastRoundOf(room, c.ask) })).activity.id, first)
})

test('one arrival opens a question once, and waits for the room when it is back within a moment', () => {
  const [one, two] = [{ askId: 'askOneAAAAAA' }, { askId: 'askTwoAAAAAA' }]
  const open = (ask, more = {}) => ({ status: 'open', asked: { [ask.askId]: 1 }, lastRound: { [ask.askId]: 'open' }, activity: { id: ask.askId, askId: ask.askId, round: 1, status: 'open' }, ...more })
  const none = { status: 'open', activity: null }
  let at = arrivalAt(null, { view: 1, ask: one, room: undefined })
  assert.equal(at.open, false, 'the room is not there yet')
  at = arrivalAt(at.had, { view: 1, ask: one, room: none })
  assert.equal(at.open, true)
  // somebody opens another question while the presenter stands there: it is left alone
  assert.equal(arrivalAt(at.had, { view: 1, ask: one, room: open(two, { lastRound: { [one.askId]: 'empty' } }) }).open, false)
  at = arrivalAt(at.had, { view: 2, ask: two, room: open(one) })
  assert.equal(at.open, true)
  // back at once: the room still tells of the first; then it tells of the second
  at = arrivalAt(at.had, { view: 1, ask: one, room: open(one) })
  assert.equal(at.open, false)
  assert.equal(arrivalAt(at.had, { view: 1, ask: one, room: open(two, { lastRound: { [one.askId]: 'empty', [two.askId]: 'open' } }) }).open, true)
  const three = { askId: 'askThreeAAAA' }
  assert.equal(arrivalAt(at.had, { view: 1, ask: one, room: open(three, { lastRound: { [one.askId]: 'empty', [two.askId]: 'empty' } }) }).open, false, 'an agent opened another one')
  const answered = arrivalAt(at.had, { view: 1, ask: one, room: open(two, { asked: { [one.askId]: 1 }, lastRound: { [one.askId]: 'closed' } }) })
  assert.equal(answered.open, false)
  assert.equal(arrivalAt(null, { view: 1, ask: one, room: { ...none, status: 'ended' } }).open, false)
  assert.equal(arrivalAt(null, { view: 3, ask: null, room: none }).open, false)
})

// An agent opens a kept question by its askId alone, and reads in the answer (message) which of the two happened.
test('opened again without naming a round: unshown answers go on, a new round starts once they were revealed', async () => {
  const c = await twoSteps()
  const first = await c.open()
  assert.equal(first.message, 'Opened: this room is asked this question for the first time.')
  assert.equal((await c.open()).message, 'Opened again: nobody has answered round 1 yet, so no new round was started.')
  await c.answers(first.activity.id, [LOST, LOST, RIGHT])
  const goesOn = 'Went on with round 1, no new round was started: its 3 answers still count. To ask afresh, reveal it first, or open the question with activityId "' + c.ask.askId + '-r2".'
  const before = {
    'while it is open': () => {},
    'after another question': c.openNext,
    'after Close': () => c.w.run('rooms.closeActivity', { roomId: c.room.roomId }),
    'after its time ran out': async () => {
      await c.w.rooms.openActivity(c.room.roomId, HOST, { activity: { ...HALF, askId: c.ask.askId, stepIndex: 1, closesAt: c.w.clock.t + 5_000 } })
      c.w.clock.t += 6_000
    },
  }
  for (const [when, happens] of Object.entries(before)) {
    await happens()
    const out = await c.open()
    assert.deepEqual([out.activity.id, out.activity.status, out.message], [first.activity.id, 'open', goesOn], when)
    assert.equal(await c.responders(), 3, when)
  }
  await c.reveal()
  await c.openNext()
  const second = await c.open()
  assert.deepEqual([second.activity.id, second.message], [`${c.ask.askId}-r2`, 'Started round 2: everyone answers afresh. The answers to round 1 are kept.'])
  assert.equal(await c.responders(), 0)
  await c.answers(second.activity.id, [RIGHT])
  assert.match((await c.open()).message, /^Went on with round 2, .*: its answer still counts\. /)
  // the first round's id, from a screen or an agent that missed the second: no answer of the second is left behind
  assert.equal((await c.open({ activityId: c.ask.askId })).activity.id, second.activity.id)
  await c.reveal()
  const shown = await c.open({ activityId: second.activity.id })
  assert.deepEqual([shown.activity.id, shown.message.split('To ask afresh, ')[1]], [second.activity.id, 'open the question without an activityId.'])
  const own = await c.w.run('rooms.openActivity', { roomId: c.room.roomId, kind: 'pulse' })
  assert.equal('message' in own, false, 'a question not kept with the slate has no rounds')
})

test('an agent asks for a new round with an id of its own, and the same id goes on with that round', async () => {
  const c = await twoSteps()
  const first = (await c.open({ activityId: 'warmup' })).activity.id
  assert.equal(first, c.ask.askId)
  await c.answers(first, [LOST])
  await c.openNext()
  assert.equal((await c.open({ activityId: 'warmup' })).activity.id, first)
  const second = await c.open({ activityId: 'after-the-help' })
  assert.deepEqual([second.activity.id, second.message], [`${first}-r2`, 'Started round 2: everyone answers afresh. The answers to round 1 are kept.'])
  await c.answers(second.activity.id, [RIGHT])
  await c.openNext()
  assert.equal((await c.open()).activity.id, second.activity.id)
  await c.openNext()
  assert.equal((await c.open({ activityId: 'after-the-help' })).activity.id, second.activity.id, 'the same id, also after it was opened without')
  assert.equal(await c.responders(), 1)
  // two calls at once with one id are one round
  const both = await Promise.all([c.open({ activityId: 'last' }), c.open({ activityId: 'last' })])
  assert.deepEqual([...new Set(both.map((one) => one.activity.id))], [`${first}-r3`])
  // a round started without an id does not keep the one before's
  await c.answers(`${first}-r3`, [RIGHT])
  await c.openNext()
  assert.equal((await c.again()).activity.id, `${first}-r4`)
  await c.answers(`${first}-r4`, [RIGHT])
  assert.equal((await c.open({ activityId: 'last' })).activity.id, `${first}-r5`)
})

test('in an anonymous room a round that is shown keeps no seat, also when the question is asked again while it is drawn', async () => {
  for (const early of [true, false]) {
    const c = await twoSteps(3, { identity: 'anonymous' })
    const first = (await c.open()).activity.id
    await c.answers(first, [LOST, LOST, RIGHT])
    await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
    const second = await c.press('Ask again')
    await c.answers(second, [RIGHT, RIGHT, RIGHT])
    const { finishReveal } = c.w.rooms
    let third
    const claim = await c.w.rooms.claimReveal(c.room.roomId, HOST)
    if (early) third = (await c.open()).activity.id
    await finishReveal(c.room.roomId, claim.activity, { noteIds: [] })
    if (!early) third = (await c.open()).activity.id
    assert.ok(![first, second].includes(third))
    const rows = await c.w.collections.responses.find({}).toArray()
    assert.equal(rows.length, 6)
    assert.deepEqual(rows.filter((one) => one.seatId).map((one) => one.activityId), [], early ? 'asked again meanwhile' : 'asked again after')
    assert.equal((await c.stored()).activity.status, 'open', 'the new round goes on')
    assert.deepEqual(await c.offered(), [], 'and is not taken for a shown one')
    await c.answers(third, [LOST])
    assert.equal((await c.w.collections.responses.find({ activityId: third }).toArray())[0].seatId !== null, true)
  }
})

test('the next question opens while a reveal is drawn: the round is shown all the same', async () => {
  const c = await twoSteps()
  const first = (await c.open()).activity.id
  // closed once before anybody answered
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  await c.open()
  await c.answers(first, [LOST, RIGHT])
  const claim = await c.w.rooms.claimReveal(c.room.roomId, HOST)
  await c.openNext()
  assert.deepEqual(words(await c.offered()), ['Take more answers', 'Ask again'], 'not drawn yet; the drawing may still fail')
  await c.w.rooms.finishReveal(c.room.roomId, claim.activity, { noteIds: [] })
  assert.equal((await c.stored()).activity.id, c.next.askId, 'the next question stays open')
  assert.deepEqual(words(await c.offered()), ['Ask again'])
  assert.equal((await c.open()).activity.id, `${first}-r2`)
  // a later round that began while the one before was drawn is not taken for shown
  await c.answers(`${first}-r2`, [RIGHT])
  const slow = await c.w.rooms.claimReveal(c.room.roomId, HOST)
  await c.answers((await c.open()).activity.id, [LOST])
  await c.openNext()
  await c.w.rooms.finishReveal(c.room.roomId, slow.activity, { noteIds: [] })
  assert.deepEqual(words(await c.offered()), ['Take more answers', 'Ask again'])
})

test('a press that was slow takes no round back: the later one stays', async () => {
  const c = await twoSteps(2)
  const first = (await c.open()).activity.id
  await c.answers(first, [LOST])
  await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
  // the slow press has read the room (one round) when a second and a third are asked and answered
  const { rooms } = c.w.collections
  const write = rooms.findOneAndUpdate.bind(rooms)
  let third
  rooms.findOneAndUpdate = async (...args) => {
    rooms.findOneAndUpdate = write
    await c.answers((await c.again()).activity.id, [RIGHT])
    await c.w.run('rooms.closeActivity', { roomId: c.room.roomId })
    third = (await c.again()).activity.id
    return write(...args)
  }
  const slow = (await c.again()).activity.id
  assert.ok(third.endsWith('-r3'))
  assert.equal(slow, third)
  assert.equal((await c.stored()).asked[c.ask.askId], 3)
})

test('the presenter: how a question stands, and what the panel offers for it', () => {
  const ask = { askId: 'askOneAAAAAA', noteIds: askNoteIds('askOneAAAAAA') }
  const other = { id: 'other', status: 'open' }
  const room = (last, activity = other) => ({ status: 'open', ...(last && { asked: { askOneAAAAAA: 2 }, lastRound: { askOneAAAAAA: last } }), activity })
  assert.deepEqual([undefined, 'empty', 'closed', 'revealed'].map((last) => askState(room(last), ask)), ['new', 'new', 'closed', 'revealed'])
  assert.deepEqual([undefined, 'empty', 'closed', 'revealed'].map((last) => opensOnArrival(room(last), ask)), [true, true, false, false])
  const second = { id: 'askOneAAAAAA-r2', askId: 'askOneAAAAAA', round: 2 }
  assert.deepEqual(['open', 'closed', 'revealed'].map((status) => words(pressesFor(room(status, { ...second, status }), ask))), [[], ['Take more answers', 'Ask again'], ['Ask again']])
  assert.deepEqual(pressesFor(room('closed'), ask).map((one) => one.input), [{ askId: ask.askId, activityId: second.id }, { askId: ask.askId, activityId: 'askOneAAAAAA-r3' }])
  // a room opened before rounds were counted
  assert.deepEqual(pressesFor({ status: 'open', activity: { id: ask.askId, status: 'closed' } }, ask).map((one) => one.input.activityId), [ask.askId, `${ask.askId}-r2`])
  assert.equal(isAskOf(second, ask), true)
  assert.equal(isAskOf({ id: 'askOneAAAAAA' }, ask), true)
  assert.equal(isAskOf(other, ask), false)
  const seen = answerArrived({ activityId: second.id, responders: 1 }, { activity: { ...second, status: 'open' } }, { counts: { responders: 2 } }, [ask])
  assert.equal(seen.noteId, ask.noteIds.card, 'an answer to the second round pulses the same card')
  assert.equal(liveCount({ activity: { ...second, status: 'open' } }, { counts: { responders: 2 } }).text, 'Asked again · 2 answers · answering')
  const src = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.match(src, /\{pressesFor\(room, each\)\.map\(\(\{ words, input \}, i\) => <Button key=\{words\} [^\n]*onClick=\{\(\) => act\('rooms\.openActivity', input\)\}>\{words\}<\/Button>\)\}/)
  assert.match(src, /if \(open\) call\('rooms\.openActivity', \{ roomId, askId: ask\.askId, activityId: lastRoundOf\(room, ask\) \}\)/)
})
