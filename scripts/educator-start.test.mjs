// A teacher's first run (/teach): one screen, three starts (a live poll, a lesson slate, a course), each landing in a
// working example. The model (imports/api/common/educator-start.mjs), the slates (server/educator-start.mjs), the room
// panel that opens a poll on a slate with no presentation (room-chrome.mjs askInPanel), the way back after sign-in,
// and the wiring: confirming a school email offers the three starts, and signing up keeps the school email link.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/educator-start.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  EDUCATOR_STARTS, EDUCATOR_START_PATH, SLATE_STARTS, START_ASKS, START_COURSE_PATH, START_SLATES, opensRoomOnArrival, startOf, startSlatePath,
} from '../web/app/imports/api/common/educator-start.mjs'
import { EDUCATOR_START_VERSION, educatorSlateContent } from '../web/app/server/educator-start.mjs'
import { HOW_NOTE_ID, NOTE_WIDTH } from '../web/app/server/first-slate-board.mjs'
import { ACTIVITY_KINDS } from '../web/app/imports/api/common/rooms/activity.mjs'
import { askForStep, askInPanel } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { CREATE_PATH } from '../web/app/imports/api/common/learn/my-courses.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('one screen, three starts, in the order teachers asked for them', () => {
  assert.equal(EDUCATOR_START_PATH, '/teach')
  assert.deepEqual(EDUCATOR_STARTS.map((start) => start.id), ['poll', 'lesson', 'course'])
  assert.deepEqual(EDUCATOR_STARTS.map((start) => start.title), ['Run a live poll with your class', 'Build a lesson slate', 'Make a course'])
  for (const start of EDUCATOR_STARTS) {
    assert.ok(start.line && start.cta && start.busy, start.id)
    assert.equal(startOf(start.id), start)
  }
  assert.equal(startOf('nope'), null)
  assert.deepEqual(SLATE_STARTS, ['poll', 'lesson'])
})

test('each slate start asks the room a question Join by phone takes as it is', () => {
  for (const id of SLATE_STARTS) {
    const ask = START_ASKS[id]
    const checked = ACTIVITY_KINDS.get(ask.kind).validatePublic(ask.publicPart)
    assert.equal(checked.ok, true, `${id}: ${checked.error}`)
  }
  assert.equal(START_ASKS.poll.kind, 'poll')
  assert.equal(START_ASKS.lesson.kind, 'rating')
})

test('the poll slate: its name and a "how it works" note that says how phones join and how results show', () => {
  const content = educatorSlateContent('poll')
  assert.equal(content.options.name, 'Class poll')
  assert.deepEqual(content.options.educatorStart, { start: 'poll', v: EDUCATOR_START_VERSION })
  assert.equal(content.nodes.length, 1)
  assert.equal(content.nodes[0].options.id, HOW_NOTE_ID)
  assert.match(content.nodes[0].options.text, /app\.slatebox\.com\/j/)
  assert.match(content.nodes[0].options.text, /Reveal results/)
})

test('the lesson slate: the note, then its four steps beside it, none under the note', () => {
  const content = educatorSlateContent('lesson')
  assert.equal(content.options.name, 'Lesson plan')
  assert.equal(content.options.educatorStart.start, 'lesson')
  const [note, ...steps] = content.nodes
  assert.equal(note.options.id, HOW_NOTE_ID)
  assert.deepEqual(steps.map((node) => node.options.text), ['Warm-up question', 'Teach the big idea', 'Try it together', 'Exit ticket'])
  for (const step of steps) assert.ok(step.options.xPos >= NOTE_WIDTH + 80, 'every step sits to the right of the note')
  assert.equal(START_SLATES.lesson.steps.split('→').length, 4)
})

test('where Join by phone is off, the lesson note says nothing about phones, and a start that is not a slate is refused', () => {
  assert.match(educatorSlateContent('lesson').nodes[0].options.text, /phone/i)
  assert.doesNotMatch(educatorSlateContent('lesson', { rooms: false }).nodes[0].options.text, /phone/i)
  assert.throws(() => educatorSlateContent('course'))
  assert.throws(() => educatorSlateContent('../x'))
})

