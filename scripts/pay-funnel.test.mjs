// The pay funnel (growth, 2026-12-02): the Pro and Business pay sheet shown (by where it was opened), a Checkout session
// made, paid, run out unpaid, and the sheet closed without paying (with how far the person got); and the one in-app note
// after a closed Get Pro sheet. Privacy: no card data, no email, no account id in a counted row.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { PAY_CLOSE_STAGES, PAY_STEPS, PAY_SURFACES, SIDE_STEPS, payKind, paySurface, readPayKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel, growthSummary, payMark } from '../web/app/server/growth/funnel-core.mjs'
import { checkoutProduct, payFunnelStep } from '../web/app/server/pay-funnel.mjs'
import { CHECKOUT_TRIED as SERVER_TRIED, NUDGE_EVERY_DAYS, NUDGE_WINDOW_MS, businessCovers, checkoutTried as serverTried, nudgeArms, nudgeDue } from '../web/app/server/pro-nudge.mjs'
import { initialSheet, sheetReducer } from '../web/app/imports/ui/components/billing/pay/sheet-machine.mjs'
import { CHECKOUT_CANCELLED_EVENT, CHECKOUT_TRIED, NUDGE_DELAY_MS, PRO_NUDGE, checkoutTried, closeStage, nudgeQuiet, payTransitions, surfaceOf } from '../web/app/imports/ui/components/billing/pay/pay-funnel.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const DAY = 86_400_000
const T0 = Date.parse('2026-12-02T12:00:00Z')

// --- a small in-memory stand-in for the raw collections ($exists, $ne and equality) -----------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => {
  const have = get(doc, path)
  if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
  if (want && typeof want === 'object' && '$ne' in want) return have !== want.$ne
  return have === want
})
function collection() {
  const rows = new Map()
  let next = 0
  return {
    rows,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne() { return { deletedCount: 0 } },
  }
}

function setup({ on = true, now = T0 } = {}) {
  const clock = { at: now }
  const stores = { events: collection(), days: collection(), people: collection() }
  const io = { account: async () => ({ createdAt: new Date(now - DAY), isAnonymous: false }), state: async () => ({ paid: {} }) }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => on, now: () => clock.at, log: { warn() {} } })
  const count = (step, kind) => [...stores.days.rows.values()].filter((r) => r.step === step && r.kind === kind).reduce((n, r) => n + r.n, 0)
  const person = (id, extra = {}) => stores.people.rows.set(id, { _id: id, source: 'direct', campaign: null, firstDay: '2026-12-01', steps: {}, ...extra })
  return { funnel, stores, clock, count, person }
}

// --- the shared rules --------------------------------------------------------------------------
test('pay steps, plans, surfaces and stages: a kind is said one way and read back the same', () => {
  assert.deepEqual([...PAY_STEPS], ['pay-sheet-shown', 'checkout-started', 'checkout-completed', 'checkout-expired', 'pay-sheet-closed'])
  assert.deepEqual([...PAY_CLOSE_STAGES], ['before-account', 'before-card', 'after-card', 'after-error'])
  for (const step of PAY_STEPS) assert.ok(!SIDE_STEPS.includes(step), 'counted by payStep only, never once for good like a side step')
  assert.equal(payKind('pay-sheet-shown', { plan: 'pro', surface: 'menu' }), 'pro.menu')
  assert.equal(payKind('checkout-started', { plan: 'business', surface: 'team' }), 'business.team')
  assert.equal(payKind('pay-sheet-closed', { plan: 'pro', surface: 'draft', stage: 'after-card' }), 'pro.draft.after-card')
  assert.equal(payKind('pay-sheet-closed', { plan: 'pro', surface: 'draft' }), null, 'a close says how far')
  assert.equal(payKind('pay-sheet-shown', { plan: 'topup', surface: 'menu' }), null, 'Pro and Business only')
  assert.equal(payKind('pay-sheet-shown', { plan: 'pro', surface: 'https://evil.example/?email=a@b.c' }), 'pro.other', 'a made-up surface is "other"')
  assert.equal(paySurface(undefined), 'other')
  assert.ok(PAY_SURFACES.includes('recovery'))
  assert.deepEqual(readPayKind('pro.draft.after-card'), { plan: 'pro', surface: 'draft', stage: 'after-card' })
  assert.deepEqual(readPayKind('business.team'), { plan: 'business', surface: 'team', stage: null })
  assert.equal(readPayKind('pro.nowhere'), null)
  assert.equal(readPayKind('pro.menu.typed-4242'), null)
})

