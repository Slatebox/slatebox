// What the cards of a course say (course-cards.mjs, owner 2026-12-25: "i don't know if i 'earned' the badge though because
// it was only 80%?"): the end card in each of its states, a badge check between two attempts and after a pass, and a
// board in the order this attempt asks it. Then what the player holds to, read from its own source.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CARD_WORDS, LEFT_ROWS, PRACTICE_CARD, askedBoard, checkCard, dayClock, endCard, firstOrder, inOrder, missedWords, untilRead } from '../web/app/imports/api/common/learn/course-cards.mjs'
import { stepsWords } from '../web/app/imports/api/common/learn/course-finish.mjs'
import { continueEntries } from '../web/app/imports/api/common/learn/course-continue.mjs'

const NOW = Date.parse('2026-12-25T15:00:00')
const VERIFY = 'https://app.example/verify/cert1'
const PATH = [
  { stepId: 'one', kind: 'read', title: 'Before', minutes: 4 }, { stepId: 'check-one', kind: 'check', title: 'Check: before' },
  { stepId: 'two', kind: 'read', title: 'During' }, { stepId: 'check-two', kind: 'check', title: 'Check: during' },
  { stepId: 'team', kind: 'exercise', title: 'Tabletop', exercise: { minPeople: 2 } }, { stepId: 'retro', kind: 'exercise', title: 'Retro', required: false, exercise: { minPeople: 2 } },
]
const script = { steps: [{ id: 'c1', kind: 'eraCheck', pathStepId: 'check-one' }, { id: 'c2', kind: 'eraCheck', pathStepId: 'check-two' }] }
const tour = { steps: ['c1', 'c1~q2', 'c1~q3', 'c2', 'f'].map((id) => ({ id })) }
const at = (...ids) => ({ complete: false, done: ids.length, required: 5, percent: 20 * ids.length, steps: PATH.map((s) => ({ stepId: s.stepId, done: ids.includes(s.stepId) })) })
const ALL = { complete: true, done: 5, required: 5, percent: 100, steps: PATH.map((s) => ({ stepId: s.stepId, done: s.required !== false })) }
const end = (more) => endCard({ path: PATH, tour, script, now: NOW, ...more })
const said = (card) => [card.headline, card.line, card.steps?.words, card.saved, ...card.left.flatMap((r) => [r.title, r.meta, r.go])].join(' ')

test('the end card answers in order: not yet, what is left with a button each, that it is kept; never in percent', () => {
  const card = end({ progress: at('one'), assessments: { 'check-one': { used: 1, left: 2, of: 3 } } })
  assert.deepEqual([card.state, card.earned, card.headline, card.line, card.steps.words, card.saved], ['left', false, 'Badge: not yet', '4 steps are left.', '1 of 5 steps done', 'Saved. Go on any time from My courses.'])
  assert.deepEqual(card.left.map((r) => [r.stepId, r.go, r.meta, r.first]), [
    ['check-one', 'Go on now', '3 questions, about 3 min. 2 attempts left.', true], ['two', 'Go to the lesson', '', false], ['check-two', 'Go to the check', '1 question, about 1 min', false],
    ['team', 'Run it with your team', 'Takes 2 or more people. You get a copy to share, and it counts for everyone who takes part.', false],
  ])
  assert.deepEqual([card.done, card.more, card.badge], [['Before'], 0, null])
  assert.doesNotMatch(said(card), /%/)
})

test('a check in its wait never holds the first button, and says when it opens', () => {
  const card = end({ progress: at('one', 'two'), assessments: { 'check-one': { used: 3, left: 0, of: 3, locked: true, retryAt: new Date(NOW + 86_400_000).toISOString() } } })
  assert.deepEqual(card.left.map((r) => [r.stepId, r.waits, r.first]), [['check-two', false, true], ['check-one', true, false], ['team', false, false]])
  assert.match(card.left[1].meta, /The next attempt opens tomorrow, Dec 26, at 3:00.PM\./)
  const only = endCard({ path: PATH.slice(0, 2), tour, script, now: NOW, progress: { complete: false, done: 1, required: 2, steps: [{ stepId: 'one', done: true }] }, assessments: { 'check-one': { used: 3, locked: true, retryAt: new Date(NOW + 3_600_000).toISOString() } } })
  assert.deepEqual([only.left[0].first, only.left[0].go], [false, 'Go to the check'])
})

