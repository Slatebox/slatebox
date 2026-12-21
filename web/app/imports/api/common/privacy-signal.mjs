// Whether a browser asks not to be tracked. On its own, so what only asks this need not load the funnel's rules
// (growth.mjs re-exports both).
/** Whether the browser asks not to be tracked (Do Not Track or Global Privacy Control). */
export function privacySignal(nav = globalThis.navigator, win = globalThis.window) {
  try {
    if (nav?.globalPrivacyControl === true) return true
    const dnt = nav?.doNotTrack ?? win?.doNotTrack ?? nav?.msDoNotTrack
    return dnt === '1' || dnt === 'yes' || dnt === 1
  } catch {
    return false
  }
}

/**
 * The same signal from request headers (DNT: 1, Sec-GPC: 1). Over DDP the server sees DNT only (SockJS
 * passes a fixed list of headers, without Sec-GPC): the browser's own check (privacySignal) is what
 * honors Global Privacy Control.
 */
export function privacySignalFromHeaders(headers) {
  if (!headers || typeof headers !== 'object') return false
  return String(headers.dnt ?? '').trim() === '1' || String(headers['sec-gpc'] ?? '').trim() === '1'
}
