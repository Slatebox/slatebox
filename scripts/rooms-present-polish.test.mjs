// Join by phone, two launch-check failures (launch-checks-b, TEST v2.10.6, 2026-12-05):
//   A. Ask Slatebox's room card pressed "Show join card" with only { roomId }: rooms.showJoinCard needs the code and
//      link (the server keeps only their hashes), so it answered "code is required." and no card reached the slate.
//      The card now sends the code and link rooms.open answered (the newest this screen was shown, room-codes.mjs).
//   B. Present on a slate with notes first calls presentations.analyze (the AI plan, ~28 s). It held the presenter's
//      DDP connection, so rooms.rotateCode (the badge code) and End room waited behind it. It is unblocked now, and a
//      refinement never shares (or races) a plain plan running for the same person and slate (planFlight).
// Run: node --test scripts/rooms-present-polish.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SHARE, roomsWorld } from './rooms-test-world.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'
import { joinCardPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'
import { settle } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'
import { rememberRoomCode, withRoomCode } from '../web/app/imports/ui/components/rooms/room-codes.mjs'
import { planFlight, singleFlight } from '../web/app/server/methods/presentationRequest.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// ── A: the chat card's Show join card ──────────────────────────────────────────────────────────────────────

test('A. the room card\'s "Show join card" draws the card on the slate through the real actions', async () => {
  const w = roomsWorld()
  // every press runs the registry action as the host, against the rooms world (no fake answers)
  const real = (actionId) => (input) => w.run(actionId, input)
  const chat = createConversation({ shareId: SHARE, answers: Object.fromEntries(['rooms.open', 'rooms.showJoinCard', 'rooms.lock', 'rooms.rotateCode'].map((id) => [id, real(id)])) })
  const card = await chat.say('let people join by phone')
  assert.equal(card.kind, 'room')
  const { roomId } = card.data.room
  const shown = await chat.press('joinCard')
  assert.equal(shown.error, null)
  assert.equal(shown.words, 'The join card is on the slate.')
  const notes = () => w.current().nodes.filter((n) => n.options.id.startsWith(joinCardPrefix(roomId)))
  assert.ok(notes().length > 0, 'the join card is on the slate')
  assert.ok(notes().some((n) => n.options.text === card.data.code), 'with the code the card shows')
  // after Lock the card keeps the code it was shown; after the card's own new code, it draws with that one
  await chat.press('lock')
  assert.equal((await chat.press('joinCard')).error, null)
  const rotated = await w.run('rooms.rotateCode', { roomId })
  const settled = settle(chat.card, 'rooms.rotateCode', rotated)
  assert.deepEqual(settled.buttons.find((b) => b.id === 'joinCard').run.input, { roomId, code: rotated.code, link: rotated.link })
  assert.deepEqual(chat.calls.filter((c) => c.actionId === 'rooms.showJoinCard').map((c) => Object.keys(c.input).sort()), [['code', 'link', 'roomId'], ['code', 'link', 'roomId']])
})

test('A. the button sends the code and link; Show join card without them is still refused by the server', async () => {
  const chat = createConversation({ answers: { 'rooms.open': { room: { roomId: 'room1', status: 'open', seatCount: 0 }, code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' } } })
  await chat.say('let people join by phone')
  await chat.press('joinCard')
  assert.deepEqual(chat.calls.at(-1), { actionId: 'rooms.showJoinCard', input: { roomId: 'room1', code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' } })
  const w = roomsWorld()
  const opened = await w.run('rooms.open', { shareId: SHARE })
  await assert.rejects(w.run('rooms.showJoinCard', { roomId: opened.room.roomId }), { status: 400 })
})

test('A. a newer code this screen was shown (the badge\'s New code) is the one the card draws with', () => {
  const input = { roomId: 'room-polish-1', code: 'AAA-AAA', link: 'https://a.example/j/AAAAAA#k=x' }
  assert.equal(withRoomCode('rooms.showJoinCard', input), input, 'nothing known: the card\'s own code')
  rememberRoomCode({ room: { roomId: 'room-polish-1' }, code: 'BBB-BBB', link: 'https://a.example/j/BBBBBB#k=y' })
  assert.deepEqual(withRoomCode('rooms.showJoinCard', input), { roomId: 'room-polish-1', code: 'BBB-BBB', link: 'https://a.example/j/BBBBBB#k=y' })
  assert.equal(withRoomCode('rooms.lock', { roomId: 'room-polish-1' }).code, undefined, 'only the join card takes a code')
  assert.match(read('imports/api/client/chatActions.js'), /withRoomCode\(actionId, input\)/, 'the chat runner sends it')
})

// ── B: Present's plan does not hold the room's calls ───────────────────────────────────────────────────────

test('B. presentations.analyze unblocks its connection before anything else', () => {
  const source = read('server/methods/presentations.js')
  const at = source.indexOf('method[CONSTANTS.methods.presentations.analyze]')
  assert.ok(at > 0)
  const head = source.slice(at, source.indexOf('\n}\n', at))
  // a function (an arrow has no `this`), and this.unblock() is its first statement, before any await
  assert.match(head, /^method\[CONSTANTS\.methods\.presentations\.analyze\] = async function [A-Za-z]*\(args\) \{\n {2}this\.unblock\(\)\n/)
  assert.match(head, /planFlight\(`\$\{user\._id\}:\$\{args\.slate\.shareId\}`, \(\) => workOn\(args\.slate, \(\) => analyzePresentation\(.*\)\), \{ refining: Boolean\(args\.refinementMessage\) \}\)/)
})

// A Meteor DDP connection, as far as ordering goes: one method at a time, the next starting when the one before
// returns or calls this.unblock().
function ddpConnection() {
  let queue = Promise.resolve()
  return (handler, ...args) => {
    let release
    const turn = new Promise((resolve) => { release = resolve })
    const answer = queue.then(() => {
      const result = Promise.resolve().then(() => handler.call({ unblock: release }, ...args))
      result.finally(release)
      return result
    })
    queue = queue.then(() => turn)
    return answer
  }
}

test('B. on one connection, the badge code and End room answer while the plan is still running', async () => {
  const call = ddpConnection()
  let finishPlan
  const plan = new Promise((resolve) => { finishPlan = resolve })
  const order = []
  // the analyze method as written: unblock first, then the long plan
  const analyze = async function (args) { this.unblock(); const done = await planFlight(`u1:${args.shareId}`, () => plan); order.push('plan'); return done }
  const rotateCode = async () => { order.push('rotateCode'); return { code: 'K7Q-4MZ' } }
  const end = async () => { order.push('end'); return { status: 'ended' } }
  const planned = call(analyze, { shareId: 'share-b' })
  const badge = await call(rotateCode)
  const ended = await call(end)
  assert.deepEqual([badge.code, ended.status], ['K7Q-4MZ', 'ended'])
  assert.deepEqual(order, ['rotateCode', 'end'], 'neither waited on the plan')
  finishPlan({ viewpoints: [] })
  await planned
  assert.deepEqual(order, ['rotateCode', 'end', 'plan'])
  // without unblock the same connection would have held them (what the launch check saw)
  const held = ddpConnection()
  let finishHeld
  const slow = new Promise((resolve) => { finishHeld = resolve })
  const seen = []
  const blocking = held(async () => { await slow; seen.push('plan') })
  const after = held(async () => { seen.push('rotateCode') })
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.deepEqual(seen, [])
  finishHeld()
  await Promise.all([blocking, after])
  assert.deepEqual(seen, ['plan', 'rotateCode'])
})

test('B. two presses share one plan; a refinement waits for a plain plan and makes its own (and the other way)', async () => {
  const runs = []
  let finishFirst
  const first = planFlight('u1:s1', () => { runs.push('plain'); return new Promise((resolve) => { finishFirst = resolve }) })
  const second = planFlight('u1:s1', () => { runs.push('plain again'); return 'never' })
  const refined = planFlight('u1:s1', () => { runs.push('refine'); return 'refined' }, { refining: true })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(runs, ['plain'], 'the refinement waits; the second press joins the first')
  finishFirst('planned')
  assert.deepEqual(await Promise.all([first, second, refined]), ['planned', 'planned', 'refined'])
  assert.deepEqual(runs, ['plain', 'refine'])
  // a plain plan pressed while a refinement runs waits for it too (two plans never pick the same next version)
  let finishRefine
  const order = []
  const refining = planFlight('u1:s2', () => { order.push('refine'); return new Promise((resolve) => { finishRefine = resolve }) }, { refining: true })
  const plain = planFlight('u1:s2', () => { order.push('plain'); return 'plain' })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(order, ['refine'])
  finishRefine('r')
  assert.deepEqual(await Promise.all([refining, plain]), ['r', 'plain'])
  // a failed plan does not stop the one waiting on it
  const failed = planFlight('u1:s3', () => Promise.reject(new Error('AI down')))
  const after = planFlight('u1:s3', () => 'ok', { refining: true })
  await assert.rejects(failed, /AI down/)
  assert.equal(await after, 'ok')
  assert.equal(typeof singleFlight, 'function')
})

test('B. the presenter\'s room chrome opens its room on its own, never after the plan', () => {
  const chrome = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.doesNotMatch(chrome, /presentations\.analyze|isAnalyzing|planning/, 'the badge never waits on Present\'s plan')
})
