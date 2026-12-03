// A part's own fallback model (AI control: a binding's `fallback`, bindings.mjs): when req.js asks it, and how. Pure,
// so the rules are tested under node (scripts/ai-binding-fallback.test.mjs); req.js does the asking, once, or hedges a
// slow first call beside it (requested.hedgeAfterMs, presentation plans).

// A server route whose binding names a fallback model (resolve.mjs fallbackModelId, ai-settings-core serverRoute).
export const ownFallback = (route) => Boolean(route?.scope === 'server' && route.modelId && route.fallbackModelId && route.fallbackModelId !== route.modelId)

/** The least time a caller with a deadline must still have for its fallback to be worth asking (ms). */
export const FALLBACK_MIN_MS = 8000

/**
 * Whether a failed first call may go to the part's fallback model: a service error or an answer it could not use,
 * at once; its own deadline only when the caller said how long it waits (requested.deadline) and enough of that is
 * left (requested.fallbackMinMs, else FALLBACK_MIN_MS). Never after a cancel, a turned-off part, a policy stop,
 * a configuration problem or a context too large for any model.
 */
export function fallbackFits(first, requested, now = Date.now()) {
  if (!first?.abort || first.cancelled || first.disabled) return false
  if (first.failure === 'stop' || first.failure === 'config' || first.failure === 'context') return false
  const usable = first.shape || first.failure === 'infra' || first.failure === 'other'
  if (!usable) return false
  const minMs = Number.isFinite(requested?.fallbackMinMs) ? requested.fallbackMinMs : FALLBACK_MIN_MS
  if (first.deadline) return Boolean(requested?.deadline) && requested.deadline - now >= minMs
  return !requested?.deadline || requested.deadline - now >= minMs
}

