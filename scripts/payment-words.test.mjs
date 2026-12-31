// "Nothing was charged" is said only when Stripe itself says that the payment failed. The four payment windows (Pro,
// Business, a top-up, and a self-hosted server's upgrade or move), rendered with a stand-in Stripe.js, for each way that
// Pay can end; then every place in the code that has the sentence.
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body><div id="react-target"></div></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLIFrameElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
after(() => win.close())

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
async function until(check, label, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const got = check(); if (got) return got; await wait(10) } // eslint-disable-line no-await-in-loop
  return assert.fail(`timed out waiting for ${label}; the page says: ${document.body.textContent}`)
}

// How Pay ends: what Stripe.js answers, or throws.
const ENDS = {
  declined: { answer: { type: 'error', error: { code: 'paymentFailed', message: 'Your card was declined.' } } },
  'an expired card': { answer: { type: 'error', error: { code: 'paymentFailed', message: 'Your card has expired.' } } },
  'an error without a code': { answer: { type: 'error', error: { code: null, message: 'An unexpected error has occurred.' } } },
  'an error without a word': { answer: { type: 'error', error: {} } },
  'already processed': { answer: { type: 'error', error: { code: null, message: 'This payment has already been processed.' } } },
  'the answer is lost': { throws: new Error('Failed to fetch') },
  'the form expired': { answer: { type: 'error', error: { code: null, message: 'This Checkout Session has expired.' } } },
  'a timeout': { throws: Object.assign(new Error('The request timed out.'), { name: 'TimeoutError' }) },
}
let end = null
let fields = true
let confirms = 0
let sessions = 0
let closes = []
const element = () => {
  const on = {}
  return { mount() { setTimeout(() => (on.ready || []).forEach((f) => f({})), 5) }, on(e, f) { (on[e] ||= []).push(f) }, off() {}, update() {}, destroy() {}, focus() {} }
}
const session = { total: { subtotal: { amount: '$5.00' }, taxExclusive: { amount: '$0.00' }, total: { amount: '$5.00' } }, tax: { status: 'ready' }, status: { type: 'open' }, canConfirm: true }
globalThis.__paySheetTest = {
  settings: { public: { stripe: { inApp: true, publishableKey: 'pk_test_sheet' }, payments: { cloud: true }, baseUrl: 'http://localhost' } },
  userId: () => 'u1',
  user: () => ({ _id: 'u1', isAnonymous: false, emails: [{ address: 'u1@example.com', verified: true }] }),
  signin: { providers: [], passkeys: false, startProvider() {}, passkey() {}, email() {} },
  subscribe: () => ({ ready: () => true }),
  watch: () => () => {},
  async call(name, args) {
    if (name === 'selfhost.upgradePrices') return { prices: [{ interval: 'month', unitAmount: 800, currency: 'usd' }, { interval: 'year', unitAmount: 8000, currency: 'usd' }] }
    if (/checkout$|createTopUp$|upgradeCheckout$/i.test(name)) { sessions += 1; return { ui: 'elements', clientSecret: `cs_test_${sessions}_secret`, sessionId: `cs_test_${sessions}`, publishableKey: 'pk_test_sheet', seats: 4 } }
    if (name.endsWith('business.offer')) return { onSale: true, manager: true, members: 2, prices: [{ interval: 'month', unitAmount: 725, currency: 'usd' }, { interval: 'year', unitAmount: 7250, currency: 'usd' }] }
    if (name.endsWith('summary')) return { proState: null, credits: { draftsPerMonth: 300, draftsPerDay: 30, voiceHours: 5, videoHours: 1 }, topUpAmounts: [1000, 2500], balanceCents: 0 }
    if (name.endsWith('sheetClosed')) { closes.push(args.stage); return true }
    return null
  },
  loadStripe: async () => ({
    elements() {}, createToken() {}, createPaymentMethod() {}, confirmCardPayment() {}, registerAppInfo() {}, handleNextAction: async () => ({}),
    initCheckoutElementsSdk: () => ({
      loadActions: async () => ({ type: 'success', actions: {
        getSession: () => session,
        validateElements: async () => (fields ? { type: 'success', session } : { type: 'error', error: { code: 'validation_error', message: 'Your card number is incomplete.' } }),
        async confirm() { confirms += 1; if (end.throws) throw end.throws; return end.answer },
      } }),
      on() {}, changeAppearance() {}, loadFonts() {}, createPaymentElement: element, createExpressCheckoutElement: element,
    }),
  }),
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { Provider } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const Host = await import('../web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
const { default: UpgradeCheckout } = await import('../web/app/imports/ui/components/selfhost/UpgradeCheckout.jsx')

const h = React.createElement
const theme = createTheme({ palette: { shell: { border: '#ccc' } } })
const CHOICE = { pro: { interval: 'month' }, business: { interval: 'month' }, topup: { amountCents: 1000 } }
const button = (words) => [...document.querySelectorAll('button')].find((one) => one.textContent.startsWith(words) && !one.disabled)
/** One of the windows, with Pay ready. → { say: the alert's words, cancel: what it handed on when closed, close } */
async function windowOn(kind) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const handed = []
  if (CHOICE[kind]) {
    let open
    function Opener() { open = Host.usePaySheet().open; return null }
    flushSync(() => root.render(h(Provider, null, h(ThemeProvider, { theme }, h(MemoryRouter, null, h(Host.default, null, h(Opener)))))))
    await wait(20)
    open({ action: kind, choice: CHOICE[kind] })
  } else flushSync(() => root.render(h(ThemeProvider, { theme }, h(UpgradeCheckout, { kind, paired: true, seats: 4, onPaid() {}, onCancel: (unsure) => handed.push(unsure) }))))
  await until(() => button('Pay'), 'the Pay button')
  return {
    handed,
    async pay() {
      const before = confirms
      button('Pay').click()
      await until(() => confirms > before || !fields, 'Stripe to be asked')
      await wait(20)
      const alert = await until(() => button('Pay') && document.querySelector('[role="alert"]'), 'an answer')
      return { said: alert.textContent, confirmed: confirms - before }
    },
    /** another way to pay the same thing: yearly, or the other amount. A new form comes, with Pay ready */
    async change() {
      const other = CHOICE[kind] ? [...document.querySelectorAll('[role="radio"], input[type="radio"]')].find((one) => !(one.checked ?? one.getAttribute('aria-checked') === 'true')) : document.querySelector('[data-testid="upgrade-year"]')
      const had = sessions
      other.click()
      await until(() => sessions > had && button('Pay'), 'the new form')
      await wait(30)
      return document.querySelector('[role="alert"]')?.textContent ?? ''
    },
    close() { root.unmount(); host.remove(); document.querySelectorAll('.MuiDialog-root').forEach((one) => one.remove()) },
  }
}

const NOTHING = /nothing was charged/i
const UNKNOWN = /We don't know yet whether this payment went through\. /
const LOOK = { pro: /Wait a minute, then look at your plan before you pay again\.$/, business: /look at your team's plan before you pay again\.$/, topup: /look at your balance before you pay again\.$/, server: /Before you pay again, wait a minute, then close this and open it again\.$/, move: /Before you pay again, wait a minute, then close this and open it again\.$/ }

for (const kind of ['pro', 'business', 'topup', 'server', 'move']) {
  test(`${kind}: only Stripe's own no says that nothing was charged`, async () => {
    for (const [name, how] of Object.entries(ENDS)) {
      if (name === 'the form expired') continue // (a new form comes by itself: below)
      end = how
      const w = await windowOn(kind) // eslint-disable-line no-await-in-loop
      const { said, confirmed } = await w.pay() // eslint-disable-line no-await-in-loop
      assert.equal(confirmed, 1, name)
      if (how.answer?.error.code === 'paymentFailed') {
        assert.match(said, NOTHING, name)
        assert.doesNotMatch(said, UNKNOWN, name)
      } else {
        assert.doesNotMatch(said, NOTHING, name)
        assert.match(said, UNKNOWN, name)
        assert.match(said, LOOK[kind], name)
      }
      // Stripe's words come first when it has any; a browser's error text is never shown
      if (how.answer?.error.message) assert.ok(said.startsWith(how.answer.error.message), said)
      assert.doesNotMatch(said, /fetch|timed out|undefined|null/, name)
      w.close()
    }
  })

  test(`${kind}: a wrong field is found before anything is sent, and says only that`, async () => {
    fields = false
    try {
      const w = await windowOn(kind)
      assert.deepEqual(await w.pay(), { said: 'Your card number is incomplete.', confirmed: 0 })
      w.close()
    } finally { fields = true }
  })
}

const EARLIER = { pro: 'An earlier try may have gone through. Look at your plan before you pay again.', business: "An earlier try may have gone through. Look at your team's plan before you pay again.", topup: 'An earlier try may have gone through. Look at your balance before you pay again.', server: 'An earlier try may have gone through. Before you pay again, wait a minute, then close this and open it again.', move: 'An earlier try may have gone through. Before you pay again, wait a minute, then close this and open it again.' }
for (const kind of ['pro', 'business', 'topup', 'server', 'move']) {
  test(`${kind}: after a lost answer, a new form still says so, and so does a decline on it`, async () => {
    end = ENDS['the answer is lost']
    const w = await windowOn(kind)
    await w.pay()
    assert.equal(await w.change(), EARLIER[kind], 'another choice')
    end = ENDS.declined
    assert.equal((await w.pay()).said, `Your card was declined. ${EARLIER[kind]}`)
    w.close()
  })

  test(`${kind}: the same when the form expired in between`, async () => {
    end = ENDS['the answer is lost']
    const w = await windowOn(kind)
    await w.pay()
    end = ENDS['the form expired']
    const had = sessions
    button('Pay').click()
    await until(() => sessions > had && button('Pay') && document.querySelector('[role="alert"]')?.textContent === EARLIER[kind], 'the new form, with the words')
    end = ENDS.declined
    assert.equal((await w.pay()).said, `Your card was declined. ${EARLIER[kind]}`)
    w.close()
  })

  test(`${kind}: after a decline only, a new form has no such words`, async () => {
    end = ENDS.declined
    const w = await windowOn(kind)
    await w.pay()
    assert.equal(await w.change(), '')
    assert.match((await w.pay()).said, NOTHING)
    w.close()
  })
}

test('the server\'s upgrade: whoever closes it after a lost answer is told, and after a decline is not', async () => {
  for (const [name, unsure] of [['the answer is lost', true], ['declined', false]]) {
    end = ENDS[name]
    const w = await windowOn('move') // eslint-disable-line no-await-in-loop
    await w.pay() // eslint-disable-line no-await-in-loop
    button('Cancel').click()
    assert.deepEqual(w.handed, [unsure], name)
    w.close()
  }
})

test('Get Pro closed after a lost answer: no note that the card wasn\'t charged; after a decline there is one', async () => {
  for (const [name, noted] of [['the answer is lost', []], ['declined', ['after-error']]]) {
    end = ENDS[name]
    closes = []
    const w = await windowOn('pro') // eslint-disable-line no-await-in-loop
    await w.pay() // eslint-disable-line no-await-in-loop
    document.querySelector('[aria-label="Close"]').click()
    await until(() => !document.querySelector('[data-pay-stage]'), 'the window to close') // eslint-disable-line no-await-in-loop
    await wait(50) // eslint-disable-line no-await-in-loop
    assert.deepEqual(closes, noted, name)
    w.close()
  }
})

test('every other place with the sentence is one where Stripe has said no, or where no card was asked', () => {
  // file → how many times it is said there, outside comments. A new one: check that Stripe has said no (or that no card is asked for anything there), then add it.
  const known = {
    // the decline's two endings (code paymentFailed)
    'web/app/imports/ui/components/billing/pay/sheet-machine.mjs': 2,
    // the pending switch that Stripe ended, the switch it declined, and the bank step whose payment waits for a card again
    'web/app/imports/ui/components/billing/pay/manage-view.mjs': 3,
    // the note after Get Pro was closed before Pay, or after a decline (the case above)
    'web/app/imports/ui/components/billing/pay/pay-funnel.mjs': 1,
    // a card error from Stripe
    'web/app/server/pro-manage.mjs': 1,
    // no card is asked here: a piece of music comes off the balance only once it is on the slate, and whatever fails before
    // that charges nothing (server/sound/meter.mjs, held by sound-server.test.mjs)
    'web/app/server/sound/core.mjs': 2,
    // the same, said by the page that found out after a lost connection that no piece came
    'web/app/imports/ui/components/presentations/useTalkSound.js': 1,
    // agent use, where no card is asked for anything: what the agent did not make is not taken from the balance, and the
    // meter adds the sentence only when it has taken nothing (whole-requests.test.mjs, infographic-nothing-made.test.mjs)
    'web/app/server/metering/not-charged.mjs': 2,
    // and the short stop after several that failed one after another, or too many that came to nothing: nothing was asked for,
    // and none of those was charged (said in one place, once for who pays and once for everybody else). And twice where free
    // pictures are paused for the day, a person's or a network's: no card is asked, and none of those was charged either. And twice
    // where designs that came to nothing are paused for the day: five that failed, or many started and not used (design-runs.test.mjs)
    'web/app/server/metering/unmade-limit.mjs': 6,
    // a finished preview nobody came to look at: what it held went back when its wait was over (nothing-made-ceilings.test.mjs)
    'web/app/server/methods/canvas-conversation.js': 1,
    // read, not said: how Ask Slatebox knows that words it was handed already tell what was not charged, so it never says it twice
    'web/app/imports/api/common/chat-words.mjs': 2,
  }
  const said = {}
  const root = new URL('../', import.meta.url)
  const walk = (dir) => {
    for (const one of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      if (['node_modules', '.meteor', 'generated'].includes(one.name) || one.isSymbolicLink()) continue
      const path = `${dir}${one.name}`
      if (one.isDirectory()) walk(`${path}/`)
      else if (/\.(mjs|js|jsx)$/.test(one.name)) {
        const code = readFileSync(new URL(path, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
        const found = code.match(/nothing was charged|(?:wasn't|was not|weren't|were not|hasn't been|not been) charged|not be charged twice|won't be charged twice/gi)
        if (found) said[path] = found.length
      }
    }
  }
  for (const dir of ['web/app/client/', 'web/app/imports/', 'web/app/server/', 'enterprise/']) walk(dir)
  assert.deepEqual(said, known)
})
