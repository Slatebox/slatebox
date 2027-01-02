import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

// The pay sheet makes one payment session and one Payment Element per open (owner report 2026-11-24:
// Link's first code did not arrive; "Resend code" did). Each Payment Element the processor creates
// starts its own Link sign-in for the session's email and sends a code, so a second element (a
// remount: StrictMode, a changed key, a second session, the sheet remade) would replace the first
// code. This renders the real PaySheetHost → PaySheet → ProPane → StripeCheckout with the real
// @stripe/react-stripe-js provider against a stand-in SDK that counts what the sheet asks of it.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = name => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')

const dom = new JSDOM('<!doctype html><html><body><div id="react-target"></div></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLIFrameElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
let phone = false
win.matchMedia = query => ({ matches: phone && /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(check, label, ms = 4000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (check()) return; await wait(10) } // eslint-disable-line no-await-in-loop
  assert.fail(`timed out waiting for ${label}`)
}

// The world the stand-ins read: the server's answers, the account, and the counted SDK.
const world = {
  counts: null, sessions: 0, summaryMs: 0, accountReady: true, watchers: new Set(), failNext: 0, verified: true, refuse: null, guest: false,
  reset() {
    this.guest = false
    this.nobody = false
    this.team = undefined // the person's current team, where a case is about one
    this.answers = { 'wallet.charges': [] } // more of the server's answers, by method
    this.asked = [] // every call: [name, input]
    this.guestsMade = 0
    this.signin = { providers: [], passkeys: false, started: [], passkeyClicks: 0, emailAsked: [] }
    this.sessions = 0
    this.failNext = 0
    this.verified = true
    this.refuse = null
    this.counts = { loadStripe: 0, init: 0, initSecrets: [], paymentCreated: 0, paymentDestroyed: 0, expressCreated: 0, changeAppearance: 0, checkoutCalls: [] }
  },
}
world.reset()
const element = kind => {
  const handlers = {}
  return {
    mount() { setTimeout(() => (handlers.ready || []).forEach(f => f(kind === 'express' ? { availablePaymentMethods: { link: true } } : {})), 20) },
    on(e, f) { (handlers[e] ||= []).push(f) },
    off(e, f) { handlers[e] = (handlers[e] || []).filter(x => x !== f) },
    update() {},
    destroy() { if (kind === 'payment') world.counts.paymentDestroyed++ },
    focus() {},
  }
}
const session = {
  total: { subtotal: { amount: '$5.00' }, taxExclusive: { amount: '$0.00' }, total: { amount: '$5.00' } },
  tax: { status: 'requires_address' }, status: { type: 'open' }, canConfirm: false,
}
globalThis.__paySheetTest = {
  // Slatebox Cloud's public settings as its server writes them at start: payments.cloud is true only
  // with the signed Cloud key (server/cloud-lock.mjs; the last case here turns it off)
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test_sheet' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  // world.nobody: a visitor with no account at all, until the page makes a guest
  userId: () => (world.nobody ? null : 'u1'),
  makeGuest: async () => { world.guestsMade += 1; await wait(20); world.nobody = false; world.guest = true; rerunTrackers() },
  // a member whose email is confirmed: Business is paid only by one (teams/team-verify.mjs, arrival-team-verify.test.mjs)
  // world.guest: an anonymous account (account first: the sheet signs them in before any payment session)
  user: () => (world.nobody ? null : world.guest ? { _id: 'u1', isAnonymous: true, emails: [] } : { _id: 'u1', isAnonymous: false, orgId: world.team, emails: [{ address: 'u1@example.com', verified: world.verified }] }),
  // the account step's sign-in (account-signin.js), as the test drives it
  get signin() {
    const s = world.signin
    return {
      providers: s.providers,
      passkeys: s.passkeys,
      startProvider: (provider, options) => { s.started.push({ service: provider.service, ...options }) },
      passkey: () => { s.passkeyClicks += 1; return true },
      email: message => { s.emailAsked.push(message) },
    }
  },
  subscribe: () => ({ ready: () => world.accountReady }),
  watch(f) { world.watchers.add(f); return () => world.watchers.delete(f) },
  async call(name, args) {
    world.asked.push([name, args])
    if (name in world.answers) return world.answers[name]
    if (name.endsWith('checkout') || name.endsWith('createTopUp')) {
      world.counts.checkoutCalls.push(args)
      // a failure with no reason from the server (the network, a processor hiccup): a plain Error, no code
      if (world.failNext > 0) { world.failNext -= 1; await wait(10); throw new Error('socket hang up') }
      // a refusal with the server's code and reason (a Meteor.Error), as business.checkout and wallet top-ups refuse
      const refusal = typeof world.refuse === 'function' ? world.refuse(name) : world.refuse
      if (refusal) { await wait(10); throw Object.assign(new Error(refusal.reason), refusal) }
      world.sessions += 1
      const n = world.sessions
      await wait(30)
      return { ui: 'elements', clientSecret: `cs_test_${n}_secret`, sessionId: `cs_test_${n}` }
    }
    // a team's Slatebox Business: the amounts are whatever the server read from Stripe
    if (name === 'live.status') { world.liveAsks = (world.liveAsks || 0) + 1; return world.live ?? null }
    if (name.endsWith('business.offer')) return world.offer
    // Business's prices for anyone (a guest, someone with no team): Stripe's amounts, nothing about a team
    if (name.endsWith('business.prices')) return { prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }] }
    if (name.endsWith('summary')) {
      await wait(world.summaryMs)
      return { proState: null, credits: { draftsPerMonth: 300, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, topUpAmounts: [1000] }
    }
    return null
  },
  async loadStripe() {
    world.counts.loadStripe++
    return {
      elements() {}, createToken() {}, createPaymentMethod() {}, confirmCardPayment() {}, registerAppInfo() {}, handleNextAction: async () => ({}),
      initCheckoutElementsSdk(options) {
        world.counts.init++
        world.counts.initSecrets.push(options.clientSecret)
        return {
          loadActions: async () => ({ type: 'success', actions: { getSession: () => session } }),
          on() {},
          changeAppearance() { world.counts.changeAppearance++ },
          loadFonts() {},
          createPaymentElement() { world.counts.paymentCreated++; return element('payment') },
          createExpressCheckoutElement() { world.counts.expressCreated++; return element('express') },
        }
      },
    }
  },
}
const rerunTrackers = () => world.watchers.forEach(f => f())

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { Provider } = await import('app:jotai')
const { MemoryRouter, useLocation } = await import('app:react-router')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const Host = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { default: PayNotice } = await import('../web/app/imports/ui/components/PayNotice.jsx')

const { default: Welcome } = await import('../web/app/imports/ui/components/billing/pay/Welcome.jsx')
const { default: ProPanel } = await import('../web/app/imports/ui/components/billing/ProPanel.jsx')
const { useLiveReady } = await import('../web/app/imports/ui/components/billing/pay/useLiveStatus.js')
const { liveIncluded, welcomeCopy, tryNow } = await import('../web/app/imports/ui/components/billing/pay/pay-copy.mjs')
const { PRO_STATES } = await import('./pro-states.mjs')
const { HELD_STATUSES, proBuyRefusal, proPaused } = await import('../web/app/imports/api/pro/buy-rule.mjs')
const { liveLink, goalLink } = await import('../web/app/imports/api/common/first-slate-route.mjs')

const h = React.createElement
let openSheet = null
function Opener() { openSheet = Host.usePaySheet().open; return null }

// One app per case: a fresh store, router and sheet.
async function mountApp({ path = '/profile?tab=credits', mode = 'light', chat = null } = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const render = themeMode => flushSync(() => root.render(
    h(Provider, null, h(ThemeProvider, { theme: createTheme({ palette: { mode: themeMode } }) }, h(MemoryRouter, { initialEntries: [path] }, h(Host.default, null, h(Opener), chat ? chat() : null)))),
  ))
  render(mode)
  await wait(20)
  return { render, unmount: () => { root.unmount(); host.remove() } }
}
after(() => win.close())

const stage = () => document.querySelector('[data-pay-stage]')?.getAttribute('data-pay-stage')
const paymentReady = () => world.counts.paymentCreated > 0 && stage() === 'ready'

test('one open makes one session, one checkout and one Payment Element; later renders remake none', async () => {
  world.reset(); world.summaryMs = 120; phone = false
  const app = await mountApp()
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  await until(paymentReady, 'the Payment Element')
  // the summary lands after the fields are in, the account's trackers rerun: nothing is remade
  await wait(200)
  rerunTrackers()
  await wait(150)
  assert.equal(world.counts.checkoutCalls.length, 1, 'one payment session per open')
  assert.equal(world.counts.init, 1, 'one checkout per open')
  assert.equal(world.counts.paymentCreated, 1, 'one Payment Element per open (each one starts a Link sign-in and sends a code)')
  assert.equal(world.counts.paymentDestroyed, 0, 'the Payment Element is never remade while the sheet is open')
  assert.equal(world.counts.expressCreated, 1)
  assert.equal(world.counts.loadStripe, 1)
  assert.equal(world.counts.changeAppearance, 0, 'the new fields are not re-styled on open')
  app.unmount()
})

test('a phone, and a summary that lands before the session, still make one Payment Element', async () => {
  world.reset(); world.summaryMs = 0; phone = true
  const app = await mountApp()
  openSheet({ action: 'pro', choice: { interval: 'year' } })
  await until(paymentReady, 'the Payment Element')
  await wait(100)
  rerunTrackers()
  await wait(150)
  assert.equal(world.counts.checkoutCalls.length, 1)
  assert.equal(world.counts.init, 1)
  assert.equal(world.counts.paymentCreated, 1)
  assert.equal(world.counts.paymentDestroyed, 0)
  assert.ok(document.querySelector('.MuiDrawer-root'), 'the sheet is the bottom drawer on a phone')
  phone = false
  app.unmount()
})

test('a ?pay=pro link opened before the account has loaded opens once, with one Payment Element', async () => {
  world.reset(); world.summaryMs = 50; world.accountReady = false
  const app = await mountApp({ path: '/?pay=pro&plan=monthly' })
  await wait(50)
  assert.equal(world.counts.checkoutCalls.length, 0, 'nothing opens before the account is known')
  world.accountReady = true
  rerunTrackers()
  await until(paymentReady, 'the Payment Element')
  await wait(100)
  rerunTrackers()
  await wait(150)
  assert.equal(world.counts.checkoutCalls.length, 1)
  assert.equal(world.counts.init, 1)
  assert.equal(world.counts.paymentCreated, 1)
  assert.equal(world.counts.paymentDestroyed, 0)
  app.unmount()
})

test('a theme change while open re-styles the fields once, through the provider, without remaking them', async () => {
  world.reset(); world.summaryMs = 0
  const app = await mountApp()
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  await until(paymentReady, 'the Payment Element')
  await wait(50)
  app.render('dark')
  await wait(50)
  assert.equal(world.counts.changeAppearance, 1, 'dark mode reaches the fields')
  assert.equal(world.counts.paymentCreated, 1)
  assert.equal(world.counts.paymentDestroyed, 0)
  app.unmount()
})

test('choosing the other interval is a new session: the old Payment Element goes, one new one comes', async () => {
  world.reset(); world.summaryMs = 0
  const app = await mountApp()
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  await until(paymentReady, 'the Payment Element')
  const year = document.querySelector('input[type="radio"][value="year"]')
  assert.ok(year, 'the yearly choice')
  year.click()
  await until(() => world.counts.paymentCreated === 2 && stage() === 'ready', 'the yearly session\'s Payment Element')
  await wait(150)
  assert.deepEqual(world.counts.checkoutCalls.map(c => c.interval), ['month', 'year'])
  assert.deepEqual(world.counts.initSecrets, ['cs_test_1_secret', 'cs_test_2_secret'])
  assert.equal(world.counts.paymentCreated, 2)
  assert.equal(world.counts.paymentDestroyed, 1)
  app.unmount()
})

test('a chat turn\'s inline "Get Slatebox Pro" opens the same one sheet: one session, one Payment Element, the chat re-rendering remakes none', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  let retried = 0
  const refusal = { code: 'pro', reason: 'AI on Slatebox comes with Slatebox Pro, $5 a month, or a balance.', details: { pay: { action: 'pro', wallet: null } } }
  // the refusing chat message itself, as WorkshopConversation and NativeCanvasConversation render it
  const chat = () => h('div', { 'data-chat-turn': '' }, h(PayNotice, { refusal, from: 'draft', retry: () => { retried += 1 }, inline: true }))
  const app = await mountApp({ chat })
  await until(() => document.querySelector('[data-inline-pay] [data-pay-action="pro"]'), 'the inline Pro button')
  assert.equal(world.counts.checkoutCalls.length, 0, 'nothing is asked of the processor before the click')
  document.querySelector('[data-inline-pay] [data-pay-action="pro"]').click()
  await until(paymentReady, 'the Payment Element')
  // the chat keeps re-rendering (new turns, the summary landing, the account's trackers): the open sheet is not remade
  app.render('light')
  await wait(100)
  rerunTrackers()
  await wait(150)
  assert.equal(document.querySelectorAll('[data-pay-stage]').length, 1, 'one pay sheet, the app root\'s')
  assert.equal(world.counts.checkoutCalls.length, 1, 'one payment session per open')
  assert.equal(world.counts.checkoutCalls[0].interval, 'month', 'the inline button opens Pro for a month')
  assert.equal(world.counts.init, 1, 'one checkout per open')
  assert.equal(world.counts.paymentCreated, 1, 'one Payment Element per open')
  assert.equal(world.counts.paymentDestroyed, 0)
  assert.equal(world.counts.changeAppearance, 0)
  assert.equal(retried, 0, 'the request is not run again before the server has the payment')
  app.unmount()
})

