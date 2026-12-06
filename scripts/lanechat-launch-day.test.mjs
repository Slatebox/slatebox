// Board chat on a launch plan (24h audit 2026-12-06, the launch slates HN and Product Hunt visitors open): lane chat could
// not move launch day ("move launch to Thursday" was read as a lane, "There is no lane called Thursday"), the agent was
// never given the line's sentence, and the lane prompt let it rename cards nobody asked it to. Now a weekday moves the
// line (one set_launch_day, the engine's reducer), the agent's formats name the line and a task's days, and the lane
// instructions never rename what the message did not ask to rename.
// Run: node --test scripts/lanechat-launch-day.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { goLiveSample, launchPlanSample } from 'slateboxjs/workshops/rules'
import 'slateboxjs/workshops/behaviour'
import { proposeLaneReply } from '../web/app/imports/api/common/lane-conversation.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { boardEditFormats, laneInstructions, laneSystemValues, prepareLaneReply } from '../web/app/server/methods/lane-chat.mjs'

const today = '2026-11-21' // plans start Monday Nov 23; the sample's launch is day 18, Fri Dec 11
const launch = () => validateWorkshop(launchPlanSample(today))
const goLive = () => validateWorkshop(goLiveSample(today)) // go-live day 25, Fri Dec 18
const say = (board, message, selection = null) => proposeLaneReply(board, message, selection, { by: 'Tim' })
const labels = board => [board.title, ...board.lanes.map(lane => lane.label), ...board.cards.map(card => card.label)]

test('"move launch to Thursday" moves launch day to the Thursday of its week, and renames nothing', () => {
  const plan = launch()
  for (const phrase of ['move launch to Thursday', 'Move launch to Thursday.', 'move the launch day to Thursday', 'move launch day to thursday',
    'Move launch to Thu', 'move launch to Thurs', 'set launch day to Thursday', 'change the launch date to Thursday', 'make launch Thursday',
    'launch on Thursday', 'launch this Thursday', 'please move launch to Thursday']) {
    const result = say(plan, phrase)
    assert.equal(result.workshop.launch.day, 17, phrase)
    assert.equal(result.reply, 'Launch is now Thu, Dec 10.', phrase)
    assert.deepEqual(labels(result.workshop), labels(plan), phrase + ' renames nothing')
    assert.deepEqual(result.workshop.cards.map(card => card.laneId), plan.cards.map(card => card.laneId), phrase + ' moves no card')
  }
})

test('"next Thursday" and "Thursday next week" are the week after launch week; a later weekday moves it later', () => {
  const plan = launch()
  for (const phrase of ['move launch to next Thursday', 'move launch to Thursday next week', 'launch next Thursday']) assert.equal(say(plan, phrase).workshop.launch.day, 24, phrase)
  // an earlier weekday the plan's tasks can't make is refused in the plan's words, as a drag of the line is
  assert.throws(() => say(plan, 'move launch to Monday'), /^Error: QA would run until Tue, Dec 8; launch is Mon, Dec 7\. The earliest launch that fits is Wed, Dec 9\.$/)
  assert.equal(say(plan, 'move launch to Wednesday').workshop.launch.day, 16)
  assert.equal(say(plan, 'move launch to next Friday').workshop.launch.day, 25)
  // dates and day numbers read as before
  assert.equal(say(plan, 'move launch to Fri 18 Dec').workshop.launch.day, 25)
  assert.equal(say(plan, 'Move launch to day 30').workshop.launch.day, 30)
})

test('a go-live plan moves its line by a weekday too, in its own word', () => {
  const plan = goLive()
  for (const phrase of ['move go-live to Thursday', 'move launch to Thursday', 'go-live on Thursday']) {
    const result = say(plan, phrase)
    assert.equal(result.workshop.launch.day, 24, phrase)
    assert.equal(result.reply, 'Go-live is now Thu, Dec 17.', phrase)
    assert.deepEqual(labels(result.workshop), labels(plan), phrase + ' renames nothing')
  }
})

test('a task that shares the word still moves by its own name, and an ambiguous push still asks', () => {
  const plan = launch()
  const post = say(plan, 'move Launch post to Thursday').workshop
  assert.equal(post.launch.day, plan.launch.day, 'the task moved, not the line')
  assert.throws(() => say(plan, 'push launch to Thursday'), /^Error: Do you mean the launch line or the task “Launch post”\?/)
  assert.equal(say(plan, 'Launch post no longer waits on Copy').workshop.launch.day, plan.launch.day)
})

test('a plan without dates says to name a day number instead of guessing a weekday', () => {
  const plan = launch()
  const undated = validateWorkshop({ ...plan, clock: undefined, behaviour: undefined })
  assert.throws(() => say(undated, 'move launch to Thursday'), /^Error: This plan counts days, not dates\. Say its day: “Move launch to day 20”\.$/)
})

test('the agent is given the line\'s and a task\'s sentences on a launch plan, and each one reads', () => {
  assert.deepEqual(boardEditFormats(launch()), ['Move launch to DAY (a weekday such as Thursday, a date such as Thu, Dec 17, or day N)', 'Make CARD N days', 'Start CARD N days later', 'CARD waits on CARD'])
  assert.match(boardEditFormats(goLive())[0], /^Move go-live to DAY /)
  assert.match(laneSystemValues(launch()).editFormats, /; Move launch to DAY \(a weekday such as Thursday/)
  const plan = launch()
  const design = plan.cards.find(card => card.id === 'design')
  assert.equal(say(plan, 'Make Design 3 days').workshop.cards.find(card => card.id === 'design').duration, 3)
  assert.ok(say(plan, 'Start Design 2 days later').workshop.cards.find(card => card.id === 'design').lag > (design.lag ?? 0))
})

test('the agent\'s "Move launch to Thursday" command makes one proposal with launch day moved and every name kept', () => {
  const plan = launch()
  const made = prepareLaneReply({ reply: 'Moved launch to Thursday. Keep it?', commands: ['Move launch to Thursday'] }, plan, null)
  assert.equal(made.workshop.launch.day, 17)
  assert.deepEqual(labels(made.workshop), labels(plan))
})

test('the lane instructions never rename what the message did not ask to rename, and move launch day by its format', () => {
  const said = laneInstructions(launch())
  assert.match(said, /Never rename the board, a lane or a card unless this message asks for that rename: every name the person did not ask to change stays exactly as written, even when you move, add or retime cards\./)
  assert.match(said, /To move a launch plan's launch day, use the Move launch or Move go-live format, never a rename\./)
  assert.match(said, /Move launch to DAY/)
})
