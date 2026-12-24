// Serving the build's precompressed bundles (scripts/precompress-static.mjs writes <file>.br at brotli quality 11).
// A raw handler, so it runs before Meteor's on-the-fly compression (quality 4) and its static files. Everything it
// does not answer (no brotli in Accept-Encoding, not a hashed bundle, no .br beside it) falls through to Meteor as before.

const HASHED = /^\/[0-9a-f]{40}\.(js|css)$/
// Public files named by their content: 3D's worker and mesh kernel (scripts/solid-files.mjs).
const NAMED = /^\/solid\/[a-z]+\.[0-9a-f]{10}\.(js|wasm)$/
const TYPES = { js: 'application/javascript; charset=UTF-8', css: 'text/css; charset=UTF-8', wasm: 'application/wasm' }

/** Whether an Accept-Encoding header takes brotli ("br", "gzip, br", not "br;q=0"). */
export function acceptsBrotli(header) {
  if (typeof header !== 'string') return false
  return header.split(',').some((part) => {
    const [name, ...params] = part.trim().split(';').map((s) => s.trim())
    if (name.toLowerCase() !== 'br') return false
    const q = params.find((p) => /^q=/i.test(p))
    return !q || Number(q.slice(2)) > 0
  })
}

/**
 * The raw handler. `lookup(req, pathname)`: Meteor's static file info for the request ({ absolutePath, cacheable, hash,
 * type, sourceMapUrl }) or null; `statBr(path)`: the size of a file, or null when it is not there; `open(path)`: a
 * read stream. A .br that is not there is remembered, so a build without them costs one stat per file.
 */
export function precompressedHandler({ lookup, statBr, open }) {
  const sizes = new Map()
  return function servePrecompressed(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const pathname = String(req.url || '').split('?')[0]
    const named = NAMED.exec(pathname)?.[1]
    const kind = named || HASHED.exec(pathname)?.[1]
    if (!kind || !acceptsBrotli(req.headers?.['accept-encoding'])) return next()
    let info
    try { info = lookup(req, pathname) } catch { info = null }
    if (!info || !info.absolutePath || (named ? info.type !== 'asset' : !info.cacheable || (info.type && info.type !== kind))) return next()
    const brPath = info.absolutePath + '.br'
    if (!sizes.has(brPath)) sizes.set(brPath, statBr(brPath))
    const size = sizes.get(brPath)
    if (!size) return next()
    const etag = `"${info.hash || pathname.slice(1).replace(/\W/g, '-').slice(0, 40)}-br"`
    res.setHeader('Vary', 'Accept-Encoding')
    res.setHeader('Cache-Control', named ? 'public, max-age=31536000, immutable' : 'public, max-age=31536000')
    res.setHeader('ETag', etag)
    if (req.headers?.['if-none-match'] === etag) {
      res.statusCode = 304
      return res.end()
    }
    res.setHeader('Content-Type', TYPES[kind])
    res.setHeader('Content-Encoding', 'br')
    res.setHeader('Content-Length', String(size))
    if (info.sourceMapUrl) res.setHeader('X-SourceMap', info.sourceMapUrl)
    res.statusCode = 200
    if (req.method === 'HEAD') return res.end()
    const stream = open(brPath)
    stream.on('error', () => {
      // The file went away under us (it never should in an image): forget it and let Meteor answer.
      sizes.set(brPath, null)
      if (!res.headersSent) {
        for (const h of ['Content-Encoding', 'Content-Length', 'Content-Type', 'ETag']) res.removeHeader(h)
        next()
      } else res.destroy()
    })
    stream.pipe(res)
  }
}