test('the quick run says all of it counts, and what the badge needs besides; a step for a team is told in one line', () => {
  assert.equal(end({ progress: at('one', 'check-one'), quick: true }).line, 'You finished the quick run, and all of it counts. The badge needs the full course: 3 steps are left.')
  const alone = at('one', 'check-one', 'two', 'check-two')
  const team = end({ progress: alone })
  assert.deepEqual([team.teamLeft, team.line, team.left[0].go, team.left[0].first], [true, 'You have done all you can do alone. One step is left, and it takes a team.', 'Run it with your team', true])
  assert.match(end({ progress: alone, guest: true }).left[0].meta, /You need a free account to share it\.$/)
})

test('earned: yes, what it took, until when, where it is; it is earned only with its certificate', () => {
  const card = end({ progress: { ...ALL, credential: { verifyUrl: VERIFY, linkedInUrl: 'https://www.linkedin.com/profile/add?x', issuer: 'Slatebox', expiresAt: '2027-12-25T15:00:00' } } })
  assert.deepEqual([card.state, card.earned, card.headline, card.line, card.saved], ['earned', true, 'You earned the badge', 'Every check passed at 80% or more, and you took part with your team. Good until Dec 25, 2027.', 'It is on your profile and in My courses.'])
  assert.equal(card.badge.verifyUrl, VERIFY)
  for (const credential of [null, {}, { verifyUrl: '' }, { verifyUrl: 'javascript:alert(1)' }]) {
    const waiting = end({ progress: { ...ALL, credential } })
    assert.deepEqual([waiting.state, waiting.earned, waiting.badge], ['waiting', false, null])
  }
  assert.equal(end({ progress: { ...ALL, certificateHeld: { code: 'x', message: ' The author must change the badge. ' } } }).line, 'The author must change the badge.')
})

test('a guest: all done needs a name on the badge; on the way there it is kept in this browser only', () => {
  const done = end({ progress: ALL, guest: true })
  assert.deepEqual([done.state, done.earned, done.headline], ['account', false, 'You did all of it'])
  assert.equal(done.saved, CARD_WORDS.savedGuest)
  assert.equal(end({ progress: at('one'), guest: true }).saved, 'Saved in this browser only. Make a free account and it comes with you.')
})

test('a step the server did not get is never called saved', () => {
  for (const guest of [true, false]) assert.equal(end({ progress: at('one'), guest, unsaved: true }).saved, CARD_WORDS.unsaved)
  assert.doesNotMatch(CARD_WORDS.unsaved, /^Saved/)
})

test('a long course shows the next few steps, and how many more', () => {
  const path = Array.from({ length: 12 }, (_, i) => ({ stepId: `s${i}`, kind: 'read', title: `Lesson ${i}` }))
  const card = endCard({ path, progress: { complete: false, done: 2, required: 12, steps: path.map((s, i) => ({ stepId: s.stepId, done: i < 2 })) } })
  assert.deepEqual([card.left.length, card.more], [LEFT_ROWS, 10 - LEFT_ROWS])
  assert.equal(endCard({ path: path.slice(0, 5), progress: { complete: false, done: 0, required: 5, steps: [] } }).more, 0, 'one more is shown, not counted')
  assert.equal(endCard({}), null)
})

// ---- a badge check ------------------------------------------------------------------------------------------------------

const stops = [{ stopId: 'a', title: 'Tabletops', done: false, ask: { prompt: 'Which?', choices: ['x', 'y', 'z'] } }, { stopId: 'b', title: 'Playbooks', done: false, ask: null }]
const view = { passed: false, used: 1, of: 3, left: 2, locked: false, retryAt: null, passMark: 80, attempt: 2 }
const review = (more = {}, own = {}) => checkCard({ state: 'review', assessment: { ...view, ...own }, last: { percent: 33 }, review: { stops, ...more }, boards: [] }, { now: NOW })

