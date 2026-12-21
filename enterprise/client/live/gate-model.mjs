// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Listen to a call says when listening cannot start, as plain data (mirrors the app's
// business-gate-model.mjs), so the canvas, the huddle and the tests run the same code. Pure.
//
// Slatebox Cloud: listening comes with Slatebox Pro and Business. A free account sees the reason and
// one action that works here:
//   a team owner or admin    "Get Slatebox Business" (Team settings › Plan & billing), or "Talk to us
//                            about Business" on a Cloud server that does not sell it in the app
//   another team member      "Ask a team admin" (words, not a button), and "Get Slatebox Pro" for
//                            themselves where Pro is sold (personal Pro includes listening too)
//   anyone else              "Get Slatebox Pro" (the pay sheet), or "Talk to us about Slatebox Pro"
//                            while Pro is not on sale (no button that leads nowhere)
// A free account's one try of listening (growth tick 31, live.status plan 'try'), once used, is told the same: the
// sentence says the try is used, and the action is the one above (the honest upgrade moment). A guest is told what
// signing up opens (the try's minutes) beside Sign up.
// A self-hosted server never names a plan, a price or a payment: only what its administrator set; its
// administrator is offered AI control when no speech-to-text service is chosen.
// Where the notice offers Slatebox Pro for sale here, it says Pro's price plainly (price, growth tick 45): the amounts
// from pro/prices.mjs, plus tax, and the listening Pro includes a month (live.status gate.proMinutes). Business's amount
// is never stated by the app (business/catalog.mjs), and a self-hosted server never names a price.
import { BUSINESS } from '/imports/api/business/catalog.mjs'
import { BILLING_CONTACT_URL } from '/imports/api/common/contact.mjs'
import { BUSINESS_SECTION_PATH } from '/imports/ui/components/teams/security/business-gate-model.mjs'
import { proSheetPath } from '/imports/ui/components/billing/pay/pay-url.mjs'
import { proPricesInWords } from '/imports/api/pro/prices.mjs'
import { SETTINGS_WORDS, liveMessage, liveWords } from '../../common/live/words.mjs'

export const AI_CONTROL_PATH = '/admin/ai'

export const SIGN_UP_PATH = '/signup'
export const PRO_SHEET_PATH = proSheetPath(new URLSearchParams())

function upgradeAction({ manager, onTeam, proOnSale, billingHere }) {
  const words = liveWords({ cloud: true })
  if (manager && billingHere) return { kind: 'link', to: BUSINESS_SECTION_PATH, label: words.businessAction }
  if (manager) return { kind: 'href', href: BUSINESS.contactUrl, label: BUSINESS.contactLabel }
  if (onTeam) return { kind: 'ask', label: words.askAdmin }
  if (proOnSale) return { kind: 'link', to: PRO_SHEET_PATH, label: words.proAction }
  return { kind: 'href', href: BILLING_CONTACT_URL, label: words.proContact }
}

/** A free account's one try, used up (live.status: allowance-used on plan 'try'). */
export const triedOut = (status) => Boolean(status && status.code === 'allowance-used' && status.plan === 'try')

const listeningAmount = (minutes) => {
  if (minutes % 60) return `${minutes} minutes`
  return minutes === 60 ? '1 hour' : `${minutes / 60} hours`
}

/**
 * Slatebox Pro's price in words, for the notice where Pro is for sale: "Slatebox Pro is $5 a month or $50 a year, plus
 * tax where applicable, and includes 5 hours of listening a month." minutes: Live's proMinutesPerMonth (the listening
 * clause is left out when it is unknown or 0).
 */
export function proPriceLine(minutes = null) {
  const listening = Number.isInteger(minutes) && minutes > 0 ? `, and includes ${listeningAmount(minutes)} of listening a month` : ''
  return `Slatebox Pro is ${proPricesInWords()}, plus tax where applicable${listening}.`
}

/**
 * The notice for listening that cannot start here, or null when it can.
 *   status       live.status's answer ({ available, plan, code, lapsed, tryMinutes })
 *   cloud        isCloudEdition(settings)
 *   manager      the person may buy Business for their team (its owner or an admin: mayManageBusiness)
 *   onTeam       the person belongs to a team
 *   proOnSale    Slatebox Pro is sold on this server (pro-billing.mjs proOnSale, as the app knows it)
 *   billingHere  Team settings shows Plan & billing with Business for sale (paymentsHere())
 *   serverAdmin  a self-hosted server's administrator (AI control is theirs)
 *   → { code, text, action: { kind: 'link', to, label } | { kind: 'href', href, label } | { kind: 'ask', label } |
 *       { kind: 'confirm-email', label } (sends the confirmation email again) | null,
 *       more?: a second action (a team member's own Pro), upgrade?: true where it is the paid plans' notice (needs-plan,
 *       or a free try used up) }
 */
