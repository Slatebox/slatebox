// The strip that says what a quiz asks its editor, on a slate of several boards, rendered: the app's own component under
// jsdom. It asks what the quiz in view asks and names it, follows the view, and is gone where no quiz is in view.
// Run: node --import ./scripts/one-engine.mjs --test scripts/question-strip-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { asksHere } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { phoneBannerSlate } from '../web/app/imports/ui/common/phoneView.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = class { observe() {} disconnect() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const quiz = (title, prompts) => ({ kind: 'workshop', workshop: buildQuizBoard({ title, mode: 'graded', questions: prompts.map((prompt) => ({ type: 'single', prompt, choices: ['One', 'Two'], answer: 'One' })) }).workshop })
const BREAD = ['Which flour makes rye bread?', 'How long does the dough rest?'], BIKES = ['Which part turns the back wheel?', 'What slows a bike down?']
const RETRO = { kind: 'workshop', workshop: { version: 1, title: 'Retro', lanes: [{ id: 'well', label: 'Went well' }], cards: [] } }
let boards = []
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'owner', user: () => ({ _id: 'owner' }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  collections: { creativeSlateStates: () => boards }, call: async () => { throw new Error('nothing is asked of the server') } }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
// as the page puts it over the slate: with the boards it holds
const { default: QuestionHere } = await import('../web/app/imports/ui/components/learn/QuestionHere.jsx')

// A canvas of 1000 by 800 whose boards, 600 by 400 each, stand 1400 apart, as the slate places them.
const canvas = document.createElement('div'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') // an HTML element would write viewBox in small letters
canvas.append(svg)
let left = 0, zoom = 1
const rect = (x, y, width, height) => ({ left: x, top: y, right: x + width, bottom: y + height, width, height })
canvas.getBoundingClientRect = () => rect(0, 0, 1000, 800)
Object.defineProperties(canvas, { clientWidth: { value: 1000 }, clientHeight: { value: 800 } })
const wait = async () => { for (let i = 0; i < 4; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 60)) }) }
const look = async (x, z = 1) => { left = x; zoom = z; svg.setAttribute('viewBox', `${x} 0 ${1000 / z} ${800 / z}`); await wait() }
const strip = () => document.querySelector('[data-question-strip] [aria-live]')?.textContent ?? null
const press = async (words) => { await act(async () => { [...document.querySelectorAll('[data-question-strip] button')].find((b) => b.textContent.includes(words)).click() }); await wait() }
let root = null
async function open(models) {
  if (root) await act(async () => { root.unmount() })
  document.body.innerHTML = ''; svg.innerHTML = ''; svg.removeAttribute('viewBox'); left = 0; zoom = 1
  boards = models.map((model, i) => ({ _id: i ? `s:b${i + 1}` : 's', shareId: 's', boardId: i ? `b${i + 1}` : 'main', model }))
  boards.forEach(({ boardId }, i) => { const column = document.createElement('i'); column.setAttribute('data-node-id', `${i ? boardId + ':' : ''}column-a`); column.getBoundingClientRect = () => rect((1400 * i - left) * zoom, 100 * zoom, 600 * zoom, 400 * zoom); svg.append(column) })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root.render(React.createElement(QuestionHere, { boards: models.map((model) => model.workshop), shareId: 's', canvas })) })
  await wait()
}

test('two quizzes: the strip asks what the quiz in view asks, names it, and keeps the question each was left at', async () => {
  await open([quiz('Bread quiz', BREAD), quiz('Bike quiz', BIKES)])
  assert.equal(strip(), `Bread quiz · Question 1 of 2: ${BREAD[0]}A: One · B: Two`)
  await press('Next question')
  assert.ok(strip().includes(BREAD[1]))
  await look(1400)
  assert.equal(strip(), `Bike quiz · Question 1 of 2: ${BIKES[0]}A: One · B: Two`)
  await look(0)
  assert.ok(strip().includes(BREAD[1]), 'back at the first: the question it was left at')
  await look(9000)
  assert.equal(strip(), null, 'no quiz in view')
})

test('both in view: the one that fills more of the screen', async () => {
  await open([quiz('Bread quiz', BREAD), quiz('Bike quiz', BIKES)])
  await look(500)
  assert.equal(strip(), null, 'a sixth of each: at neither')
  await look(500, 0.6)
  assert.ok(strip().startsWith('Bike quiz'), strip())
})

test('a quiz beside another board: its question stands over it alone', async () => {
  await open([quiz('Bread quiz', BREAD), RETRO])
  assert.ok(strip().includes(BREAD[0]))
  await look(1400)
  assert.equal(strip(), null, 'at the retro nothing is asked')
})

test('a quiz whose board says its question already: no other quiz\'s question over it', async () => {
  const own = quiz(BIKES[0], [BIKES[0]])
  await open([quiz('Bread quiz', BREAD), own])
  await look(1400)
  assert.equal(strip(), null)
})

test('the only board of a slate: its question stays wherever the view goes, without a name', async () => {
  await open([quiz('Bread quiz', BREAD)])
  await look(9000)
  assert.equal(strip(), `Question 1 of 2: ${BREAD[0]}A: One · B: Two`)
})

test('no quiz on the slate, or only one whose board says its question: nothing is asked over it', async () => {
  for (const models of [[RETRO], [RETRO, RETRO], [quiz(BIKES[0], [BIKES[0]])]]) { await open(models); assert.equal(strip(), null) }
})

test('on a phone no notice lies over the question, of one quiz or of two', () => {
  const [bread, bikes, retro] = [quiz('Bread quiz', BREAD), quiz('Bike quiz', BIKES), RETRO].map((model) => model.workshop)
  const notice = (boards) => phoneBannerSlate({ phone: true, loaded: true, embedded: false, learning: false, quiz: asksHere(boards), mode: { locked: true, offerEdit: true }, settling: false })
  assert.ok(notice([retro]), 'a slate that asks nothing has its notice')
  assert.deepEqual([notice([bread]), notice([bread, bikes]), notice([retro, bread, bikes])], [null, null, null])
})
