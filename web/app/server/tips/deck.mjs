// A saved deck, including one created through an agent. No dependency on the mail scheduler
// in deployments or tests that load the presentation service alone.
let notify
export function onDeckSaved(callback) { notify = callback }
export function deckSaved(owner, slate) { notify?.(owner, slate) }
