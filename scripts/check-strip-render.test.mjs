// Two quizzes on one slate, taken by somebody who may only read it: the app's own hook and strip under jsdom. Each quiz has
// an attempt of its own, is answered and handed in for itself, and the strip over the canvas is the one of the quiz in view.
// Run: node --import ./scripts/one-engine.mjs --test scripts/check-strip-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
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

const quiz = (title, prompt) => ({ kind: 'workshop', workshop: buildQuizBoard({ title, mode: 'graded', questions: [{ type: 'single', prompt, choices: ['One', 'Two'], answer: 'One' }] }).workshop })
const RETRO = { kind: 'workshop', workshop: { version: 1, title: 'Retro', lanes: [{ id: 'well', label: 'Went well' }], cards: [] } }
let records = [], calls = []
const attempts = new Map()
const opened = (boardId) => attempts.get(boardId) ?? attempts.set(boardId, { attemptId: `try-${boardId}`, boardId, n: 1, rev: 1, state: 'open', placements: [], perQuestion: [] }).get(boardId)
// the server as learn.* answers it: an attempt belongs to the board named with it (the first one where none is)
const server = async (name, input = {}) => {
  const boardId = input.boardId ?? 'main'
  if (name.startsWith('learn.')) calls.push([name.slice(6), boardId])
  if (name === 'learn.startAttempt') return { ...opened(boardId) }
  if (!['learn.answer', 'learn.submit'].includes(name)) return null
  const now = opened(boardId)
  if (input.attemptId !== now.attemptId) throw Object.assign(new Error('There is no attempt of yours by that id.'), { error: 'not_found' })
  attempts.set(boardId, name === 'learn.answer' ? { ...now, rev: now.rev + 1, placements: input.placements } : { ...now, state: 'submitted', score: 1, max: 1, scoreText: '1 of 1', perQuestion: [{ qid: 'q1', correct: true }] })
  return { ...attempts.get(boardId) }
}
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'reader', user: () => ({ _id: 'reader' }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  collections: { creativeSlateStates: (query) => (typeof query === 'string' ? records.find((one) => one._id === query) ?? null : records) }, call: server }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: useComponentTaking, useFurtherChecks } = await import('../web/app/imports/ui/components/learn/useComponentTaking.js')
const { default: CheckStrip } = await import('../web/app/imports/ui/components/learn/CheckStrip.jsx')

// A canvas of 1000 by 800 whose boards, 600 by 400 each, stand 1400 apart, as the slate places them.
const canvas = document.createElement('div'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
canvas.append(svg)
let left = 0
const rect = (x, y, width, height) => ({ left: x, top: y, right: x + width, bottom: y + height, width, height })
canvas.getBoundingClientRect = () => rect(0, 0, 1000, 800)
Object.defineProperties(canvas, { clientWidth: { value: 1000 }, clientHeight: { value: 800 } })
const wait = async () => { for (let i = 0; i < 4; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 60)) }) }
const look = async (x) => { left = x; svg.setAttribute('viewBox', `${x} 0 1000 800`); await wait() }
const strip = () => document.querySelector('[data-check-bar]')
const named = () => document.querySelector('[data-check-name]')?.textContent ?? null
let taken = []
// (as the page has them: the first board's, then one for each further board)
function Page({ ids }) {
  const options = { shareId: 's', enabled: true }
  const first = useComponentTaking(options)
  taken = [first, ...useFurtherChecks(ids, options)]
  const checks = taken.filter((one) => one.taking)
  return checks.length ? React.createElement(CheckStrip, { shareId: 's', checks, canvas }) : null
}
let root = null
async function open(models, canEdit = false) {
  if (root) await act(async () => { root.unmount() })
  document.body.innerHTML = ''; svg.innerHTML = ''; svg.removeAttribute('viewBox'); left = 0; calls = []; attempts.clear()
  records = models.map((model, i) => ({ _id: i ? `s:b${i + 1}` : 's', shareId: 's', boardId: i ? `b${i + 1}` : 'main', model, canEdit }))
  records.forEach(({ boardId }, i) => { const column = document.createElement('i'); column.setAttribute('data-node-id', `${i ? boardId + ':' : ''}column-a`); column.getBoundingClientRect = () => rect(i * 1400 - left + 20, 100, 600, 400); svg.append(column) })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root.render(React.createElement(Page, { ids: records.map((one) => one.boardId) })) })
  await wait()
}
/** The answer's chip dropped in its column on the board as this person sees it. */
const answer = async (slot) => {
  const { check } = taken[slot], seen = check.view(records[slot].model.workshop), chip = seen.cards[0], lane = seen.lanes.find(({ id }) => id !== chip.laneId)
  await act(async () => { await check.onMove({ ...seen, cards: seen.cards.map((card) => (card.id === chip.id ? { ...card, laneId: lane.id } : card)) }, { cardId: chip.id, laneId: lane.id }) })
  await wait()
}
const submit = async () => { await act(async () => { strip().querySelector('[data-check-submit]').click() }); await wait() }

test('two quizzes: each is answered and handed in for itself, and the strip is the one of the quiz in view', async () => {
  await open([quiz('Bread quiz', 'Which flour makes rye bread?'), quiz('Bike quiz', 'Which part turns the back wheel?')])
  assert.deepEqual(calls, [['startAttempt', 'main'], ['startAttempt', 'b2']])
  assert.equal(named(), 'Bread quiz')
  await look(1400)
  assert.equal(named(), 'Bike quiz')
  await answer(1)
  await submit()
  assert.deepEqual(calls.slice(2), [['answer', 'b2'], ['submit', 'b2']], 'nothing of the second quiz goes to the first')
  assert.equal(attempts.get('main').state, 'open')
  assert.ok(strip().textContent.includes('Score 1 of 1'), strip().textContent)
  await look(0)
  assert.equal(named(), 'Bread quiz')
  assert.ok(!strip().textContent.includes('Score 1 of 1'), 'the first is not handed in yet')
  await answer(0)
  await submit()
  assert.deepEqual(calls.slice(4), [['answer', 'main'], ['submit', 'main']])
  assert.ok(strip().textContent.includes('Score 1 of 1'))
  await look(1400)
  assert.ok(named() === 'Bike quiz' && strip().textContent.includes('Score 1 of 1'), 'and the second keeps its own')
  assert.equal(calls.length, 6, 'nothing is started again by looking')
})

test('away from both, no strip: neither quiz can be handed in by mistake', async () => {
  await open([quiz('Bread quiz', 'Which flour makes rye bread?'), quiz('Bike quiz', 'Which part turns the back wheel?')])
  await look(9000)
  assert.equal(strip(), null)
})

test('a quiz as the second board beside a retro is taken too', async () => {
  await open([RETRO, quiz('Bike quiz', 'Which part turns the back wheel?')])
  assert.deepEqual(calls, [['startAttempt', 'b2']])
  assert.equal(strip(), null, 'at the retro nothing is asked')
  await look(1400)
  assert.equal(named(), 'Bike quiz')
})

test('the only board of a slate: its strip stays wherever the view goes, without a name', async () => {
  await open([quiz('Bread quiz', 'Which flour makes rye bread?')])
  assert.deepEqual(calls, [['startAttempt', 'main']])
  await look(9000)
  assert.ok(strip())
  assert.equal(named(), null)
})

test('whoever edits the slate takes neither', async () => {
  await open([quiz('Bread quiz', 'Which flour makes rye bread?'), quiz('Bike quiz', 'Which part turns the back wheel?')], true)
  assert.deepEqual(calls, [])
  assert.equal(strip(), null)
})
