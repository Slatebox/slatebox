// Nothing made, nothing charged (owner, 2026-12-21): a drawing on a new slate that ended with an empty slate costs the
// person nothing, its short first call (which kind of slate) included, and so does every other request that made nothing
// (takeLoss, context.mjs allOrNothing). A drawing shows its work as it goes: every call is charged as it is answered, as any
// other; when nothing was made each charge is taken back, once, and becomes Slatebox's own cost, counted with the failed
// attempts (absorbed.mjs), whose daily ceiling doesn't grow for it, and only a person's share of it (lineShare). Something drawn, or the agent's own words shown: nothing
// comes back. Pure: io is the Mongo glue in meteor.js, or a test double.
import { DEFAULT_ABSORBED, lineShare } from './absorbed.mjs'
import { dayKey } from './policy.mjs'
import { refundCharge } from './refunds.mjs'

// Giving back never depends on a limit, for anybody: what stops is new requests. Past this much of a person's own that came to
// nothing in a day they start no more of them (meter-core.mjs start, unmade-limit.mjs PAYER_MICROS), and are told so.
// A second try that Slatebox makes by itself, and pays, stops earlier: past either of these no drawing of theirs gets one.
export const SECOND_TRIES_PER_DAY = 20
export const SECOND_TRY_MICROS_PER_DAY = 1_000_000
// The use of a drawing's short first call, given back when nothing came of the drawing.
export const USES_BACK_PER_DAY = 3
export const USES_BACK_PER_ADDRESS = 20
// Everybody's day, half the absorbed ceiling ($5 of $10): what failed infographics and pictures may cost before free ones pause
// (when-made.mjs). It never stops anybody who pays, and never a refund.
export const givenBackMost = (dailyMicros = DEFAULT_ABSORBED.dailyMicros) => Math.floor(dailyMicros / 2)
// The routes that cost the person something of their own. An allowance's cost is Slatebox's already and stays on the
// person's day, which bounds asks that keep failing; their own key is theirs; the plan and staff routes charge nobody.
const PAID = new Set(['free', 'balance'])

/** A request that had ended well before it was known that nothing came of it: the use it took of the day comes back too. */
async function useBack(io, hold, now) {
  if (!hold || hold.useBack) return
  hold.useBack = true
  const field = hold.agent && hold.counted ? hold.field : hold.route === 'free' && hold.draft ? 'aiActions' : null
  if (!field) return
  // a few a day for one person, and for one address (guests can be made again and again)
  const taken = async (key, most) => !key || io.incIf('counters', key, { usesBack: 1 }, [{ sum: { usesBack: 1 }, max: most - 1 }], now)
  if (!await taken(hold.keys.address, USES_BACK_PER_ADDRESS)) return
  if (!await taken(hold.keys.day, USES_BACK_PER_DAY)) {
    if (hold.keys.address) await io.add('counters', hold.keys.address, { usesBack: -1 }, now)
    return
  }
  await io.add('counters', hold.keys.day, { [field]: -1 }, now)
  if (hold.keys.address) await io.add('counters', hold.keys.address, { [field]: -1 }, now)
}

/**
 * action: the drawing's own request (its use comes back as a failed request's does, holds.mjs releaseHold), or null when it
 * never started; opening: the first call's, which had ended. dailyMicros: the absorbed ceiling.
 * → the cost Slatebox took over, µ$
 */
export async function giveBackDrawing(io, { action = null, opening = null, now, dailyMicros = DEFAULT_ABSORBED.dailyMicros }) {
  const paid = [action, opening].filter(paidFor)
  if (!paid.length) { await useBack(io, opening?.hold, now); return 0 }
  const cost = await takeOver(io, { paid, counted: action?.gaveBack === true, now, dailyMicros })
  await useBack(io, opening?.hold, now)
  return cost
}

/**
 * The first try of a drawing that was no drawing, before Slatebox asks once more by itself: the person pays for one answer,
 * never for two tries, so what it cost goes back now. Within the limits above, each taken by one conditional write, and the slate
 * counts once among the day's whatever comes of the second try. Never an own key: who has one would pay for both.
 * → whether the second try may be sent
 */
export async function giveBackTry(io, { action, now, dailyMicros = DEFAULT_ABSORBED.dailyMicros }) {
  if (action.route === 'byok' || action.ownServed || action.gaveBack) return false
  if (paidFor(action)) {
    if (await takeOver(io, { paid: [action], counted: false, now, dailyMicros, trying: true }) === null) return false
    action.gaveBack = true
  }
  return true
}

/**
 * A request that made nothing while its charges still waited (context.mjs allOrNothing): Slatebox takes its cost over, always.
 * Nothing was charged, so nothing goes back, and its calls are written as Slatebox's own afterwards (record.mjs).
 */
