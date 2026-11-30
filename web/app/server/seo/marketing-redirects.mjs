// Marketing addresses on the app's host. The app answers every unknown path with its page (200), and the page then
// says "This page isn't here", so search engines saw app.slatebox.com/plans and the like as soft 404s (Search
// Console, 2026-11-30). The app has no page at any of these addresses (web/app/imports/ui/SBRoutes.jsx and
// client/main.jsx route none of them), so on Slatebox Cloud each one is a 301 to the page on slatebox.com that
// answers it. Paths the app does serve (/integrations, /library, /workshops, /pro, /business, /signup, /recipes/...)
// are never listed here.
//
// A self-hosted server has no marketing site and names none: nothing is mounted there.
//
// MIT, runs without Meteor (scripts/marketing-redirects.test.mjs); server/apiHooks.js mounts it.

/** App path (no trailing slash) -> address on the marketing site, relative to its origin, or absolute. */
export const MARKETING_REDIRECTS = Object.freeze({
  '/plans': '/plans/',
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
  const key = path.length > 1 ? path.replace(/\/+$/, '') : path
  const target = Object.hasOwn(MARKETING_REDIRECTS, key) ? MARKETING_REDIRECTS[key] : null
  if (!target) return null
  const url = new URL(target, origin + '/')
  if (search && search.startsWith('?') && search.length > 1) url.search = search
  return url.href
}

// settings() is read on each request.
export function mountMarketingRedirects(app, { settings }) {
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const raw = req.originalUrl || req.url || ''
    const at = raw.indexOf('?')
    const location = marketingRedirect(req.path, at === -1 ? '' : raw.slice(at), settings() || {})
    if (!location) return next()
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.redirect(301, location)
  })
}
