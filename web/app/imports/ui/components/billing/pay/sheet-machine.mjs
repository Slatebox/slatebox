// The pay sheet's states (design §6). Pure: the sheet dispatches what the person did and what the
// payment SDK and the server answered; this decides what is shown next. Nothing here grants anything:
// Pro and balances change only on the server (pro.confirm, wallet.confirmTopUp, the webhook).
//
// closed ─open→ preparing ─session→ ready ─pay→ confirming ─success→ finalizing ─summary→ welcome ─close→ closed (+retry)
//   preparing ─refused→ blocked (the server said why) · ─refused, transient→ retry (Pro, Business: plain words and
//   Try again, which prepares again at once under a new attempt) · confirming ─decline/tax/thrown→ ready + error (the form keeps its input)
//   expired → preparing once, silently · finalizing ─timeout→ welcome(pending), no retry
//   success but unpaid (an async method) → welcome(processing): the webhook decides
// Manage (lane D): ready ─manage-run→ confirming ─notice/error→ ready · ─bank→ confirming (the bank's
//   window) · ─done→ welcome (switch or card, check only, already confirmed)
//   card setup: finalizing ─needs-action→ Manage with the bank step waiting · ─card-declined→ card pane again
// Unconfirmed email: preparing ─refused 'unverified'→ blocked (the sheet shows the verify panel, not the blocked pane)
//   ─verified→ preparing at once under a new attempt, with the same choice (no reopening the sheet)
// Account first (a guest, or nobody signed in, opening Pro, Business or a top-up; account-first.mjs):
//   closed ─open→ account (the choice and our own figures, Continue with Google / a passkey; no payment session)
//   account ─change→ account (the new choice, still no session) · ─signed-in→ preparing at once under a new attempt,
//   with the choice they made (or ready, hosted, where in-app payments are off) · ─step-aside→ closed (the email form
//   over the page; not counted as a close). A member's open is unchanged.

// Not known (2026-12-21): the window broke after Pay, it was closed before the server had the payment, or the server refused a
// new session because the last one may still be charged ('pay-open', server/open-payments.mjs). The payment is kept until
// its answer is known, and every open shows it:
//   closed(paid) ─open→ checking (no Pay button) ─summary→ welcome · ─uncharged→ preparing, to pay again · ─close→ closed(paid)

import { accountFirst } from './account-first.mjs'

export const STAGES = Object.freeze(['closed', 'account', 'preparing', 'retry', 'blocked', 'ready', 'confirming', 'checking', 'finalizing', 'welcome'])

// Actions that pay through a Checkout session; 'manage' needs none, the rest are not payments.
export const SESSION_ACTIONS = Object.freeze(['pro', 'topup', 'card', 'business'])
// Actions whose pane offers Try again when a session could not be made for no reason the server gave.
export const RETRY_ACTIONS = Object.freeze(['pro', 'business'])
const BLOCKED_ACTIONS = new Set(['verify', 'help', 'own-key', 'sign-in', 'none'])

// After a successful confirm the server is asked 1 s apart, then 2 s apart, for 15 s in all.
export const POLL_DELAYS_MS = Object.freeze([1000, 1000, 1000, 1000, 1000, 2000, 2000, 2000, 2000, 2000])

// A payment whose answer was lost: after this long the server closes its session, so that it is paid or never will be. Time
// enough for the bank's own window. It is then asked about until it is known (a session lasts 31 minutes).
export const CLOSE_AFTER_MS = 120_000
export const KEEP_ASKING = Object.freeze({ everyMs: 15_000, forMs: 45 * 60_000 })