test('Business opens one session for the team and shows the amount the server read, never one written in the app', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.offer = { onSale: true, manager: true, members: 4, prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }], pricingUrl: 'https://slatebox.com/plans/', contactUrl: 'https://slatebox.com/contact/?topic=business' }
  const app = await mountApp({ path: '/team' })
  openSheet({ action: 'business', choice: { interval: 'year' } })
  await until(paymentReady, 'the Payment Element')
  await until(() => /per person a year/.test(document.body.textContent), 'the amounts from the offer')
  await wait(100)
  assert.equal(world.counts.checkoutCalls.length, 1)
  assert.equal(world.counts.checkoutCalls[0].interval, 'year')
  assert.equal(world.counts.paymentCreated, 1)
  const text = document.body.textContent
  assert.match(text, /Get Slatebox Business for your team/)
  assert.match(text, /\$72\.50 per person a year/)
  assert.match(text, /\$290 a year for 4 people/)
  assert.ok([...document.querySelectorAll('a')].some(a => a.textContent === 'See pricing' && a.href === 'https://slatebox.com/plans/'))
  app.unmount()
})

test('a server without payments (no Slatebox Cloud key) never opens the sheet, from a button or a ?pay= link', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  const pub = globalThis.__paySheetTest.settings.public
  const saved = pub.payments
  pub.payments = { cloud: false }
  try {
    const app = await mountApp({ path: '/team?pay=business&plan=yearly' })
    await wait(80)
    openSheet({ action: 'pro', choice: { interval: 'month' } })
    await wait(120)
    assert.equal(world.counts.checkoutCalls.length, 0, 'no payment session')
    assert.equal(world.counts.loadStripe, 0, 'the payment SDK is never loaded')
    assert.equal(stage() ?? 'closed', 'closed')
    app.unmount()
  } finally {
    pub.payments = saved
  }
})