test('between attempts: what to look at again, what the next attempt waits for, and why no answer is told', () => {
  const card = review()
  assert.deepEqual([card.headline, card.line, card.heading, card.wait], ['Not passed yet', 'You got 33%. The pass mark is 80%. You have 2 attempts left.', 'Look at these again', 'Attempt 2 opens when you have done both.'])
  assert.deepEqual(card.rows.map((r) => [r.stopId, r.meta, r.first]), [['a', 'About 2 min, with one short question', true], ['b', 'About 2 min', false]])
  assert.deepEqual([card.start, card.exit], [{ label: 'Start attempt 2', open: false }, 'Do this check later'])
  assert.equal(review({ stops: [{ ...stops[0], done: true }, stops[1]] }).wait, 'Attempt 2 opens when you have done the one that is left.')
  const ready = review({ stops: stops.map((s) => ({ ...s, done: true })) })
  assert.deepEqual([ready.start.open, ready.left, ready.rows.some((r) => r.first)], [true, 0, false])
})

test('the next attempt says whether it asks other questions or the same in a new order', () => {
  const ready = (boards) => checkCard({ state: 'ready', assessment: view, last: { percent: 33 }, review: { stops: [] }, boards }, { now: NOW }).wait
  assert.equal(ready([{ componentId: 'q', form: 1, order: { a: ['x'] } }]), 'Attempt 2 is ready. Some of its questions are new.')
  assert.equal(ready([{ componentId: 'q', order: { a: ['x'] } }]), 'Attempt 2 is ready. Its answers are in a new order.')
  assert.equal(ready([]), 'Attempt 2 is ready.')
})

test('the one button leads to the card after a missed attempt, never past it', () => {
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /onNextAttempt: \(\) => fromTheButton\(\)/)
  assert.match(player, /const fromTheButton = async \(\) => \{\s*if \(!cardFirst\) \{ startAttempt\(\); return \}/)
  assert.match(player, /offered\?\.state === 'start' && cardFirst \? \{ \.\.\.offered, words: CARD_WORDS\.reopen/)
  assert.equal(player.match(/startAttempt\b/g).length, 3, 'started from its card, or from the button once its card was passed')
})

test('after the third the wait stands, and the course goes on', () => {
  const card = review({}, { used: 3, left: 0, locked: true, attempt: 4, retryAt: new Date(NOW + 86_400_000).toISOString() })
  assert.equal(card.start, null)
  assert.equal(card.exit, 'Go on with the course')
  assert.match(card.wait, /^Attempt 4 opens tomorrow, Dec 26, at 3:00.PM, once you have done both\.$/)
})

test('an attempt from before the rules holds nobody back: its lessons are offered, the next attempt is open', () => {
  const card = review({ optional: true, all: true, left: 0 })
  assert.deepEqual([card.optional, card.start.open, card.heading, card.rows.some((r) => r.first)], [true, true, 'Look at the lessons for this check again', false])
})

test('after a pass every question with its answer and reason, the ones missed before too', () => {
  const card = checkCard({ state: 'passed', assessment: { ...view, passed: true }, last: { percent: 100 }, answers: [
    { componentId: 'q1', prompt: 'One?', right: ['Yes'], yours: null, reason: 'Because.', missedIn: [1, 2] }, { componentId: 'q2', prompt: 'Two?', right: ['A', 'B'], yours: ['A'], reason: '', missedIn: [] },
  ] }, { progress: at('one', 'check-one') })
  assert.deepEqual([card.kind, card.earned, card.line], ['passed', false, 'You got 100%. This check counts toward your badge. 2 of 5 steps done.'])
  assert.deepEqual(card.answers.map((a) => a.note), ['Right this time. Missed in attempts 1 and 2.', 'Not fully right this time.'])
  assert.equal(checkCard({ state: 'passed', assessment: view, last: { percent: 80 }, answers: [] }, { progress: { ...ALL, credential: { verifyUrl: VERIFY } } }).line, 'You got 80%. That was the last step: the badge is yours.')
  assert.equal(missedWords(), '')
  // one this attempt did not ask again is never called right this time
  assert.equal(missedWords({ missedIn: [1], earlier: true }), 'Missed in attempt 1.')
  assert.equal(checkCard({ state: 'ready', assessment: view, last: null }), null)
})

test('a board in this attempt’s order keeps its ids: the lanes move, each with its own words', () => {
  const model = { lanes: ['a', 'b', 'c', 'other'].map((id) => ({ id, title: id.toUpperCase() })), quiz: { questions: [{ qid: 'q1', lanes: ['a', 'b', 'c'], labels: ['A', 'B', 'C'], cards: ['x'] }] } }
  const next = inOrder(model, { q1: ['c', 'a', 'b'] })
  assert.deepEqual(next.lanes.map((l) => l.id), ['c', 'a', 'b', 'other'])
  assert.deepEqual([next.quiz.questions[0].lanes, next.quiz.questions[0].labels], [['c', 'a', 'b'], ['C', 'A', 'B']])
  assert.deepEqual(model.lanes.map((l) => l.id), ['a', 'b', 'c', 'other'], 'the board it came from is untouched')
  for (const order of [null, {}, { q1: ['a'] }, { q1: ['a', 'b', 'z'] }]) assert.equal(inOrder(model, order), model)
  const form = { ...model, lanes: model.lanes.slice(0, 3) }
  assert.equal(askedBoard(model, { form: 1, model: form }), form)
  assert.equal(askedBoard(model, null), model)
})

test('a first attempt shows a question’s choices in the learner’s own order, so the place of the right one says nothing', () => {
  const lanes = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, label: `L${i}` }))
  const board = (type, n) => ({ lanes: lanes(n), behaviour: { rules: [{ kind: 'answer', questions: [{ qid: 'q1', type }] }] }, quiz: { questions: [{ qid: 'q1', lanes: lanes(n).map((l) => l.id), cards: ['x'] }] } })
  for (const n of [2, 3, 4]) {
    const places = Array(n).fill(0)
    for (let i = 0; i < 1200; i += 1) { const order = firstOrder(board('single', n), `learner${i}:board`).q1; assert.deepEqual([...order].sort(), lanes(n).map((l) => l.id)); places[order.indexOf('c0')] += 1 }
    for (const count of places) assert.ok(Math.abs(count - 1200 / n) < 120, `${n} choices: ${places}`)
  }
  assert.deepEqual(firstOrder(board('single', 4), 'a:b'), firstOrder(board('single', 4), 'a:b'), 'the same each time it is opened')
  for (const type of ['truefalse', 'order', 'estimate']) assert.equal(firstOrder(board(type, 3), 'a'), null)
  const model = board('single', 4)
  assert.deepEqual(askedBoard(model, { order: firstOrder(model, 's') }).quiz.questions[0].lanes, firstOrder(model, 's').q1)
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /isAssessment\(b\) && !recalling \? firstOrder\(/)
})