export const COPY = Object.freeze({
  checking: "Your payment may still be going through. We're checking.",
  checkingCard: "Your card may still be being saved. We're checking.",
  uncharged: 'Your last payment did not go through. Nothing was charged.',
  declined: 'Your card was declined.',
  declinedTail: 'Nothing was charged. Try another card.',
  // only when the wallet buttons were shown above the card field (StripeCheckout found one)
  declinedTailWallet: 'Nothing was charged. Try another card, or pay with a wallet above.',
  generic: 'Something went wrong. Nothing was charged.',
  startFailed: "We couldn't open the payment form. Nothing was charged. Try again.",
  retry: 'Try again',
  retrying: 'Opening payment…',
  tax: "We couldn't work out tax for that address. Check the country and ZIP, then try again.",
  expired: 'This payment timed out. Nothing was charged. Close this and try again.',
  cardSaved: 'The card is saved, but the payment did not go through. Try another card.',
  refunded: cents => `This top-up of $${(cents / 100).toFixed(2)} would have gone past the balance limits, so the whole payment was refunded to your card.`,
})

export const initialSheet = Object.freeze({
  stage: 'closed',
  request: null, // { action, wallet, from, reason }
  choice: null, // { interval } | { amountCents }
  attemptId: null,
  hosted: false, // in-app payments off: Pay leaves for the hosted page
  session: null, // { ui, clientSecret, sessionId }
  error: null, // { kind: 'declined'|'tax'|'generic'|'expired'|'invalid', message }
  blocked: null, // { kind, code?, reason? }
  renewed: false, // the one silent new session after an expiry was used
  paid: null, // { kind, sessionId }
  confirmed: false, // the server has the payment and meter.summary shows it
  variant: null, // welcome: 'done' | 'pending' | 'processing'
  noRetry: false,
  retry: null, // after close: 'now' | 'when-confirmed' | null
  late: false, // confirmed after the sheet was closed (a quiet note says so)
  detail: null, // what the server confirmed: { amountCents } | { pastDueCleared } | { interval, nextDate }
  job: null, // Manage: the action running ('to-year' | 'to-month' | 'keep-year' | 'stop' | 'keep' | 'bank')
  notice: null, // Manage: what the last action did, in words
  bank: null, // Manage: a payment waiting for the bank's confirmation ('card'), run when the pane opens
  touched: false, // something was typed in the card field (the pay funnel's close stage, pay-funnel.mjs); never the card itself
  quick: false, // preparing: ask for the session at once (an open, Try again, a renewal), else after the change-of-mind debounce
  retrying: false, // preparing after Try again: the spinner is on that button
  stopped: null, // the window broke while a payment or a change was under way: 'payment' | 'change' | 'uncharged' (stoppedPay's line)
  unsure: false, // Pay was pressed and the answer never came: the server may close the session (CLOSE_AFTER_MS)
  clearing: false, // closed on 'processing': the bank has it, for days maybe
  wanted: null, // checking: the open that is waiting for the answer
  asks: 0, // goes up when the server is to be asked again from the start
  kept: null, // the window broke before Pay and its line was closed, or nothing was charged: { action, wallet, choice, attemptId } for the next open
})

/**
 * A payment the server refused only because the email is not confirmed yet (business.checkout, a top-up: 'unverified',
 * teams/team-verify.mjs). The sheet shows the verify panel (Resend, I've verified) for it, and goes on to the payment
 * once the email is confirmed; every other refusal keeps the blocked pane.
 */
export const awaitsVerification = state => state?.stage === 'blocked' && state.blocked?.code === 'unverified' && SESSION_ACTIONS.includes(state.request?.action)

/** Whether close, Esc, the backdrop and a swipe may close the sheet. */
export const canClose = state => state.stage !== 'confirming'

/** Closed, and nobody knows yet whether this payment went through: no other one starts before the answer. */
const unknownYet = state => Boolean(state.stage === 'closed' && state.paid?.sessionId && !state.confirmed && !state.blocked && !state.clearing)

const sentence = text => {
  const t = String(text || '').trim()
  return t && !/[.!?]$/.test(t) ? `${t}.` : t
}

/**
 * What a confirm() result means for the sheet. seen.wallets: the wallet buttons were shown (the
 * decline then offers them; never when none was found).
 */
