// What a person was charged for something that was never made comes back, whatever happens to the server or the database in the
// middle (owner, 2026-12-28: no picture, no charge; the lead, 2026-12-29: a refund that failed is tried again until it is through).
//
// The charge's own event is the note. Taking it back is one conditional write: the event becomes Slatebox's cost, and carries what is
// still to do (`backOpen`: the rows to correct). Then the person's rows are corrected, each once: a row remembers whose refunds it
// had (`gaveBack`) in the same write that changes it, so a try that is sent twice, or by two servers, or lands late, changes nothing.
// The write that takes `backOpen` off says who was last, and that one counts the money among Slatebox's own.
//   - It stops after the event is marked: the call tick finds it (finishRefunds), on whichever server ticks.
//   - It stops before anything is marked: the charge was noted as open before the money was taken (open-charges.mjs), and comes back
//     by this same road once it is known that what it was for isn't there.
//   - The event can't even be marked: this server tries again by itself for a quarter of an hour, and the log says at once which
//     refund is owed (person, charge, amount; never what was asked for), and again when it gave up.
//
// coll(name): the raw MongoDB collections events (meterEvents), counters (meterTotals), wallets and ledger (walletLedger), or
// stand-ins with the same methods.
import { randomUUID } from 'node:crypto'
import { debitWithRelease } from './holds.mjs'
import { emptyWallet } from './ledger.mjs'
import { monthKey } from './policy.mjs'

/** How long after it was marked a refund is left to the server that marked it. */
export const REFUND_QUIET_MS = 60_000
/** A row remembers a refund for this long (a balance many people share has many), and no more than this many whatever happens. */
export const REMEMBERED_MS = 7 * 86_400_000
export const REMEMBERED = 5000
/** When a charge that could not be marked is tried again. */
export const REFUND_WAITS_MS = Object.freeze([1000, 5000, 30_000, 120_000, 300_000, 450_000])

const COUNTED = ['free', 'balance']
// a balance many use at one moment: how often a charge tries to be next
const DEBIT_TRIES = 60
const isDuplicate = (error) => error?.code === 11000

