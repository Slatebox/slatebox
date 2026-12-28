// The Meteor side of signed-off versions: the collections, the core with the real lookups, the
// public verifier page (/verify/<id>) and the signed download addresses (/attestations/<id>/<file>),
// mounted from routes.mjs.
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
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { HIDING_FIELDS } from '../methods/hidden-decks.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { AuditEvents } from '../audit/meteor'
import { requestBucket } from '../metering/client-address.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createAttestations, retentionDays } from './core.mjs'
import { createAttestationStore, ensureAttestationIndexes, lastAttestedFrom, slateChangersFrom } from './store.mjs'
import { attestationPdf, signedOffPicture, slateSvg } from './render.mjs'
import { writeZip } from '../diagram-import/zip.mjs'
import { drawnQuestions } from '../rooms/meteor'
import { mountAttestationRoutes as mountRoutes } from './routes.mjs'
import { EvidenceRefused, registerEvidenceBundles } from '../evidence/bundles.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { learn } from '../learn/meteor'
import { publicCatalog } from '../learn/public-catalog-meteor'
import { madeWith } from '../made-with/meteor'

const SlateAttestations = new Mongo.Collection('slateAttestations')
const AttestationKeys = new Mongo.Collection('attestationKeys')
const raw = { attestations: SlateAttestations.rawCollection(), keys: AttestationKeys.rawCollection() }
const store = createAttestationStore(raw)
let signingKey = null

// Pictures of the same version are the same picture: a few kept per process.
const pictures = new Map()
async function render(slate, footer) {
  const { svg, leftOut } = slateSvg(slate, { footer })
  const key = createHash('sha256').update(svg).digest('hex')
  if (pictures.has(key)) return pictures.get(key)
  const picture = { ...await signedOffPicture(slate, footer, (drawn) => renderSvgToPng(drawn, { density: 72, timeoutMs: 30000, maxInputBytes: 24 * 1024 * 1024, limitInputPixels: 20e6 })), leftOut }
  if (pictures.size >= 8) pictures.delete(pictures.keys().next().value)
  pictures.set(key, picture)
  return picture
}

const origin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()

export const attestations = createAttestations({
  store,
  resolveSlateForUser: async (shareId, userId, { inPage = false } = {}) => {
    const access = await resolvePresentationSlate(shareId, userId, true, null, { inPage })
    return access ? { slate: access.slateBase, canRead: Boolean(access.accessLevel), canEdit: access.canEdit } : null
  },
  authorizeTokenForSlate: apiTokenService.authorizeTokenForSlate,
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { ...VIEWER_FIELDS, isDisabled: 1, profile: 1 } }),
  loadUsers: (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: { isAnonymous: 1, classroom: 1, 'profile.firstName': 1, 'profile.lastName': 1 } }).fetchAsync(),
  slateChangers: slateChangersFrom(SlateEvents.rawCollection()),
  lastAttested: lastAttestedFrom(AuditEvents.rawCollection(), { cloud: isCloudEdition(Meteor.settings) }),
  findSlate: (shareId) => Slates.rawCollection().findOne({ shareId }, { projection: { userId: 1, orgId: 1, studentTouched: 1, 'options.isPublic': 1 } }),
  questionsDrawn: (slateId) => drawnQuestions.of(slateId),
  // Whether a board of the slate hides notes now from whoever only reads it: on a course's knowledge check by how every learner
  // starts it, never by its author's own try (learn/check-copy.mjs). (a slate that cannot be found may hide some)
  heldBack: async (slate) => {
    const whole = slate.nodes ? slate : await Slates.rawCollection().findOne({ shareId: slate.shareId }, { projection: HIDING_FIELDS })
    return !whole || waitingNotes(await checkCopies.start(whole)).size > 0
  },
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

// Signed-off versions as evidence files for the connectors that send them (Send to compliance tool:
// Vanta, Drata, Sprinto and the rest): the version's PDF or its bundle, for someone who may have its
// files. A stored version that no longer matches its hash, or whose slate hides notes now, is refused in plain words.
registerEvidenceBundles(async (principal, attestationId, { accept }) => {
  try {
    return await attestations.evidenceFor(principal, attestationId, { accept })
  } catch (error) {
    if (['content_mismatch', 'gone', 'notes_hidden'].includes(error?.code)) throw new EvidenceRefused(error.status, error.code, error.message)
    throw error
  }
})

// A deleted slate's records stay (their hash can still be checked) without the frozen JSON.
addRemovalHooks({ slatesRemoved: (ids) => store.dropContent(ids) })

export function mountAttestationRoutes(app) {
  mountRoutes(app, {
    attestations,
    addressOf: requestBucket,
    // course certificates (server/learn/certificates.mjs) share /verify/<id>; their badge as a PNG too
    certificates: learn.certificates,
    badgePng: async (svg) => (await renderSvgToPng(svg, { density: 144, timeoutMs: 15000, maxInputBytes: 64 * 1024, limitInputPixels: 4e6 })).png,
    // the whole certificate at twice its size on paper, to post or to frame
    certificatePng: async (svg) => (await renderSvgToPng(svg, { density: 144, timeoutMs: 15000, maxInputBytes: 1024 * 1024, limitInputPixels: 8e6, waitMs: 8000 })).png,
    // a badge's share card (1200 by 627, its words drawn as paths: course-og.mjs), as the course cards are rendered
    // the card wears the course's own cover: a library course's catalog card (palette and scene); else the default look
    coverFor: async (record) => {
      const itemId = (/^lib:(.+)$/.exec(String(record?.course?.projectId || '')) || [])[1]
      return itemId ? (await publicCatalog.forPicture(itemId))?.card ?? null : null
    },
    sharePng: async (svg) => (await renderSvgToPng(svg, { density: 72, timeoutMs: 15000, maxInputBytes: 2 * 1024 * 1024, limitInputPixels: 4e6, waitMs: 8000 })).png,
    // "Made with Slatebox · Make your own" on a certificate's page (made-with.mjs), as this server shows it
    madeWith: () => madeWith.status().then((answer) => answer?.enabled === true),
    madeWithCloud: isCloudEdition(Meteor.settings),
  })
}

Meteor.startup(async () => {
  await ensureAttestationIndexes(raw)
  signingKey = await store.loadKey()
})
