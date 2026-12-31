// A learner's answers to a quiz on a slate, from the move until the server has them: the app's own hook and strip under jsdom,
// over a line that can be away. What is kept in the browser is that person's alone, goes to the attempt it was given in, once,
// and goes with their Sign out.
// Run: node --import ./scripts/one-engine.mjs --test scripts/quiz-answers-kept.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = class { observe() {} disconnect() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const QUESTIONS = [
  { type: 'single', prompt: 'Which came first?', choices: ['The oven', 'The door'], answer: 'The door' },
  { type: 'single', prompt: 'Who painted it?', choices: ['The baker', 'The miller'], answer: 'The baker' },
]
const quiz = (questions = QUESTIONS) => buildQuizBoard({ title: 'Mill Street', mode: 'graded', questions }).workshop
const [Q1, Q2] = quiz().quiz.questions
const put = (question, choice) => ({ cardId: question.cards[0], laneId: question.lanes[choice], index: 0 })

// ---- the server as learn.* answers it, and a line to it that can be away -------------------------------------------
let who = 'ava', away = false, waiting = [], calls = [], attempts = [], refuses = null
const refusal = (error, reason = error) => Object.assign(new Error(reason), { error, reason })
function answerOf(name, input, userId) {
  calls.push([name.slice(6), userId])
  if (refuses?.[name]) throw refuses[name]
  const mine = attempts.filter((one) => one.userId === userId)
  const view = ({ userId: _whose, ...one }) => structuredClone(one)
  if (name === 'learn.attempts') return { attempts: mine.map(view) }
  if (name === 'learn.startAttempt') {
    let open = mine.find((one) => one.state === 'open')
    if (!open) attempts.push(open = { userId, attemptId: `${userId}-${mine.length + 1}`, n: mine.length + 1, rev: 1, state: 'open', placements: [], perQuestion: null })
    return view(open)
  }
  const at = mine.find((one) => one.attemptId === input.attemptId)
  if (!at) throw refusal('not_found')
  if (name === 'learn.answer') {
    if (at.state !== 'open') throw refusal('attempt_submitted')
    if (at.rev !== input.rev) throw refusal('stale')
    Object.assign(at, { rev: at.rev + 1, placements: structuredClone(input.placements) })
  } else if (name === 'learn.submit') Object.assign(at, { state: 'submitted', score: 1, max: 2, scoreText: '1 of 2', perQuestion: [] })
  else return null
  return view(at)
}
// (with the line away a call waits, as Meteor's do; `line.back()` lets them through, and a page that went takes its own along)
const call = (name, input = {}) => new Promise((done, no) => {
  const userId = who, run = () => { try { done(answerOf(name, input, userId)) } catch (error) { no(error) } }
  if (away === true || away === name) waiting.push(run); else run()
})
let record = null
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => who, user: () => ({ _id: who }), subscribe: () => ({ ready: () => true }), watch: () => () => {}, collections: { creativeSlateStates: () => record }, call }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: useComponentTaking } = await import('../web/app/imports/ui/components/learn/useComponentTaking.js')
const { default: CheckBar } = await import('../web/app/imports/ui/components/learn/CheckBar.jsx')
const { createAnswerSync } = await import('../web/app/imports/api/common/learn/check-taking.mjs')
const { NOT_SAVED_GONE, dropAnswers, laidOn, ownPlacements } = await import('../web/app/imports/api/common/learn/own-placements.mjs')
const { forgetWordsHere, hasAnswers, wordsBack } = await import('../web/app/imports/api/common/clear-browser-storage.mjs')

