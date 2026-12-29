// The self-hosted server's one-click upgrade and its paid move to Slatebox Cloud (owner, 2026-12-16):
// the words and the rules the browser and the server share. MIT, read the same way by the sheet, the
// move panel, the server (server/selfhost-options/upgrade.mjs) and the tests (scripts/selfhost-upgrade.test.mjs).
//
// Stay on this server: one offer, one button. Upgrade this server pays in the sheet itself (Stripe's
// payment fields, made by Slatebox Cloud: this server holds no payment keys and no card reaches it) for
// everyone on this server, and Slatebox Cloud sends back a signed license this server checks offline.
// Move your team: one button. The payment for everyone moving comes first; only once Slatebox Cloud
// says it is paid does the move start. A payment that fails or is canceled moves nothing.
// The app never names an amount: the sheet shows the price Stripe returns, per person.
export { upgradeOn } from './selfhost-offer.mjs'

export const UPGRADE_ACTION = 'Upgrade this server'
export const MOVE_ACTION = 'Move your team'
export const INTERVALS = Object.freeze([
  Object.freeze({ id: 'month', label: 'Monthly', per: 'month' }),
  Object.freeze({ id: 'year', label: 'Yearly', per: 'year' }),
])

/** Whom a number of people leaves out: the first of them by name (upgrade.mjs notChargedOf), and how many more. */
const turnedOffText = (not, { count = 0, names = [] } = {}) => (count ? `Turned off here, so not ${not}: ${names.join(', ')}${count > names.length ? ` and ${count - names.length} more` : ''}.` : '')
/** How many people a purchase covers, said plainly. */
export const seatsText = (seats) => `${seats} ${seats === 1 ? 'person' : 'people'}`

/** Stripe's amount for one person, in its currency (never a figure of our own). */
export function moneyText(unitAmount, currency = 'usd') {
  if (!Number.isInteger(unitAmount)) return ''
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: String(currency).toUpperCase() }).format(unitAmount / 100)
  } catch {
    return `${(unitAmount / 100).toFixed(2)} ${String(currency).toUpperCase()}`
  }
}

/** The line under the choice: "8 people × $8.00 a month" (Stripe's amount; tax is added by Stripe where it applies). */
export function quantityLine({ seats, unitAmount, currency, interval }) {
  const per = interval === 'year' ? 'a year' : 'a month'
  return `${seatsText(seats)} × ${moneyText(unitAmount, currency)} ${per}`
}

export const UPGRADE_WORDS = Object.freeze({
  hereLead: 'One upgrade for everyone on this server. It keeps running here, on your own server and keys.',
  included: 'Included',
  allowance: 'A shared agent allowance for the team from Slatebox Cloud, pooled per person like Slatebox Business',
  seats: (seats) => `For the ${seatsText(seats)} on this server`,
  moveSeats: (seats) => `For the ${seatsText(seats)} moving`,
  notCharged: (people) => turnedOffText('charged', people),
  // the same where nothing is paid: the number of people beside it leaves them out
  notCounted: (people) => turnedOffText('counted', people),
  pair: 'First, approve this server on Slatebox Cloud. The payment opens right after.',
  paying: 'Pay below. Your card goes to Stripe, never to this server.',
  confirming: 'Checking the payment with Slatebox Cloud…',
  upgraded: 'This server is upgraded.',
  movePaid: 'Paid. Your team\'s move is starting.',
  moveFirst: 'Pay for everyone moving first. The move starts as soon as the payment goes through.',
  declinedNothingMoved: 'The payment did not go through, so nothing moved.',
  canceled: 'Closed. Nothing moved.',
  unsure: "We don't know yet whether this payment went through. Before you pay again, wait a minute, then close this and open it again.",
  earlier: 'An earlier try may have gone through. Before you pay again, wait a minute, then close this and open it again.',
  fine: 'Billed by Slatebox through Stripe, plus tax where it applies. Change the number of people or stop any time.',
  howItWorks: 'How each one works',
  unavailable: 'Upgrades are not available from this server just now. Try again later.',
})

// Every string a person reads in the upgrade (for the copy rules in the tests).
export function upgradeWords() {
  return [UPGRADE_ACTION, MOVE_ACTION, ...INTERVALS.map((i) => i.label), ...Object.values(UPGRADE_WORDS).map((w) => (typeof w === 'function' ? w(3) : w))]
}
