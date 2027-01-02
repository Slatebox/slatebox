// What somebody asks the agent for and may stop (metering/left-asks.mjs): whatever works on it hears of the Stop here, and ends at its
// next step. A model is not waited for any longer, a script is ended, and the places the ask held are free at once, so the same words
// sent again begin at once. It belongs to the one ask alone: nobody else's, on the same slate or elsewhere, hears of it.
// What an ask began and what goes on once it was answered (a design being made) is no longer that ask's. Pure.
import { AsyncLocalStorage } from 'node:async_hooks'

const asks = new AsyncLocalStorage()

/** watch(stop) calls stop once the ask is stopped → how to end the watching; stopped() → the error a stopped ask ends with. */
export async function endsWhenStopped({ watch, stopped }, fn) {
  const ask = { controller: new AbortController(), stopped, over: false }
  const end = watch(() => { if (!ask.over) ask.controller.abort() })
  try { return await asks.run(ask, fn) } catch (error) { throw ask.controller.signal.aborted ? stopped() : error } finally {
    ask.over = true
    end()
  }
}
/** Aborted when the running ask is stopped, or null: nothing here can be stopped (any more). */
export const stopSignal = () => { const ask = asks.getStore(); return ask && !ask.over ? ask.controller.signal : null }
/** Whether what runs here belongs to an ask that was stopped. */
export const wasStopped = () => asks.getStore()?.controller.signal.aborted === true
/** Nothing more is done for an ask that was stopped. */
export function endIfStopped() { if (wasStopped()) throw asks.getStore().stopped() }
/** fn(), and no longer than until the running ask is stopped: whoever waits for it goes on then, whatever it is still at. */
export function untilStopped(fn) {
  const ask = asks.getStore(), signal = stopSignal()
  if (!signal) return fn()
  return new Promise((resolve, reject) => {
    whenStopped(() => reject(ask.stopped()))
    Promise.resolve().then(fn).then(resolve, reject)
  })
}
/** free() gives back what the running ask holds: called the moment it is stopped. → how to take that back (it is free already) */
export function whenStopped(give) {
  const signal = stopSignal()
  // (nobody waits for it: what it can't give back now ends by itself, at the latest when its time is up)
  const free = () => { try { Promise.resolve(give()).catch(() => {}) } catch { /* the same */ } }
  if (signal?.aborted) free()
  else signal?.addEventListener('abort', free, { once: true })
  return () => signal?.removeEventListener('abort', free)
}
