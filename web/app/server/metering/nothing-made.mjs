// Nothing made, nothing charged (owner, 2026-12-21): a drawing on a new slate that ended with an empty slate costs the
// person nothing, its short first call (which kind of slate) included, and so does every other request that made nothing
// (takeLoss, context.mjs allOrNothing). A drawing shows its work as it goes: every call is charged as it is answered, as any
// other; when nothing was made each charge is taken back, once, and becomes Slatebox's own cost, counted with the failed
// attempts (absorbed.mjs), whose daily ceiling doesn't grow for it. Something drawn, or the agent's own words shown: nothing
// comes back. Pure: io is the Mongo glue in meteor.js, or a test double.
import { DEFAULT_ABSORBED } from './absorbed.mjs'
import { dayKey, monthKey } from './policy.mjs'

// A person's day: a slate that stays empty is rare, and asking for one on purpose must not be a way to use the agent for
// nothing. Past either they are charged as any request.
export const GIVE_BACKS_PER_DAY = 20
export const GIVE_BACK_MICROS_PER_DAY = 1_000_000
// The use of a drawing's short first call, given back when nothing came of the drawing.
export const USES_BACK_PER_DAY = 3
export const USES_BACK_PER_ADDRESS = 20
// Everybody's day: at most half the absorbed ceiling ($5 of $10), counted apart (givenBackMicros), so that retries and
// fallback models always keep the other half; administrators are told at three tenths of it ($3, absorbed.mjs).
export const givenBackMost = (dailyMicros = DEFAULT_ABSORBED.dailyMicros) => Math.floor(dailyMicros / 2)
// The routes that cost the person something of their own. An allowance's cost is Slatebox's already and stays on the
// person's day, which bounds asks that keep failing; their own key is theirs; the plan and staff routes charge nobody.
const PAID = new Set(['free', 'balance'])

/** One charged call of `action` ({ ref } of its event) taken back. → what it had cost Slatebox, or 0 (not theirs, or back already). */
async function takeBack(io, action, ref, now) {
  const event = await io.takeEventBack(ref, now)
  if (!event) return 0
  const { costMicros, kind, route, payerId, month, day } = event
  if (route === 'free') {
    const pro = action.hold?.pro === true
    const keys = action.hold?.keys || { day: `user:${payerId}:${day}`, month: `user:${payerId}:${month}`, global: `global:${month}` }
    await io.inc(keys.month, { aiMicros: -costMicros })
    await io.inc(keys.day, { freeMicros: -costMicros })
    await io.inc(keys.global, pro ? { proMicros: -costMicros, [`proByKind.${kind}`]: -costMicros } : { freeMicros: -costMicros, [`freeByKind.${kind}`]: -costMicros })
    await io.inc(`global:${day}`, pro ? { proMicros: -costMicros } : { freeMicros: -costMicros })
  } else await io.creditBack(event, now)
  await io.inc(`global:${monthKey(now)}`, { absorbedMicros: costMicros, [`absorbedByKind.${kind}`]: costMicros, [`absorbedByRoute.${route}`]: costMicros })
  return costMicros
}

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
 * Both limits are taken by one conditional write each before any charge goes back, so requests side by side can't pass them.
 * → the cost Slatebox took over, µ$
 */
export async function giveBackDrawing(io, { action = null, opening = null, now, dailyMicros = DEFAULT_ABSORBED.dailyMicros }) {
  const paid = [action, opening].filter(paidFor)
  if (!paid.length) { await useBack(io, opening?.hold, now); return 0 }
  const cost = await takeOver(io, { paid, counted: action?.gaveBack === true, now, dailyMicros })
  if (cost === null) return 0
  await useBack(io, opening?.hold, now)
  return cost
}

/**
 * The first try of a drawing that was no drawing, before Slatebox asks once more by itself: the person pays for one answer,
 * never for two tries, so what it cost goes back now. The same limits, and the slate counts once among the day's whatever
 * comes of the second try. Never an own key: who has one would pay for both.
 * → whether the second try may be sent
 */
