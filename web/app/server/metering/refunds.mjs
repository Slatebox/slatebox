// What a person was charged for something that was never made comes back, whatever happens to the server or the database in the
// middle (owner, 2026-12-28: no picture, no charge; the lead, 2026-12-29: a refund that failed is tried again until it is through).
//
// The charge's own event is the note. Taking it back is one conditional write: the event becomes Slatebox's cost, and carries what is
// still to do (`backOpen`: the rows to correct). Then the person's rows are corrected, each once: a row remembers whose refunds it
// had (`gaveBack`) in the same write that changes it, so a try that is sent twice, or by two servers, or lands late, changes nothing.
// The write that takes `backOpen` off says who was last, and that one counts the money among Slatebox's own.
//   - It stops after the event is marked: the call tick finds it (finishRefunds), on whichever server ticks.
//   - The event can't even be marked: this server tries again by itself for a quarter of an hour, and the log says at once which
//     refund is owed (person, charge, amount; never what was asked for), and again when it gave up.
//
// coll(name): the raw MongoDB collections events (meterEvents), counters (meterTotals), wallets and ledger (walletLedger), or
// stand-ins with the same methods.
import { randomUUID } from 'node:crypto'
import { monthKey } from './policy.mjs'

/** How long after it was marked a refund is left to the server that marked it. */
export const REFUND_QUIET_MS = 60_000
/** A row remembers a refund for this long (a balance many people share has many), and no more than this many whatever happens. */
export const REMEMBERED_MS = 7 * 86_400_000
export const REMEMBERED = 5000
/** When a charge that could not be marked is tried again. */
export const REFUND_WAITS_MS = Object.freeze([1000, 5000, 30_000, 120_000, 300_000, 450_000])

const COUNTED = ['free', 'balance']
const isDuplicate = (error) => error?.code === 11000

export function createRefundRows({ coll }) {
  const events = () => coll('events')
  const ledger = () => coll('ledger')
  /** Changes a row once for this refund. → whether it was changed now */
  async function giveOnce(store, key, id, inc, now) {
    const { modifiedCount } = await coll(store).updateOne({ _id: key, 'gaveBack.id': { $ne: id } },
      { $inc: inc, $push: { gaveBack: { $each: [{ id, at: now }], $slice: -REMEMBERED } }, $set: { updated: now } })
    // (what is long through is forgotten: a row stays small, and a failure here changes nothing)
    const old = { at: { $lt: now - REMEMBERED_MS } }
    if (modifiedCount) await coll(store).updateOne({ _id: key, 'gaveBack.at': old.at }, { $pull: { gaveBack: old } }).catch(() => {})
    return modifiedCount === 1
  }
  return {
    giveOnce,
    /**
     * A charge taken back, once: its event stays, as Slatebox's own cost. route: what the request was charged on; about: { pro,
     * keys? } of it. The write comes first, before anything is read: from it on the refund is safe.
     * → the event with what is to do (`fresh`: marked by this call), or null when it is nobody's charge or was finished before.
     */
    async takeEventBack(ref, now, { route = 'balance', ...about } = {}) {
      const by = randomUUID()
      for (const from of [route, ...COUNTED.filter((one) => one !== route)]) {
        const { modifiedCount } = await events().updateOne({ ref, route: from }, { $set: { absorbedFrom: from, route: 'absorbed', chargeMicros: 0, givenBack: now, backOpen: { at: now, by, ...about } } })
        if (modifiedCount) break
      }
      // (marked before, by another try or by one whose answer was lost: that one is finished here too)
      const event = await events().findOne({ ref, backOpen: { $exists: true } })
      return event ? { ...event, fresh: event.backOpen.by === by } : null
    },
    // What that charge took from the balance goes back to it (and to what a refund to the card may take), then its line in the ledger.
    async creditBack({ ref }, now) {
      const spent = await ledger().findOne({ idempotencyKey: 'spend:' + ref })
      if (!spent || await ledger().findOne({ idempotencyKey: 'giveback:' + ref })) return
      const amountMicros = -spent.amountMicros, refundableDeltaMicros = -(spent.refundableDeltaMicros || 0)
      await giveOnce('wallets', spent.walletId, ref, { balanceMicros: amountMicros, refundableMicros: refundableDeltaMicros }, now)
      await ledger().insertOne({
        _id: 'giveback-' + ref, walletId: spent.walletId, type: 'giveback', idempotencyKey: 'giveback:' + ref, amountMicros, refundableDeltaMicros, meterEventId: ref, created: now,
      }).catch((error) => { if (!isDuplicate(error)) throw error })
    },
    /** Nothing is left to do for it. → whether this call was the one that said so */
    async backDone(ref) {
      return (await events().updateOne({ ref, backOpen: { $exists: true } }, { $unset: { backOpen: '' } })).modifiedCount === 1
    },
    openBacks: (before, most) => events().find({ 'backOpen.at': { $lt: before } }, { sort: { 'backOpen.at': 1 }, limit: most }).toArray(),
    /** It failed once more: the others come first the next time. */
    backLater: (ref, now) => events().updateOne({ ref, backOpen: { $exists: true } }, { $set: { 'backOpen.at': now }, $inc: { 'backOpen.tries': 1 } }),
  }
}

