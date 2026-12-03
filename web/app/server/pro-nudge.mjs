// The note after a closed Get Pro sheet (pay funnel, 2026-12-02): a signed-in person who closed the Pro pane without
// paying sees, in a later session, one small note in the app: what Pro adds, that their card wasn't charged, Get Pro,
// and Not now. In the app only, never an email. Pure: the Meteor glue is server/methods/pro.js (pro.sheetClosed,
// pro.nudge, pro.nudgeOff), the note itself imports/ui/components/billing/pay/ProNudge.jsx.
//
// users.proNudge { armedAt, shownAt, off } (server only, never published):
// - armedAt: the last time the Pro pane was closed unpaid (pro.sheetClosed);
// - shownAt: the last time the note was shown; it shows once per close, and at most once in NUDGE_EVERY_DAYS;
// - off: the person chose Not now: never again.
// Never for a guest, for someone with Pro (or a Pro subscription still held), for a member whose team's Business covers
// them, where Pro is not sold (self-host, or the meter off), or while the person is on a call (the page asks only then).
import { HELD_STATUSES } from './pro-billing.mjs'
import { businessActive } from '../imports/api/business/membership.mjs'

export const NUDGE_EVERY_DAYS = 7
const DAY = 86_400_000
// never sooner than this after the close: a later session, and past the closed sheet's Checkout session (expires_at is
// ~31 minutes after it was made), so "Your card wasn't charged" is settled by then
export const NUDGE_AFTER_MS = 31 * 60_000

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
  if (!Number.isFinite(armedAt) || now - armedAt < NUDGE_AFTER_MS) return false
  if (Number.isFinite(shownAt) && (shownAt >= armedAt || now - shownAt < NUDGE_EVERY_DAYS * DAY)) return false
  return true
}
