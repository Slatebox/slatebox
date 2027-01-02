// "Bring a teammate" stays away from a slate that already has the people it is for: a teacher's class slate, a slate in a
// shared project, one somebody is named on (everyday walk, 2026-12-24: it stood on a class slate while a student worked on
// it, and offered an edit link). The page's own card, rendered with React in jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/teammate-room.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'sessionStorage', 'localStorage', 'getComputedStyle']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const asked = []
let answer = null
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'teacher', user: () => ({ _id: 'teacher' }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, input) => { if (name !== 'slates.open') return null; asked.push(input); if (answer instanceof Error) throw answer; return { openTo: answer } },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
const { currentSlate, slatePrivacy } = await import('../web/app/imports/ui/jotai/atoms.js')
const { TEAMMATE_SETTLE_MS, teammateRoom } = await import('../web/app/imports/api/common/teammate-nudge.mjs')
const { default: TeammateNudge } = await import('../web/app/imports/ui/components/TeammateNudge.jsx')
const h = React.createElement
after(() => dom.window.close())

// The person's own private slate that an agent made for them: the card's soonest moment. Whether it is there after it.
async function cardFor(openTo) {
  answer = openTo
  asked.length = 0
  const store = createStore()
  store.set(currentSlate, { shareId: 'share1', userId: 'teacher', madeByAgent: 'Claude', nodes: [], options: { id: 's1', name: 'Fractions' } })
  store.set(slatePrivacy, { isPrivate: true, isPublic: false, isUnlisted: false })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/share1'] }, h(TeammateNudge)))))
  assert.deepEqual(asked, [], 'nobody is asked before the card would come')
  await act(() => new Promise((r) => setTimeout(r, TEAMMATE_SETTLE_MS + 400)))
  const there = Boolean(document.querySelector('[data-teammate-nudge]'))
  await act(async () => root.unmount())
  host.remove()
  return there
}

test('on a class slate, or any slate already shared with somebody, the card stays away; on one only its owner opens it comes', async () => {
  assert.equal(await cardFor(null), true, 'only its owner')
  assert.deepEqual(asked, [{ shareId: 'share1', openTo: true }], 'asked once')
  assert.equal(await cardFor('shared'), false, 'a class, a shared project or a named person')
  assert.deepEqual(asked, [{ shareId: 'share1', openTo: true }], 'asked once')
  assert.equal(await cardFor('link'), false, 'a project shared by its link')
  assert.equal(await cardFor(new Error('offline')), false, 'no answer: no card')
})

test('teammateRoom: a team\'s admins alone are nobody brought in; an answer about another slate counts for nothing', () => {
  assert.equal(teammateRoom({ shareId: 'a', openTo: 'admins' }, 'a'), true)
  assert.equal(teammateRoom({ shareId: 'b', openTo: null }, 'a'), false)
  assert.equal(teammateRoom({ shareId: 'a', openTo: undefined }, 'a'), false)
  assert.equal(teammateRoom(null, null), false)
})