test('the end of a quick run nobody answered never says that it counted', () => {
  assert.equal(end({ progress: at(), quick: true }).line, 'This is the end of the quick run. Its answers are kept. The badge needs the full course: 5 steps are left.')
  assert.equal(end({ progress: at('one'), quick: true }).line, 'You finished the quick run, and all of it counts. The badge needs the full course: 4 steps are left.')
})

test('the words: short, plain, kind; progress in steps everywhere', () => {
  const words = [...Object.values(CARD_WORDS), ...Object.values(PRACTICE_CARD).map((w) => (typeof w === 'function' ? w('Title') : w))].join('\n')
  assert.doesNotMatch(words, /\bAI\b|\btalk\b|fail(ed|ure)|sorry|unfortunately|incorrect|—/i)
  assert.equal(stepsWords({ done: 5, required: 7 }), '5 of 7 steps')
  assert.equal(stepsWords({ done: 0, required: 1 }), '0 of 1 step')
  assert.equal(stepsWords({ complete: true, done: 6, required: 7 }), '7 of 7 steps')
  assert.deepEqual([stepsWords(null), stepsWords({ done: 1 })], ['', ''])
  assert.match(dayClock(NOW + 60_000, NOW), /^today at 3:01.PM$/)
  assert.match(dayClock(NOW + 3 * 86_400_000, NOW), /^Dec 28 at/)
  assert.ok(continueEntries)
})

// ---- the player ---------------------------------------------------------------------------------------------------------

