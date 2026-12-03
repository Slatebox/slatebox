// Our own deadline on a model call (req.js: the request's timeout, or what is left of the caller's deadline) stopping it
// says the call took too long. It never says the provider "could not be reached": that sent people chasing a provider
// that was answering, only slower than we waited (2026-12-03, presentation plans at 17 s).
/** "<label> took too long (deadline <ms> ms)": the log line and the telemetry error for a call our deadline stopped. */
export function aiDeadlineMessage(label, deadlineMs) {
  const ms = Math.max(0, Math.round(Number(deadlineMs) || 0))
  return `${String(label || 'The model').trim() || 'The model'} took too long (deadline ${ms} ms)`
}
