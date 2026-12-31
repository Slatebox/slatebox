// The Growth report already reads day counters, signups and active subscriptions. No identity,
// event history or new analytics call is needed to compare tagged campaigns.
import { cleanLabel, dayOf, STEPS, togetherKind } from '../../imports/api/common/growth.mjs'

const fields = new Set([...STEPS, 'first-input', 'activated', 'together'])
// A row is some 330 bytes, and its two names 40 letters each at most (cleanLabel).
const MOST = 500

/**
 * Arrivals follow the current link. Later steps keep their first source. Joining
 * live counts slates under the owner's source. These are period totals, so one
 * row's signups divided by its landings would not be a cohort conversion rate.
 *
 * The links with activity in the period, most opened first: at most MOST of each
 * list, since anyone can open a link with a tag of their own. total counts them all. The page
 * shows the first ten until someone asks for the rest (CampaignResults).
 */
export default function campaignActivity(rows, { since, now, subscriptions = null, signups = null }) {
  const through = dayOf(now)
  const groups = new Map()
  function group(source, campaign) {
    // Accept only labels the growth beacon could have kept, including for old records.
    if (!source || !campaign || cleanLabel(source) !== source || cleanLabel(campaign) !== campaign) return null
    const key = `${source}|${campaign}`
    if (!groups.has(key)) groups.set(key, {
      source, campaign, landing: 0, visit: 0, 'first-input': 0, slate: 0, activated: 0, signup: 0,
      share: 0, invite: 0, together: 0, return: 0, paid: 0, pro: subscriptions ? 0 : null,
      cohort: signups ? { accounts: 0, edited: 0, shared: 0 } : null,
    })
    return groups.get(key)
  }
  rows.forEach(row => {
    if (!row?.campaign || row.probe || typeof row.day !== 'string' || row.day < since || row.day > through) return
    const { step, kind, n } = row
    if (!fields.has(step) || !Number.isSafeInteger(n) || n < 1) return
    // Paid kinds are counted beside the once-per-account step. Do not add them twice.
    if ((step === 'paid' && kind) || (step === 'together' && !togetherKind(kind))) return
    const item = group(row.source, row.campaign)
    if (item) item[step] += n
  })
  subscriptions?.forEach(row => {
    if (!Number.isSafeInteger(row.count) || row.count < 1) return
    const item = group(row.source, row.campaign)
    if (item) item.pro += row.count
  })
  // One retained row per account in the onboarding read. Use the same people
  // for both sides of each fraction. These records can disappear on opt-out
  // or account deletion. The signup step above separately deduplicates people.
  const reached = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= through
  signups?.forEach(({ source, campaign, steps, probe }) => {
    if (probe || typeof source !== 'string' || typeof campaign !== 'string' ||
        !reached(steps?.signup) || steps.signup < since) return
    const item = groups.get(`${source}|${campaign}`)
    if (!item || item.source !== source || item.campaign !== campaign) return
    item.cohort.accounts += 1
    // Guests can do both before they sign up.
    if (reached(steps.activated)) item.cohort.edited += 1
    if (reached(steps.share)) item.cohort.shared += 1
  })
  const ordered = [...groups.values()].sort((a, b) =>
    b.landing - a.landing || b.signup - a.signup || b.activated - a.activated ||
    a.source.localeCompare(b.source) || a.campaign.localeCompare(b.campaign))
  const list = rows => ({ total: rows.length, rows: rows.slice(0, MOST) })
  return { all: list(ordered), facebook: list(ordered.filter(row => row.source === 'facebook')) }
}
