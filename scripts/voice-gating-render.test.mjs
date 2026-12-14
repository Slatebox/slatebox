// Who gets the mic, rendered (posture-1214 coverage P2-1: voice-composer.test.mjs checks this only as source text).
// The message box every conversation shares (ConversationComposer, with useVoiceAvailable and the lazy
// VoiceControl) is mounted with the app's own JSX, React and MUI under jsdom, Meteor stood in for
// (scripts/pay-sheet-render-hooks.mjs). The mic shows only for a signed-in person with an account, where an
// administrator left voice on (ai.surfaces.status) and the server says voice is there (voice.status):
//   - a guest (an anonymous account): no mic, and voice.status is never asked
//   - a member where an administrator turned voice (or the agent) off: no mic, never asked
//   - a member where voice is on but not set up: no mic
//   - a member where voice is on and set up: the mic
// Run: node --test scripts/voice-gating-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

// The world each case sets: who is signed in, the administrator's switches, and what voice.status answers.
const world = { user: null, surfaces: null, status: { available: false }, asked: [] }
globalThis.__paySheetTest = {
  settings: { public: {} },
  userId: () => world.user?._id ?? null,
  user: () => world.user,
  subscribe: () => ({ ready: () => true, stop() {} }),
  watch: () => () => {},
  collections: { aiSurfacesStatus: (id) => (id === 'status' ? world.surfaces : null) },
  call: async (name, input) => {
    world.asked.push([name, input])
    if (name === 'voice.status') return world.status
    return null
  },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { ConversationComposer } = await import('../web/app/imports/ui/components/ConversationPanel.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const inputRef = React.createRef()
  await act(async () => {
    root.render(h(ConversationComposer, {
      shareId: 'share1', inputRef, value: '', onChange() {}, onSubmit() {}, hold: null, canSubmit: true,
      placeholder: 'Ask Slatebox', voice: { surface: 'voice.chat', shareId: 'share1', run: async () => '' },
    }))
  })
  // the lazy VoiceControl chunk and voice.status's answer
  for (let i = 0; i < 20 && !host.querySelector('[data-voice-start]') && host.querySelector('[data-composer-voice]'); i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const MEMBER = { _id: 'member', isAnonymous: false, profile: { firstName: 'Mo' } }
const GUEST = { _id: 'guest', isAnonymous: true, profile: {} }
const ON = { _id: 'status', aiEnabled: true, surfaces: { 'voice.chat': { enabled: true, message: null } } }
// Booleans, never the element: a failing assert that prints a jsdom element walks the whole window and hangs.
const shows = (host, selector) => host.querySelector(selector) !== null
const asksVoice = () => world.asked.filter(([name]) => name === 'voice.status')

function given({ user, surfaces = ON, status = { available: true } }) {
  Object.assign(world, { user, surfaces, status, asked: [] })
}

test('a member where voice is on and set up gets the mic, asked for this conversation\'s part', { timeout: 10_000 }, async () => {
  given({ user: MEMBER })
  const { host, done } = await mount()
  assert.equal(shows(host, '[data-composer-voice]'), true, 'the voice slot is in the message box')
  const mic = host.querySelector('[data-voice-start]')
  assert.ok(mic, 'the mic button renders')
  assert.match(mic.getAttribute('aria-label'), /\S/)
  assert.deepEqual(asksVoice(), [['voice.status', { surface: 'voice.chat' }]])
  await done()
})

test('a guest gets no mic, and voice.status is never asked', { timeout: 10_000 }, async () => {
  given({ user: GUEST })
  const { host, done } = await mount()
  assert.equal(shows(host, '[data-composer-voice]'), false, '[data-composer-voice] is shown')
  assert.equal(shows(host, '[data-voice-start]'), false, '[data-voice-start] is shown')
  assert.deepEqual(asksVoice(), [])
  // the box itself is there: a guest still types
  assert.equal(shows(host, 'textarea'), true, 'the message box is there')
  await done()
})

test('signed out: no mic, never asked', { timeout: 10_000 }, async () => {
  given({ user: null })
  const { host, done } = await mount()
  assert.equal(shows(host, '[data-voice-start]'), false, '[data-voice-start] is shown')
  assert.deepEqual(asksVoice(), [])
  await done()
})

test('a member where an administrator turned voice off (or the agent off) gets no mic, and voice.status is never asked', { timeout: 10_000 }, async () => {
  for (const surfaces of [
    { _id: 'status', aiEnabled: true, surfaces: { 'voice.chat': { enabled: false, message: 'Voice is off on this server.' } } },
    { _id: 'status', aiEnabled: false, message: 'The agent is off on this server.' },
  ]) {
    given({ user: MEMBER, surfaces })
    const { host, done } = await mount()
    assert.equal(shows(host, '[data-composer-voice]'), false, JSON.stringify(surfaces))
    assert.equal(shows(host, '[data-voice-start]'), false, '[data-voice-start] is shown')
    assert.deepEqual(asksVoice(), [])
    await done()
  }
})

test('a member where voice is on but the server has nothing to talk with gets no mic', { timeout: 10_000 }, async () => {
  given({ user: MEMBER, status: { available: false, code: 'unavailable', message: 'Voice is not set up on this server yet.' } })
  const { host, done } = await mount()
  assert.equal(asksVoice().length, 1)
  assert.equal(shows(host, '[data-composer-voice]'), false, '[data-composer-voice] is shown')
  assert.equal(shows(host, '[data-voice-start]'), false, '[data-voice-start] is shown')
  await done()
})
