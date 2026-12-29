// The Meteor side of team export and import: the real collections, the file store and who is an
// admin, in; the transfer service (for the actions) and the two archive routes, out. Everything
// it wires runs without Meteor and is tested that way (scripts/team-export.test.mjs).
import { staffReach } from '../roster/staff-reach-meteor'
import { generateKeyPairSync, createPrivateKey, createPublicKey } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Random } from 'meteor/random'
import { Accounts } from 'meteor/accounts-base'
import { Email } from 'meteor/email'
import { readQuizKey, validateWorkshop } from 'slateboxjs/workshops/model'
import CONSTANTS from '../../imports/api/common/constants'
import {
  AIChoices,
  Audit,
  Comments,
  LibraryEvents,
  LibraryItems,
  LibraryVersions,
  OrganizationSettings,
  Organizations,
  Permissions,
  ProviderKeys,
  SlateAccess,
  SlateApiTokens,
  SlatePresentationConversations,
  SlatePresentations,
  SlateSnapshots,
  Slates,
} from '../../imports/api/common/models'
import { SlateEvents, slateSaveCore } from '../slate-save'
import { generateSlateShareId, slateOpenStores } from '../methods/slates'
import { classifyUpload } from '../common/upload-kinds.mjs'
import { deleteStoredFile, readStoredObject, storeFile, storedFileBase } from '../common/fileStore'
import { CONNECTION_TYPES } from '../methods/ai/connections.mjs'
import { enrollmentMailAvailable } from '../instance/meteor'
import { publicKeyFingerprint } from './archive.mjs'
import { canEditSlate, canReadSlate, findSlate } from '../common/slate-access'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { createTeamExporter } from './export-core.mjs'
import { createTeamImporter } from './import-core.mjs'
import { namedAccess } from '../sharing/named-access-meteor'
import { intoTeam } from '../teams/store'
import { deletedSlates } from '../deleted-slates/meteor'
import { MovedResults, movedResults, withResultsLink } from './moved-results-meteor'
import { createPlaceholderInvite, hashJoinToken, JOIN_DAYS } from './invite.mjs'
import { emailLogoUrl } from '../email/setup'
import { firstNameOf, joinMovedTeam } from '../email/templates.mjs'
import { createTeamTransfer, createTicketStore } from './transfer.mjs'
import { previewOf } from '../library/core.mjs'
import { mountTeamTransfer } from './routes.mjs'
import { singleton } from '../singleton'
import { departedHolds } from '../roster/departed-meteor.js'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createSlatelessRows } from './slateless-rows.mjs'
import { createMovedLinks } from './moved-links.mjs'

const TeamImports = new Mongo.Collection('teamImports')
const TeamImportMap = new Mongo.Collection('teamImportMap')
const TeamTransferTickets = new Mongo.Collection('teamTransferTickets')
const TeamExportKeys = new Mongo.Collection('teamExportKeys')

const raw = (collection) => collection.rawCollection()
const db = {
  organizations: raw(Organizations),
  users: raw(Meteor.users),
  permissions: raw(Permissions),
  slates: raw(Slates),
  events: raw(SlateEvents),
  snapshots: raw(SlateSnapshots),
  comments: raw(Comments),
  presentations: raw(SlatePresentations),
  presentationChats: raw(SlatePresentationConversations),
  slateAccess: raw(SlateAccess),
  orgSettings: raw(OrganizationSettings),
  providerKeys: raw(ProviderKeys),
  aiChoices: raw(AIChoices),
  apiTokens: raw(SlateApiTokens),
  libraryItems: raw(LibraryItems),
  libraryVersions: raw(LibraryVersions),
  libraryEvents: raw(LibraryEvents),
  imports: raw(TeamImports),
  importMap: raw(TeamImportMap),
  // the quizzes' answers, which travel only encrypted, and how many results stay here (read only) (server/learn)
  learnKeys: Organizations.rawDatabase().collection('learnKeys'),
  learnAttempts: Organizations.rawDatabase().collection('learnAttempts'),
  // read only: who a school lists as a student (their scores stay)
  rosterIdentities: Organizations.rawDatabase().collection('rosterIdentities'),
  // the results that came with a moved team (moved-results.mjs)
  movedResults: MovedResults.rawCollection(),
  // read only: whether the team has a school's LMS connected (teams/classes-team.mjs)
  ltiPlatforms: Organizations.rawDatabase().collection('ltiPlatforms'),
  // read only: how many links anyone can open stay behind (server/shared-links)
  sharedLinks: Organizations.rawDatabase().collection('sharedLinks'),
}

