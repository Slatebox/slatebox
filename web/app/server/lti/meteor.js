// LTI 1.3 tool provider: the Meteor side. LMSs (Canvas, Moodle, Schoology, Blackboard Learn, D2L
// Brightspace, Sakai) launch Slatebox; the rules live in the plain modules beside this file
// (service.mjs and what it imports) and are tested with node and a stub LMS (scripts/lti.test.mjs).
//
// Routes (routes.mjs): /lti/jwks, /lti/login, /lti/launch, /lti/register. The browser finishes a
// launch at /lti/done (imports/ui/lti), trading the one-time ticket for a session through the "lti"
// login handler below. Nothing answers until an administrator registers an LMS (Admin > Integration
// apps) or makes a registration link for one.
//
// An LMS person's account is keyed by the LMS and its user id (services.lti.ids: "platformId|sub"),
// never linked by email, and the LMS's address is not kept on it (accounts.mjs): an LMS lets people
// set any address. A teacher's new account joins the LMS's Slatebox team (via 'lti'). A student
// waits for classroom mode (seams.mjs).
import { Meteor } from 'meteor/meteor'
import { joinAfterAll, madeInTeam, teamExists } from '../teams/store'
import { WebApp } from 'meteor/webapp'
import { Accounts } from 'meteor/accounts-base'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import express from 'express'
import { hkdfSync } from 'node:crypto'
import { Organizations, Slates, SlatePresentations } from '../../imports/api/common/models'
import { withTrustedFields } from '../common/accounts'
import { createPublicFetch } from '../common/public-fetch.mjs'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { createTicketStore, mongoTicketStorage } from '../sso/tickets.mjs'
import { createRequestLimit } from '../address-limit.mjs'
import { membershipEntry } from '../teams/memberships.mjs'
import { membersChanged } from '../methods/business'
import { audit } from '../audit/recorder.mjs'
import { confirmAddress } from '../confirm-address/host.mjs'
import { MARK_CLASSES_TEAM, holdClasses } from '../teams/classes-team.mjs'
import { keepWordsOfBefore } from '../classroom/outside-search-meteor.js'
import { TEAM_GONE, createLtiService } from './service.mjs'
import { ltiAccountFields, ltiAccountKey } from './accounts.mjs'
import { createLaunchNames, createLeave } from './launch-names.mjs'
import { createFirstAccounts, isDuplicate } from './first-account.mjs'
import { LTI_LIMIT, createRoutes } from './routes.mjs'
import { createClassroomSeam, createContentSeam, createScoreSeam } from './seams.mjs'
import { searchFold } from '../../imports/api/common/search-fold.mjs'

const LtiPlatforms = new Mongo.Collection('ltiPlatforms')
const LtiToolKeys = new Mongo.Collection('ltiToolKeys')
const LtiNonces = new Mongo.Collection('ltiNonces')
const LtiLinks = new Mongo.Collection('ltiRegistrationLinks')
const LtiLaunches = new Mongo.Collection('ltiLaunches')
const LtiClasses = new Mongo.Collection('ltiClasses')
const LtiGradeLinks = new Mongo.Collection('ltiGradeLinks')
const LtiTickets = new Mongo.Collection('ltiTickets')
const LtiFirstLaunches = new Mongo.Collection('ltiFirstLaunches')

const log = (line) => console.log(`lti: ${line}`)
const cloud = isCloudEdition(Meteor.settings)
const master = loadMasterKey()
const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
// The launch state's key, derived from the key that seals secrets (as single sign-on derives its own).
const stateKey = master ? Buffer.from(hkdfSync('sha256', master.key, Buffer.from('slatebox-lti'), Buffer.from('launch-state'), 32)).toString('base64url') : null
// Slatebox Cloud reaches an LMS only at a public https address; a self-hosted server may use one
// on its own network (and plain http on this machine for a test LMS: settings.lti.allowHttp).
const fetchImpl = cloud ? createPublicFetch() : globalThis.fetch
const allowHttp = !cloud && Meteor.settings.lti?.allowHttp === true

