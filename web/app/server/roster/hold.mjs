// Work under a roster's claim (service.mjs oneAtATime) writes only while the claim is still its own. A claim runs out when
// nothing renews it: the work hung, or its server stood still. The next one may have changed anything by then, so what wakes
// up late stops at its next write instead of going on from what it read before. Whatever runs outside a claim is not asked.
import { AsyncLocalStorage } from 'node:async_hooks'

const WRITES = new Set(['insertOne', 'insertMany', 'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'bulkWrite', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete'])
// what the service asks of the server that changes nothing, and its log
const ASKS = new Set(['newId', 'now', 'log', 'origin', 'isServerAdmin', 'sendsMail', 'seal', 'open'])
/** Stops this long before the claim runs out: a write on its way still arrives in time. */
const MARGIN_MS = 5000

/** lost(): throws what the work ends with. */
export function createHold({ lost }) {
  const work = new AsyncLocalStorage()
  const check = () => { if (work.getStore()?.isLost()) lost() }

  /**
   * Runs fn as the work of a claim that lasts until `until` (ms). → { renewed(until), taken(), run(fn) }
   * renewed: it lasts until then now; taken: somebody else has it.
   */
  function begin(until) {
    let ended = false
    let ends = until
    const hold = { isLost: () => !ended && Date.now() >= ends - MARGIN_MS }
    return {
      renewed(next) { ends = next },
      taken() { ends = 0 },
      run: (fn) => work.run(hold, async () => { try { return await fn() } finally { ended = true } }),
    }
  }

  const known = new WeakMap()
  /** A collection whose writes ask first. */
  function guarded(collection) {
    if (!known.has(collection)) {
      known.set(collection, new Proxy(collection, {
        get(target, name) {
          const value = target[name]
          if (typeof value !== 'function') return value
          return WRITES.has(name) ? async (...args) => { check(); return target[name](...args) } : (...args) => target[name](...args)
        },
      }))
    }
    return known.get(collection)
  }
  const isCollection = (value) => Boolean(value) && typeof value === 'object' && typeof value.updateOne === 'function'

  return {
    begin,
    /** The stores of the service: every collection in it, by name too, asks before a write. */
    stores: (stores) => new Proxy(stores, {
      get(target, name) {
        const value = target[name]
        if (name === 'collection' && typeof value === 'function') return (...args) => guarded(value(...args))
        return isCollection(value) ? guarded(value) : value
      },
    }),
    /** What the service asks of the server: everything that may change something asks first. */
    io: (io) => new Proxy(io, {
      get(target, name) {
        const value = target[name]
        return typeof value !== 'function' || ASKS.has(name) ? value : (...args) => { check(); return target[name](...args) }
      },
    }),
  }
}