// --- the recorder -----------------------------------------------------------------------------
test('each pay step counts once per account per day per kind; a new day counts again', async () => {
  const { funnel, clock, count, person, stores } = setup()
  person('u1')
  assert.equal(await funnel.payStep({ userId: 'u1', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' }), true)
  assert.equal(await funnel.payStep({ userId: 'u1', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' }), false, 'a reopen the same day')
  assert.equal(await funnel.payStep({ userId: 'u1', step: 'pay-sheet-shown', plan: 'pro', surface: 'profile' }), true, 'another surface is another kind')
  assert.equal(count('pay-sheet-shown', 'pro.menu'), 1)
  clock.at += DAY
  assert.equal(await funnel.payStep({ userId: 'u1', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' }), true)
  assert.equal(count('pay-sheet-shown', 'pro.menu'), 2)
  // the mark is a dot-free field on the people row, the day as its value
  assert.equal(stores.people.rows.get('u1').payDay[payMark('pay-sheet-shown', 'pro.menu').slice('payDay.'.length)], '2026-12-03')
})

test('the server\'s own steps count under the surface the account last opened that plan\'s sheet from', async () => {
  const { funnel, count, person } = setup()
  person('u2')
  assert.equal(await funnel.payStep({ userId: 'u2', step: 'checkout-started', plan: 'pro' }), true)
  assert.equal(count('checkout-started', 'pro.other'), 1, 'no sheet seen yet (a hosted page, an old tab)')
  await funnel.payStep({ userId: 'u2', step: 'pay-sheet-shown', plan: 'pro', surface: 'draft' })
  await funnel.payStep({ userId: 'u2', step: 'pay-sheet-shown', plan: 'business', surface: 'team' })
  // a surface sent by the page for a server step is never believed
  assert.equal(await funnel.payStep({ userId: 'u2', step: 'checkout-expired', plan: 'pro', surface: 'menu' }), true)
  assert.equal(count('checkout-expired', 'pro.draft'), 1)
  assert.equal(await funnel.payStep({ userId: 'u2', step: 'checkout-completed', plan: 'business' }), true)
  assert.equal(count('checkout-completed', 'business.team'), 1)
  assert.equal(await funnel.payStep({ userId: 'u2', step: 'pay-sheet-closed', plan: 'pro', surface: 'draft', stage: 'before-card' }), true)
  assert.equal(count('pay-sheet-closed', 'pro.draft.before-card'), 1)
})

test('no account id, card or address in a counted row; nothing off Cloud, without a people row, or for a bad step', async () => {
  const { funnel, stores, person } = setup()
  person('u3')
  await funnel.payStep({ userId: 'u3', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' })
  for (const row of [...stores.events.rows.values(), ...stores.days.rows.values()]) {
    assert.ok(!JSON.stringify(row).includes('u3'), 'no account id')
    assert.deepEqual(Object.keys(row).filter((k) => !['_id', 'step', 'kind', 'source', 'campaign', 'day', 'week', 'at', 'n'].includes(k)), [])
  }
  assert.equal(await funnel.payStep({ userId: 'nobody', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' }), false, 'its browser never reported (Do Not Track)')
  assert.equal(await funnel.payStep({ userId: 'u3', step: 'pay-sheet-opened', plan: 'pro' }), false)
  assert.equal(await funnel.payStep({ userId: 'u3', step: 'pay-sheet-closed', plan: 'pro', surface: 'menu', stage: 'card-4242' }), false)
  const off = setup({ on: false })
  off.person('u4')
  assert.equal(await off.funnel.payStep({ userId: 'u4', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' }), false)
  assert.equal(off.stores.events.rows.size, 0)
})

test('our own probes are recorded but marked, never in the counts; an account from before the funnel still counts', async () => {
  const { funnel, stores, count, person } = setup()
  person('p1', { probe: true })
  person('old', { source: 'existing' })
  await funnel.payStep({ userId: 'p1', step: 'pay-sheet-shown', plan: 'pro', surface: 'menu' })
  assert.equal(count('pay-sheet-shown', 'pro.menu'), 0)
  assert.equal([...stores.events.rows.values()].filter((r) => r.probe).length, 1)
  assert.equal(await funnel.payStep({ userId: 'old', step: 'pay-sheet-shown', plan: 'pro', surface: 'profile' }), true)
  // the Growth page's summary reads the funnel's own steps only: pay steps never move its shares
  const summary = growthSummary([...stores.days.rows.values()], { now: T0 })
  assert.equal(summary.totals.steps.paid, 0)
})

// --- the processor's events -------------------------------------------------------------------
test('a Checkout session says what it was for; Pro and Business sessions are funnel steps when paid or run out', () => {
  assert.equal(checkoutProduct({ metadata: { product: 'pro', userId: 'u' } }), 'pro')
  assert.equal(checkoutProduct({ metadata: { product: 'business', orgId: 'o', userId: 'u' } }), 'business')
  assert.equal(checkoutProduct({ metadata: { walletId: 'user:u', ledgerKey: 'k' } }), 'topup')
  assert.equal(checkoutProduct({ metadata: { purpose: 'pro-card', userId: 'u' } }), 'card')
  assert.equal(checkoutProduct({ metadata: {} }), null)
  const ev = (type, object) => ({ type, data: { object } })
  const pro = { metadata: { product: 'pro', userId: 'u1' }, status: 'complete', payment_status: 'paid' }
  assert.deepEqual(payFunnelStep(ev('checkout.session.completed', pro)), { userId: 'u1', step: 'checkout-completed', plan: 'pro', probe: false })
  assert.equal(payFunnelStep(ev('checkout.session.completed', { ...pro, payment_status: 'unpaid' })), null, 'an async method still processing')
  assert.deepEqual(payFunnelStep(ev('checkout.session.async_payment_succeeded', pro)), { userId: 'u1', step: 'checkout-completed', plan: 'pro', probe: false })
  assert.deepEqual(payFunnelStep(ev('checkout.session.expired', { metadata: { product: 'business', userId: 'u2' }, status: 'expired' })), { userId: 'u2', step: 'checkout-expired', plan: 'business', probe: false })
  // our own probe's session (metadata probe '1', unlinked-subscriptions.mjs probeMetadata) says so
  assert.deepEqual(payFunnelStep(ev('checkout.session.expired', { metadata: { product: 'pro', userId: 'u9', probe: '1' }, status: 'expired' })), { userId: 'u9', step: 'checkout-expired', plan: 'pro', probe: true })
  assert.equal(payFunnelStep(ev('checkout.session.expired', { metadata: { walletId: 'user:u3' } })), null, 'a top-up is not in the pay funnel')
  assert.equal(payFunnelStep(ev('customer.subscription.updated', pro)), null)
})

test('the webhook keeps each Checkout event\'s product beside its id, and hands Pro and Business steps to the funnel', () => {
  const hooks = read('web/app/server/stripeHooks.js')
  // counted only by the delivery that recorded the event: a retried or concurrent delivery never counts twice
  assert.match(hooks, /const recorded = await recordOnce\(StripeEvents, [^\n]*\n[\s\S]*?const funnel = recorded\?\.upsertedCount === 1 \? payFunnelStep\(stripeEvent\) : null\n\s*if \(funnel\) growthPay\(funnel\.userId, funnel\.step, funnel\.plan, \{ probe: funnel\.probe \}\)/)
  assert.ok(hooks.indexOf('const recorded = await recordOnce') < hooks.indexOf('growthPay(funnel.userId'), 'recorded before it is counted')
  assert.match(hooks, /checkoutProduct\(stripeEvent\.data\?\.object\) : null/)
  assert.match(hooks, /handled: result\.handled, \.\.\.\(product && \{ product \}\)/)
  // a session made: counted where it is made, only once it was
  // (and with the same probe mark the session's metadata carries)
  assert.match(read('web/app/server/methods/pro.js'), /const session = await managed\(\(\) => startProCheckout[\s\S]*?growthPay\(user\._id, 'checkout-started', 'pro', \{ probe \}\)\n\s*return session/)
  assert.match(read('web/app/server/methods/business.js'), /const session = await managed\(async \(\) => startBusinessCheckout[\s\S]*?growthPay\(user\._id, 'checkout-started', 'business', \{ probe \}\)\n\s*return session/)
  const meteor = read('web/app/server/growth/meteor.js')
  assert.match(meteor, /async \[CONSTANTS\.methods\.growth\.pay\]\(input\) \{\n\s*if \(!on\(\) \|\| !this\.userId/)
  assert.match(meteor, /name: CONSTANTS\.methods\.growth\.pay, connectionId: \(\) => true \}, 10, 60000/)
})

test('a pay step our own probe made is recorded but marked, never in the counts, even when the account\'s row is not a probe', async () => {
  const { funnel, stores, count, person } = setup()
  person('w1')
  // the audit walk's user agent (slatebox-probe) or a session whose metadata says probe '1'
  assert.equal(await funnel.payStep({ userId: 'w1', step: 'checkout-started', plan: 'pro', probe: true }), true)
  assert.equal(await funnel.payStep({ userId: 'w1', step: 'checkout-expired', plan: 'pro', probe: true }), true)
  assert.equal(count('checkout-started', 'pro.other'), 0)
  assert.equal(count('checkout-expired', 'pro.other'), 0)
  assert.equal([...stores.events.rows.values()].filter((r) => r.probe === true && ['checkout-started', 'checkout-expired'].includes(r.step)).length, 2)
  // a real buyer's step still counts
  person('r1')
  assert.equal(await funnel.payStep({ userId: 'r1', step: 'checkout-started', plan: 'pro' }), true)
  assert.equal(count('checkout-started', 'pro.other'), 1)
  // the page's growth.pay passes the connection's probe user agent too
  assert.match(read('web/app/server/growth/meteor.js'), /stage, probe: probeFromHeaders\(this\.connection\?\.httpHeaders\) \}\)/)
  assert.match(read('web/app/server/growth/meteor.js'), /export function growthPay\(userId, step, plan, \{ probe = false \} = \{\}\) \{\n\s*growth\.payStep\(\{ userId, step, plan, probe: probe === true \}\)/)
})

// --- the page ---------------------------------------------------------------------------------
const A1 = '11111111-1111-4111-8111-111111111111'
const A2 = '22222222-2222-4222-8222-222222222222'
const openPro = (surface) => sheetReducer(initialSheet, { type: 'open', request: { action: 'pro', from: 'profile', ...(surface && { surface }) }, attemptId: A1, choice: { interval: 'month' }, inApp: true })

test('the card field marks a pane touched (never what was typed); a new open starts untouched', () => {
  const ready = sheetReducer(openPro('menu'), { type: 'session', attemptId: A1, ui: 'elements', clientSecret: 'cs_secret', sessionId: 'cs_1' })
  assert.equal(ready.touched, false)
  const touched = sheetReducer(ready, { type: 'card-touched' })
  assert.equal(touched.touched, true)
  assert.equal(sheetReducer(touched, { type: 'card-touched' }), touched, 'said once')
  assert.equal(sheetReducer(openPro('menu'), { type: 'card-touched' }).touched, false, 'no field while preparing')
  assert.equal(sheetReducer(touched, { type: 'change', choice: { interval: 'year' }, attemptId: A2 }).touched, true, 'a change of interval keeps it')
  assert.equal(sheetReducer(touched, { type: 'close' }).touched, false)
  const checkout = read('web/app/imports/ui/components/billing/pay/StripeCheckout.jsx')
  assert.match(checkout, /onChange=\{e => \{ if \(e && e\.empty === false && onTouched\) onTouched\(\) \}\}/)
})

test('shown and closed: once per pane, with where it was opened and how far the person got', () => {
  const opened = openPro('menu')
  assert.deepEqual(payTransitions(initialSheet, opened), [{ step: 'shown', plan: 'pro', surface: 'menu' }])
  const ready = sheetReducer(opened, { type: 'session', attemptId: A1, ui: 'elements', clientSecret: 'cs_secret', sessionId: 'cs_1' })
  assert.deepEqual(payTransitions(opened, ready), [], 'the session arriving is the same pane')
  const year = sheetReducer(ready, { type: 'change', choice: { interval: 'year' }, attemptId: A2 })
  assert.deepEqual(payTransitions(ready, year), [], 'a change of interval is the same pane')
  assert.deepEqual(payTransitions(ready, sheetReducer(ready, { type: 'close' })), [{ step: 'closed', plan: 'pro', surface: 'menu', stage: 'before-card' }])
  const touched = sheetReducer(ready, { type: 'card-touched' })
  assert.equal(payTransitions(touched, sheetReducer(touched, { type: 'close' }))[0].stage, 'after-card')
  const paying = sheetReducer(touched, { type: 'pay' })
  const declined = sheetReducer(paying, { type: 'confirmed', result: { error: { code: 'paymentFailed', message: 'Your card was declined.' } } })
  assert.equal(closeStage(declined), 'after-error')
  // no answer: counted the same way, and marked, so that nobody says the card wasn't charged
  const lost = sheetReducer(sheetReducer(ready, { type: 'pay' }), { type: 'threw' })
  assert.deepEqual(payTransitions(lost, sheetReducer(lost, { type: 'close' })), [{ step: 'closed', plan: 'pro', surface: 'menu', stage: 'after-error', unsure: true }])
  // paid: the Welcome, then its close, is never a close without paying
  const paid = sheetReducer(paying, { type: 'confirmed', result: { type: 'success', session: { id: 'cs_1', status: { type: 'complete', paymentStatus: 'paid' } } } })
  assert.deepEqual(payTransitions(paying, paid), [])
  assert.deepEqual(payTransitions(paid, sheetReducer(paid, { type: 'close' })), [])
  // top-ups and Your Pro are not in this funnel; the surface falls back to from (draft, call, …)
  const topup = sheetReducer(initialSheet, { type: 'open', request: { action: 'topup', wallet: 'me' }, attemptId: A1, choice: { amountCents: 1000 }, inApp: true })
  assert.deepEqual(payTransitions(initialSheet, topup), [])
  assert.equal(surfaceOf({ from: 'draft' }), 'draft')
  assert.equal(surfaceOf({ from: 'profile', surface: 'recovery' }), 'recovery')
  // a session that could not be made (no reason from the server): the same pane, Try again, closed before the card
  const failed = sheetReducer(opened, { type: 'refused', attemptId: A1, transient: true })
  assert.equal(failed.stage, 'retry')
  assert.deepEqual(payTransitions(opened, failed), [], 'the retry is the same pane')
  assert.deepEqual(payTransitions(failed, sheetReducer(failed, { type: 'close' })), [{ step: 'closed', plan: 'pro', surface: 'menu', stage: 'before-card' }])
  // a refusal while preparing (an unconfirmed address): shown, then closed before the card
  const blocked = sheetReducer(opened, { type: 'refused', attemptId: A1, code: 'verify', reason: 'Confirm your email address.' })
  assert.equal(payTransitions(blocked, sheetReducer(blocked, { type: 'close' }))[0].stage, 'before-card')
})

test('every surface that opens Pro or Business says which, and the host reports through growth.pay', () => {
  assert.match(read('web/app/imports/ui/components/AccountMenu.jsx'), /paySheet\.open\(\{ action: pro\.action, from: 'profile', surface: 'menu' \}\)/)
  assert.match(read('web/app/imports/ui/components/teams/BusinessPanel.jsx'), /open\(\{ action: 'business', teamId, surface: 'team', choice: \{ interval: 'month' \} \}\)/)
  const host = read('web/app/imports/ui/components/billing/pay/PaySheetHost.jsx')
  assert.match(host, /surface: asked\.open\.from === 'site' \? 'site' : 'link'/)
  assert.match(host, /for \(const change of payTransitions\(prev, state\)\) \{\n\s*reportPay\(change\.step, change\)\n\s*if \(change\.step === 'closed' && change\.plan === 'pro' && account === 'member' && !change\.unsure\) proSheetClosed\(change\.stage\)/)
  assert.match(host, /surface: 'recovery'/)
  assert.match(read('web/app/imports/ui/components/billing/pay/PaySheet.jsx'), /surface: 'manage' \}/)
  const report = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(report, /export function reportPay\(step, \{ plan, surface, stage = null \}\) \{\n\s*try \{\n\s*if \(!counting\(\) \|\| !Meteor\.userId\(\)\) return\n\s*Meteor\.callAsync\('growth\.pay', \{ step, plan, surface, \.\.\.\(stage && \{ stage \}\) \}\)/)
})

// --- the note after a closed Get Pro sheet ----------------------------------------------------
const member = (extra = {}) => ({ isAnonymous: false, pro: null, ...extra })

test('the note: right after a cancelled or refused checkout only, once, never for guests, Pro, Business members or where Pro is not sold', () => {
  const MIN = 60_000
  const armed = member({ proNudge: { armedAt: T0 - 5_000 } })
  assert.equal(NUDGE_EVERY_DAYS, 7)
  assert.equal(nudgeDue({ user: armed, onSale: true, now: T0 }), true)
  assert.equal(nudgeDue({ user: armed, onSale: false, now: T0 }), false, 'self-host, or the meter off')
  assert.equal(nudgeDue({ user: { ...armed, isAnonymous: true }, onSale: true, now: T0 }), false, 'a guest')
  assert.equal(nudgeDue({ user: { ...armed, pro: { status: 'active' } }, onSale: true, now: T0 }), false, 'Pro')
  assert.equal(nudgeDue({ user: { ...armed, pro: { status: 'past_due' } }, onSale: true, now: T0 }), false, 'a Pro still held')
  assert.equal(nudgeDue({ user: armed, covered: true, onSale: true, now: T0 }), false, 'their team\'s Business covers them')
  assert.equal(nudgeDue({ user: member(), onSale: true, now: T0 }), false, 'never cancelled a checkout')
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - 5_000, off: true } }), onSale: true, now: T0 }), false, 'Not now')
  // owner 2026-12-17: never on a later page load. A close a day ago (the old "later session" note) is not due
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - DAY } }), onSale: true, now: T0 }), false, 'a day after the close')
  assert.equal(NUDGE_WINDOW_MS, 2 * MIN)
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - NUDGE_WINDOW_MS } }), onSale: true, now: T0 }), true)
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - NUDGE_WINDOW_MS - 1 } }), onSale: true, now: T0 }), false, 'past the window')
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 + MIN } }), onSale: true, now: T0 }), false, 'a close from the future')
  // shown for this close: not again
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - 5_000, shownAt: T0 - 2_000 } }), onSale: true, now: T0 }), false)
  // cancelled again within the week it was shown: quiet
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - 5_000, shownAt: T0 - 3 * DAY } }), onSale: true, now: T0 }), false)
  assert.equal(nudgeDue({ user: member({ proNudge: { armedAt: T0 - 5_000, shownAt: T0 - 8 * DAY } }), onSale: true, now: T0 }), true)
  assert.equal(nudgeArms(member()), true)
  assert.equal(nudgeArms({ isAnonymous: true }), false)
  assert.equal(nudgeArms(member({ proNudge: { off: true } })), false)
  assert.equal(businessCovers({ business: { status: 'active' } }), true)
  assert.equal(businessCovers({ business: { status: 'canceled' } }), false)
  assert.equal(businessCovers({ business: { status: 'past_due' } }), true, 'a Business payment being retried still covers them')
  assert.equal(businessCovers({ business: { status: 'active', until: T0 + DAY } }, T0), true, 'a contract still running')
  assert.equal(businessCovers({ business: { status: 'active', until: T0 - DAY } }, T0), false, 'a contract that ended')
  assert.equal(businessCovers(null), false)
  // a checkout was tried: a card typed, or a payment refused. A pane closed before that is not one
  assert.deepEqual([...CHECKOUT_TRIED], ['after-card', 'after-error'])
  assert.deepEqual([...SERVER_TRIED], [...CHECKOUT_TRIED])
  for (const stage of ['after-card', 'after-error']) { assert.equal(checkoutTried(stage), true); assert.equal(serverTried(stage), true) }
  for (const stage of ['before-card', 'before-account', null, undefined, 'x']) { assert.equal(checkoutTried(stage), false, String(stage)); assert.equal(serverTried(stage), false, String(stage)) }
})

