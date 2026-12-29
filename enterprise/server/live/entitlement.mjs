// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Who may let the Slatebox agent listen to a call (owner, 2026-11-29). On Slatebox Cloud it is part
// of the paid plans: a person with live Slatebox Pro, or a member of a team with an active Slatebox
// Business membership, whose seats pool their listening minutes (the same pool the meter uses,
// /server/metering/pool.mjs teamPool). A person with both draws on Pro first, as the meter does.
// A self-hosted server has it for every signed-in account: what it costs there is its administrator's
// own speech-to-text provider. Modeled on team-security.mjs teamSecurityOn. Pure.
//
// Refused everywhere: no account, a guest (an anonymous account the app made for a visitor), a
// disabled account and a student account (Slatebox Classes: no upsell, no Live). Refused on Cloud: an account whose email address is not confirmed yet (a
// self-hosted server may run with no mail at all, so it does not ask).
import { isCloudEdition } from '/imports/api/common/edition.mjs'
import { businessActive } from '/imports/api/business/membership.mjs'
import { proActive } from '/server/pro-billing.mjs'
import { teamPool } from '/server/metering/pool.mjs'
import { educationActive } from '/imports/api/education/entitlement.mjs'

// education: a verified teacher or staff member (free Slatebox Pro for education, owner 2026-12-03)
// try: a free, email-confirmed account on Slatebox Cloud, for its one try of listening (growth tick 31): the minutes of
// allowances.tryMinutes, once per account (allowance.mjs usageKeys.try); once used, the paid plans' notice
export const LIVE_PLANS = Object.freeze(['self-host', 'pro', 'business', 'education', 'try'])
// why liveAccess says no (the words for each: enterprise/common/live/words.mjs refusalText)
export const ACCESS_CODES = Object.freeze(['needs-account', 'needs-confirmed-email', 'needs-plan', 'student'])

/** Whether the account's email address is confirmed (its first address, as the app's sign-up confirms it). */
export const emailConfirmed = (user) => user?.emails?.[0]?.verified === true

const refuse = (code, extra = {}) => ({ on: false, code, ...extra })

/**
 * settings: Meteor.settings (its edition); user: the person's users document (pro, orgId, emails,
 * isAnonymous, isDisabled); org: their team's organizations document, or null; members: the team's
 * joined members (business-billing.mjs billableMembers), used when the membership does not say how
 * many seats it pays for. cloud: whether this server is Slatebox Cloud (default: its edition; the
 * enterprise code that calls this only runs on Cloud with Cloud's own key).
 * tryMinutes: liveConfig's allowances.tryMinutes. Above 0, a free account that would be told about the paid plans
 * gets its one try instead (plan 'try'; whether minutes are left is the allowance's, as for every plan), unless its
 * team's Business or its free access for teachers and staff has lapsed (those are told how to get it back).
 * pools: the Business pools they have a seat in, the one to draw on first (metering/meteor.js seatPools): on a slate its
 * own team's, else the seat they hold elsewhere. Left out: the team in user.orgId alone.
 * → { on: true, plan: 'self-host' | 'pro' | 'education' | 'try', pool: null }
 *   | { on: true, plan: 'business', pool: { id, members } }
 *   | { on: false, code, lapsed?, educationLapsed? } (lapsed: the person's team had Business and it has ended;
 *     educationLapsed: their free access for teachers and staff needs renewing)
 */
export function liveAccess({ settings, user, org = null, now = Date.now(), members = 1, cloud = isCloudEdition(settings), educationOn = true, tryMinutes = 0, pools = null }) {
  if (!user?._id || user.isAnonymous === true || user.isDisabled === true) return refuse('needs-account')
  // a student account (Slatebox Classes) never has it, on any server, and is never offered it
  if (user.classroom?.student === true) return refuse('student')
  if (!cloud) return { on: true, plan: 'self-host', pool: null }
  if (!emailConfirmed(user)) return refuse('needs-confirmed-email')
  if (proActive(user.pro, now)) return { on: true, plan: 'pro', pool: null }
  // paid Pro wins; an educator's minutes are their own, never a Business seat's (pool.mjs)
  if (educationOn !== false && educationActive(user.education, now)) return { on: true, plan: 'education', pool: null }
  const pool = pools ? pools[0] ?? null : teamPool({ user, org, members, now })
  if (pool) return { on: true, plan: 'business', pool: { id: pool.id, members: pool.members } }
  const mine = Boolean(user.orgId && org && org._id === user.orgId)
  const lapsed = mine && Boolean(org.business && typeof org.business === 'object') && !businessActive(org, now)
  // free access for teachers and staff that was not renewed in time: renew, never upgrade
  const educationLapsed = user.education?.status === 'verified' || user.education?.status === 'lapsed'
  if (!lapsed && !educationLapsed && Number.isFinite(tryMinutes) && tryMinutes > 0) return { on: true, plan: 'try', pool: null }
  return refuse('needs-plan', { ...(lapsed && { lapsed: true }), ...(educationLapsed && { educationLapsed: true }) })
}
