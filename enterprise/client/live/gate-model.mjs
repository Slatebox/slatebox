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
//   another team member      "Ask a team admin" (words, not a button)
//   anyone else              "Get Slatebox Pro" (the pay sheet), or "Talk to us about Slatebox Pro"
//                            while Pro is not on sale (no button that leads nowhere)
// A self-hosted server never names a plan, a price or a payment: only what its administrator set.
import { BUSINESS } from '/imports/api/business/catalog.mjs'
import { BILLING_CONTACT_URL } from '/imports/api/common/contact.mjs'
import { BUSINESS_SECTION_PATH } from '/imports/ui/components/teams/security/business-gate-model.mjs'
import { proSheetPath } from '/imports/ui/components/billing/pay/pay-url.mjs'
import { liveMessage, liveWords } from '../../common/live/words.mjs'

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

/**
 * The notice for listening that cannot start here, or null when it can.
 *   status       live.status's answer ({ available, plan, code, lapsed })
 *   cloud        isCloudEdition(settings)
 *   manager      the person may buy Business for their team (its owner or an admin: mayManageBusiness)
 *   onTeam       the person belongs to a team
 *   proOnSale    Slatebox Pro is sold on this server (pro-billing.mjs proOnSale, as the app knows it)
 *   billingHere  Team settings shows Plan & billing with Business for sale (paymentsHere())
 *   → { code, text, action: { kind: 'link', to, label } | { kind: 'href', href, label } | { kind: 'ask', label } | null }
 */
export function liveGate({ status, cloud, manager = false, onTeam = false, proOnSale = false, billingHere = false }) {
  if (!status || status.available) return null
  const code = status.code || 'turned-off'
  const text = liveMessage(code, { cloud, plan: status.plan ?? null, lapsed: Boolean(status.lapsed) }) || liveWords({ cloud }).noProvider
  let action = null
  if (code === 'needs-account') action = { kind: 'link', to: SIGN_UP_PATH, label: 'Sign up' }
  else if (cloud && code === 'needs-plan') action = upgradeAction({ manager: Boolean(manager), onTeam: Boolean(onTeam), proOnSale: Boolean(proOnSale), billingHere: Boolean(billingHere) })
  return { code, text, action }
}

/** The line under Listen to a call while listening is available: minutes left this month, or null (self-host). */
export function minutesLine(status, { cloud }) {
  if (!cloud || !status?.available || !Number.isFinite(status.minutesLeft)) return null
  const words = liveWords({ cloud: true })
  return status.plan === 'business' ? words.poolLeft(status.minutesLeft) : words.allowanceLeft(status.minutesLeft)
}
