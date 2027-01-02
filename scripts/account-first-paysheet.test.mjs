// Account first (growth 2026-12-09): a guest who opens Pro, Business or a top-up signs in before any payment session
// is made, then goes straight on to the payment with the plan or amount they picked. Members keep the session on open.
// The sheet's machine, the funnel and the tab's kept choice; the rendered sheet is in pay-sheet-mount.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { initialSheet, sheetReducer } from '../web/app/imports/ui/components/billing/pay/sheet-machine.mjs'
import { closeStage, payTransitions } from '../web/app/imports/ui/components/billing/pay/pay-funnel.mjs'
import { payKind, readPayKind } from '../web/app/imports/api/common/growth.mjs'
import {
  ACCOUNT_FIRST_ACTIONS, ACCOUNT_WORDS, PENDING_PAY_KEY, PENDING_PAY_TTL_MS, abandonedSignIn, accountFirst, dropPendingPay, hasPendingPay, isGuestAccount, rememberPendingPay, takePendingPay,
} from '../web/app/imports/ui/components/billing/pay/account-first.mjs'

const open = (over = {}) => sheetReducer(initialSheet, { type: 'open', request: { action: 'pro', from: 'profile', surface: 'menu' }, attemptId: 'a1', choice: { interval: 'month' }, inApp: true, ...over })
const store = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }
}

test('who signs in first: a guest or nobody, for Pro, Business and a top-up only', () => {
  assert.deepEqual([...ACCOUNT_FIRST_ACTIONS], ['pro', 'business', 'topup'])
  for (const action of ['pro', 'business', 'topup']) assert.equal(accountFirst({ action, guest: true }), true)
  for (const action of ['card', 'manage', 'verify', undefined]) assert.equal(accountFirst({ action, guest: true }), false)
  assert.equal(accountFirst({ action: 'pro', guest: false }), false)
  assert.equal(isGuestAccount({ userId: null }), true, 'nobody signed in')
  assert.equal(isGuestAccount({ userId: 'g', user: { isAnonymous: true } }), true)
  assert.equal(isGuestAccount({ userId: 'm', user: { isAnonymous: false } }), false)
  assert.equal(isGuestAccount({ userId: 'm', user: null }), false, 'an account still loading is not made to sign in again')
})

test('a guest\'s open is the account step: no stage that asks for a session', () => {
  for (const action of ['pro', 'business', 'topup']) {
    const s = open({ request: { action }, guest: true })
    assert.equal(s.stage, 'account', action)
    assert.equal(s.session, null)
    assert.equal(s.quick, false)
  }
  // a member: unchanged, the session is asked for at once
  const member = open()
  assert.equal(member.stage, 'preparing')
  assert.equal(member.quick, true)
  // in-app payments off: the account step, then the hosted Pay
  assert.equal(open({ guest: true, inApp: false }).hosted, true)
})

test('a change of plan before the account changes only the choice', () => {
  const s = sheetReducer(open({ guest: true }), { type: 'change', choice: { interval: 'year' }, attemptId: 'a2' })
  assert.equal(s.stage, 'account')
  assert.deepEqual(s.choice, { interval: 'year' })
  assert.equal(s.attemptId, 'a1', 'no attempt is spent before the account')
})

test('signed in: straight on to the payment with the choice they made, under a new attempt, once', () => {
  const before = sheetReducer(open({ guest: true }), { type: 'change', choice: { interval: 'year' }, attemptId: 'x' })
  const s = sheetReducer(before, { type: 'signed-in', attemptId: 'a9' })
  assert.equal(s.stage, 'preparing')
  assert.equal(s.quick, true, 'asked for at once')
  assert.equal(s.attemptId, 'a9')
  assert.deepEqual(s.choice, { interval: 'year' })
  assert.equal(s.request, before.request, 'the same pane (the funnel counts one shown)')
  // the hosted page: ready, the session is made on Pay
  const hosted = sheetReducer(open({ guest: true, inApp: false }), { type: 'signed-in', attemptId: 'a9' })
  assert.equal(hosted.stage, 'ready')
  assert.equal(hosted.hosted, true)
  // never from any other stage, and never without an attempt
  assert.equal(sheetReducer(open(), { type: 'signed-in', attemptId: 'a9' }).attemptId, 'a1')
  assert.equal(sheetReducer(open({ guest: true }), { type: 'signed-in' }).stage, 'account')
  assert.equal(sheetReducer(initialSheet, { type: 'signed-in', attemptId: 'a9' }), initialSheet)
})

