// The note after a cancelled or refused Pro checkout (pay funnel, 2026-12-02; owner 2026-12-17: only right after the
// person's own cancelled checkout, in that session): a signed-in person who typed a card in the Pro pane, or had a
// payment refused, and closed it without paying sees one small note in the app, right then: that their card wasn't
// charged, what Pro adds, Get Pro, and Not now. Never on a later page load (it showed a day later on a public slate,
// and "Your card wasn't charged" read like a payment error); never for a pane closed before a card. In the app only,
// never an email. Pure: the Meteor glue is server/methods/pro.js (pro.sheetClosed,
// pro.nudge, pro.nudgeOff), the note itself imports/ui/components/billing/pay/ProNudge.jsx.
//
// users.proNudge { armedAt, shownAt, off } (server only, never published):
// - armedAt: the last time a Pro checkout was cancelled or refused (pro.sheetClosed with a CHECKOUT_TRIED stage);
// - shownAt: the last time the note was shown; it shows once per close, and at most once in NUDGE_EVERY_DAYS;
// - off: the person chose Not now: never again.
// Never for a guest, for someone with Pro (or a Pro subscription still held), for a member whose team's Business covers
// them, where Pro is not sold (self-host, or the meter off), or while the person is on a call (the page asks only then).
import { HELD_STATUSES } from './pro-billing.mjs'
import { businessActive } from '../imports/api/business/membership.mjs'

export const NUDGE_EVERY_DAYS = 7
const DAY = 86_400_000
// asked right after the close (ProNudge.jsx asks a moment after the pane goes): never past this, so a page loaded later
// never shows it
export const NUDGE_WINDOW_MS = 2 * 60_000
// the closes that are a cancelled or refused checkout (pay-funnel.mjs closeStage): a card typed, or a payment refused.
// Nothing is charged at either: a payment that goes through moves the sheet to its Welcome, never a close.
export const CHECKOUT_TRIED = Object.freeze(['after-card', 'after-error'])
export const checkoutTried = (stage) => CHECKOUT_TRIED.includes(stage)

/**
 * Whether a team's Business covers its members now: an active membership (a contract's `until` included, the same test
 * the meter's pool uses, membership.mjs businessActive), or one whose payment is being retried (past_due).
 */
export const businessCovers = (org, now = Date.now()) => businessActive(org, now) || org?.business?.status === 'past_due'

/** Whether a close arms the note for this person: a member without Pro who has not said Not now. */
export function nudgeArms(user) {
  if (!user || user.isAnonymous) return false
  if (HELD_STATUSES.has(user.pro?.status)) return false
  return user.proNudge?.off !== true
}

/**
 * Whether the note is due now. user: { isAnonymous, pro, proNudge }; covered: their team's Business covers them;
 * onSale: Pro is sold here (Slatebox Cloud with the meter on, proOnSale).
 */
export function nudgeDue({ user, covered = false, onSale = false, now = Date.now() }) {
  if (!onSale || covered || !nudgeArms(user)) return false
  const { armedAt, shownAt } = user.proNudge || {}
  if (!Number.isFinite(armedAt) || armedAt > now || now - armedAt > NUDGE_WINDOW_MS) return false
  if (Number.isFinite(shownAt) && (shownAt >= armedAt || now - shownAt < NUDGE_EVERY_DAYS * DAY)) return false
  return true
}
