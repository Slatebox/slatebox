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