const wait = async (ms = 60) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)) }) }
let taken = null, root = null
function Page() { taken = useComponentTaking({ shareId: 's', enabled: true }); return taken.taking ? React.createElement(CheckBar, { check: taken }) : null }
async function open(questions) {
  record = { _id: 's', shareId: 's', boardId: 'main', canEdit: false, model: { kind: 'workshop', workshop: quiz(questions) } }
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root.render(React.createElement(Page)) })
  await wait()
}
/** The page goes: what it had on the way and never got through is gone with it. */
async function close() { await act(async () => { root.unmount() }); document.body.innerHTML = ''; waiting = [] }
const line = { cut() { away = true }, async back() { away = false; const all = waiting; waiting = []; await act(async () => { all.forEach((run) => run()) }); await wait() } }
/** The chip of a question put in one of its columns, on the board as this person sees it. */
async function answer(question, choice) {
  while (taken.qid !== question.qid) { const to = question === Q1 ? -1 : 1; await act(async () => { taken.turn(to) }) } // eslint-disable-line no-await-in-loop
  const seen = taken.check.view(record.model.workshop), cardId = question.cards[0], laneId = question.lanes[choice]
  await act(async () => { taken.check.onMove({ ...seen, cards: seen.cards.map((card) => (card.id === cardId ? { ...card, laneId } : card)) }, { cardId, laneId }) })
  await wait(10)
}
const shown = () => Object.fromEntries((taken.attempt?.placements ?? []).map(({ cardId, laneId }) => [cardId, laneId]))
const held = (userId = 'ava', n = 0) => Object.fromEntries((attempts.filter((one) => one.userId === userId).at(n - 1 < 0 ? -1 : n - 1)?.placements ?? []).map(({ cardId, laneId }) => [cardId, laneId]))
const both = (a, b) => ({ [Q1.cards[0]]: Q1.lanes[a], [Q2.cards[0]]: Q2.lanes[b] })
const said = () => { if (taken.said) assert.equal(document.querySelector('[data-check-said]')?.textContent, taken.said, 'the strip says it'); return taken.said }
const kept = () => Object.keys(localStorage).filter((key) => key.startsWith('slatebox:answers:'))
const NOT_SUBMITTED = 'An answer could not be saved just now, so nothing was submitted. Try again.'
const NOT_SAVED = 'An answer you gave last time could not be saved, so check your answers before you submit.'
test.beforeEach(() => { who = 'ava'; away = false; waiting = []; calls = []; attempts = []; refuses = null; localStorage.clear(); wordsBack('ava') })
test.afterEach(async () => { if (root) await close(); root = null })

test('an answer given with the line away is there when the quiz opens again, on the page and on the server', async () => {
  await open(); await answer(Q1, 1)
  line.cut(); await answer(Q2, 0)
  await close(); away = false
  await open()
  assert.deepEqual(shown(), both(1, 0))
  assert.deepEqual(held(), both(1, 0))
  assert.equal(said(), '')
  assert.deepEqual(kept(), [], 'nothing is kept once the server has it')
  assert.equal(attempts.length, 1, 'the same attempt goes on')
})

test('several moves in one silence: the last of each question counts', async () => {
  await open()
  line.cut(); await answer(Q1, 0); await answer(Q2, 1); await answer(Q1, 1); await answer(Q2, 0)
  await close(); away = false
  await open()
  assert.deepEqual([shown(), held()], [both(1, 0), both(1, 0)])
})

test('the first of them got through and its answer did not come back: what came after it still counts', async () => {
  await open()
  line.cut(); await answer(Q1, 0)
  attempts[0].placements = [put(Q1, 0)]; attempts[0].rev = 2
  await answer(Q1, 1)
  await close(); away = false
  await open()
  assert.deepEqual(held(), { [Q1.cards[0]]: Q1.lanes[1] })
  assert.equal(said(), '')
})

test('with the line back on the same page nothing is kept and nothing is sent twice', async () => {
  await open(); line.cut(); await answer(Q1, 1); await answer(Q2, 0)
  assert.equal(kept().length, 1)
  await line.back()
  assert.deepEqual(held(), both(1, 0))
  assert.deepEqual(kept(), [])
  const sent = calls.filter(([name]) => name === 'answer').length
  await close(); await open()
  assert.equal(calls.filter(([name]) => name === 'answer').length, sent)
})

test('the answer that comes back for the first move leaves the second kept', async () => {
  await open(); line.cut(); await answer(Q1, 1); await answer(Q2, 0)
  // the first gets through, the next one is on its way as the page goes
  const [first] = waiting; waiting = []
  await act(async () => { first() }); await wait(10)
  await close(); away = false
  await open()
  assert.deepEqual(held(), both(1, 0))
})

test('somebody else at this computer sees and sends none of it; the first person finds it again', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  who = 'ben'; await open()
  assert.deepEqual([shown(), held('ben'), said()], [{}, {}, ''])
  assert.ok(calls.every(([name, userId]) => userId !== 'ben' || name !== 'answer'))
  await close()
  who = 'ava'; await open()
  assert.deepEqual(held('ava'), { [Q1.cards[0]]: Q1.lanes[1] })
})