export function liveGate({ status, cloud, manager = false, onTeam = false, proOnSale = false, billingHere = false, serverAdmin = false, proMinutes = null }) {
  if (!status || status.available) return null
  const code = status.code || 'turned-off'
  const text = liveMessage(code, { cloud, plan: status.plan ?? null, lapsed: Boolean(status.lapsed), tryMinutes: Number.isInteger(status.tryMinutes) ? status.tryMinutes : null }) || liveWords({ cloud }).noProvider
  let action = null
  let more = null
  // a student account (Slatebox Classes): the plain sentence only, never an offer (the Listen button is hidden for it)
  if (code === 'student') return { code, text, action: null }
  if (cloud && code === 'needs-confirmed-email') action = { kind: 'confirm-email', label: 'Send the confirmation email' }
  else if (code === 'needs-account') action = { kind: 'link', to: SIGN_UP_PATH, label: cloud && status.plan ? 'Save your work' : 'Sign up' }
  else if (cloud && (code === 'needs-plan' || triedOut(status))) {
    action = upgradeAction({ manager: Boolean(manager), onTeam: Boolean(onTeam), proOnSale: Boolean(proOnSale), billingHere: Boolean(billingHere) })
    if (onTeam && !manager && proOnSale) more = { kind: 'link', to: PRO_SHEET_PATH, label: liveWords({ cloud: true }).proAction }
    // Pro for sale here: its price, plainly (never for "Talk to us", never for Business)
    const sellsPro = [action, more].some((a) => a?.kind === 'link' && a.to === PRO_SHEET_PATH)
    return { code, text, action, ...(more && { more }), upgrade: true, ...(sellsPro && { price: proPriceLine(proMinutes) }) }
  } else if (!cloud && code === 'no-provider' && serverAdmin) action = { kind: 'link', to: AI_CONTROL_PATH, label: SETTINGS_WORDS.providerLink }
  return { code, text, action, ...(more && { more }) }
}

/**
 * The paid funnel's offer an action of the notice stands for (growth-funnel moment business-live), or null: Get Slatebox
 * Business (or talk to us about it) is 'business', Get Slatebox Pro (or talk to us about it) is 'pro'. Sign up, AI control
 * and "ask a team admin" are not offers of a paid plan.
 */
export function liveOffer(action) {
  if (!action) return null
  if (action.to === BUSINESS_SECTION_PATH || action.href === BUSINESS.contactUrl) return 'business'
  if (action.to === PRO_SHEET_PATH || action.href === BILLING_CONTACT_URL) return 'pro'
  return null
}

/**
 * Whether a notice is the paid plan's on Cloud (needs-plan) with an offer to click, so the paid funnel counts it shown.
 * Someone told to ask a team admin (kind 'ask') can't buy there and is not counted.
 */
export const livePromptShown = (gate) => Boolean(gate && (gate.code === 'needs-plan' || gate.upgrade === true) && (liveOffer(gate.action) || liveOffer(gate.more)))

/**
 * The ended Listening bar's way on (growth tick 45): a free account's one try ran out during the call (closing reason
 * 'plan') and live.status, asked again once the call ended, says the try is used. → the paid plans' notice (liveGate:
 * Get Slatebox Pro with its price, or Get Slatebox Business for a team owner or admin), or null. Slatebox Cloud only;
 * never for a paid plan's month used up, and never where there is nothing to click (a member told to ask an admin
 * with no Pro for sale).
 */
export function tryEndOffer({ closing = null, status = null, cloud = false, billingHere = false } = {}) {
  if (!cloud || closing?.reason !== 'plan' || !triedOut(status)) return null
  const gate = liveGate({ status, cloud, ...(status.gate || {}), billingHere })
  return gate?.upgrade && (liveOffer(gate.action) || liveOffer(gate.more)) ? gate : null
}

/** The line under Listen to a call while listening is available: minutes left this month, or null (self-host). */
export function minutesLine(status, { cloud }) {
  if (!cloud || !status?.available || !Number.isFinite(status.minutesLeft)) return null
  const words = liveWords({ cloud: true })
  if (status.plan === 'try') return words.tryLeft(status.minutesLeft)
  return status.plan === 'business' ? words.poolLeft(status.minutesLeft) : words.allowanceLeft(status.minutesLeft)
}
