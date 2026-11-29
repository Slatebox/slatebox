// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Opting out from outside the session's own socket (enterprise/live/optout.mjs):
//   the page    GET and POST /live/optout/<id> (api.addRoute): no account. It shows the session's
//               speaker labels as buttons and nothing else: never the slate, its name, who started
//               the agent or anything said. A short random id names it; requests are limited by
//               address and by page. The choice is written to the roster; the session reads it
//               within seconds and drops that speaker from that moment.
//   live.optOut the Listening bar's or Zoom panel's "Stop hearing" for a speaker, by the person who
//               started the session, from any server (the same roster).
// Pure apart from the injected roster, sessions and clock.
import { OPTOUT_LIMITS, createRateLimit, isPublicSessionId, optOutPage, pickedSpeaker } from '../../live/optout.mjs'
import { OPTOUT_WORDS, UPDATE_WORDS } from '../../common/live/words.mjs'
import { speakerLabel } from '../../common/live/protocol.mjs'

export const OPTOUT_ROUTE = '/live/optout/:id'
export const OPTOUT_BODY_BYTES = 4 * 1024

// what every answer of the page carries: no caching, no framing, no referrer, no scripts, not indexed
export const PAGE_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
})

// Who is asking, for the rate limit: the socket's peer, or behind the operator's proxies
// (HTTP_FORWARDED_COUNT, as the app's other routes count visitors: actions/http.mjs clientAddress) the
// X-Forwarded-For entry that many hops from the right. Entries further left were written by the
// caller and are never trusted.
export function addressOf(req, forwardedCount = 0) {
  const peer = req.socket?.remoteAddress
  const header = req.headers?.['x-forwarded-for']
  const hops = forwardedCount > 0 && typeof header === 'string' ? header.split(',').map((hop) => hop.trim()).filter(Boolean) : []
  const address = forwardedCount > 0 && hops.length >= forwardedCount ? hops[hops.length - forwardedCount] : peer
  return String(address || 'unknown').slice(0, 64)
}

function readBody(req, limit = OPTOUT_BODY_BYTES) {
  // a body a parser already read (express.urlencoded or json mounted before)
  if (req.body !== undefined && req.body !== null && (typeof req.body === 'string' || typeof req.body === 'object')) {
    if (typeof req.body === 'string') return Promise.resolve(req.body)
    if (req.body instanceof Uint8Array) return Promise.resolve(new TextDecoder().decode(req.body))
    return Promise.resolve(JSON.stringify(req.body))
  }
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }))
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * The page's two handlers. deps: { roster() → store.mjs createRoster (null before Live started),
 * now?, limits?, forwardedCount? (the proxies in front of the app) } → [{ method, path, handler }] for api.addRoute.
 */
export function optOutRoutes({ roster, now = Date.now, limits = OPTOUT_LIMITS, forwardedCount = 0 } = {}) {
  const byAddress = createRateLimit({ limit: limits.perAddress, windowMs: limits.windowMs, now })
  const byPage = createRateLimit({ limit: limits.perSession, windowMs: limits.windowMs, now })
  const send = (res, status, html) => {
    res.statusCode = status
    for (const [name, value] of Object.entries(PAGE_HEADERS)) res.setHeader(name, value)
    res.end(html)
  }
  const page = (fields) => optOutPage({ ...fields, words: OPTOUT_WORDS })
  // the same answer for an id that is malformed, unknown or ended: nothing tells them apart
  const gone = (res) => send(res, 404, page({ state: 'gone' }))
  async function handle(req, res, method) {
    const id = String(req.params?.id || '')
    if (!byAddress.take(addressOf(req, forwardedCount)) || (isPublicSessionId(id) && !byPage.take(id))) {
      res.setHeader('Retry-After', String(Math.ceil(limits.windowMs / 1000)))
      return send(res, 429, page({ state: 'limited' }))
    }
    const store = roster()
    if (!store) {
      res.setHeader('Retry-After', '10')
      return send(res, 503, page({ state: 'gone' }))
    }
    if (!isPublicSessionId(id)) return gone(res)
    const here = await store.page(id)
    if (!here || !here.open) return gone(res)
    if (method === 'GET') return send(res, 200, page({ state: 'pick', labels: here.labels, out: here.out }))
    let raw
    try {
      raw = await readBody(req)
    } catch (error) {
      return send(res, error?.status === 413 ? 413 : 400, page({ state: 'pick', labels: here.labels, out: here.out }))
    }
    const picked = speakerLabel(pickedSpeaker(raw, req.headers?.['content-type'] || '') ?? '')
    if (!picked || !here.labels.includes(picked)) return send(res, 400, page({ state: 'pick', labels: here.labels, out: here.out }))
    const done = await store.optOut(id, picked)
    if (done === 'gone') return gone(res)
    const after = (await store.page(id)) || here
    return send(res, 200, page({ state: 'done', labels: after.labels, out: after.out, picked }))
  }
  const handler = (method) => async (req, res) => {
    try {
      await handle(req, res, method)
    } catch (error) {
      console.warn('[live] the opt-out page failed', error?.message)
      if (!res.headersSent) send(res, 500, page({ state: 'gone' }))
    }
  }
  return [
    { method: 'GET', path: OPTOUT_ROUTE, handler: handler('GET') },
    { method: 'POST', path: OPTOUT_ROUTE, handler: handler('POST') },
  ]
}

/**
 * live.optOut's service: the person who started the session stops the agent hearing a speaker it
 * heard. deps: { sessions: { get(id) }, roster: { forSession(sessionId) → id | null, optOut(id, label) } }
 * → optOut({ sessionId, userId, speaker }) → { ok, code?, message }
 */
export function createLiveOptOut({ sessions, roster }) {
  return async function optOut({ sessionId, userId, speaker }) {
    const row = await sessions.get(sessionId)
    if (!row || row.userId !== userId) return { ok: false, code: 'not_found', message: UPDATE_WORDS.notYours }
    const label = speakerLabel(speaker ?? '')
    const id = await roster.forSession(sessionId)
    if (!label || !id) return { ok: false, code: 'unknown_speaker', message: OPTOUT_WORDS.nobody }
    const done = await roster.optOut(id, label)
    if (done === 'gone') return { ok: false, code: 'ended', message: OPTOUT_WORDS.gone }
    if (done === 'unknown') return { ok: false, code: 'unknown_speaker', message: OPTOUT_WORDS.nobody }
    return { ok: true, message: OPTOUT_WORDS.done(label) }
  }
}