// A team or an account that ends takes along its rows of slates that aren't there.
const slatelessRows = createSlatelessRows({ db: { ...db, slateTrash: Organizations.rawDatabase().collection('slateTrash'), deletedSlates: Organizations.rawDatabase().collection('deletedSlates') } })
addRemovalHooks({ teamRemoved: slatelessRows.teamGone, accountRemoved: (userId) => slatelessRows.accountGone(userId) })

// Uploads live in the file store: the S3 bucket when one is set, else the database (fileStore.js).
const cloudUrl = () => storedFileBase()
const dateFolder = () => {
  const now = new Date()
  return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`
}

// This server's signing key for the archives it writes (Ed25519), made once and kept.
let signerPromise = null
function signer() {
  signerPromise ||= (async () => {
    const keys = raw(TeamExportKeys)
    let row = await keys.findOne({ _id: 'signing' })
    if (!row) {
      const pair = generateKeyPairSync('ed25519')
      await keys.updateOne(
        { _id: 'signing' },
        {
          $setOnInsert: {
            privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
            publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }),
            createdAt: new Date(),
          },
        },
        { upsert: true }
      )
      row = await keys.findOne({ _id: 'signing' })
    }
    const publicKey = createPublicKey(row.publicKey)
    return {
      privateKey: createPrivateKey(row.privateKey),
      publicKey,
      fingerprint: publicKeyFingerprint(publicKey.export({ type: 'spki', format: 'der' })),
    }
  })()
  return signerPromise
}

const exporter = createTeamExporter({
  db,
  cloudUrl: cloudUrl(),
  readFile: (key, maxBytes) => readStoredObject(key, maxBytes),
  classCopyMark,
})

const teamClaims = Object.values(CONSTANTS.claims)
  .map((claim) => claim._id)
  .filter((id) => id !== CONSTANTS.claims.uberMensch._id)

// where someone with an account here accepts their invitation to a moved team (TeamMoveJoin.jsx)
const joinUrl = (token) => new URL('/team-move/join?token=' + token, Meteor.settings.public.baseUrl || Meteor.absoluteUrl()).href
// after the #: a browser never sends it, so no server or proxy writes it in its log
const resultsPage = (token) => new URL('/team-move/results#token=' + token, Meteor.settings.public.baseUrl || Meteor.absoluteUrl()).href

let knownSigners = []
const importer = createTeamImporter({
  joining: namedAccess.membershipStarting,
  intoTeam,
  db,
  home: () => Meteor.settings.public.baseUrl || Meteor.absoluteUrl(),
  embeds: Meteor.settings.public.env === 'selfhost',
  newId: () => Random.id(),
  newShareId: generateSlateShareId,
  newAccessKey: generateSlateShareId,
  createSlate: (row, actor) => slateSaveCore.create({ row, actor, source: 'import', classChecked: true }),
  classifyFile: (bytes, ext) => classifyUpload(bytes, 'file.' + ext),
  async storeFile({ body, ext, type, ownerUserId }) {
    const key = `${dateFolder()}/u_${ownerUserId}_${Random.id()}.${ext}`
    const url = await storeFile({ body, key, contentType: type })
    return { url, key }
  },
  deleteFile: (key) => deleteStoredFile(key),
  validateBoard: validateWorkshop,
  readAnswers: readQuizKey,
  libraryPreview: previewOf,
  teamClaims,
  aiProviders: Object.keys(CONNECTION_TYPES),
  knownSigners: () => knownSigners,
  // A placeholder becomes an account the person claims by the enrollment email, unless the
  // address already has an account here in any letter case: that person has to agree to move.
  // An address the source had not verified waits for the administrator to confirm it.
  // An address that already has an account here is asked to join instead (/team-move/join).
  invite: createPlaceholderInvite({
    users: db.users,
    mailAvailable: enrollmentMailAvailable,
    joinUrl,
    resultsLink: (placeholder) => movedResults.linkFor(placeholder),
    sendEnrollment: (userId, email, { resultsToken }) => withResultsLink(resultsToken && resultsPage(resultsToken), () => Accounts.sendEnrollmentEmail(userId, email)),
    async askToJoin({ placeholder, account, email, token, resultsToken }) {
      const org = await db.organizations.findOne({ _id: placeholder.orgId }, { projection: { name: 1 } })
      const who = await db.users.findOne({ _id: account._id }, { projection: { profile: 1 } })
      const mail = joinMovedTeam({ firstName: firstNameOf(who), teamName: org?.name, url: joinUrl(token), days: JOIN_DAYS, resultsUrl: resultsToken && resultsPage(resultsToken), logoUrl: emailLogoUrl() })
      await Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', to: email, subject: mail.subject, html: mail.html, text: mail.text })
    },
  }),
  hashToken: hashJoinToken,
  mailHere: enrollmentMailAvailable,
  // a discarded or failed import's slates are deleted for good: their ids stay taken (server/deleted-slates)
  recordDeleted: (rows) => deletedSlates.record(rows),
})

const isServerAdmin = async (userId) =>
  Boolean(userId && (await Permissions.findOneAsync({ userId, claimId: CONSTANTS.claims.uberMensch._id }, { fields: { _id: 1 } })))

let transferSigner = null
export const teamTransfer = createTeamTransfer({
  exporter,
  importer,
  tickets: createTicketStore({ collection: raw(TeamTransferTickets) }),
  loadUser: (id) => Meteor.users.findOneAsync(id, { fields: { _id: 1, orgId: 1, isAnonymous: 1, isOrgOwner: 1, emails: 1 } }),
  isTeamAdmin: async (user) =>
    Boolean(user?.orgId && (await Permissions.findOneAsync({ userId: user._id, orgId: user.orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })) && !(await departedHolds.heldTeam(user._id, user.orgId))),
  isServerAdmin,
  // a school student's slates an admin's right does not reach (roster/staff-reach.mjs): no export for them
  slatesShut: async (userId, orgId) => Boolean(await staffReach.teamListExclusion(userId, orgId)),
  // the slates one may send once more after a move: those they can open now, by their own right
  mayOpen: async (userId, slateId) => canReadSlate(userId, await findSlate({ slateId })),
  mayChange: async (userId, slateId) => canEditSlate(userId, await findSlate({ slateId })),
  // Slatebox Cloud emails a moved team's invitations only for a mover with a confirmed address
  cloud: () => Meteor.settings.public?.payments?.cloud === true,
  signer: () => transferSigner,
  instance: {
    get origin() {
      return Meteor.settings.public.baseUrl || Meteor.absoluteUrl()
    },
    name: Meteor.settings.public.instanceName || 'Slatebox',
  },
  log: (message, fields) => console.log(message, JSON.stringify(fields)),
  // Moves need no administrator's review: each step lands in the administrators' audit trail.
  audit: (entry) => Audit.insertAsync({ ...entry, created: Date.now() }),
})

export function mountTeamExport(app, express) {
  mountTeamTransfer(app, teamTransfer, { express })
}

const hereNow = createMovedLinks({
  slateOf: (shareId) => Slates.findOneAsync({ shareId }, { fields: { teamImportId: 1 } }),
  sourceOf: async (importId) => (await TeamImports.findOneAsync(importId, { fields: { 'report.source.instance': 1 } }))?.report?.source?.instance,
  async mayOpen(userId, shareId) {
    const opened = await openSlateRole(slateOpenStores, shareId, userId ? await Meteor.users.findOneAsync(userId) : null, { inPage: true })
    return Boolean(opened?.slate && opened.accessLevel && opened.accessLevel !== 'NONE')
  },
})
Meteor.methods({
  [CONSTANTS.methods.slates.movedHere](address) {
    return hereNow(this.userId, address)
  },
})
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.movedHere, connectionId: () => true }, 60, 60_000)

Meteor.startup(async () => {
  const key = await signer()
  transferSigner = key
  knownSigners = [key.fingerprint]
  // the indexes: server/indexes/sweeps.mjs
  // Pending imports nobody confirmed for 14 days are discarded; checked every hour, on one server (singleton).
  const purge = () => importer.purge().then(({ purged }) => purged && console.log('team imports purged', purged)).catch((error) => console.error('team import purge failed', error.message))
  singleton('teamImports.purge', 60 * 60 * 1000, purge, { firstAfterMs: 60 * 1000 })
})