const stores = {
  platforms: {
    all: () => LtiPlatforms.find({}, { sort: { createdAt: 1 } }).fetchAsync(),
    get: (id) => (typeof id === 'string' ? LtiPlatforms.findOneAsync({ _id: id }) : null),
    // the team holds classes from now on, whatever becomes of this connection
    insert: (doc) => holdClasses({ organizations: Organizations.rawCollection(), keepWordsOfBefore }, doc.orgId, () => LtiPlatforms.insertAsync(doc)),
    update: (id, set) => LtiPlatforms.updateAsync({ _id: id }, { $set: set }),
    remove: async (id) => {
      await LtiPlatforms.removeAsync({ _id: id })
      // its classes, class lists and grade links go with it
      await LtiClasses.removeAsync({ platformId: id })
      await LtiGradeLinks.removeAsync({ platformId: id })
      await LtiLaunches.removeAsync({ platformId: id })
    },
  },
  keys: {
    all: () => LtiToolKeys.find({}).fetchAsync(),
    insert: (doc) => LtiToolKeys.insertAsync(doc),
  },
  nonces: {
    async use(nonce, expiresAt) {
      try {
        await LtiNonces.rawCollection().insertOne({ _id: String(nonce), expiresAt })
        return true
      } catch (error) {
        if (isDuplicate(error)) return false
        throw error
      }
    },
  },
  links: {
    put: (doc) => LtiLinks.insertAsync(doc),
    get: (id) => LtiLinks.findOneAsync({ _id: id }),
    async take(id) {
      const result = await LtiLinks.rawCollection().findOneAndDelete({ _id: id })
      return (result && Object.hasOwn(result, 'value') && Object.hasOwn(result, 'ok') ? result.value : result) || null
    },
  },
  launches: {
    put: (doc) => LtiLaunches.insertAsync(doc),
    get: (id) => LtiLaunches.findOneAsync({ _id: id }),
    remove: (id) => LtiLaunches.removeAsync({ _id: id }),
  },
  classes: {
    get: (id) => (typeof id === 'string' ? LtiClasses.findOneAsync({ _id: id }) : null),
    find: ({ teacherIds }) => LtiClasses.find({ teacherIds }, { sort: { updatedAt: -1 }, limit: 200 }).fetchAsync(),
    upsert: (id, set, teacherId) => LtiClasses.upsertAsync({ _id: id }, { $set: set, ...(teacherId && { $addToSet: { teacherIds: teacherId } }), $setOnInsert: { createdAt: new Date(), ...(!teacherId && { teacherIds: [] }) } }),
    setMembers: (id, members, at) => LtiClasses.updateAsync({ _id: id }, { $set: { members, syncedAt: at } }),
  },
  grades: {
    put: (doc) => LtiGradeLinks.upsertAsync({ platformId: doc.platformId, resourceLinkId: doc.resourceLinkId, userId: doc.userId }, { $set: doc }),
    find: (query) => LtiGradeLinks.find(query, { limit: 50 }).fetchAsync(),
  },
  tickets: createTicketStore({ storage: mongoTicketStorage(LtiTickets.rawCollection()) }),
}

// ---- accounts ----

// The account this person's launches opened until it was set up again for its address (confirm-address launchesEnded).
const endedFor = (key) => Meteor.users.findOneAsync({ launchesEnded: key }, { fields: { _id: 1 } })

// Whose a launch is when its name reads as another person's (launch-names.mjs).
const launchNames = createLaunchNames({
  users: Meteor.users.rawCollection(),
  leave: createLeave({ grades: LtiGradeLinks.rawCollection(), classes: LtiClasses.rawCollection() }),
})

/** → the account's id, { ended: its id } when its person has to sign in to it once more first, or { ask } when its name is another's */
async function forLaunch(launch, platform) {
  const key = ltiAccountKey(platform, launch)
  const found = await Meteor.users.findOneAsync({ 'services.lti.ids': key }, { fields: { 'services.lti': 1 } })
  if (found) {
    const ask = await launchNames.asks(found, launch, platform)
    if (ask) return { ask }
    // made while its team was being deleted, which stands after all: in now
    if (platform.orgId && !(await joinAfterAll(found._id, platform.orgId, { via: 'lti' }))) throw new Meteor.Error(410, TEAM_GONE)
    return found._id
  }
  const ended = await endedFor(key)
  return ended ? { ended: ended._id } : makeAccount(launch, platform)
}

/** The person signed in to the account that ended: the school's launches open it again. → whether they do */
async function rejoin(launch, platform, userId) {
  const key = ltiAccountKey(platform, launch)
  const done = await Meteor.users.rawCollection().updateOne({ _id: userId, launchesEnded: key, addressClearing: { $exists: false }, isDisabled: { $ne: true } }, { $addToSet: { 'services.lti.ids': key }, $pull: { launchesEnded: key } })
  if (done.modifiedCount !== 1) return false
  log(`account ${userId} opens from ${platform.name} again`)
  await confirmAddress.tellSchoolOpens(userId, platform.name).catch((error) => log(`the notice to ${userId} was not sent: ${error?.message}`))
  return true
}

