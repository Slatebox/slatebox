// Every state a person's Pro can be in, as users.pro is stored, times where Pro is sold: for the tests that walk each place
// offering Pro (pro-offered-once.test.mjs, pay-sheet-mount.test.mjs). Not a test itself.
import { proSummary } from '../web/app/server/pro-billing.mjs'

const NOW = Date.now()
const DAY = 86_400_000
const later = NOW + 20 * DAY
const late = NOW - 10 * DAY // past the days of grace a renewal has
const stored = (fields) => ({ subscriptionId: 'sub_1', customerId: 'cus_1', interval: 'month', currentPeriodEnd: later, ...fields })

// paused: held but not on, and no card of theirs to fix
const HOLDINGS = [
  { name: 'never had Pro', pro: null, held: false, paused: false },
  { name: 'on', pro: stored({ status: 'active' }), held: true, paused: false },
  { name: 'on, will not renew', pro: stored({ status: 'active', cancelAtPeriodEnd: true }), held: true, paused: false },
  { name: 'renewal not seen yet', pro: stored({ status: 'active', currentPeriodEnd: late }), held: true, paused: true },
  { name: 'on, card dispute', pro: stored({ status: 'active', hold: 'dispute' }), held: true, paused: true },
  { name: 'will not renew, card dispute', pro: stored({ status: 'active', cancelAtPeriodEnd: true, hold: 'dispute' }), held: true, paused: true },
  { name: 'unpaid', pro: stored({ status: 'unpaid' }), held: true, paused: false },
  { name: 'payment failed', pro: stored({ status: 'past_due' }), held: true, paused: false },
  { name: 'payment failed, card dispute', pro: stored({ status: 'past_due', hold: 'dispute' }), held: true, paused: true },
  { name: 'ended', pro: stored({ status: 'canceled', currentPeriodEnd: late }), held: false, paused: false },
  { name: 'ended, card dispute', pro: stored({ status: 'canceled', currentPeriodEnd: late, hold: 'dispute' }), held: false, paused: false },
]
const PLACES = [
  { where: 'Pro sold here', onSale: true, educator: false },
  { where: 'Pro not sold here', onSale: false, educator: false },
  { where: 'a verified teacher', onSale: true, educator: true },
]

/** 33 states: [{ name, pro (users.pro), held, paused, onSale, educator, summary (the part of meter.summary the page reads) }] */
export const PRO_STATES = HOLDINGS.flatMap(h => PLACES.map(p => ({
  ...h, ...p, name: `${h.name}, ${p.where}`,
  summary: {
    metered: true, needsPro: true, emailVerified: true, proState: proSummary(h.pro, NOW), ownKeysAvailable: true,
    proAvailable: p.onSale && !p.educator, topUpsAvailable: !p.educator, ...(p.educator && { education: true }),
  },
})))