// 2026-12-07 (owner: "i don't want this kind of thing to happen to users"): the course start used to make a project
// named "My first course" and a course record with no steps before anything was built, so leaving the page left an
// empty course project in the sidebar. It opens the course builder now, which makes the project with its first steps.
test('the course start makes no project: it opens the course builder, which makes the project with its first steps', () => {
  assert.equal(START_COURSE_PATH, CREATE_PATH)
  const page = read('web/app/imports/ui/pages/EducatorStart.jsx')
  assert.doesNotMatch(page, /projectsApi\.create/, 'no project before a step exists')
  assert.doesNotMatch(page, /learnApi\.setCourse/, 'no empty course record')
  assert.match(page, /navigate\(START_COURSE_PATH\)/)
  assert.doesNotMatch(read('web/app/imports/api/common/educator-start.mjs'), /My first course/)
  const builder = read('web/app/server/learn/builder.mjs')
  assert.match(builder, /if \(!driveId\) \{\n\s+const made = await projectsCore\.create/, 'the builder makes the project when an outline is kept')
  assert.match(builder, /if \(driveCreated\) await removeEmptyDrive/, 'and takes it away again when the keep fails')
})

test('the poll lands with its room opening on arrival; the lesson lands on its slate', () => {
  assert.equal(startSlatePath('poll', 'Ab12'), '/canvas/Ab12?phones=1')
  assert.equal(startSlatePath('lesson', 'Ab12'), '/canvas/Ab12')
  assert.equal(opensRoomOnArrival('?phones=1'), true)
  assert.equal(opensRoomOnArrival('phones=1&x=2'), true)
  assert.equal(opensRoomOnArrival('?phones=0'), false)
  assert.equal(opensRoomOnArrival(''), false)
})

test('the room panel offers a question on a slate with no presentation (it used to offer none: a dead end)', () => {
  const asks = [{ askId: 'second-aaaa', stepIndex: 2 }, { askId: 'first-aaaa', stepIndex: 0 }]
  assert.equal(askInPanel(asks, -1).askId, 'first-aaaa', 'not presenting: the slate\'s first question')
  assert.equal(askInPanel(asks, 2), askForStep(asks, 2), 'presenting: the step shown, as before')
  assert.equal(askInPanel(asks, 1), null)
  assert.equal(askInPanel([], -1), null)
  assert.equal(askInPanel(undefined, -1), null)
})

test('signed out, /teach asks to sign in and comes back to it; nothing else rides along', () => {
  assert.equal(loginDestination(new URLSearchParams({ to: 'teach' })), '/teach')
  assert.equal(loginDestination(new URLSearchParams({ to: 'teach/../admin' })), '/')
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  rememberLoginReturn(storage, '/teach', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/teach')
  rememberLoginReturn(storage, '/teach?x=1', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/')
})

test('the wiring: the route, the verify page, the profile, the canvas and the server method', () => {
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/teach" element=\{<EducatorStart \/>\} \/>/)
  const verify = read('web/app/imports/ui/pages/EducationVerify.jsx')
  assert.match(verify, /<EducatorStarts \/>/, 'a confirmed school email offers the three starts')
  assert.doesNotMatch(verify, />Open Slatebox</, 'not a bare way home')
  assert.match(verify, /to=\{`\/signup\?education=\$\{token \|\| 1\}`\}/, 'making an account keeps the school email link')
  assert.match(read('web/app/imports/ui/components/profile/EducationPane.jsx'), /to="\/teach"/)
  const page = read('web/app/imports/ui/pages/EducatorStart.jsx')
  assert.match(page, /start\.id !== 'poll' \|\| rooms/, 'the poll shows only where Join by phone is on')
  assert.match(page, /'rooms\.ask'/)
  assert.match(page, /to="\/login\?to=teach"/)
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /opensRoomOnArrival\(search\.toString\(\)\)/)
  assert.match(toolbar, /rest\.delete\('phones'\)/)
  const method = read('web/app/server/methods/educator-start.js')
  assert.match(method, /user\.isAnonymous\) throw new Meteor\.Error\('sign-in'/)
  assert.match(method, /input\.start === 'poll' && !rooms\) throw/)
  assert.match(method, /DDPRateLimiter\.addRule/)
  assert.match(read('web/app/server/main.js'), /import '\.\/methods\/educator-start'/)
  assert.match(read('web/app/imports/ui/components/rooms/RoomChrome.jsx'), /const ask = askInPanel\(asks, view, steps\)/)
})

test('the copy: plain words, "agent" not "AI", no pay words, no all-caps placeholders', () => {
  const words = [JSON.stringify(EDUCATOR_STARTS), JSON.stringify(START_SLATES), JSON.stringify(START_ASKS), read('web/app/imports/ui/pages/EducatorStart.jsx')].join('\n')
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /pay=|Get Pro|upgrade|top up|topup|\$\d/i)
  assert.doesNotMatch(JSON.stringify([EDUCATOR_STARTS, START_SLATES, START_ASKS]), /\b[A-Z]{4,}\b/)
})