export function confirmOutcome(result, seen = {}) {
  if (result?.type === 'success') {
    const status = result.session?.status
    if (status?.type === 'complete' && ['paid', 'no_payment_required'].includes(status.paymentStatus)) return { kind: 'paid', sessionId: result.session.id }
    if (status?.type === 'expired') return { kind: 'expired' }
    return { kind: 'processing', sessionId: result.session?.id ?? null }
  }
  const error = result?.error || {}
  const message = String(error.message || '')
  if (/expired/i.test(message)) return { kind: 'expired' }
  if (/tax/i.test(message)) return { kind: 'tax', message: COPY.tax }
  if (error.code === 'paymentFailed') {
    return { kind: 'declined', message: `${sentence(message) || COPY.declined} ${seen.wallets ? COPY.declinedTailWallet : COPY.declinedTail}` }
  }
  // a buyer error with no code (an incomplete field, a card the processor refused before charging)
  return { kind: message ? 'invalid' : 'generic', message: message ? `${sentence(message)} Nothing was charged.` : COPY.generic }
}

const STOPPED = 'The payment window stopped working.'
const MAY = {
  card: `${STOPPED} ${COPY.checkingCard}`,
  change: `${STOPPED} Your change may have gone through, so check Your Pro before you try again.`,
  payment: `${STOPPED} ${COPY.checking}`,
}
/**
 * The line when the window broke and money may have moved; null when it cannot have (the plain line with Try again is right).
 * done: what this payment did, in words, once the server has it.
 */
export function stoppedPay(state, done = 'Done.') {
  if (state.stopped === 'uncharged') return `${STOPPED} Nothing was charged.`
  if (state.stopped === 'change') return MAY.change
  const under = state.stopped === 'payment' || ['confirming', 'checking', 'finalizing', 'welcome'].includes(state.stage)
  if (!under) return null
  if (state.confirmed) return `${done} ${STOPPED}`
  if (state.request?.action === 'manage') return MAY.change
  return MAY[state.paid?.kind || state.request?.action] || MAY.payment
}

/**
 * The window broke while the processor had a payment or a change, so its answer may never come. The sheet closes and says
 * so, and keeps the payment: the server is asked about it until the answer is known, so one that went through still says
 * Done and runs the retry, and no other one starts (open).
 */
function broke(state) {
  if (state.stage !== 'confirming') return state
  const action = state.request?.action
  if (action === 'manage') return { ...initialSheet, stopped: 'change' }
  // hosted: the card is only asked for on the processor's own page
  if (state.hosted || !state.session?.sessionId) return { ...initialSheet, stopped: 'uncharged' }
  return { ...state, stage: 'closed', paid: { kind: action, sessionId: state.session.sessionId }, retry: 'when-confirmed', stopped: 'payment', unsure: true }
}

const sameWay = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** The same pane opened again takes up what was kept of it: the choice, and the attempt while the choice is the same. */
function takeUp(kept, event) {
  const { request } = event
  if (!kept || request?.action !== kept.action || (request.wallet ?? null) !== kept.wallet) return event
  if (event.picked && !sameWay(event.choice, kept.choice)) return event
  return { ...event, choice: kept.choice, attemptId: kept.attemptId || event.attemptId }
}
const keep = (state, attemptId) => (SESSION_ACTIONS.includes(state.request?.action)
  ? { action: state.request.action, wallet: state.request.wallet ?? null, choice: state.choice, attemptId } : null)

/** Nothing was charged for the payment nobody knew about, and nothing can be: it may be paid again. */
function uncharged(state, attemptId) {
  if (state.stage === 'closed') return { ...initialSheet, stopped: 'uncharged', kept: keep(state, null) }
  if (state.stage !== 'checking') return { ...state, stage: 'blocked', blocked: { kind: 'failed', reason: COPY.uncharged }, paid: null, noRetry: true, retry: null }
  const again = open(initialSheet, takeUp(keep(state, null), state.wanted || { request: state.request, attemptId, choice: state.choice, inApp: !state.hosted }))
  return SESSION_ACTIONS.includes(again.request.action) ? { ...again, error: { kind: 'uncharged', message: COPY.uncharged, sticky: true } } : again
}

