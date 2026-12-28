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
// The certificate itself, to print, frame or post: /verify/<id>/certificate.pdf, .png and .svg (?paper=letter or a4),
// never for a revoked one.
// Sharing it (server/learn/badge-images.mjs): /verify/<id>/share.png is the page's share card (1200 by 627, its og:image)
// and /badges/<id>.svg the live README badge (verified, expired or revoked); neither shows the learner's name unless
// the holder turned that on.
import { createHash, randomBytes } from 'node:crypto'
import { principalFromVisitor } from '../actions/principal.mjs'
import { noteRefusal } from '../limit-refusals.mjs'
import { createFileLine } from './file-line.mjs'
import { ERASED_WORDS, comingPage, erasedPage, expiredDownloadPage, movedPage, notFoundPage, verifyHeaders, verifyPage } from './verify-page.mjs'
import { MOVED_WORDS } from '../learn/certificate-move.mjs'
import { badgeSvg, certificatePdf, certificateSvg, PAPERS, paperFor } from '../learn/certificate-render.mjs'
import { bakePng, bakeSvg } from '../credentials/bake.mjs'
import { createShareCards, liveBadgeSvg } from '../learn/badge-images.mjs'

/**
 * A small per-address budget for the public pages: the verifier, the files it links to and the pictures of a
 * course. everyone: what all addresses together may cost a minute in this server process (a picture rendered
 * costs 5 to 10), counted only for requests their own address lets in.
 */
export const BUDGET_EVERYONE = 1200
/**
 * A certificate's files, a minute: PER_CERTIFICATE for one certificate from one address, PER_CLASS for all an
 * address asks for. A school is one address: forty people who open their certificate and press PDF and picture twice ask
 * about 320 times. EVERYONE_CERTIFICATES for all addresses together: each ask is light, the drawing waits in its own
 * line (file-line.mjs).
 */
export const PER_CERTIFICATE = 120
export const PER_CLASS = 600
export const EVERYONE_CERTIFICATES = 3600
export function createBudget({ now = () => Date.now(), everyone = BUDGET_EVERYONE } = {}) {
  const windows = new Map()
  const parts = new Map()
  let all = { used: 0, until: 0 }
  const rowOf = (map, key, at) => {
    let row = map.get(key)
    if (!row || row.until < at) {
      // oldest first: clearing it all would reset every limit
      map.delete(key)
      while (map.size >= 20000) map.delete(map.keys().next().value)
      row = { used: 0, until: at + 60_000 }
      map.set(key, row)
    }
    return row
  }
  // part: what of it an address asks for (a certificate), with a limit of its own; one part over its limit costs the address nothing
  return function allowed(address, cost, perMinute, { part = null, perPart = Infinity } = {}) {
    const at = now()
    const key = String(address || 'unknown')
    if (part !== null) {
      const own = rowOf(parts, `${key} ${String(part).slice(0, 64)}`, at)
      own.used += cost
      if (own.used > perPart) {
        noteRefusal('public pages (one certificate)')
        return false
      }
    }
    const row = rowOf(windows, key, at)
    row.used += cost
    if (row.used > perMinute) {
      noteRefusal('public pages (address)')
      return false
    }
    if (all.until < at) all = { used: 0, until: at + 60_000 }
    all.used += cost
    if (all.used <= everyone) return true
    noteRefusal('public pages (everyone)')
    return false
  }
}

const newNonce = () => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '')

/**
 * deps: attestations (core.mjs createAttestations), addressOf(req), budget? (createBudget),
 * files? (file-line.mjs createFileLine), nonce?(), log?(message, detail), certificates? ({ publicRecord(id) → record | null, fileRecord(id) → record | null, credentialFor(id) →
 * { record, credential } | null, forPicture(id) → { record, name } | null }: server/learn/certificates.mjs),
 * certificatePdf?(record, { paper }) → Buffer (its own when not given), badgePng?(svg) → Buffer (render-svg), certificatePng?(svg) → Buffer (the whole certificate as a picture), sharePng?(svg) → Buffer (the share card's renderer), coverFor?(record) → the
 * course's catalog card or null (the share card's cover art), faces? (course-og.mjs
 * loadFaces: loaded on the first card when not given), madeWith?() → whether a certificate's page shows "Made with
 * Slatebox" (made-with.mjs; a promise too; off when it fails), madeWithCloud? (false on a self-hosted server: the
 * mark's link goes to Slatebox Cloud)
 */
