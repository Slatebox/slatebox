// Slatebox Cloud's feedback intake: POST /api/v1/feedback-intake, the one route a self-hosted server
// calls when a person there sends feedback to Slatebox (relay.mjs). No cookies and no sign-in; it is
// limited by size, by address and by install (core.mjs intake). Only servers call it: it takes
// application/json alone (a web page could only post that after a CORS preflight, which it never gets:
// there are no CORS headers here). Off Slatebox Cloud it is the API's unknown route.
//
//   → 201 { ok: true, id }
//     400 { ok: false, error: 'invalid', fields }   413 { ok: false, error: 'too_large' }
//     415 { ok: false, error: 'json_only' }
//     429 { ok: false, error: 'rate_limited', retryAfter }   404 unknown_route   503 unavailable
import { requestAddress } from '../metering/client-address.mjs'
import { INTAKE_PATH, LIMITS } from '../../imports/api/common/feedback.mjs'
import { RegistrationError, readBody } from '../installs/registrations-core.mjs'

// The most of a too-large body read (and dropped) before answering 413.
const DRAIN_MAX = 8 * 1024 * 1024
const json = (res, status, body) => {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}
const isJson = (req) => /^application\/json\s*(?:;|$)/i.test(String(req.headers?.['content-type'] || '').trim())

/**
 * The routes, for Express: [{ method, path, handler(req, res) }].
 * gate(): whether this is Slatebox Cloud. address(req): the caller's real address; proxy(address):
 * whether that address stands for many people (a Cloudflare edge, the cluster's own).
 */
export function intakeRoutes({ gate, service, address = requestAddress, proxy = () => false, log = () => {} }) {
  const post = async (req, res) => {
    if (!gate()) return json(res, 404, { ok: false, error: 'unknown_route' })
    if (!isJson(req)) {
      res.setHeader('Connection', 'close')
      json(res, 415, { ok: false, error: 'json_only' })
      return req.destroy?.()
    }
    const declared = Number.parseInt(req.headers?.['content-length'], 10)
    if (Number.isFinite(declared) && declared > LIMITS.bodyBytes) {
      // Answered without keeping any of it. A body of up to DRAIN_MAX is read and dropped first, so the sender
      // hears the answer (not a reset connection); anything larger is cut off at once.
      res.setHeader('Connection', 'close')
      if (declared > DRAIN_MAX || typeof req.on !== 'function') {
        json(res, 413, { ok: false, error: 'too_large' })
        return req.destroy?.()
      }
      let seen = 0
      return new Promise((resolve) => {
        const answer = () => { if (!res.writableEnded) json(res, 413, { ok: false, error: 'too_large' }); resolve() }
        req.on('data', (chunk) => { seen += chunk.length; if (seen > DRAIN_MAX) { answer(); req.destroy?.() } })
        req.on('end', answer)
        req.on('error', answer)
      })
    }
    let body
    try {
      body = await readBody(req, { limit: LIMITS.bodyBytes })
    } catch (error) {
      if (error instanceof RegistrationError && error.status === 413) return json(res, 413, { ok: false, error: 'too_large' })
      return json(res, 400, { ok: false, error: 'invalid', fields: { body: 'is one JSON object.' } })
    }
    try {
      const at = address(req)
      const { status, body: answer } = await service().intake(body, { address: at, proxy: !at || proxy(at) })
      if (status === 429) res.setHeader('Retry-After', String(answer.retryAfter || 3600))
      return json(res, status, answer)
    } catch (error) {
      log(`[feedback-intake] failed: ${error?.name || 'Error'}`)
      return json(res, 503, { ok: false, error: 'unavailable' })
    }
  }
  return [{ method: 'POST', path: INTAKE_PATH, handler: post }]
}