test('signed out: their answers go with their other words, nobody else\'s, and a page still open writes none again', async () => {
  localStorage.setItem('slatebox:answers:avalon:s:main', '{}')
  await open(); line.cut(); await answer(Q1, 1)
  assert.equal(kept().length, 2)
  forgetWordsHere({ local: localStorage, session: sessionStorage, userId: 'ava', everyone: true })
  assert.deepEqual(kept(), ['slatebox:answers:avalon:s:main'])
  await answer(Q2, 0)
  assert.deepEqual(kept(), ['slatebox:answers:avalon:s:main'])
})

test('handed in elsewhere meanwhile: graded once, the next attempt starts empty, and they are told', async () => {
  await open(); await answer(Q1, 1); line.cut(); await answer(Q2, 0); await close(); away = false
  answerOf('learn.submit', { attemptId: 'ava-1' }, 'ava')
  await open()
  assert.deepEqual([held('ava', 1), held('ava', 2), shown()], [{ [Q1.cards[0]]: Q1.lanes[1] }, {}, {}])
  assert.equal(attempts[0].state, 'submitted')
  assert.equal(calls.filter(([name]) => name === 'submit').length, 1)
  assert.equal(said(), NOT_SAVED)
  await close(); await open()
  assert.equal(said(), '', 'told once')
})

test('handed in with that answer in it: nothing is lost and nothing is said', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  Object.assign(attempts[0], { placements: [put(Q1, 1)], rev: 2 })
  answerOf('learn.submit', { attemptId: 'ava-1' }, 'ava')
  await open()
  assert.deepEqual([shown(), said(), kept()], [{}, '', []])
})

test('the same question answered again on another device: that one stays, and they are told; the other question still counts', async () => {
  await open(); await answer(Q1, 0); line.cut(); await answer(Q1, 1); await answer(Q2, 0); await close(); away = false
  Object.assign(attempts[0], { placements: [], rev: 5 })
  await open()
  assert.deepEqual(held(), { [Q2.cards[0]]: Q2.lanes[0] })
  assert.equal(said(), NOT_SAVED)
})

test('a question that is no longer in the quiz: the rest goes, and they are told', async () => {
  await open(); line.cut(); await answer(Q1, 1); await answer(Q2, 0); await close(); away = false
  await open(QUESTIONS.slice(0, 1))
  assert.deepEqual(held(), { [Q1.cards[0]]: Q1.lanes[1] })
  assert.equal(said(), NOT_SAVED)
})

test('refused by the server: they are told, and it is not tried for ever', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  refuses = { 'learn.answer': refusal('invalid_request', 'Not a column of this question.') }
  await open()
  assert.deepEqual([shown(), said(), kept()], [{}, NOT_SAVED, []])
})

const TIMES = { 'a server that restarts': refusal(500, 'Internal server error'), 'no reply in time': new Error('timeout'), 'too many requests': refusal('rate_limited'), 'a code nobody knows': refusal('something_else') }
for (const [what, error] of Object.entries(TIMES)) test(`${what} as a kept answer is sent: it stays, on the page and here, and nothing is said as lost`, async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  refuses = { 'learn.answer': error }
  await open()
  assert.deepEqual([shown(), held(), said(), kept().length], [{ [Q1.cards[0]]: Q1.lanes[1] }, {}, '', 1])
  const tried = calls.filter(([name]) => name === 'answer').length
  await wait(200)
  assert.equal(calls.filter(([name]) => name === 'answer').length, tried, 'it is not sent again and again')
  await close(); await open(); await close(); refuses = null; await open()
  assert.deepEqual([shown(), held(), said(), kept()], [{ [Q1.cards[0]]: Q1.lanes[1] }, { [Q1.cards[0]]: Q1.lanes[1] }, '', []])
})

test('what is answered next takes the waiting answer along; Submit too, and it grades nothing while they cannot be sent', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  refuses = { 'learn.answer': refusal(500, 'Internal server error') }
  await open(); await answer(Q2, 0)
  assert.deepEqual([shown(), held(), said()], [both(1, 0), {}, 'Internal server error'])
  await act(async () => { await taken.submit() })
  assert.deepEqual([shown(), attempts[0].state, said(), calls.some(([name]) => name === 'submit')], [both(1, 0), 'open', NOT_SUBMITTED, false])
  refuses = null
  await act(async () => { await taken.submit() })
  assert.deepEqual([held(), attempts[0].state, said(), kept()], [both(1, 0), 'submitted', '', []])
})