/** They chose a new account instead: the earlier one is not asked about again. */
async function startAnew(launch, platform) {
  const key = ltiAccountKey(platform, launch)
  await Meteor.users.rawCollection().updateMany({ launchesEnded: key }, { $pull: { launchesEnded: key } })
  const found = await Meteor.users.findOneAsync({ 'services.lti.ids': key }, { fields: { _id: 1 } })
  return found?._id || makeAccount(launch, platform)
}

/** Keeps the name this launch gave. A launch never waits on it, nor fails with it. */
function launched(launch, platform, userId) {
  launchNames.keep(launch, platform, userId).catch((error) => log(`the name of a launch was not kept: ${error?.message}`))
}

const firstAccount = createFirstAccounts({
  rows: LtiFirstLaunches.rawCollection(),
  find: async (key) => (await Meteor.users.findOneAsync({ 'services.lti.ids': key }, { fields: { _id: 1 } }))?._id || null,
  newId: () => Random.id(),
})

/** Their first launch: the account it makes, or the one another launch of theirs makes at the same moment (first-account.mjs). */
async function makeAccount(launch, platform) {
  // asked afresh right before the account is made: never one in a team that is gone
  if (platform.orgId && !(await teamExists(platform.orgId))) throw new Meteor.Error(410, TEAM_GONE)
  // no address from the LMS on the account, not even unverified (accounts.mjs)
  const { profile, services } = ltiAccountFields(platform, launch)
  const doc = {
    profile,
    services,
    ...(platform.orgId && { orgId: platform.orgId, isOrgOwner: false, teams: [membershipEntry({ orgId: platform.orgId, via: 'lti' })] }),
  }
  const { userId, made } = await firstAccount(ltiAccountKey(platform, launch), (_id) =>
    withTrustedFields({ ...(platform.orgId && { orgId: platform.orgId }) }, () => Accounts.insertUserDoc({ profile }, { _id, ...doc })))
  if (!made) return userId
  if (platform.orgId && !(await madeInTeam(userId, platform.orgId, { waits: true }))) throw new Meteor.Error(410, TEAM_GONE)
  log(`account ${userId} made at a first launch from ${platform.name}${platform.orgId ? `, a member of team ${platform.orgId}` : ''}`)
  if (platform.orgId) membersChanged(platform.orgId)
  return userId
}

// ---- seams ----

export const ltiClassroom = createClassroomSeam(null)
export const ltiScores = createScoreSeam()
const SLATE_FIELDS = { fields: { shareId: 1, 'options.name': 1, userId: 1 } }
const ownSlates = async (user, q) => {
  const selector = { userId: user._id }
  const rows = await Slates.find(selector, { ...SLATE_FIELDS, sort: { lastSaved: -1 }, limit: 200 }).fetchAsync()
  const needle = typeof q === 'string' ? searchFold(q.trim()) : ''
  return rows.filter((row) => row.shareId && (!needle || searchFold(row.options?.name).includes(needle)))
}
export const ltiContent = createContentSeam({
  slate: {
    list: async (user, { q } = {}) => (await ownSlates(user, q)).map((row) => ({ id: row.shareId, title: row.options?.name || 'Untitled slate' })),
    allows: async (user, id) => {
      const row = await Slates.findOneAsync({ shareId: id, userId: user._id }, SLATE_FIELDS)
      return row ? { id, title: row.options?.name || 'Untitled slate' } : null
    },
  },
  presentation: {
    list: async (user, { q } = {}) => {
      const rows = await ownSlates(user, q)
      const decks = await SlatePresentations.find({ slateShareId: { $in: rows.map((row) => row.shareId) } }, { fields: { slateShareId: 1 } }).fetchAsync()
      const withDeck = new Set(decks.map((deck) => deck.slateShareId))
      return rows.filter((row) => withDeck.has(row.shareId)).map((row) => ({ id: row.shareId, title: `${row.options?.name || 'Untitled slate'} (presentation)` }))
    },
    allows: async (user, id) => {
      const row = await Slates.findOneAsync({ shareId: id, userId: user._id }, SLATE_FIELDS)
      if (!row || !(await SlatePresentations.findOneAsync({ slateShareId: id }, { fields: { _id: 1 } }))) return null
      return { id, title: `${row.options?.name || 'Untitled slate'} (presentation)` }
    },
  },
})

