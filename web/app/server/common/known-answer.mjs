// An answer that is known, or none. The doors take a read that fails for a no (roster/staff-reach.mjs, recipes-hooks.mjs):
// nothing opens on it. Something that is open already asks again instead (link-protection/live-recheck.mjs), so there the
// failure itself is what it is told. onlyKnown(ask) is how it asks: within it, notKnown throws what a door answers no to.
// Pure Node, no Meteor.
import { AsyncLocalStorage } from 'node:async_hooks'

const asking = new AsyncLocalStorage()

/** Runs ask; a read that fails in it is a failure, never a no. */
export const onlyKnown = (ask) => asking.run(true, ask)
/** Whether this runs within onlyKnown. */
export const isOnlyKnown = () => asking.getStore() === true
/** What a read that failed answers: otherwise, or, within onlyKnown, its failure. */
export function notKnown(error, otherwise) {
  if (isOnlyKnown()) throw error
  return otherwise
}