const fresh = (state, patch) => ({ ...state, error: null, ...patch })

function open(state, { request, attemptId, choice = null, inApp = true, guest = false }) {
  const action = request?.action
  const base = { ...initialSheet, request: { wallet: null, from: 'profile', reason: '', ...request }, attemptId, choice }
  // a guest signs in first: nothing is asked of the processor until they have an account (account-first.mjs)
  if (accountFirst({ action, guest })) return { ...base, stage: 'account', hosted: !inApp }
  if (SESSION_ACTIONS.includes(action)) return inApp ? { ...base, stage: 'preparing', quick: true } : { ...base, stage: 'ready', hosted: true }
  if (action === 'manage') return { ...base, stage: 'ready' }
  return { ...base, stage: 'blocked', blocked: { kind: BLOCKED_ACTIONS.has(action) ? action : 'none' } }
}

// Never reuses the expired attempt: without a new one the expiry is shown instead.
function expire(state, attemptId) {
  if (state.renewed || !attemptId || attemptId === state.attemptId) return { ...state, stage: 'ready', error: { kind: 'expired', message: COPY.expired } }
  return { ...state, stage: 'preparing', attemptId, session: null, error: null, renewed: true, quick: true }
}

// nextAttemptId: a new attempt for the one silent new session after an expiry. The expired
// attempt's idempotency key cannot be reused: the new session's expires_at differs, and Stripe
// refuses a known key with different parameters.
function afterConfirm(state, result, nextAttemptId, wallets = false) {
  const out = confirmOutcome(result, { wallets })
  if (out.kind === 'paid') return fresh(state, { stage: 'finalizing', paid: { kind: state.request.action, sessionId: out.sessionId }, confirmed: false })
  if (out.kind === 'processing') return fresh(state, { stage: 'welcome', variant: 'processing', paid: { kind: state.request.action, sessionId: out.sessionId }, noRetry: true })
  if (out.kind === 'expired') return expire(state, nextAttemptId)
  return { ...state, stage: 'ready', error: { kind: out.kind, message: out.message } }
}

function close(state, broken = false) {
  if (!canClose(state)) return state
  // the payment nobody knows about yet is only out of sight
  if (state.stage === 'checking') return { ...state, stage: 'closed', wanted: null }
  let retry = null
  if (state.paid && !state.noRetry) retry = state.confirmed ? 'now' : 'when-confirmed'
  // a payment still being confirmed stays known after close, so the background answer can retry
  const paid = state.paid && { request: state.request, choice: state.choice, attemptId: state.attemptId, hosted: state.hosted, clearing: state.variant === 'processing' }
  return { ...initialSheet, ...paid, paid: state.paid, detail: state.detail, confirmed: state.confirmed, noRetry: state.noRetry, retry, ...(broken && ['preparing', 'retry', 'ready'].includes(state.stage) && { kept: keep(state, state.stage === 'retry' ? null : state.attemptId) }) }
}