export async function takeLoss(io, { userId, costMicros, now }) {
  if (!(costMicros > 0)) return
  await io.inc(`user:${userId}:${dayKey(now)}`, { givenBack: 1, givenBackMicros: costMicros })
  await io.inc(`global:${dayKey(now)}`, { givenBackMicros: costMicros })
}

/**
 * Before Slatebox does a paid request's thing once more inside it, its charges still waiting (context.mjs secondTry): what the try costs is
 * Slatebox's, so it is asked for and counted on the person's day, by the limits of a second try above. costMicros: what the first one took,
 * for what this one will; tryCost puts it right once that is known. → whether it may begin
 */
export async function takeTry(io, { userId, costMicros, now }) {
  const most = [{ sum: { givenBack: 1 }, max: SECOND_TRIES_PER_DAY - 1 }, { sum: { givenBackMicros: 1 }, max: SECOND_TRY_MICROS_PER_DAY - costMicros }]
  if (!await io.incIf('counters', `user:${userId}:${dayKey(now)}`, { givenBack: 1, givenBackMicros: costMicros }, most, now)) return false
  await io.inc(`global:${dayKey(now)}`, { givenBackMicros: costMicros })
  return true
}
/** A try that was counted with costMicros took moreMicros more than that (or less). */
export async function tryCost(io, { userId, moreMicros, now }) {
  if (!moreMicros) return
  await io.inc(`user:${userId}:${dayKey(now)}`, { givenBackMicros: moreMicros })
  await io.inc(`global:${dayKey(now)}`, { givenBackMicros: moreMicros })
}

const paidFor = (one) => Boolean(one && PAID.has(one.route) && one.refs?.length)

// What was paid becomes Slatebox's cost, µ$. counted: this slate is among the person's day already. trying: only so that Slatebox may
// ask once more by itself, which it pays: not past the person's limits nor the day's ceiling (null then, and nothing has changed).
async function takeOver(io, { paid, counted, now, dailyMicros, trying = false }) {
  const total = paid.flatMap((one) => one.refs).reduce((sum, { costMicros }) => sum + costMicros, 0)
  const person = `user:${paid[0].userId}:${dayKey(now)}`
  const everybody = `global:${dayKey(now)}`
  const theirs = { givenBack: counted ? 0 : 1, givenBackMicros: total }
  // (givenBackOpen: still 1 tomorrow when a stopping server left this one unfinished, meteor.js checkAlerts)
  const all = { givenBackMicros: total, givenBackOpen: 1 }
  // (counted beside the refund, never before it: a server that stops now has noted it already)
  let counts = null
  if (!trying) {
    counts = Promise.all([io.inc(person, theirs), io.inc(everybody, all)])
    counts.catch(() => {}) // (awaited below)
  } else {
    if (!await io.incIf('counters', person, theirs, [
      { sum: { givenBack: 1 }, max: SECOND_TRIES_PER_DAY - 1 },
      { sum: { givenBackMicros: 1 }, max: SECOND_TRY_MICROS_PER_DAY - total },
    ], now)) return null
    if (!await io.incIf('counters', everybody, { ...all, absorbedMicros: total }, [{ sum: { absorbedMicros: 1 }, max: dailyMicros - total }], now)) {
      await io.inc(person, { givenBack: -theirs.givenBack, givenBackMicros: -total })
      return null
    }
  }
  // (taken out of the list first: a charge that went back is never counted again; what is not back is put on it again, so that
  // nobody is told it is: context.mjs giveBackRequest. All at once: each is noted before any of them is worked on, refunds.mjs)
  let cost = 0, owed = 0
  const noted = async () => { owed -= 1; if (!owed) await io.inc(everybody, { givenBackOpen: -1 }).catch(() => {}) }
  let last = Promise.resolve()
  const turn = (fn) => (last = last.then(fn))
  for (const one of paid) one.gone = !trying
  await Promise.all(paid.flatMap((one) => one.refs.splice(0).map(async (charge) => {
    const out = await refundCharge(io, one, charge, now, { onMarked: noted, turn })
    cost += out.costMicros
    if (!out.back) one.refs.push(charge)
    if (out.owed) owed += 1
  })))
  await counts
  const line = await lineShare(io, { person: paid[0].userId, address: paid[0].hold?.keys?.address, costMicros: cost, day: dayKey(now), now, dailyMicros })
  const more = line - (trying ? total : 0)
  const open = owed > 0
  await io.inc(everybody, { ...(!open && { givenBackOpen: -1 }), ...(cost !== total && { givenBackMicros: cost - total }), ...(more && { absorbedMicros: more }) })
  if (open) throw new Error('a refund could not be noted yet')
  return cost
}
