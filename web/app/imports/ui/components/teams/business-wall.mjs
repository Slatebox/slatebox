// What someone who pressed "Get Slatebox Business" (slatebox.com/plans → /business?plan=…) meets before they can pay,
// as plain data (growth tick 64). Business is bought for a team, so a guest first makes a free account, confirms the
// email and makes the team; the pay sheet then opens with the plan they picked (pay-url.mjs). The launch rehearsal
// (tick 62) found that wall saying only "Save your work and verify your email before making a team": no price, no
// plan, nothing about what Business brings. Now it says:
//   - the plan picked, and Business's price as Stripe has it (businessPriceLine, from business.prices; never an amount
//     written in code). With no price to show (not read yet, not sold here) it links the pricing page instead;
//   - what Business brings (the pay sheet's own rows, businessBrings);
//   - that single sign-on, SCIM and the activity log are free when you self-host (SELF_HOST_LINK, as on the gates);
//   - the next step for this person, and for a guest that their work comes with them.
// Only where this server sells (paymentsHere): a self-hosted server never names a plan or a price. Pure, so the
// team page, the sign-in page and the tests run the same code.
import { SELF_HOST_LINK, businessPriceLine } from './security/business-gate-model.mjs'
import { businessBrings } from '../billing/pay/pay-copy.mjs'
import { planInterval } from '../billing/pay/pay-url.mjs'
import { PRICING_URL } from '../../../api/common/contact.mjs'

export const BUSINESS_WALL_COPY = Object.freeze({
  title: 'Get Slatebox Business',
  picked: Object.freeze({ month: 'You picked Slatebox Business, paid monthly.', year: 'You picked Slatebox Business, paid yearly.' }),
  noPrice: Object.freeze({ text: 'See what Slatebox Business costs on the pricing page.', label: 'See pricing', href: PRICING_URL }),
  next: Object.freeze({
    guest: 'Business is bought for a team. Create a free account, make your team and confirm your email, and the payment opens right here with the plan you picked.',
    unverified: 'Business is bought for a team. Make your team below now, confirm your email, and the payment opens right here with the plan you picked.',
    'signed-out': "Business is bought for a team. Sign in or create a free account, make your team and confirm your email if you haven't yet, and the payment opens with the plan you picked.",
    member: 'Business is bought for a team. Make your team below, and the payment opens right after with the plan you picked.',
  }),
  // an account whose email is not confirmed yet makes its team at once; the page's VerifyEmailPanel is its way on
  // (team-verify.mjs), so the wall has no button of its own for it
  action: Object.freeze({
    guest: 'Create a free account to continue',
  }),
  keep: 'Everything you made as a guest comes with you.',
})

export const WALL_ACCOUNTS = Object.freeze(['guest', 'unverified', 'signed-out', 'member'])

/** Which wall a person meets: a guest (isAnonymous), an account whose email is not confirmed yet, or a member. */
export function wallAccount(user) {
  if (!user) return 'signed-out'
  if (user.isAnonymous) return 'guest'
  if (!user.emails?.[0]?.verified) return 'unverified'
  return 'member'
}

/**
 * The wall's words, or null where it does not show (the link did not ask for Business, or this server sells nothing).
 *   pay       the link's ?pay= (only 'business' shows the wall)
 *   plan      the link's ?plan= (monthly | yearly), said back as the plan picked
 *   here      paymentsHere(): this server sells Business (Slatebox Cloud)
 *   account   wallAccount(user)
 *   prices    business.prices' prices ([{ interval, unitAmount, currency }]), null with none to show, or undefined while
 *             the answer is on its way (then neither the price nor the pricing link, so nothing flashes)
 *   live      Slatebox Live comes with Business here (pay-copy.mjs liveIncluded)
 *   → { title, picked, price, noPrice, brings: [text], selfHost, next, action: { kind: 'register', label } | null, keep }
 */
export function businessWall({ pay, plan = null, here = false, account = 'guest', prices, live = false } = {}) {
  if (pay !== 'business' || !here || !WALL_ACCOUNTS.includes(account)) return null
  const interval = planInterval(plan)
  const price = businessPriceLine(prices)
  let action = null
  if (account === 'guest') action = { kind: 'register', label: BUSINESS_WALL_COPY.action.guest }
  return {
    title: BUSINESS_WALL_COPY.title,
    picked: interval ? BUSINESS_WALL_COPY.picked[interval] : null,
    price,
    noPrice: price || prices === undefined ? null : BUSINESS_WALL_COPY.noPrice,
    brings: businessBrings({ live: Boolean(live) }).map((row) => row.text),
    selfHost: SELF_HOST_LINK,
    next: BUSINESS_WALL_COPY.next[account],
    action,
    keep: account === 'guest' ? BUSINESS_WALL_COPY.keep : null,
  }
}
