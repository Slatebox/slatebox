// What the model calls of one person cost Slatebox, added up from their audit rows (methods/ai/req.js). Pure.

import { isProbe } from '../metering/probe.mjs'

/**
 * Who may ask: a made-up person of a run on a site made for trying things, by an address on probe.invalid, where no mail
 * can go. Never a guest: their address ends in .invalid too, and they are real people. Anybody can sign up with such an
 * address, so it opens nothing that costs much by itself (door.mjs asks for a key as well).
 */
export const triesThings = (user) => isProbe(user, true)

/**
 * rows: the audit rows of their calls; costOf: metering/prices.mjs aiCostMicros. → { micros, calls, unread, byFeature }.
 * unread: calls with no count of tokens (stopped, or failed before an answer), which may have cost something.
 */
export function spentOf(rows, costOf) {
  const out = { micros: 0, calls: 0, unread: 0, byFeature: {} }
  for (const { engine, model, usage, connection = null, provider = null, feature } of rows) {
    out.calls += 1
    if (!usage || !(usage.inputTokens || usage.outputTokens)) { out.unread += 1; continue }
    const { costMicros } = costOf({ model: engine ?? model, usage, connection, provider })
    out.micros += costMicros
    const name = feature || 'other'
    out.byFeature[name] = (out.byFeature[name] ?? 0) + costMicros
  }
  return out
}
