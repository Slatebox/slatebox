// Every first visit asks for the same code after start: the browser's import() of the enterprise
// chunk is a POST to /__meteor__/dynamic-import/fetch naming the modules it lacks (about 1.7 MB of
// JSON). No CDN caches a POST, so each visitor has the server build that answer again and gzip it:
// about 33 ms of the event loop per first visit (measured on test, 2026-12-03), the largest single
// cost of a first visit. The answer depends only on the build that runs and the request's body, so
// it is kept here, gzipped once, and the same request is answered from memory. A browser that takes brotli gets the
// answer at brotli's best quality once it is ready: made in the background, one at a time, after the first answer
// went out gzipped (first load, 2026-12-06: about a quarter smaller than gzip for these answers).
//
// A miss asks the server itself (fetchUpstream: a loopback request the handler lets through), so
// Meteor's own handler still makes every answer; only 200 answers of some size are kept, and at most
// maxBytes of them (least recently used go first). The process holds one build, so nothing goes
// stale: a deploy starts a new process with an empty cache.
import { createHash, randomBytes } from 'node:crypto'
import { brotliCompress as brotliCallback, constants as zlibConstants, gzip as gzipCallback } from 'node:zlib'
import { promisify } from 'node:util'

export const DYNAMIC_IMPORT_PATH = '/__meteor__/dynamic-import/fetch'
// Meteor's own request limit (dynamic-import request-limits.js MAX_REQUEST_BYTES).
export const MAX_REQUEST_BYTES = 1024 * 1024
const gzipAsync = promisify(gzipCallback)
const brotliAsyncCallback = promisify(brotliCallback)
const brotliBest = (buffer) => brotliAsyncCallback(buffer, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
  [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: buffer.length } })

/**
 * The cache key: the build answering, the request's own key parameter (server platforms), the build the page names (its
 * answer names it too, and a page takes no answer without it: packages/dynamic-import client.js ask), and the body.
 */
export function cacheKey({ arch, queryKey = '', build = '', body }) {
  return createHash('sha256').update(`${arch}\n${queryKey}\n${build}\n`).update(body).digest('hex')
}

/** Whether the client takes brotli (an Accept-Encoding of br without q=0). */
export function acceptsBrotli(header) {
  if (typeof header !== 'string') return false
  return header.split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';')
    if (name !== 'br') return false
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    return !q || Number(q.slice(2)) > 0
  })
}

/** Whether the client takes gzip (an Accept-Encoding of gzip without q=0). */
export function acceptsGzip(header) {
  if (typeof header !== 'string') return false
  return header.split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';')
    if (name !== 'gzip' && name !== '*') return false
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
    return !q || Number(q.slice(2)) > 0
  })
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let over = false
    req.on('data', (chunk) => {
      if (over) return
      size += chunk.length
      if (size > limit) { over = true; chunks.length = 0; return }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks)))
    req.on('error', reject)
    req.on('aborted', () => reject(new Error('aborted')))
  })
}

/**
 * deps:
 *   fetchUpstream({ body, arch, req, bypassHeader, bypassValue }) -> { status, headers, body: Buffer }
 *   archOf(req) -> the build that answers this request ('web.browser', ...)
 *   maxBytes: memory for kept answers (raw + gzip); minBytes: smaller answers are not kept
 *   gzip(buffer) -> Promise<Buffer>; brotli(buffer) -> Promise<Buffer> (null: never brotli); log
 * -> { handle(req, res, next), stats(), bypassHeader }
 */