test('the server is well again as the next question is answered: both are there', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  refuses = { 'learn.answer': refusal(500) }
  await open(); refuses = null; await answer(Q2, 0); await wait()
  assert.deepEqual([held(), kept()], [both(1, 0), []])
})

test('a real no after such a time: they are told, and it goes', async () => {
  for (const code of ['not_found', 'forbidden', 'attempt_submitted']) {
    localStorage.clear(); attempts = []; refuses = null
    await open(); line.cut(); await answer(Q1, 1); await close(); away = false
    refuses = { 'learn.answer': refusal(500) }; await open(); await close()
    refuses = { 'learn.answer': refusal(code) }; await open()
    assert.deepEqual([shown(), said(), kept()], [{}, NOT_SAVED, []], code)
    await close()
  }
})

test('somebody else signs in while the quiz is opening: nothing of the first is sent or said to them', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close()
  calls = []; away = true; await open(); who = 'ben'; await line.back()
  assert.deepEqual([shown(), said(), calls.filter(([name]) => name === 'answer'), kept().length], [{}, '', [], 1])
  assert.equal(taken.attempt?.attemptId, 'ben-1', 'their own attempt')
  await close(); who = 'ava'; await open()
  assert.deepEqual(held(), { [Q1.cards[0]]: Q1.lanes[1] })
})

test('the quiz cannot be opened just now: the answer waits for the next time', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  refuses = { 'learn.startAttempt': refusal('rate_limited') }
  await open()
  assert.equal(kept().length, 1)
  await close(); refuses = null; await open()
  assert.deepEqual(held(), { [Q1.cards[0]]: Q1.lanes[1] })
})

test('after a week it is let go; a browser that keeps nothing answers as before', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  const [key] = kept(), row = JSON.parse(localStorage.getItem(key))
  localStorage.setItem(key, JSON.stringify({ ...row, at: Date.now() - 8 * 24 * 60 * 60 * 1000 }))
  assert.equal(hasAnswers(localStorage, 'ava'), false, 'a Sign out does not wait for it')
  await open()
  assert.deepEqual([held(), kept()], [{}, []])
  await close()
  const real = Object.getOwnPropertyDescriptor(win, 'localStorage') ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(win), 'localStorage')
  Object.defineProperty(win, 'localStorage', { get() { throw new Error('blocked') }, configurable: true })
  try { await open(); await answer(Q1, 1); assert.deepEqual(held(), { [Q1.cards[0]]: Q1.lanes[1] }) } finally { Object.defineProperty(win, 'localStorage', real) }
})

test('a slate closed to them: what waits for its quizzes goes, and the window that says so says it', async () => {
  await open(); line.cut(); await answer(Q1, 1)
  localStorage.setItem('slatebox:answers:ava:s:b2', '{}'); localStorage.setItem('slatebox:answers:ava:s2:main', '{}'); localStorage.setItem('slatebox:answers:ben:s:main', '{}')
  assert.equal(dropAnswers({ storage: localStorage, userId: 'ava', shareId: 's' }), true)
  assert.deepEqual(kept().sort(), ['slatebox:answers:ava:s2:main', 'slatebox:answers:ben:s:main'])
  assert.equal(dropAnswers({ storage: localStorage, userId: 'ava', shareId: 's' }), false)
  assert.deepEqual([dropAnswers({ storage: null, userId: 'ava', shareId: 's' }), dropAnswers({ storage: localStorage, userId: null, shareId: 's' })], [false, false])
  assert.equal(NOT_SAVED_GONE, 'An answer you gave there last time could not be saved.')
  const leave = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8').split('async function leaveWithoutAccess')[1].split('\n  }\n')[0]
  const at = leave.indexOf("if (told.action === 'OK' && !waits && dropAnswers({ storage: browserStorage('localStorage'), userId: Meteor.userId(), shareId: id }))")
  assert.ok(at > leave.indexOf('waits = waiting') && at < leave.indexOf('confirmService.show('), 'once it is known that nothing opens it, before the window')
})