test('the funnel: the account step is a pane shown; closing it is before-account; signing in is not a second shown', () => {
  const shown = open({ guest: true })
  assert.deepEqual(payTransitions(initialSheet, shown), [{ step: 'shown', plan: 'pro', surface: 'menu' }])
  assert.equal(closeStage(shown), 'before-account')
  assert.deepEqual(payTransitions(shown, sheetReducer(shown, { type: 'close' })), [{ step: 'closed', plan: 'pro', surface: 'menu', stage: 'before-account' }])
  const paying = sheetReducer(shown, { type: 'signed-in', attemptId: 'a2' })
  assert.deepEqual(payTransitions(shown, paying), [])
  assert.equal(payKind('pay-sheet-closed', { plan: 'pro', surface: 'menu', stage: 'before-account' }), 'pro.menu.before-account')
  assert.deepEqual(readPayKind('business.site.before-account'), { plan: 'business', surface: 'site', stage: 'before-account' })
})

test('what a guest was buying is kept for this tab only from their click: the action, the plan or amount, nothing else', () => {
  const s = store()
  assert.equal(hasPendingPay(s), false)
  assert.equal(rememberPendingPay(s, { request: { action: 'pro', from: 'site', surface: 'site', reason: 'why', email: 'x@y.z' }, choice: { interval: 'year', card: '4242' } }, 1000), true)
  assert.equal(hasPendingPay(s), true)
  const raw = JSON.parse(s.m.get(PENDING_PAY_KEY))
  assert.deepEqual(raw, { request: { action: 'pro', wallet: null, from: 'site', surface: 'site' }, choice: { interval: 'year' }, at: 1000 })
  assert.deepEqual(takePendingPay(s, 2000), { request: { action: 'pro', wallet: null, from: 'site', surface: 'site' }, choice: { interval: 'year' } })
  assert.equal(takePendingPay(s, 2000), null, 'taken once')
  // a top-up keeps its wallet and amount; Business its interval and the end-Pro choice
  rememberPendingPay(s, { request: { action: 'topup', wallet: 'team' }, choice: { amountCents: 2500 } }, 0)
  assert.deepEqual(takePendingPay(s, 1), { request: { action: 'topup', wallet: 'team', from: 'profile' }, choice: { amountCents: 2500 } })
  rememberPendingPay(s, { request: { action: 'business' }, choice: { interval: 'month', endPro: false } }, 0)
  assert.deepEqual(takePendingPay(s, 1).choice, { interval: 'month', endPro: false })
})

test('a kept choice that is too old, from the future, broken or not a payment opens nothing', () => {
  const s = store()
  rememberPendingPay(s, { request: { action: 'pro' }, choice: { interval: 'month' } }, 0)
  assert.equal(takePendingPay(s, PENDING_PAY_TTL_MS + 1), null, 'too old')
  rememberPendingPay(s, { request: { action: 'pro' } }, 10 * 60 * 1000)
  assert.equal(takePendingPay(s, 0), null, 'from the future')
  s.setItem(PENDING_PAY_KEY, '{not json')
  assert.equal(takePendingPay(s, 0), null)
  assert.equal(rememberPendingPay(s, { request: { action: 'manage' } }, 0), false)
  assert.equal(rememberPendingPay(s, { request: { action: 'card' } }, 0), false)
  s.setItem(PENDING_PAY_KEY, JSON.stringify({ request: { action: 'card' }, at: 0 }))
  assert.equal(takePendingPay(s, 0), null)
  rememberPendingPay(s, { request: { action: 'pro' } }, 0)
  dropPendingPay(s)
  assert.equal(hasPendingPay(s), false)
  // no storage (a private window that refuses it): nothing kept, nothing thrown
  assert.equal(rememberPendingPay(null, { request: { action: 'pro' } }), false)
  assert.equal(takePendingPay(null), null)
  const refusing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() { throw new Error('denied') } }
  assert.equal(rememberPendingPay(refusing, { request: { action: 'pro' } }), false)
  assert.equal(takePendingPay(refusing), null)
  dropPendingPay(refusing)
})

test('the words: plain, US spelling, "agent" never "AI", and say nothing is charged yet', () => {
  const all = [ACCOUNT_WORDS.heading, ACCOUNT_WORDS.passkey, ACCOUNT_WORDS.passkeyWaiting, ACCOUNT_WORDS.email, ACCOUNT_WORDS.fine, ACCOUNT_WORDS.emailOnly, ...['pro', 'business', 'topup'].map(ACCOUNT_WORDS.lead)]
  for (const text of all) {
    assert.doesNotMatch(text, /\bAI\b/)
    assert.doesNotMatch(text, /colour|organis|favour|cancell/i)
  }
  assert.match(ACCOUNT_WORDS.lead('pro'), /^Slatebox Pro goes on your Slatebox account\. .* the plan you picked/)
  assert.match(ACCOUNT_WORDS.lead('topup'), /the amount you picked/)
  // what is asked before the payment is said before it: an account, which may be a new one, and a confirmed email where
  // the server asks for one (a balance, a team's Business; Pro is sold without)
  for (const action of ['pro', 'business', 'topup']) assert.match(ACCOUNT_WORDS.lead(action), /Sign in or create (one for free|a free account)/, action)
  assert.deepEqual(['pro', 'business', 'topup'].map(action => /confirm your email/.test(ACCOUNT_WORDS.lead(action))), [false, true, true])
  assert.match(ACCOUNT_WORDS.fine, /Nothing is charged/)
})

