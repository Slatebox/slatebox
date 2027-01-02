// The clock of a call (asCall, actions/registry.mjs): one for the whole call, with one wait at its end.
import { AsyncLocalStorage } from 'node:async_hooks'

export const SAME_ANSWER_MS = 150

const calls = new AsyncLocalStorage()

/**
 * Ends at the next whole step of ms since began (performance.now()), never before: a timer counts whole milliseconds and can end
 * up to two early, so the time left is asked again when it ends.
 */
async function nextStep(began, ms) {
  const end = began + ms * Math.max(1, Math.ceil((performance.now() - began) / ms))
  for (let left = end - performance.now(); left > 0; left = end - performance.now())
    await new Promise((resolve) => { setTimeout(resolve, Math.ceil(left)) }) // eslint-disable-line no-await-in-loop
}

/**
 * Runs fn(call) as one call, with a clock of its own. call.waits: it ends on a whole step. whole: a request made of several calls
 * (exec/gate.mjs): theirs is its clock, and the one wait is at its end.
 */
export async function asCall(fn, ms = SAME_ANSWER_MS, { whole = false } = {}) {
  const began = performance.now(), call = { waits: false, whole }, around = calls.getStore()
  try {
    return await calls.run(call, () => fn(call))
  } finally {
    if (call.waits && around?.whole) around.waits = true
    else if (call.waits) await nextStep(began, ms)
  }
}

/**
 * Waits for the next whole step since began. In a call it waits for nothing itself: the call does, at its end.
 */
export async function sameTime(began, ms = SAME_ANSWER_MS) {
  const call = calls.getStore()
  if (!call) return nextStep(began, ms)
  call.waits = true
  return undefined
}
