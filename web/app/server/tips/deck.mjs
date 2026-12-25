// A saved deck, including one created through an agent. No dependency on the mail scheduler
// in deployments or tests that load the presentation service alone.
import { liftedSteps } from '../../imports/api/common/presentation-lift.mjs'
let notify, lift
export function onDeckSaved(callback) { notify = callback }
export function deckSaved(owner, slate) { notify?.(owner, slate) }

export function onLiftSaved(callback) { lift = callback }
export function liftSaved(userId, shareId, before, after) {
  // Reordering an existing step, rotating the viewer or disabling 3D is not a new lift.
  if (!lift || !userId || !shareId || !Array.isArray(after)) return
  if (liftedSteps(after).length > liftedSteps(before).length) lift(userId, shareId)
}
