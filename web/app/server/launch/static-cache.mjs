// How long the CDN and browsers keep the app's unhashed public files (web/app/public). Meteor serves
// them with "public, max-age=0", so every first visit sends the CDN back to the server for fonts.css,
// the font files, the logo and the canvas pictures (cf-cache-status REVALIDATED, measured on test
// 2026-12-03). These files change only with a release, and an hour's wait for a changed picture or
// stylesheet is fine; font files change even less, so they keep a week.
//
// Only answers that are the file itself get the longer life: a 200 that is not the app's page (a
// path under these folders that is no file falls through to the page, which must stay uncached).
// The service worker (sw.js), the manifest and everything else keep Meteor's own headers.
//
// The fonts stylesheet the page links (/fonts/fonts.<10 hex>.css, scripts/fonts-css-hash.mjs) is named by its
// content, so it is kept a year, immutable: it blocks every first paint, and a changed one is a new name. So are the
// files /draw runs before the app (/draw-link/<name>.<10 hex>.js, scripts/draw-page.mjs), and 3D's worker and kernel
// (/solid/<name>.<10 hex>.js or .wasm, scripts/solid-files.mjs).

const FOLDERS = ['/fonts/', '/brand/', '/images/', '/integration-logos/', '/library/', '/voice/', '/draw-link/', '/solid/']
const FONT = /\.(woff2?|ttf|otf)$/i
const ASSET = /\.(woff2?|ttf|otf|css|svg|png|jpe?g|gif|webp|avif|ico|json|mp3|wav|ogg)$/i

export const FONT_CACHE = 'public, max-age=604800, stale-while-revalidate=86400'
export const ASSET_CACHE = 'public, max-age=3600, stale-while-revalidate=86400'
export const HASHED_CACHE = 'public, max-age=31536000, immutable'
const HASHED = /^\/(fonts\/fonts\.[0-9a-f]{10}\.css|draw-link\/(page|layout|code)\.[0-9a-f]{10}\.js|solid\/(worker\.[0-9a-f]{10}\.js|manifold\.[0-9a-f]{10}\.wasm))$/
// An item's share picture is made by the server under a folder of these, and says itself how long it may be kept (learn/course-og.mjs).
const MADE = /^\/library\/[^/]+\/og\.png$/i

/** The Cache-Control for a public file at pathname, or null when Meteor's own header stays. */
export function publicFileCacheControl(pathname) {
  if (typeof pathname !== 'string') return null
  if (!FOLDERS.some((folder) => pathname.startsWith(folder))) return null
  if (MADE.test(pathname)) return null
  if (HASHED.test(pathname)) return HASHED_CACHE
  if (!ASSET.test(pathname)) return null
  return FONT.test(pathname) ? FONT_CACHE : ASSET_CACHE
}

/**
 * A raw handler: for GET/HEAD of a public file, sets the longer Cache-Control at the moment the
 * headers go out, only for a 200 (or a 304 revalidation) that is not HTML (the page a missing file
 * falls through to).
 */
export function staticCacheHandler(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  const pathname = (req.url || '').split('?')[0]
  const value = publicFileCacheControl(pathname)
  if (!value) return next()
  const writeHead = res.writeHead
  res.writeHead = function patchedWriteHead(statusCode, ...rest) {
    const type = String(res.getHeader('content-type') || headerIn(rest, 'content-type') || '')
    if ((statusCode === 200 || statusCode === 304) && !/text\/html/i.test(type)) {
      res.setHeader('Cache-Control', value)
      // a browser reads a font for another origin only when it is allowed: the payment fields' frame, an exported file
      if (FONT.test(pathname)) res.setHeader('Access-Control-Allow-Origin', '*')
    }
    return writeHead.call(this, statusCode, ...rest)
  }
  return next()
}

function headerIn(rest, name) {
  const headers = rest.find((arg) => arg && typeof arg === 'object')
  if (!headers) return null
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name)
  return key ? headers[key] : null
}
