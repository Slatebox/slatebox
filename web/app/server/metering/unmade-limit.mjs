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
 * freePicturesMicros, freePicturesMicrosPerAddress: on the free agent requests a picture nobody got takes nothing of the person's own day.
 * What it cost is counted apart, shown nowhere as used, and past so much in a day only new pictures stop. A network address is often a
 * school or an office, so it has more. Nobody who pays is held by it, and no refund depends on it.
 * designsFailed: a design that came to nothing (design/runs.mjs, and the drawings of the Swap panel) is never charged, the sixtieth of a day no
 * more than the first. After so many of one person's own in a day that could not be made, new ones go on the next day, and only for who has neither
 * a plan nor a balance. One they stopped or left, one that answered with a question and one that arrived never count, nor does one no agent answered.
 * freeDesignsMicros: the brake behind it, for starting and stopping at our cost: what all of theirs that nobody got may cost in a day.
 * freeDesignsMicrosPerAddress: the same for all guests of one network address together, because a new guest starts at nothing. It holds guests
 * alone: whoever has an account is never stopped by what others on their network do.
 */
export const DEFAULT_NOTHING_MADE = Object.freeze({ freePreviews: false, perPerson: 5, perAddress: 5, perPayer: 20, failuresInARow: 6, canceledInARow: 10, pauseMinutes: 10, freePicturesMicros: 600_000, freePicturesMicrosPerAddress: 2_000_000, designsFailed: 5, freeDesignsMicros: 1_000_000, freeDesignsMicrosPerAddress: 5_000_000 })
const MOST = 1000
const MOST_MICROS = 1_000_000_000
const MEANS = {
  freePicturesMicros: 'what pictures one person got nothing of may cost a day on the free agent requests before new ones are paused, in micro-dollars',
  freePicturesMicrosPerAddress: 'the same for everybody behind one network address',
  freeDesignsMicros: 'what designs that came to nothing may cost a day for one person who pays nothing before new ones are paused, in micro-dollars',
  freeDesignsMicrosPerAddress: 'the same for all guests behind one network address',
  designsFailed: 'how many designs of one person who pays nothing may fail in a day before new ones are paused',
  failuresInARow: 'how many infographics in a row may fail before the person waits a little',
  canceledInARow: 'how many infographic previews in a row may be canceled before the person waits a little',
  pauseMinutes: 'how many minutes they wait then',
}
const mostOf = (key) => (Object.hasOwn(MEANS, key) && /Micros/.test(key) ? MOST_MICROS : MOST)
const valid = (n, key) => Number.isInteger(n) && n >= 1 && n <= mostOf(key)

/** The limits from the deploy settings (metering.nothingMade), then an administrator's stored value. A wrong deploy value stops the start; a wrong stored one is left out. */
export function resolveNothingMade({ deploy, stored } = {}) {
  const out = { ...DEFAULT_NOTHING_MADE }
  if (deploy?.freePreviews !== undefined && typeof deploy.freePreviews !== 'boolean') throw new Error('settings metering.nothingMade.freePreviews is whether finished infographic previews nobody keeps are free, true or false.')
  for (const from of [deploy, stored]) if (typeof from?.freePreviews === 'boolean') out.freePreviews = from.freePreviews
  for (const key of Object.keys(out).filter((name) => name !== 'freePreviews')) {
    if (deploy?.[key] !== undefined) {
      if (!valid(deploy[key], key)) throw new Error(`settings metering.nothingMade.${key} is ${MEANS[key] ?? 'how many finished infographic previews a day may be discarded uncharged'}, a whole number, 1 to ${mostOf(key)}.`)
      out[key] = deploy[key]
    }
    if (valid(stored?.[key], key)) out[key] = stored[key]
  }
  return Object.freeze(out)
}

/** A failure later than this after the last one starts a new row of them. */
export const ROW_MS = 60 * 60_000

/** What makes a picture on its own (methods/stabilityai.js, infographics/meteor.js): its failures have a row of their own, and only the ones that were the person's words count (when-made.mjs inARow). */
const PICTURES = new Set(['image-generation', 'infographic-hero'])
export const isPicture = (feature) => PICTURES.has(feature)
/** The fields of a person's count of the day their failures in a row are kept in. */
export const rowOf = (picture) => (picture
  ? { n: 'picturesFailedInARow', at: 'picturesFailedAt', by: 'picturesFailedBy', what: 'picturesFailedWhat' }
  : { n: 'failedInARow', at: 'failedAt', by: 'failedBy', what: 'failedWhat' })
const uncharged = (paid, picture) => (paid ? `The ${picture ? 'picture' : 'infographic'} was not charged.` : 'Nothing was charged.')

