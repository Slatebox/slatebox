import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'

// The card form follows the payment session, not Stripe.js after it (launch sweep 2026-12-03: 7-9 s
// from "Get Slatebox Pro" to the card form). Stripe.js is asked for as the sheet opens, while the
// server makes the session, or earlier (warmPayments: the account menu, /pro), with a preconnect to
// the processor's origins. A server that takes no payments in the app never fetches any of it.
// Renders the real PaySheetHost → PaySheet → ProPane → StripeCheckout against the counted stand-in SDK.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = name => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLIFrameElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = query => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(check, label, ms = 4000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (check()) return; await wait(10) } // eslint-disable-line no-await-in-loop
  assert.fail(`timed out waiting for ${label}`)
}

const world = { loadStripe: 0, loadAt: [], checkouts: 0, answeredAt: [], checkoutMs: 300 }
const element = () => {
  const handlers = {}
  return { mount() { setTimeout(() => (handlers.ready || []).forEach(f => f({})), 20) }, on(e, f) { (handlers[e] ||= []).push(f) }, off() {}, update() {}, destroy() {}, focus() {} }
}
const session = { total: { subtotal: { amount: '$5.00' }, taxExclusive: { amount: '$0.00' }, total: { amount: '$5.00' } }, tax: { status: 'requires_address' }, status: { type: 'open' }, canConfirm: false }
const pub = { stripe: { inApp: true, publishableKey: 'pk_test_warm' }, payments: { cloud: true }, baseUrl: 'http://localhost' }
globalThis.__paySheetTest = {
  settings: { public: pub },
  userId: () => 'u1',
  user: () => ({ _id: 'u1', isAnonymous: false }),
  subscribe: () => ({ ready: () => true }),
  watch() { return () => {} },
  async call(name) {
    if (name.endsWith('checkout')) {
      world.checkouts += 1
      await wait(world.checkoutMs)
      world.answeredAt.push(Date.now())
      return { ui: 'elements', clientSecret: `cs_test_${world.checkouts}_secret`, sessionId: `cs_test_${world.checkouts}` }
    }
    if (name.endsWith('summary')) return { proState: null, credits: { draftsPerMonth: 300, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, topUpAmounts: [1000] }
    return null
  },
  async loadStripe() {
    world.loadStripe += 1
    world.loadAt.push(Date.now())
    return {
      elements() {}, registerAppInfo() {}, handleNextAction: async () => ({}),
      initCheckoutElementsSdk() {
        return { loadActions: async () => ({ type: 'success', actions: { getSession: () => session } }), on() {}, changeAppearance() {}, loadFonts() {}, createPaymentElement: element, createExpressCheckoutElement: element }
      },
    }
  },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { Provider } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const Host = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { preconnectStripe, STRIPE_ORIGINS } = await import('../web/app/imports/ui/components/billing/pay/stripe-hints.mjs')

const h = React.createElement
let openSheet = null
function Opener() { openSheet = Host.usePaySheet().open; return null }
async function mountApp() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  flushSync(() => root.render(h(Provider, null, h(ThemeProvider, { theme: createTheme() }, h(MemoryRouter, { initialEntries: ['/'] }, h(Host.default, null, h(Opener)))))))
  await wait(20)
  return { unmount: () => { root.unmount(); host.remove() } }
}
after(() => win.close())

const hints = () => [...document.head.querySelectorAll('link[rel="preconnect"]')].map(l => l.getAttribute('href'))
const stage = () => document.querySelector('[data-pay-stage]')?.getAttribute('data-pay-stage')

test('the preconnect hints name only the processor\'s two origins, once each', () => {
  const doc = new JSDOM('<!doctype html><html><head></head><body></body></html>').window.document
  assert.deepEqual([...STRIPE_ORIGINS], ['https://js.stripe.com', 'https://api.stripe.com'])
  assert.equal(preconnectStripe(doc), 2)
  assert.equal(preconnectStripe(doc), 0, 'never twice')
  assert.deepEqual([...doc.head.querySelectorAll('link[rel="preconnect"]')].map(l => [l.href, l.crossOrigin]), [['https://js.stripe.com/', 'anonymous'], ['https://api.stripe.com/', 'anonymous']])
  assert.equal(preconnectStripe(null), 0)
})

test('a server without in-app payments warms nothing: no Stripe.js, no hints', async () => {
  pub.payments = { cloud: false }
  Host.warmPayments()
  Host.warmPayments({ idle: true })
  pub.payments = { cloud: true }
  pub.stripe = { inApp: false, publishableKey: 'pk_test_warm' }
  Host.warmPayments()
  await wait(250)
  pub.stripe = { inApp: true, publishableKey: 'pk_test_warm' }
  assert.equal(world.loadStripe, 0, 'the payment SDK is never fetched')
  assert.deepEqual(hints(), [], 'no preconnect on a page nobody pays on here')
})

test('opening the sheet asks for Stripe.js while the server is still making the session', async () => {
  const app = await mountApp()
  assert.deepEqual(hints(), [], 'mounting the app root warms nothing')
  assert.equal(world.loadStripe, 0)
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  assert.deepEqual(hints(), [...STRIPE_ORIGINS], 'the preconnects go in with the click')
  await until(() => world.checkouts === 1, 'the session asked for')
  await until(() => world.loadStripe === 1, 'Stripe.js asked for')
  assert.equal(world.answeredAt.length, 0, 'Stripe.js was asked for before the session came back')
  // the price shows at once, with a skeleton where the card field will be
  assert.match(document.querySelector('[data-pay-totals]')?.textContent || '', /\$5/)
  await until(() => stage() === 'ready', 'the card form')
  assert.ok(world.loadAt[0] < world.answeredAt[0])
  assert.equal(world.loadStripe, 1, 'one fetch of the SDK per page')
  app.unmount()
})

test('warming again (menu, /pro, another open) fetches nothing twice and adds no second hint', async () => {
  Host.warmPayments({ idle: true })
  Host.warmPayments()
  await wait(250)
  assert.equal(world.loadStripe, 1)
  assert.deepEqual(hints(), [...STRIPE_ORIGINS])
})

test('the payment session never queues behind the sheet\'s summary read on the server', () => {
  const server = readFileSync(new URL('../web/app/server/metering/meteor.js', import.meta.url), 'utf8')
  const summary = server.slice(server.indexOf("async 'meter.summary'() {"))
  assert.match(summary.slice(0, 400), /this\.unblock\(\)/)
})
