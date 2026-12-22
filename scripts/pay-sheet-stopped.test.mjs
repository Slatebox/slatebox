// A payment window that breaks never forgets a payment and never repeats one (2026-12-21). The real PaySheetHost, PaySheet,
// state machine and guard under jsdom, against the server's real session code (open-payments.mjs, wallet-stripe.mjs) with
// Stripe Checkout as a stand-in that counts charges. Only the card form and the Welcome are stand-ins: they break when the
// test says so.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { CLOSE_AFTER_MS, initialSheet, sheetReducer, stoppedPay } from '../web/app/imports/ui/components/billing/pay/sheet-machine.mjs'
import { onePayment, pendingStatus } from '../web/app/server/open-payments.mjs'
import { startTopUp } from '../web/app/server/wallet-stripe.mjs'
import { emptyWallet } from '../web/app/server/metering/ledger.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { memoryOpenPayments, standInCheckout } from './fixtures/stripe-checkout.mjs'

const STAND_INS = { './StripeCheckout': '__card', './Welcome': '__welcome' }
registerHooks({ resolve: (spec, context, next) => (STAND_INS[spec] ? { url: `data:text/javascript,export default (props) => globalThis.${STAND_INS[spec]}(props); export const stripeFor = async () => null; export const confirmWithBank = null`, shortCircuit: true } : next(spec, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLIFrameElement', 'SVGElement', 'DocumentFragment', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'CustomEvent', 'Event']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.sbPage = { note() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// the server: a person's top-ups, as server/methods/wallet.js makes and confirms them
let checkout = null
let store = null
let balance = null // sessions credited
let asked = []
let tokens = 0
const NOTHING = { status: 'pending' }
const server = {
  'wallet.createTopUp': ({ amountCents, attemptId, ui }) => startTopUp({
    stripe: checkout.stripe, customerFor: async () => 'cus_1', settled: async (_, id) => balance.has(id),
    one: (purchase) => onePayment({ stripe: checkout.stripe, store, newToken: () => `t${tokens += 1}` }, purchase),
  }, { user: { _id: 'u1' }, walletId: 'user:u1', wallet: emptyWallet(), settings: DEFAULT_METERING.topUp, amountCents, ui, attemptId, baseUrl: 'http://localhost', inApp: true }),
  async 'wallet.confirmTopUp'({ sessionId, close = false }) {
    asked.push({ sessionId, close })
    const session = await checkout.stripe.checkout.sessions.retrieve(sessionId)
    if (session.payment_status !== 'paid') return { status: await pendingStatus({ stripe: checkout.stripe, store }, { purchase: 'topup:user:u1:u1', session, close }) }
    balance.add(sessionId)
    return { status: 'paid', amountCents: 1000, balanceCents: 1000 * balance.size }
  },
  'meter.summary': () => ({ topUpAmounts: [1000, 2500], balanceCents: 0 }),
}
globalThis.__paySheetTest = {
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  userId: () => 'u1',
  user: () => ({ _id: 'u1', isAnonymous: false, emails: [{ address: 'u1@example.com', verified: true }] }),
  subscribe: () => ({ ready: () => true }),
  watch: () => () => {},
  loadStripe: async () => null,
  async call(name, args) {
    if (!server[name]) return null
    try {
      return await server[name](args)
    } catch (error) {
      throw error.reason ? Object.assign(new Error(error.reason), { error: error.error, reason: error.reason, details: error.details }) : error
    }
  },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
await import('../web/app/imports/ui/components/billing/pay/PaySheet.jsx')
const Host = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
test.after(() => win.close())

let broken = false
let card = null // the card form as last drawn, and the way its Pay goes: card.pay(confirm)
globalThis.__card = (props) => {
  if (broken) throw new Error('x')
  card = props
  if (!props.clientSecret) return h('div', { 'data-card': 'loading' })
  return h('div', { 'data-card': props.clientSecret }, props.error && h('p', { role: 'alert' }, props.error.message), h('button', { disabled: props.confirming }, 'Pay'))
}
globalThis.__welcome = (props) => { if (broken) throw new Error('x'); return h('div', { 'data-welcome': '' }, props.copy.title, h('button', { onClick: props.onPrimary }, props.copy.button)) }

const realNow = Date.now
let ahead = 0
Date.now = () => realNow() + ahead

const body = win.document.body
const one = (selector) => body.querySelector(selector)
const line = () => one('[data-part-stopped]')?.textContent
const pressIn = (where, name) => act(async () => [...body.querySelectorAll(`${where} button`)].find((b) => (b.getAttribute('aria-label') || b.textContent) === name).click())
async function until(check, label, ms = 5000) {
  const end = realNow() + ms
  while (realNow() < end) { if (check()) return; await wait(20) } // eslint-disable-line no-await-in-loop
  assert.fail(`timed out: ${label}`)
}
const PAID = (id) => ({ type: 'success', session: { id, status: { type: 'complete', paymentStatus: 'paid' } } })
const DECLINED = { type: 'error', error: { code: 'paymentFailed', message: 'Your card was declined.' } }

function newServer() {
  checkout = standInCheckout()
  store = memoryOpenPayments()
  balance = new Set()
  asked = []
}
async function page(t) {
  broken = false
  ahead = 0
  card = null
  let open = null
  let retried = 0
  function Opener() { open = Host.usePaySheet().open; return null }
  const atoms = createStore()
  const at = body.appendChild(win.document.createElement('div'))
  const root = createRoot(at, { onCaughtError() {} })
  await act(async () => root.render(h(Provider, { store: atoms }, h(MemoryRouter, { initialEntries: ['/profile'] }, h(Host.default, null, h(Opener))))))
  const p = {
    state: () => atoms.get(Host.paySheetAtom),
    retried: () => retried,
    toast: () => atoms.get(globalMessage)?.text,
    open: () => act(async () => open({ action: 'topup', retry: () => { retried += 1 } })),
    async openToPay() { await p.open(); await until(() => one('[data-card^="cs_"]'), 'the card form'); return one('[data-card]').getAttribute('data-card').replace('_secret', '') },
    /** Pay pressed; the processor's answer comes through what this returns. */
    async pay() {
      const { onPay, onResult, onThrew } = card
      await act(async () => onPay())
      return { answers: (result) => act(async () => onResult(result, {})), throws: () => act(async () => onThrew(new Error('x'))) }
    },
    breaks: async () => { broken = true; await act(async () => atoms.set(Host.paySheetAtom, (now) => ({ ...now }))) },
    closeLine: async () => { await pressIn('[data-part-stopped]', 'Close'); assert.ok(!line()); broken = false },
    end: async () => { if (!at.isConnected) return; await act(async () => root.unmount()); at.remove() },
  }
  t.after(p.end)
  return p
}
const CHECKING = "The payment window stopped working. Your payment may still be going through. We're checking."
const checkingPane = () => {
  const pane = one('[data-pay-blocked="checking"]')
  if (!pane) return false
  assert.equal(pane.textContent, "Your payment may still be going through. We're checking.")
  assert.ok(!one('[data-card]'), 'no Pay button')
  return true
}

test('it breaks before the card is sent: closed and opened again, it is the same payment, charged once', async (t) => {
  newServer()
  const p = await page(t)
  const first = await p.openToPay()
  await p.breaks()
  assert.match(line(), /^The payment window stopped working\. Try again, or reload the page\./)
  await p.closeLine()
  ahead = 5 * 60_000 // minutes later
  assert.equal(await p.openToPay(), first, 'the same session')
  assert.equal(checkout.calls.create, 1)
  const processor = await p.pay()
  checkout.charge(first)
  await processor.answers(PAID(first))
  await until(() => one('[data-welcome]')?.textContent.startsWith('$10 is in your balance'), 'the Welcome')
  assert.deepEqual(checkout.charges, [first])
  await p.end()
})

test('it breaks while the card is charged, and the charge went through: closed and opened again, it says so, charged once', async (t) => {
  newServer()
  const p = await page(t)
  const id = await p.openToPay()
  await p.pay()
  await p.breaks()
  assert.equal(line(), CHECKING)
  assert.doesNotMatch(line(), /Try again/)
  await p.closeLine()
  await p.open()
  assert.ok(checkingPane(), 'the same payment, no Pay button')
  checkout.charge(id)
  await until(() => one('[data-welcome]'), 'the answer')
  assert.equal(one('[data-welcome]').textContent, '$10 is in your balanceDone')
  assert.deepEqual(checkout.charges, [id])
  assert.equal(checkout.calls.create, 1)
  await pressIn('[data-welcome]', 'Done')
  assert.equal(p.retried(), 1, 'what they were doing goes on')
  await p.end()
})

test('it breaks while the card is charged, and nothing arrived: it may be paid again only once the first can never be', async (t) => {
  newServer()
  const p = await page(t)
  const first = await p.openToPay()
  const lost = await p.pay()
  await p.breaks()
  await p.closeLine()
  await p.open()
  assert.ok(checkingPane())
  await until(() => asked.length > 1, 'the server is asked')
  assert.ok(checkingPane(), 'not known yet: still no Pay button')
  assert.ok(asked.every(({ close }) => !close), 'the bank\'s own window has its time')
  assert.equal(checkout.sessions.get(first).status, 'open')
  // closed and opened again: the same payment still
  await pressIn('[data-pay-stage]', 'Close')
  await p.open()
  assert.ok(checkingPane())
  ahead = CLOSE_AFTER_MS + 1
  await until(() => one('[data-card^="cs_"]'), 'the card form')
  assert.equal(checkout.sessions.get(first).status, 'expired')
  assert.equal(one('[data-card] [role="alert"]').textContent, 'Your last payment did not go through. Nothing was charged.')
  const second = one('[data-card]').getAttribute('data-card').replace('_secret', '')
  const processor = await p.pay()
  // the first one's request arrives at last: it charges nothing, and its answer is not taken for this one's
  assert.throws(() => checkout.charge(first), /expired/)
  await lost.answers(DECLINED)
  await lost.throws()
  assert.equal(p.state().stage, 'confirming')
  checkout.charge(second)
  await processor.answers(PAID(second))
  await until(() => one('[data-welcome]')?.textContent.endsWith('Done'), 'the Welcome')
  assert.deepEqual(checkout.charges, [second])
  await p.end()
})

test('it breaks after the charge succeeded: closed and opened again, it is confirmed, charged once', async (t) => {
  newServer()
  const p = await page(t)
  const id = await p.openToPay()
  const processor = await p.pay()
  checkout.charge(id)
  const confirm = server['wallet.confirmTopUp']
  server['wallet.confirmTopUp'] = async () => NOTHING // the server does not have it yet
  await processor.answers(PAID(id))
  assert.equal(p.state().stage, 'finalizing')
  await p.breaks()
  assert.equal(line(), CHECKING)
  await p.closeLine()
  await p.open()
  assert.ok(checkingPane())
  server['wallet.confirmTopUp'] = confirm
  await until(() => one('[data-welcome]'), 'the Welcome')
  assert.deepEqual(checkout.charges, [id])
  assert.equal(checkout.calls.create, 1)
  await p.end()
})

test('the line left up, or closed for good: the payment is still asked about, and Done is said', async (t) => {
  for (const closed of [false, true]) {
    newServer()
    const p = await page(t)
    const id = await p.openToPay()
    await p.pay()
    await p.breaks()
    if (closed) await p.closeLine()
    checkout.charge(id)
    await until(() => p.toast(), 'the toast')
    assert.equal(p.toast(), 'Your balance is topped up.')
    assert.ok(!line())
    assert.equal(p.retried(), 1)
    await p.end()
  }
})

test('the server cannot be reached: the payment is not given up, and nothing can be paid', async (t) => {
  newServer()
  const p = await page(t)
  const id = await p.openToPay()
  await p.pay()
  await p.breaks()
  await p.closeLine()
  checkout.down = true
  await p.open()
  ahead = CLOSE_AFTER_MS + 1
  await wait(2500)
  assert.ok(checkingPane())
  checkout.down = false
  checkout.charge(id)
  await until(() => one('[data-welcome]'), 'the answer')
  assert.deepEqual(checkout.charges, [id])
  await p.end()
})

test('the card\'s answer comes after the window broke: refused says nothing was charged, and it may be paid again', async (t) => {
  newServer()
  const p = await page(t)
  const first = await p.openToPay()
  const processor = await p.pay()
  await p.breaks()
  await processor.answers(PAID(first))
  assert.equal(line(), CHECKING)
  await processor.answers(DECLINED)
  assert.equal(line(), 'The payment window stopped working. Nothing was charged.')
  await p.closeLine()
  const second = await p.openToPay()
  assert.notEqual(second, first)
  assert.equal(checkout.sessions.get(first).status, 'expired', 'the first can never be charged now')
  await p.end()
})

test('the page reloaded during a payment: the server says one is open, and it is shown, not a new one', async (t) => {
  newServer()
  const before = await page(t)
  const id = await before.openToPay()
  await before.pay()
  checkout.charge(id, 'processing')
  await before.end()
  const p = await page(t)
  await p.open()
  await until(checkingPane, 'the payment under way')
  assert.equal(checkout.calls.create, 1)
  Object.assign(checkout.sessions.get(id), { payment_status: 'paid' })
  await until(() => one('[data-welcome]'), 'the answer')
  assert.deepEqual(checkout.charges, [id])
  await p.end()
})

test('Try again on the line brings the window back as it was', async (t) => {
  newServer()
  const p = await page(t)
  const id = await p.openToPay()
  await p.breaks()
  broken = false
  await pressIn('[data-part-stopped]', 'Try again')
  assert.equal(one('[data-card]').getAttribute('data-card'), `${id}_secret`)
  assert.equal(checkout.calls.create, 1)
  await p.end()
})

test('a change in Your Pro, the hosted page, a saved card, and a payment the server has: each in its own words', () => {
  const at = (patch) => sheetReducer({ ...initialSheet, stage: 'confirming', ...patch }, { type: 'broke' })
  const change = at({ request: { action: 'manage' }, job: 'to-year' })
  assert.match(stoppedPay(change), /Your change may have gone through, so check Your Pro/)
  assert.equal(change.paid, null)
  assert.match(stoppedPay(at({ request: { action: 'pro' }, hosted: true })), /Nothing was charged/)
  assert.match(stoppedPay(at({ request: { action: 'card' }, session: { sessionId: 'cs_1' } })), /Your card may still be being saved\. We're checking\./)
  assert.equal(stoppedPay({ ...initialSheet, stage: 'welcome', confirmed: true, paid: { kind: 'pro' } }, 'Slatebox Pro is on.'), 'Slatebox Pro is on. The payment window stopped working.')
  for (const stage of ['account', 'preparing', 'retry', 'ready', 'blocked']) {
    const state = { ...initialSheet, stage, request: { action: 'pro' } }
    assert.equal(stoppedPay(state), null, stage)
    assert.equal(sheetReducer(state, { type: 'broke' }), state, stage)
  }
})

test('what is opened again takes up the choice that was made; another choice, or another pane, is its own', () => {
  const ready = { ...initialSheet, stage: 'ready', request: { action: 'pro', wallet: null }, choice: { interval: 'year' }, attemptId: 'a1', session: { sessionId: 'cs_1' } }
  const closed = sheetReducer(ready, { type: 'close', broken: true })
  const open = (event) => { const { choice, attemptId, request } = sheetReducer(closed, { type: 'open', attemptId: 'a2', inApp: true, ...event }); return [request.action, choice, attemptId] }
  assert.deepEqual(open({ request: { action: 'pro' }, choice: { interval: 'month' } }), ['pro', { interval: 'year' }, 'a1'])
  assert.deepEqual(open({ request: { action: 'pro' }, choice: { interval: 'month' }, picked: true }), ['pro', { interval: 'month' }, 'a2'])
  assert.deepEqual(open({ request: { action: 'business' }, choice: { interval: 'month' } }), ['business', { interval: 'month' }, 'a2'])
  assert.equal(sheetReducer(ready, { type: 'close' }).kept, null, 'closed by the person: a new payment next time')
})