export async function giveBackTry(io, { action, now, dailyMicros = DEFAULT_ABSORBED.dailyMicros }) {
  if (action.route === 'byok' || action.ownServed || action.gaveBack) return false
  if (paidFor(action)) {
    if (await takeOver(io, { paid: [action], counted: false, now, dailyMicros }) === null) return false
    action.gaveBack = true
  }
  return true
}

/**
 * A request that made nothing while its charges still waited (context.mjs allOrNothing): whether Slatebox takes its cost over.
 * The same two limits, each taken by one conditional write; nothing was charged, so nothing goes back, and its calls are
 * written as Slatebox's own afterwards (which counts them toward the absorbed ceiling; until then absorbedComing does, so that
 * many at one moment can't pass it: lossWritten). → true, or false past a limit
 */
export async function takeLoss(io, { userId, costMicros, now, dailyMicros = DEFAULT_ABSORBED.dailyMicros }) {
  if (!(costMicros > 0)) return true
  const person = `user:${userId}:${dayKey(now)}`
  if (!await io.incIf('counters', person, { givenBack: 1, givenBackMicros: costMicros }, [
    { sum: { givenBack: 1 }, max: GIVE_BACKS_PER_DAY - 1 },
    { sum: { givenBackMicros: 1 }, max: GIVE_BACK_MICROS_PER_DAY - costMicros },
  ], now)) return false
  if (await io.incIf('counters', `global:${dayKey(now)}`, { givenBackMicros: costMicros, absorbedComing: costMicros }, [
    { sum: { givenBackMicros: 1 }, max: givenBackMost(dailyMicros) - costMicros },
    { sum: { absorbedMicros: 1, absorbedComing: 1 }, max: dailyMicros - costMicros },
  ], now)) return true
  await io.inc(person, { givenBack: -1, givenBackMicros: -costMicros })
  return false
}

/** The calls of a loss taken over (takeLoss) are written down, so the absorbed count of its day holds them by now. */
export const lossWritten = (io, { costMicros, now }) => (costMicros > 0 ? io.inc(`global:${dayKey(now)}`, { absorbedComing: -costMicros }) : null)

const paidFor = (one) => Boolean(one && PAID.has(one.route) && one.refs?.length)

// What was paid becomes Slatebox's cost, µ$; null: past a limit, and nothing has changed. counted: this slate is among the
// person's day already.
async function takeOver(io, { paid, counted, now, dailyMicros }) {
  const total = paid.flatMap((one) => one.refs).reduce((sum, { costMicros }) => sum + costMicros, 0)
  const person = `user:${paid[0].userId}:${dayKey(now)}`
  const everybody = `global:${dayKey(now)}`
  const theirs = { givenBack: counted ? 0 : 1, givenBackMicros: total }
  if (!await io.incIf('counters', person, theirs, [
    ...(counted ? [] : [{ sum: { givenBack: 1 }, max: GIVE_BACKS_PER_DAY - 1 }]),
    { sum: { givenBackMicros: 1 }, max: GIVE_BACK_MICROS_PER_DAY - total },
  ], now)) return null
  // (givenBackOpen: still 1 tomorrow when a stopping server left this one unfinished, meteor.js checkAlerts)
  if (!await io.incIf('counters', everybody, { givenBackMicros: total, absorbedMicros: total, givenBackOpen: 1 }, [
    { sum: { givenBackMicros: 1 }, max: givenBackMost(dailyMicros) - total },
    { sum: { absorbedMicros: 1, absorbedComing: 1 }, max: dailyMicros - total },
  ], now)) {
    await io.inc(person, { givenBack: -theirs.givenBack, givenBackMicros: -total })
    return null
  }
  let cost = 0
  // (taken out of the list first: a charge that went back is never counted again)
  for (const one of paid) for (const { ref } of one.refs.splice(0)) cost += await takeBack(io, one, ref, now)
  await io.inc(everybody, { givenBackOpen: -1, ...(cost !== total && { givenBackMicros: cost - total, absorbedMicros: cost - total }) })
  return cost
}
