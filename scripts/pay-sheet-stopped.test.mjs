// The payment window breaks while money may be moving (review of the crash guard, 2026-12-21): nobody pays twice for it, a
// payment that went through still says so, and the line never says less than it knows. The real PaySheetHost, state machine
// and guard under jsdom; the window itself (PaySheet.jsx) is one that breaks when the test says so.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { initialSheet, sheetReducer, stoppedPay } from '../web/app/imports/ui/components/billing/pay/sheet-machine.mjs'

registerHooks({ resolve: (spec, context, next) => (spec === './PaySheet' ? { url: 'data:text/javascript,export default (props) => globalThis.__sheet(props)', shortCircuit: true } : next(spec, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'CustomEvent', 'Event']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
win.sbPage = { note() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let server = null // what the server answers about the payment
let asked = []
let sheet = null // the window's props, as last drawn
let broken = false
globalThis.__sheet = (props) => { if (broken && props.state.stage !== 'closed') throw new Error('x'); sheet = props; return props.state.stage === 'closed' ? null : h('div', { 'data-sheet': props.state.stage }) }
globalThis.__paySheetTest = {
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  userId: () => 'u1',
  user: () => ({ _id: 'u1', isAnonymous: false, emails: [{ address: 'u1@example.com', verified: true }] }),
  subscribe: () => ({ ready: () => true }),
  watch: () => () => {},
  loadStripe: async () => null,
  async call(name, args) {
    if (/confirm/i.test(name)) { asked.push(args.sessionId); return server }
    return null
  },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
const Host = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
test.after(() => win.close())

let open = null
function Opener() { open = Host.usePaySheet().open; return null }
async function mount() {
  broken = false
  asked = []
  server = { status: 'pending' }
  sheet = null
  const store = createStore()
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at, { onCaughtError() {} })
  await act(async () => root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/profile'] }, h(Host.default, null, h(Opener))))))
  const say = (event) => act(async () => sheet.dispatch(event))
  return {
    say,
    state: () => store.get(Host.paySheetAtom),
    toast: () => store.get(globalMessage)?.text,
    line: () => at.querySelector('[data-part-stopped]'),
    press: (name) => act(async () => [...at.querySelectorAll('[data-part-stopped] button')].find((one) => (one.getAttribute('aria-label') || one.textContent) === name).click()),
    async pay(action = 'pro', retry = null) {
      await act(async () => open({ action, retry, choice: { interval: 'month' } }))
      await wait(20)
      await say({ type: 'session', attemptId: sheet.state.attemptId, ui: 'elements', clientSecret: 'cs_1_secret', sessionId: 'cs_1' })
      await say({ type: 'pay' })
      assert.equal(sheet.state.stage, 'confirming')
    },
    breaks: async () => { broken = true; await act(async () => store.set(Host.paySheetAtom, (now) => ({ ...now }))) },
    end: () => act(async () => root.unmount()),
  }
}
const PAID = { type: 'success', session: { id: 'cs_1', status: { type: 'complete', paymentStatus: 'paid' } } }
const DECLINED = { type: 'error', error: { code: 'paymentFailed', message: 'Your card was declined.' } }

test('it breaks while the card is charged: the line says the payment may have gone through, no second one starts, and the server is asked', async () => {
  const page = await mount()
  let retried = 0
  const retry = () => { retried += 1 }
  await page.pay('pro', retry)
  await page.breaks()
  assert.match(page.line().textContent, /^The payment window stopped working\. Your payment may have gone through, so check your account before you pay again\./)
  assert.doesNotMatch(page.line().textContent, /Try again/, 'nothing to try: the card\'s answer is gone with the window')
  // the same button again: no new attempt while the line is unread
  broken = false
  const before = page.state()
  await act(async () => open({ action: 'pro', retry }))
  assert.equal(page.state(), before)
  // the server has it after all: said, the request runs, the line goes
  server = { status: 'active' }
  await wait(1200)
  assert.deepEqual(asked, ['cs_1'], 'this payment\'s own session')
  assert.equal(page.toast(), 'Slatebox Pro is on.')
  assert.equal(retried, 1)
  assert.ok(!page.line())
  await page.end()
})

test('the line read and closed: the payment is still asked about, and the window opens again', async () => {
  const page = await mount()
  await page.pay('topup')
  await page.breaks()
  await page.press('Close')
  assert.ok(!page.line())
  server = { status: 'paid', amountCents: 1000 }
  await wait(1200)
  assert.deepEqual(asked, ['cs_1'])
  assert.equal(page.toast(), 'Your balance is topped up.')
  broken = false
  await act(async () => open({ action: 'topup' }))
  await wait(20)
  assert.equal(page.state().stage, 'preparing')
  await page.end()
})

test('the card\'s answer comes after the window broke: refused says nothing was charged, paid is kept', async () => {
  const page = await mount()
  await page.pay()
  const { dispatch } = sheet
  await page.breaks()
  await act(async () => dispatch({ type: 'confirmed', result: PAID }))
  assert.match(page.line().textContent, /may have gone through/)
  await act(async () => dispatch({ type: 'confirmed', result: DECLINED }))
  assert.match(page.line().textContent, /^The payment window stopped working\. Nothing was charged\.$/)
  await wait(1200)
  assert.deepEqual(asked, [], 'nothing left to ask about')
  await page.end()
})

test('it breaks while the payment is being confirmed: Close keeps asking, and Done is still said', async () => {
  const page = await mount()
  await page.pay()
  await page.say({ type: 'confirmed', result: PAID })
  assert.equal(sheet.state.stage, 'finalizing')
  await page.breaks()
  assert.match(page.line().textContent, /Your payment may have gone through, so check your account before you pay again\./)
  await page.press('Close')
  assert.ok(!page.line())
  assert.deepEqual([page.state().stage, page.state().paid?.sessionId, page.state().retry], ['closed', 'cs_1', 'when-confirmed'])
  server = { status: 'active' }
  await wait(1200)
  assert.equal(page.toast(), 'Slatebox Pro is on.')
  await page.end()
})

test('before anything was paid it is the plain line, and Try again brings the window back as it was', async () => {
  const page = await mount()
  await act(async () => open({ action: 'pro' }))
  await wait(20)
  await page.breaks()
  assert.match(page.line().textContent, /^The payment window stopped working\. Try again, or reload the page\./)
  broken = false
  await page.press('Try again')
  assert.ok(win.document.querySelector('[data-sheet="preparing"]'))
  await page.end()
})

test('a change in Your Pro, the hosted page, a saved card, and a payment the server has: each in its own words', () => {
  const at = (patch) => sheetReducer({ ...initialSheet, stage: 'confirming', ...patch }, { type: 'broke' })
  const change = at({ request: { action: 'manage' }, job: 'to-year' })
  assert.match(stoppedPay(change), /Your change may have gone through, so check Your Pro/)
  assert.equal(change.paid, null)
  assert.match(stoppedPay(at({ request: { action: 'pro' }, hosted: true })), /Nothing was charged/)
  assert.match(stoppedPay(at({ request: { action: 'card' }, session: { sessionId: 'cs_1' } })), /Your card may have been saved/)
  assert.equal(stoppedPay({ ...initialSheet, stage: 'welcome', confirmed: true, paid: { kind: 'pro' } }, 'Slatebox Pro is on.'), 'Slatebox Pro is on. The payment window stopped working.')
  for (const stage of ['account', 'preparing', 'retry', 'ready', 'blocked']) {
    const state = { ...initialSheet, stage, request: { action: 'pro' } }
    assert.equal(stoppedPay(state), null, stage)
    assert.equal(sheetReducer(state, { type: 'broke' }), state, stage)
  }
})
