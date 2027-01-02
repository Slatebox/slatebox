// A link to pay (Get Pro, a balance, Business, Your Pro, its card) opened by someone who is not signed in keeps what it is
// for until they are: with Google, a passkey, a new account, or an email that has an account already. The app's own routes,
// sign-in page, account form, provider sign-in, guest hand-over and pay sheet, under jsdom; only what is outside the page
// is played here (the server's answers, Google's window, the passkey, the payment form).
// Run: node --import ./scripts/one-engine.mjs --test scripts/pay-link-purpose.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const ANY = `const f = function () { return { stop() {}, depend() {}, changed() {}, get() {}, set() {} } }
const p = new Proxy(f, { get: (t, k) => (k === 'then' ? undefined : p) })
export default p
export const Session = p, ReactiveVar = p, check = p, Match = p, HTTP = p, EJSON = p, OAuth = p, WebApp = p, Roles = p`
const page = (name) => `import React from 'app:react'\nexport default () => React.createElement('p', { 'data-page': '${name}' }, '${name}')`
const STAND_INS = {
  '/pages/MySlates': page('slates'),
  '/pages/Profile': page('profile'),
  '/pages/Team': page('team'),
  '/client/createAnonymousUser': 'export default async () => { await new Promise((done) => setTimeout(done, 25)); globalThis.__world.makeGuest() }',
  '/passkeys': `const w = () => globalThis.__world
    export const browserHasPasskeys = () => true, passkeysAvailable = async () => true, autofillAvailable = async () => false, cancelPasskeyPrompt = () => {}
    export const signInWithPasskey = async () => { w().signIn('passkey'); return true }
    export const saveAccountWithPasskey = async () => null, passkeyForLink = async () => null`,
  '/passkey-request.mjs': `export * from '${pathToFileURL(`${app}/imports/ui/passkeys/passkey-request.mjs`).href}?real'\nexport const isGesture = () => true`,
  '/confirm': 'export default { show: async (asked) => globalThis.__world.answer(asked) }',
}
const METEOR = {
  'meteor/tracker': `const watch = (f) => globalThis.__paySheetTest.watch(f)
    export const Tracker = { nonreactive: (f) => f(), Dependency: class { depend() {} changed() {} },
      autorun(fn) { let off = () => {}; const c = { stopped: false, stop() { c.stopped = true; off() } }; fn(c); if (!c.stopped) off = watch(() => { if (!c.stopped) fn(c) }); return c } }`,
  'meteor/accounts-base': `const w = globalThis.__world
    export const Accounts = { onLogin: (f) => w.onLogin.push(f), onLoginFailure() {}, onLogout() {}, registerClientLoginFunction() {}, callLoginMethod() {}, makeClientLoggedOut() {},
      loginServicesConfigured: () => true, oauth: { registerService() {}, credentialRequestCompleteHandler: (f) => f }, _storedLoginToken: () => w.token, _storedUserId: () => w.userId }`,
  'meteor/service-configuration': "export const ServiceConfiguration = { configurations: { findOne: ({ service }) => (service === 'google' ? { service, clientId: 'test' } : null) } }",
}
registerHooks({
  load(url, context, next) {
    if (url === 'purpose:any') return { format: 'module', source: ANY, shortCircuit: true }
    if (url.startsWith('purpose:')) return { format: 'module', source: STAND_INS[url.slice(8)] || METEOR[url.slice(8)], shortCircuit: true }
    return next(url, context)
  },
  resolve(specifier, context, next) {
    if (METEOR[specifier]) return { url: `purpose:${specifier}`, shortCircuit: true }
    const stand = Object.keys(STAND_INS).find((one) => specifier.endsWith(one) && specifier.startsWith('.'))
    if (stand) return { url: `purpose:${stand}`, shortCircuit: true }
    // the account step's own way to the app's sign-in, which the pay sheet's other tests stand in for
    if (specifier === './account-signin') return { url: pathToFileURL(`${app}/imports/ui/components/billing/pay/account-signin.js`).href, shortCircuit: true }
    if (specifier.startsWith('meteor/') && !['meteor/meteor', 'meteor/react-meteor-data', 'meteor/mongo', 'meteor/random'].includes(specifier)) return { url: 'purpose:any', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) if (existsSync(app + specifier + ext) && statSync(app + specifier + ext).isFile()) return { url: pathToFileURL(app + specifier + ext).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(`${app}/package.json`).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLIFrameElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'FormData', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent', 'Event', 'MutationObserver', 'localStorage', 'sessionStorage', 'location']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = globalThis.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = win[k].bind(win)
after(() => win.close())

const watchers = new Set()
const changed = () => [...watchers].forEach((f) => f())
const world = globalThis.__world = {
  onLogin: [],
  reset() { Object.assign(this, { user: null, userId: null, token: null, guests: 0, sessions: [], handedOver: [], shown: [], google: null, late: false, asked: null, hasPro: false, taken: new Set() }); win.localStorage.clear(); win.sessionStorage.clear(); win.history.replaceState(null, '', '/') },
  makeGuest() { this.guests += 1; this.userId = `guest${this.guests}`; this.token = `token-of-${this.userId}`; this.user = { _id: this.userId, isAnonymous: true, emails: [] }; changed() },
  // the account takes over from the guest, then the sign-in's hooks run, as Meteor does it
  signIn(type) { this.userId = 'member1'; this.token = 'token-of-member1'; this.user = { _id: 'member1', isAnonymous: false, emails: [{ address: 'ann@example.com', verified: true }] }; changed(); this.onLogin.forEach((f) => f({ type })) },
  answer(asked) { this.asked = asked; return asked.actionItems.find((item) => item.label === this.choose)?.return },
}
world.reset()
globalThis.__paySheetTest = {
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test_purpose' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  userId: () => world.userId,
  user: () => world.user,
  subscribe: () => ({ ready: () => true }),
  watch(f) { watchers.add(f); return () => watchers.delete(f) },
  async call(name, ...args) {
    if (/checkout$|createTopUp$/.test(name)) {
      world.sessions.push({ name, by: world.userId, ...args[0] })
      if (world.hasPro && /pro/i.test(name)) throw Object.assign(new Error('You have Slatebox Pro.'), { error: 'pro-already', reason: 'You have Slatebox Pro.' })
      return { ui: 'elements', clientSecret: 'cs_test_1_secret', sessionId: 'cs_test_1' }
    }
    // (it takes its time: the person is on their way by then)
    if (/handOverGuest$/.test(name)) { world.handedOver.push(args[0]); await wait(250); return { from: 'guest1', moved: 1 } }
    if (/summary$/.test(name)) return { proState: world.hasPro ? { active: true, interval: 'month', renewsOn: '2027-01-25' } : null, credits: { draftsPerMonth: 300, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, topUpAmounts: [1000, 2500] }
    if (/business\.offer$/.test(name)) return { onSale: true, manager: true, members: 1, prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }] }
    if (/business\.prices$/.test(name)) return { prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }] }
    if (/users.*get$|users\.get/i.test(name) && args[0]?.count) return world.taken.has(args[0].email) ? 1 : 0
    if (/identify$/.test(name)) { world.user = { ...world.user, isAnonymous: false, emails: [{ address: args[0].email, verified: false }] }; changed(); return true }
    return null
  },
  loadStripe: async () => null,
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { Provider, useAtomValue } = await import('app:jotai')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const { Meteor } = await import('meteor/meteor')
for (const [k, v] of Object.entries({ status: () => ({ connected: true }), defer: () => {} })) if (!(k in Meteor)) Meteor[k] = v
Meteor.loginWithGoogle = (options, done) => { world.google = { options, done } }
// late: the sign-in page hears of it only once the member has been brought on their way, as over a slow line
Meteor.loginWithPassword = (email, password, done) => { world.signIn('password'); if (world.late) setTimeout(done, 400); else done() }
const { BrowserRouter, Route, Routes } = await import('../web/app/imports/ui/router.js')
const { default: SBRoutes } = await import('../web/app/imports/ui/SBRoutes.jsx')
const { default: Login } = await import('../web/app/imports/ui/pages/Login.jsx')
const { default: Register } = await import('../web/app/imports/ui/common/Register.jsx')
const { default: SocialSignInReturn } = await import('../web/app/imports/ui/social/SocialSignInReturn.jsx')
const { default: PaySheetHost } = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
const { recalledLoginReturn } = await import('../web/app/imports/api/common/login-return.mjs')
const { markSignedOut } = await import('../web/app/imports/api/common/sign-out.mjs')

const h = React.createElement
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const here = () => win.location.pathname + win.location.search
function Form() { const details = useAtomValue(registrationDetails); return details?.registrationOpen || world.user ? h(Register, { user: world.user }) : null }

const sheet = () => document.querySelector('.pay-sheet')
const stage = () => document.querySelector('[data-pay-stage]')?.getAttribute('data-pay-stage') ?? 'closed'
const says = () => sheet()?.textContent || ''
const state = () => `at ${here()}, sheet ${stage()}: ${says().slice(0, 200)} | page: ${document.body.textContent.slice(0, 200)}`
async function until(check, label, ms = 6000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (check()) return; await wait(15) } // eslint-disable-line no-await-in-loop
  assert.fail(`timed out waiting for ${label}; ${state()}`)
}
const press = (selector) => { const el = document.querySelector(selector); assert.ok(el, `${selector}; ${state()}`); el.click() }
const type = (selector, value) => {
  const field = document.querySelector(selector)
  assert.ok(field, `${selector}; ${state()}`)
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, value)
  field.dispatchEvent(new win.Event('input', { bubbles: true }))
}
let close = () => {}
function open(address) {
  win.history.replaceState(null, '', address)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  flushSync(() => root.render(h(Provider, null, h(ThemeProvider, { theme: createTheme() }, h(BrowserRouter, null,
    // as client/main.jsx and App.jsx have them: the sign-in page beside the app, the sheet and the account form in it
    h(SocialSignInReturn),
    h(Routes, null, h(Route, { path: '/start', element: h('p', null, 'start') }), h(Route, { path: '/login/:email?', element: h(Login) }),
      h(Route, { path: '*', element: h(React.Fragment, null, h(SBRoutes), h(Form), h(PaySheetHost)) })))))))
  close = () => { root.unmount(); host.remove(); close = () => {} }
}
const link = (name, run) => test(name, async () => { world.reset(); try { await run() } finally { close() } })

// what each link is for, and what it comes to: the payment asked for, by the member, with the plan the link named
const LINKS = [
  { address: '/profile?tab=credits&pay=pro&plan=yearly', what: 'Pro, yearly', lead: /Slatebox Pro goes on your Slatebox account/, asks: /pro.*checkout$/i, interval: 'year' },
  { address: '/profile?tab=credits&pay=topup', what: 'a balance', lead: /Your balance goes on your Slatebox account/, asks: /createTopUp$/ },
  { address: '/team?pay=business&plan=yearly', what: 'Business, yearly', lead: /Slatebox Business is for a team/, asks: /business.*checkout$/i, interval: 'year' },
]
const accountStep = async ({ lead }) => {
  await until(() => stage() === 'account' && document.querySelector('[data-pay-account-provider="google"]') && document.querySelector('[data-pay-account-passkey]'), 'the account step')
  // (over a page a guest has: Credits is a member's)
  await until(() => document.querySelector('[data-page="slates"], [data-page="team"]'), 'the page under it')
  assert.match(says(), lead)
  assert.equal(world.guests, 1)
  assert.deepEqual(world.sessions, [], 'nothing is asked of the payment service before there is an account')
}
const paysFor = async ({ asks, interval }, why) => {
  await until(() => world.sessions.length > 0, `the payment ${why}`)
  await wait(700)
  assert.equal(world.sessions.length, 1, `asked for once: ${JSON.stringify(world.sessions)}`)
  const [session] = world.sessions
  assert.match(session.name, asks)
  if (interval) assert.equal(session.interval, interval)
  assert.equal(session.by === 'member1' || world.user.isAnonymous === false, true, 'by an account, never a guest')
}
const signInHere = async () => {
  await until(() => document.querySelector('[data-auth-root] #password'), 'the sign-in page drawn')
  type('[data-auth-root] #email', 'ann@example.com')
  type('[data-auth-root] #password', 'a-long-password')
  press('[data-auth-root] form button[type="submit"]')
}
const slatesCame = () => assert.deepEqual([...new Set(world.handedOver)], ['token-of-guest1'], 'the guest\'s slates come along')

for (const one of LINKS) {
  link(`${one.what}: with Google, in its window`, async () => {
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-provider="google"]')
    assert.equal(world.sessions.length, 0)
    world.signIn('google')
    world.google.done()
    await paysFor(one, 'after Google')
    slatesCame()
  })

  link(`${one.what}: with Google, there and back (a phone)`, async () => {
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-provider="google"]')
    const back = here()
    close()
    open(back)
    await wait(100)
    assert.equal(world.sessions.length, 0, 'back, and the sign-in not over yet')
    world.signIn('google')
    await paysFor(one, 'back from Google')
    slatesCame()
  })

  link(`${one.what}: with a passkey`, async () => {
    open(one.address)
    await accountStep(one)
    document.querySelector('[data-pay-account-passkey]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }))
    await paysFor(one, 'after the passkey')
    slatesCame()
  })

  link(`${one.what}: with a new account by email`, async () => {
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-email]')
    await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
    type('[data-testid="guest-account-claim"] #email', 'new@example.com')
    type('[data-testid="guest-account-claim"] #password', 'a-long-password')
    await wait(30)
    press('[data-testid="guest-account-claim"] button[type="submit"]')
    await paysFor(one, 'after the account is made')
    assert.equal(world.userId, 'guest1', 'the guest itself became the account, slates and all')
  })

  link(`${one.what}: an email that has an account already signs in, and comes back to it`, async () => {
    world.taken.add('ann@example.com')
    world.choose = 'Sign in'
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-email]')
    await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
    type('[data-testid="guest-account-claim"] #email', 'ann@example.com')
    await until(() => world.asked, 'Account already exists')
    assert.equal(world.asked.title, 'Account already exists')
    await until(() => here().startsWith('/login/'), 'the sign-in page')
    assert.equal(world.sessions.length, 0)
    await signInHere()
    await paysFor(one, 'after signing in')
    slatesCame()
    assert.equal(win.sessionStorage.getItem('sb-pay-after-sign-in'), null, 'nothing is left to open a sheet later')
  })

  link(`${one.what}: the same with Google on the sign-in page, one sheet and one payment`, async () => {
    world.taken.add('ann@example.com')
    world.choose = 'Sign in'
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-email]')
    await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
    type('[data-testid="guest-account-claim"] #email', 'ann@example.com')
    await until(() => here().startsWith('/login/') && document.querySelector('[data-auth-root] [data-social-provider="google"]'), 'the sign-in page')
    press('[data-auth-root] [data-social-provider="google"]')
    world.signIn('google')
    world.google.done()
    await paysFor(one, 'after Google')
    slatesCame()
  })

  link(`${one.what}: the same with a new password, which waits for that address alone`, async () => {
    world.taken.add('ann@example.com')
    world.choose = 'Reset password'
    open(one.address)
    await accountStep(one)
    press('[data-pay-account-email]')
    await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
    type('[data-testid="guest-account-claim"] #email', 'ann@example.com')
    await until(() => world.asked, 'Account already exists')
    const ann = { emails: [{ address: 'ann@example.com' }] }
    const kept = { ...win.localStorage }
    assert.equal(recalledLoginReturn(win.localStorage, Date.now(), { emails: [{ address: 'bob@example.com' }] }), '/', 'nobody else is brought there')
    for (const [k, v] of Object.entries(kept)) win.localStorage.setItem(k, v)
    assert.equal(recalledLoginReturn(win.localStorage, Date.now(), ann), one.address)
  })
}

link('a password sign-in that the page hears of late: the sheet opens once, and its link is not gone to again', async () => {
  world.taken.add('ann@example.com')
  world.choose = 'Sign in'
  world.late = true
  const push = win.history.pushState, replace = win.history.replaceState, gone = []
  for (const [name, own] of [['pushState', push], ['replaceState', replace]]) win.history[name] = function (state, title, to) { if (/[?&]pay=/.test(String(to)) && !/^\/login/.test(String(to))) gone.push(String(to)); return own.call(this, state, title, to) }
  try {
    open(LINKS[0].address)
    await accountStep(LINKS[0])
    press('[data-pay-account-email]')
    await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
    type('[data-testid="guest-account-claim"] #email', 'ann@example.com')
    await until(() => here().startsWith('/login/'), 'the sign-in page')
    gone.length = 0
    await signInHere()
    await paysFor(LINKS[0], 'after signing in')
    assert.equal(gone.length, 1, `brought there once: ${gone.join(' ')}`)
  } finally { delete win.history.pushState; delete win.history.replaceState }
})

link('the account form given up: nothing waits, and a later sign-in opens no sheet', async () => {
  open(LINKS[0].address)
  await accountStep(LINKS[0])
  press('[data-pay-account-email]')
  await until(() => document.querySelector('[data-auth="dismiss"]'), 'the account form')
  press('[data-auth="dismiss"]')
  await wait(100)
  world.signIn('password')
  await wait(400)
  assert.equal(stage(), 'closed')
  assert.deepEqual(world.sessions, [])
})

for (const how of ['google', 'account']) {
  link(`someone who has Pro opens the Pro link signed out (${how}): once signed in they see Your Pro, no payment`, async () => {
    world.hasPro = true
    world.taken.add('ann@example.com')
    world.choose = 'Sign in'
    open(LINKS[0].address)
    await accountStep(LINKS[0])
    if (how === 'google') {
      press('[data-pay-account-provider="google"]')
      world.signIn('google')
      world.google.done()
    } else {
      press('[data-pay-account-email]')
      await until(() => document.querySelector('[data-testid="guest-account-claim"] #email'), 'the account form')
      type('[data-testid="guest-account-claim"] #email', 'ann@example.com')
      await until(() => here().startsWith('/login/'), 'the sign-in page')
      await signInHere()
    }
    await until(() => stage() === 'manage' || /Your Pro|Slatebox Pro is on|Renews/i.test(says()), 'Your Pro')
    await wait(400)
    assert.doesNotMatch(says(), /First, your account|Get Slatebox Pro/)
    assert.ok(world.sessions.length <= 1, `not asked again: ${JSON.stringify(world.sessions)}`)
    slatesCame()
  })
}

link('a balance link for a guest who is here already: the balance, over their slates', async () => {
  world.makeGuest()
  open('/profile?tab=credits&pay=topup')
  await accountStep(LINKS[1])
  await until(() => document.querySelector('[data-page="slates"]'), 'their slates under it')
  await wait(300)
  assert.match(says(), LINKS[1].lead, 'still the balance')
})

link('a Pro link that names the yearly plan, for a guest who is here already: that plan, over their slates', async () => {
  world.makeGuest()
  open('/profile?tab=credits&pay=pro&plan=yearly')
  await accountStep(LINKS[0])
  await until(() => document.querySelector('[data-page="slates"]'), 'their slates under it')
  await wait(300)
  assert.equal(document.querySelector('.pay-sheet input[type="radio"][value="year"]').checked, true)
})

for (const pay of ['manage', 'card']) {
  for (const who of ['nobody', 'a guest']) {
    link(`Your Pro's link (${pay}) for ${who}: they sign in first, and are never offered Pro`, async () => {
      world.hasPro = true
      if (who === 'a guest') world.makeGuest()
      open(`/profile?tab=credits&pay=${pay}`)
      await until(() => here().startsWith('/login'), 'the sign-in page')
      await wait(100)
      assert.equal(here(), `/login?pay=${pay}`)
      assert.equal(stage(), 'closed')
      await signInHere()
      await until(() => stage() !== 'closed', 'the pane')
      assert.match(here(), /^\/profile/)
      assert.doesNotMatch(says(), /Get Slatebox Pro|First, your account/)
      assert.ok(!world.sessions.some(({ name }) => /checkout$|createTopUp$/.test(name) && !/card/i.test(name)), JSON.stringify(world.sessions))
    })
  }
}