test('a Sign out asks about answers that wait, as about other changes', async () => {
  await open(); line.cut(); await answer(Q1, 1)
  assert.deepEqual(['ava', 'av', 'ben', null].map((userId) => hasAnswers(localStorage, userId)), [true, false, false, false])
  assert.equal(hasAnswers(null, 'ava'), false)
  await line.back()
  assert.equal(hasAnswers(localStorage, 'ava'), false)
  const client = readFileSync(new URL('../web/app/imports/api/client/signOut.js', import.meta.url), 'utf8')
  assert.match(client, /const answersWait = \(\) => hasAnswers\(storage\(\), deviceUserId\(\)\)\nconst unsavedHere = .*\|\| answersWait\(\) \|\|/)
})

test('what waits is said at every change, with what the server may hold; a reset leaves a move that was still behind', async () => {
  const said = [], sends = []
  const sync = createAnswerSync({ send: (input) => new Promise((done) => { sends.push({ input, done }) }), reread: async () => null, onWaiting: (answers) => said.push(answers && [answers.before, answers.placements]) })
  const a = [put(Q1, 0)], b = [put(Q1, 1)], c = [put(Q1, 1), put(Q2, 0)], turn = () => new Promise((r) => { setTimeout(r, 5) })
  const answered = async (rev) => { const { input, done } = sends.at(-1); done({ attemptId: 'x', rev, state: 'open', placements: input.placements }); await turn() }
  sync.reset({ attemptId: 'x', rev: 1, state: 'open', placements: [] })
  assert.deepEqual(said, [], 'an attempt as the server has it waits for nothing')
  sync.move(a); sync.move(b)
  assert.deepEqual(said.splice(0), [[[[]], a], [[[], a], b]])
  await answered(2)
  assert.deepEqual(said.splice(0), [[[a], b]])
  await answered(3)
  assert.deepEqual(said.splice(0), [null])
  sync.move(a); sync.move(c); said.length = 0
  sync.reset(null)
  await answered(4)
  assert.deepEqual(said, [], 'the answer to the first is none to the second')
})

test('answers of an earlier page that cannot be sent just now: a move made meanwhile goes with them at once, and once taken a move is a move', async () => {
  const sends = [], told = [], waits = [], turn = () => new Promise((r) => { setTimeout(r, 5) })
  let again = null
  const sync = createAnswerSync({ send: (input) => new Promise((done, no) => { sends.push({ input, done, no }) }), reread: async () => { throw again }, onRefused: (error) => told.push(error.error), onWaiting: (one) => waits.push(one) })
  const a = [put(Q1, 0)], c = [put(Q1, 0), put(Q2, 0)]
  sync.reset({ attemptId: 'x', rev: 1, state: 'open', placements: [] })
  sync.move(a, null, { from: 'earlier' }); sync.move(c)
  sends[0].no(refusal(500)); await turn()
  assert.deepEqual([sends.length, sends[1]?.input.placements, told], [2, c, []])
  sends[1].done({ attemptId: 'x', rev: 2, state: 'open', placements: c }); await turn()
  sync.move(a); sends[2].no(refusal(500)); await turn()
  assert.deepEqual([sync.current().placements, told.splice(0), waits.at(-1)], [c, [500], null], 'their own move goes back, and they are told')
  // the attempt moved on, and it cannot be read just now
  again = refusal(500)
  sync.move(a, null, { from: 'earlier' }); sends[3].no(refusal('stale')); await turn()
  assert.deepEqual([sync.current().placements, told.splice(0), waits.at(-1)?.placements], [a, [500], a])
  again = refusal('not_found')
  const idle = sync.idle(); sends[4].no(refusal('stale'))
  assert.deepEqual([await idle, sync.current().placements, told, waits.at(-1)], [false, c, ['not_found'], null])
})

test('Submit pressed while the last move is on its way, and that move does not get through: nothing is submitted, both answers stay, and they are told', async () => {
  for (const error of [refusal(500, 'Internal server error'), new Error('timeout'), refusal('rate_limited')]) {
    attempts = []; refuses = null; away = false; calls = []
    await open(); await answer(Q1, 1); away = 'learn.answer'; await answer(Q2, 0)
    let pressed; await act(async () => { pressed = taken.submit() })
    refuses = { 'learn.answer': error }
    await line.back(); await act(async () => { await pressed })
    assert.deepEqual([attempts[0].state, calls.some(([name]) => name === 'submit'), shown(), said(), kept().length], ['open', false, both(1, 0), NOT_SUBMITTED, 1])
    refuses = null
    await act(async () => { await taken.submit() })
    assert.deepEqual([attempts[0].state, held(), said(), kept()], ['submitted', both(1, 0), '', []], 'Submit again, and both are graded')
    await close()
  }
})

