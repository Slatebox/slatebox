// A part's own fallback model (AI control: a binding's `fallback`, bindings.mjs): when req.js asks it, and how. Pure,
// so the rules are tested under node (scripts/ai-binding-fallback.test.mjs); req.js does the asking, once, or hedges a
// slow first call beside it (requested.hedgeAfterMs, presentation plans).

// A server route whose binding names a fallback model (resolve.mjs fallbackModelId, ai-settings-core serverRoute).
export const ownFallback = (route) => Boolean(route?.scope === 'server' && route.modelId && route.fallbackModelId && route.fallbackModelId !== route.modelId)

/**
 * The request a fallback model is asked with: the caller's, with its deadline moved to requested.fallbackDeadline
 * when the caller gives its fallback longer than its own model (presentation plans: 30 s alone, 60 s while a
 * fallback races; presentationRequest.mjs PLAN_RACING_LIMIT_MS), and its per-call time to match. Pure.
 */
export function forFallback(requested, now = Date.now()) {
  const later = requested?.fallbackDeadline
  if (!Number.isFinite(later) || (Number.isFinite(requested.deadline) && later <= requested.deadline)) return requested
  return { ...requested, deadline: later, timeoutMs: Math.max(1000, later - now) }
}

/**
 * How a provider error answer is classed for falling back (req.js): infra when the service itself failed (no status,
 * 5xx, 429, 408) or refused for its own billing (402: spend limit reached, out of credit; PROD 2026-12-06 Meta Muse
 * Ember "monthly_spend_limit_reached"), so a part without its own fallback model asks the default model once; any
 * other status is other. Retrying the SAME provider is decided apart (isRetryableProviderFailure; a 402 is not retried).
 */
export function providerFailureKind(status) {
  if (typeof status !== 'number') return 'infra'
  return status >= 500 || status === 429 || status === 408 || status === 402 ? 'infra' : 'other'
}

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

