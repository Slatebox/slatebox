// What single sign-on, SCIM and the activity log say when the server turns them off for a team
// (imports/api/common/team-security.mjs), as plain data. Pure, so SignInSecurity.jsx, ScimCard.jsx,
// ActivityLog.jsx and the tests run the same code.
//
// On Slatebox Cloud the three come with Slatebox Business: the notice says so plainly and offers one
// action that works here. A team owner or admin gets Get Slatebox Business, which opens the pay
// sheet right over the page they are on (growth tick 58; before, it moved them to Plan & billing,
// whose card did not say single sign-on was part of Business), with Business's price in plain words
// as Stripe has it (businessPriceLine, from business.offer, never written in code). On a Cloud
// server that takes no payments it is "Talk to us about Business". Anyone else is told to ask a
// team admin. Every Cloud notice also says the three are free when you self-host, with a link to
// the pricing page's Cloud and self-hosting comparison. A team whose Business has ended keeps what
// the server keeps (sign-in through its single sign-on, the log recording) and is told that
// changing the setup and reading the log come back with Business.
//
// A self-hosted server has them for every team, free: there the notice never names a plan or a
// payment (it is only shown if the server says the feature is off at all).
import { BUSINESS } from '../../../../api/business/catalog.mjs'
import { SELF_HOST_COMPARE_URL } from '../../../../api/common/contact.mjs'

// Team settings › Plan & billing (team-settings-model.mjs SECTIONS 'billing', opened by ?section=): where
// BusinessPanel shows the team's Business once it has it.
export const BUSINESS_SECTION = 'billing'
export const BUSINESS_SECTION_PATH = `/team/settings?section=${BUSINESS_SECTION}`

export const GATED_FEATURES = Object.freeze(['sso', 'scim', 'log'])

// Where the pay sheet opened from the notice is counted (growth.mjs PAY_SURFACES): business.security.
export const BUSINESS_GATE_SURFACE = 'security'

// The line under every Cloud notice: the same three are free on a server of your own.
export const SELF_HOST_LINK = Object.freeze({
  text: 'Single sign-on, SCIM and the activity log are free when you self-host Slatebox.',
  label: 'Compare Cloud and self-hosting',
  href: SELF_HOST_COMPARE_URL,
})

const PER = { month: 'a month', year: 'a year' }
const amountIn = (cents, currency) => {
  const whole = cents % 100 === 0
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: String(currency || 'usd').toUpperCase(), minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100)
  } catch {
    return `$${(cents / 100).toFixed(2)}`
  }
}

/**
 * Business's price in plain words, from the prices the server read from Stripe (business.offer prices:
 * [{ interval, unitAmount, currency }]), or null when it has none to show (not on sale, not read yet, a price that
 * is not per month or per year). Never an amount from code: what Stripe charges is what is said.
 *   → 'Slatebox Business is <the monthly amount> per member a month or <the yearly amount> per member a year, plus tax where applicable.'
 */
export function businessPriceLine(prices) {
  if (!Array.isArray(prices)) return null
  const said = ['month', 'year'].map((interval) => {
    const price = prices.find((p) => p?.interval === interval)
    if (!price || !Number.isInteger(price.unitAmount) || price.unitAmount <= 0) return null
    return `${amountIn(price.unitAmount, price.currency)} per member ${PER[interval]}`
  }).filter(Boolean)
  if (!said.length) return null
  return `Slatebox Business is ${said.join(' or ')}, plus tax where applicable.`
}

const cloudText = {
  sso: ({ lapsed, kept, noun }) => {
    if (lapsed) return `Slatebox Business has ended for this ${noun}. People keep signing in with single sign-on as it is set up. Changing the setup comes back with Business.`
    if (kept) return 'Single sign-on comes with Slatebox Business. People keep signing in with what is already set up, and changing it needs Business.'
    return 'Single sign-on comes with Slatebox Business.'
  },
  scim: ({ lapsed, kept, noun }) => {
    if (lapsed) return `Slatebox Business has ended for this ${noun}. People SCIM added keep signing in${kept ? ', and you can still revoke a token below' : ''}. Your identity provider's changes, new tokens and group roles come back with Business.`
    if (kept) return 'SCIM provisioning comes with Slatebox Business. You can still revoke a token below.'
    return 'SCIM provisioning comes with Slatebox Business.'
  },
  log: ({ lapsed, noun }) => {
    if (lapsed) return `Slatebox Business has ended for this ${noun}. The log keeps recording, and reading and exporting it come back with Business.`
    return `The activity log comes with Slatebox Business. Entries are kept in the meantime, so the whole history is there once the ${noun} has it.`
  },
}

// Self-host: the words these surfaces always used, with no plan in them.
const selfHostText = {
  sso: ({ noun }) => `Single sign-on settings are not available for this ${noun}. People keep signing in with what is already set up.`,
  scim: ({ noun }) => `SCIM is not available for this ${noun}. You can still revoke a token below.`,
  log: () => 'The activity log could not be read.',
}

/**
 * The paid funnel's moment for a notice (imports/api/common/growth.mjs PROMPT_MOMENTS), or null: only Slatebox Cloud's
 * Business notice with an offer to click counts (a team owner or admin: its action buys or asks about Business). A
 * member told to ask a team admin is not counted (no one there can buy), nor a self-hosted server's notice (no plan).
 * → { moment: 'business-sso' | 'business-scim' | 'business-log', offer: 'business' } | null
 */
export function gatePrompt(gate) {
  if (!gate || !GATED_FEATURES.includes(gate.feature) || !gate.action) return null
  if (gate.action.kind !== 'sheet' && gate.action.kind !== 'href') return null
  return { moment: `business-${gate.feature}`, offer: 'business' }
}

/**
 * The notice for a feature the server has turned off, or null when it is on.
 *   feature      'sso' | 'scim' | 'log'
 *   available    what the server answered (teamSso.get / teamScim.get available; audit.list not refused)
 *   cloud        isCloudEdition(settings)
 *   lapsed       the team had Slatebox Business and it has ended (organizations.business, not active)
 *   kept         something is already set up (a connection, a token) that keeps working
 *   manager      the person may buy Business for the team (the owner or an admin: mayManageBusiness)
 *   billingHere  Team settings shows Plan & billing with Business for sale (paymentsHere())
 *   → { feature, text, action: { kind: 'sheet', label } | { kind: 'href', href, label } | { kind: 'ask', label } | null,
 *       selfHost: SELF_HOST_LINK (Cloud only) }
 *   'sheet' opens the pay sheet for Business over the page (BusinessGate.jsx, surface BUSINESS_GATE_SURFACE).
 */
export function businessGate({ feature, available, cloud, lapsed = false, kept = false, manager = false, billingHere = false, noun = 'team' }) {
  if (!GATED_FEATURES.includes(feature)) throw new Error(`unknown feature: ${feature}`)
  if (available) return null
  if (!cloud) return { feature, text: selfHostText[feature]({ noun }), action: null }
  let action
  if (manager && billingHere) action = { kind: 'sheet', label: 'Get Slatebox Business' }
  else if (manager) action = { kind: 'href', href: BUSINESS.contactUrl, label: BUSINESS.contactLabel }
  else action = { kind: 'ask', label: `Ask a ${noun} admin to get Slatebox Business for the ${noun}.` }
  return { feature, text: cloudText[feature]({ lapsed: Boolean(lapsed), kept: Boolean(kept), noun }), action, selfHost: SELF_HOST_LINK }
}
