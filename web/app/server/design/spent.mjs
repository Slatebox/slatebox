// What the model calls of one person cost Slatebox, added up from their audit rows (methods/ai/req.js). Pure.

/** Who may ask: a made-up person of a run on a site made for trying things. No mail reaches .invalid, so nobody has such an address. */
export const triesThings = (user) => /@[a-z0-9.-]+\.invalid$/i.test(user?.emails?.[0]?.address ?? '')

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
