// The Noun Project's HTTP side for icon search (search_icons, shapes.searchIcons, the shape pane):
// the signed API request (OAuth 1.0a, HMAC-SHA1, as its API asks) and the SVG fetch, each with a
// timeout. Meteor-free so node:test drives it against a stand-in server; server/shapes/meteor.js
// builds it from settings.nounProject (key, secret; apiOrigin only to point it at another address).
// No key or secret: `configured` is false and createIconSearch answers icons_not_set_up.
export const NOUN_API_ORIGIN = 'https://api.thenounproject.com'
export const ICON_TIMEOUT_MS = 8000
export const ICON_SVG_MAX_CHARS = 400000

const failure = (message, status) => Object.assign(new Error(message), { status })

/**
 * { key, secret, apiOrigin?, OAuth (the `oauth` package), timeoutMs?, fetch? }
 * → { configured, apiOrigin, requestJson(url), fetchText(url) }
 */
export function createNounProjectHttp({ key, secret, apiOrigin, OAuth, timeoutMs = ICON_TIMEOUT_MS, fetch = globalThis.fetch } = {}) {
  const origin = apiOrigin || NOUN_API_ORIGIN
  const oauth = key && secret ? new OAuth.OAuth(origin, origin, key, secret, '1.0', null, 'HMAC-SHA1') : null
  return {
    configured: Boolean(oauth),
    apiOrigin: origin,
    requestJson: (url) => new Promise((resolve, reject) => {
      if (!oauth) {
        reject(failure('icon search is not set up', 503))
        return
      }
      const timer = setTimeout(() => reject(failure('timeout', 504)), timeoutMs)
      oauth.get(url, null, null, (error, data) => {
        clearTimeout(timer)
        if (error) {
          reject(failure('noun project request failed', error.statusCode || 502))
          return
        }
        try { resolve(JSON.parse(data)) } catch { reject(failure('unreadable answer', 502)) }
      })
    }),
    fetchText: async (url) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' })
      if (!response.ok) throw new Error(`icon ${response.status}`)
      const text = await response.text()
      return text.length > ICON_SVG_MAX_CHARS ? null : text
    },
  }
}