export const ltiService = createLtiService({
  stores,
  io: {
    fetch: fetchImpl,
    master,
    stateKey,
    origin,
    allowHttp,
    audit: (entry) => audit.record(entry),
    accounts: { forLaunch, rejoin, startAnew, launched, asks: launchNames.list, answer: launchNames.answer },
    teamExists,
    classroom: ltiClassroom,
    scores: ltiScores,
    content: ltiContent,
  },
})

/** A deleted team's LMS connections end with it: their classes, class lists, grade links and launches too. */
export async function endTeamLms(orgId) {
  if (typeof orgId !== 'string' || !orgId) return 0
  const own = await LtiPlatforms.find({ orgId }, { fields: { _id: 1 } }).fetchAsync()
  for (const { _id } of own) await stores.platforms.remove(_id)
  return own.length
}

/** Learn reports a finished knowledge check here: ({ userId, target: 'course:id', scoreGiven, scoreMaximum }). */
export const reportLtiScore = (input) => ltiService.reportScore(input)

// ---- HTTP ----

/**
 * The signed-in person a page's request is from: the login token it sends in a header, never a cookie. recent: the
 * session may add a way in, by the same rule as connecting Google or changing the address (social-signin).
 */
async function personOf(req) {
  const token = req.headers['x-slatebox-login-token']
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  const tokenHash = Accounts._hashLoginToken(token)
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': tokenHash }, { fields: { 'services.resume.loginTokens': 1 } })
  if (!user) return null
  const tokenWhen = user.services.resume.loginTokens.find((row) => row.hashedToken === tokenHash)?.when
  return { userId: user._id, recent: await confirmAddress.signedInRecently({ userId: user._id, tokenHash, tokenWhen }) }
}

function mount() {
  const handlers = WebApp.handlers || WebApp.connectHandlers
  const form = express.urlencoded({ extended: false, limit: '64kb' })
  const routes = createRoutes({ service: ltiService, secure: () => origin().startsWith('https:'), personOf, limited: createRequestLimit(LTI_LIMIT), log })
  for (const [path, handler] of Object.entries(routes)) {
    handlers.use(path, form, (req, res) => {
      // WebApp strips the mount path: the handler reads its own query from the original address
      req.url = req.originalUrl || req.url
      handler(req, res).catch((error) => {
        log(`${path} failed: ${error?.message}`)
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('Slatebox could not open. Open it again from your LMS.')
        }
      })
    })
  }
}

Accounts.registerLoginHandler('lti', async (options) => {
  if (typeof options?.ltiTicket !== 'string') return undefined
  const entry = await stores.tickets.take(options.ltiTicket, options.ltiVerifier)
  if (!entry) return { error: new Meteor.Error(403, 'The launch expired. Open Slatebox again from your LMS.') }
  const stamped = Accounts._generateStampedLoginToken()
  await Accounts._insertLoginToken(entry.userId, stamped)
  return { userId: entry.userId, stampedLoginToken: stamped }
})

Meteor.startup(async () => {
  const raw = (c) => c.rawCollection()
  await raw(LtiPlatforms).createIndex({ issuer: 1, clientId: 1 }, { unique: true })
  await raw(LtiNonces).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await raw(LtiLinks).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await raw(LtiLaunches).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await raw(LtiTickets).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await raw(LtiClasses).createIndex({ teacherIds: 1 })
  await raw(LtiClasses).createIndex({ platformId: 1 })
  await raw(LtiGradeLinks).createIndex({ platformId: 1, resourceLinkId: 1, userId: 1 }, { unique: true })
  await raw(LtiGradeLinks).createIndex({ userId: 1, target: 1 })
  await raw(Meteor.users).createIndex({ 'services.lti.ids': 1 }, { sparse: true })
  // teams connected before the mark was written get it now (teams/classes-team.mjs); running it again changes nothing
  const connected = (await raw(LtiPlatforms).distinct('orgId')).filter((id) => typeof id === 'string' && id)
  if (connected.length) await raw(Organizations).updateMany({ _id: { $in: connected }, 'classroom.classes': { $ne: true } }, MARK_CLASSES_TEAM)
  mount()
  if (!master) log('off: LTI needs SLATEBOX_KEY_ENCRYPTION_KEY')
})

