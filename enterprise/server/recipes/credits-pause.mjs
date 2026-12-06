// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe whose person is out of agent credits (owner, 2026-12-05). Its run is refused by the meter
// before the agent is asked (web/app/server/metering: no allowance left, Pro credits used up, no
// balance, a past-due Pro, the staff safety cap): trying again on every push or schedule only fails
// again, so the first such failure pauses the recipe (pausedReason 'credits', runner.mjs) with one
// notification, and it resumes on its own once its person can run the agent again (next month or
// day, a top-up, Pro, their own key), or when the person presses Resume.
//   isOutOfCredits(error)  the meter's refusal codes that mean "no credits", on a Meteor.Error (error.error)
//   createCreditsResume({ store, clock, canRun, nextDueFor, audit, emit, limit }) → { sweep() }
//     canRun(instance) → true when its person may start the agent now (meteor.js: the meter's own precheck)

import { heldToPending } from './queue.mjs'

export const CREDITS_REASON = 'credits'

// One notification a day at most for a recipe paused for credits: a sweep that resumes it, a run refused again and a
// new pause would otherwise notify every 10 minutes (runner.mjs stopInstance claims creditsToldAt).
export const CREDITS_NOTICE_MS = 24 * 3600_000

// The meter's refusal codes (web/app/server/metering/policy.mjs, staff.mjs) that a run cannot get past
// by trying again soon: the money for the agent is not there.
export const OUT_OF_CREDITS_CODES = Object.freeze(['ai-month', 'ai-today', 'ai-paused', 'pro', 'pro-past-due', 'balance', 'staff-cap'])

/** Whether a run's error is the meter refusing the agent for want of credits. */
export function isOutOfCredits(error) {
  const code = typeof error?.error === 'string' ? error.error : null
  return Boolean(code) && OUT_OF_CREDITS_CODES.includes(code)
}

export const CREDITS_WORDS = Object.freeze({
  // on the recipe (its card, recipes.get stateText, the status slate)
  paused: 'Paused: out of agent credits. Add your own key or top up.',
  // what happens to its triggers meanwhile (queue.trigger keeps vendor events; schedules and slate saves are skipped)
  meanwhile: 'Pushes and other events from its integration wait and run once when it starts again; scheduled runs and slate saves meanwhile are skipped.',
  // the events kept so far (heldEvents)
  waiting: (n) => `${n} ${n === 1 ? 'event waits' : 'events wait'} to run once when it starts again.`,
  // the one notification to the person it runs for
  notice: (name) => `${name} is paused: you are out of agent credits. Add your own key or top up, and it starts again on its own. Pushes meanwhile wait and run once then; scheduled runs meanwhile are skipped.`,
})

/**
 * The sweep that resumes recipes paused for credits once their person can run the agent again.
 * deps: store (store.mjs: instances), clock, canRun(instance) → boolean (read once per person per sweep),
 *       nextDueFor(triggers, from), audit({ action, instance, details }), emit(event), limit
 * → { sweep() → number resumed }
 */
export function createCreditsResume({ store, clock = Date.now, canRun, nextDueFor = () => null, audit = async () => {}, emit = async () => {}, limit = 200 }) {
  async function sweep() {
    const paused = await store.instances.find({ state: 'paused', pausedReason: CREDITS_REASON }, { limit }).toArray()
    const asked = new Map()
    let resumed = 0
    for (const instance of paused) {
      // one meter read per person and feature in a sweep
      const key = `${instance.ownerId}:${instance.recipeId}`
      if (!asked.has(key)) asked.set(key, await Promise.resolve(canRun(instance)).then(Boolean, () => false))
      if (!asked.get(key)) continue
      const now = clock()
      // what it kept while paused (pushes and other vendor events, queue.trigger) runs once, now (heldToPending)
      const set = { state: 'active', pausedBy: null, pausedReason: null, failures: 0, nextDueAt: nextDueFor(instance.triggers, now), ...heldToPending(instance, now), updated: new Date(now) }
      // only a recipe still paused for credits (a person's pause or another reason since is theirs to keep)
      const moved = await store.instances.updateOne({ _id: instance._id, state: 'paused', pausedReason: CREDITS_REASON }, { $set: set, $inc: { rev: 1 } })
      if (!moved.modifiedCount) continue
      resumed += 1
      await audit({ action: 'recipe.resumed', instance, details: { instanceId: instance._id, reason: CREDITS_REASON } }).catch(() => {})
      await Promise.resolve(emit({ type: 'recipe.resumed', instance, data: { by: null, reason: CREDITS_REASON } })).catch(() => {})
    }
    return resumed
  }
  return { sweep }
}
