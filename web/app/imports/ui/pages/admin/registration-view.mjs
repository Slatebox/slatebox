// Words and the removal call for Admin › Registration (self-hosted) and the registrations on
// Cloud Admin › Installs. Pure: the page hands in fetch.

export const METHOD_LABELS = Object.freeze({ local: 'Docker on the installing computer', ssh: 'Docker on a server over SSH', k8s: 'Kubernetes' })
export const SIZE_LABELS = Object.freeze({ small: 'Small', team: 'Team', large: 'Large', custom: 'Custom' })
export const REGISTRATIONS_PATH = '/api/v1/install-registrations'

/**
 * Remove the registration at Slatebox Cloud, from this browser, with the install's removal token.
 * → true when Slatebox Cloud no longer holds it (removed now, or gone already), false when it could
 * not be reached or refused (the installer finishes the removal at its next run).
 */
export async function removeAtCloud(view, { fetch, timeoutMs = 15000 }) {
  if (!view?.cloud || !view.installId || !view.removeToken) return false
  let origin
  try {
    const url = new URL(view.cloud)
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return false
    origin = url.origin
  } catch {
    return false
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetch(`${origin}${REGISTRATIONS_PATH}/${encodeURIComponent(view.installId)}`, {
      method: 'DELETE', headers: { authorization: `Bearer ${view.removeToken}` }, credentials: 'omit', ...(controller ? { signal: controller.signal } : {}),
    })
    return response.status === 204 || response.status === 404
  } catch {
    return false
  } finally {
    if (timer) clearTimeout(timer)
  }
}

// The anonymous install count's card on Admin › Registration (server/installs/telemetry-core.mjs).
export const TELEMETRY_WORDS = Object.freeze({
  title: 'Anonymous install count',
  on: 'On: once a week this server tells Slatebox it is still running',
  off: 'Off: this server sends no install count',
  detail: 'Once a week, Slatebox gets only: the Slatebox version, how it was started (npx, docker or compose), the operating system and processor type, a random id this server made for itself, and how many people have an account here as a range (1, 2-10, 11-50 or 51+). No email, host name, address or slate. Slatebox keeps no IP address and deletes each ping after 180 days.',
  locked: 'Off by this server\'s settings (SLATEBOX_TELEMETRY=0 or DO_NOT_TRACK=1 when it started). Remove that setting to turn it on here.',
  development: 'Off in a development run.',
})

/** The card's fine print line for a status from telemetry.status. */
export function telemetryNote(view) {
  if (view?.why === 'setting') return TELEMETRY_WORDS.locked
  if (view?.why === 'development') return TELEMETRY_WORDS.development
  const last = view?.lastActiveAt ? ` Last sent ${new Date(view.lastActiveAt).toISOString().slice(0, 10)}.` : ''
  return `${TELEMETRY_WORDS.detail}${last}`
}