export function createRefundRows({ coll }) {
  const events = () => coll('events')
  const ledger = () => coll('ledger')
  const counters = () => coll('counters')
  /**
   * Changes a row once for this refund. taken: the charge was noted before its money was taken (open-charges.mjs), so its server may
   * have stopped in between: the row is changed only when it says that it took the money, and else never takes it any more.
   * → whether it was changed now
   */
  async function giveOnce(store, key, id, inc, now, { taken = false } = {}) {
    for (let tries = 0; taken && tries < 3; tries += 1) {
      const back = await coll(store).updateOne({ _id: key, 'took.id': id, 'gaveBack.id': { $ne: id } },
        { $inc: inc, $push: { gaveBack: { $each: [{ id, at: now }], $slice: -REMEMBERED } }, $pull: { took: { id } }, $set: { updated: now } })
      if (back.modifiedCount) return true
      try {
        const never = await coll(store).updateOne({ _id: key, 'took.id': { $ne: id }, 'gaveBack.id': { $ne: id } },
          { $push: { gaveBack: { $each: [{ id, at: now }], $slice: -REMEMBERED } }, $set: { updated: now } }, { upsert: store === 'counters' })
        if (never.modifiedCount || never.upsertedCount) return false
      } catch (error) { if (!isDuplicate(error)) throw error }
      // (it went back before, or it was taken at this very moment: looked at again)
    }
    if (taken) return false
    const { modifiedCount } = await coll(store).updateOne({ _id: key, 'gaveBack.id': { $ne: id } },
      { $inc: inc, $push: { gaveBack: { $each: [{ id, at: now }], $slice: -REMEMBERED } }, $set: { updated: now } })
    // (what is long through is forgotten: a row stays small, and a failure here changes nothing)
    const old = { at: { $lt: now - REMEMBERED_MS } }
    if (modifiedCount) await coll(store).updateOne({ _id: key, 'gaveBack.at': old.at }, { $pull: { gaveBack: old } }).catch(() => {})
    return modifiedCount === 1
  }
  // The ledger's line for what the balance says was taken, when it isn't there yet. → whether the balance says so
  async function writeSpent(ref, walletId, wallet = null) {
    const took = (wallet ?? await coll('wallets').findOne({ _id: walletId }))?.took?.find(({ id }) => id === ref)
    if (took) await ledger().insertOne(spendLine(ref, walletId, took, took.at)).catch((error) => { if (!isDuplicate(error)) throw error })
    return Boolean(took)
  }
  // Its server stopped after the balance was charged and before the ledger had its line: the balance says what was taken, and the
  // line is written now. Nothing was taken: nothing ever is. → the line, or null
  async function spentAfterAll(ref, walletId, now) {
    for (let tries = 0; tries < 3; tries += 1) {
      const wallet = await coll('wallets').findOne({ _id: walletId })
      if (await writeSpent(ref, walletId, wallet)) return ledger().findOne({ idempotencyKey: 'spend:' + ref })
      const { modifiedCount } = await coll('wallets').updateOne({ _id: walletId, 'took.id': { $ne: ref }, 'gaveBack.id': { $ne: ref } }, { $push: { gaveBack: { $each: [{ id: ref, at: now }], $slice: -REMEMBERED } } })
      if (modifiedCount || !wallet || wallet.gaveBack?.some(({ id }) => id === ref)) return ledger().findOne({ idempotencyKey: 'spend:' + ref })
    }
    throw new Error('The balance changed while it was being looked at.')
  }
  return {
    giveOnce,
    writeSpent: (ref, walletId) => writeSpent(ref, walletId),
    /**
     * What a use costs is taken from the balance, and what was set aside for it is let go; then the ledger has its line. For a charge
     * that may still come back (event.open) the balance says so in the same write: `took`, until it is closed.
     */
    async debitWallet(walletId, chargeMicros, event, releaseMicros = 0) {
      const { ref, open } = event
      for (let attempt = 0; attempt < DEBIT_TRIES; attempt += 1) {
        // (many at once on one balance: each lets the others through)
        if (attempt > 3) await new Promise((resolve) => { setTimeout(resolve, 2 + Math.random() * 20) })
        const wallet = await coll('wallets').findOne({ _id: walletId }) || { ...emptyWallet(), _id: walletId }
        // a wallet being refunded is not debited: Slatebox carries that last moment
        if (wallet.refunding) return { debitedMicros: 0, exhausted: true, wallet }
        // (it came back before it was taken: its server stood still for an hour)
        if (open && wallet.gaveBack?.some(({ id }) => id === ref)) return { debitedMicros: 0, wallet }
        const out = debitWithRelease(wallet, chargeMicros, releaseMicros)
        if (!out.debitedMicros && !releaseMicros) return out
        const at = Date.now(), took = { amountMicros: -out.debitedMicros, refundableDeltaMicros: out.refundableDeltaMicros, note: `${event.kind} (${event.feature})` }
        const changed = await coll('wallets').updateOne(
          { _id: walletId, refunding: null, balanceMicros: wallet.balanceMicros, refundableMicros: wallet.refundableMicros, heldMicros: wallet.heldMicros ?? null, ...(open && { 'gaveBack.id': { $ne: ref } }) },
          { $set: { balanceMicros: out.wallet.balanceMicros, refundableMicros: out.wallet.refundableMicros, heldMicros: out.wallet.heldMicros, updated: at }, ...(open && out.debitedMicros && { $push: { took: { id: ref, at, ...took } } }) },
        )
        if (!changed.modifiedCount) continue
        if (!out.debitedMicros) return out
        await ledger().insertOne(spendLine(ref, walletId, took, at)).catch((error) => { if (!isDuplicate(error)) throw error })
        return out
      }
      throw new Error('The balance changed while it was being charged.')
    },
    /** Counts a charge that may still come back, and says so on the row (`took`, until it is closed). → false when it came back already (its server stood still for an hour) */
    async takeOnce(key, id, inc, now) {
      for (let tries = 0; tries < 2; tries += 1) {
        try {
          await counters().updateOne({ _id: key, 'gaveBack.id': { $ne: id } }, { $inc: inc, $push: { took: { id, at: now } }, $set: { updated: now } }, { upsert: true })
          return true
        } catch (error) { if (!isDuplicate(error)) throw error } // (made at this moment by another, or it has gone back)
      }
      return false
    },
    /** What they were for is there: these charges stay. rows: [store, key] of the rows they were taken from. */
    async closeCharges(refs, rows) {
      await events().updateMany({ ref: { $in: refs }, route: { $in: COUNTED } }, { $unset: { open: '' } })
      // One of them that is on its way back (a first answer that drew nothing) stays marked on the rows until it is through: they say
      // what there is to give back.
      const closed = (await events().find({ ref: { $in: refs }, open: { $exists: false } }).toArray()).map(({ ref }) => ref)
      // (nobody waits for this: what is left behind when it fails is only a mark)
      if (closed.length) for (const [store, key] of rows) coll(store).updateOne({ _id: key, 'took.id': { $in: closed } }, { $pull: { took: { id: { $in: closed } } } }).catch(() => {})
    },
    openCharges: (before, most) => events().find({ 'open.at': { $lt: before }, route: { $in: COUNTED } }, { sort: { 'open.at': 1 }, limit: most }).toArray(),
    /** It could not be told whether it is there: the others come first the next time. */
    openLater: (ref, now) => events().updateOne({ ref, open: { $exists: true } }, { $set: { 'open.at': now } }),
    /**
     * A charge taken back, once: its event stays, as Slatebox's own cost. route: what the request was charged on; about: { pro,
     * keys? } of it. onlyOpen: only one that is still noted as open (open-charges.mjs). The write comes first, before anything is read: from it on the refund is safe.
     * → the event with what is to do (`fresh`: marked by this call), or null when it is nobody's charge or was finished before.
     */
    async takeEventBack(ref, now, { route = 'balance', onlyOpen = false, ...about } = {}) {
      const by = randomUUID()
      for (const from of [route, ...COUNTED.filter((one) => one !== route)]) {
        const { modifiedCount } = await events().updateOne({ ref, route: from, ...(onlyOpen && { open: { $exists: true } }) }, { $set: { absorbedFrom: from, route: 'absorbed', chargeMicros: 0, givenBack: now, backOpen: { at: now, by, ...about } } })
        if (modifiedCount) break
      }
      // (marked before, by another try or by one whose answer was lost: that one is finished here too)
      const event = await events().findOne({ ref, backOpen: { $exists: true } })
      return event ? { ...event, fresh: event.backOpen.by === by } : null
    },
    // What that charge took from the balance goes back to it (and to what a refund to the card may take), then its line in the ledger.
    async creditBack({ ref, open = null, payerType, payerId }, now) {
      let spent = await ledger().findOne({ idempotencyKey: 'spend:' + ref })
      if (!spent && open) spent = await spentAfterAll(ref, `${payerType}:${payerId}`, now)
      if (!spent || await ledger().findOne({ idempotencyKey: 'giveback:' + ref })) return
      const amountMicros = -spent.amountMicros, refundableDeltaMicros = -(spent.refundableDeltaMicros || 0)
      await giveOnce('wallets', spent.walletId, ref, { balanceMicros: amountMicros, refundableMicros: refundableDeltaMicros }, now)
      if (open) await coll('wallets').updateOne({ _id: spent.walletId, 'took.id': ref }, { $pull: { took: { id: ref } } }).catch(() => {})
      await ledger().insertOne({
        _id: 'giveback-' + ref, walletId: spent.walletId, type: 'giveback', idempotencyKey: 'giveback:' + ref, amountMicros, refundableDeltaMicros, meterEventId: ref, created: now,
      }).catch((error) => { if (!isDuplicate(error)) throw error })
    },
    /** Nothing is left to do for it. → whether this call was the one that said so */
    async backDone(ref) {
      return (await events().updateOne({ ref, backOpen: { $exists: true } }, { $unset: { backOpen: '', open: '' } })).modifiedCount === 1
    },
    openBacks: (before, most) => events().find({ 'backOpen.at': { $lt: before } }, { sort: { 'backOpen.at': 1 }, limit: most }).toArray(),
    /** It failed once more: the others come first the next time. */
    backLater: (ref, now) => events().updateOne({ ref, backOpen: { $exists: true } }, { $set: { 'backOpen.at': now }, $inc: { 'backOpen.tries': 1 } }),
  }
}

/** A balance's line for what a use took from it: { amountMicros, refundableDeltaMicros }, both below zero. */
export const spendLine = (ref, walletId, { amountMicros, refundableDeltaMicros, note }, created, _id = 'spend-' + ref) => ({
  _id, walletId, type: 'spend', idempotencyKey: 'spend:' + ref, amountMicros, refundableDeltaMicros, meterEventId: ref, ...(note && { note }), created,
})

/** Corrects the person's rows for a marked event, then Slatebox's own counts. It throws while the person's money is not back. */
export async function finishRefund(io, event, now) {
  const { ref, costMicros, kind, payerId, month, day, absorbedFrom: route, backOpen = {} } = event
  const { pro = false, keys = {} } = backOpen, how = { taken: Boolean(event.open) }
  if (route === 'free') {
    await io.giveOnce('counters', keys.month || `user:${payerId}:${month}`, ref, { aiMicros: -costMicros }, now, how)
    await io.giveOnce('counters', keys.day || `user:${payerId}:${day}`, ref, { freeMicros: -costMicros }, now, how)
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
