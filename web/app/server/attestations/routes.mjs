// The public routes of signed-off versions: the check page (/verify/<id>), its JSON
// (/verify/<id>.json) and the signed download addresses (/attestations/<id>/<file>). Pure, with the
// core and the caller's address passed in (meteor.js passes the real ones; the tests fakes).
//
// These routes never know who is reading: Meteor signs in with a token kept in the browser, not a
// cookie, so every request here is a visitor's. A visitor reads a record's public part, and all of
// it only when the slate is public now and was public when it was signed off. People who can open
// the slate read the note, the sources and the files in Versions.
import { randomBytes } from 'node:crypto'
import { principalFromVisitor } from '../actions/principal.mjs'
import { notFoundPage, verifyHeaders, verifyPage } from './verify-page.mjs'

/** A small per-address budget for the public pages: the verifier and the files it links to. */
export function createBudget({ now = () => Date.now() } = {}) {
  const windows = new Map()
  return function allowed(address, cost, perMinute) {
    const at = now()
    const key = String(address || 'unknown')
    let row = windows.get(key)
    if (!row || row.until < at) row = { used: 0, until: at + 60_000 }
    row.used += cost
    windows.set(key, row)
    if (windows.size > 20000) windows.clear()
    return row.used <= perMinute
  }
}

const newNonce = () => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '')

/**
 * deps: attestations (core.mjs createAttestations), addressOf(req), budget? (createBudget),
 * nonce?(), log?(message, detail)
 */
export function mountAttestationRoutes(app, deps) {
  const { attestations, addressOf } = deps
  const allowed = deps.budget || createBudget()
  const nonceOf = deps.nonce || newNonce
  const log = deps.log || ((message, detail) => console.error(message, detail)) // eslint-disable-line no-console
  const visitor = (req) => principalFromVisitor(addressOf(req))

  // The public part of a record as JSON, for a script or another tool that checks a file.
  app.get('/verify/:id.json', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowed(addressOf(req), 1, 120)) return res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } })
    try {
      const record = await attestations.get(visitor(req), { attestationId: req.params.id })
      const { downloads: _hidden, ...open } = record
      return res.status(200).json(record.access === 'full' ? record : open)
    } catch (error) {
      const status = error?.status === 404 ? 404 : 500
      return res.status(status).json({ error: { code: status === 404 ? 'not_found' : 'internal_error', message: status === 404 ? 'There is no signed-off version with this id.' : 'Try again shortly.' } })
    }
  })
  app.get('/verify/:id', async (req, res) => {
    if (!allowed(addressOf(req), 1, 120)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    const nonce = nonceOf()
    try {
      const record = await attestations.get(visitor(req), { attestationId: req.params.id })
      res.set(verifyHeaders(nonce))
      return res.status(200).send(verifyPage(record, { nonce }))
    } catch (error) {
      res.set(verifyHeaders(nonce))
      if (error?.status !== 404) log('[attestations] verify page failed', error?.message)
      return res.status(error?.status === 404 ? 404 : 500).send(notFoundPage())
    }
  })
  app.get('/attestations/:id/:file', async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const heavy = req.params.file !== 'slate.json'
    if (!allowed(addressOf(req), heavy ? 10 : 1, 120)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    try {
      const file = await attestations.download(req.params.id, req.params.file, { expires: req.query.expires, sig: req.query.sig })
      res.setHeader('Content-Type', file.type)
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`)
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      return res.status(200).send(file.bytes)
    } catch (error) {
      const status = [403, 404, 409, 410].includes(error?.status) ? error.status : 500
      if (status === 500) log('[attestations] download failed', error?.message)
      return res.status(status).type('text/plain').send(status === 500 ? 'The file could not be made. Try again shortly.' : error.message)
    }
  })
}
