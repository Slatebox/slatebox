// The next step past the free agent allowance (W1.0 paid funnel, owner 2026-11-30), as data: what a chat offers as
// buttons when today's free agent requests are used up, and the same offers as links that go with the refusal, so an
// agent (the API, exec, MCP, the CLI) can hand its person the same one-click way on. Nothing here sells or gates
// anything new: these are the ways on the meter already gives (pay-route.mjs), in one place. Pure, shared.
//
// Offers, in order:
//   a guest                   'sign-up'  (Save your work: a few more today, the slate comes with them)
//   saved, email unconfirmed  'verify'   (more today once confirmed), 'own-key' where own keys are on
//   a member                  'pro'      (Pro credits; not when Pro is already theirs, only where it is on sale)
//                             'topup'    (a balance, where top-ups are sold)
//                             'own-key'  (where own keys are on)

import { proHeld, proPaused } from '../pro/buy-rule.mjs'

export const NEXT_STEP_OFFERS = Object.freeze(['sign-up', 'verify', 'pro', 'topup', 'own-key'])
// As links an agent hands on. 'sign-up' says Sign up: opened in the guest's own browser it saves their work (SignUp.jsx
// turns the guest into an account, as the chat's Save your work does), but opened anywhere else it starts a new account.
export const NEXT_STEP_LABELS = Object.freeze({
  'sign-up': 'Sign up',
  verify: 'Confirm your email',
  pro: 'Get Slatebox Pro credits',
  topup: 'Add a balance',
  'own-key': 'Use your own key',
})
// Where each one is done, in the app (the pay sheet opens on Credits with ?pay=, PaySheetHost.jsx).
export const NEXT_STEP_PATHS = Object.freeze({
  'sign-up': '/signup',
  verify: '/profile',
  pro: '/profile?tab=credits&pay=pro',
  topup: '/profile?tab=credits&pay=topup',
  'own-key': '/profile?tab=credits',
})

/**
 * The offers past a used-up free agent allowance.
 *   pay    the refusal's pay sheet action ({ action }, refusal-pay.mjs payFor)
 *   guest  the person is a guest (no saved account)
 *   flags  { proAvailable, topUpsAvailable, ownKeysAvailable, proState } (meteor.js refusalFlags); a missing
 *          proAvailable or topUpsAvailable counts as on, ownKeysAvailable only when true (as pay-route reads them)
 * → offers in order, [] when there is no way on here (a team member whose team pays, a frozen account)
 */
export function agentLimitOffers({ pay = null, guest = false, flags = {} } = {}) {
  if (guest || pay?.action === 'sign-in') return ['sign-up']
  const own = flags?.ownKeysAvailable === true
  if (pay?.action === 'verify') return ['verify', ...(own ? ['own-key'] : [])]
  // (their Pro is paused: Your Pro says why, and the other ways on still work)
  if (!['pro', 'topup', 'own-key'].includes(pay?.action) && !(pay?.action === 'manage' && proPaused(flags?.proState))) return []
  const proOn = proHeld(flags?.proState)
  return [
    ...(flags?.proAvailable !== false && !proOn ? ['pro'] : []),
    ...(flags?.topUpsAvailable !== false ? ['topup'] : []),
    ...(own ? ['own-key'] : []),
  ]
}

// The query parameter that says which offer a link stands for (agent-limit.pro): the page that opens it reports the
// click (report-prompt.js useOfferLinkReport), so a click on an agent's link is counted as the person's own.
export const OFFER_PARAM = 'offer'

/**
 * The offers as links: [{ offer, label, url }]. origin: this server's address (no trailing slash), or '' for paths.
 * moment: the paid funnel's moment the links belong to (agent-limit), tagged on each url; null for no tag.
 */
export function nextStepLinks(offers, origin = '', moment = null) {
  const base = typeof origin === 'string' ? origin.replace(/\/+$/, '') : ''
  return (Array.isArray(offers) ? offers : [])
    .filter((offer) => NEXT_STEP_OFFERS.includes(offer))
    .map((offer) => {
      const path = NEXT_STEP_PATHS[offer]
      const tag = moment ? `${path.includes('?') ? '&' : '?'}${OFFER_PARAM}=${moment}.${offer}` : ''
      return { offer, label: NEXT_STEP_LABELS[offer], url: `${base}${path}${tag}` }
    })
}

/** The offer a link's query names ({ moment: 'agent-limit', offer }), or null (only the links nextStepLinks tags). */
export function offerFromQuery(params) {
  const value = typeof params?.get === 'function' ? params.get(OFFER_PARAM) : null
  const match = /^(agent-limit)\.([a-z-]+)$/.exec(value || '')
  if (!match || !NEXT_STEP_OFFERS.includes(match[2])) return null
  return { moment: match[1], offer: match[2] }
}

/** The funnel offer a chat's pay button stands for (pay-notice.mjs inlinePayActions item.action), or null. */
export function offerOfPayAction(action) {
  return { pro: 'pro', topup: 'topup', 'own-key': 'own-key', verify: 'verify', 'sign-in': 'sign-up' }[action] ?? null
}

/**
 * Whether a refusal (a Meteor error, or one kept from it) is the free agent requests used up: the paid funnel's
 * agent-limit moment. A personalization allowance used up (limit 'personal': For you, the start page) is not.
 */
export function isAgentLimitRefusal(refusal) {
  const details = refusal?.details?.allowance ? refusal.details : refusal
  return details?.allowance === 'used-up' && details.limit !== 'personal'
}
