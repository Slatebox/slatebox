// The pay sheet's states (design §6). Pure: the sheet dispatches what the person did and what the
// payment SDK and the server answered; this decides what is shown next. Nothing here grants anything:
// Pro and balances change only on the server (pro.confirm, wallet.confirmTopUp, the webhook).
//
// closed ─open→ preparing ─session→ ready ─pay→ confirming ─success→ finalizing ─summary→ welcome ─close→ closed (+retry)
//   preparing ─refused→ blocked (the server said why) · ─refused, transient→ retry (Pro, Business: plain words and
//   Try again, which prepares again at once under a new attempt) · confirming ─decline/no answer/thrown→ ready + error (the form keeps its input)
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

import { accountFirst } from './account-first.mjs'

export const STAGES = Object.freeze(['closed', 'account', 'preparing', 'retry', 'blocked', 'ready', 'confirming', 'finalizing', 'welcome'])

// Actions that pay through a Checkout session; 'manage' needs none, the rest are not payments.
export const SESSION_ACTIONS = Object.freeze(['pro', 'topup', 'card', 'business'])
// Actions whose pane offers Try again when a session could not be made for no reason the server gave.
export const RETRY_ACTIONS = Object.freeze(['pro', 'business'])
const BLOCKED_ACTIONS = new Set(['verify', 'help', 'own-key', 'sign-in', 'none'])

// After a successful confirm the server is asked 1 s apart, then 2 s apart, for 15 s in all.
export const POLL_DELAYS_MS = Object.freeze([1000, 1000, 1000, 1000, 1000, 2000, 2000, 2000, 2000, 2000])

// where a payment shows once it is in
const LOOK_AT = { pro: 'your plan', business: "your team's plan", topup: 'your balance' }

export const COPY = Object.freeze({
  declined: 'Your card was declined.',
  declinedTail: 'Nothing was charged. Try another card.',
  // only when the wallet buttons were shown above the card field (StripeCheckout found one)
  declinedTailWallet: 'Nothing was charged. Try another card, or pay with a wallet above.',
  // "Nothing was charged" is said only where Stripe itself says no (paymentFailed). An error without a code, a lost answer
  // and a timeout may be a payment that went through: we say so, and where to look before paying again.
  unsure: (action) => `We don't know yet whether this payment went through. Wait a minute, then look at ${LOOK_AT[action] || LOOK_AT.pro} before you pay again.`,
  // a new form, or a decline on it, after a payment without an answer in the same window
  earlier: (action) => `An earlier try may have gone through. Look at ${LOOK_AT[action] || LOOK_AT.pro} before you pay again.`,
  fields: 'Check your card details, then try again.',
  generic: 'Something went wrong. Try again in a moment.',
  startFailed: "We couldn't open the payment form. Try again.",
  retry: 'Try again',
  retrying: 'Opening payment…',
  expired: 'This payment timed out. Close this and try again.',
  cardSaved: 'The card is saved, but the payment did not go through. Try another card.',
  refunded: cents => `This top-up of $${(cents / 100).toFixed(2)} would have gone past the balance limits, so the whole payment was refunded to your card.`,
  refundedGone: cents => `This top-up of $${(cents / 100).toFixed(2)} was paid after its team's deletion had begun, so the whole payment was refunded to your card.`,
})

export const initialSheet = Object.freeze({
  stage: 'closed',
  request: null, // { action, wallet, teamId, from, reason }; teamId: the team it pays for, kept from the open
  choice: null, // { interval } | { amountCents }
  attemptId: null,
  hosted: false, // in-app payments off: Pay leaves for the hosted page
  session: null, // { ui, clientSecret, sessionId }
  error: null, // { kind: 'declined'|'unknown'|'generic'|'expired'|'invalid', message }
  unsure: false, // a payment tried in this window has no answer (kept through a change of choice): no note about the card follows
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
})

/**
 * A payment the server refused only because the email is not confirmed yet (business.checkout, a top-up: 'unverified',
 * teams/team-verify.mjs). The sheet shows the verify panel (Resend, I've verified) for it, and goes on to the payment
 * once the email is confirmed; every other refusal keeps the blocked pane.
 */