export function mountAttestationRoutes(app, deps) {
  const { attestations, addressOf } = deps
  const allowed = deps.budget || createBudget()
  // a certificate's files: counted for the certificate, and far higher for the address (a class is one address)
  const forClass = deps.budget || createBudget({ everyone: EVERYONE_CERTIFICATES })
  const allowedFor = (req) => forClass(addressOf(req), 1, PER_CLASS, { part: req.params.id, perPart: PER_CERTIFICATE })
  // the page and the JSON say whether the course's whole chain checks out, and read it for that: they keep a public page's limit
  const allowedChain = (req) => allowed(addressOf(req), 1, 120)
  const files = deps.files || createFileLine()
  const askerOf = (req) => ({ who: addressOf(req), left: () => req.aborted === true || req.socket?.destroyed === true })
  const drawnFor = (req, key, make, more = {}) => files.get(createHash('sha256').update(key).digest('base64url'), make, { ...askerOf(req), ...more })
  // not drawn now: too many wait, the one who asked has gone, the name on it changed meanwhile, or the address had its new files for this minute
  const LATER = { busy: 503, gone: 503, changed: 503, often: 429 }
  // over the limit, or the line too long: a program reads when to ask again; a browser gets a page that asks again by itself
  const comeBack = (req, res, status) => {
    const page = /\btext\/html\b/.test(String(req.headers?.accept || ''))
    if (page) res.set(verifyHeaders(nonceOf()))
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Retry-After', '10')
    if (!page) return res.status(status).type('text/plain').send('Too many requests. Try again in a few seconds.')
    res.setHeader('Refresh', '10')
    return res.status(status).type('text/html').send(comingPage())
  }
  const nonceOf = deps.nonce || newNonce
  const log = deps.log || ((message, detail) => console.error(message, detail)) // eslint-disable-line no-console
  const visitor = (req) => principalFromVisitor(addressOf(req))
  const certificateOf = async (id) => (deps.certificates ? deps.certificates.publicRecord(id) : null)
  // (for the files: the one record, without its course's chain)
  const fileOf = async (id) => (deps.certificates ? deps.certificates.fileRecord(id) : null)
  // once its file is drawn: not when it was revoked or erased meanwhile, and not with a name it no longer shows
  const stillGiven = async (id, record) => {
    const now = await fileOf(id)
    if (!now || now.revoked) return false
    return now.learner?.name === record.learner?.name || 'changed'
  }
  // a certificate erased with its school account: /verify says it no longer exists (410), with no name and no course
  const erasedOf = async (id) => Boolean(deps.certificates?.erased && await deps.certificates.erased(id))
  // moved to its holder's own account: /verify says only that (410), with no link, no name and no course
  const movedOf = async (id) => Boolean(deps.certificates?.movedAway && await deps.certificates.movedAway(id))
  const badgeOf = (record) => badgeSvg({ name: record.badge?.name || record.course?.title, title: record.course?.title, projectId: record.course?.projectId, color: record.badge?.color, issuer: record.issuer, expired: record.expired })
  const cards = deps.certificates?.forPicture && deps.sharePng ? createShareCards({ pictures: deps.certificates, render: (svg, asker) => files.get(`share ${createHash('sha256').update(svg).digest('base64url')}`, () => deps.sharePng(svg), asker), coverFor: deps.coverFor, faces: deps.faces ?? null }) : null
  // the live README badges, read again after a minute (a README shown often asks often: the record is read once a minute)
  const live = new Map()
  const LIVE_MS = 60_000

  // A certificate's share card: the og:image of its page (LinkedIn's large preview). Never for a revoked one.
  app.get('/verify/:id/share.png', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store') // (here and below: until there is a picture, so no "try again" is kept in its place)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowedFor(req)) return comeBack(req, res, 429)
    if (!cards) return res.status(404).type('text/plain').send('Not found.')
    try {
      const found = await cards.card(req.params.id, askerOf(req))
      if (!found) return res.status(404).type('text/plain').send('There is no certificate with this id.')
      res.setHeader('Cache-Control', 'public, max-age=600')
      res.setHeader('ETag', found.etag)
      if (req.headers?.['if-none-match'] === found.etag) return res.status(304).end()
      return res.status(200).type('image/png').send(found.png)
    } catch (error) {
      if (Object.hasOwn(LATER, String(error?.code))) return comeBack(req, res, LATER[error.code])
      log('[learn] share card failed', error?.message)
      return res.status(500).type('text/plain').send('The picture could not be made. Try again shortly.')
    }
  })

  // The live README badge: verified, expired or revoked, read fresh (a short cache), linking (in its Markdown) to /verify.
  app.get('/badges/:id.svg', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowed(addressOf(req), 1, 240)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    const id = String(req.params.id || '')
    try {
      let hit = live.get(id)
      if (!hit || hit.until < Date.now()) {
        const found = deps.certificates?.forPicture ? await deps.certificates.forPicture(id) : null
        hit = { svg: found ? liveBadgeSvg(found.record, { name: found.name }) : null, until: Date.now() + LIVE_MS }
        live.set(id, hit)
        if (live.size > 5000) live.delete(live.keys().next().value)
      }
      if (!hit.svg) return res.status(404).type('text/plain').send('There is no certificate with this id.')
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      return res.status(200).type('image/svg+xml').send(hit.svg)
    } catch (error) {
      log('[learn] live badge failed', error?.message)
      return res.status(500).type('text/plain').send('The badge could not be made. Try again shortly.')
    }
  })

  // The certificate, to print, frame or post: a PDF, a PNG, or the SVG its page shows. A revoked one is no longer given out.
  app.get('/verify/:id/certificate.:ext', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const { ext } = req.params
    if (!(ext === 'svg' || ext === 'pdf' || (ext === 'png' && deps.certificatePng))) return res.status(404).type('text/plain').send('Not found.')
    if (!allowedFor(req)) return comeBack(req, res, 429)
    try {
      const record = await fileOf(req.params.id)
      if (!record) return res.status(404).type('text/plain').send('There is no certificate with this id.')
      if (record.revoked) return res.status(410).type('text/plain').send('This certificate was revoked by its issuer.')
      const paper = Object.hasOwn(PAPERS, String(req.query?.paper)) ? req.query.paper : paperFor(req.headers?.['accept-language'])
      // (kept by all that stands on it; when its signature was last checked is not on it)
      const { credentialCheck: _checked, ...shown } = record
      const body = ext === 'svg' ? certificateSvg(record, { paper }) : await drawnFor(req, `certificate ${ext} ${paper} ${JSON.stringify(shown)}`,
        () => (ext === 'pdf' ? (deps.certificatePdf ?? certificatePdf)(record, { paper }) : deps.certificatePng(certificateSvg(record, { paper }))), { pdf: ext === 'pdf', still: () => stillGiven(req.params.id, record) })
      res.setHeader('Cache-Control', 'private, max-age=300')
      res.setHeader('X-Robots-Tag', 'noindex')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      res.setHeader('Content-Disposition', `${ext === 'svg' ? 'inline' : 'attachment'}; filename="certificate-${record.certificateId}.${ext}"`)
      return res.status(200).type({ pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png' }[ext]).send(body)
    } catch (error) {
      // (revoked or erased while its file waited in the line)
      if (error?.code === 'withdrawn') return res.status(410).type('text/plain').send('This certificate is no longer given out.')
      if (Object.hasOwn(LATER, String(error?.code))) return comeBack(req, res, LATER[error.code])
      log('[learn] certificate file failed', error?.message)
      return res.status(500).type('text/plain').send('The certificate could not be made. Try again shortly.')
    }
  })

  // A certificate's badge, as an SVG or a PNG to download (and to put on a profile or a page).
  app.get('/verify/:id/badge.:ext', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const png = req.params.ext === 'png'
    if (!png && req.params.ext !== 'svg') return res.status(404).type('text/plain').send('Not found.')
    if (!allowedFor(req)) return comeBack(req, res, 429)
    try {
      const record = await fileOf(req.params.id)
      if (!record) return res.status(404).type('text/plain').send('There is no certificate with this id.')
      if (png && !deps.badgePng) return res.status(404).type('text/plain').send('Not found.')
      const svg = badgeOf(record)
      const body = png ? await drawnFor(req, `badge ${svg}`, () => deps.badgePng(svg)) : svg
      const name = `${String(record.badge?.name || 'badge').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'badge'}.${png ? 'png' : 'svg'}`
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      res.setHeader('Content-Disposition', `inline; filename="${name}"`)
      return res.status(200).type(png ? 'image/png' : 'image/svg+xml').send(body)
    } catch (error) {
      if (Object.hasOwn(LATER, String(error?.code))) return comeBack(req, res, LATER[error.code])
      log('[learn] badge failed', error?.message)
      return res.status(500).type('text/plain').send('The badge could not be made. Try again shortly.')
    }
  })

  // A certificate's signed credential: the JSON, or baked into its badge (PNG or SVG), to download and keep.
  app.get('/verify/:id/credential.:ext', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const { ext } = req.params
    if (!['json', 'png', 'svg'].includes(ext)) return res.status(404).type('text/plain').send('Not found.')
    if (!allowedFor(req)) return comeBack(req, res, 429)
    try {
      const found = deps.certificates?.credentialFor ? await deps.certificates.credentialFor(req.params.id) : null
      if (!found) return res.status(404).type('text/plain').send('This certificate has no signed credential.')
      if (ext === 'png' && !deps.badgePng) return res.status(404).type('text/plain').send('Not found.')
      const { record, credential } = found
      const svg = badgeOf({ ...record, expired: false })
      const body = ext === 'json' ? JSON.stringify(credential, null, 2) : ext === 'svg' ? bakeSvg(svg, credential) : bakePng(await drawnFor(req, `badge ${svg}`, () => deps.badgePng(svg)), credential)
      const slug = String(record.badge?.name || 'certificate').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'certificate'
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-${record.certificateId}.${ext === 'json' ? 'json' : ext}"`)
      return res.status(200).type({ json: 'application/vc+ld+json', svg: 'image/svg+xml', png: 'image/png' }[ext]).send(body)
    } catch (error) {
      if (Object.hasOwn(LATER, String(error?.code))) return comeBack(req, res, LATER[error.code])
      log('[learn] credential download failed', error?.message)
      return res.status(500).type('text/plain').send('The file could not be made. Try again shortly.')
    }
  })

  // The public part of a record as JSON, for a script or another tool that checks a file.
  app.get('/verify/:id.json', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowedChain(req)) return res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } })
    try {
      const certificate = await certificateOf(req.params.id)
      if (certificate) return res.status(200).json(certificate)
      if (await erasedOf(req.params.id)) return res.status(410).json({ error: { code: 'gone', message: `${ERASED_WORDS.title}.` } })
      if (await movedOf(req.params.id)) return res.status(410).json({ error: { code: 'moved', message: `${MOVED_WORDS.title}. ${MOVED_WORDS.lead}` } })
      const record = await attestations.get(visitor(req), { attestationId: req.params.id })
      const { downloads: _hidden, ...open } = record
      return res.status(200).json(record.access === 'full' ? record : open)
    } catch (error) {
      const status = error?.status === 404 ? 404 : 500
      return res.status(status).json({ error: { code: status === 404 ? 'not_found' : 'internal_error', message: status === 404 ? 'There is no signed-off version with this id.' : 'Try again shortly.' } })
    }
  })
  app.get('/verify/:id', async (req, res) => {
    if (!allowedChain(req)) return comeBack(req, res, 429)
    const nonce = nonceOf()
    try {
      const certificate = await certificateOf(req.params.id)
      if (certificate) {
        res.set(verifyHeaders(nonce))
        // "Made with Slatebox · Make your own" at the certificate's foot, as this server shows it (off when unreadable)
        const madeWith = deps.madeWith ? await Promise.resolve().then(deps.madeWith).then((on) => on === true, () => false) : false
        return res.status(200).send(verifyPage(certificate, { nonce, badge: badgeOf(certificate), shareCard: Boolean(cards), madeWith, cloud: deps.madeWithCloud !== false, paper: paperFor(req.headers?.['accept-language']), picture: Boolean(deps.certificatePng) }))
      }
      if (await erasedOf(req.params.id)) {
        res.set(verifyHeaders(nonce))
        return res.status(410).send(erasedPage())
      }
      if (await movedOf(req.params.id)) {
        res.set(verifyHeaders(nonce))
        return res.status(410).send(movedPage())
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
      const file = await attestations.download(req.params.id, req.params.file, { expires: req.query.expires, sig: req.query.sig, for: req.query.for, page: req.query.page })
      res.setHeader('Content-Type', file.type)
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`)
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      return res.status(200).send(file.bytes)
    } catch (error) {
      const status = [403, 404, 409, 410].includes(error?.status) ? error.status : 500
      if (status === 500) log('[attestations] download failed', error?.message)
      // a browser gets a page with the way back; a program, the words
      if (status === 403 && /\btext\/html\b/.test(String(req.headers?.accept || ''))) {
        res.set(verifyHeaders(nonceOf()))
        return res.status(403).send(expiredDownloadPage(req.params.id))
      }
      return res.status(status).type('text/plain').send(status === 500 ? 'The file could not be made. Try again shortly.' : error.message)
    }
  })
}
