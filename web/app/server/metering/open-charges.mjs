// A charge whose thing isn't there yet (the lead, 2026-12-29: a server that dies before its first write has noted nothing, so that refund
// was lost). Some requests are charged before what they are for is there: a drawing on a new slate, call by call, and a presentation, a
// task or an app's answer, whose plan is made and charged first and saved after. When that comes to nothing, the server gives the charge
// back (nothing-made.mjs). A server that stops in between can't.
//
// So such a charge is noted as open in the very write that records it, before any money is taken (record.mjs: `open` on the event), and
// closed when its thing is there (context.mjs delivered). One that is still open after OPEN_MOST_MS, longer than the longest making
// takes, has lost its server. The call tick looks whether the thing is there after all: then the charge stays, and else it goes back,
// once, as every refund does (refunds.mjs). No limit of anybody is asked.
//
//   open: { at, by: which request, what?: { kind, ... } what it was for, pro?, keys?: the rows it was counted on }
//
// The money itself may not have been taken yet when its server stopped: the row it is taken from says so (`took`), in the same write.
import { finishRefund } from './refunds.mjs'

/** Longer than any request takes from its first charge to what it is for: a drawing's late work ends after five minutes (context.mjs). */
export const OPEN_MOST_MS = 60 * 60_000

// Who can tell whether a thing is there, by its kind: where it is saved says so. check({ by, what }) → boolean
const checks = new Map()
export const checkThereWith = (kind, check) => checks.set(kind, check)

/** Whether what an open charge was for is there. It throws when nobody here can tell (it is asked again later, never guessed). */
export async function isThere({ by, what = null }) {
  if (what?.kind && !checks.has(what.kind)) throw new Error(`nobody here can tell whether a ${what.kind} is there`)
  if (what?.kind && await checks.get(what.kind)({ by, what })) return true
  // a presentation carries the name of every request it was made in, whatever that one was for
  return what?.kind !== 'presentation' && checks.has('presentation') ? checks.get('presentation')({ by, what }) : false
}

/** Where a charge is taken from: [store, key] of the person's own rows. */
export const rowsOf = ({ route, payerType, payerId, month, day }, keys = null) => (route === 'balance' ? [['wallets', `${payerType}:${payerId}`]]
  : [['counters', keys?.month || `user:${payerId}:${month}`], ['counters', keys?.day || `user:${payerId}:${day}`]])

/** What was left open: closed when its thing is there, else given back. there: a test's own isThere. → { back, kept, unknown } */
export async function giveBackOpen(io, now, { most = 200, there = isThere } = {}) {
  let back = 0, kept = 0, unknown = 0
  const known = new Map()
  for (const event of await io.openCharges(now - OPEN_MOST_MS, most)) {
    const { ref, open, route, costMicros, payerId } = event
    try {
      if (!known.has(open.by)) known.set(open.by, await there(open))
      // (its server may have stopped before the balance had its line for it in the ledger)
      if (known.get(open.by) && route === 'balance') await io.writeSpent(ref, `${event.payerType}:${payerId}`)
      if (known.get(open.by)) { await io.closeCharges([ref], rowsOf(event, open.keys)); kept += 1; continue }
      // (noted first: from here on it is finished as any refund, whatever happens)
      const marked = await io.takeEventBack(ref, now, { route, onlyOpen: true, ...(open.pro && { pro: true }), ...(open.keys && { keys: open.keys }) })
      if (!marked) continue
      back += 1
      console.warn('[meter] a charge whose server stopped before anything was made goes back', JSON.stringify({ person: payerId, ref, costMicros }))
      await finishRefund(io, marked, now)
    } catch (error) {
      unknown += 1
      console.error('[meter] an open charge could not be settled yet', JSON.stringify({ person: payerId, ref, costMicros }), error.message)
      await io.openLater(ref, now).catch(() => {})
    }
  }
  return { back, kept, unknown }
}
