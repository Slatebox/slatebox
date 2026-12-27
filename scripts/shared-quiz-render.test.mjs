// A quiz opened by its link with nobody signed in, rendered: the app's own hook and strip under jsdom. The questions are
// read and turned with nothing asked of the server; one press makes one guest and starts their attempt at the question
// they are on; a class's slate, or a server without guests, says to sign in.
// Run: node --import ./scripts/one-engine.mjs --test scripts/shared-quiz-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { VISITOR_WORDS } from '../web/app/imports/api/common/learn/check-taking.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
let phone = false
win.matchMedia = (query) => ({ matches: phone, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const PROMPTS = ['Which came first in the shop on Mill Street?', 'Who painted the door?']
const { workshop } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [
  { type: 'single', prompt: PROMPTS[0], choices: ['The bread oven', 'The blue door'], answer: 'The blue door' },
  { type: 'single', prompt: PROMPTS[1], choices: ['The baker', 'The miller'], answer: 'The baker' },
] })
let calls = [], userId = null, refuse = null, late = null, resuming = false
const watchers = new Set(), changed = () => watchers.forEach((tell) => tell())
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => userId, user: () => (userId ? { _id: userId, isAnonymous: true } : null), subscribe: () => ({ ready: () => true }),
  watch: (tell) => { watchers.add(tell); return () => watchers.delete(tell) },
  collections: { creativeSlateStates: () => ({ canEdit: false, model: { kind: 'workshop', workshop } }) },
  loginWithToken: (token, done) => { userId = 'guest1'; changed(); done() },
  call: async (name) => {
    calls.push(name)
    if (refuse && name === 'users.createGuestFromLink') throw refuse
    if (name === 'users.createGuestFromLink') return { token: 'guest-token' }
    if (name === 'learn.startAttempt') { if (late) await late; if (!userId) throw Object.assign(new Error('no'), { error: 'unauthorized', reason: 'A sentence for a program' }); return { attemptId: 'a1', state: 'open', rev: 1, placements: [] } }
    throw new Error(`no answer for ${name}`)
  },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter, useLocation } = await import('../web/app/imports/ui/router.js')
const { default: useComponentTaking } = await import('../web/app/imports/ui/components/learn/useComponentTaking.js')
const { default: CheckBar } = await import('../web/app/imports/ui/components/learn/CheckBar.jsx')
const { Meteor } = await import('meteor/meteor')
Meteor.loggingIn = () => resuming
const h = React.createElement
let taken = null, at = null
function Page({ guestAnswers }) {
  taken = useComponentTaking({ shareId: '4a3f28d306', guestAnswers })
  at = useLocation()
  return h(CheckBar, { check: taken })
}
const settle = async () => { for (let i = 0; i < 8; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
const $ = (selector) => document.querySelector(selector)
const click = async (el) => { assert.ok(el, 'something to press'); await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) }); await settle() }
let root = null
async function open(guestAnswers) {
  const box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  await act(async () => { root.render(h(MemoryRouter, null, h(Page, { guestAnswers }))) })
  await settle()
}
beforeEach(async () => { if (root) await act(async () => { root.unmount() }); document.body.innerHTML = ''; calls = []; userId = null; refuse = null; phone = false; late = null; resuming = false })

test('opened signed out: the questions are read and turned, and nothing is asked of the server', async () => {
  await open(true)
  assert.deepEqual(calls, [])
  assert.equal($('[data-check-said]')?.textContent ?? '', '')
  assert.equal($('[data-check-wait]'), null, 'no attempt is being opened')
  assert.equal(taken.check.view(workshop).title, PROMPTS[0], 'the board is headed by the question')
  assert.equal($('[data-check-next]').disabled, false)
  await click($('[data-check-next]'))
  assert.equal(taken.check.view(workshop).title, PROMPTS[1])
  assert.equal($('[data-check-prev]').disabled, false)
  assert.equal($('[data-check-submit]'), null)
  assert.deepEqual(calls, [])
})

test('one press makes one guest, and their attempt starts at the question they are on', async () => {
  await open(true)
  await click($('[data-check-next]'))
  assert.equal($('[data-check-visitor]').textContent, VISITOR_WORDS.guest)
  await click($('[data-check-visitor]'))
  assert.deepEqual(calls, ['users.createGuestFromLink', 'learn.startAttempt'])
  assert.equal($('[data-check-visitor]'), null)
  assert.ok($('[data-check-submit]'))
  assert.equal(taken.index, 1)
})

test('a stored sign-in that is out of date: the attempt asked for meanwhile is refused late, and the visitor hears nothing of it', async () => {
  let refused = null
  late = new Promise((resolve) => { refused = resolve })
  resuming = true
  await open(true)
  assert.deepEqual(calls, ['learn.startAttempt'], 'asked while they were being signed in')
  resuming = false
  await act(async () => { changed() })
  await settle()
  assert.equal($('[data-check-visitor]').textContent, VISITOR_WORDS.guest)
  refused()
  await settle()
  assert.equal($('[data-check-said]')?.textContent ?? '', '')
  assert.equal($('[data-check-visitor]').textContent, VISITOR_WORDS.guest)
  assert.equal($('[data-check-submit]'), null)
})

test('a chip dropped before that goes back, and the strip says what to press', async () => {
  await open(true)
  let kept = null
  await act(async () => { kept = taken.check.onMove(taken.check.view(workshop), { cardId: 'q1-answer', laneId: 'c1' }) })
  assert.equal(kept, false)
  assert.equal($('[data-check-said]').textContent, VISITOR_WORDS.first)
  assert.deepEqual(calls, [])
})

test('no guest there: one plain sentence and Sign in, back to this slate after', async () => {
  await open(false)
  assert.ok($('[data-check-bar]').textContent.includes(VISITOR_WORDS.why))
  assert.equal($('[data-check-visitor]').textContent, 'Sign in')
  assert.equal($('[data-check-next]').disabled, false)
  await click($('[data-check-visitor]'))
  assert.equal(at.pathname + at.search, '/login?slate=4a3f28d306')
  assert.deepEqual(calls, [])
})

test('a guest that could not be made: plain words, and the button stays', async () => {
  refuse = Object.assign(new Error('no'), { error: 'unauthorized', reason: 'A sentence for a program' })
  await open(true)
  await click($('[data-check-visitor]'))
  assert.equal($('[data-check-said]').textContent, VISITOR_WORDS.refused)
  assert.ok($('[data-check-visitor]'))
  assert.deepEqual(calls, ['users.createGuestFromLink'])
})

test('on a phone the strip asks the question whole, as the page\'s heading', async () => {
  phone = true
  await open(true)
  assert.equal($('[data-check-question][role="heading"]').textContent, PROMPTS[0])
  await click($('[data-check-next]'))
  assert.equal($('[data-check-question]').textContent, PROMPTS[1])
})