/** What a person reads who starts no more requests today: so much of theirs came to nothing (PAYER_MICROS; meter-core.mjs start). */
export const tooManyWords = () => `Too many of your requests to the agent today came to nothing. ${uncharged(false)} Try again tomorrow.`
/** What a person reads whose free pictures are paused for the day (freePicturesMicros), or whose network's are. */
export const picturesPausedWords = ({ network = false } = {}) => (network ? "Several pictures from your network didn't work out today, so new free ones are paused until tomorrow. You weren't charged for them."
  : "Pictures didn't work out several times today, so new ones are paused until tomorrow. You weren't charged for them.")
const STILL = 'You can still ask for a board, a drawing or a presentation.'
/**
 * What a person who pays nothing reads whose next design does not start today (meter-core.mjs start). why:
 * failed: designsFailed of their own could not be made. Only then does it say so.
 * unused: theirs of the day that nobody got, most of them stopped or left, cost freeDesignsMicros.
 * network: a guest, when those of all guests on their network cost freeDesignsMicrosPerAddress.
 */
export const designsPausedWords = (why) => ({
  failed: `Designs didn't work out several times today, so new ones go on tomorrow. You weren't charged for them. ${STILL}`,
  unused: `Many designs were started today and not used, so new ones go on tomorrow. You weren't charged for them. ${STILL}`,
  network: 'Many designs were started by guests on your network today and not used, so new ones for guests go on tomorrow. Nobody was charged for them. Sign in and you can go on now.',
}[why])
export const TOO_MANY_CODE = 'nothing-made-limit'
/**
 * What one person's requests that make nothing may cost Slatebox in a day at the very most: what came to nothing so far, and all
 * that is running and may still (meter-core.mjs couldLose). With PAYER_MICROS for their pictures and infographics, five dollars.
 */
export const LOSS_MOST_MICROS = 3_000_000
/** What a person reads whose requests running now could cost that much: it says so, and is over when one of them ends. */
export const manyRunningWords = () => `You have many requests to the agent running right now. ${uncharged(false)} Try again when one of them is done.`
export const MANY_RUNNING_CODE = 'many-running'

/** The person has to wait, or their message started too many (when-made.mjs TRIES): it starts no more. */
export const LIMIT_CODE = 'infographic-limit'
/** No more of them today, or just now: which ceiling of ours is reached (when-made.mjs open; everybody's, everybody and crowded, never stops whoever pays). paid: as in pausedFor. picture: it is a picture on its own, which counts with them. */
export const oursWords = (why, { paid = false, picture = false } = {}) => `${(picture ? {
  person: 'Too many of your pictures and infographics today were canceled or could not be made.',
  everybody: 'Free pictures are paused for today.',
  crowded: 'Many pictures are being made right now.',
  running: 'You have several pictures and infographics that are being made or wait to be kept.',
} : {
  person: 'Too many of your infographics today were canceled or could not be made.',
  everybody: 'Free infographics are paused for today.',
  crowded: 'Many infographics are being made right now.',
  running: 'You have several infographics that are being made or wait to be kept.',
})[why]} ${uncharged(paid, picture)} ${why === 'running' ? 'Try again when one of them is done.' : why === 'crowded' ? 'Try again in a few minutes.' : 'Try again tomorrow.'}`
// these are not all being made just now: one may have ended, one may be a plan nobody used
export const triesWords = (n) => `This request already has ${n} infographics that were not made or are still being made, so no more were started. Ask for one at a time.`

/**
 * Whether the person waits a little after many failures in a row: the words for them, or null. row: their count of the day
 * (when-made.mjs rowsOf). what: the text it is made from, as a hash, or null (a picture has none); a text that did not just fail
 * is let through for as many again. picture: it is a picture on its own (rowOf): six the image service refused, and every next one waits, told for how long. ask: the message it is a try of: its own failure never stops its next try. paid: the request around it was charged for something itself (an Ask Slatebox turn).
 */
export function pausedFor(row, { failuresInARow, canceledInARow, pauseMinutes }, { now, what = null, ask = null, paid = false, picture = false }) {
  const pauseMs = pauseMinutes * 60_000, mine = rowOf(picture)
  // (a picture is never previewed, so it is never canceled: what the person cancels does not stop one)
  const canceled = row?.canceledAt || []
  if (what && canceled.length >= canceledInARow && now - canceled.at(-1) < pauseMs && canceled.at(-1) - canceled.at(-canceledInARow) <= ROW_MS)
    return `You canceled several previews in a row. ${uncharged(paid, picture)} Try again in a few minutes.`
  const failed = row?.[mine.n] || 0
  const leftMs = pauseMs - (now - row?.[mine.at])
  if (failed < failuresInARow || !(leftMs > 0)) return null
  if (ask && row[mine.by] === ask) return null
  if (picture) {
    const minutes = Math.min(pauseMinutes, Math.ceil(leftMs / 60_000))
    return `Slatebox couldn't make your last pictures. ${uncharged(paid, picture)} Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
  }
  const all = failed >= 2 * failuresInARow
  if (!all && what && what !== row[mine.what]) return null
  return `Slatebox couldn't make this one. ${uncharged(paid, picture)} Try again in a few minutes${what && !all ? ', or change the text' : ''}.`
}