const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
test('under a card the slate is out of reach, the keys are the card’s, and its heading takes the focus', () => {
  const player = read('ui/components/learn/CourseSlatePlayer.jsx'), cards = read('ui/components/learn/CourseCards.jsx'), mode = read('ui/components/presentations/learnMode.mjs')
  assert.match(player, /hostRef\.current\.inert = covered/)
  assert.match(mode, /const OWN_KEYS = '\[data-course-card\],/)
  assert.match(cards, /querySelector\('\[data-card-heading\]'\)\?\.focus/)
  assert.match(cards, /prefers-reduced-motion: no-preference/)
  assert.match(cards, /aria-disabled/)
  // the page never works out who is right: it asks
  assert.match(player, /learnApi\.player\.checkPractice\(/)
  assert.doesNotMatch(cards, /answerKey|correctLane|keyRef/)
})
test('the badge is on Profile and in My courses, where the end card says it is', () => {
  const profile = read('ui/pages/Profile.jsx')
  assert.match(profile, /badges: 'badges'/)
  assert.match(profile, /<EarnedBadges empty \/>/)
  assert.match(read('ui/components/learn/CourseSlatePlayer.jsx'), /BADGES_PATH = '\/profile\?tab=badges'/)
  assert.match(read('ui/pages/MyCourses.jsx'), /<EarnedBadges \/>/)
})

test('a later attempt\'s question that does not come is asked for again, and the old one never stays without a word', async () => {
  // time by hand: each wait is over when the test says so
  const world = (answers) => {
    const waits = [], told = []
    let n = 0
    const pause = (ms) => new Promise((done) => waits.push({ ms, done }))
    const read = async () => answers[Math.min(n++, answers.length - 1)]
    const over = async (ms) => { const at = waits.findIndex((w) => w.ms === ms); assert.ok(at >= 0, `waits ${ms}`); waits.splice(at, 1)[0].done(); await new Promise(setImmediate) }
    return { read, over, told, count: () => n, set: { pause, late: () => told.push('late') } }
  }
  const second = world([null, { state: 'ready' }])
  const got = untilRead(second.read, second.set)
  await new Promise(setImmediate)
  await second.over(2000)
  assert.deepEqual([await got, second.count()], [{ state: 'ready' }, 2])
  await second.over(8000)
  assert.deepEqual(second.told, [], 'it came in time: nothing is said')

  const never = world([null])
  const none = untilRead(never.read, never.set)
  await new Promise(setImmediate)
  for (const ms of [2000, 6000, 8000, 15000]) await never.over(ms)
  assert.deepEqual([await none, never.count(), never.told], [null, 4, ['late']], 'said once')

  // the page is offline: the call neither fails nor answers, and is sent when the line is back
  let answer
  const offline = world([new Promise((done) => { answer = done })])
  const kept = untilRead(offline.read, offline.set)
  await new Promise(setImmediate)
  assert.deepEqual(offline.told, [])
  await offline.over(8000)
  assert.deepEqual([offline.told, offline.count()], [['late'], 1], 'said, and not asked a second time')
  answer({ state: 'ready' })
  assert.deepEqual([await kept, offline.told], [{ state: 'ready' }, ['late']], 'a late answer is taken')

  let there = true
  const left = world([null])
  const gone = untilRead(left.read, { ...left.set, gone: () => !there })
  await new Promise(setImmediate)
  there = false
  for (const ms of [2000, 8000]) await left.over(ms)
  assert.deepEqual([await gone, left.count(), left.told], [null, 1, []], 'not for a page that was left')

  // what the player does with it: one note for each check, taken away by the card that comes
  const player = read('ui/components/learn/CourseSlatePlayer.jsx')
  const load = player.slice(player.indexOf('const loadCard = useCallback'), player.indexOf('loadCardRef.current = loadCard'))
  assert.match(load, /catch \(error\) \{[\s\S]*?refused = true/, 'a board that refuses the new question')
  assert.match(load, /setOldAt\(\(had\) => \(\{ \.\.\.had, \[pathStepId\]: refused \? card\.assessment\.attempt : null \}\)\)/)
  assert.match(player, /late: \(\) => setOldAt\(\(had\) => \(\{ \.\.\.had, \[checkAt\]: view\.attempt \}\)\)/)
  assert.match(player, /oldAt\[checkAt\] === view\.attempt \? \{ say: CARD_WORDS\.oldQuestion \}/)
})