test('Use email instead steps the sheet aside: closed, the choice kept, and not counted as a close', () => {
  const account = open({ guest: true })
  const aside = sheetReducer(account, { type: 'step-aside' })
  assert.equal(aside.stage, 'closed')
  assert.equal(aside.aside, true)
  assert.deepEqual(payTransitions(account, aside), [], 'stepping aside is not giving up')
  // a real close from the account step is one, before-account
  const closed = sheetReducer(account, { type: 'close' })
  assert.deepEqual(payTransitions(account, closed).map(c => c.stage), ['before-account'])
  // only from the account step; a member's pane is never stepped aside
  const member = open()
  assert.equal(sheetReducer(member, { type: 'step-aside' }), member)
  // the next open starts clean
  const again = sheetReducer(aside, { type: 'open', request: { action: 'pro' }, attemptId: 'a2', choice: { interval: 'year' }, inApp: true })
  assert.equal(again.aside, undefined)
})

test('a page back from the back-forward cache with its person still a guest gave up the sign-in; a fresh load or a member did not', () => {
  assert.equal(abandonedSignIn({ persisted: true, guest: true }), true)
  assert.equal(abandonedSignIn({ persisted: false, guest: true }), false, 'a fresh load (a finished redirect comes back as one)')
  assert.equal(abandonedSignIn({ persisted: true, guest: false }), false, 'a member: the sheet takes the kept choice')
  assert.equal(abandonedSignIn({}), false)
  assert.equal(abandonedSignIn({ persisted: 'yes', guest: true }), false)
  assert.equal(abandonedSignIn({ persisted: true, guest: true, formOpen: true }), false, 'the account form still open: a sign-in under way')
})

test('there already: the place itself, or what the sheet leaves of a pay link; nowhere else', async () => {
  const { arrivedAt } = await import('../web/app/imports/ui/components/billing/pay/pay-url.mjs')
  for (const [place, here, expected] of [
    ['/', '/', true], ['/', '/login', false], ['/canvas/a', '/canvas/b', false],
    ['/profile?tab=credits&pay=pro&plan=yearly', '/profile?tab=credits&pay=pro&plan=yearly', true],
    ['/profile?tab=credits&pay=pro&plan=yearly', '/profile?tab=credits', true],
    ['/team?pay=business&plan=yearly', '/team', true],
    ['/profile?tab=credits&pay=pro', '/profile', false],
    ['/team?pay=business', '/login/a@b.co?pay=business', false],
    ['/pricing?plan=yearly', '/pricing', false],
  ]) assert.equal(arrivedAt(place, here), expected, `${place} from ${here}`)
})

test('what is kept, as the sign-in page\'s query: the action, the plan, the team\'s balance, and nothing else', async () => {
  const { pendingPayQuery } = await import('../web/app/imports/ui/components/billing/pay/account-first.mjs')
  const { loginReturn } = await import('../web/app/imports/ui/components/billing/pay/pay-url.mjs')
  const held = new Map()
  const s = { getItem: k => held.get(k) ?? null, setItem: (k, v) => held.set(k, v), removeItem: k => held.delete(k) }
  const cases = [
    [{ request: { action: 'pro', reason: 'https://evil.example', from: 'profile' }, choice: { interval: 'year' } }, 'pay=pro&plan=yearly', '/profile?tab=credits&pay=pro&plan=yearly'],
    [{ request: { action: 'pro' }, choice: { interval: '&next=//evil.example' } }, 'pay=pro&plan=monthly', '/profile?tab=credits&pay=pro&plan=monthly'],
    [{ request: { action: 'business' }, choice: { interval: 'month' } }, 'pay=business&plan=monthly', '/team?pay=business&plan=monthly'],
    [{ request: { action: 'topup', wallet: 'team' }, choice: { amountCents: 2500 } }, 'pay=topup&wallet=team', '/profile?tab=credits&pay=topup&wallet=team'],
    [{ request: { action: 'topup', wallet: '//evil.example' } }, 'pay=topup', '/profile?tab=credits&pay=topup'],
  ]
  for (const [picked, query, place] of cases) {
    rememberPendingPay(s, picked, 0)
    assert.equal(pendingPayQuery(s, 1), query)
    assert.equal(pendingPayQuery(s, 1), query, 'left where it is')
    assert.equal(loginReturn(new URLSearchParams(query)), place)
  }
  assert.equal(pendingPayQuery(s, PENDING_PAY_TTL_MS + 1), '', 'too old')
  dropPendingPay(s)
  assert.equal(pendingPayQuery(s, 1), '')
  assert.equal(pendingPayQuery(null), '')
  assert.equal(pendingPayQuery({ getItem() { throw new Error('denied') } }), '')
})