export function sheetReducer(state = initialSheet, event = {}) {
  switch (event.type) {
    case 'open':
      // a payment in flight is never dropped by another open
      if (['confirming', 'checking', 'finalizing'].includes(state.stage)) return state
      // nor one that may have gone through: that payment is shown, and asked about again
      if (unknownYet(state)) return { ...state, stage: 'checking', stopped: null, wanted: event, asks: state.asks + 1 }
      return open(state, takeUp(state.kept, event))
    case 'return':
      return { ...initialSheet, stage: 'finalizing', request: { action: event.kind, wallet: null, from: 'profile', reason: '' }, paid: { kind: event.kind, sessionId: event.sessionId } }
    case 'session':
      if (state.stage !== 'preparing' || event.attemptId !== state.attemptId) return state
      // a sticky error (a declined past-due payment) stays above the new card field
      return { ...fresh(state, { stage: 'ready', retrying: false, session: { ui: event.ui, clientSecret: event.clientSecret ?? null, url: event.url ?? null, sessionId: event.sessionId } }), ...(state.error?.sticky && { error: state.error }) }
    case 'refused':
      if (event.attemptId && event.attemptId !== state.attemptId) return state
      // the last payment for the same thing may still be charged: that one is shown, not a new one
      if (event.code === 'pay-open' && event.sessionId && ['preparing', 'confirming'].includes(state.stage)) {
        return fresh(state, { stage: 'checking', session: null, paid: { kind: state.request.action, sessionId: event.sessionId }, retry: 'when-confirmed', unsure: true, asks: state.asks + 1 })
      }
      // no reason from the server (the network, a processor hiccup): the pane stays, in plain words, with Try again
      if (state.stage === 'preparing' && event.transient && RETRY_ACTIONS.includes(state.request?.action)) return { ...state, stage: 'retry', session: null, retrying: false, error: { kind: 'start', message: COPY.startFailed } }
      if (state.stage === 'preparing') return { ...state, stage: 'blocked', blocked: { kind: 'refused', code: event.code ?? null, reason: event.reason || COPY.generic } }
      if (state.stage === 'confirming') return { ...state, stage: 'ready', error: { kind: 'refused', message: event.reason || COPY.generic } }
      return state
    case 'retry':
      // Try again: a new attempt (the failed one is never reused), asked for at once
      if (state.stage !== 'retry' || !state.request) return state
      return fresh(state, { stage: 'preparing', attemptId: event.attemptId || state.attemptId, quick: true, retrying: true })
    case 'verified':
      // the email is confirmed now: the same payment, asked for again at once under a new attempt
      if (!awaitsVerification(state) || !event.attemptId) return state
      return fresh(state, { stage: state.hosted ? 'ready' : 'preparing', quick: true, retrying: false, attemptId: event.attemptId, session: state.hosted ? state.session : null, blocked: null, renewed: false })
    case 'signed-in':
      // the guest has an account now: on to the payment with the choice they made, at once, under a new attempt
      if (state.stage !== 'account' || !event.attemptId) return state
      return fresh(state, { stage: state.hosted ? 'ready' : 'preparing', quick: true, retrying: false, attemptId: event.attemptId, session: null })
    case 'change':
      // before the account: only the choice changes (no session yet)
      if (state.stage === 'account') return { ...state, choice: event.choice }
      if (!['ready', 'preparing', 'retry', 'blocked'].includes(state.stage) || !state.request) return state
      return fresh(state, { quick: false, retrying: false, stage: state.hosted ? 'ready' : 'preparing', choice: event.choice, attemptId: event.attemptId, session: state.hosted ? state.session : null, blocked: null, renewed: false })
    case 'card-touched':
      // the card field is no longer empty: said once per pane, for the pay funnel only
      if (state.touched || !['ready', 'confirming'].includes(state.stage)) return state
      return { ...state, touched: true }
    case 'pay':
      if (state.stage !== 'ready') return state
      return fresh(state, { stage: 'confirming' })
    case 'confirmed':
      // the answer to another payment than this one (a window that broke, paid again since)
      if (event.attemptId && event.attemptId !== state.attemptId) return state
      // the window broke, and the processor's answer came all the same: refused means nothing was charged
      if (state.unsure && ['closed', 'checking'].includes(state.stage)) return ['paid', 'processing'].includes(confirmOutcome(event.result).kind) ? state : uncharged(state, event.nextAttemptId)
      if (state.stage !== 'confirming') return state
      return afterConfirm(state, event.result, event.nextAttemptId, Boolean(event.wallets))
    case 'expired':
      if (!['ready', 'confirming'].includes(state.stage)) return state
      return expire(state, event.attemptId)
    case 'uncharged':
      return state.paid && !state.confirmed ? uncharged(state, event.attemptId) : state
    case 'threw':
      if (state.stage !== 'confirming' || (event.attemptId && event.attemptId !== state.attemptId)) return state
      return { ...state, stage: 'ready', error: { kind: 'generic', message: COPY.generic } }
    case 'summary': {
      // detail: what the server confirmed (e.g. { amountCents } of a top-up, { pastDueCleared } of a card)
      const detail = event.detail ? { ...state.detail, ...event.detail } : state.detail
      if (state.stage === 'closed') return state.paid ? { ...state, detail, confirmed: true, late: true, stopped: null, unsure: false, retry: state.retry === 'when-confirmed' && !state.noRetry ? 'now' : state.retry } : state
      if (state.stage === 'checking') return { ...state, detail, stage: 'welcome', confirmed: true, variant: 'done', unsure: false, wanted: null, noRetry: false }
      if (state.stage === 'finalizing') return { ...state, detail, stage: 'welcome', confirmed: true, variant: 'done' }
      if (state.stage === 'welcome') return { ...state, detail, confirmed: true }
      return state
    }
    case 'timeout':
      if (state.stage !== 'finalizing') return state
      return { ...state, stage: 'welcome', variant: 'pending', noRetry: true }
    case 'refunded':
      return { ...state, stage: state.stage === 'closed' ? 'closed' : 'blocked', blocked: { kind: 'refunded', reason: COPY.refunded(event.amountCents || 0) }, noRetry: true, retry: null, stopped: null, unsure: false }
    case 'failed':
      // the server could not confirm the payment (it answers why); nothing is celebrated or retried
      return { ...state, stage: state.stage === 'closed' ? 'closed' : 'blocked', blocked: { kind: 'failed', reason: event.reason || COPY.generic }, noRetry: true, retry: null, paid: null }
    case 'manage-run':
      if (state.stage !== 'ready' || state.request?.action !== 'manage') return state
      return { ...state, stage: 'confirming', job: event.job, error: null, notice: null }
    case 'manage-bank':
      if (state.stage !== 'confirming' || !state.job) return state
      return { ...state, job: 'bank' }
    case 'manage-notice':
      if (state.stage !== 'confirming' || !state.job) return state
      return { ...state, stage: 'ready', job: null, bank: null, notice: event.text || null, error: null }
    case 'manage-error':
      if (state.stage !== 'confirming' || !state.job) return state
      return { ...state, stage: 'ready', job: null, bank: null, notice: null, error: { kind: 'manage', message: event.message || COPY.generic } }
    case 'manage-done':
      if (state.stage !== 'confirming' || !state.job) return state
      return { ...state, stage: 'welcome', variant: 'done', confirmed: true, job: null, bank: null, error: null, paid: { kind: event.kind, sessionId: null }, detail: event.detail || null }
    case 'needs-action':
      // the card is saved, and the past-due payment waits for the bank: Your Pro runs that step
      if (state.stage === 'closed') return { ...state, paid: null, retry: null, stopped: null, unsure: false }
      return { ...initialSheet, stage: 'ready', request: { ...state.request, action: 'manage' }, attemptId: state.attemptId, bank: event.kind || 'card' }
    case 'card-declined': {
      if (state.stage === 'closed') return { ...state, paid: null, retry: null, stopped: null, unsure: false }
      const message = `${sentence(event.message) || COPY.declined} ${COPY.cardSaved}`
      return { ...initialSheet, stage: 'preparing', quick: true, request: { ...state.request, action: 'card' }, attemptId: event.attemptId, error: { kind: 'declined', message, sticky: true } }
    }
    case 'broke':
      return broke(state)
    case 'stopped-read':
      return { ...state, stopped: null }
    case 'close':
      return close(state, event.broken)
    case 'step-aside':
      // the account step's email form opens over the page: the sheet closes without the person having given up
      // (not a close for the pay funnel; the choice is kept for the tab and the sheet reopens once they are a member)
      if (state.stage !== 'account') return state
      return { ...initialSheet, aside: true }
    case 'retried':
      return { ...state, retry: null }
    case 'reset':
      return initialSheet
    default:
      return state
  }
}