export const awaitsVerification = state => state?.stage === 'blocked' && state.blocked?.code === 'unverified' && SESSION_ACTIONS.includes(state.request?.action)

/** Whether close, Esc, the backdrop and a swipe may close the sheet. */
export const canClose = state => state.stage !== 'confirming'

const sentence = text => {
  const t = String(text || '').trim()
  return t && !/[.!?]$/.test(t) ? `${t}.` : t
}

/** The code StripeCheckout gives a wrong or unfinished field, found before anything is sent. */
export const FIELDS = 'fields'

/** A try with no yes and no no: Stripe's own words, if any, then what is true. A card being saved is no payment. */
const unknown = (action, message = '') => (action === 'card'
  ? { kind: 'generic', message: sentence(message) || COPY.generic }
  : { kind: 'unknown', said: sentence(message), message: [sentence(message), COPY.unsure(action)].filter(Boolean).join(' ') })

/**
 * What a confirm() result means for the sheet. seen.wallets: the wallet buttons were shown (the
 * decline then offers them; never when none was found). seen.action: what is being paid (saving a card pays nothing).
 * seen.earlier: the words when an earlier try in this window has no answer: a decline then never says that nothing was charged.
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
  // the fields were checked first and one is wrong: nothing was sent (StripeCheckout)
  if (error.code === FIELDS) return { kind: 'invalid', message: sentence(message) || COPY.fields }
  if (error.code === 'paymentFailed') {
    return { kind: 'declined', message: `${sentence(message) || COPY.declined} ${seen.earlier ? seen.earlier : seen.wallets ? COPY.declinedTailWallet : COPY.declinedTail}` }
  }
  if (/expired/i.test(message)) return { kind: 'expired' }
  // an error with no code: Stripe did not say that the payment failed
  return unknown(seen.action, message)
}

const fresh = (state, patch) => ({ ...state, error: null, ...patch })
// the words over a new form in a window where a payment has no answer
const earlier = (state) => (state.unsure ? { kind: 'unknown', message: COPY.earlier(state.request?.action) } : null)

// the account signed in to, or the team just made in the sheet: the payment is for that team from here on
const forTeam = (state, { teamId }) => (teamId === undefined ? {} : { request: { ...state.request, teamId } })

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
  if (state.renewed || !attemptId || attemptId === state.attemptId) return { ...state, stage: 'ready', error: { kind: 'expired', message: [COPY.expired, earlier(state)?.message].filter(Boolean).join(' ') } }
  return { ...state, stage: 'preparing', attemptId, session: null, error: earlier(state), renewed: true, quick: true }
}

// nextAttemptId: a new attempt for the one silent new session after an expiry. The expired
// attempt's idempotency key cannot be reused: the new session's expires_at differs, and Stripe
// refuses a known key with different parameters.
function afterConfirm(state, result, nextAttemptId, wallets = false) {
  const out = confirmOutcome(result, { wallets, action: state.request?.action, earlier: earlier(state)?.message })
  if (out.kind === 'paid') return fresh(state, { stage: 'finalizing', paid: { kind: state.request.action, sessionId: out.sessionId }, confirmed: false })
  if (out.kind === 'processing') return fresh(state, { stage: 'welcome', variant: 'processing', paid: { kind: state.request.action, sessionId: out.sessionId }, noRetry: true })
  if (out.kind === 'expired') return expire(state, nextAttemptId)
  return failed(state, out)
}

const failed = (state, { kind, message }) => ({ ...state, stage: 'ready', error: { kind, message }, ...(kind === 'unknown' && { unsure: true }) })

function close(state) {
  if (!canClose(state)) return state
  let retry = null
  if (state.paid && !state.noRetry) retry = state.confirmed ? 'now' : 'when-confirmed'
  // a payment still being confirmed stays known after close, so the background answer can retry
  return { ...initialSheet, request: state.paid ? state.request : null, paid: state.paid, detail: state.detail, confirmed: state.confirmed, noRetry: state.noRetry, retry }
}

export function sheetReducer(state = initialSheet, event = {}) {
  switch (event.type) {
    case 'open':
      // a payment in flight is never dropped by another open
      if (['confirming', 'finalizing'].includes(state.stage)) return state
      return open(state, event)
    case 'return':
      return { ...initialSheet, stage: 'finalizing', request: { action: event.kind, wallet: null, from: 'profile', reason: '' }, paid: { kind: event.kind, sessionId: event.sessionId } }
    case 'session':
      if (state.stage !== 'preparing' || event.attemptId !== state.attemptId) return state
      // a sticky error (a declined past-due payment) stays above the new card field
      return { ...fresh(state, { stage: 'ready', retrying: false, session: { ui: event.ui, clientSecret: event.clientSecret ?? null, url: event.url ?? null, sessionId: event.sessionId } }), error: state.error?.sticky ? state.error : earlier(state) }
    case 'refused':
      if (event.attemptId && event.attemptId !== state.attemptId) return state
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
      return fresh(state, { stage: state.hosted ? 'ready' : 'preparing', quick: true, retrying: false, attemptId: event.attemptId, session: null, ...forTeam(state, event) })
    case 'change':
      // before the account: only the choice changes (no session yet)
      if (state.stage === 'account') return { ...state, choice: event.choice }
      if (!['ready', 'preparing', 'retry', 'blocked'].includes(state.stage) || !state.request) return state
      return fresh(state, { error: earlier(state), quick: false, retrying: false, stage: state.hosted ? 'ready' : 'preparing', choice: event.choice, attemptId: event.attemptId, session: state.hosted ? state.session : null, blocked: null, renewed: false, ...forTeam(state, event) })
    case 'card-touched':
      // the card field is no longer empty: said once per pane, for the pay funnel only
      if (state.touched || !['ready', 'confirming'].includes(state.stage)) return state
      return { ...state, touched: true }
    case 'pay':
      if (state.stage !== 'ready') return state
      return fresh(state, { stage: 'confirming' })
    case 'confirmed':
      if (state.stage !== 'confirming') return state
      return afterConfirm(state, event.result, event.nextAttemptId, Boolean(event.wallets))
    case 'expired':
      if (!['ready', 'confirming'].includes(state.stage)) return state
      return expire(state, event.attemptId)
    case 'threw':
      if (state.stage !== 'confirming') return state
      return failed(state, unknown(state.request?.action))
    case 'summary': {
      // detail: what the server confirmed (e.g. { amountCents } of a top-up, { pastDueCleared } of a card)
      const detail = event.detail ? { ...state.detail, ...event.detail } : state.detail
      if (state.stage === 'closed') return state.paid ? { ...state, detail, confirmed: true, late: true, retry: state.retry === 'when-confirmed' && !state.noRetry ? 'now' : state.retry } : state
      if (state.stage === 'finalizing') return { ...state, detail, stage: 'welcome', confirmed: true, variant: 'done' }
      if (state.stage === 'welcome') return { ...state, detail, confirmed: true }
      return state
    }
    case 'timeout':
      if (state.stage !== 'finalizing') return state
      return { ...state, stage: 'welcome', variant: 'pending', noRetry: true }
    case 'refunded':
      return { ...state, stage: state.stage === 'closed' ? 'closed' : 'blocked', blocked: { kind: 'refunded', reason: event.reason || COPY[event.gone ? 'refundedGone' : 'refunded'](event.amountCents || 0) }, noRetry: true, retry: null }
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
      if (state.stage === 'closed') return { ...state, paid: null, retry: null }
      return { ...initialSheet, stage: 'ready', request: { ...state.request, action: 'manage' }, attemptId: state.attemptId, bank: event.kind || 'card' }
    case 'card-declined': {
      if (state.stage === 'closed') return { ...state, paid: null, retry: null }
      const message = `${sentence(event.message) || COPY.declined} ${COPY.cardSaved}`
      return { ...initialSheet, stage: 'preparing', quick: true, request: { ...state.request, action: 'card' }, attemptId: event.attemptId, error: { kind: 'declined', message, sticky: true } }
    }
    case 'close':
      return close(state)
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
