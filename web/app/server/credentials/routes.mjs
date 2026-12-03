// The public addresses of certificates. Pure: the core and the caller's address come in
// (meteor.js passes the real ones, scripts/credentials.test.mjs fakes). Every answer is JSON and
// public: certificates are made to be shown to anyone who has the link.
//
//   GET  /.well-known/did.json            the issuer's DID document, when the issuer is this host (self-hosted)
//   GET  /credentials/issuer/did.json     the issuer's DID document, always (what slatebox.com publishes)
//   GET  /credentials/issuer/ob2          the Open Badges 2.0 issuer profile
//   GET  /credentials/status/<listId>     a signed Bitstring Status List (revocation)
//   GET  /credentials/<id>                the signed Open Badges 3.0 certificate
//   GET  /credentials/<id>/check.json     what /verify shows for it: the check, the certificate, its links
//   GET  /credentials/<id>/ob2            its Open Badges 2.0 hosted assertion (410 once revoked)
//   GET  /credentials/<id>/ob2/badge      its Open Badges 2.0 badge class
//   GET  /credentials/<id>/ob2/issuer     the Open Badges 2.0 issuer of an author's credential (a team or a person)
//   POST /verify/credential               checks a certificate: { credential } (an uploaded file's JSON) or { url }
import { createBudget } from '../attestations/routes.mjs'
import { didWebFromOrigin } from './did.mjs'

const JSON_LD = 'application/ld+json'

function send(res, status, body, { type = 'application/json', cache = 'no-store' } = {}) {
  res.setHeader('Cache-Control', cache)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Content-Type', `${type}; charset=utf-8`)
  return res.status(status).send(JSON.stringify(body, null, 2))
}

const notFound = (res, message = 'There is no certificate here.') => send(res, 404, { error: { code: 'not_found', message } })

/**
 * deps: credentials (core.mjs createCredentials), origin(), addressOf(req), budget? (createBudget),
 * log?(message, detail)
 */
export function mountCredentialRoutes(app, deps) {
  const { credentials, origin, addressOf } = deps
  const allowed = deps.budget || createBudget()
  const log = deps.log || ((message, detail) => console.error(message, detail)) // eslint-disable-line no-console
  const limited = (req, res, cost = 1) => {
    if (allowed(addressOf(req), cost, 120)) return false
    send(res, 429, { error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } })
    return true
  }
  const guard = (handler) => async (req, res) => {
    if (limited(req, res)) return undefined
    try {
      return await handler(req, res)
    } catch (error) {
      if (error?.code === 'not_ready') return send(res, 503, { error: { code: 'not_ready', message: error.message } })
      log('[credentials] request failed', error?.message)
      return send(res, 500, { error: { code: 'internal_error', message: 'Try again shortly.' } })
    }
  }

  app.get('/.well-known/did.json', guard(async (req, res) => {
    const doc = credentials.ready() ? credentials.didDocument() : null
    if (!doc || doc.id !== didWebFromOrigin(origin())) return notFound(res, 'This server does not issue certificates under its own address.')
    return send(res, 200, doc, { type: 'application/did+json', cache: 'public, max-age=300' })
  }))
  app.get('/credentials/issuer/did.json', guard(async (req, res) => send(res, 200, credentials.didDocument(), { type: 'application/did+json', cache: 'public, max-age=300' })))
  app.get('/credentials/issuer/ob2', guard(async (req, res) => send(res, 200, credentials.ob2Issuer(), { type: JSON_LD, cache: 'public, max-age=300' })))
  app.get('/credentials/status/:listId', guard(async (req, res) => {
    const list = await credentials.statusListCredential(req.params.listId)
    return list ? send(res, 200, list, { type: JSON_LD, cache: 'public, max-age=60' }) : notFound(res, 'There is no status list here.')
  }))
  app.get('/credentials/:id/check.json', guard(async (req, res) => {
    const page = await credentials.hostedPage(req.params.id)
    return page.found ? send(res, 200, page) : notFound(res)
  }))
  app.get('/credentials/:id/ob2/badge', guard(async (req, res) => {
    const answer = await credentials.ob2BadgeClass(req.params.id)
    return answer.status === 200 ? send(res, 200, answer.body, { type: JSON_LD, cache: 'public, max-age=300' }) : notFound(res)
  }))
  app.get('/credentials/:id/ob2/issuer', guard(async (req, res) => {
    const answer = await credentials.ob2IssuerFor(req.params.id)
    return answer.status === 200 ? send(res, 200, answer.body, { type: JSON_LD, cache: 'public, max-age=300' }) : notFound(res)
  }))
  app.get('/credentials/:id/ob2', guard(async (req, res) => {
    const answer = await credentials.ob2Assertion(req.params.id)
    if (answer.status === 200 || answer.status === 410) return send(res, answer.status, answer.body, { type: JSON_LD })
    return notFound(res, answer.reason)
  }))
  app.get('/credentials/:id', guard(async (req, res) => {
    const credential = await credentials.getCredential(req.params.id)
    return credential ? send(res, 200, credential, { type: JSON_LD }) : notFound(res)
  }))
  app.post('/verify/credential', async (req, res) => {
    // A link costs more than a file: it may make this server fetch another address.
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    if (limited(req, res, typeof body.url === 'string' ? 10 : 2)) return undefined
    try {
      if (typeof body.url === 'string') return send(res, 200, await credentials.verifyLinked(body.url))
      if (body.credential !== undefined) return send(res, 200, await credentials.verifyCredential(body.credential))
      return send(res, 400, { error: { code: 'invalid', message: 'Send { credential } (the certificate\'s JSON) or { url } (its address).' } })
    } catch (error) {
      log('[credentials] verify failed', error?.message)
      return send(res, 500, { error: { code: 'internal_error', message: 'Try again shortly.' } })
    }
  })
}
