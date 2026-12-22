// The pay funnel from the page (imports/api/common/growth.mjs PAY_STEPS): which sheet changes are a Pro or Business
// pane shown or closed without paying, and how far the person got before closing. Pure (scripts/pay-funnel.test.mjs);
// PaySheetHost.jsx reports what this returns, and the closed Get Pro pane arms the note in ProNudge.jsx.
import { paySurface } from '../../../../api/common/growth.mjs'
import { proPricesInWords } from '../../../../api/pro/prices.mjs'

const PLANS = new Set(['pro', 'business'])
// the stages in which a pane is on screen to be paid (the Welcome after a payment is not one); a guest's account step is one
const PAYING = new Set(['account', 'preparing', 'retry', 'ready', 'confirming', 'blocked'])
// a payment that was tried and failed: what the person typed was refused (an expiry is not one)
const TRIED = new Set(['declined', 'invalid', 'generic', 'refused', 'unknown'])

const payPane = state => PAYING.has(state?.stage) && PLANS.has(state?.request?.action)

/** Where a pane was opened from, as counted: the request's surface, else its from (draft, call, …). */
export const surfaceOf = request => paySurface(request?.surface || request?.from)

/**
 * How far a person got before closing a pane: 'before-account' (a guest closed the account step: no payment session was
 * made), 'after-error' (a payment refused), 'after-card' (typed in the card field), 'before-card'.
 */
export function closeStage(state) {
  if (state?.stage === 'account') return 'before-account'
  if (state?.stage === 'ready' && TRIED.has(state.error?.kind)) return 'after-error'
  if (state?.touched) return 'after-card'
  return 'before-card'
}

/**
 * What one change of the sheet's state says to the funnel: → [{ step: 'shown'|'closed', plan, surface, stage?, unsure? }]
 * (unsure: a payment tried in that window has no answer, so nobody says that the card wasn't charged).
 * A pane is the same while its request is (a change of interval keeps it; a new open, even of the same pane, is a new
 * one). Closed: the pane went without a payment (a payment in flight moves to the Welcome, never counted as a close).
 */
export function payTransitions(prev, next) {
  const out = []
  const was = payPane(prev)
  const is = payPane(next)
  const same = was && is && prev.request === next.request
  // stepped aside for the account form (account-first.mjs): not given up, so not a close
  if (was && !same && !next?.paid && !next?.aside) out.push({ step: 'closed', plan: prev.request.action, surface: surfaceOf(prev.request), stage: closeStage(prev), ...(prev.unsure && { unsure: true }) })
  if (is && !same) out.push({ step: 'shown', plan: next.request.action, surface: surfaceOf(next.request) })
  return out
}

// The note after a closed Get Pro pane (server/pro-nudge.mjs): what Pro adds, in the words of the pricing page
// (slatebox.com/plans: "Pro credits each month for one person's agent drafts and calls", both prices, plus tax); that
// nothing was charged; one way in. "Agent", never "AI"; American spelling.
export const PRO_NUDGE = Object.freeze({
  lead: `Slatebox Pro adds Pro credits each month for your agent drafts and calls: ${proPricesInWords()}, plus tax where applicable.`,
  charged: "Your card wasn't charged.",
  action: 'Get Pro',
  later: 'Not now',
})
// The note answers one thing only: this person's own Pro checkout, cancelled or refused, in this tab, just now (owner
// 2026-12-17: shown on page load in a later session, "Your card wasn't charged" read like a payment error on a slate the
// person had only opened). A checkout was tried when the person typed in the card field or a payment was refused
// (closeStage 'after-card', 'after-error'); a pane closed before that says nothing.
export const CHECKOUT_TRIED = Object.freeze(['after-card', 'after-error'])
/** Whether closing the Get Pro pane at `stage` (closeStage) is a cancelled or refused checkout the note may answer. */
export const checkoutTried = (stage) => CHECKOUT_TRIED.includes(stage)
// asked this long after the pane went (the sheet's own closing first), never later
export const NUDGE_DELAY_MS = 1200
// the tab's event for that close (ProNudge.jsx listens; proSheetClosed fires it once the server armed the note)
export const CHECKOUT_CANCELLED_EVENT = 'sb-pro-checkout-cancelled'

/** Whether the note may be asked for and shown now: never on a call, over a presentation, an embed or the sheet. */
export function nudgeQuiet({ huddle = false, presenting = false, liveBar = false, embedded = false, sheetOpen = false } = {}) {
  return !huddle && !presenting && !liveBar && !embedded && !sheetOpen
}
