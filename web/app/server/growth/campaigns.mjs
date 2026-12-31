// The Growth report already reads day counters, signups and active subscriptions. No identity,
// event history or new analytics call is needed to compare tagged campaigns.
import { cleanLabel, dayOf, STEPS, togetherKind } from '../../imports/api/common/growth.mjs'
import { TOP_CAMPAIGNS } from './funnel-core.mjs'

const fields = new Set([...STEPS, 'first-input', 'activated', 'together'])

/**
 * Arrivals follow the current link. Later steps keep their first source. Joining
 * live counts slates under the owner's source. These are period totals, so one
 * row's signups divided by its landings would not be a cohort conversion rate.
 *
 * Keep two bounded views of the same data. Filter before taking the top ten so
 * a Facebook post is still visible next to high-volume links from the website.
 */
export function campaignActivity(rows, { since, now, subscriptions = null, signups = null }) {
  const through = dayOf(now)
  const groups = new Map()
  function group(source, campaign) {
    // Accept only labels the growth beacon could have kept, including for old records.
    if (!source || !campaign || cleanLabel(source) !== source || cleanLabel(campaign) !== campaign) return null
    const key = source + '|' + campaign
    if (!groups.has(key)) groups.set(key, {
      source, campaign, landing: 0, visit: 0, 'first-input': 0, slate: 0, activated: 0, signup: 0,
      share: 0, invite: 0, together: 0, return: 0, paid: 0, pro: subscriptions ? 0 : null,
      cohort: signups ? { accounts: 0, edited: 0, shared: 0 } : null,
    })
    return groups.get(key)
  }
  for (const row of rows) {
    if (!row?.campaign || row.probe || typeof row.day !== 'string' || row.day < since || row.day > through) continue
    const { step, kind, n } = row
    if (!fields.has(step) || !Number.isSafeInteger(n) || n < 1) continue
    // Paid kinds are counted beside the once-per-account step. Do not add them twice.
    if ((step === 'paid' && kind) || (step === 'together' && !togetherKind(kind))) continue
    const item = group(row.source, row.campaign)
    if (item) item[step] += n
  }
  for (const row of subscriptions || []) {
    if (!Number.isSafeInteger(row.count) || row.count < 1) continue
    const item = group(row.source, row.campaign)
    if (item) item.pro += row.count
  }
  // One retained row per account in the onboarding read. Use the same people
  // for both sides of each fraction. These records can disappear on opt-out
  // or account deletion. The signup step above separately deduplicates people.
  const reached = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= through
  for (const { source, campaign, steps, probe } of signups || []) {
    if (probe || typeof source !== 'string' || typeof campaign !== 'string' ||
        !reached(steps?.signup) || steps.signup < since) continue
    const item = groups.get(source + '|' + campaign)
    if (!item || item.source !== source || item.campaign !== campaign) continue
    item.cohort.accounts++
    // Guests can do both before they sign up.
    if (reached(steps.activated)) item.cohort.edited++
    if (reached(steps.share)) item.cohort.shared++
  }
  const ordered = [...groups.values()].sort((a, b) =>
    b.landing - a.landing || b.signup - a.signup || b.activated - a.activated ||
    a.source.localeCompare(b.source) || a.campaign.localeCompare(b.campaign))
  const top = list => ({ total: list.length, rows: list.slice(0, TOP_CAMPAIGNS) })
  return { all: top(ordered), facebook: top(ordered.filter(row => row.source === 'facebook')) }
}
