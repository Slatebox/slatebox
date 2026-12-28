// What an infographic that ended with nothing on a slate does to its person (when-made.mjs): settings and words. Pure.
//
// Three ways to end so, counted apart:
//   a failure            nothing was made. Never charged, and never counted against an allowance, whoever pays (owner,
//                        2026-12-24: nothing made, nothing charged, for everybody). Many in a row stop the same person for a
//                        short while (pausedFor); what others on their network do never counts.
//   a discarded preview  it was made and shown, and nobody kept it. A preview is charged when it is shown, kept or not, and
//                        says so. Where freePreviews is on, so many a day that nobody keeps cost nothing.
//   a canceled one       the person canceled, or closed the page, before they saw it. Neither of the two above, and never
//                        charged. We paid for it all the same, so many in a row stop them for a short while too.

/** What failed or canceled infographics of one person on credits or a balance may cost Slatebox in a day, micro-dollars. Past it they start no more that day; a failure is never charged instead. */
export const PAYER_MICROS = 2_000_000
/** What is taken on that before one starts, where nobody said what it may cost: about what one costs. */
export const TRY_MICROS = 200_000

/**
 * freePreviews: whether finished previews nobody keeps are free at all, up to the three numbers below. Off: a preview is charged as it is shown.
 * perPerson, perAddress, perPayer: how many finished previews a day (UTC) may be shown and not kept, uncharged. perPerson and
 * perAddress (one network address): on the free agent allowance. perPayer: a person on a plan's credits or a balance, wherever
 * they are; what others on their network do is never counted against them, nor theirs against others.
 * TODO(owner): freePreviews and its three numbers (5, 5, 20) wait for the owner's yes. Before it is ever switched on: those
 * previews have no ceiling for everybody together and no alert yet, only the three numbers, and what one shows can be sent
 * back through the API and land unpaid. Tests are red when the default is on without the three.
 * failuresInARow: after so many failures of one person with none made in between, each within an hour of the one before, the
 * next one waits pauseMinutes from the last failure. Another text may still be tried, until twice as many failed.
 * canceledInARow: so many canceled within an hour, with none seen or made in between, wait as long.
 */
export const DEFAULT_NOTHING_MADE = Object.freeze({ freePreviews: false, perPerson: 5, perAddress: 5, perPayer: 20, failuresInARow: 6, canceledInARow: 10, pauseMinutes: 10 })
const MOST = 1000
const MEANS = {
  failuresInARow: 'how many infographics in a row may fail before the person waits a little',
  canceledInARow: 'how many infographic previews in a row may be canceled before the person waits a little',
  pauseMinutes: 'how many minutes they wait then',
}
const valid = (n) => Number.isInteger(n) && n >= 1 && n <= MOST

/** The limits from the deploy settings (metering.nothingMade), then an administrator's stored value. A wrong deploy value stops the start; a wrong stored one is left out. */
export function resolveNothingMade({ deploy, stored } = {}) {
  const out = { ...DEFAULT_NOTHING_MADE }
  if (deploy?.freePreviews !== undefined && typeof deploy.freePreviews !== 'boolean') throw new Error('settings metering.nothingMade.freePreviews is whether finished infographic previews nobody keeps are free, true or false.')
  for (const from of [deploy, stored]) if (typeof from?.freePreviews === 'boolean') out.freePreviews = from.freePreviews
  for (const key of Object.keys(out).filter((name) => name !== 'freePreviews')) {
    if (deploy?.[key] !== undefined) {
      if (!valid(deploy[key])) throw new Error(`settings metering.nothingMade.${key} is ${MEANS[key] ?? 'how many finished infographic previews a day may be discarded uncharged'}, a whole number, 1 to ${MOST}.`)
      out[key] = deploy[key]
    }
    if (valid(stored?.[key])) out[key] = stored[key]
  }
  return Object.freeze(out)
}

/** A failure later than this after the last one starts a new row of them. */
export const ROW_MS = 60 * 60_000

/** The person has to wait, or their message started too many (when-made.mjs TRIES): it starts no more. */
export const LIMIT_CODE = 'infographic-limit'
/** No more of them today, or just now, though the person pays: which ceiling of ours is reached (when-made.mjs open). paid: as in pausedFor. */
export const oursWords = (why, { paid = false } = {}) => ({
  person: 'Too many of your infographics today were canceled or could not be made.',
  everybody: "Infographics can't be made right now.",
  crowded: 'Many infographics are being made right now.',
  running: 'You have several infographics that are being made or wait to be kept.',
}[why] + ` ${paid ? 'The infographic was not charged.' : 'Nothing was charged.'} ` + (why === 'running' ? 'Try again when one of them is done.' : why === 'crowded' ? 'Try again in a few minutes.' : 'Try again tomorrow.'))
// these are not all being made just now: one may have ended, one may be a plan nobody used
export const triesWords = (n) => `This request already has ${n} infographics that were not made or are still being made, so no more were started. Ask for one at a time.`

/**
 * Whether the person waits a little after many failures in a row: the words for them, or null. row: their count of the day
 * (when-made.mjs rowsOf). what: the text it is made from, as a hash, or null (a picture has none); a text that did not just fail
 * is let through for as many again, also after pictures that failed. ask: the message it is a try of: its own failure never stops its next try. paid: the request around it was charged for something itself (an Ask Slatebox turn).
 */
export function pausedFor(row, { failuresInARow, canceledInARow, pauseMinutes }, { now, what = null, ask = null, paid = false }) {
  const uncharged = paid ? 'The infographic was not charged.' : 'Nothing was charged.'
  // (a picture is never previewed, so it is never canceled: what the person cancels does not stop one)
  const canceled = row?.canceledAt || []
  if (what && canceled.length >= canceledInARow && now - canceled.at(-1) < pauseMinutes * 60_000 && canceled.at(-1) - canceled.at(-canceledInARow) <= ROW_MS)
    return `You canceled several previews in a row. ${uncharged} Try again in a few minutes.`
  const failed = row?.failedInARow || 0
  if (failed < failuresInARow || now - row.failedAt >= pauseMinutes * 60_000) return null
  if (ask && row.failedBy === ask) return null
  const all = failed >= 2 * failuresInARow
  if (!all && what && what !== row.failedWhat) return null
  return `Slatebox couldn't make this one. ${uncharged} Try again in a few minutes${what && !all ? ', or change the text' : ''}.`
}