test('the page goes after such a Submit: both answers are there when the quiz opens again', async () => {
  await open(); await answer(Q1, 1); away = 'learn.answer'; await answer(Q2, 0)
  let pressed; await act(async () => { pressed = taken.submit() })
  refuses = { 'learn.answer': refusal(500) }
  await line.back(); await act(async () => { await pressed })
  await close(); refuses = null; await open()
  assert.deepEqual([held(), attempts[0].state, said()], [both(1, 0), 'open', ''])
})

test('the server says no to the last move as Submit waits for it: nothing is submitted without it, and its reason is said', async () => {
  await open(); await answer(Q1, 1); away = 'learn.answer'; await answer(Q2, 0)
  let pressed; await act(async () => { pressed = taken.submit() })
  refuses = { 'learn.answer': refusal('invalid_request', 'Not a column of this question.') }
  await line.back(); await act(async () => { await pressed })
  assert.deepEqual([attempts[0].state, calls.some(([name]) => name === 'submit'), shown(), said()], ['open', false, { [Q1.cards[0]]: Q1.lanes[1] }, 'Not a column of this question.'])
})

test('Submit pressed while kept answers are on their way says why it waits', async () => {
  await open(); line.cut(); await answer(Q1, 1); await answer(Q2, 0); await close()
  away = 'learn.answer'; await open()
  let pressed; await act(async () => { pressed = taken.submit() })
  refuses = { 'learn.answer': refusal(500, 'Internal server error') }
  await line.back(); await act(async () => { await pressed })
  assert.deepEqual([shown(), attempts[0].state, said(), kept().length], [both(1, 0), 'open', NOT_SUBMITTED, 1])
})

test('somebody else signs in as the first one\'s earlier attempts are asked for: nothing is said to them', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close(); away = false
  attempts[0].state = 'submitted'
  away = 'learn.attempts'; await open(); who = 'ben'; await line.back()
  assert.deepEqual([said(), kept().length], ['', 1])
})

test('a column the question no longer has: that answer is not laid, the others are', () => {
  const board = quiz(), kept = { attemptId: 'x', at: 1, before: [[]], placements: [{ ...put(Q1, 0), laneId: 'gone' }, put(Q2, 1)] }
  assert.deepEqual(laidOn(kept, [], board), { placements: [put(Q2, 1)], lost: true })
  const same = []
  assert.equal(laidOn({ ...kept, placements: [] }, same, board).placements, same, 'nothing to lay: the very same list')
  // (the numbers of the places may differ, the order in a column counts)
  assert.deepEqual(laidOn({ ...kept, placements: [put(Q2, 1)] }, [{ ...put(Q2, 1), index: 4 }], board), { placements: [{ ...put(Q2, 1), index: 4 }], lost: false })
})

test('two tabs at one quiz: what one has settled is not the other\'s', () => {
  const at = (page) => ownPlacements({ storage: localStorage, userId: 'ava', shareId: 's', boardId: 'main', page }), one = at('p1'), two = at('p2')
  one.keep({ attemptId: 'x', before: [[]], placements: [put(Q1, 0)] })
  const read = two.waiting()
  two.settled()
  assert.equal(kept().length, 1)
  one.keep({ attemptId: 'x', before: [[]], placements: [put(Q1, 1)] })
  localStorage.setItem(kept()[0], JSON.stringify({ ...JSON.parse(localStorage.getItem(kept()[0])), at: read.at + 1 }))
  two.drop(read)
  assert.deepEqual(two.waiting().placements, [put(Q1, 1)], 'kept since it was read')
  one.settled()
  assert.deepEqual(kept(), [])
})

test('the page is still theirs as somebody else is signed in: nothing more is kept for either', async () => {
  await open(); line.cut(); who = 'ben'; await answer(Q1, 1)
  assert.deepEqual(kept(), [])
})

test('a move made while kept answers are on their way is said as a move if it is refused', async () => {
  await open(); line.cut(); await answer(Q1, 1); await close()
  away = 'learn.answer'; await open()
  assert.deepEqual(shown(), { [Q1.cards[0]]: Q1.lanes[1] }, 'drawn at once')
  await answer(Q2, 0)
  refuses = { 'learn.answer': refusal('attempt_submitted', 'That attempt was submitted.') }
  await line.back()
  assert.equal(said(), 'That attempt was submitted.')
})