test('the session is asked for as the sheet opens, without the change-of-mind wait', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  const app = await mountApp()
  const openedAt = Date.now()
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  await until(() => world.counts.checkoutCalls.length === 1, 'the session asked for')
  assert.ok(Date.now() - openedAt < 200, 'asked at once on open')
  await until(paymentReady, 'the Payment Element')
  await wait(150)
  assert.equal(world.counts.checkoutCalls.length, 1, 'still one session per open')
  assert.equal(world.counts.paymentCreated, 1)
  app.unmount()
})

test('a session that could not be made says so in plain words, keeps the pane, and Try again makes it with a spinner', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.failNext = 1
  const app = await mountApp()
  openSheet({ action: 'pro', choice: { interval: 'month' } })
  await until(() => stage() === 'retry' && document.querySelector('[role="alert"]'), 'the plain-words error')
  assert.equal(document.querySelector('[role="alert"]').textContent, "We couldn't open the payment form. Try again.")
  assert.match(document.querySelector('[data-pay-totals]').textContent, /\$5\.00/, 'our own figures stay')
  assert.equal(world.counts.loadStripe, 0)
  const button = [...document.querySelectorAll('[data-pay-button]')].find(b => b.textContent === 'Try again' && !b.disabled)
  assert.ok(button, 'Try again')
  button.click()
  await until(() => document.querySelector('[data-pay-button][aria-busy="true"]'), 'the spinner on the button')
  assert.match(document.querySelector('[data-pay-button][aria-busy="true"]').textContent, /Opening payment…/)
  await until(paymentReady, 'the Payment Element')
  assert.equal(world.counts.checkoutCalls.length, 2)
  assert.notEqual(world.counts.checkoutCalls[0].attemptId, world.counts.checkoutCalls[1].attemptId, 'a new attempt: a failed one is never reused')
  none(document.querySelector('[role="alert"]'), 'the error goes with the new session')
  assert.equal(world.counts.paymentCreated, 1)
  app.unmount()
})

// TEST walk on v2.12.0 (still open on v2.13.0): an unconfirmed email on Cloud, "Get Business monthly" (or the team step,
// then Make the team). business.checkout refuses 'unverified' (teams/team-verify.mjs) and the sheet showed the blocked
// pane (the server's reason, Send the confirmation email again, Close), a dead end. Now: the verify panel, and I've
// verified goes straight on to the payment in the same sheet.
const UNVERIFIED_BUSINESS = { error: 'unverified', reason: 'Confirm your email address before you pay for Slatebox Business. Your team is ready meanwhile.' }
const businessOffer = () => ({ onSale: true, manager: true, members: 1, prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }], pricingUrl: 'https://slatebox.com/plans/', contactUrl: 'https://slatebox.com/contact/?topic=business' })

