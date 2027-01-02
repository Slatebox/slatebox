// Send feedback for someone not signed in, rendered (2026-12-18: on a public slate the button was a link to another site,
// in a new tab, and no dialog opened). The app's own button and dialog, React and MUI under jsdom: the button opens the
// dialog; opening and typing make no account; Send makes one guest, then sends; a refused send is tried again as the same
// guest; a server that takes no guests says so and links the contact form; the title's X is inline and closes it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/feedback-signed-out-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { existsSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('/imports/')) for (const ext of ['', '.mjs', '.js', '.jsx']) {
      const file = app + specifier + ext
      if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'localStorage', 'sessionStorage'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const CLOUD = { cloud: true, central: true, email: '', guest: false, guests: true, admin: false, registered: false }
let calls = []
let userId = null
let options = CLOUD
let refuse = {}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => userId, user: () => (userId ? { _id: userId, isAnonymous: true } : null), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  loginWithToken: (token, done) => { calls.push(['login', token]); userId = 'guest1'; done() },
  call: async (name, arg) => {
    calls.push([name, arg, userId])
    if (refuse[name]) throw Object.assign(new Error('refused'), refuse[name])
    if (name === 'feedback.options') return { ...options }
    if (name === 'users.createAnonymous') return { token: 'guest-token' }
    if (name === 'feedback.send') return { id: 'f1', to: 'slatebox', received: true }
    throw new Error(`no answer for ${name}`)
  },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { default: FeedbackButton } = await import('../web/app/imports/ui/components/feedback/FeedbackButton.jsx')
const { default: FeedbackDialog } = await import('../web/app/imports/ui/components/feedback/FeedbackDialog.jsx')
const { bottomWanting } = await import('../web/app/imports/api/client/bottom-popups.mjs')
const { FEEDBACK_NO_GUESTS, FEEDBACK_WORDS } = await import('../web/app/imports/api/common/feedback.mjs')
const h = React.createElement

const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
const $ = (selector) => document.querySelector(selector)
const click = async (el) => { assert.ok(el, 'something to press'); await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) }); await settle() }
const type = async (text) => {
  const box = $('[data-feedback-text]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, text)
    box.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  await settle()
}
const names = () => calls.map(([name]) => name)
async function signedOut(t, given = CLOUD) {
  calls = []; userId = null; options = given; refuse = {}
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => { root.render(h(Provider, { store: createStore() }, h(FeedbackButton), h(FeedbackDialog))) })
  const button = $('[data-feedback-button]')
  assert.equal(button.tagName, 'BUTTON', 'a button, not a link off the page')
  none($('[data-feedback-dialog]'))
  await click(button)
  assert.ok($('[data-feedback-dialog]'), 'the dialog opens')
}

test('signed out: the dialog opens, and only Send makes a guest, then sends as that guest', async (t) => {
  await signedOut(t)
  await type('The minimap is lovely')
  assert.deepEqual(names(), ['feedback.options'], 'opening and typing make no account')
  await click($('[data-feedback-send="slatebox"]'))
  assert.deepEqual(names(), ['feedback.options', 'users.createAnonymous', 'login', 'feedback.send'])
  const [, input, as] = calls.at(-1)
  assert.equal(as, 'guest1', 'sent signed in as the guest')
  assert.equal(input.text, 'The minimap is lovely')
  assert.equal(input.to, 'slatebox')
  assert.equal($('[data-feedback-sent]').textContent, FEEDBACK_WORDS.thanksSlatebox)
})

test('a refused send keeps the words and is tried again as the same guest; too many guests says when to try again', async (t) => {
  await signedOut(t)
  await type('Keep me')
  refuse = { 'users.createAnonymous': { error: 'too-many-requests', details: { timeToReset: 45_000 } } }
  await click($('[data-feedback-send="slatebox"]'))
  assert.match($('[role="alert"]').textContent, /Too many new guests were started from this network just now\. Try again in 45 seconds/)
  assert.ok(!names().includes('feedback.send'), 'nothing is sent without an account')
  refuse = { 'feedback.send': { error: 'rate_limited', reason: 'You have sent a lot of feedback today. Try again tomorrow.' } }
  await click($('[data-feedback-send="slatebox"]'))
  assert.match($('[role="alert"]').textContent, /Try again tomorrow/)
  assert.equal($('[data-feedback-text]').value, 'Keep me')
  refuse = {}
  await click($('[data-feedback-send="slatebox"]'))
  assert.equal(names().filter((n) => n === 'login').length, 1, 'one guest')
  assert.ok($('[data-feedback-sent]'))
})

// feedback.send has its own DDP limit, with the same error code as the guest limit (server/feedback/meteor.js): its
// refusal is about sending, for a guest just made and for a member, and never says new guests were the trouble.
test('feedback.send refused for sending too fast says that, not that too many guests were started', async (t) => {
  const reason = 'Error, too many requests. Please slow down. You must wait 43 seconds before trying again.'
  for (const who of [null, 'member1']) {
    await signedOut(t)
    userId = who
    await type('Keep me')
    refuse = { 'feedback.send': { error: 'too-many-requests', reason, details: { timeToReset: 42_500 } } }
    await click($('[data-feedback-send="slatebox"]'))
    assert.equal($('[role="alert"]').textContent, reason)
    assert.equal($('[data-feedback-text]').value, 'Keep me')
    await click($('[data-feedback-close]'))
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) }) // the dialog's fade
  }
})

test('someone with an account, guest or member, sends as themselves: no guest is made over them', async (t) => {
  await signedOut(t)
  userId = 'member1'
  await type('As me')
  await click($('[data-feedback-send="slatebox"]'))
  assert.deepEqual(names(), ['feedback.options', 'feedback.send'])
  assert.equal(calls.at(-1)[2], 'member1')
})

test('a double click sends once, as one guest', async (t) => {
  await signedOut(t)
  await type('Once')
  const send = $('[data-feedback-send="slatebox"]')
  await act(async () => { for (let i = 0; i < 2; i += 1) send.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
  await settle()
  assert.deepEqual(names(), ['feedback.options', 'users.createAnonymous', 'login', 'feedback.send'])
})

test('a server that takes no guests says so and links the contact form: no form that could only fail', async (t) => {
  await signedOut(t, { ...CLOUD, cloud: false, guests: false })
  assert.equal($('[data-feedback-no-guests]').textContent, FEEDBACK_NO_GUESTS.text)
  none($('[data-feedback-text]'))
  assert.equal($('[data-feedback-dialog] a[href]').getAttribute('href'), 'https://slatebox.com/contact/')
})

test('the X is inline with the title and closes it; open, every popup at the foot waits', async (t) => {
  await signedOut(t)
  assert.ok(bottomWanting().includes('feedback'))
  const x = $('[data-feedback-close]')
  assert.ok(x.parentElement === $('#feedback-title').parentElement, 'one row')
  assert.equal(x.getAttribute('aria-label'), 'Close')
  assert.equal($('#feedback-title').textContent, FEEDBACK_WORDS.title, "the dialog's name is the title alone")
  await click(x)
  assert.ok(!bottomWanting().includes('feedback'), 'and their turn comes back')
})