export function createDynamicImportCache({ fetchUpstream, archOf, maxBytes = 48 * 1024 * 1024, minBytes = 32 * 1024, gzip = gzipAsync, brotli = brotliBest, log = console } = {}) {
  const bypassHeader = 'x-slatebox-dynamic-cache'
  const bypassValue = randomBytes(16).toString('hex')
  const entries = new Map() // key -> { raw, gz, bytes }, in least-recently-used order
  const inflight = new Map() // key -> Promise<answer>
  let bytes = 0
  const counts = { hits: 0, misses: 0, passed: 0, kept: 0, dropped: 0, errors: 0, brotli: 0 }
  // Brotli answers are made one at a time, after the gzip one is kept: quality 11 takes a second or two of a
  // worker thread for the largest answer, and never holds up the first visitor.
  let brotliQueue = Promise.resolve()
  const addBrotli = (key, entry) => {
    if (!brotli) return
    brotliQueue = brotliQueue.then(async () => {
      if (entries.get(key) !== entry) return // dropped meanwhile
      const br = await brotli(entry.raw)
      // never past maxBytes: a brotli answer that would not fit is not kept (the gzip one still is)
      if (!br || br.length >= entry.gz.length || entries.get(key) !== entry || bytes + br.length > maxBytes) return
      entry.br = br
      entry.bytes += br.length
      bytes += br.length
      counts.brotli += 1
    }).catch((error) => { log.warn?.('[dynamic-import-cache] brotli failed', error?.message) })
  }

  const remember = (key, entry) => {
    if (entry.bytes > maxBytes) return
    while (bytes + entry.bytes > maxBytes && entries.size) {
      const [oldest, old] = entries.entries().next().value
      entries.delete(oldest)
      bytes -= old.bytes
      counts.dropped += 1
    }
    entries.set(key, entry)
    bytes += entry.bytes
    counts.kept += 1
  }

  const lookup = (key) => {
    const entry = entries.get(key)
    if (!entry) return null
    entries.delete(key) // to the most recent end
    entries.set(key, entry)
    return entry
  }

  async function answer(key, body, req, arch) {
    const upstream = await fetchUpstream({ body, arch, req, bypassHeader, bypassValue })
    if (upstream.status !== 200 || upstream.body.length < minBytes) return { passthrough: upstream }
    const gz = await gzip(upstream.body)
    const entry = { raw: upstream.body, gz, bytes: upstream.body.length + gz.length, contentType: upstream.headers?.['content-type'] || 'application/json' }
    remember(key, entry)
    addBrotli(key, entry)
    return { entry }
  }

  function send(req, res, { entry, passthrough }) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Vary', 'Accept-Encoding')
    if (passthrough) {
      res.writeHead(passthrough.status, { 'Content-Type': passthrough.headers?.['content-type'] || 'application/json', 'Content-Length': passthrough.body.length })
      res.end(passthrough.body)
      return
    }
    const br = entry.br && acceptsBrotli(req.headers['accept-encoding'])
    const gz = !br && acceptsGzip(req.headers['accept-encoding'])
    const payload = br ? entry.br : gz ? entry.gz : entry.raw
    const encoding = br ? 'br' : gz ? 'gzip' : null
    res.writeHead(200, { 'Content-Type': entry.contentType, 'Content-Length': payload.length, ...(encoding ? { 'Content-Encoding': encoding } : {}) })
    res.end(payload)
  }

  async function handle(req, res, next) {
    const path = (req.url || '').split('?')[0]
    if (req.method !== 'POST' || !path.endsWith(DYNAMIC_IMPORT_PATH)) return next()
    // our own loopback (a miss being answered): Meteor's handler answers it
    if (req.headers[bypassHeader] === bypassValue) return next()
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) { counts.passed += 1; return next() }
    let body
    try {
      body = await readBody(req, MAX_REQUEST_BYTES)
    } catch {
      return undefined // the visitor went away
    }
    if (!body) {
      res.writeHead(413, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify('request too large'))
      return undefined
    }
    const arch = archOf(req)
    const asked = new URL(req.url, 'http://x').searchParams
    const key = cacheKey({ arch, queryKey: asked.get('key') || '', build: asked.get('build') || '', body })
    const kept = lookup(key)
    if (kept) {
      counts.hits += 1
      return send(req, res, { entry: kept })
    }
    counts.misses += 1
    let pending = inflight.get(key)
    if (!pending) {
      pending = answer(key, body, req, arch).finally(() => inflight.delete(key))
      inflight.set(key, pending)
    }
    try {
      send(req, res, await pending)
    } catch (error) {
      counts.errors += 1
      log.warn?.('[dynamic-import-cache] upstream failed', error?.message)
      if (!res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '2', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify('try again'))
      }
    }
    return undefined
  }

  return { handle, bypassHeader, stats: () => ({ ...counts, entries: entries.size, bytes }), brotliSettled: () => brotliQueue }
}
