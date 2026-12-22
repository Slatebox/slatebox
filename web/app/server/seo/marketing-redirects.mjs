// Marketing addresses on the app's host. The app answers every unknown path with its page (200), and the page then
// says "This page isn't here", so search engines saw app.slatebox.com/plans and the like as soft 404s (Search
// Console, 2026-11-30). The app has no page at any of these addresses (web/app/imports/ui/SBRoutes.jsx and
// client/main.jsx route none of them), so on Slatebox Cloud each one is a 301 to the page on slatebox.com that
// answers it. Paths the app does serve (/integrations, /library, /workshops, /pro, /business, /signup, /recipes/...)
// are never listed here.
//
// /plans is the exception (2026-11-30): the engine's app end-to-end specs open app.slatebox.com/plans as a plain app
// page (it loads Meteor and needs no slate) before cleaning up, so it is not redirected. It serves the app's page as
// before, but tells search engines it is not a page of its own: X-Robots-Tag: noindex and a canonical Link header to
// https://slatebox.com/plans/ (server/startup.js adds the same as tags in the page's head).
//
// A self-hosted server has no marketing site and names none: nothing is mounted there.
//
// MIT, runs without Meteor (scripts/marketing-redirects.test.mjs); server/apiHooks.js mounts it.

import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

/** App path (no trailing slash) -> address on the marketing site, relative to its origin, or absolute. */
export const MARKETING_REDIRECTS = Object.freeze({
  '/pricing': '/plans/',
  '/features': '/product/',
  '/product': '/product/',
  '/about': '/about/',
  '/enterprise': '/enterprise/',
  '/open-source': '/open-source/',
  '/self-host': '/open-source/',
  '/privacy': '/privacy/',
  '/terms': '/terms/',
  '/contact': '/contact/',
  '/support': '/support/',
  '/gallery': '/gallery/',
  '/compare': '/compare/',
  '/education': '/education/',
  '/developers': '/developers/',
  '/changelog': '/changelog/',
  '/how-to': '/how-to/',
  '/use-cases': '/recipes/',
  '/recipes': '/recipes/',
  '/blog': 'https://blog.slatebox.com/',
  '/docs': 'https://docs.slatebox.com/',
})

/** App paths (no trailing slash) the app keeps serving, marked noindex with the marketing page as canonical. */
export const NOINDEX_CANONICAL = Object.freeze({
  '/plans': '/plans/',
})

/** The marketing origin for this server, or null when it has none (self-hosted). */
export function marketingOrigin(settings) {
  if (settings?.public?.env === 'selfhost') return null
  const origin = settings?.public?.marketingOrigin || 'https://slatebox.com'
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

/** Where a request for this path (and query string) goes, or null when it is not a marketing address. */
export function marketingRedirect(path, search, settings) {
  const origin = marketingOrigin(settings)
  if (!origin || typeof path !== 'string') return null
  const key = path.length > 1 ? withoutTrailingSlashes(path) : path
  const target = Object.hasOwn(MARKETING_REDIRECTS, key) ? MARKETING_REDIRECTS[key] : null
  if (!target) return null
  const url = new URL(target, origin + '/')
  if (search && search.startsWith('?') && search.length > 1) url.search = search
  return url.href
}

/** The canonical marketing address for an app path the app keeps serving, or null. */
export function marketingCanonical(path, settings) {
  const origin = marketingOrigin(settings)
  if (!origin || typeof path !== 'string') return null
  const key = path.length > 1 ? withoutTrailingSlashes(path) : path
  return Object.hasOwn(NOINDEX_CANONICAL, key) ? new URL(NOINDEX_CANONICAL[key], origin + '/').href : null
}

/** The tags server/startup.js puts in the head of such a page, or ''. */
export function marketingCanonicalHead(path, settings) {
  const canonical = marketingCanonical(path, settings)
  return canonical ? `<meta name="robots" content="noindex"><link rel="canonical" href="${canonical}">` : ''
}

// settings() is read on each request.
export function mountMarketingRedirects(app, { settings }) {
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const canonical = marketingCanonical(req.path, settings() || {})
    if (canonical) {
      res.setHeader('X-Robots-Tag', 'noindex')
      res.setHeader('Link', `<${canonical}>; rel="canonical"`)
      return next()
    }
    const raw = req.originalUrl || req.url || ''
    const at = raw.indexOf('?')
    const location = marketingRedirect(req.path, at === -1 ? '' : raw.slice(at), settings() || {})
    if (!location) return next()
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.redirect(301, location)
  })
}