test('an unconfirmed email asking for Business gets the verify panel, and I\'ve verified opens the payment in the same sheet', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.offer = businessOffer()
  world.verified = false
  world.refuse = name => (name.endsWith('business.checkout') && !world.verified ? UNVERIFIED_BUSINESS : null)
  const app = await mountApp({ path: '/team' })
  try {
    openSheet({ action: 'business', choice: { interval: 'month' } })
    await until(() => stage() === 'blocked', 'the refusal')
    await wait(50)
    assert.equal(world.counts.checkoutCalls.length, 1)
    const sheet = document.querySelector('[data-pay-stage]')
    assert.equal(Boolean(sheet.querySelector('[data-pay-blocked]')), false, 'not the blocked pane')
    assert.ok(sheet.querySelector('[data-pay-verify] [data-verify-email-panel]'), 'the verify panel, in the sheet')
    assert.ok(sheet.querySelector('[data-verify-resend]'), 'Resend')
    const recheck = sheet.querySelector('[data-verify-recheck]')
    assert.equal(recheck?.textContent, "I've verified")
    assert.doesNotMatch(sheet.textContent, /Send the confirmation email again/)
    assert.match(sheet.textContent, /the payment opens right here with the plan you picked/)
    // not yet confirmed: I've verified says so and stays
    recheck.click()
    await until(() => /Not confirmed yet/.test(sheet.textContent), 'not confirmed yet')
    assert.equal(world.counts.checkoutCalls.length, 1, 'nothing asked of the processor before the confirmation')
    // the link opened in another tab; I've verified goes on to the payment, the same plan, a new attempt
    world.verified = true
    document.querySelector('[data-verify-recheck]').click()
    await until(paymentReady, 'the Payment Element')
    assert.equal(world.counts.checkoutCalls.length, 2)
    assert.equal(world.counts.checkoutCalls[1].interval, 'month', 'the plan they picked')
    assert.notEqual(world.counts.checkoutCalls[0].attemptId, world.counts.checkoutCalls[1].attemptId)
    assert.equal(world.counts.paymentCreated, 1)
    assert.equal(document.querySelectorAll('[data-pay-stage]').length, 1, 'the same sheet, never reopened')
    assert.match(document.body.textContent, /Get Slatebox Business for your team/)
  } finally {
    app.unmount()
    phone = false
  }
})

test('a confirmation that lands while the verify panel shows (another tab) goes on by itself, on a phone too', async () => {
  world.reset(); world.summaryMs = 0; phone = true
  world.offer = businessOffer()
  world.verified = false
  world.refuse = name => (name.endsWith('business.checkout') && !world.verified ? UNVERIFIED_BUSINESS : null)
  const app = await mountApp({ path: '/team' })
  try {
    openSheet({ action: 'business', choice: { interval: 'year' } })
    await until(() => stage() === 'blocked' && document.querySelector('[data-pay-verify] [data-verify-email-panel]'), 'the verify panel')
    assert.ok(document.querySelector('.MuiDrawer-root'), 'the bottom drawer')
    world.verified = true
    rerunTrackers()
    await until(paymentReady, 'the Payment Element')
    assert.deepEqual(world.counts.checkoutCalls.map(c => c.interval), ['year', 'year'])
    await wait(100)
    rerunTrackers()
    await wait(100)
    assert.equal(world.counts.checkoutCalls.length, 2, 'once')
  } finally {
    app.unmount()
    phone = false
  }
})

test('every other refusal keeps the blocked pane with the server\'s reason', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.offer = businessOffer()
  world.refuse = { error: 'team-admin', reason: 'Only a team admin can buy Slatebox Business for the team.' }
  const app = await mountApp({ path: '/team' })
  try {
    openSheet({ action: 'business', choice: { interval: 'month' } })
    await until(() => stage() === 'blocked' && document.querySelector('[data-pay-blocked]'), 'the blocked pane')
    assert.match(document.querySelector('[data-pay-blocked]').textContent, /Only a team admin can buy Slatebox Business/)
    assert.equal(Boolean(document.querySelector('[data-pay-verify]')), false)
    assert.equal(Boolean(document.querySelector('[data-verify-email-panel]')), false)
  } finally {
    app.unmount()
    phone = false
  }
})

// ---- Account first (growth 2026-12-09): a guest opening Pro, Business or a top-up signs in first, and no payment
// session is made until they have (launch day: a guest opened Pro, a session was made, the sheet closed 2 s later and
// the session expired unpaid; 21 expired sessions in a week). Signed-in members keep the flow above.
const GOOGLE = { service: 'google', name: 'Google', label: 'Continue with Google' }
const becomeMember = () => { world.guest = false; rerunTrackers() }
const kept = () => JSON.parse(win.sessionStorage.getItem('sb-pay-after-sign-in') || 'null')

