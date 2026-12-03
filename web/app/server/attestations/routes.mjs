// The public routes of signed-off versions: the check page (/verify/<id>), its JSON
// (/verify/<id>.json) and the signed download addresses (/attestations/<id>/<file>). Pure, with the
// core and the caller's address passed in (meteor.js passes the real ones; the tests fakes).
//
// These routes never know who is reading: Meteor signs in with a token kept in the browser, not a
// cookie, so every request here is a visitor's. A visitor reads a record's public part, and all of
// it only when the slate is public now and was public when it was signed off. People who can open
// the slate read the note, the sources and the files in Versions.
//
// A course certificate (Slatebox Learn, server/learn/certificates.mjs) has the same address: /verify/<id> shows it,
// /verify/<id>.json is its record, and /verify/<id>/badge.svg and badge.png are its badge. A certificate is public
// to anyone with its address (that is what it is for); it never names the learner's account or address.
// Its signed Open Badges 3.0 credential downloads from /verify/<id>/credential.json, and baked into the badge
// (Open Badges 3.0 baking) from /verify/<id>/credential.png and credential.svg.
import { randomBytes } from 'node:crypto'
import { principalFromVisitor } from '../actions/principal.mjs'
import { notFoundPage, verifyHeaders, verifyPage } from './verify-page.mjs'
import { badgeSvg } from '../learn/certificate-render.mjs'
import { bakePng, bakeSvg } from '../credentials/bake.mjs'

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
 * nonce?(), log?(message, detail), certificates? ({ publicRecord(id) → record | null, credentialFor(id) →
 * { record, credential } | null }: server/learn/certificates.mjs), badgePng?(svg) → Buffer (render-svg)
 */
export function mountAttestationRoutes(app, deps) {
  const { attestations, addressOf } = deps
  const allowed = deps.budget || createBudget()
  const nonceOf = deps.nonce || newNonce
  const log = deps.log || ((message, detail) => console.error(message, detail)) // eslint-disable-line no-console
  const visitor = (req) => principalFromVisitor(addressOf(req))
  const certificateOf = async (id) => (deps.certificates ? deps.certificates.publicRecord(id) : null)
  const badgeOf = (record) => badgeSvg({ name: record.badge?.name || record.course?.title, color: record.badge?.color, issuer: record.issuer, expired: record.expired })

  // A certificate's badge, as an SVG or a PNG to download (and to put on a profile or a page).
  app.get('/verify/:id/badge.:ext', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const png = req.params.ext === 'png'
    if (!png && req.params.ext !== 'svg') return res.status(404).type('text/plain').send('Not found.')
    if (!allowed(addressOf(req), png ? 10 : 1, 120)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    try {
      const record = await certificateOf(req.params.id)
      if (!record) return res.status(404).type('text/plain').send('There is no certificate with this id.')
      const svg = badgeOf(record)
      const name = `${String(record.badge?.name || 'badge').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'badge'}.${png ? 'png' : 'svg'}`
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      res.setHeader('Content-Disposition', `inline; filename="${name}"`)
      if (!png) return res.status(200).type('image/svg+xml').send(svg)
      if (!deps.badgePng) return res.status(404).type('text/plain').send('Not found.')
      return res.status(200).type('image/png').send(await deps.badgePng(svg))
    } catch (error) {
      log('[learn] badge failed', error?.message)
      return res.status(500).type('text/plain').send('The badge could not be made. Try again shortly.')
    }
  })

  // A certificate's signed credential: the JSON, or baked into its badge (PNG or SVG), to download and keep.
  app.get('/verify/:id/credential.:ext', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const { ext } = req.params
    if (!['json', 'png', 'svg'].includes(ext)) return res.status(404).type('text/plain').send('Not found.')
    if (!allowed(addressOf(req), ext === 'png' ? 10 : 2, 120)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    try {
      const found = deps.certificates?.credentialFor ? await deps.certificates.credentialFor(req.params.id) : null
      if (!found) return res.status(404).type('text/plain').send('This certificate has no signed credential.')
      const { record, credential } = found
      const slug = String(record.badge?.name || 'certificate').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'certificate'
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-${record.certificateId}.${ext === 'json' ? 'json' : ext}"`)
      const svg = badgeOf({ ...record, expired: false })
      if (ext === 'json') return res.status(200).type('application/vc+ld+json').send(JSON.stringify(credential, null, 2))
      if (ext === 'svg') return res.status(200).type('image/svg+xml').send(bakeSvg(svg, credential))
      if (!deps.badgePng) return res.status(404).type('text/plain').send('Not found.')
      return res.status(200).type('image/png').send(bakePng(await deps.badgePng(svg), credential))
    } catch (error) {
      log('[learn] credential download failed', error?.message)
      return res.status(500).type('text/plain').send('The file could not be made. Try again shortly.')
    }
  })

  // The public part of a record as JSON, for a script or another tool that checks a file.
  app.get('/verify/:id.json', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowed(addressOf(req), 1, 120)) return res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } })
    try {
      const certificate = await certificateOf(req.params.id)
      if (certificate) return res.status(200).json(certificate)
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
      const certificate = await certificateOf(req.params.id)
      if (certificate) {
        res.set(verifyHeaders(nonce))
        return res.status(200).send(verifyPage(certificate, { nonce, badge: badgeOf(certificate) }))
      }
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
