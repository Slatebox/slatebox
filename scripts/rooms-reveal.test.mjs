// Join by phone, the reveal (rooms.reveal, server/actions/rooms-drawing.mjs) and Ask the room (rooms.ask): claim,
// recount, layout, ONE save through the save core credited as "Audience results", finish. Two reveals at once draw
// once; an anonymous room's notes and answers keep no seat; off, it is refused. Phones never write to the slate.
// Run: node --test scripts/rooms-reveal.test.mjs
import { ownQuestions } from '../web/app/server/rooms/drawn-questions.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { HOST, SHARE, roomWithSeats, roomsWorld } from './rooms-test-world.mjs'
import { askNoteIds, resultsPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'

const poll = { kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue', 'Green'] } }

async function answered(w, { settings = {}, answers = [0, 0, 1] } = {}) {
  const room = await roomWithSeats(w, answers.length, settings)
  const act = await w.run('rooms.openActivity', { roomId: room.roomId, ...poll })
  for (const [i, choice] of answers.entries()) await w.rooms.respond(room.roomId, room.tokens[i], { activityId: act.activity.id, response: { choices: [choice] } })
  return { ...room, activityId: act.activity.id }
}

test('reveal: claim, recount, one save credited "Audience results", the bars drawn, phones see the result', async () => {
  const w = roomsWorld()
  const { roomId, activityId } = await answered(w)
  const before = w.saves.length
  const revision = w.current().revision
  const out = await w.run('rooms.reveal', { roomId })
  assert.equal(w.saves.length - before, 1, 'the save core is called exactly once per reveal')
  assert.equal(w.current().revision, revision + 1)
  assert.equal(w.saves.at(-1).actor.userId, HOST)
  assert.equal(w.saves.at(-1).source, 'reveal', "other people's answers: a sign-off never takes this save for its maker's own work")
  assert.equal(w.runs.at(-1).userMessage, 'Audience results')
  assert.equal(out.drawn, true)
  assert.equal(out.results.responders, 3)
  assert.deepEqual(out.results.rows.map((r) => r.count), [2, 1, 0])
  const prefix = resultsPrefix(activityId)
  assert.ok(out.noteIds.length === 9 && !out.noteIds.includes(`${prefix}b2`) && out.noteIds.every((id) => id.startsWith(prefix)))
  for (const id of out.noteIds) assert.ok(w.nodeIds().includes(id), `${id} is a note on the slate`)
  assert.equal(w.nodeText(`${prefix}l0`), 'Red')
  assert.equal(w.nodeText(`${prefix}c0`), '2 (67%)')
  // The step the activity is on frames the bars, in the deck and in the live session's deck.
  assert.ok(out.noteIds.every((id) => w.deck.viewpoints[0].nodeIds.includes(id)))
  assert.ok(out.noteIds.every((id) => w.current().livePresentation.deck.viewpoints[0].nodeIds.includes(id)))
  // The phones' view carries the result now.
  const view = await w.rooms.viewState(roomId)
  assert.equal(view.activity.status, 'revealed')
  assert.deepEqual(view.activity.noteIds, out.noteIds)
  // Revealing again draws nothing more.
  const again = await w.run('rooms.reveal', { roomId })
  assert.equal(again.drawn, false)
  assert.equal(w.saves.length - before, 1)
})

test('a double reveal (two at once) draws once; the second is told it is drawing or done', async () => {
  const w = roomsWorld()
  const { roomId } = await answered(w)
  const before = w.saves.length
  const outcomes = await Promise.allSettled([w.run('rooms.reveal', { roomId }), w.run('rooms.reveal', { roomId })])
  assert.equal(w.saves.length - before, 1)
  const drawn = outcomes.filter((o) => o.status === 'fulfilled' && o.value.drawn)
  assert.equal(drawn.length, 1)
  for (const o of outcomes.filter((x) => !(x.status === 'fulfilled' && x.value.drawn))) {
    if (o.status === 'fulfilled') assert.equal(o.value.drawn, false)
    else assert.equal(o.reason.code, 'reveal_in_progress')
  }
  const bars = w.nodeIds().filter((id) => id.startsWith('rr'))
  assert.equal(new Set(bars).size, bars.length, 'no note is drawn twice')
})

test('a reveal that fails to save lets go of its claim; the next one draws', async () => {
  const w = roomsWorld()
  const { roomId } = await answered(w)
  const save = w.deps.saveCore.save
  w.deps.saveCore.save = async () => { throw Object.assign(new Error('down'), { code: 'save_refused' }) }
  await assert.rejects(w.run('rooms.reveal', { roomId }), { status: 409 })
  w.deps.saveCore.save = save
  assert.equal((await w.run('rooms.reveal', { roomId })).drawn, true)
})

test('an anonymous reveal holds no seat ids or nicknames, in the notes or the answers', async () => {
  const w = roomsWorld()
  const { roomId } = await answered(w)
  const seats = [...w.collections.seats.docs.values()]
  assert.equal(seats.length, 3)
  await w.run('rooms.reveal', { roomId })
  const drawn = JSON.stringify(w.current().nodes)
  for (const seat of seats) {
    assert.ok(!drawn.includes(seat._id), 'no seat id in a note')
    if (seat.nickname) assert.ok(!drawn.includes(seat.nickname), 'no nickname in a note')
  }
  assert.ok([...w.collections.responses.docs.values()].every((r) => r.seatId === null), 'answers keep no seat after an anonymous reveal')
  // A run record of the save holds the plan: no seat there either.
  assert.ok(!JSON.stringify(w.runs).includes(seats[0]._id))
})

test('reveal while the switch is off is refused, and draws nothing', async () => {
  const w = roomsWorld()
  const { roomId } = await answered(w)
  const off = roomsWorld({ on: false })
  // The same room store behind a registry with the switch off.
  off.deps.rooms = w.rooms
  const before = w.saves.length
  await assert.rejects(off.registry.run(off.person(), 'rooms.reveal', { roomId }), { status: 501, message: /Join by phone is not turned on/ })
  await assert.rejects(off.registry.run(off.person(), 'rooms.ask', { shareId: SHARE, kind: 'pulse' }), { status: 501 })
  await assert.rejects(off.registry.run(off.person(), 'rooms.showJoinCard', { roomId, code: 'AAA-AAA', link: 'https://x/j/AAAAAA#k=AAAAAAAAAAAAAAAAAAAAAA' }), { status: 501 })
  assert.equal(w.saves.length, before)
  assert.equal(off.registry.available().filter((a) => a.id.startsWith('rooms.')).length, 0)
})

test('only the room\'s host reveals; a reader of the slate cannot', async () => {
  const w = roomsWorld()
  const { roomId } = await answered(w)
  await assert.rejects(w.run('rooms.reveal', { roomId }, w.person('someoneElseAAAAAA')), { status: 404 })
  await assert.rejects(w.run('rooms.reveal', { roomId }, w.person('reader')), { status: 404 })
})

test('Ask the room: two notes on the step, kept with the slate; opened by askId; the reveal draws into its results area', async () => {
  const w = roomsWorld()
  const ask = await w.run('rooms.ask', { shareId: SHARE, stepIndex: 1, kind: 'rating', publicPart: { question: 'How useful?', low: 'not at all', high: 'very' } })
  const ids = askNoteIds(ask.askId)
  assert.deepEqual(ask.noteIds, ids)
  assert.ok(w.nodeIds().includes(ids.card) && w.nodeIds().includes(ids.results))
  assert.match(w.nodeText(ids.card), /How useful\?/)
  assert.ok(w.deck.viewpoints[1].nodeIds.includes(ids.card) && w.deck.viewpoints[1].nodeIds.includes(ids.results))
  assert.deepEqual((await w.run('rooms.asks', { shareId: SHARE })).asks.map((a) => [a.askId, a.kind, a.stepIndex]), [[ask.askId, 'rating', 1]])

  const room = await roomWithSeats(w, 2)
  const act = await w.run('rooms.openActivity', { roomId: room.roomId, askId: ask.askId })
  assert.deepEqual([act.activity.id, act.activity.kind, act.activity.stepIndex], [ask.askId, 'rating', 1])
  await w.rooms.respond(room.roomId, room.tokens[0], { activityId: ask.askId, response: { value: 5 } })
  await w.rooms.respond(room.roomId, room.tokens[1], { activityId: ask.askId, response: { value: 4 } })
  const out = await w.run('rooms.reveal', { roomId: room.roomId })
  assert.equal(out.results.average, 4.5)
  const area = w.current().nodes.find((n) => n.options.id === ids.results).options
  assert.equal(area.text, '', 'the results area makes way for the bars')
  for (const id of out.noteIds) {
    const o = w.current().nodes.find((n) => n.options.id === id).options
    assert.ok(o.xPos >= area.xPos - 1 && o.yPos >= area.yPos - 1 && o.xPos + o.width <= area.xPos + area.width + 1, `${id} is inside the results area`)
  }
  assert.ok(out.noteIds.every((id) => w.deck.viewpoints[1].nodeIds.includes(id)))
  // A reader cannot ask; a kind outside the namespace is refused.
  await assert.rejects(w.run('rooms.ask', { shareId: SHARE, kind: 'pulse' }, w.person('reader')), { status: 403 })
  await assert.rejects(w.run('rooms.openActivity', { roomId: room.roomId, askId: 'nosuchask1' }), { status: 404, code: 'ask_not_found' })
  // Removing it takes its two notes off.
  assert.equal((await w.run('rooms.removeAsk', { shareId: SHARE, askId: ask.askId })).removed, true)
  assert.ok(!w.nodeIds().includes(ids.card))
  assert.deepEqual(w.nodeIds().filter((id) => id.startsWith(ids.card.slice(0, -1))), [], 'nothing of the card stays, its panel neither')
})

test('reveal questions: the shown and answered ones as a list, answered struck through; drawn again in place only when they changed', async () => {
  const w = roomsWorld()
  const { roomId, tokens } = await roomWithSeats(w, 2)
  const a = await w.rooms.ask(roomId, tokens[0], 'What about pricing?')
  const b = await w.rooms.ask(roomId, tokens[1], 'When does it ship?')
  await w.rooms.ask(roomId, tokens[1], 'Still pending here')
  await w.run('rooms.moderateQuestion', { roomId, questionId: a.id, status: 'shown' })
  await w.run('rooms.moderateQuestion', { roomId, questionId: b.id, status: 'shown' })
  await w.run('rooms.moderateQuestion', { roomId, questionId: b.id, status: 'answered' })
  const queue = await w.run('rooms.questions', { roomId })
  assert.equal(queue.questions.length, 3)
  const before = w.saves.length
  const out = await w.run('rooms.reveal', { roomId, what: 'questions' })
  assert.equal(w.saves.at(-1).source, 'reveal')
  assert.equal(w.saves.length - before, 1)
  const texts = out.noteIds.map((id) => w.nodeText(id))
  assert.ok(texts.some((t) => t === 'What about pricing?'))
  assert.ok(texts.some((t) => /\(answered\)$/.test(t) && t.includes('̶')))
  assert.ok(!texts.some((t) => t.includes('Still pending')))
  assert.equal((await w.run('rooms.reveal', { roomId, what: 'questions' })).drawn, false)
  await w.run('rooms.moderateQuestion', { roomId, questionId: a.id, status: 'answered' })
  const redrawn = await w.run('rooms.reveal', { roomId, what: 'questions' })
  assert.equal(redrawn.drawn, true)
  const listed = w.nodeIds().filter((id) => id.startsWith(out.noteIds[0].slice(0, -1)))
  assert.equal(listed.length, redrawn.noteIds.length, 'the old list is replaced, not added to')
})

test('the server knows the questions it drew: a sign-off leaves exactly those out, until somebody writes in one or the slate goes', async () => {
  const w = roomsWorld()
  const { roomId, tokens } = await roomWithSeats(w, 2)
  for (const [i, words] of ['What about pricing?', 'When does it ship?'].entries()) {
    const { id } = await w.rooms.ask(roomId, tokens[i], words)
    await w.run('rooms.moderateQuestion', { roomId, questionId: id, status: 'shown' })
  }
  const own = async () => [...ownQuestions(w.current(), await w.deps.drawnQuestions.of('slate-1'))].sort()
  assert.deepEqual(await own(), [])
  const { noteIds } = await w.run('rooms.reveal', { roomId, what: 'questions' })
  const [heading, ...asked] = noteIds
  assert.deepEqual([w.nodeText(heading), await own()], ['Questions from the room', asked], 'the heading is the server\'s own words, signed like any note')
  assert.doesNotMatch(JSON.stringify(await w.deps.drawnQuestions.of('slate-1')), /pricing|ship/)
  // drawn again, struck through as answered: the same notes, by their words now
  const [first] = (await w.run('rooms.questions', { roomId })).questions
  await w.run('rooms.moderateQuestion', { roomId, questionId: first.questionId ?? first.id, status: 'answered' })
  await w.run('rooms.reveal', { roomId, what: 'questions' })
  assert.deepEqual(await own(), asked)
  // somebody writes in one: it is theirs
  w.slates.docs.get('slate-1').nodes.find((node) => node.options.id === asked[0]).options.text = 'DECIDED'
  assert.deepEqual(await own(), [asked[1]])
  await w.deps.drawnQuestions.removeForSlates(['slate-1'])
  assert.deepEqual(await own(), [])
})

test('the host panel: seats by nickname in a named room, none named in an anonymous one; remove by seat', async () => {
  const w = roomsWorld()
  const { roomId } = await roomWithSeats(w, 2, { use: 'workshop' })
  const listed = await w.run('rooms.people', { roomId })
  assert.equal(listed.seatCount, 2)
  assert.ok(listed.people.every((s) => typeof s.nickname === 'string' && s.nickname))
  assert.equal((await w.run('rooms.removeSeat', { roomId, seatId: listed.people[0].seatId })).removed, true)
  assert.equal((await w.run('rooms.people', { roomId })).people.length, 1)
  const anon = roomsWorld()
  const second = await roomWithSeats(anon, 1)
  assert.equal((await anon.run('rooms.people', { roomId: second.roomId })).people[0].nickname, null)
})