test('the note\'s words: what Pro adds as the pricing page says it, nothing charged, Get Pro and Not now', () => {
  // both prices (yearly is cheaper by the month, so never "from $5 a month"), before tax as the pricing page says
  assert.equal(PRO_NUDGE.lead, 'Slatebox Pro adds Pro credits each month for your agent drafts and calls: $5 a month or $50 a year, plus tax where applicable.')
  assert.equal(PRO_NUDGE.charged, "Your card wasn't charged.")
  assert.equal(PRO_NUDGE.action, 'Get Pro')
  assert.equal(PRO_NUDGE.later, 'Not now')
  for (const text of Object.values(PRO_NUDGE)) {
    assert.doesNotMatch(text, /\bAI\b|upgrade|unlock|colour|cancell/i)
  }
})

test('the note is in the app only: asked right after this tab\'s own cancelled checkout, never on a page load, never on a call', () => {
  assert.equal(nudgeQuiet({}), true)
  for (const busy of ['huddle', 'presenting', 'liveBar', 'embedded', 'sheetOpen']) assert.equal(nudgeQuiet({ [busy]: true }), false, busy)
  const note = read('web/app/imports/ui/components/billing/pay/ProNudge.jsx')
  // nothing is asked on a load: only the tab's own event, fired once the server armed a tried checkout
  assert.match(note, /if \(armed === true && checkoutTried\(stage\)\) window\.dispatchEvent\(new CustomEvent\(CHECKOUT_CANCELLED_EVENT\)\)/)
  assert.match(note, /window\.addEventListener\(CHECKOUT_CANCELLED_EVENT, heard\)/)
  assert.match(note, /if \(!due \|\| account !== 'member' \|\| !paymentsHere\(\) \|\| !quiet\) return undefined/)
  assert.doesNotMatch(note, /sessionStorage|CLOSED_THIS_SESSION_KEY|tabStore/)
  assert.equal(CHECKOUT_CANCELLED_EVENT, 'sb-pro-checkout-cancelled')
  assert.ok(NUDGE_DELAY_MS <= 2000, 'right after the close')
  assert.match(note, /onPage\('\[data-live-bar\]'\)/)
  // the foot of the screen's first turn, as a balanced card
  assert.match(note, /const turn = useBottomTurn\('proOffer', up\)/)
  assert.match(note, /if \(!up \|\| !turn\) return null/)
  assert.match(note, /<BalancedCard kind="pro-offer"/)
  assert.match(note, /Meteor\.callAsync\(CONSTANTS\.methods\.pro\.nudgeOff\)/)
  assert.match(read('web/app/imports/ui/components/billing/pay/PaySheetHost.jsx'), /account === 'member' && !change\.unsure\) proSheetClosed\(change\.stage\)/)
  // never an email: nothing here or in the server's nudge sends one
  for (const text of [note, read('web/app/server/pro-nudge.mjs')]) assert.doesNotMatch(text, /Email\.send|sendEmail|meteor\/email|email\/templates/)
  const pro = read('web/app/server/methods/pro.js')
  // only a tried checkout arms it; showing it is claimed at once (two tabs never both show it); Not now is for good; only where Pro is sold
  assert.match(pro, /if \(!this\.userId \|\| !checkoutTried\(stage\) \|\| !\(await nudgeHere\(\)\)\) return false/)
  assert.match(pro, /\{ _id: this\.userId, 'proNudge\.armedAt': armedAt, 'proNudge\.shownAt': shownAt, 'proNudge\.off': \{ \$ne: true \} \}/)
  assert.match(pro, /\$set: \{ 'proNudge\.off': true \}/)
  assert.match(pro, /async function nudgeHere\(\) \{\n\s*try \{\n\s*requireCloud\(\)/)
  // users.proNudge is never published
  assert.doesNotMatch(read('web/app/server/publications.js'), /proNudge/)
  assert.match(read('web/app/server/metering/limits.mjs'), /const NUDGE = \['pro\.sheetClosed', 'pro\.nudge', 'pro\.nudgeOff'\]/)
})

test('the ended Listening bar after a free listening try is its own surface (growth tick 45)', async () => {
  assert.ok(PAY_SURFACES.includes('live'))
  assert.equal(paySurface('live'), 'live')
  assert.equal(payKind('pay-sheet-shown', { plan: 'pro', surface: 'live' }), 'pro.live')
  assert.equal(payKind('pay-sheet-closed', { plan: 'pro', surface: 'live', stage: 'before-card' }), 'pro.live.before-card')
  assert.deepEqual(readPayKind('pro.live'), { plan: 'pro', surface: 'live', stage: null })
  const { sheetHeader } = await import('../web/app/imports/ui/components/billing/pay/pay-copy.mjs')
  assert.equal(sheetHeader({ action: 'pro', from: 'live' }).title, 'Keep the agent listening')
})