/** Corrects the person's rows for a marked event, then Slatebox's own counts. It throws while the person's money is not back. */
export async function finishRefund(io, event, now) {
  const { ref, costMicros, kind, payerId, month, day, absorbedFrom: route, backOpen = {} } = event
  const { pro = false, keys = {} } = backOpen
  if (route === 'free') {
    await io.giveOnce('counters', keys.month || `user:${payerId}:${month}`, ref, { aiMicros: -costMicros }, now)
    await io.giveOnce('counters', keys.day || `user:${payerId}:${day}`, ref, { freeMicros: -costMicros }, now)
  } else await io.creditBack(event, now)
  if (!await io.backDone(ref)) return
  // the person has it back; a count of ours that fails now is only a count
  try {
    if (route === 'free') {
      await io.inc(keys.global || `global:${month}`, pro ? { proMicros: -costMicros, [`proByKind.${kind}`]: -costMicros } : { freeMicros: -costMicros, [`freeByKind.${kind}`]: -costMicros })
      await io.inc(`global:${day}`, pro ? { proMicros: -costMicros } : { freeMicros: -costMicros })
    }
    await io.inc(`global:${monthKey(now)}`, { absorbedMicros: costMicros, [`absorbedByKind.${kind}`]: costMicros, [`absorbedByRoute.${route}`]: costMicros })
  } catch (error) {
    console.error('[meter] a refund is through, but not counted among our own costs', JSON.stringify({ ref, costMicros }), error.message)
  }
}

/**
 * One charge ({ ref, costMicros }) of `action` goes back. → { costMicros: what became Slatebox's cost now, back: the person has
 * it, owed: it could not even be marked }. onMarked(): called when a charge that was owed is marked after all. turn(fn): when the
 * person's rows may be corrected (takeOver: one charge after another, so a balance many people share isn't fought over).
 */
export async function refundCharge(io, action, { ref, costMicros }, now, { onMarked = async () => {}, turn = (fn) => fn() } = {}) {
  const { pro, keys } = action.hold || {}
  const about = { route: action.route, ...(pro === true && { pro: true }), ...(keys?.day && keys?.month && keys?.global && { keys: { day: keys.day, month: keys.month, global: keys.global } }) }
  const owed = JSON.stringify({ person: action.userId ?? null, ref, costMicros })
  const mark = () => io.takeEventBack(ref, now, about)
  const finish = async (event) => {
    try { await finishRefund(io, event, now); return true } catch (error) {
      console.error('[meter] a refund is noted and not through yet: it is tried again', owed, error.message)
      return false
    }
  }
  let event
  try { event = await mark() } catch (error) {
    console.error('[meter] a refund is owed and could not be noted: this server tries again', owed, error.message)
    const next = (n) => {
      if (n >= REFUND_WAITS_MS.length) { console.error('[meter] a refund is owed and was not given back: it has to be done by hand', owed); return }
      io.later?.(async () => {
        try { event = await mark() } catch { next(n + 1); return }
        if (event) await turn(() => finish(event))
        await onMarked()
        console.warn('[meter] a refund that was owed is noted now', owed)
      }, REFUND_WAITS_MS[n])
    }
    next(0)
    return { costMicros: 0, back: false, owed: true }
  }
  if (!event) return { costMicros: 0, back: true, owed: false }
  return { costMicros: event.fresh ? event.costMicros : 0, back: await turn(() => finish(event)), owed: false }
}

/** What was marked and not finished (its server stopped, or a write failed) is finished now. → { done, failed } */
export async function finishRefunds(io, now, { most = 200 } = {}) {
  let done = 0, failed = 0
  for (const event of await io.openBacks(now - REFUND_QUIET_MS, most)) {
    try { await finishRefund(io, event, now); done += 1 } catch (error) {
      failed += 1
      console.error('[meter] a refund is not through yet', JSON.stringify({ person: event.payerId, ref: event.ref, costMicros: event.costMicros, tries: event.backOpen?.tries ?? 0 }), error.message)
      await io.backLater(event.ref, now).catch(() => {})
    }
  }
  return { done, failed }
}