test('a guest opening Pro sees the plan and Continue with Google first, and no payment session is made on open', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  world.signin.passkeys = true
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/' })
  try {
    openSheet({ action: 'pro', from: 'profile', surface: 'menu', choice: { interval: 'month' } })
    await until(() => stage() === 'account' && document.querySelector('[data-pay-account]'), 'the account step')
    await wait(300)
    assert.equal(world.counts.checkoutCalls.length, 0, 'no payment session on open')
    assert.equal(world.counts.init, 0, 'no checkout on open')
    assert.equal(world.counts.paymentCreated, 0, 'no payment fields on open')
    const sheet = document.querySelector('[data-pay-stage]')
    none(sheet.querySelector('[data-pay-button]'), 'no Pay button before an account')
    const google = sheet.querySelector('[data-pay-account-provider="google"]')
    assert.equal(google?.textContent, 'Continue with Google', 'Google first')
    assert.ok(sheet.querySelector('[data-pay-account-passkey]'), 'a passkey')
    assert.ok(sheet.querySelector('[data-pay-account-email]'), 'the email form, as the other way')
    assert.match(sheet.textContent, /\$5\.00/, 'our own figures for the plan')
    assert.doesNotMatch(sheet.textContent, /\bAI\b/)
    // a change of mind before the account: still no session
    sheet.querySelector('input[type="radio"][value="year"]').click()
    await wait(400)
    assert.equal(world.counts.checkoutCalls.length, 0, 'no session for a change of plan either')
    // Continue with Google: what they picked is kept for this tab (a phone's redirect), and the provider starts
    document.querySelector('[data-pay-account-provider="google"]').click()
    assert.deepEqual(world.signin.started.map(s => s.service), ['google'])
    assert.deepEqual(kept()?.request?.action, 'pro')
    assert.deepEqual(kept()?.choice, { interval: 'year' }, 'the plan they picked')
    assert.equal(world.counts.checkoutCalls.length, 0, 'still none before the account exists')
    // the popup ends: a member now. The same sheet goes straight on to the payment, once, with the plan they picked
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    await wait(150)
    rerunTrackers()
    await wait(150)
    assert.equal(world.counts.checkoutCalls.length, 1, 'one payment session, after the sign-in')
    assert.equal(world.counts.checkoutCalls[0].interval, 'year', 'the plan they picked')
    assert.equal(world.counts.paymentCreated, 1)
    assert.equal(document.querySelectorAll('[data-pay-stage]').length, 1, 'the same sheet')
    assert.equal(kept(), null, 'nothing left to reopen later')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

test('a guest who closes the account step makes no session, and nothing opens after a later sign-in', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/' })
  try {
    openSheet({ action: 'pro', choice: { interval: 'month' } })
    await until(() => document.querySelector('[data-pay-account-provider="google"]'), 'the account step')
    document.querySelector('[data-pay-account-provider="google"]').click()
    assert.ok(kept(), 'kept for the sign-in')
    document.querySelector('[data-pay-stage] button[aria-label="Close"]').click()
    await until(() => (stage() ?? 'closed') === 'closed', 'closed')
    assert.equal(kept(), null, 'closed: forgotten')
    becomeMember()
    await wait(300)
    assert.equal(world.counts.checkoutCalls.length, 0, 'no payment session at all')
    assert.equal(world.counts.loadStripe, 0, 'the payment SDK never loaded')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

test('a guest top-up on a phone: the amount, a passkey, then one top-up session for that amount', async () => {
  world.reset(); world.summaryMs = 0; phone = true
  world.guest = true
  world.signin.passkeys = true
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/' })
  try {
    openSheet({ action: 'topup', choice: { amountCents: 1000 } })
    await until(() => stage() === 'account' && document.querySelector('[data-pay-account-passkey]'), 'the account step')
    assert.ok(document.querySelector('.MuiDrawer-root'), 'the bottom drawer')
    none(document.querySelector('[data-pay-account-provider]'), 'no provider set up here: none shown')
    await wait(300)
    assert.equal(world.counts.checkoutCalls.length, 0, 'no top-up session on open')
    document.querySelector('[data-pay-account-passkey]').click()
    await wait(20)
    assert.equal(world.signin.passkeyClicks, 1)
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    assert.equal(world.counts.checkoutCalls.length, 1)
    assert.equal(world.counts.checkoutCalls[0].amountCents, 1000, 'the amount they picked')
  } finally {
    app.unmount()
    phone = false
    win.sessionStorage.clear()
  }
})

test('a sign-in that left the page (a phone\'s redirect): back as a member, the sheet opens on the plan kept, one session', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  win.sessionStorage.clear()
  win.sessionStorage.setItem('sb-pay-after-sign-in', JSON.stringify({ request: { action: 'pro', wallet: null, from: 'site', surface: 'site' }, choice: { interval: 'year' }, at: Date.now() - 20000 }))
  const app = await mountApp({ path: '/' })
  try {
    await until(paymentReady, 'the Payment Element')
    await wait(150)
    assert.equal(world.counts.checkoutCalls.length, 1)
    assert.equal(world.counts.checkoutCalls[0].interval, 'year')
    assert.equal(kept(), null, 'taken once')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

// A phone's Google redirect given up with Back (edges A14b): the browser shows the page again from its back-forward cache,
// still a guest. The kept choice goes then, so a later sign-in in the 30 minutes (the save card, the sign-in page) never
// opens the sheet or makes a payment session by itself. A plain pageshow (a fresh load) keeps it.
test('back from an abandoned Google redirect (pageshow from the back-forward cache, still a guest): the kept choice goes, a later sign-in opens nothing', async () => {
  world.reset(); world.summaryMs = 0; phone = true
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/' })
  const pageshow = (persisted) => { const e = new win.Event('pageshow'); Object.defineProperty(e, 'persisted', { value: persisted }); win.dispatchEvent(e) }
  try {
    openSheet({ action: 'pro', choice: { interval: 'year' } })
    await until(() => document.querySelector('[data-pay-account-provider="google"]'), 'the account step')
    document.querySelector('[data-pay-account-provider="google"]').click()
    assert.equal(kept()?.request?.action, 'pro', 'kept for the redirect')
    pageshow(false)
    assert.equal(kept()?.request?.action, 'pro', 'a fresh load keeps it')
    pageshow(true)
    assert.equal(kept(), null, 'back from the cache, still a guest: forgotten')
    document.querySelector('[data-pay-stage] button[aria-label="Close"]').click()
    await until(() => (stage() ?? 'closed') === 'closed', 'closed')
    becomeMember()
    await wait(300)
    assert.equal(stage() ?? 'closed', 'closed', 'a later sign-in opens no sheet')
    assert.equal(world.counts.checkoutCalls.length, 0, 'no payment session at all')
  } finally {
    app.unmount()
    phone = false
    win.sessionStorage.clear()
  }
})

test('Use email instead: the sheet steps aside for the account form and reopens on the same plan once saved', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/' })
  try {
    openSheet({ action: 'pro', choice: { interval: 'year' } })
    await until(() => document.querySelector('[data-pay-account-email]'), 'the account step')
    document.querySelector('[data-pay-account-email]').click()
    await until(() => (stage() ?? 'closed') === 'closed', 'the sheet steps aside')
    assert.equal(world.signin.emailAsked.length, 1, 'the account form')
    assert.match(world.signin.emailAsked[0], /Slatebox Pro goes on your Slatebox account/)
    assert.ok(kept(), 'the plan is kept while the form is open')
    assert.equal(world.counts.checkoutCalls.length, 0)
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    assert.equal(world.counts.checkoutCalls.length, 1)
    assert.equal(world.counts.checkoutCalls[0].interval, 'year')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

test('Use email instead, then the account form closed while still a guest: forgotten, and a later sign-in opens nothing', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const { registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
  const { useSetAtom } = await import('app:jotai')
  let setForm = null
  function Form() { setForm = useSetAtom(registrationDetails); return null }
  const app = await mountApp({ path: '/', chat: () => h(Form) })
  try {
    openSheet({ action: 'pro', choice: { interval: 'year' } })
    await until(() => document.querySelector('[data-pay-account-email]'), 'the account step')
    document.querySelector('[data-pay-account-email]').click()
    await until(() => (stage() ?? 'closed') === 'closed', 'the sheet steps aside')
    // the stand-in sign-in does not open the app's form: open it, as account-signin.js does, then close it unsaved
    flushSync(() => setForm(current => ({ ...current, type: 'registration', registrationOpen: true })))
    await wait(20)
    assert.ok(kept(), 'kept while the form is open')
    flushSync(() => setForm(current => ({ ...current, registrationOpen: false })))
    await wait(20)
    assert.equal(kept(), null, 'the form closed with no account: forgotten')
    // later, a sign-in somewhere else (the save nudge): no sheet, no payment session
    becomeMember()
    await wait(300)
    assert.equal(stage() ?? 'closed', 'closed')
    assert.equal(world.counts.checkoutCalls.length, 0, 'no payment session at all')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

// The account form is a sign-in under way, not a given-up one (edges A14b review): back to the page from the back-forward
// cache with the form still open (a link in it, then Back) keeps the choice, and the save still reopens the sheet on it.
test('Use email instead, then back from the back-forward cache with the account form still open: the choice is kept', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const { registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
  const { useSetAtom } = await import('app:jotai')
  let setForm = null
  function Form() { setForm = useSetAtom(registrationDetails); return null }
  const app = await mountApp({ path: '/', chat: () => h(Form) })
  const pageshow = (persisted) => { const e = new win.Event('pageshow'); Object.defineProperty(e, 'persisted', { value: persisted }); win.dispatchEvent(e) }
  try {
    openSheet({ action: 'pro', choice: { interval: 'year' } })
    await until(() => document.querySelector('[data-pay-account-email]'), 'the account step')
    document.querySelector('[data-pay-account-email]').click()
    await until(() => (stage() ?? 'closed') === 'closed', 'the sheet steps aside')
    flushSync(() => setForm(current => ({ ...current, type: 'registration', registrationOpen: true })))
    await wait(20)
    pageshow(true)
    assert.equal(kept()?.request?.action, 'pro', 'the form still open: kept')
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    assert.equal(world.counts.checkoutCalls.length, 1)
    assert.equal(world.counts.checkoutCalls[0].interval, 'year')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

test('a guest on the site\'s /pro link (?pay=pro&plan=yearly) gets the account step on the yearly plan, no session', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/?pay=pro&plan=yearly' })
  try {
    await until(() => stage() === 'account', 'the account step')
    await wait(300)
    assert.equal(world.counts.checkoutCalls.length, 0)
    assert.equal(document.querySelector('input[type="radio"][value="year"]').checked, true, 'the plan from the link')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

test('a guest opening Business sees what it brings and the account step; the team and the session come after the sign-in', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  world.offer = businessOffer()
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/team' })
  try {
    openSheet({ action: 'business', choice: { interval: 'month' } })
    await until(() => stage() === 'account' && document.querySelector('[data-pay-account]'), 'the account step')
    await wait(200)
    assert.equal(world.counts.checkoutCalls.length, 0)
    assert.match(document.body.textContent, /Get Slatebox Business for your team/)
    document.querySelector('[data-pay-account-provider="google"]').click()
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    assert.equal(world.counts.checkoutCalls.length, 1)
    assert.equal(world.counts.checkoutCalls[0].interval, 'month')
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

// The walk of 2026-12-21 (what makes Slatebox worth paying for): four places where the path to paying stopped short.
const BUSINESS_PRICE = /\$7\.25 per member a month/

test('Credits shows Get Pro to everyone the server\'s checkout accepts, an unconfirmed email included', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  const cases = [{ proAvailable: true, emailVerified: false }, ...PRO_STATES.map(state => state.summary)]
  for (const summary of cases) {
    const app = await mountApp({ chat: () => h(ProPanel, { summary: { proState: null, ...summary } }) })
    const shown = [...document.querySelectorAll('button')].filter(b => /^Get Pro, /.test(b.textContent)).length
    const mine = summary.proState
    const refused = proBuyRefusal({ held: HELD_STATUSES.has(summary.proState?.status), onSale: summary.proAvailable, educator: summary.education === true })
    assert.equal(shown, refused ? 0 : 2, JSON.stringify(summary))
    assert.doesNotMatch(document.body.textContent, /Confirm your email address to get Slatebox Pro/)
    // held but paused: it says why, and a person can sort it out
    const held = proPaused(mine)
    assert.equal(/paused/.test(document.querySelector('[data-pro-status]')?.textContent || ''), held || mine?.pastDue === true, JSON.stringify(summary))
    assert.equal(Boolean(document.querySelector('[data-pro-status] a[href*="contact"]')), held)
    if (held) assert.doesNotMatch(document.body.textContent, /Your Pro ends with it/)
    app.unmount()
  }
  // the server refuses by the same rule, so the page cannot drift from it
  const server = readFileSync(new URL('../web/app/server/methods/pro.js', import.meta.url), 'utf8')
  assert.match(server, /const refused = proBuyRefusal\(/)
  assert.match(server, /if \(refused\) throw new Meteor\.Error\(refused,/)
})

test('Business says what it costs before it asks for a sign-in or a team name', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  let app = await mountApp({ path: '/team' })
  openSheet({ action: 'business', choice: { interval: 'month' } })
  await until(() => stage() === 'account' && document.querySelector('[data-pay-account]'), 'the account step')
  await until(() => BUSINESS_PRICE.test(document.querySelector('[data-business-price]')?.textContent || ''), 'the price beside the sign-in')
  app.unmount()
  world.reset(); world.summaryMs = 0
  world.refuse = { error: 'business-no-team', reason: 'Name your team first.' }
  app = await mountApp({ path: '/profile' })
  openSheet({ action: 'business', choice: { interval: 'month' } })
  await until(() => stage() === 'blocked' && document.querySelector('[data-pay-stage] input'), 'the team step')
  await until(() => BUSINESS_PRICE.test(document.querySelector('[data-business-price]')?.textContent || ''), 'the price beside the team name')
  app.unmount()
})

test('Welcome lists Slatebox Live and offers things to try that open the thing itself', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  const went = []
  const tries = tryNow({ kind: 'pro', live: true })
  const app = await mountApp({ chat: () => h(Welcome, { copy: welcomeCopy({ kind: 'pro', from: 'profile', firstPro: true, confirmed: true }), credits: { draftsPerMonth: 180, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, ready: true, live: true, tries, onTry: to => went.push(to), onPrimary() {} }) })
  assert.match(document.querySelector('.pw-incl').textContent, /Slatebox Live/)
  for (const b of document.querySelectorAll('[data-pay-try-now]')) b.click()
  assert.deepEqual(went, tries.map(t => t.to))
  app.unmount()
  assert.deepEqual(tries.map(t => t.id), ['live', 'presentation', 'course'])
  // each address is one the app acts on: it opens Listen to a call, or Ask Slatebox on that goal's question
  for (const { to } of tries) { const search = to.slice(to.indexOf('?')); assert.ok(liveLink(search) || goalLink(search), to) }
  assert.deepEqual(tryNow({ live: true, phone: true }).map(t => t.id), ['presentation', 'course'], 'a phone cannot listen')
  assert.deepEqual(tryNow({ from: 'draft', live: true }), [], 'someone in the middle of something goes back to it')
  assert.deepEqual(tryNow({ kind: 'topup' }), [])
  assert.deepEqual(tryNow({ variant: 'processing' }), [])
})

test('Welcome offers "Listen to a call" only to someone who may start it, asked once the payment is on their account', async () => {
  world.reset()
  const seen = []
  const Ready = ({ paid }) => { seen.push(useLiveReady(paid)); return null }
  const cases = [[{ available: true, plan: 'pro' }, true], ...['team-off', 'person-off', 'not-starter', 'turned-off', 'allowance-used'].map(code => [{ available: false, code, plan: 'pro' }, false]), [null, false]]
  for (const [answer, expected] of cases) {
    world.live = answer
    world.liveAsks = 0
    seen.length = 0
    const app = await mountApp({ chat: () => h('div', null, h(Ready, { paid: false }), h(Ready, { paid: true })) })
    await wait(60)
    assert.equal(world.liveAsks, 1, 'not asked before the payment is there')
    assert.equal(seen.includes(true), expected, JSON.stringify(answer))
    app.unmount()
  }
  world.live = undefined
  assert.equal(liveIncluded({ available: false, code: 'team-off', plan: 'pro' }), true, 'the plan still says it includes Slatebox Live')
  const sheet = readFileSync(new URL('../web/app/imports/ui/components/billing/pay/PaySheet.jsx', import.meta.url), 'utf8')
  assert.match(sheet, /useLiveAnswer\(state\.stage === 'welcome' && state\.confirmed === true\)/)
  assert.match(sheet, /tryNow\(\{[^\n]*live: liveReady, phone \}\)/)
})

test('a visitor who opens /team?pay=business sees the price, then the sign-in, and nothing is asked of the processor', async () => {
  const { opensForVisitors } = await import('../web/app/imports/ui/components/billing/pay/pay-url.mjs')
  for (const search of ['?pay=business', '?pay=business&plan=yearly', '?pay=pro', '?tab=credits&pay=topup']) assert.equal(opensForVisitors(search), true, search)
  for (const search of ['', '?pay=manage', '?pay=card', '?pay=nothing', '?business=cs_test_1', '?ref=hn']) assert.equal(opensForVisitors(search), false, search)
  const { ACCOUNT_FIRST_ACTIONS } = await import('../web/app/imports/ui/components/billing/pay/account-first.mjs')
  for (const action of ['pro', 'topup', 'card', 'manage', 'business']) assert.equal(opensForVisitors(`?pay=${action}`), ACCOUNT_FIRST_ACTIONS.includes(action), `${action}: the panes that ask for an account first`)
  // every private page asks it before it sends a visitor away, and only where this server sells
  const routes = readFileSync(new URL('../web/app/imports/ui/SBRoutes.jsx', import.meta.url), 'utf8')
  const guard = routes.slice(routes.indexOf('function PrivateRoute('), routes.indexOf('function AdminRoute('))
  assert.match(guard, /if \(Meteor\.settings\.public\.payments\?\.cloud === true && opensForVisitors\(search\)\) return memberSignedOut\(\) \? <Navigate to=\{`\/login\$\{search\}`\} replace \/> : <GetPro to=\{pathname \+ search\} \/>/)
  assert.ok(guard.indexOf('opensForVisitors') < guard.indexOf('signedOutTarget(search)'))
  // what the visitor sees once the guest is made: the sheet over the team page, on the account step
  world.reset(); world.summaryMs = 0; phone = false; world.nobody = true
  // (the guest itself is createAnonymousUser.js's, tested with the server: guest-start.test.mjs)
  registerHooks({ resolve: (specifier, context, next) => (specifier.endsWith('/createAnonymousUser') ? { url: 'data:text/javascript,export default () => globalThis.__paySheetTest.makeGuest()', shortCircuit: true } : next(specifier, context)) })
  const { default: GetPro } = await import('../web/app/imports/ui/pages/GetPro.jsx')
  const app = await mountApp({ path: '/team?pay=business&plan=yearly', chat: () => h(function Private() { useLocation(); return world.nobody ? h(GetPro, { to: '/team?pay=business&plan=yearly' }) : null }) })
  await until(() => stage() === 'account' && /per member/.test(document.querySelector('.pay-sheet')?.textContent || ''), 'the price and the sign-in')
  const text = document.querySelector('.pay-sheet').textContent
  assert.ok(text.indexOf('$') > -1 && text.indexOf('$') < text.indexOf('First, your account'), `the price before the sign-in: ${text}`)
  assert.equal(world.guestsMade, 1)
  assert.equal(world.counts.checkoutCalls.length, 0)
  // signed in: on to the payment with the plan the link named (a person with no team names it there: the team step)
  becomeMember()
  await until(() => world.counts.checkoutCalls.length === 1, 'the session once they have an account')
  assert.equal(world.counts.checkoutCalls[0].interval, 'year')
  app.unmount()
})

// ---- The team a payment is for: the one the page shows. A person in several teams may have changed the current one in
// another tab; the server takes the payment only while the team named is still theirs (scripts/named-team-money.test.mjs).
const { default: Balance } = await import('../web/app/imports/ui/components/billing/Balance.jsx')
const { default: BusinessPanel } = await import('../web/app/imports/ui/components/teams/BusinessPanel.jsx')
const { default: BusinessGateNotice } = await import('../web/app/imports/ui/components/teams/security/BusinessGate.jsx')
const { businessGate } = await import('../web/app/imports/ui/components/teams/security/business-gate-model.mjs')
const press = (label) => {
  const one = [...document.querySelectorAll('button')].find(b => b.textContent === label && !b.disabled)
  assert.ok(one, `${label} is there`)
  one.click()
}
const switchTeam = (team) => { world.team = team; rerunTrackers() }
const checkoutTeams = () => world.counts.checkoutCalls.map(c => c.teamId)

test('the sheet pays for the team it was opened on, also for the other interval and after a switch in another tab', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.team = 'A'
  world.offer = { ...businessOffer(), teamId: 'A' }
  const app = await mountApp({ path: '/team' })
  openSheet({ action: 'business', choice: { interval: 'month' } })
  await until(paymentReady, 'the Payment Element')
  switchTeam('B')
  document.querySelector('input[type="radio"][value="year"]').click()
  await until(() => world.counts.paymentCreated === 2 && stage() === 'ready', 'the yearly session')
  assert.deepEqual(checkoutTeams(), ['A', 'A'])
  app.unmount()
})

test('a team made in the sheet is the one the payment is for', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.offer = businessOffer()
  world.answers['organizations.create'] = 'new-team'
  world.refuse = () => (world.counts.checkoutCalls.at(-1).teamId ? null : { error: 'business-no-team', reason: 'Name your team first.' })
  const app = await mountApp({ path: '/profile' })
  openSheet({ action: 'business', choice: { interval: 'year' } })
  await until(() => document.querySelector('[data-business-team-name]'), 'the team step')
  const field = document.querySelector('[data-business-team-name]')
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, 'Kites')
  field.dispatchEvent(new win.Event('input', { bubbles: true }))
  await wait(20)
  document.querySelector('[data-business-team-make]').click()
  await until(paymentReady, 'the Payment Element')
  assert.deepEqual(world.asked.filter(([name]) => name === 'organizations.create').map(([, input]) => input), [{ name: 'Kites' }])
  assert.deepEqual(world.counts.checkoutCalls.map(c => [c.teamId, c.interval]), [[null, 'year'], ['new-team', 'year']])
  app.unmount()
})

test('a guest who signs in within the sheet pays for the team of the account they signed in to', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.guest = true
  world.signin.providers = [GOOGLE]
  world.offer = businessOffer()
  win.sessionStorage.clear()
  const app = await mountApp({ path: '/team' })
  try {
    openSheet({ action: 'business', choice: { interval: 'month' } })
    await until(() => document.querySelector('[data-pay-account-provider="google"]'), 'the account step')
    document.querySelector('[data-pay-account-provider="google"]').click()
    world.team = 'theirs'
    becomeMember()
    await until(paymentReady, 'the Payment Element')
    assert.deepEqual(checkoutTeams(), ['theirs'])
  } finally {
    app.unmount()
    win.sessionStorage.clear()
  }
})

// Each screen that opens the sheet for the team, or changes what the team pays: drawn while the person is in A, pressed after a switch.
const teamMeter = { teamId: 'A', teamAdmin: true, topUpsAvailable: true, emailVerified: true, teamBalanceCents: 900, teamRefundableCents: 900, topUpAmounts: [1000], marginPercent: 10 }
const runsBusiness = (extra) => ({ ...businessOffer(), teamId: 'A', membersWithYou: 1, summary: { active: true, source: 'stripe', status: 'active', interval: 'month', members: 1, ...extra } })
const SCREENS = {
  'Top up, on the team balance': { chat: () => h(Balance, { wallet: 'team', summary: teamMeter }), label: 'Top up' },
  'Get Business monthly, on the team page': { chat: () => h(BusinessPanel), label: 'Get Business monthly', interval: 'month' },
  'Get Business yearly, on the team page': { chat: () => h(BusinessPanel), label: 'Get Business yearly', interval: 'year' },
  'the way from Pro to Business, for a yearly Pro': { chat: () => h(ProPanel, { summary: { teamId: 'A', proAvailable: true, businessAvailable: true, proState: { status: 'active', active: true, interval: 'year' } } }), button: '[data-move-business]', interval: 'year', endPro: true },
  'Get Slatebox Business, where single sign-on is off': {
    chat: () => h(BusinessGateNotice, { gate: businessGate({ feature: 'sso', available: false, cloud: true, manager: true, billingHere: true }) }),
    ready: () => BUSINESS_PRICE.test(document.querySelector('[data-business-gate-price]')?.textContent || ''), button: '[data-business-gate-action="sheet"]', interval: 'month',
  },
  'a balance, from a refused request': {
    chat: () => h(PayNotice, { refusal: { code: 'ai-month', reason: 'Used up.', details: { pay: { action: 'topup', wallet: 'team' } } }, inline: true }),
    answers: { 'meter.summary': { ...teamMeter, proState: { active: true } } }, button: '[data-pay-action="topup"]',
  },
}
for (const [name, { chat, label, button, ready, interval, endPro, answers = {} }] of Object.entries(SCREENS)) {
  test(`${name}: the payment is for the team the screen shows`, async () => {
    world.reset(); world.summaryMs = 0; phone = false
    world.team = 'A'
    Object.assign(world.answers, answers)
    world.offer = { ...businessOffer(), teamId: 'A' }
    const app = await mountApp({ path: '/team', chat })
    try {
      const there = () => (button ? document.querySelector(button) : [...document.querySelectorAll('button')].find(b => b.textContent === label))
      await until(() => there() && (!ready || ready()), 'the button')
      await wait(50)
      switchTeam('B')
      await wait(50)
      there().click()
      await until(() => world.counts.checkoutCalls.length > 0, 'the payment session')
      assert.deepEqual([...new Set(checkoutTeams())], ['A'])
      if (interval) assert.equal(world.counts.checkoutCalls[0].interval, interval)
      if (endPro) assert.equal(world.counts.checkoutCalls[0].endPro, true)
    } finally {
      app.unmount()
    }
  })
}

test('Top up, on the person\'s own balance: the payment is for that balance, and for no team', async () => {
  world.reset(); world.summaryMs = 0; phone = false
  world.team = 'A'
  const app = await mountApp({ path: '/profile', chat: () => h(Balance, { wallet: 'me', summary: { topUpsAvailable: true, emailVerified: true, balanceCents: 900, refundableCents: 900, topUpAmounts: [1000], marginPercent: 10 } }) })
  try {
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Top up'), 'Top up')
    press('Top up')
    await until(() => world.counts.checkoutCalls.length > 0, 'the payment session')
    const [{ wallet, teamId }] = world.counts.checkoutCalls
    assert.deepEqual({ wallet, teamId: teamId ?? null }, { wallet: 'me', teamId: null })
  } finally {
    app.unmount()
  }
})

test('Refund, Card and receipts, Stop renewing and Keep Business name the team their card shows', async () => {
  const cases = [
    [() => h(Balance, { wallet: 'team', summary: teamMeter }), ['Refund the team balance', 'Refund $9.00'], 'wallet.refund', { wallet: 'team', teamId: 'A' }],
    [() => h(BusinessPanel), ['Card and receipts'], 'business.portal', { teamId: 'A' }],
    [() => h(BusinessPanel), ['Stop renewing'], 'business.renewal', { renew: false, teamId: 'A' }],
    [() => h(BusinessPanel), ['Keep Business'], 'business.renewal', { renew: true, teamId: 'A' }, { cancelAtPeriodEnd: true }],
  ]
  for (const [chat, labels, method, input, extra] of cases) {
    world.reset(); world.summaryMs = 0; phone = false
    world.team = 'A'
    world.offer = runsBusiness(extra)
    world.answers['wallet.refund'] = { refundedCents: 900 }
    const app = await mountApp({ path: '/team', chat })
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent === labels[0]), labels[0])
    switchTeam('B')
    for (const label of labels) { press(label); await wait(60) } // eslint-disable-line no-await-in-loop
    const sent = world.asked.filter(([one]) => one === method).map(([, { attemptId, ...rest }]) => rest)
    assert.deepEqual(sent, [input], method)
    app.unmount()
  }
})
