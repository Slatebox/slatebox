// The Meteor side of signed-off versions: the collections, the core with the real lookups, the
// public verifier page (/verify/<id>) and the signed download addresses (/attestations/<id>/<file>).
// Everything it calls is pure and tested without Meteor (server/attestations, scripts/attestations.test.mjs).
import { createHash } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Slates } from '../../imports/api/common/models'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { SlateEvents } from '../slate-save'
import apiTokenService from '../api-token-auth.mjs'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { audit } from '../audit/recorder.mjs'
import { principalFromVisitor } from '../actions/principal.mjs'
import { clientAddress } from '../actions/http.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createAttestations, retentionDays } from './core.mjs'
import { createAttestationStore, ensureAttestationIndexes } from './store.mjs'
import { attestationPdf, slateSvg } from './render.mjs'
import { writeZip } from '../diagram-import/zip.mjs'
import { notFoundPage, verifyHeaders, verifyPage } from './verify-page.mjs'

const SlateAttestations = new Mongo.Collection('slateAttestations')
const AttestationKeys = new Mongo.Collection('attestationKeys')
const raw = { attestations: SlateAttestations.rawCollection(), keys: AttestationKeys.rawCollection() }
const store = createAttestationStore(raw)
let signingKey = null

// Pictures of the same version are the same picture: a few kept per process.
const pictures = new Map()
async function render(slate, footer) {
  const { svg } = slateSvg(slate, { footer })
  const key = createHash('sha256').update(svg).digest('hex')
  if (pictures.has(key)) return pictures.get(key)
  const picture = await renderSvgToPng(svg, { density: 72, timeoutMs: 30000, maxInputBytes: 24 * 1024 * 1024, limitInputPixels: 20e6 })
  if (pictures.size >= 8) pictures.delete(pictures.keys().next().value)
  pictures.set(key, picture)
  return picture
}

const origin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()

export const attestations = createAttestations({
  store,
  resolveSlateForUser: async (shareId, userId) => {
    const access = await resolvePresentationSlate(shareId, userId)
    return access ? { slate: access.slateBase, canRead: Boolean(access.accessLevel), canEdit: access.canEdit } : null
  },
  authorizeTokenForSlate: apiTokenService.authorizeTokenForSlate,
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, orgId: 1, isAnonymous: 1, profile: 1 } }),
  loadUsers: (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: { _id: 1, isAnonymous: 1, 'profile.firstName': 1, 'profile.lastName': 1 } }).fetchAsync(),
  slateEvents: (slateId, { after, upto }) => SlateEvents.rawCollection()
    .find({ slateId, revision: { $gt: after, $lte: upto } }, { projection: { revision: 1, actor: 1 } })
    .sort({ revision: 1 }).limit(20000).toArray(),
  findSlate: (shareId) => Slates.rawCollection().findOne({ shareId }, { projection: { _id: 1, 'options.isPublic': 1 } }),
  record: (entry) => audit.record(entry),
  render,
  pdf: attestationPdf,
  zip: writeZip,
  newId: () => Random.id(24),
  origin,
  retention: () => retentionDays({ cloud: isCloudEdition(Meteor.settings), settings: Meteor.settings }),
  signingKey: () => {
    if (!signingKey) throw new Error('The download signing key is not loaded yet.')
    return signingKey
  },
})

// A deleted slate's records stay (their hash can still be checked) without the frozen JSON.
addRemovalHooks({ slatesRemoved: (ids) => store.dropContent(ids) })

// A small per-address budget for the public pages: the verifier and the files it links to.
const windows = new Map()
function allowed(address, cost, perMinute) {
  const at = Date.now()
  const key = String(address || 'unknown')
  let row = windows.get(key)
  if (!row || row.until < at) row = { used: 0, until: at + 60_000 }
  row.used += cost
  windows.set(key, row)
  if (windows.size > 20000) windows.clear()
  return row.used <= perMinute
}

export function mountAttestationRoutes(app) {
  // The caller's own address behind the proxies in front of the app (as /api/v1 counts it).
  const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0
  const addressOf = (req) => clientAddress(req, forwardedCount)
  // The public part of a record as JSON, for a script or another tool that checks a file.
  app.get('/verify/:id.json', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowed(addressOf(req), 1, 120)) return res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests. Try again in a minute.' } })
    try {
      const record = await attestations.get(principalFromVisitor(addressOf(req)), { attestationId: req.params.id })
      const { downloads: _hidden, ...open } = record
      return res.status(200).json(record.access === 'full' ? record : open)
    } catch (error) {
      const status = error?.status === 404 ? 404 : 500
      return res.status(status).json({ error: { code: status === 404 ? 'not_found' : 'internal_error', message: status === 404 ? 'There is no signed-off version with this id.' : 'Try again shortly.' } })
    }
  })
  app.get('/verify/:id', async (req, res) => {
    if (!allowed(addressOf(req), 1, 120)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    const nonce = Random.secret(18).replace(/[^A-Za-z0-9]/g, '')
    try {
      const record = await attestations.get(principalFromVisitor(addressOf(req)), { attestationId: req.params.id })
      res.set(verifyHeaders(nonce))
      return res.status(200).send(verifyPage(record, { nonce }))
    } catch (error) {
      res.set(verifyHeaders(nonce))
      if (error?.status !== 404) console.error('[attestations] verify page failed', error?.message) // eslint-disable-line no-console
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
      const status = [403, 404, 410].includes(error?.status) ? error.status : 500
      if (status === 500) console.error('[attestations] download failed', error?.message) // eslint-disable-line no-console
      return res.status(status).type('text/plain').send(status === 500 ? 'The file could not be made. Try again shortly.' : error.message)
    }
  })
}

Meteor.startup(async () => {
  await ensureAttestationIndexes(raw)
  signingKey = await store.loadKey()
})