link('a member who signed out signs in first, and comes back to the balance the link is for', async () => {
  markSignedOut(win.localStorage)
  open('/profile?tab=credits&pay=topup&wallet=team')
  await until(() => here().startsWith('/login'), 'the sign-in page')
  assert.equal(world.guests, 0)
  await signInHere()
  await until(() => world.sessions.length > 0, 'the balance')
  assert.match(world.sessions[0].name, /createTopUp$/)
  assert.equal(world.sessions[0].wallet, 'team')
})

for (const query of ['pay=https://evil.example', 'pay=//evil.example', 'pay=refund', 'pay=pro&plan=https://evil.example', 'pay=', 'next=https://evil.example', 'pay=__proto__']) {
  link(`what a link says beyond the list is not read (${query})`, async () => {
    open(`/profile?tab=credits&${query}`)
    await until(() => stage() === 'account', 'Get Pro, as Credits always meant for a visitor')
    assert.match(says(), LINKS[0].lead)
    assert.doesNotMatch(here() + win.sessionStorage.getItem('sb-pay-after-sign-in') + document.body.innerHTML, /evil/)
    assert.deepEqual(world.sessions, [])
  })
}

test('someone sent on after signing in is there already once the sheet took its part of the address, in older browsers too', async () => {
  const { arrivedAt } = await import('../web/app/imports/ui/components/billing/pay/pay-url.mjs')
  const { prototype } = URLSearchParams
  const size = Object.getOwnPropertyDescriptor(prototype, 'size')
  const all = (browser) => {
    assert.equal(arrivedAt('/profile?tab=credits&pay=pro&plan=yearly', '/profile?tab=credits'), true, browser)
    assert.equal(arrivedAt('/profile?tab=credits&pay=pro&plan=yearly', '/profile'), false, browser)
    assert.equal(arrivedAt('/team?pay=business', '/team'), true, browser)
    assert.equal(arrivedAt('/profile?tab=credits', '/profile'), false, browser)
  }
  all('with URLSearchParams.size')
  // (Safari before 17, Chrome before 113)
  delete prototype.size
  try { assert.equal(new URLSearchParams('a=1').size, undefined); all('without it') } finally { Object.defineProperty(prototype, 'size', size) }
})
